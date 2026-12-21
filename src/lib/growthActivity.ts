import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isMissingTableError } from "@/lib/hiddenPeople";
import {
  CHANNELS,
  COUNT_MAX,
  EMPTY_TOTALS,
  GROWTH_ACTIVITY_SQL,
  KINDS,
  SOURCES,
  AUDIENCES,
  activityKey,
  countedIds,
  dayBound,
  summarizeActivity,
  type ActivityInput,
  type ActivityRow,
  type ActivityTotals,
  type Channel,
  type Kind,
  type Source,
  type Audience,
} from "@/lib/growthActivityShared";

// Server-only: the growth activity log (site table growth_activity,
// supabase/migrations/2026-12-09-growth-activity.sql). The pure half (types,
// validation, totals, summary lines) is in growthActivityShared.ts.
//
// Until that migration is run the table doesn't exist: every read and write
// answers { setupNeeded: true } and the admin shows GROWTH_ACTIVITY_SETUP.

export * from "@/lib/growthActivityShared";
export { activityTokenMatches } from "@/lib/activityToken";

export const GROWTH_ACTIVITY_TABLE = "growth_activity";
export const GROWTH_ACTIVITY_SETUP = `The activity log needs a one-time setup: run ${GROWTH_ACTIVITY_SQL} in the site Supabase project.`;

const COLS = "id, day, person, channel, kind, audience, count, note, source, created_at, updated_at";
/** Before 2026-12-21-outreach-audience-and-baseline.sql: no audience column. */
const OLD_COLS = "id, day, person, channel, kind, count, note, source, created_at, updated_at";
export const OUTREACH_SQL = "supabase/migrations/2026-12-21-outreach-audience-and-baseline.sql";
const isMissingColumn = (e: { code?: string; message?: string }) => e.code === "42703" || /column .*audience/i.test(e.message ?? "");
const ROW_LIMIT = 5000;

export type GrowthActivity = {
  setupNeeded: boolean;
  /** Not configured or a read failed (not the missing-table case). */
  error: string | null;
  /** The window actually read, as Chicago days; to is exclusive. null = open. */
  fromDay: string | null;
  toDay: string | null;
  /** Newest day first. */
  rows: ActivityRow[];
  /** Ids of the rows that count toward totals (see countedIds). */
  counted: string[];
  totals: ActivityTotals;
};

function toRow(r: Record<string, unknown>): ActivityRow {
  const pick = <T extends string>(list: readonly T[], v: unknown, d: T): T => ((list as readonly unknown[]).includes(v) ? (v as T) : d);
  return {
    id: String(r.id),
    day: String(r.day ?? "").slice(0, 10),
    person: String(r.person ?? ""),
    channel: pick<Channel>(CHANNELS, r.channel, "other"),
    kind: pick<Kind>(KINDS, r.kind, "other"),
    audience: pick<Audience>(AUDIENCES, r.audience, "unknown"),
    count: Number(r.count) || 0,
    note: (r.note as string | null) ?? null,
    source: pick<Source>(SOURCES, r.source, "manual"),
    createdAt: (r.created_at as string | null) ?? null,
    updatedAt: (r.updated_at as string | null) ?? null,
  };
}

let warned = false;

/**
 * Rows for a window plus totals. fromIso/toIso are Chicago days (YYYY-MM-DD)
 * or ISO instants (read as the Chicago day they fall on); to is exclusive.
 * Either may be null for an open end.
 */
export async function loadGrowthActivity({ fromIso, toIso }: { fromIso?: string | null; toIso?: string | null } = {}): Promise<GrowthActivity> {
  const fromDay = dayBound(fromIso);
  const toDay = dayBound(toIso);
  const base: GrowthActivity = { setupNeeded: false, error: null, fromDay, toDay, rows: [], counted: [], totals: EMPTY_TOTALS };
  if (!supabaseAdmin) return { ...base, error: "SUPABASE_SERVICE_ROLE_KEY is not configured." };
  try {
    const read = (cols: string) => {
      let q = supabaseAdmin!.from(GROWTH_ACTIVITY_TABLE).select(cols);
      if (fromDay) q = q.gte("day", fromDay);
      if (toDay) q = q.lt("day", toDay);
      return q.order("day", { ascending: false }).order("updated_at", { ascending: false }).range(0, ROW_LIMIT - 1);
    };
    let { data, error } = await read(COLS);
    // The cold/warm column isn't there until OUTREACH_SQL runs: read without it.
    if (error && isMissingColumn(error)) ({ data, error } = await read(OLD_COLS));
    if (error) {
      if (isMissingTableError(error)) {
        if (!warned) {
          warned = true;
          console.warn(`admin: ${GROWTH_ACTIVITY_TABLE} doesn't exist yet (run ${GROWTH_ACTIVITY_SQL})`);
        }
        return { ...base, setupNeeded: true };
      }
      return { ...base, error: error.message };
    }
    const rows = (data ?? []).map((r) => toRow(r as unknown as Record<string, unknown>));
    return { ...base, rows, counted: Array.from(countedIds(rows)), totals: summarizeActivity(rows) };
  } catch (e) {
    return { ...base, error: e instanceof Error ? e.message : String(e) };
  }
}

export type WriteResult = { ok: true; rows: ActivityRow[] } | { ok: false; setupNeeded?: boolean; error: string; status: number };

function fail(error: { code?: string; message?: string }, what: string): WriteResult {
  if (isMissingTableError(error)) return { ok: false, setupNeeded: true, error: GROWTH_ACTIVITY_SETUP, status: 503 };
  if (isMissingColumn(error) || /growth_activity_unique|on conflict/i.test(error.message ?? ""))
    return { ok: false, setupNeeded: true, error: `Cold/warm and signups need a one-time setup: run ${OUTREACH_SQL} in the site Supabase project.`, status: 503 };
  return { ok: false, error: `Couldn't ${what}: ${error.message ?? "unknown error"}`, status: 500 };
}

const notConfigured: WriteResult = { ok: false, error: "SUPABASE_SERVICE_ROLE_KEY is not configured.", status: 500 };

/**
 * Save rows on their unique key (day, person, channel, kind, source).
 *   mode "set": the count becomes the given count (idempotent; the daily review).
 *   mode "add": the count is added to what that key already has (quick-add
 *               "I just sent 5 more"), capped at COUNT_MAX. A note, if given,
 *               replaces the old one.
 */
export async function saveGrowthActivity(rows: ActivityInput[], mode: "set" | "add" = "set"): Promise<WriteResult> {
  if (!supabaseAdmin) return notConfigured;
  if (rows.length === 0) return { ok: true, rows: [] };
  const db = supabaseAdmin;
  let write = rows;
  if (mode === "add") {
    // Read what's there for these keys (one query over the days involved).
    const days = Array.from(new Set(rows.map((r) => r.day)));
    const people = Array.from(new Set(rows.map((r) => r.person)));
    const { data, error } = await db.from(GROWTH_ACTIVITY_TABLE).select(COLS).in("day", days).in("person", people);
    if (error) return fail(error, "read the log");
    const have = new Map((data ?? []).map((r) => { const row = toRow(r as Record<string, unknown>); return [activityKey(row), row] as const; }));
    write = rows.map((r) => {
      const prev = have.get(activityKey(r));
      return prev ? { ...r, count: Math.min(COUNT_MAX, prev.count + r.count), note: r.note ?? prev.note } : r;
    });
  }
  const now = new Date().toISOString();
  const { data, error } = await db
    .from(GROWTH_ACTIVITY_TABLE)
    .upsert(write.map((r) => ({ ...r, updated_at: now })), { onConflict: "day,person,channel,kind,audience,source" })
    .select(COLS);
  if (error) return fail(error, "save");
  return { ok: true, rows: (data ?? []).map((r) => toRow(r as Record<string, unknown>)) };
}

/** Change one row's fields (already validated). */
export async function updateGrowthActivity(id: string, patch: Partial<ActivityInput>): Promise<WriteResult> {
  if (!supabaseAdmin) return notConfigured;
  const { data, error } = await supabaseAdmin
    .from(GROWTH_ACTIVITY_TABLE)
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id)
    .select(COLS);
  if (error) {
    if (error.code === "23505") return { ok: false, error: "There's already a row for that day, person, channel, kind and cold/warm. Edit that one instead.", status: 409 };
    return fail(error, "update");
  }
  if (!data?.length) return { ok: false, error: "That row is gone.", status: 404 };
  return { ok: true, rows: data.map((r) => toRow(r as Record<string, unknown>)) };
}

export async function deleteGrowthActivity(id: string): Promise<WriteResult> {
  if (!supabaseAdmin) return notConfigured;
  const { error } = await supabaseAdmin.from(GROWTH_ACTIVITY_TABLE).delete().eq("id", id);
  if (error) return fail(error, "delete");
  return { ok: true, rows: [] };
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
