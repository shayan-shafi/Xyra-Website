import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { accountCode, withCode } from "@/lib/codeSource";
import { loadCodeOwners, loadCodesByUser } from "@/lib/codeRedemptions";
import { aiTokensOnly, isWidgetToken } from "@/lib/agentTokens";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll, fetchAllParallel, mapLimit } from "@/lib/fetchAll";
import { isExcluded, isHidden } from "@/lib/teamAccounts";
import { loadHiddenPeople } from "@/lib/hiddenPeople";
import { lastEmailedByEmail } from "../growth/email/audiences";
import { loadRuns, loadSendRows } from "../growth/email/history";
import { normalizeSource } from "@/lib/analyticsSource";
import { accountAttribution } from "@/lib/classifySource";
import { buildActivation, classifyAi, earliest, type Activation, type AiApp, type AiIdentity } from "./activation";
import { aiOverview, appsOverview, buildAppConnections, spans, type AiConnection, type AppConnection, type AppKey, type IntegrationRow } from "./apps";
import { fetchActivationView } from "./activationFetch";
import { chicagoDay, recentDays } from "./recent";
import { fetchStripeSubs, type RevenueSub } from "../revenue/data";
import { isPaying, resolvePlan, stripePlan, type Plan } from "./plans";
import type { ActivityDays } from "./actives";
import { UsageTally, emptyUsage, usageOverview, writtenByWindow, type Usage, type UsageOverview, type Writer, type WriterWindow } from "./usage";

// Acquisition source, one model for every admin tab (src/lib/classifySource.ts):
//   account made through xyra.dev → its first touch from signup_attribution
//     (ft_* since 2026-12, else the utm tags at the button); a site visit with
//     no signal at all is "direct"
//   any other account → its waitlist row's first touch if it has one, else
//     "unknown · <what the app stored>" (invite code, phone app, web sign-in)
//   waitlist-only rows → the waitlist row's first touch
type WaitlistTouch = { first_utm_source: string | null; first_utm_medium?: string | null; first_referrer?: string | null; referred_by: string | null };
function waitlistSource(w: WaitlistTouch): string | null {
  const src = normalizeSource(w.first_utm_source, w.first_referrer ?? null, { utmMedium: w.first_utm_medium ?? null });
  if (src !== "direct") return src;
  return w.referred_by ? "referral · code" : null;
}
// A code they came in with (sign-up link or redeemed in the app) replaces
// direct / unknown: "invite · CODE" (src/lib/codeSource.ts).
function accountSource(meta: Record<string, unknown> | undefined, provider: string | null, wl: WaitlistTouch | undefined, code: string | null, owners?: ReadonlyMap<string, string>): string {
  const a = accountAttribution(meta, provider);
  if (a.fromSite) return withCode(normalizeSource(a.first.utm_source, a.first.ref, { utmMedium: a.first.utm_medium }), code, owners);
  const fromWaitlist = wl ? waitlistSource(wl) : null;
  return withCode(fromWaitlist ?? `unknown · ${a.unknownReason}`, code, owners);
}

// Data layer for the admin Users tab — the alpha roster.
//
// Joins two databases by email:
//   • the XYRA APP project (service role): auth users + activity signals
//     (dashboards, items, chat, brain dumps, feedback, push tokens, billing,
//     and app_opened events: opening the web or phone app counts as use;
//     memories + notes, the memory meter (rpc memory_usage_all), and anything an outside AI does through the brain
//     MCP: writes via agent_events, reads via agent_tokens.last_used_at),
//     which AI each connection is (agent_tokens + its OAuth client, classifyAi),
//     and connected apps (user_integrations, apple_calendar_events, health_days)
//   • the marketing site's own project: the waitlist (alpha_status, invite
//     date, acquisition source)
//
// Everything is read-only. Activity is derived from row timestamps, plus the
// app's first-party app_opened events (product_events, sent by the app since
// 2026-10-27), so a visit that creates nothing still counts.

// ── Types ────────────────────────────────────────────────────────────────────

/**
 * Lifecycle bucket, computed from the most recent activity row or app open:
 *   active   – used the app in the last 7 days
 *   cooling  – 8–30 days since last activity
 *   dormant  – >30 days since last activity
 *   idle     – has an account but never created anything (no dashboards,
 *              chat, or brain dumps) — signed up and bounced
 *   invited  – on the waitlist with alpha_status invited/selected, no account yet
 *   waitlist – on the waitlist, not invited, no account
 */
export type UserStatus = "active" | "cooling" | "dormant" | "idle" | "invited" | "waitlist";

/**
 * How someone used Xyra in the last 30 days:
 *   app  – only inside the Xyra app (chat, dumps, boards, opens)
 *   ai   – only through an outside AI over the brain MCP (Claude, ChatGPT…)
 *   both – both
 *   none – neither in the last 30 days
 */
export type UseMode = "app" | "ai" | "both" | "none";

/** Billing bucket: from Stripe when the admin has a key, else the app's subscriptions.status (plans.ts). */
export type { Plan };

export type AlphaUser = {
  key: string; // auth user id, or `wl:<waitlist id>` for waitlist-only rows
  email: string;
  name: string | null;
  status: UserStatus;
  hasAccount: boolean;
  activated: boolean; // has at least one activity row
  signedUpAt: string | null; // auth.users.created_at
  lastSignInAt: string | null;
  lastActiveAt: string | null; // max(created_at) across activity tables and app opens
  daysSinceActive: number | null;
  activeDays30: number; // distinct days with activity or an app open in the last 30 days
  /** Active on each of the last 7 Chicago calendar days, oldest first, today last. */
  recent7: boolean[];
  webOpens30: number; // app_opened from the laptop web app, last 30 days
  phoneOpens30: number; // app_opened from the phone app, last 30 days
  memories: number; // user_facts the user (or their AI) added — background connector syncs excluded
  notes: number; // brain_notes, same rule
  // Memory meter (app db memory_usage_all, 2026-11-19): everything kept in the
  // brain, the unit pricing is built on. 1 per active fact, 1 per row on a
  // live board, 1 per 280 chars of a note. Every source counts, connectors too.
  stored: number;
  storedFacts: number;
  storedRows: number;
  storedNoteMemories: number;
  agentActions30: number; // MCP writes by outside AIs (agent_events), last 30 days
  agentLastUsedAt: string | null; // latest MCP call of any kind, reads included (agent_tokens.last_used_at)
  agentNames: string[]; // connected AIs that used the brain in the last 30 days
  dashboards: number;
  items: number;
  chats: number; // user-authored chat messages
  dumps: number; // ingestion_events (brain dumps / voice)
  feedback: number;
  pushEnabled: boolean;
  subscription: string | null; // Stripe's subscription status (or the app's, without Stripe)
  plan: Plan;
  /** The app's own subscriptions.status, whatever Stripe says. */
  appSubscription: string | null;
  /** The app gives paid features (status active) but Stripe has nothing paying. */
  planMismatch: boolean;
  /** Life areas of their memories and boards, and who wrote their memories. Counts only, no content. */
  usage: Usage;
  /** Outside AIs connected to their brain (agent_tokens not revoked), any time. */
  aisConnected: AiApp[];
  /** The same, one per connection: which AI, from which signal, its raw name, when connected / last used. */
  aiConnections: AiConnection[];
  /** Connected apps (calendars, mail, Granola, Canvas, Apple Health…), live ones, newest first (apps.ts). */
  apps: AppConnection[];
  internal: boolean; // team / test / hidden: left out of every number (isExcluded, src/lib/teamAccounts.ts)
  hidden: boolean; // hidden by hand (admin_hidden_people), so Unhide applies
  hiddenReason: string | null;
  lastEmailed: { subject: string; at: string } | null; // latest Email Ops send that reached them
  mode30: UseMode;
  appDays30: number; // distinct days used inside the app, last 30
  aiDays30: number; // distinct days an outside AI used the brain, last 30
  provider: string | null; // email / apple / google …
  // Waitlist side
  onWaitlist: boolean;
  waitlistedAt: string | null;
  alphaStatus: string | null;
  alphaInvitedAt: string | null;
  source: string | null;
  adminNotes: string | null;
  /** First run, first action, first AI, came back: user_activation_v1 or derived from rows. Null for waitlist-only rows. */
  act: Activation | null;
};

export type UsersData = {
  users: AlphaUser[];
  funnel: {
    waitlist: number;
    invited: number;
    accounts: number;
    activated: number;
    active7: number;
    active30: number;
  };
  byStatus: Record<UserStatus, number>;
  overview: Overview;
  /** user_activation_v1 was readable (tracking live). False = every activation field is derived from rows. */
  activationLive: boolean;
  /** admin_hidden_people exists (false = migration not run, Hide is unavailable). */
  hiddenReady: boolean;
  /** Where Plan came from: Stripe (source of truth) or the app's table (no Stripe key, or the read failed). */
  planSource: "stripe" | "app";
  generatedAt: string;
};

/** The "where are we" numbers. Team/test accounts are excluded throughout. */
export type Overview = {
  accounts: number;
  paying: number; // paying now, canceling included (as Revenue counts them)
  canceling: number; // paying, set to end at the period's close
  trial: number;
  comped: number;
  lapsed: number; // canceled / past_due: had a subscription, not paying now
  checkoutUnfinished: number; // started Stripe checkout, never paid (status incomplete)
  payingActive7: number;
  payingQuiet: number; // paying, nothing in 8+ days
  activated: number;
  active7: number;
  active7Prev: number; // active in the 7 days before that
  active30: number;
  newThisWeek: number; // accounts created in the last 7 days
  newStuck: number; // created in the last 14 days, nothing in the brain yet
  modes: Record<UseMode, number>; // accounts by 30-day use mode
  payingModes: Record<UseMode, number>; // same, paying only
  agents: { name: string; users: number }[]; // outside AIs used in the last 30 days
  /** Outside AIs connected (any time, not revoked): people per AI. */
  aiConnected: { app: AiApp; users: number }[];
  /** Real accounts with at least one AI connected. */
  aiConnectedUsers: number;
  /** What the "Other AI" connections call themselves: people per raw name. */
  aiOther: { name: string; users: number }[];
  /** Connected apps (connectors): people per app, and how many of those need to reconnect. */
  appsConnected: { app: AppKey; users: number; needsReconnect: number }[];
  /** Real accounts with at least one app connected. */
  appsConnectedUsers: number;
  /** What people use xyra for: areas, and who writes the memories. */
  usage: UsageOverview;
  /** Who wrote the memories saved in the last 7 / 30 / 60 / 90 days and all time. */
  writtenWindows: Record<WriterWindow, Record<Writer, number>>;
  /** Real accounts the app treats as paid while Stripe doesn't (planMismatch). */
  planMismatch: { key: string; name: string }[];
  weekly: { label: string; app: number; ai: number; both: number; signups: number }[]; // 8 rolling weeks, oldest first
  /** Every real account's active days (2 years) for the any-range actives chart. */
  activity: ActivityDays;
};

// ── Helpers ──────────────────────────────────────────────────────────────────

type Stamp = { user_id: string; created_at: string };

// Memories/notes written by cron connector syncs (Granola, Wispr, Apple
// Health weekly digests) land without the user doing anything, so they
// don't count as use. Everything else does: chat extraction, quick replies,
// and every `agent:<name>` write from an outside AI.
const isBackgroundSource = (src: string | null) => !!src && src.startsWith("connector");
// Written by an outside AI over MCP ("agent:claude", "agent:chatgpt" …).
const isAgentSource = (src: string | null) => !!src && src.startsWith("agent");

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// Test sign-ups (QA runs, smoke tests, demo seeds) inflate every count: they
// share the team bucket (isExcluded in src/lib/teamAccounts.ts, the same rule
// every tab uses); anything it misses is hidden by hand (Hide from stats).

const DAY = 86_400_000;

function daysAgo(iso: string | null, now: number): number | null {
  if (!iso) return null;
  return Math.floor((now - new Date(iso).getTime()) / DAY);
}

// Per-user rollup of one activity table: count, latest timestamp, and the set
// of active days in the trend window (56 days; "days used" counts the last 30).
class Rollup {
  count = new Map<string, number>();
  latest = new Map<string, string>();
  days = new Map<string, Set<string>>();
  constructor(private cutoff: number) {}
  add(row: Stamp) {
    const u = row.user_id;
    this.count.set(u, (this.count.get(u) ?? 0) + 1);
    const prev = this.latest.get(u);
    if (!prev || row.created_at > prev) this.latest.set(u, row.created_at);
    if (new Date(row.created_at).getTime() >= this.cutoff) {
      let s = this.days.get(u);
      if (!s) this.days.set(u, (s = new Set()));
      s.add(row.created_at.slice(0, 10));
    }
  }
}

const openClientPlatform = (c: string | null | undefined) => (c === "mobile" ? "phone" : c === "web" ? "web" : null);

function maxIso(...vals: (string | null | undefined)[]): string | null {
  let best: string | null = null;
  for (const v of vals) if (v && (!best || v > best)) best = v;
  return best;
}

// ── Fetch ────────────────────────────────────────────────────────────────────

/** The first column list the table accepts (newer columns first), or null if none: a missing migration loses columns, not the read. */
async function workingColumns(app: SupabaseClient, table: string, options: string[]): Promise<string | null> {
  for (const cols of options) {
    const { error } = await app.from(table).select(cols).range(0, 0);
    if (!error) return cols;
  }
  console.error(`admin/users ${table}: no readable columns`);
  return null;
}

/** Every outside-AI connection, with whatever identifies the app on the other end (activation.ts classifyAi). */
type TokenRow = {
  id?: string;
  user_id: string;
  name: string | null;
  created_at: string | null;
  revoked_at: string | null;
  last_used_at?: string | null;
  scopes?: string[] | null;
  oauth_client_id?: string | null;
  mcp_client_name?: string | null;
  mcp_client_version?: string | null;
  user_agent?: string | null;
};
async function fetchTokens(app: SupabaseClient): Promise<TokenRow[]> {
  const cols = await workingColumns(app, "agent_tokens", [
    // mcp_client_* / user_agent: app migration 20261203120000_agent_client_info.
    "id, user_id, name, created_at, revoked_at, last_used_at, scopes, oauth_client_id, mcp_client_name, mcp_client_version, user_agent",
    "id, user_id, name, created_at, revoked_at, last_used_at, scopes, oauth_client_id",
    "user_id, name, created_at, revoked_at",
  ]);
  if (!cols) return [];
  return fetchAll<TokenRow>((from, to) => app.from("agent_tokens").select(cols).range(from, to) as never, "agent_tokens/created");
}

/** What each OAuth app registered with the app's Supabase Auth (dynamic client registration). Read only. */
type OAuthClientInfo = { name: string | null; redirectUris: string[]; clientUri: string | null };
async function fetchOAuthClients(app: SupabaseClient, wanted: string[]): Promise<Map<string, OAuthClientInfo>> {
  const out = new Map<string, OAuthClientInfo>();
  const keep = (c: { client_id: string; client_name?: string | null; redirect_uris?: string[] | null; client_uri?: string | null }) =>
    out.set(c.client_id, { name: c.client_name ?? null, redirectUris: c.redirect_uris ?? [], clientUri: c.client_uri ?? null });
  try {
    for (let page: number | null = 1, n = 0; page && n < 50; n++) {
      const { data, error } = await app.auth.admin.oauth.listClients({ page, perPage: 1000 });
      if (error || !data) {
        if (error) console.error("admin/users oauth clients:", error.message);
        break;
      }
      for (const c of data.clients ?? []) keep(c);
      page = data.nextPage && data.nextPage !== page ? data.nextPage : null;
    }
    // Anything the listing missed (paging caps), one by one.
    const missing = wanted.filter((id) => !out.has(id)).slice(0, 300);
    await mapLimit(missing, 6, async (id) => {
      const { data } = await app.auth.admin.oauth.getClient(id).catch(() => ({ data: null }));
      if (data) keep(data);
    });
  } catch (e) {
    console.error("admin/users oauth clients:", e);
  }
  return out;
}

export async function fetchUsersData(): Promise<UsersData | null> {
  if (!supabaseAppAdmin) return null;
  const app = supabaseAppAdmin;
  const now = Date.now();
  const cutoff30 = now - 30 * DAY;
  const day30 = isoDay(cutoff30);
  const cutoffTrend = now - 730 * DAY; // two years of active days for the trend chart
  // Site DB: the hidden list and the send log (for "Last emailed").
  const sitePending = Promise.all([loadHiddenPeople(), loadRuns(), loadSendRows()]);

  const stamps = (table: string, extra?: (q: any) => any) =>
    fetchAll<Stamp>((from, to) => {
      let q = app.from(table).select("user_id, created_at");
      if (extra) q = extra(q);
      return q.order("created_at", { ascending: false }).range(from, to);
    }, table);

  const [
    authUsers,
    profileRows,
    dashRows,
    itemRows,
    chatRows,
    dumpRows,
    feedbackRows,
    openRows,
    factRows,
    noteRows,
    agentEventRows,
    allAgentTokenRows,
    meterRows,
    pushRows,
    subRows,
    waitlistRows,
    reminderRows,
    triggerRows,
    allTokenCreatedRows,
    activationView,
    boardFilingRows,
    stripeSubs,
    codesByUser,
  ] = await Promise.all([
    // Alpha scale: one page of up to 1000 auth users.
    app.auth.admin
      .listUsers({ page: 1, perPage: 1000 })
      .then((r) => r.data?.users ?? [])
      .catch((e) => {
        console.error("users/auth.listUsers:", e);
        return [];
      }),
    fetchAll<{ auth_id: string | null; name: string | null; email: string; created_at: string | null }>(
      (from, to) => app.from("users").select("auth_id, name, email, created_at").range(from, to),
      "users",
    ),
    stamps("dashboards"),
    stamps("dashboard_items"),
    stamps("chat_messages", (q) => q.eq("role", "user").eq("synthetic", false)),
    stamps("ingestion_events"),
    stamps("feedback"),
    // Opening the app (web or phone), at most one per device kind per 15 min.
    fetchAll<Stamp & { props: { client?: string } | null }>((from, to) =>
      app.from("product_events").select("user_id, created_at, props").eq("event_name", "app_opened")
        .order("created_at", { ascending: false }).range(from, to), "product_events/app_opened"),
    // The brain: memories and notes, minus background connector syncs.
    fetchAll<Stamp & { source: string | null; bucket: string | null; status: string | null }>((from, to) =>
      app.from("user_facts").select("user_id, created_at, source, bucket, status")
        .order("created_at", { ascending: false }).range(from, to), "user_facts"),
    fetchAll<Stamp & { source: string | null; bucket: string | null; status: string | null }>((from, to) =>
      app.from("brain_notes").select("user_id, created_at, source, bucket, status")
        .order("created_at", { ascending: false }).range(from, to), "brain_notes"),
    // Outside AIs (Claude, ChatGPT, …) through the brain MCP. Every write is
    // logged in agent_events (edits/moves/forgets included); reads only bump
    // the token's last_used_at (at most once per 5 min), so a read-only AI
    // shows as last-active but adds at most one day to Days/30.
    fetchAll<Stamp & { agent_name: string | null }>((from, to) =>
      app.from("agent_events").select("user_id, created_at, agent_name")
        .order("created_at", { ascending: false }).range(from, to), "agent_events"),
    fetchAll<{ user_id: string; name: string | null; last_used_at: string | null }>((from, to) =>
      app.from("agent_tokens").select("user_id, name, last_used_at").not("last_used_at", "is", null)
        .range(from, to), "agent_tokens"),
    fetchAll<{ user_id: string; facts: number; board_rows: number; note_memories: number; total: number }>((from, to) =>
      app.rpc("memory_usage_all").range(from, to), "memory_usage_all"),
    fetchAll<{ user_id: string }>((from, to) => app.from("push_tokens").select("user_id").range(from, to), "push_tokens"),
    fetchAll<{ user_id: string; status: string }>(
      (from, to) => app.from("subscriptions").select("user_id, status").range(from, to),
      "subscriptions",
    ),
    supabaseAdmin
      ? fetchAll<{
          id: number;
          email: string;
          name: string | null;
          created_at: string;
          first_utm_source: string | null;
          first_utm_medium?: string | null;
          first_referrer?: string | null;
          referred_by: string | null;
          alpha_status?: string | null;
          alpha_invited_at?: string | null;
          admin_notes?: string | null;
        }>(async (from, to) => {
          // alpha_* columns exist only after setup.sql §7 — fall back gracefully.
          const full = await supabaseAdmin!
            .from("waitlist")
            .select("id, email, name, created_at, first_utm_source, first_utm_medium, first_referrer, referred_by, alpha_status, alpha_invited_at, admin_notes")
            .range(from, to);
          if (!full.error) return full;
          return supabaseAdmin!
            .from("waitlist")
            .select("id, email, name, created_at, first_utm_source, referred_by")
            .range(from, to);
        }, "waitlist")
      : Promise.resolve([]),
    // First-action fallbacks (until user_activation_v1 is live).
    stamps("reminders"),
    stamps("triggers"),
    // When each outside AI was connected, and what identifies it. Separate
    // from the read above so a missing column can't take last_used_at down.
    fetchTokens(app),
    fetchActivationView(app),
    // Board filing for "what people use xyra for": its own read, so a missing
    // column only loses the areas, never the board counts above. The title is
    // matched against area words in usage.ts and never leaves this function.
    fetchAll<{ user_id: string; type: string | null; title: string | null; life_area: string | null; brain_bucket: string | null; deleted: boolean | null }>((from, to) =>
      app.from("dashboards").select("user_id, type, title, life_area, brain_bucket:metadata->>brain_bucket, deleted").range(from, to), "dashboards/filing"),
    // Stripe is the source of truth for plans (Revenue tab); null = no key.
    fetchStripeSubs().catch((e) => {
      console.error("users/stripe subscriptions:", e);
      return null;
    }),
    loadCodesByUser(),
  ]);
  // Whose code (a person's invite code → their first name): "invite · CODE (Name)".
  const codeOwners = await loadCodeOwners(authUsers);
  // The iPhone widget key lives in agent_tokens too; it is not an AI and its refreshes are not use.
  const agentTokenRows = aiTokensOnly(allAgentTokenRows);
  const tokenCreatedRows = aiTokensOnly(allTokenCreatedRows);

  // Connected apps (apps.ts): connector rows, plus the two the phone syncs
  // without one. Provider, status and dates only, never tokens. And the OAuth
  // apps behind AI connections, for their registered name and redirect host.
  const [integrationRows, appleCalRows, healthRows, oauthClients] = await Promise.all([
    workingColumns(app, "user_integrations", ["user_id, provider, status, created_at, last_sync_at", "user_id, provider, created_at"]).then((cols) =>
      cols ? fetchAll<IntegrationRow>((from, to) => app.from("user_integrations").select(cols).range(from, to) as never, "user_integrations") : [],
    ),
    fetchAllParallel<{ user_id: string; synced_at: string | null }>((from, to) =>
      app.from("apple_calendar_events").select("user_id, synced_at").order("user_id").order("event_key").range(from, to), "apple_calendar_events"),
    fetchAllParallel<{ user_id: string; updated_at: string | null }>((from, to) =>
      app.from("health_days").select("user_id, updated_at").order("user_id").order("day").range(from, to), "health_days"),
    fetchOAuthClients(app, [...new Set(tokenCreatedRows.map((t) => t.oauth_client_id).filter((id): id is string => !!id))]),
  ]);
  const appsById = buildAppConnections(integrationRows, spans(appleCalRows, (r) => r.synced_at), spans(healthRows, (r) => r.updated_at));

  // Which AI each connection is, from every stored signal (activation.ts classifyAi).
  const identify = (t: TokenRow): AiIdentity => {
    const c = t.oauth_client_id ? oauthClients.get(t.oauth_client_id) : undefined;
    return classifyAi({ name: t.name, clientName: c?.name, redirectUris: c?.redirectUris, clientUri: c?.clientUri, mcpClient: t.mcp_client_name, userAgent: t.user_agent });
  };
  const tokenIds = tokenCreatedRows.map((t) => ({ t, id: identify(t) }));

  const [hidden, { runs: sendRuns }, sendRows] = await sitePending;
  const lastEmailed = lastEmailedByEmail(sendRows ?? [], sendRuns);
  const emailedOf = (email: string) => {
    const l = lastEmailed.get(email);
    return l ? { subject: l.subject, at: l.at } : null;
  };
  const hiddenReason = new Map(hidden.rows.map((r) => [r.email, r.reason]));
  const hiddenById = new Map(hidden.rows.filter((r) => r.userId).map((r) => [r.userId!, r.reason]));

  const dash = new Rollup(cutoffTrend);
  const items = new Rollup(cutoffTrend);
  const chats = new Rollup(cutoffTrend);
  const dumps = new Rollup(cutoffTrend);
  const fb = new Rollup(cutoffTrend);
  for (const r of dashRows) dash.add(r);
  for (const r of itemRows) items.add(r);
  for (const r of chatRows) chats.add(r);
  for (const r of dumpRows) dumps.add(r);
  for (const r of feedbackRows) fb.add(r);
  // Facts/notes count as activity whoever wrote them; for the app-vs-AI split
  // the ones an outside AI wrote also land in agentBrain.
  const facts = new Rollup(cutoffTrend);
  const notes = new Rollup(cutoffTrend);
  const agentBrain = new Rollup(cutoffTrend);
  const appBrain = new Rollup(cutoffTrend);
  for (const r of [...factRows, ...noteRows]) {
    if (isBackgroundSource(r.source)) continue;
    (isAgentSource(r.source) ? agentBrain : appBrain).add(r);
  }
  for (const r of factRows) if (!isBackgroundSource(r.source)) facts.add(r);
  for (const r of noteRows) if (!isBackgroundSource(r.source)) notes.add(r);
  const agentWrites = new Rollup(cutoffTrend);
  const agentUse = new Rollup(cutoffTrend); // reads + writes, one stamp per token
  const agentWrites30 = new Map<string, number>();
  const agentNames = new Map<string, Set<string>>();
  const nameAgent = (u: string, n: string | null) => {
    if (!n) return;
    let s = agentNames.get(u);
    if (!s) agentNames.set(u, (s = new Set()));
    s.add(n);
  };
  for (const r of agentEventRows) {
    if (isWidgetToken(r.agent_name)) continue; // widget to-do ticks are phone use, not their AI
    agentWrites.add(r);
    if (new Date(r.created_at).getTime() < cutoff30) continue;
    agentWrites30.set(r.user_id, (agentWrites30.get(r.user_id) ?? 0) + 1);
    nameAgent(r.user_id, r.agent_name);
  }
  for (const t of agentTokenRows) {
    if (!t.last_used_at) continue;
    agentUse.add({ user_id: t.user_id, created_at: t.last_used_at });
    if (new Date(t.last_used_at).getTime() >= cutoff30) nameAgent(t.user_id, t.name);
  }
  const opens = new Rollup(cutoffTrend);
  const webOpens = new Map<string, number>();
  const phoneOpens = new Map<string, number>();
  for (const r of openRows) {
    opens.add(r);
    if (new Date(r.created_at).getTime() < cutoff30) continue;
    const by = r.props?.client === "web" ? webOpens : r.props?.client === "mobile" ? phoneOpens : null;
    if (by) by.set(r.user_id, (by.get(r.user_id) ?? 0) + 1);
  }

  const meterByUser = new Map(meterRows.map((m) => [m.user_id, m]));

  // Chicago calendar days with any activity in the last ~8 days, for the
  // roster's 7-day strip. Same sources as lastActiveAt.
  const recentCut = now - 8 * DAY;
  const recentByUser = new Map<string, Set<string>>();
  const markRecent = (u: string, at: string | null | undefined) => {
    if (!at) return;
    const t = new Date(at).getTime();
    if (!(t >= recentCut)) return;
    let s = recentByUser.get(u);
    if (!s) recentByUser.set(u, (s = new Set()));
    s.add(chicagoDay(t));
  };
  for (const rows of [dashRows, itemRows, chatRows, dumpRows, openRows, agentEventRows]) for (const r of rows) markRecent(r.user_id, r.created_at);
  for (const r of [...factRows, ...noteRows]) if (!isBackgroundSource(r.source)) markRecent(r.user_id, r.created_at);
  for (const t of agentTokenRows) markRecent(t.user_id, t.last_used_at);
  const NO_RECENT: ReadonlySet<string> = new Set();

  // Per-user timestamps for the activation record (activation.ts): every
  // moment of activity, and the earliest of each kind of first action.
  const toMs = (iso: string) => new Date(iso).getTime();
  const group = (rows: { user_id: string; created_at: string }[]) => {
    const m = new Map<string, number[]>();
    for (const r of rows) {
      const list = m.get(r.user_id);
      if (list) list.push(toMs(r.created_at));
      else m.set(r.user_id, [toMs(r.created_at)]);
    }
    return m;
  };
  const kept = <T extends { source: string | null }>(rows: T[]) => rows.filter((r) => !isBackgroundSource(r.source));
  const tsDash = group(dashRows), tsItems = group(itemRows), tsChats = group(chatRows), tsDumps = group(dumpRows);
  const tsFacts = group(kept(factRows)), tsNotes = group(kept(noteRows)), tsRem = group([...reminderRows, ...triggerRows]);
  const tsOpens = group(openRows), tsAgent = group(agentEventRows);
  const tsAgentRead = group(agentTokenRows.flatMap((t) => (t.last_used_at ? [{ user_id: t.user_id, created_at: t.last_used_at }] : [])));
  const firstOpenClient = new Map<string, { at: number; client: string | null }>();
  for (const r of openRows) {
    const t = toMs(r.created_at);
    const prev = firstOpenClient.get(r.user_id);
    if (!prev || t < prev.at) firstOpenClient.set(r.user_id, { at: t, client: r.props?.client ?? null });
  }
  // Outside-AI connections: when the token was made; for users with no dated
  // token, their first MCP write stands in for it.
  const aiConnects = new Map<string, { name: string | null; at: number; app?: AiApp }[]>();
  const addConnect = (u: string, name: string | null, at: number, app?: AiApp) => {
    const l = aiConnects.get(u);
    if (l) l.push({ name, at, app });
    else aiConnects.set(u, [{ name, at, app }]);
  };
  for (const { t, id } of tokenIds) if (t.created_at) addConnect(t.user_id, t.name, toMs(t.created_at), id.app);
  const datedTokenUsers = new Set(aiConnects.keys());
  for (const r of agentEventRows) if (!datedTokenUsers.has(r.user_id)) addConnect(r.user_id, r.agent_name, toMs(r.created_at));

  const profileByAuth = new Map<string, { name: string | null; created_at: string | null }>();
  for (const p of profileRows) if (p.auth_id) profileByAuth.set(p.auth_id, { name: p.name, created_at: p.created_at });
  const pushUsers = new Set(pushRows.map((r) => r.user_id));
  const subByUser = new Map(subRows.map((r) => [r.user_id, r.status]));

  // Stripe subscriptions per account: by the app user id the app stamps on
  // the customer at checkout, else by email.
  const stripeOn = stripeSubs !== null;
  const stripeById = new Map<string, RevenueSub[]>();
  const stripeByEmail = new Map<string, RevenueSub[]>();
  const push = <K,>(m: Map<K, RevenueSub[]>, k: K, v: RevenueSub) => {
    const l = m.get(k);
    if (l) l.push(v);
    else m.set(k, [v]);
  };
  for (const sub of stripeSubs ?? []) {
    if (sub.userId) push(stripeById, sub.userId, sub);
    else if (sub.email) push(stripeByEmail, sub.email.trim().toLowerCase(), sub);
  }
  const planFor = (id: string, email: string) => {
    const subs = [...(stripeById.get(id) ?? []), ...(stripeByEmail.get(email) ?? [])];
    return resolvePlan(subByUser.get(id), stripePlan(subs), stripeOn);
  };

  // What people use xyra for: areas (memories by bucket, boards by the app's
  // Brain filing) and who wrote each memory. Live memories only.
  const usageBy = new Map<string, UsageTally>();
  const tally = (u: string) => {
    let t = usageBy.get(u);
    if (!t) usageBy.set(u, (t = new UsageTally()));
    return t;
  };
  for (const r of [...factRows, ...noteRows]) if ((r.status ?? "active") === "active") tally(r.user_id).memory(r.bucket, r.source);
  for (const d of boardFilingRows) if (!d.deleted) tally(d.user_id).board({ type: d.type, title: d.title, life_area: d.life_area, bucket: d.brain_bucket });
  const aiConnsById = new Map<string, AiConnection[]>();
  for (const { t, id } of tokenIds) {
    if (t.revoked_at) continue;
    const conn: AiConnection = {
      app: id.app,
      name: t.name ?? "",
      via: id.via,
      evidence: id.evidence,
      host: id.host,
      oauth: !!t.oauth_client_id,
      writes: (t.scopes ?? []).includes("write"),
      connectedAt: t.created_at,
      lastUsedAt: t.last_used_at ?? null,
      mcpClient: t.mcp_client_name ? `${t.mcp_client_name}${t.mcp_client_version ? ` ${t.mcp_client_version}` : ""}` : null,
      userAgent: t.user_agent ?? null,
    };
    const l = aiConnsById.get(t.user_id);
    if (l) l.push(conn);
    else aiConnsById.set(t.user_id, [conn]);
  }
  for (const l of aiConnsById.values()) l.sort((a, b) => (b.connectedAt ?? "").localeCompare(a.connectedAt ?? ""));

  const waitlistByEmail = new Map(waitlistRows.map((w) => [w.email.trim().toLowerCase(), w]));

  const users: AlphaUser[] = [];
  const seenEmails = new Set<string>();
  const appDaysById = new Map<string, Set<string>>();
  const aiDaysById = new Map<string, Set<string>>();
  // Days they put something in (by hand or through their AI): no opens, no AI reads.
  const actionDaysById = new Map<string, Set<string>>();

  for (const u of authUsers) {
    const email = (u.email ?? "").toLowerCase();
    if (!email) continue;
    seenEmails.add(email);
    const id = u.id;
    const wl = waitlistByEmail.get(email);
    const lastActiveAt = maxIso(
      dash.latest.get(id), items.latest.get(id), chats.latest.get(id), dumps.latest.get(id), opens.latest.get(id),
      facts.latest.get(id), notes.latest.get(id), agentWrites.latest.get(id), agentUse.latest.get(id),
    );
    const nDash = dash.count.get(id) ?? 0;
    const nItems = items.count.get(id) ?? 0;
    const nChats = chats.count.get(id) ?? 0;
    const nDumps = dumps.count.get(id) ?? 0;
    const nFacts = facts.count.get(id) ?? 0;
    const nNotes = notes.count.get(id) ?? 0;
    const nAgentWrites = agentWrites.count.get(id) ?? 0;
    // Putting something in the brain counts, whoever typed it — the app or an outside AI.
    const activated = nDash + nItems + nChats + nDumps + nFacts + nNotes + nAgentWrites > 0;
    const since = daysAgo(lastActiveAt, now);
    const meter = meterByUser.get(id);

    // Days in the app vs days an outside AI used the brain (56-day window).
    const appDaySet = new Set<string>();
    for (const r of [dash, items, chats, dumps, opens, appBrain]) for (const d of r.days.get(id) ?? []) appDaySet.add(d);
    const aiDaySet = new Set<string>();
    for (const r of [agentWrites, agentUse, agentBrain]) for (const d of r.days.get(id) ?? []) aiDaySet.add(d);
    appDaysById.set(id, appDaySet);
    aiDaysById.set(id, aiDaySet);
    const actionDaySet = new Set<string>();
    for (const r of [dash, items, chats, dumps, appBrain, agentWrites, agentBrain]) for (const d of r.days.get(id) ?? []) actionDaySet.add(d);
    actionDaysById.set(id, actionDaySet);
    const in30 = (set: Set<string>) => [...set].filter((d) => d >= day30).length;
    const activeDaySet = new Set([...appDaySet, ...aiDaySet].filter((d) => d >= day30));
    const appDays30 = in30(appDaySet);
    const aiDays30 = in30(aiDaySet);
    const mode30: UseMode = appDays30 && aiDays30 ? "both" : appDays30 ? "app" : aiDays30 ? "ai" : "none";

    // "Activated" = created something (in the app or through an AI); opening
    // the app or an AI reading the brain keeps an account active (and out of idle).
    let status: UserStatus;
    if (!activated && !opens.latest.has(id) && !agentUse.latest.has(id)) status = "idle";
    else if (since !== null && since <= 7) status = "active";
    else if (since !== null && since <= 30) status = "cooling";
    else status = "dormant";

    const provider =
      (u.app_metadata?.provider as string | undefined) ??
      (Array.isArray(u.app_metadata?.providers) ? (u.app_metadata!.providers as string[])[0] : null) ??
      null;

    users.push({
      key: id,
      email,
      name: profileByAuth.get(id)?.name ?? (u.user_metadata?.name as string | undefined) ?? wl?.name ?? null,
      status,
      hasAccount: true,
      activated,
      signedUpAt: u.created_at ?? null,
      lastSignInAt: u.last_sign_in_at ?? null,
      lastActiveAt,
      daysSinceActive: since,
      activeDays30: activeDaySet.size,
      recent7: recentDays(recentByUser.get(id) ?? NO_RECENT, now),
      webOpens30: webOpens.get(id) ?? 0,
      phoneOpens30: phoneOpens.get(id) ?? 0,
      memories: nFacts,
      notes: nNotes,
      stored: Number(meter?.total ?? 0),
      storedFacts: Number(meter?.facts ?? 0),
      storedRows: Number(meter?.board_rows ?? 0),
      storedNoteMemories: Number(meter?.note_memories ?? 0),
      agentActions30: agentWrites30.get(id) ?? 0,
      agentLastUsedAt: maxIso(agentUse.latest.get(id), agentWrites.latest.get(id)),
      agentNames: [...(agentNames.get(id) ?? [])],
      dashboards: nDash,
      items: nItems,
      chats: nChats,
      dumps: nDumps,
      feedback: fb.count.get(id) ?? 0,
      pushEnabled: pushUsers.has(id),
      ...(() => {
        const p = planFor(id, email);
        return { subscription: p.subscription, plan: p.plan, planMismatch: p.mismatch };
      })(),
      appSubscription: subByUser.get(id) ?? null,
      usage: usageBy.get(id)?.done() ?? emptyUsage(),
      aisConnected: [...new Set((aiConnsById.get(id) ?? []).map((c) => c.app))],
      aiConnections: aiConnsById.get(id) ?? [],
      apps: appsById.get(id) ?? [],
      internal: isExcluded(email, hidden, id),
      hidden: isHidden(email, hidden, id),
      hiddenReason: hiddenReason.get(email) ?? hiddenById.get(id) ?? null,
      lastEmailed: emailedOf(email),
      mode30,
      appDays30,
      aiDays30,
      provider,
      onWaitlist: !!wl,
      waitlistedAt: wl?.created_at ?? null,
      alphaStatus: wl?.alpha_status ?? null,
      alphaInvitedAt: wl?.alpha_invited_at ?? null,
      source: accountSource(u.user_metadata, provider, wl, accountCode(u.user_metadata, id, codesByUser), codeOwners),
      adminNotes: wl?.admin_notes ?? null,
      act: buildActivation(
        activationView?.get(id),
        {
          signupAt: u.created_at,
          firsts: {
            board: earliest(tsDash.get(id), tsItems.get(id)),
            memory: earliest(tsFacts.get(id), tsDumps.get(id)),
            note: earliest(tsNotes.get(id)),
            chat: earliest(tsChats.get(id)),
            reminder: earliest(tsRem.get(id)),
            connect: earliest((aiConnects.get(id) ?? []).map((c) => c.at)),
          },
          activity: [
            ...(tsDash.get(id) ?? []), ...(tsItems.get(id) ?? []), ...(tsChats.get(id) ?? []), ...(tsDumps.get(id) ?? []),
            ...(tsFacts.get(id) ?? []), ...(tsNotes.get(id) ?? []), ...(tsRem.get(id) ?? []), ...(tsOpens.get(id) ?? []),
            ...(tsAgent.get(id) ?? []), ...(tsAgentRead.get(id) ?? []),
          ],
          aiConnects: aiConnects.get(id),
          boards: tsDash.get(id),
          memories: tsFacts.get(id),
          activated,
          meta: u.user_metadata ?? null,
          provider,
          handoff: accountAttribution(u.user_metadata, provider).handoff,
          platformHint: openClientPlatform(firstOpenClient.get(id)?.client),
        },
        now,
      ),
    });
  }

  // Waitlist people who never created an account.
  for (const w of waitlistRows) {
    const email = w.email.trim().toLowerCase();
    if (seenEmails.has(email)) continue;
    seenEmails.add(email);
    const invited = w.alpha_status === "invited" || w.alpha_status === "selected";
    users.push({
      key: `wl:${w.id}`,
      email,
      name: w.name,
      status: invited ? "invited" : "waitlist",
      hasAccount: false,
      activated: false,
      signedUpAt: null,
      lastSignInAt: null,
      lastActiveAt: null,
      daysSinceActive: null,
      activeDays30: 0,
      recent7: Array(7).fill(false),
      webOpens30: 0,
      phoneOpens30: 0,
      memories: 0,
      notes: 0,
      stored: 0,
      storedFacts: 0,
      storedRows: 0,
      storedNoteMemories: 0,
      agentActions30: 0,
      agentLastUsedAt: null,
      agentNames: [],
      dashboards: 0,
      items: 0,
      chats: 0,
      dumps: 0,
      feedback: 0,
      pushEnabled: false,
      subscription: null,
      plan: "free",
      appSubscription: null,
      planMismatch: false,
      usage: emptyUsage(),
      aisConnected: [],
      aiConnections: [],
      apps: [],
      internal: isExcluded(email, hidden),
      hidden: isHidden(email, hidden),
      hiddenReason: hiddenReason.get(email) ?? null,
      lastEmailed: emailedOf(email),
      mode30: "none",
      appDays30: 0,
      aiDays30: 0,
      provider: null,
      onWaitlist: true,
      waitlistedAt: w.created_at,
      alphaStatus: w.alpha_status ?? null,
      alphaInvitedAt: w.alpha_invited_at ?? null,
      source: waitlistSource(w) ?? "direct",
      adminNotes: w.admin_notes ?? null,
      act: null,
    });
  }

  // Most recently active first; accounts before waitlist-only rows.
  users.sort((a, b) => {
    if (a.hasAccount !== b.hasAccount) return a.hasAccount ? -1 : 1;
    const la = a.lastActiveAt ?? a.signedUpAt ?? a.waitlistedAt ?? "";
    const lb = b.lastActiveAt ?? b.signedUpAt ?? b.waitlistedAt ?? "";
    return lb.localeCompare(la);
  });

  const byStatus: Record<UserStatus, number> = { active: 0, cooling: 0, dormant: 0, idle: 0, invited: 0, waitlist: 0 };
  // Counts leave out team, test and hidden people; only the roster lists them
  // (behind "Show team"), so hidden people can be unhidden.
  for (const u of users) if (!u.internal) byStatus[u.status] += 1;

  const accounts = users.filter((u) => u.hasAccount);
  const real = accounts.filter((u) => !u.internal);
  const realWaitlist = waitlistRows.filter((w) => !isExcluded(w.email, hidden));
  const paying = real.filter((u) => isPaying(u.plan));
  const ais = aiOverview(real);
  const countModes = (list: AlphaUser[]) => {
    const m: Record<UseMode, number> = { app: 0, ai: 0, both: 0, none: 0 };
    for (const u of list) m[u.mode30] += 1;
    return m;
  };
  const agentUsers = new Map<string, number>();
  for (const u of real) {
    for (const n of new Set(u.agentNames.map((a) => a.trim().toLowerCase()))) agentUsers.set(n, (agentUsers.get(n) ?? 0) + 1);
  }

  // Did this user do anything (app or AI) on a day in (from, to]?
  const usedBetween = (id: string, from: string, to: string) => {
    const hit = (set?: Set<string>) => !!set && [...set].some((d) => d > from && d <= to);
    return { app: hit(appDaysById.get(id)), ai: hit(aiDaysById.get(id)) };
  };
  // Rolling weeks, oldest first; the last bar is the 7 days ending today. A
  // user counts once per week, in the bucket for how they used Xyra that week.
  const weekly: Overview["weekly"] = [];
  for (let w = 7; w >= 0; w--) {
    const from = isoDay(now - (w + 1) * 7 * DAY);
    const to = isoDay(now - w * 7 * DAY);
    let app = 0, ai = 0, both = 0, signups = 0;
    for (const u of real) {
      const su = u.signedUpAt?.slice(0, 10);
      if (su && su > from && su <= to) signups++;
      const x = usedBetween(u.key, from, to);
      if (x.app && x.ai) both++;
      else if (x.app) app++;
      else if (x.ai) ai++;
    }
    const start = new Date(now - (w + 1) * 7 * DAY + DAY);
    weekly.push({ label: w === 0 ? "This wk" : start.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }), app, ai, both, signups });
  }
  const prevFrom = isoDay(now - 14 * DAY), prevTo = isoDay(now - 7 * DAY);

  const overview: Overview = {
    accounts: real.length,
    paying: paying.length,
    canceling: real.filter((u) => u.plan === "canceling").length,
    trial: real.filter((u) => u.plan === "trial").length,
    comped: real.filter((u) => u.plan === "comped").length,
    lapsed: real.filter((u) => u.plan === "lapsed" && u.subscription !== "incomplete").length,
    checkoutUnfinished: real.filter((u) => u.subscription === "incomplete").length,
    payingActive7: paying.filter((u) => u.daysSinceActive !== null && u.daysSinceActive <= 7).length,
    payingQuiet: paying.filter((u) => u.daysSinceActive === null || u.daysSinceActive > 7).length,
    activated: real.filter((u) => u.activated).length,
    active7: real.filter((u) => u.daysSinceActive !== null && u.daysSinceActive <= 7).length,
    active7Prev: real.filter((u) => { const x = usedBetween(u.key, prevFrom, prevTo); return x.app || x.ai; }).length,
    active30: real.filter((u) => u.daysSinceActive !== null && u.daysSinceActive <= 30).length,
    newThisWeek: real.filter((u) => { const d = daysAgo(u.signedUpAt, now); return d !== null && d < 7; }).length,
    newStuck: real.filter((u) => { const d = daysAgo(u.signedUpAt, now); return d !== null && d < 14 && !u.activated; }).length,
    modes: countModes(real),
    payingModes: countModes(paying),
    agents: [...agentUsers.entries()].map(([name, users]) => ({ name, users })).sort((a, b) => b.users - a.users),
    aiConnected: ais.apps,
    aiConnectedUsers: real.filter((u) => u.aisConnected.length > 0).length,
    aiOther: ais.otherNames,
    appsConnected: appsOverview(real),
    appsConnectedUsers: real.filter((u) => u.apps.length > 0).length,
    usage: usageOverview(real),
    writtenWindows: writtenByWindow([...factRows, ...noteRows], new Set(real.map((u) => u.key)), now),
    planMismatch: real.filter((u) => u.planMismatch).map((u) => ({ key: u.key, name: u.name ?? u.email })),
    weekly,
    activity: activityDays(real, appDaysById, aiDaysById, actionDaysById, now),
  };

  return {
    users,
    funnel: {
      waitlist: realWaitlist.length,
      invited: realWaitlist.filter((w) => w.alpha_status === "invited" || w.alpha_status === "selected").length,
      accounts: real.length,
      activated: real.filter((u) => u.activated).length,
      active7: real.filter((u) => u.daysSinceActive !== null && u.daysSinceActive <= 7).length,
      active30: real.filter((u) => u.daysSinceActive !== null && u.daysSinceActive <= 30).length,
    },
    byStatus,
    overview,
    activationLive: activationView !== null,
    hiddenReady: hidden.ready,
    planSource: stripeOn ? "stripe" : "app",
    generatedAt: new Date(now).toISOString(),
  };
}

/** Active days per real account as day numbers from two years ago (see actives.ts). */
function activityDays(
  real: { key: string; signedUpAt: string | null }[],
  appDays: Map<string, Set<string>>,
  aiDays: Map<string, Set<string>>,
  actionDays: Map<string, Set<string>>,
  now: number,
): ActivityDays {
  const start = isoDay(now - 729 * DAY);
  const base = Date.parse(`${start}T00:00:00Z`);
  const num = (iso: string) => Math.round((Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) - base) / DAY);
  const today = num(isoDay(now));
  const days = (set?: Set<string>) => [...(set ?? [])].map(num).filter((d) => d >= 0 && d <= today).sort((a, b) => a - b);
  return {
    start,
    today,
    users: real.map((u) => {
      const s = u.signedUpAt ? num(u.signedUpAt) : null;
      return { a: days(appDays.get(u.key)), i: days(aiDays.get(u.key)), x: days(actionDays.get(u.key)), s: s !== null && s >= 0 && s <= today ? s : null };
    }),
  };
}
