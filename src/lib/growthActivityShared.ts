// Growth activity log: the pure half (no database, no "@/" imports, so the
// node:test suite and client components can import it directly).
//
// A row is "Shayan sent 38 Instagram DMs on Dec 8". The server half
// (src/lib/growthActivity.ts) reads/writes the site table growth_activity
// (supabase/migrations/2026-12-09-growth-activity.sql); the admin page is
// /admin/activity and the token route is POST /api/activity-log.

/** The one-time setup file (run by hand in the site Supabase SQL editor). */
export const GROWTH_ACTIVITY_SQL = "supabase/migrations/2026-12-09-growth-activity.sql";

export const CHANNELS = ["instagram", "x", "tiktok", "linkedin", "email", "reddit", "other"] as const;
export const KINDS = ["posts", "dms_sent", "dm_replies", "signups", "comments", "replies", "follows", "other"] as const;
/**
 * Who an outreach message went to (2026-12-21): "cold" = didn't know us,
 * "warm" = knew us or asked (friends, past users, people who commented
 * asking). The Claudes logging DMs decide. "unknown" = not said (posts,
 * comments, rows from before this existed).
 */
export const AUDIENCES = ["unknown", "cold", "warm"] as const;
/** Kinds that carry an audience (outreach); every other kind is "unknown". */
export const OUTREACH_KINDS = ["dms_sent", "dm_replies", "signups"] as const;
export const SOURCES = ["manual", "review", "api"] as const;
export const FOUNDERS = ["cole", "shayan"] as const;

export type Channel = (typeof CHANNELS)[number];
export type Kind = (typeof KINDS)[number];
export type Source = (typeof SOURCES)[number];
export type Audience = (typeof AUDIENCES)[number];

export const COUNT_MAX = 10000;
export const NOTE_MAX = 280;
export const PERSON_MAX = 40;
/** Most rows one request may write. */
export const BATCH_MAX = 100;

export const CHANNEL_LABEL: Record<Channel, string> = {
  instagram: "Instagram",
  x: "X",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  email: "Email",
  reddit: "Reddit",
  other: "Other",
};

/** Short chip labels for the quick-add. */
export const KIND_LABEL: Record<Kind, string> = {
  posts: "Posts",
  dms_sent: "DMs sent",
  dm_replies: "DM replies",
  signups: "Signed up",
  comments: "Comments",
  replies: "Replies",
  follows: "Follows",
  other: "Other",
};

export const SOURCE_LABEL: Record<Source, string> = { manual: "by hand", review: "daily review", api: "shortcut / API" };

export type ActivityRow = {
  id: string;
  day: string; // YYYY-MM-DD, Chicago
  person: string;
  channel: Channel;
  kind: Kind;
  /** cold / warm for outreach kinds (DMs sent, replies, signups); "unknown" otherwise. */
  audience: Audience;
  count: number;
  note: string | null;
  source: Source;
  createdAt: string | null;
  updatedAt: string | null;
};

/** What a writer sends (no id/timestamps). */
export type ActivityInput = Omit<ActivityRow, "id" | "createdAt" | "updatedAt">;

// ── Days (America/Chicago) ──────────────────────────────────────────────────

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });

export function isYmd(s: unknown): s is string {
  if (typeof s !== "string" || !YMD_RE.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** The Chicago calendar day of an instant. */
export function chicagoDay(v: string | number | Date = new Date()): string {
  return DAY_FMT.format(v instanceof Date ? v : new Date(v));
}

/** YYYY-MM-DD plus n days (calendar arithmetic, no timezone). */
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * A window bound → a Chicago day. Takes a plain YYYY-MM-DD (used as is) or an
 * ISO instant (e.g. analytics resolveWindow()'s Chicago-midnight startIso),
 * read as the Chicago day it falls on. null/invalid → null (open bound).
 */
export function dayBound(v: string | null | undefined): string | null {
  if (!v) return null;
  if (isYmd(v)) return v;
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? null : chicagoDay(t);
}

// ── Validation ──────────────────────────────────────────────────────────────

const PERSON_RE = /^[a-z0-9][a-z0-9 ._-]*$/;

export function cleanPerson(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const p = v.trim().toLowerCase().replace(/\s+/g, " ");
  return p && p.length <= PERSON_MAX && PERSON_RE.test(p) ? p : null;
}

export function cleanCount(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= COUNT_MAX ? n : null;
}

const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

export type Cleaned<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * One incoming row → a clean ActivityInput, or the first problem with it.
 * `sources` = which sources this caller may write (the admin page writes
 * "manual"; the token route "review" or "api"); `defaultSource` fills a
 * missing one. A missing day means today (Chicago).
 */
export function cleanActivityInput(
  raw: unknown,
  opts: { sources: readonly Source[]; defaultSource: Source; today?: string },
): Cleaned<ActivityInput> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Each row must be an object." };
  const r = raw as Record<string, unknown>;
  const day = r.day == null || r.day === "" ? opts.today ?? chicagoDay() : r.day;
  if (!isYmd(day)) return { ok: false, error: "day must be a date, YYYY-MM-DD." };
  const person = cleanPerson(r.person);
  if (!person) return { ok: false, error: `person is required: a name like "cole" or "shayan" (letters, digits, space . _ -; up to ${PERSON_MAX}).` };
  const channel = typeof r.channel === "string" ? r.channel.trim().toLowerCase() : r.channel;
  if (!isOneOf(CHANNELS, channel)) return { ok: false, error: `channel must be one of ${CHANNELS.join(", ")}.` };
  const kind = typeof r.kind === "string" ? r.kind.trim().toLowerCase() : r.kind;
  if (!isOneOf(KINDS, kind)) return { ok: false, error: `kind must be one of ${KINDS.join(", ")}.` };
  const count = cleanCount(r.count);
  if (count == null) return { ok: false, error: `count must be a whole number from 0 to ${COUNT_MAX}.` };
  const aud = r.audience == null || r.audience === "" ? "unknown" : typeof r.audience === "string" ? r.audience.trim().toLowerCase() : r.audience;
  if (!isOneOf(AUDIENCES, aud)) return { ok: false, error: `audience must be cold or warm.` };
  const audience: Audience = (OUTREACH_KINDS as readonly string[]).includes(kind) ? aud : "unknown";
  let note: string | null = null;
  if (r.note != null && r.note !== "") {
    if (typeof r.note !== "string") return { ok: false, error: "note must be text." };
    note = r.note.trim().slice(0, NOTE_MAX) || null;
  }
  const source = r.source == null || r.source === "" ? opts.defaultSource : r.source;
  if (!isOneOf(opts.sources, source)) return { ok: false, error: `source must be ${opts.sources.join(" or ")}.` };
  return { ok: true, value: { day, person, channel, kind, audience, count, note, source } };
}

/** A body of one row, an array of rows, or { rows: [...] } → clean rows, or the first error (with its index). */
export function cleanActivityBatch(
  body: unknown,
  opts: { sources: readonly Source[]; defaultSource: Source; today?: string },
): Cleaned<ActivityInput[]> {
  const list = Array.isArray(body)
    ? body
    : body && typeof body === "object" && Array.isArray((body as { rows?: unknown }).rows)
      ? (body as { rows: unknown[] }).rows
      : body && typeof body === "object"
        ? [body]
        : null;
  if (!list) return { ok: false, error: "Send a row, an array of rows, or { rows: [...] }." };
  if (list.length === 0) return { ok: false, error: "No rows." };
  if (list.length > BATCH_MAX) return { ok: false, error: `At most ${BATCH_MAX} rows per request.` };
  const out: ActivityInput[] = [];
  const seen = new Map<string, number>();
  for (let i = 0; i < list.length; i++) {
    const c = cleanActivityInput(list[i], opts);
    if (!c.ok) return { ok: false, error: list.length > 1 ? `Row ${i + 1}: ${c.error}` : c.error };
    // Same key twice in one request: the later one wins (a Postgres upsert
    // can't touch the same row twice in one statement).
    const k = activityKey(c.value);
    const at = seen.get(k);
    if (at != null) out[at] = c.value;
    else {
      seen.set(k, out.length);
      out.push(c.value);
    }
  }
  return { ok: true, value: out };
}

/** The unique key of a row (matches the table's unique constraint). */
export function activityKey(r: Pick<ActivityInput, "day" | "person" | "channel" | "kind" | "source"> & { audience?: Audience }): string {
  return [r.day, r.person, r.channel, r.kind, r.audience ?? "unknown", r.source].join("|");
}

// ── Totals ──────────────────────────────────────────────────────────────────

export type ActivityTotals = {
  total: number;
  byChannel: Partial<Record<Channel, number>>;
  byKind: Partial<Record<Kind, number>>;
  byPerson: Record<string, number>;
  /** channel → kind → person → count, the detail the summary lines are written from. */
  detail: Partial<Record<Channel, Partial<Record<Kind, Record<string, number>>>>>;
  days: number; // distinct days with a counted row
};

export const EMPTY_TOTALS: ActivityTotals = { total: 0, byChannel: {}, byKind: {}, byPerson: {}, detail: {}, days: 0 };

/**
 * Which rows count. The same day/person/channel/kind can come from more than
 * one source (logged by hand AND counted by the daily review); adding them
 * would count the work twice, so only the largest one counts (ties: manual,
 * then review, then api). Returns the ids that count.
 */
export function countedIds(rows: ActivityRow[]): Set<string> {
  const rank: Record<Source, number> = { manual: 0, review: 1, api: 2 };
  const best = new Map<string, ActivityRow>();
  for (const r of rows) {
    const k = [r.day, r.person, r.channel, r.kind, r.audience].join("|");
    const b = best.get(k);
    if (!b || r.count > b.count || (r.count === b.count && rank[r.source] < rank[b.source])) best.set(k, r);
  }
  return new Set(Array.from(best.values(), (r) => r.id));
}

export function summarizeActivity(rows: ActivityRow[]): ActivityTotals {
  const counted = countedIds(rows);
  const t: ActivityTotals = { total: 0, byChannel: {}, byKind: {}, byPerson: {}, detail: {}, days: 0 };
  const days = new Set<string>();
  for (const r of rows) {
    if (!counted.has(r.id) || r.count <= 0) continue;
    t.total += r.count;
    t.byChannel[r.channel] = (t.byChannel[r.channel] ?? 0) + r.count;
    t.byKind[r.kind] = (t.byKind[r.kind] ?? 0) + r.count;
    t.byPerson[r.person] = (t.byPerson[r.person] ?? 0) + r.count;
    const ch = (t.detail[r.channel] ??= {});
    const kd = (ch[r.kind] ??= {});
    kd[r.person] = (kd[r.person] ?? 0) + r.count;
    days.add(r.day);
  }
  t.days = days.size;
  return t;
}

// ── Summary lines ("38 Instagram DMs sent (Shayan), 9 replies") ─────────────

const sum = (o: Record<string, number> | undefined) => (o ? Object.values(o).reduce((a, b) => a + b, 0) : 0);
const fmt = (n: number) => n.toLocaleString("en-US");

export function personName(p: string): string {
  return p.replace(/(^|[\s._-])([a-z])/g, (_, sep: string, c: string) => sep + c.toUpperCase());
}

/** The noun for a kind on a channel, singular or plural. */
function noun(channel: Channel, kind: Kind, n: number): string {
  const one = n === 1;
  if (channel === "email") {
    if (kind === "dms_sent") return one ? "email sent" : "emails sent";
    if (kind === "dm_replies") return one ? "email reply" : "email replies";
  }
  switch (kind) {
    case "posts":
      return one ? "post" : "posts";
    case "dms_sent":
      return one ? "DM sent" : "DMs sent";
    case "dm_replies":
      return one ? "DM reply" : "DM replies";
    case "signups":
      return one ? "signup from outreach" : "signups from outreach";
    case "comments":
      return one ? "comment" : "comments";
    case "replies":
      return one ? "reply" : "replies";
    case "follows":
      return one ? "follow" : "follows";
    default:
      return one ? "other action" : "other actions";
  }
}

/** "(Shayan)" when one person did it all, "(Shayan 30, Cole 8)" when several. */
function who(people: Record<string, number> | undefined): string {
  const list = Object.entries(people ?? {}).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (list.length === 0) return "";
  if (list.length === 1) return ` (${personName(list[0][0])})`;
  return ` (${list.map(([p, n]) => `${personName(p)} ${fmt(n)}`).join(", ")})`;
}

function phrase(channel: Channel, kind: Kind, people: Record<string, number> | undefined): string {
  const n = sum(people);
  const where = channel === "other" || channel === "email" ? "" : `${CHANNEL_LABEL[channel]} `;
  const tail = channel === "other" ? " elsewhere" : "";
  return `${fmt(n)} ${where}${noun(channel, kind, n)}${tail}${who(people)}`;
}

/**
 * Short human lines for an update or an email, biggest channel first, e.g.
 *   "38 Instagram DMs sent (Shayan), 9 replies"
 *   "3 X posts (Cole)"
 * DM replies ride on the DMs-sent line when both exist ("…, 9 replies").
 * Pure: same totals, same lines.
 */
export function activitySummaryLines(totals: ActivityTotals): string[] {
  const lines: string[] = [];
  const channels = CHANNELS.filter((c) => (totals.byChannel[c] ?? 0) > 0).sort(
    (a, b) => (totals.byChannel[b] ?? 0) - (totals.byChannel[a] ?? 0) || CHANNELS.indexOf(a) - CHANNELS.indexOf(b),
  );
  for (const c of channels) {
    const kinds = totals.detail[c] ?? {};
    const sent = sum(kinds.dms_sent);
    const replies = sum(kinds.dm_replies);
    const order = KINDS.filter((k) => sum(kinds[k]) > 0 && !(k === "dm_replies" && sent > 0)).sort(
      (a, b) => sum(kinds[b]) - sum(kinds[a]) || KINDS.indexOf(a) - KINDS.indexOf(b),
    );
    for (const k of order) {
      let line = phrase(c, k, kinds[k]);
      if (k === "dms_sent" && replies > 0) line += `, ${fmt(replies)} ${replies === 1 ? "reply" : "replies"}`;
      lines.push(line);
    }
  }
  return lines;
}

/** A PATCH body's fields (any subset of day, person, channel, kind, count, note) → a clean patch. */
export function cleanActivityPatch(raw: unknown): Cleaned<Partial<ActivityInput>> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Send an object." };
  const r = raw as Record<string, unknown>;
  const out: Partial<ActivityInput> = {};
  if ("day" in r) {
    if (!isYmd(r.day)) return { ok: false, error: "day must be a date, YYYY-MM-DD." };
    out.day = r.day;
  }
  if ("person" in r) {
    const p = cleanPerson(r.person);
    if (!p) return { ok: false, error: "person must be a name (letters, digits, space . _ -)." };
    out.person = p;
  }
  if ("channel" in r) {
    if (!isOneOf(CHANNELS, r.channel)) return { ok: false, error: `channel must be one of ${CHANNELS.join(", ")}.` };
    out.channel = r.channel;
  }
  if ("kind" in r) {
    if (!isOneOf(KINDS, r.kind)) return { ok: false, error: `kind must be one of ${KINDS.join(", ")}.` };
    out.kind = r.kind;
  }
  if ("audience" in r) {
    if (!isOneOf(AUDIENCES, r.audience)) return { ok: false, error: "audience must be cold, warm or unknown." };
    out.audience = r.audience;
  }
  if ("count" in r) {
    const c = cleanCount(r.count);
    if (c == null) return { ok: false, error: `count must be a whole number from 0 to ${COUNT_MAX}.` };
    out.count = c;
  }
  if ("note" in r) {
    if (r.note != null && typeof r.note !== "string") return { ok: false, error: "note must be text." };
    out.note = typeof r.note === "string" ? r.note.trim().slice(0, NOTE_MAX) || null : null;
  }
  if (Object.keys(out).length === 0) return { ok: false, error: "Nothing to change." };
  return { ok: true, value: out };
}

// ── Outreach: cold vs warm (2026-12-21) ─────────────────────────────────────

export type OutreachCounts = { sent: number; replies: number; signups: number };
export type OutreachTotals = {
  cold: OutreachCounts;
  warm: OutreachCounts;
  /** Outreach rows with no audience (logged before cold/warm existed, or not said). */
  unknown: OutreachCounts;
  /** Per channel, cold and warm. */
  byChannel: Partial<Record<Channel, { cold: OutreachCounts; warm: OutreachCounts; unknown: OutreachCounts }>>;
};

const zero = (): OutreachCounts => ({ sent: 0, replies: 0, signups: 0 });

/** DMs sent, replies and signups split cold / warm / unknown, overall and per channel. Same counting rule as the totals. */
export function outreachTotals(rows: ActivityRow[]): OutreachTotals {
  const counted = countedIds(rows);
  const t: OutreachTotals = { cold: zero(), warm: zero(), unknown: zero(), byChannel: {} };
  for (const r of rows) {
    if (!counted.has(r.id) || r.count <= 0) continue;
    const field = r.kind === "dms_sent" ? "sent" : r.kind === "dm_replies" ? "replies" : r.kind === "signups" ? "signups" : null;
    if (!field) continue;
    t[r.audience][field] += r.count;
    const ch = (t.byChannel[r.channel] ??= { cold: zero(), warm: zero(), unknown: zero() });
    ch[r.audience][field] += r.count;
  }
  return t;
}
