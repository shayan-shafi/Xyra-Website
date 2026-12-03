// One person's use of xyra, day by day (the chart in the Roster drawer).
// Pure and self-contained (no value imports), so `npm test` can load it.
// Days are Chicago calendar days, like every date in the admin.
//
// Buckets: how they used it that day.
//   web    in xyra on the laptop web app: product_events with props.client
//          "web" (app opened, board opened, board edits, item adds), plus
//          board rows the web Brain filled in (dashboard_items
//          metadata.source "brain")
//   phone  in xyra on the phone app: product_events with props.client
//          "mobile" (app opened, board opened)
//   app    in xyra, device not recorded: rows the person made whose table
//          doesn't say web or phone (boards, board rows, chat messages,
//          brain dumps, memories and notes typed in xyra, reminders)
//   ai     their own AI (Claude, ChatGPT…) over the brain MCP: agent_events
//          writes, memories/notes written as "agent:…", and the token's last
//          read (agent_tokens.last_used_at)
//   apps   connected apps syncing on their own (Granola, Wispr, Canvas,
//          Apple Health…): memories/notes with source "connector…", board
//          rows with a connector metadata.source. Not counted as "used".

export type Bucket = "web" | "phone" | "app" | "ai" | "apps";
export const BUCKETS: Bucket[] = ["ai", "web", "phone", "app", "apps"];
/** The buckets that mean the person did something (connected apps run without them). */
export const USED: Bucket[] = ["web", "phone", "app", "ai"];

export const BUCKET_LABEL: Record<Bucket, string> = {
  web: "In xyra, web",
  phone: "In xyra, phone",
  app: "In xyra, web or phone",
  ai: "Their AI",
  apps: "Connected apps",
};

/** AI events: a write (agent_events), a memory/note it wrote, or a read (token last use). */
export type AiKind = "write" | "fact" | "read";
export type ActivityEvent = { at: number; bucket: Bucket; ai?: AiKind };

export type DayRow = { day: string } & Record<Bucket, number> & {
  /** First and last time they did something themselves that day (ms), for "came back after the email". */
  firstAt: number | null;
  lastAt: number | null;
};

export type EmailSend = { at: number; subject: string };

export type ActivitySeries = {
  days: DayRow[];
  /** Every email we sent them in the window, oldest first. */
  emails: (EmailSend & { day: string })[];
  signupDay: string | null;
  /** Window starts at signup (or the first email before it), not 90 days back. */
  sinceSignup: boolean;
};

// ── Classifying rows ─────────────────────────────────────────────────────────

/** product_events.props.client → web / phone; anything else is "device not recorded". */
export function bucketOfClient(client: string | null | undefined): Bucket {
  return client === "web" ? "web" : client === "mobile" ? "phone" : "app";
}

/** user_facts / brain_notes `source` → who wrote it. */
export function bucketOfMemorySource(source: string | null | undefined): Bucket {
  const s = (source ?? "").toLowerCase();
  if (s.startsWith("connector")) return "apps";
  if (s.startsWith("agent")) return "ai";
  return "app";
}

/** dashboard_items metadata.source values connectors stamp on the rows they add. */
export const CONNECTOR_ITEM_SOURCES = new Set(["canvas", "granola", "wispr", "gmail", "google_calendar", "calendar", "outlook", "apple_health", "health", "notion", "connector"]);

/**
 * A board row → bucket. Rows an outside AI added are already counted from
 * agent_events (null = skip, so they aren't counted twice).
 */
export function bucketOfItem(source: string | null | undefined, writtenByAgent: boolean): Bucket | null {
  if (writtenByAgent) return null;
  const s = (source ?? "").toLowerCase();
  if (s === "brain") return "web";
  if (CONNECTOR_ITEM_SOURCES.has(s) || s.startsWith("connector")) return "apps";
  if (s.startsWith("agent")) return null;
  return "app";
}

// ── Days ─────────────────────────────────────────────────────────────────────

const TZ = "America/Chicago";
const DAY_KEY = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const DAY = 86_400_000;

/** Chicago calendar day of an instant, "YYYY-MM-DD". */
export const chicagoDay = (ms: number) => DAY_KEY.format(new Date(ms));
const keyMs = (key: string) => Date.parse(`${key}T12:00:00Z`);
const addDays = (key: string, n: number) => new Date(keyMs(key) + n * DAY).toISOString().slice(0, 10);
const daysApart = (a: string, b: string) => Math.round((keyMs(b) - keyMs(a)) / DAY);

/**
 * The person's last `span` Chicago days (today last), or since signup when
 * that's newer: since the first email in the window if one came before it.
 */
export function buildSeries(input: {
  now: number;
  signupAt: number | null;
  events: ActivityEvent[];
  emails: EmailSend[];
  span?: number;
}): ActivitySeries {
  const span = input.span ?? 90;
  const today = chicagoDay(input.now);
  const earliest = addDays(today, -(span - 1));
  const signupDay = input.signupAt != null ? chicagoDay(input.signupAt) : null;
  const emailDays = input.emails.map((e) => chicagoDay(e.at)).filter((d) => d >= earliest && d <= today);
  let start = earliest;
  if (signupDay && signupDay > earliest) {
    start = signupDay;
    for (const d of emailDays) if (d < start) start = d;
  }
  const n = daysApart(start, today) + 1;
  const days: DayRow[] = Array.from({ length: n }, (_, i) => ({ day: addDays(start, i), web: 0, phone: 0, app: 0, ai: 0, apps: 0, firstAt: null, lastAt: null }));
  const index = new Map(days.map((d, i) => [d.day, i]));
  // AI per day: writes and the memories they made are the same act seen from
  // two tables, so the day counts the larger of the two; a read adds 1 only
  // on a day with no writes.
  const ai = new Map<number, { write: number; fact: number; read: number }>();
  for (const e of input.events) {
    if (!Number.isFinite(e.at) || e.at > input.now + 60_000) continue;
    const i = index.get(chicagoDay(e.at));
    if (i == null) continue;
    const row = days[i];
    if (e.bucket === "ai") {
      let a = ai.get(i);
      if (!a) ai.set(i, (a = { write: 0, fact: 0, read: 0 }));
      a[e.ai ?? "write"] += 1;
    } else row[e.bucket] += 1;
    if (e.bucket !== "apps") {
      if (row.firstAt == null || e.at < row.firstAt) row.firstAt = e.at;
      if (row.lastAt == null || e.at > row.lastAt) row.lastAt = e.at;
    }
  }
  for (const [i, a] of ai) {
    const writes = Math.max(a.write, a.fact);
    days[i].ai = writes + (writes === 0 && a.read > 0 ? 1 : 0);
  }
  const emails = input.emails
    .filter((e) => Number.isFinite(e.at))
    .map((e) => ({ ...e, day: chicagoDay(e.at) }))
    .filter((e) => index.has(e.day))
    .sort((a, b) => a.at - b.at);
  return { days, emails, signupDay, sinceSignup: start !== earliest };
}

export const usedOn = (d: DayRow) => USED.some((b) => d[b] > 0);

// ── Summary ──────────────────────────────────────────────────────────────────

export const QUIET_DAYS = 14;
export const COMEBACK_DAYS = 3;

export type Comeback = {
  subject: string;
  emailDay: string;
  /** Whole days from the email to the first use after it (0 = same day). */
  after: number;
  /** Quiet days right before the email; `atLeast` when the quiet stretch runs to the window's start. */
  quiet: number;
  atLeast: boolean;
  /** No use at all between signup and the email: a first start, not a return. */
  first: boolean;
};

/**
 * The latest email that came after ≥14 quiet days and was followed by use
 * within 3 days (same day counts only for use after the send).
 */
export function findComeback(s: ActivitySeries): Comeback | null {
  const at = new Map(s.days.map((d, i) => [d.day, i]));
  let found: Comeback | null = null;
  for (const e of s.emails) {
    const i = at.get(e.day);
    if (i == null) continue;
    const sameDay = s.days[i];
    if (sameDay.firstAt != null && sameDay.firstAt < e.at) continue; // already using it that day
    let quiet = 0;
    let j = i - 1;
    while (j >= 0 && !usedOn(s.days[j])) {
      quiet++;
      j--;
    }
    // Before signup there was nothing to be quiet about.
    const sinceSignup = s.signupDay ? daysApart(s.signupDay, e.day) : Infinity;
    if (Math.min(quiet, sinceSignup) < QUIET_DAYS) continue;
    const ranToStart = j < 0;
    let after = -1;
    for (let k = 0; k <= COMEBACK_DAYS && i + k < s.days.length; k++) {
      const d = s.days[i + k];
      if (!usedOn(d)) continue;
      if (k === 0 && !(d.lastAt != null && d.lastAt > e.at)) continue;
      after = k;
      break;
    }
    if (after < 0) continue;
    // Never used between signup and the email: a first start, not a return.
    const first = ranToStart && s.sinceSignup;
    found = { subject: e.subject, emailDay: e.day, after, quiet: Math.min(quiet, sinceSignup), atLeast: ranToStart && !s.sinceSignup, first };
  }
  return found;
}

const fmtDay = (key: string) => new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export type ActivitySummary = {
  active: number;
  span: number;
  mostly: string | null;
  comeback: Comeback | null;
  text: string;
};

export function summarize(s: ActivitySeries): ActivitySummary {
  const span = s.days.length;
  let active = 0, xyra = 0, aiDays = 0, web = 0, phone = 0;
  for (const d of s.days) {
    if (!usedOn(d)) continue;
    active++;
    if (d.web || d.phone || d.app) xyra++;
    if (d.ai) aiDays++;
    if (d.web) web++;
    if (d.phone) phone++;
  }
  let mostly: string | null = null;
  if (active > 0) {
    if (aiDays >= 2 * xyra) mostly = xyra ? "mostly their AI" : "only through their AI";
    else if (xyra >= 2 * aiDays) {
      const device = phone >= 2 * web && phone > 0 ? ", on the phone" : web >= 2 * phone && web > 0 ? ", on the web" : "";
      mostly = `${aiDays ? "mostly" : "only"} in xyra${device}`;
    } else mostly = "in xyra and through their AI";
  }
  const comeback = findComeback(s);
  const parts = [
    s.sinceSignup ? `Active ${active} of ${span} day${span === 1 ? "" : "s"} since signing up` : `Active ${active} of the last ${span} days`,
  ];
  if (mostly) parts.push(mostly);
  if (comeback) {
    const when = comeback.after === 0 ? "the same day as" : `${comeback.after} day${comeback.after === 1 ? "" : "s"} after`;
    const verb = comeback.first ? "started using it" : "came back";
    const quiet = comeback.first ? "" : ` (quiet ${comeback.atLeast ? `${comeback.quiet}+` : comeback.quiet} days before)`;
    parts.push(`${verb} ${when} the ${fmtDay(comeback.emailDay)} email${quiet}`);
  }
  return { active, span, mostly, comeback, text: parts.join(" · ") };
}

// ── Demo ─────────────────────────────────────────────────────────────────────

/**
 * Synthetic events for /admin/users?demo=1: deterministic per key. About
 * half the people older than 45 days show the pattern Cole watches for: active, a month quiet,
 * an email, active again.
 */
export function sampleActivity(key: string, now: number, signupAt: number | null): { events: ActivityEvent[]; emails: EmailSend[] } {
  let seed = [...key].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 233280, 17);
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const start = Math.max(signupAt ?? now - 89 * DAY, now - 89 * DAY);
  const total = Math.floor((now - start) / DAY);
  const events: ActivityEvent[] = [];
  const emails: EmailSend[] = [];
  const pattern = total >= 45 && seed % 2 === 0;
  const aiFan = rnd() < 0.5;
  const quietFrom = total - 40, quietTo = total - 6; // days from start
  for (let d = 0; d <= total; d++) {
    const dayStart = start + d * DAY;
    if (pattern && d >= quietFrom && d < quietTo) continue;
    if (!(pattern && d === quietTo) && rnd() > (pattern && d < quietFrom ? 0.6 : 0.4)) continue;
    const at = (h: number) => Math.min(now, dayStart + h * 3_600_000);
    const opens = 1 + Math.floor(rnd() * 3);
    for (let k = 0; k < opens; k++) events.push({ at: at(9 + k), bucket: rnd() < 0.55 ? "phone" : "web" });
    if (rnd() < 0.5) for (let k = 0; k < 1 + Math.floor(rnd() * 4); k++) events.push({ at: at(10 + k), bucket: "app" });
    if (aiFan || rnd() < 0.25) for (let k = 0; k < 1 + Math.floor(rnd() * 6); k++) events.push({ at: at(14), bucket: "ai", ai: "write" });
    if (rnd() < 0.15) events.push({ at: at(3), bucket: "apps" });
  }
  const send = (day: number, subject: string) => {
    if (day >= 0 && day <= total) emails.push({ at: start + day * DAY + 15 * 3_600_000, subject });
  };
  if (pattern) send(quietTo - 1, "What's new in xyra: your brain, everywhere");
  send(Math.floor(total * 0.3), "Welcome to the xyra alpha");
  if (total > 20) send(total - 3, "Your week in xyra");
  return { events, emails };
}
