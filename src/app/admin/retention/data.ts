import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { aiTokensOnly, isWidgetToken } from "@/lib/agentTokens";
import { fetchAll } from "@/lib/fetchAll";
import { buildActivation, earliest } from "../users/activation";
import { fetchActivationView } from "../users/activationFetch";
import { isExcluded, isHidden } from "@/lib/teamAccounts";
import { loadHiddenPeople } from "@/lib/hiddenPeople";
import { normalizeAiApp } from "../users/activation";
import { AREA_OF, type Area, type RetentionData, type RetentionUser } from "./metrics";
import type { Surface30 } from "./aha";

// Data layer for the admin Retention tab.
//
// Reads the XYRA APP project (service role) and reduces every account to one
// compact RetentionUser: when in their life they were active, when they first
// hit each value-ladder milestone, and their activation record (first run,
// first action, first AI, came back) from user_activation_v1 or, until that
// view ships, from row timestamps. Aggregation happens in metrics.ts (pure).
//
// "Activity" is the Users tab's definition, so both tabs agree on "active":
// a row the user created (board, item, chat message, brain dump, reminder,
// memory or note; background connector syncs excluded), opening the app
// (product_events app_opened, sent since 2026-10-27), or an outside AI using
// the brain over MCP (agent_events writes, agent_tokens last read).

// Team / test / hidden people: the shared isExcluded rule only (src/lib/teamAccounts.ts).

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SESSION_GAP = 30 * 60_000; // 30 min of silence ends a session
const NUDGE_REPLY_WINDOW = 3 * HOUR;

type Stamp = { user_id: string; created_at: string };

// user_id → ascending epoch-ms timestamps
function byUser(rows: Stamp[]): Map<string, number[]> {
  const m = new Map<string, number[]>();
  for (const r of rows) {
    const t = new Date(r.created_at).getTime();
    const list = m.get(r.user_id);
    if (list) list.push(t); else m.set(r.user_id, [t]);
  }
  m.forEach((list) => list.sort((a, b) => a - b));
  return m;
}

const uniqSorted = (vals: number[]) => Array.from(new Set(vals)).sort((a, b) => a - b);
const isBackgroundSource = (src: string | null) => !!src && src.startsWith("connector");
const isAgentSource = (src: string | null) => !!src && src.startsWith("agent");

export async function fetchRetentionData(): Promise<RetentionData | null> {
  if (!supabaseAppAdmin) return null;
  const app = supabaseAppAdmin;
  const now = Date.now();

  const stamps = (table: string, extra?: (q: any) => any) =>
    fetchAll<Stamp>((from, to) => {
      let q = app.from(table).select("user_id, created_at");
      if (extra) q = extra(q);
      return q.order("created_at", { ascending: true }).range(from, to);
    }, `retention/${table}`);

  const listAuthUsers = async () => {
    const all: { id: string; email?: string; created_at: string; user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown> }[] = [];
    for (let page = 1; ; page++) {
      const { data, error } = await app.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) {
        console.error("admin/retention/auth.listUsers:", error.message);
        break;
      }
      all.push(...data.users);
      if (data.users.length < 1000) break;
    }
    return all;
  };

  const [
    authUsers, profileRows, dashRows, itemRows, chatRows, dumpRows, reminderRows, triggerRows, nudgeRows, factRows, summaryRows, pushRows,
    openRows, allAgentEventRows, allTokenRows, brainFactRows, noteRows, activationView, hidden,
  ] = await Promise.all([
    listAuthUsers(),
    fetchAll<{ auth_id: string | null; name: string | null }>(
      (from, to) => app.from("users").select("auth_id, name").range(from, to),
      "retention/users",
    ),
    stamps("dashboards"),
    stamps("dashboard_items"),
    stamps("chat_messages", (q) => q.eq("role", "user").eq("synthetic", false)),
    stamps("ingestion_events"),
    stamps("reminders"),
    stamps("triggers"),
    // Xyra-initiated texts. quick-reply answers ride kind='proactive' for
    // delivery but are replies, not nudges — same exclusion the initiative fn uses.
    stamps("chat_messages", (q) => q.eq("role", "assistant").eq("kind", "proactive").not("client_id", "like", "qr-%")),
    stamps("user_facts", (q) => q.eq("status", "active")),
    fetchAll<{ user_id: string; message_count: number }>(
      (from, to) => app.from("chat_summaries").select("user_id, message_count").range(from, to),
      "retention/chat_summaries",
    ),
    fetchAll<{ user_id: string }>((from, to) => app.from("push_tokens").select("user_id").range(from, to), "retention/push_tokens"),
    // Opening the web or phone app (at most one per device kind per 15 min).
    fetchAll<Stamp & { props: { client?: string } | null }>((from, to) =>
      app.from("product_events").select("user_id, created_at, props").eq("event_name", "app_opened")
        .order("created_at", { ascending: true }).range(from, to), "retention/product_events"),
    // Outside AIs over the brain MCP: every write, and each connection's last call.
    fetchAll<Stamp & { agent_name: string | null; action: string | null }>((from, to) =>
      app.from("agent_events").select("user_id, created_at, agent_name, action").order("created_at", { ascending: true }).range(from, to), "retention/agent_events"),
    fetchAll<{ user_id: string; name: string | null; created_at: string | null; last_used_at: string | null }>((from, to) =>
      app.from("agent_tokens").select("user_id, name, created_at, last_used_at").range(from, to), "retention/agent_tokens"),
    // Memories and notes as the Users tab reads them (any status; connector syncs dropped below).
    fetchAll<Stamp & { source: string | null; bucket: string | null; status: string | null }>((from, to) =>
      app.from("user_facts").select("user_id, created_at, source, bucket, status").order("created_at", { ascending: true }).range(from, to), "retention/user_facts_all"),
    fetchAll<Stamp & { source: string | null; chars: number | null; status: string | null }>((from, to) =>
      app.from("brain_notes").select("user_id, created_at, source, chars, status").order("created_at", { ascending: true }).range(from, to), "retention/brain_notes"),
    fetchActivationView(app),
    loadHiddenPeople(),
  ]);
  const tokenRows = aiTokensOnly(allTokenRows); // the iPhone widget key is not an AI
  const agentEventRows = allAgentEventRows.filter((r) => !isWidgetToken(r.agent_name));

  const dash = byUser(dashRows);
  const items = byUser(itemRows);
  const chats = byUser(chatRows);
  const dumps = byUser(dumpRows);
  const reminders = byUser([...reminderRows, ...triggerRows]);
  const nudges = byUser(nudgeRows);
  const facts = byUser(factRows);
  const opens = byUser(openRows);
  const agentWrites = byUser(agentEventRows);
  const agentReads = byUser(tokenRows.flatMap((t) => (t.last_used_at ? [{ user_id: t.user_id, created_at: t.last_used_at }] : [])));
  const ownFactRows = brainFactRows.filter((r) => !isBackgroundSource(r.source));
  const ownNoteRows = noteRows.filter((r) => !isBackgroundSource(r.source));
  const brainFacts = byUser(ownFactRows);
  const notes = byUser(ownNoteRows);
  // Typed in the app vs written by an outside AI (source "agent:<token name>").
  const selfFacts = byUser(ownFactRows.filter((r) => !isAgentSource(r.source)));
  const selfNotes = byUser(ownNoteRows.filter((r) => !isAgentSource(r.source)));
  const agentRows = byUser(agentEventRows.filter((r) => r.action === "add_row"));
  // Life area of every memory: user_id → [epoch ms, area].
  const areaRows = new Map<string, [number, Area][]>();
  for (const r of ownFactRows) {
    const a = AREA_OF[(r.bucket ?? "").toLowerCase()];
    if (!a) continue;
    const l = areaRows.get(r.user_id) ?? [];
    l.push([new Date(r.created_at).getTime(), a]);
    areaRows.set(r.user_id, l);
  }
  // Memories written, the way the free plan counts them (aha.ts): every fact
  // that was kept (not a pending suggestion, not an old version a newer fact
  // replaced), every board row, 1 per 280 characters of a note. Any source.
  const memStamps: Stamp[] = [
    ...brainFactRows.filter((r) => r.status !== "pending" && r.status !== "superseded"),
    ...itemRows,
    ...noteRows.filter((r) => r.status !== "pending").flatMap((r) => Array.from({ length: Math.max(1, Math.ceil((r.chars ?? 0) / 280)) }, () => r as Stamp)),
  ];
  const memWritten = byUser(memStamps);
  // Surfaces in the last 30 days: user_id → distinct UTC days per surface.
  const since30 = now - 30 * DAY;
  const surfaceDays = new Map<string, Record<keyof Surface30, Set<number>>>();
  const mark = (uid: string, k: keyof Surface30, iso: string) => {
    const t = new Date(iso).getTime();
    if (!(t >= since30 && t <= now)) return;
    let s = surfaceDays.get(uid);
    if (!s) surfaceDays.set(uid, (s = { ai: new Set(), phone: new Set(), web: new Set(), hand: new Set() }));
    s[k].add(Math.floor(t / DAY));
  };
  for (const r of agentEventRows) mark(r.user_id, "ai", r.created_at);
  for (const t of tokenRows) if (t.last_used_at) mark(t.user_id, "ai", t.last_used_at);
  for (const r of openRows) {
    const c = r.props?.client;
    if (c === "mobile") mark(r.user_id, "phone", r.created_at);
    else if (c === "web") mark(r.user_id, "web", r.created_at);
  }
  // Typed in xyra by the person (boards and rows have no author column, so they're left out here).
  for (const r of [...chatRows, ...dumpRows, ...reminderRows, ...triggerRows]) mark(r.user_id, "hand", r.created_at);
  for (const r of [...ownFactRows, ...ownNoteRows]) if (!isAgentSource(r.source)) mark(r.user_id, "hand", r.created_at);
  const surface30Of = (uid: string): Surface30 => {
    const s = surfaceDays.get(uid);
    return { ai: s?.ai.size ?? 0, phone: s?.phone.size ?? 0, web: s?.web.size ?? 0, hand: s?.hand.size ?? 0 };
  };

  const nameByAuth = new Map(profileRows.filter((p) => p.auth_id).map((p) => [p.auth_id!, p.name]));
  const memoryByUser = new Map(summaryRows.map((r) => [r.user_id, r.message_count]));
  const pushUsers = new Set(pushRows.map((r) => r.user_id));

  const firstOpenClient = new Map<string, string | null>();
  for (const r of openRows) if (!firstOpenClient.has(r.user_id)) firstOpenClient.set(r.user_id, r.props?.client ?? null); // ascending
  const aiConnects = new Map<string, { name: string | null; at: number }[]>();
  for (const t of tokenRows) {
    if (!t.created_at) continue;
    const l = aiConnects.get(t.user_id) ?? [];
    l.push({ name: t.name, at: new Date(t.created_at).getTime() });
    aiConnects.set(t.user_id, l);
  }
  for (const r of agentEventRows) {
    if (aiConnects.has(r.user_id)) continue; // first write stands in only when no dated token
    aiConnects.set(r.user_id, [{ name: r.agent_name, at: new Date(r.created_at).getTime() }]);
  }

  const users: RetentionUser[] = [];

  for (const au of authUsers) {
    const email = (au.email ?? "").toLowerCase();
    if (!email) continue;
    const id = au.id;
    // Hidden people are out even with "Include team" on (that toggle is for team and test only).
    if (isHidden(email, hidden, id)) continue;
    const t0 = new Date(au.created_at).getTime();
    const hourOf = (t: number) => Math.max(0, Math.floor((t - t0) / HOUR));

    const uDash = dash.get(id) ?? [];
    const uItems = items.get(id) ?? [];
    const uChats = chats.get(id) ?? [];
    const uDumps = dumps.get(id) ?? [];
    const uRem = reminders.get(id) ?? [];
    const uNudges = nudges.get(id) ?? [];
    const uFacts = facts.get(id) ?? [];
    const uBrain = brainFacts.get(id) ?? [];
    const uNotes = notes.get(id) ?? [];

    // Things the user made (sessions + milestones run on these, as before) …
    const created = [...uDash, ...uItems, ...uChats, ...uDumps, ...uRem].sort((a, b) => a - b);
    // … and everything that shows they were there (retention runs on this).
    const activity = [
      ...created, ...uBrain, ...uNotes, ...(opens.get(id) ?? []), ...(agentWrites.get(id) ?? []), ...(agentReads.get(id) ?? []),
    ].sort((a, b) => a - b);
    const voice = [...uChats, ...uDumps].sort((a, b) => a - b); // things the user SAID to Xyra

    // Second session = first activity after a 30-min+ silence.
    let secondSessionAt: number | null = null;
    for (let i = 1; i < activity.length; i++) {
      if (activity[i] - activity[i - 1] > SESSION_GAP) { secondSessionAt = activity[i]; break; }
    }

    // A nudge counts as answered when the user says something within 3h of it.
    let nudgesAnswered = 0;
    let firstNudgeReplyAt: number | null = null;
    let v = 0;
    for (const n of uNudges) {
      while (v < voice.length && voice[v] <= n) v++;
      if (v < voice.length && voice[v] - n <= NUDGE_REPLY_WINDOW) {
        nudgesAnswered++;
        if (firstNudgeReplyAt === null) firstNudgeReplyAt = voice[v];
      }
    }

    const at = (t: number | null | undefined) => (t == null ? null : hourOf(t));

    // First week of their life (days 0–6): how they used it, for stayers vs leavers.
    const wk = t0 + 7 * DAY;
    const inWeek1 = (ts: number[] | undefined) => (ts ?? []).filter((t) => t < wk).length;
    // Boards and rows have no author column; rows an AI added (agent add_row) are taken off.
    const madeInApp = Math.max(0, inWeek1(uDash) + inWeek1(uItems) - inWeek1(agentRows.get(id)));
    const week1 = {
      selfAdds: madeInApp + inWeek1(uChats) + inWeek1(uDumps) + inWeek1(uRem) + inWeek1(selfFacts.get(id)) + inWeek1(selfNotes.get(id)),
      aiAdds: inWeek1(agentWrites.get(id)),
      ais: new Set((aiConnects.get(id) ?? []).filter((c) => c.at < wk).map((c) => normalizeAiApp(c.name) ?? "other")).size,
      areas: Array.from(new Set((areaRows.get(id) ?? []).filter(([t]) => t < wk).map(([, a]) => a))).sort(),
    };
    const provider = (au.app_metadata?.provider as string | undefined) ?? null;
    const client = firstOpenClient.get(id);

    users.push({
      id,
      email,
      name: nameByAuth.get(id) ?? (au.user_metadata?.name as string | undefined) ?? null,
      internal: isExcluded(email, hidden, id),
      signedUpAt: au.created_at,
      ageHours: (now - t0) / HOUR,
      hours72: uniqSorted(activity.map(hourOf).filter((h) => h < 72)),
      activeDays: uniqSorted(activity.map((t) => Math.max(0, Math.floor((t - t0) / DAY)))),
      lastActiveAt: activity.length ? new Date(activity[activity.length - 1]).toISOString() : null,
      firstDumpMin: voice.length ? Math.max(0, (voice[0] - t0) / 60_000) : null,
      ms: {
        dump: at(voice[0]),
        secondSession: at(secondSessionAt),
        secondBoard: at(uDash[1]),
        reminder: at(uRem[0]),
        reminder2: at(uRem[1]),
        nudgeReply: at(firstNudgeReplyAt),
        facts3: at(uFacts[2]),
      },
      counts: {
        dashboards: uDash.length,
        items: uItems.length,
        messages: uChats.length + uDumps.length,
        reminders: uRem.length,
        nudgesSent: uNudges.length,
        nudgesAnswered,
        facts: uFacts.length,
        memoryMessages: memoryByUser.get(id) ?? 0,
      },
      factDays: uFacts.map((t) => Math.max(0, Math.floor((t - t0) / DAY))),
      pushEnabled: pushUsers.has(id),
      memDays: (memWritten.get(id) ?? []).map((t) => Math.max(0, Math.floor((t - t0) / DAY))),
      surface30: surface30Of(id),
      week1,
      act: buildActivation(
        activationView?.get(id),
        {
          signupAt: au.created_at,
          firsts: {
            board: earliest(uDash, uItems),
            memory: earliest(uBrain, uDumps),
            note: earliest(uNotes),
            chat: earliest(uChats),
            reminder: earliest(uRem),
            connect: earliest((aiConnects.get(id) ?? []).map((c) => c.at)),
          },
          activity,
          aiConnects: aiConnects.get(id),
          boards: uDash,
          memories: uBrain,
          // Same "activated" as the Users tab: put something in the brain, in the app or through an AI.
          activated: uDash.length + uItems.length + uChats.length + uDumps.length + uBrain.length + uNotes.length + (agentWrites.get(id)?.length ?? 0) > 0,
          meta: au.user_metadata ?? null,
          provider,
          platformHint: client === "mobile" ? "phone" : client === "web" ? "web" : null,
        },
        now,
      ),
    });
  }

  users.sort((a, b) => b.signedUpAt.localeCompare(a.signedUpAt));
  return { users, activationLive: activationView !== null, generatedAt: new Date(now).toISOString() };
}
