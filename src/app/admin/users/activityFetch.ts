import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { aiTokensOnly } from "@/lib/agentTokens";
import { fetchAll } from "@/lib/fetchAll";
import { loadPersonSends, loadRuns } from "../growth/email/history";
import { runIndex } from "../growth/email/audiences";
import { sampleUsers } from "./sample";
import {
  bucketOfClient,
  bucketOfItem,
  bucketOfMemorySource,
  buildSeries,
  sampleActivity,
  type ActivityEvent,
  type ActivitySeries,
  type EmailSend,
} from "./activitySeries";

// Server-only, READ-ONLY: one person's last 90 days of use, by day and by
// how (activitySeries.ts says which table lands in which bucket), plus every
// Email Ops send that reached them. Read when the Roster drawer opens, so the
// page payload stays the same size.

const DAY = 86_400_000;
const SPAN = 90;

type Stamp = { created_at: string };

export async function fetchPersonActivity(userId: string, now = Date.now()): Promise<ActivitySeries | null> {
  if (!supabaseAppAdmin) return null;
  const app = supabaseAppAdmin;
  // A day of slack so the first Chicago day is whole.
  const since = new Date(now - (SPAN + 1) * DAY).toISOString();

  const rows = <T extends Stamp>(table: string, cols: string, extra?: (q: any) => any) =>
    fetchAll<T>((from, to) => {
      // Column lists vary per table, so the builder is untyped here (rows are typed by T).
      let q: any = app.from(table).select(cols).eq("user_id", userId).gte("created_at", since);
      if (extra) q = extra(q);
      return q.order("created_at", { ascending: true }).range(from, to) as PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
    }, `users/activity/${table}`);

  const userPending = app.auth.admin.getUserById(userId).then(
    (r) => r.data?.user ?? null,
    (e) => {
      console.error("users/activity getUserById:", e);
      return null;
    },
  );

  const [user, productRows, dashRows, itemRows, chatRows, dumpRows, factRows, noteRows, reminderRows, agentRows, tokenRows] = await Promise.all([
    userPending,
    rows<Stamp & { props: { client?: string } | null }>("product_events", "created_at, props"),
    rows<Stamp>("dashboards", "created_at"),
    rows<Stamp & { id: string; src: string | null }>("dashboard_items", "id, created_at, src:metadata->>source"),
    rows<Stamp>("chat_messages", "created_at", (q) => q.eq("role", "user").eq("synthetic", false)),
    rows<Stamp>("ingestion_events", "created_at"),
    rows<Stamp & { source: string | null }>("user_facts", "created_at, source"),
    rows<Stamp & { source: string | null }>("brain_notes", "created_at, source"),
    rows<Stamp>("reminders", "created_at"),
    rows<Stamp & { target_table: string | null; target_id: string | null }>("agent_events", "created_at, target_table, target_id"),
    fetchAll<{ name: string | null; last_used_at: string | null }>(
      (from, to) => app.from("agent_tokens").select("name, last_used_at").eq("user_id", userId).not("last_used_at", "is", null).range(from, to),
      "users/activity/agent_tokens",
    ),
  ]);
  if (!user) return null;

  const ms = (iso: string) => new Date(iso).getTime();
  const events: ActivityEvent[] = [];
  const add = (iso: string | null | undefined, bucket: Bucket | null, ai?: ActivityEvent["ai"]) => {
    if (iso && bucket) events.push({ at: ms(iso), bucket, ...(ai ? { ai } : {}) });
  };
  type Bucket = ActivityEvent["bucket"];

  for (const r of productRows) add(r.created_at, bucketOfClient(r.props?.client));
  for (const r of [...dashRows, ...chatRows, ...dumpRows, ...reminderRows]) add(r.created_at, "app");
  const agentItems = new Set(agentRows.filter((r) => r.target_table === "dashboard_items" && r.target_id).map((r) => r.target_id!));
  for (const r of itemRows) add(r.created_at, bucketOfItem(r.src, agentItems.has(r.id)));
  for (const r of [...factRows, ...noteRows]) {
    const b = bucketOfMemorySource(r.source);
    add(r.created_at, b, b === "ai" ? "fact" : undefined);
  }
  for (const r of agentRows) add(r.created_at, "ai", "write");
  for (const t of aiTokensOnly(tokenRows)) add(t.last_used_at, "ai", "read"); // not the iPhone widget key

  return buildSeries({ now, signupAt: user.created_at ? ms(user.created_at) : null, events, emails: await sendsTo(user.email ?? ""), span: SPAN });
}

/** Every Email Ops send that reached this address (status "sent"), with its subject. */
async function sendsTo(email: string): Promise<EmailSend[]> {
  const address = email.trim().toLowerCase();
  if (!address.includes("@")) return [];
  const [sends, { runs }] = await Promise.all([loadPersonSends(address), loadRuns()]);
  const runOf = runIndex(runs);
  const out: EmailSend[] = [];
  for (const row of sends ?? []) {
    if (row.status !== "sent" || row.email !== address) continue;
    const run = runOf(row);
    const at = row.at ?? run?.at ?? null;
    if (at) out.push({ at: new Date(at).getTime(), subject: run?.subject || row.campaignKey });
  }
  return out;
}

/** ?demo=1: the sample person's synthetic days (no database read). */
export function samplePersonActivity(key: string, now = Date.now()): ActivitySeries | null {
  const u = sampleUsers().users.find((x) => x.key === key);
  if (!u || !u.hasAccount) return null;
  const signupAt = u.signedUpAt ? new Date(u.signedUpAt).getTime() : null;
  const { events, emails } = sampleActivity(key, now, signupAt);
  return buildSeries({ now, signupAt, events, emails, span: SPAN });
}
