// Pure retention math — no server imports (type-only imports are erased), so
// both the server page and `npm test` can run it.
//
// Clock: everything is measured from each user's OWN signup instant, in rolling
// 24h windows — "day 1" is hours 0–24 of that user's life, not a calendar day.
// That makes "the first 72 hours" exact and timezone-free.

import type { Action } from "../_ui/ActionList";
import type { ActionKind, Activation, TourOutcome } from "../users/activation";

export type RetentionUser = {
  id: string;
  email: string;
  name: string | null;
  internal: boolean; // team / test account — excluded from rates by default
  signedUpAt: string;
  ageHours: number; // hours since signup at snapshot time
  hours72: number[]; // distinct hour-of-life offsets (0–71) with activity
  activeDays: number[]; // distinct day-of-life offsets with activity (0 = first 24h)
  lastActiveAt: string | null;
  firstDumpMin: number | null; // minutes from signup to the first brain dump / message
  // Hour-of-life each milestone was first reached (null = never).
  ms: {
    dump: number | null; // first brain dump or message to Xyra
    secondSession: number | null; // came back after a 30-min+ gap
    secondBoard: number | null; // built a 2nd dashboard
    reminder: number | null; // set a reminder or recurring check-in
    reminder2: number | null; // set a SECOND one — onboarding walks everyone through the first
    nudgeReply: number | null; // answered a Xyra-initiated nudge within 3h
    facts3: number | null; // Xyra had learned 3 facts about them
  };
  counts: {
    dashboards: number;
    items: number;
    messages: number; // user chat messages + brain dumps
    reminders: number; // reminders + recurring triggers
    nudgesSent: number;
    nudgesAnswered: number;
    facts: number; // active user_facts
    memoryMessages: number; // chat rows folded into the long-memory summary
  };
  factDays: number[]; // day-of-life offset of every fact learned (sorted)
  pushEnabled: boolean;
  /** First run, first action, first AI, came back (users/activation.ts). */
  act: Activation;
};

export type RetentionData = {
  users: RetentionUser[];
  /** user_activation_v1 was readable. False = activation fields are derived from rows. */
  activationLive: boolean;
  generatedAt: string;
};

export const pct = (n: number, d: number): number | null => (d > 0 ? Math.round((n / d) * 100) : null);

export function median(vals: number[]): number | null {
  if (vals.length === 0) return null;
  const s = [...vals].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const DAY_MS = 86_400_000;
const within72 = (h: number | null) => h !== null && h >= 0 && h < 72;
const activeInHours = (u: RetentionUser, from: number, to: number) => u.hours72.some((h) => h >= from && h < to);
const activeInDays = (u: RetentionUser, from: number, to: number) => u.activeDays.some((d) => d >= from && d < to);
/** How many of the first three 24h windows the user showed up in. */
export const days72 = (u: RetentionUser) =>
  Number(activeInHours(u, 0, 24)) + Number(activeInHours(u, 24, 48)) + Number(activeInHours(u, 48, 72));

// ── First 72 hours ───────────────────────────────────────────────────────────

/**
 * Where a user landed in their first 72h:
 *   inflight – still inside the window (quiet = past hour 24 and not back yet)
 *   kept     – showed up on 2+ of the 3 days
 *   oneday   – used it on one day and never returned inside the window
 *   never    – did nothing at all in 72h
 */
export type Outcome72 = "inflight" | "inflight-quiet" | "kept" | "oneday" | "never";

export function outcome72(u: RetentionUser): Outcome72 {
  if (u.ageHours < 72) {
    if (days72(u) >= 2) return "kept";
    return u.ageHours >= 24 && !activeInHours(u, 24, 72) ? "inflight-quiet" : "inflight";
  }
  const d = days72(u);
  return d >= 2 ? "kept" : d === 1 ? "oneday" : "never";
}

export type Checkpoint = { key: string; label: string; hint: string; n: number };

export function first72(users: RetentionUser[]) {
  const matured = users.filter((u) => u.ageHours >= 72);
  const count = (f: (u: RetentionUser) => boolean) => matured.filter(f).length;

  // Independent checkpoints, all over the SAME denominator (signups whose 72h
  // window has closed) — not a strict funnel, so no step implies the one above.
  const checkpoints: Checkpoint[] = [
    { key: "started", label: "Did anything", hint: "created a board, item, message or dump in 72h", n: count((u) => u.hours72.length > 0) },
    { key: "dump", label: "Brain-dumped", hint: "sent Xyra a dump or message in 72h", n: count((u) => within72(u.ms.dump)) },
    { key: "second", label: "Second session", hint: "came back after a 30-min+ break, inside 72h", n: count((u) => within72(u.ms.secondSession)) },
    { key: "day2", label: "Back on day 2", hint: "active between hour 24 and 48", n: count((u) => activeInHours(u, 24, 48)) },
    { key: "day3", label: "Back on day 3", hint: "active between hour 48 and 72", n: count((u) => activeInHours(u, 48, 72)) },
    { key: "all3", label: "All three days", hint: "active in each of the three 24h windows", n: count((u) => days72(u) === 3) },
  ];

  // Share of matured signups active in each 6-hour slice of their first 72h.
  const buckets = Array.from({ length: 12 }, (_, i) => ({
    from: i * 6,
    n: count((u) => activeInHours(u, i * 6, i * 6 + 6)),
  }));

  return {
    maturedN: matured.length,
    inflightN: users.length - matured.length,
    inflightQuietN: users.filter((u) => outcome72(u) === "inflight-quiet").length,
    keptN: count((u) => days72(u) >= 2),
    medianFirstDumpMin: median(matured.filter((u) => within72(u.ms.dump) && u.firstDumpMin !== null).map((u) => u.firstDumpMin!)),
    checkpoints,
    buckets,
  };
}

// ── What predicts staying ────────────────────────────────────────────────────

/** Retained = active at some point in week 2 (days 7–13 of their life). */
export const retainedWeek2 = (u: RetentionUser) => activeInDays(u, 7, 14);

export type Layer = 1 | 2 | 3;
export type PredictorRow = {
  key: string;
  label: string;
  /** Imperative phrase for Do this: "set a reminder". */
  action: string;
  layer: Layer;
  didN: number;
  didRetained: number;
  notN: number;
  notRetained: number;
};

const hoursIn = (u: RetentionUser, iso: string | null) => (iso ? (new Date(iso).getTime() - new Date(u.signedUpAt).getTime()) / 3_600_000 : null);

const BEHAVIORS: { key: string; label: string; action: string; layer: Layer; test: (u: RetentionUser) => boolean }[] = [
  { key: "dump", label: "Brain-dumped to Xyra", action: "brain-dump", layer: 1, test: (u) => within72(u.ms.dump) },
  { key: "second", label: "Came back for a 2nd session", action: "come back for a 2nd session", layer: 1, test: (u) => within72(u.ms.secondSession) },
  { key: "twodays", label: "Used it on 2+ of the 3 days", action: "use it on 2 of their first 3 days", layer: 1, test: (u) => days72(u) >= 2 },
  { key: "board2", label: "Built a 2nd dashboard", action: "build a 2nd board", layer: 1, test: (u) => within72(u.ms.secondBoard) },
  { key: "ai", label: "Connected an outside AI", action: "connect an AI", layer: 1, test: (u) => within72(hoursIn(u, u.act.aiAt)) },
  { key: "reminder", label: "Set a reminder or check-in", action: "set a reminder", layer: 2, test: (u) => within72(u.ms.reminder) },
  { key: "reminder2", label: "Set a 2nd reminder (past onboarding's)", action: "set a 2nd reminder", layer: 2, test: (u) => within72(u.ms.reminder2) },
  { key: "nudge", label: "Answered a nudge from Xyra", action: "answer a nudge", layer: 2, test: (u) => within72(u.ms.nudgeReply) },
  { key: "facts", label: "Xyra learned 3+ facts about them", action: "tell Xyra 3+ facts", layer: 3, test: (u) => within72(u.ms.facts3) },
];

/** First-72h behaviors vs week-2 retention, over users old enough to judge (14d+). */
export function predictors(users: RetentionUser[]) {
  const eligible = users.filter((u) => u.ageHours >= 14 * 24);
  const rows: PredictorRow[] = BEHAVIORS.map((b) => {
    const did = eligible.filter(b.test);
    const not = eligible.filter((u) => !b.test(u));
    return {
      key: b.key,
      label: b.label,
      action: b.action,
      layer: b.layer,
      didN: did.length,
      didRetained: did.filter(retainedWeek2).length,
      notN: not.length,
      notRetained: not.filter(retainedWeek2).length,
    };
  });
  return { eligibleN: eligible.length, baselineRetained: eligible.filter(retainedWeek2).length, rows };
}

// ── Cohorts ──────────────────────────────────────────────────────────────────

/** Weeks since signup shown in the grid: Wk 1 = days 7–13 … Wk 8 = days 56–62. */
export const WEEKS_SINCE = 8;

/** Same shape as the kit's CohortGrid rows (kept of eligible, * while running). */
export type GridCell = { kept: number; of: number; incomplete?: boolean } | null;
export type GridRow = { key: string; label: string; size: number; cells: GridCell[] };

export function cohortKey(iso: string, grain: "week" | "month"): { key: string; label: string } {
  const d = new Date(iso);
  if (grain === "month") {
    return { key: iso.slice(0, 7), label: d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }) };
  }
  // Monday of the signup week (UTC).
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)));
  return { key: monday.toISOString().slice(0, 10), label: monday.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) };
}

/**
 * Signup cohort × weeks since signup. A cell is the share of the cohort active
 * at any time in that week of their life, counting only people for whom that
 * week has fully passed; if some members haven't reached it yet the cell is
 * marked incomplete (*), and if none have, it is blank. Activity includes app
 * opens and outside-AI use, so AI-only users count as retained.
 */
export function cohortGrid(users: RetentionUser[], grain: "week" | "month", weeks = WEEKS_SINCE): { periods: string[]; rows: GridRow[] } {
  const groups = new Map<string, { label: string; members: RetentionUser[] }>();
  for (const u of users) {
    const { key, label } = cohortKey(u.signedUpAt, grain);
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { label, members: [] }));
    g.members.push(u);
  }
  const periods = Array.from({ length: weeks }, (_, i) => `Wk ${i + 1}`);
  const rows = [...groups.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, g]) => ({
      key,
      label: g.label,
      size: g.members.length,
      cells: periods.map((_, i): GridCell => {
        const w = i + 1;
        const eligible = g.members.filter((u) => u.ageHours >= (w + 1) * 7 * 24);
        if (eligible.length === 0) return null;
        const kept = eligible.filter((u) => activeInDays(u, w * 7, w * 7 + 7)).length;
        return { kept, of: eligible.length, incomplete: eligible.length < g.members.length };
      }),
    }));
  return { periods, rows };
}

// ── Signup window (the page's range control) ─────────────────────────────────

export type RangeKey = "30" | "60" | "90" | "all";
export const RANGE_KEYS: RangeKey[] = ["30", "60", "90", "all"];

export type SignupWindow = {
  /** Inclusive start (epoch ms); null = all time. */
  from: number | null;
  /** Exclusive end. */
  to: number;
  /** The equal window just before, for deltas; null when there is none (all time). */
  prev: { from: number; to: number } | null;
  /** "30 days", "Nov 3 – Dec 1", "all time" */
  label: string;
  /** Short comparison label for deltas: "vs prev 30d". */
  vs: string | null;
};

/** Midnight in Chicago of a YYYY-MM-DD key, as epoch ms (DST-safe). */
export function chicagoMidnight(key: string, tz = "America/Chicago"): number {
  const utc = Date.parse(`${key}T00:00:00Z`);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(utc))
      .map((p) => [p.type, p.value]),
  );
  const wall = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  return utc - (wall - utc);
}

const KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function resolveWindow(range: string | undefined, start: string | undefined, end: string | undefined, now: number): SignupWindow {
  if (start && end && KEY_RE.test(start) && KEY_RE.test(end) && start < end) {
    const from = chicagoMidnight(start);
    const to = chicagoMidnight(end);
    const fmt = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Chicago" });
    return { from, to, prev: { from: from - (to - from), to: from }, label: `${fmt(from)} – ${fmt(to - 1)}`, vs: "vs the same span before" };
  }
  const key = (RANGE_KEYS as string[]).includes(range ?? "") ? (range as RangeKey) : "90";
  if (key === "all") return { from: null, to: now + 1, prev: null, label: "all time", vs: null };
  const days = Number(key);
  const from = now - days * DAY_MS;
  return { from, to: now + 1, prev: { from: from - days * DAY_MS, to: from }, label: `${days} days`, vs: `vs prev ${days}d` };
}

export function signedUpIn(u: RetentionUser, from: number | null, to: number): boolean {
  const t = new Date(u.signedUpAt).getTime();
  return (from === null || t >= from) && t < to;
}

// ── Headline numbers (tiles) ─────────────────────────────────────────────────

export type Ratio = { kept: number; of: number };
export const rate = (r: Ratio): number | null => (r.of > 0 ? r.kept / r.of : null);

export type Headline = {
  /** Came back the next day, among people 48h+ old. */
  d1: Ratio;
  /** Came back in week 2, among people 14d+ old. */
  d7: Ratio;
  /** Made something, among people at least a day old. */
  activation: Ratio;
  /** Median seconds from signup to first action, among people who acted. */
  medianFirstSecs: number | null;
  /** Inferred although the app view is live (before it ships, everything is inferred and the page says so once). */
  derived: { d1: boolean; d7: boolean; first: boolean };
};

export function headline(users: RetentionUser[]): Headline {
  const d1 = users.filter((u) => u.act.backD1 !== null);
  const d7 = users.filter((u) => u.act.backD7 !== null);
  const dayOld = users.filter((u) => u.ageHours >= 24);
  const acted = users.filter((u) => u.act.firstSecs !== null);
  const anyDerived = (list: RetentionUser[], field: string) => list.some((u) => u.act.tracked && u.act.derived.includes(field));
  return {
    d1: { kept: d1.filter((u) => u.act.backD1).length, of: d1.length },
    d7: { kept: d7.filter((u) => u.act.backD7).length, of: d7.length },
    activation: { kept: dayOld.filter((u) => u.act.activated).length, of: dayOld.length },
    medianFirstSecs: median(acted.map((u) => u.act.firstSecs!)),
    derived: { d1: anyDerived(d1, "returned_d1"), d7: anyDerived(d7, "returned_d7"), first: anyDerived(acted, "first_action_at") },
  };
}

/** Rate per signup week, oldest first, for tile sparklines (weeks with no eligible people repeat the last value). */
export function weeklyRates(users: RetentionUser[], pick: (u: RetentionUser) => boolean | null, now: number, weeks = 8): number[] {
  const out: number[] = [];
  let last = 0;
  for (let w = weeks - 1; w >= 0; w--) {
    const from = now - (w + 1) * 7 * DAY_MS, to = now - w * 7 * DAY_MS;
    const vals = users.filter((u) => signedUpIn(u, from, to)).map(pick).filter((v): v is boolean => v !== null);
    if (vals.length) last = vals.filter(Boolean).length / vals.length;
    out.push(last);
  }
  return out;
}

// ── What new people do first ────────────────────────────────────────────────

export type FirstActionRow = { kind: ActionKind; n: number; d7: Ratio };

/** First action by kind (people who did one), with how many of them came back in week 2. */
export function firstActions(users: RetentionUser[]): { rows: FirstActionRow[]; none: number; derived: boolean } {
  const by = new Map<ActionKind, RetentionUser[]>();
  for (const u of users) {
    const k = u.act.firstKind;
    if (!k) continue;
    const l = by.get(k) ?? [];
    l.push(u);
    by.set(k, l);
  }
  const rows = [...by.entries()]
    .map(([kind, list]) => {
      const el = list.filter((u) => u.act.backD7 !== null);
      return { kind, n: list.length, d7: { kept: el.filter((u) => u.act.backD7).length, of: el.length } };
    })
    .sort((a, b) => b.n - a.n || a.kind.localeCompare(b.kind));
  return {
    rows,
    none: users.filter((u) => !u.act.firstKind && u.ageHours >= 24).length,
    derived: users.some((u) => u.act.tracked && u.act.derived.includes("first_action_kind")),
  };
}

export type TourSplit = Record<TourOutcome, number> & { unknown: number; tracked: number };

/** First-run tour outcome. `tracked` = people with any outcome recorded. */
export function tourSplit(users: RetentionUser[]): TourSplit {
  const t: TourSplit = { completed: 0, skipped: 0, timed_out: 0, unknown: 0, tracked: 0 };
  for (const u of users) {
    if (u.act.tour) {
      t[u.act.tour] += 1;
      t.tracked += 1;
    } else t.unknown += 1;
  }
  return t;
}

// ── Do this ──────────────────────────────────────────────────────────────────

const firstName = (u: { name: string | null; email: string }) => (u.name?.split(" ")[0] || u.email.split("@")[0]);

/**
 * Candidate "Do this" rows (falsy = rule didn't fire). The page passes them
 * to the kit's doThis(), which sorts bad → warn → good → info and keeps 3.
 */
export function retentionRules(input: {
  users: RetentionUser[];
  head: Headline;
  prevHead: Headline | null;
  grid: GridRow[];
  pred: ReturnType<typeof predictors>;
  vs: string | null;
}): (Action | false)[] {
  const { users, head, prevHead, grid, pred } = input;

  // 1. People inside their first 72h who haven't come back since day 1.
  const quiet = users.filter((u) => outcome72(u) === "inflight-quiet");
  const quietIdle = quiet.filter((u) => !u.act.activated);
  const nudge: Action | false = quiet.length > 0 && {
    id: "quiet",
    tone: "warn",
    text:
      quiet.length === 1
        ? `Nudge ${firstName(quiet[0])}: signed up ${Math.floor(quiet[0].ageHours)}h ago, not back`
        : quietIdle.length === quiet.length
          ? `Nudge ${quiet.length} new people who haven't done anything`
          : `Nudge ${quiet.length} new people who haven't come back`,
    metric: `${quiet.length} in 72h`,
    href: "#tracker-quiet",
  };

  // 2. Next-day return fell ≥ 10 pts vs the previous window (both bases ≥ 10).
  const d1Now = rate(head.d1), d1Prev = prevHead ? rate(prevHead.d1) : null;
  const d1Drop: Action | false =
    d1Now !== null && d1Prev !== null && head.d1.of >= 10 && prevHead!.d1.of >= 10 && d1Prev - d1Now >= 0.1 && {
      id: "d1-drop",
      tone: "bad",
      text: `Next-day return fell ${Math.round((d1Prev - d1Now) * 100)} pts: check the first run`,
      metric: `${Math.round(d1Prev * 100)}% → ${Math.round(d1Now * 100)}%`,
      href: "#cohorts",
    };

  // 3. Newest cohort with a complete week 1 (≥ 8 people) ≥ 15 pts under the average.
  let lagging: Action | false = false;
  const done = grid.filter((r) => r.cells[0] && !r.cells[0].incomplete);
  const avgOf = done.reduce((n, r) => n + r.cells[0]!.of, 0);
  const avg = avgOf ? done.reduce((n, r) => n + r.cells[0]!.kept, 0) / avgOf : null;
  const latest = done[0];
  if (latest && avg !== null && latest.size >= 8 && done.length >= 3) {
    const r = latest.cells[0]!.kept / latest.cells[0]!.of;
    if (avg - r >= 0.15)
      lagging = {
        id: "cohort-lag",
        tone: "warn",
        text: `${latest.label} signups are ${Math.round((avg - r) * 100)} pts under in week 2: ask why`,
        metric: `${Math.round(r * 100)}% vs ${Math.round(avg * 100)}%`,
        href: "#cohorts",
      };
  }

  // 4. Most of the new people skip the tour (≥ 5 recorded).
  const tour = tourSplit(users);
  const skippers = tour.skipped + tour.timed_out;
  const skipping: Action | false = tour.tracked >= 5 && skippers / tour.tracked >= 0.5 && {
    id: "tour-skip",
    tone: "warn",
    text: `${skippers} of ${tour.tracked} new people skip the tour: shorten it`,
    metric: `${Math.round((skippers / tour.tracked) * 100)}% skip`,
    href: "#first",
  };

  // 5. The strongest early behaviour (both groups ≥ 5, ≥ 2× the stay rate).
  let best: { label: string; lift: number } | null = null;
  for (const r of pred.rows) {
    if (r.didN < 5 || r.notN < 5) continue;
    const a = r.didRetained / r.didN, b = r.notRetained / r.notN;
    const lift = b > 0 ? a / b : a > 0 ? Infinity : 0;
    if (lift >= 2 && (!best || lift > best.lift)) best = { label: r.action, lift };
  }
  const lever: Action | false = !!best && {
    id: "lever",
    tone: "good",
    text: `Get new people to ${best.label} early: more of them stay`,
    metric: Number.isFinite(best.lift) ? `${best.lift.toFixed(1)}× stay` : "only they stay",
    href: "#details",
  };

  return [d1Drop, nudge, lagging, skipping, lever];
}

// ── Value ladder ─────────────────────────────────────────────────────────────

export type TenureWeek = {
  week: number; // 1-based week of life
  reachedN: number; // users who have lived through this whole week
  activeN: number; // …of whom this many used Xyra during it
  avgActiveDays: number | null; // days used that week, among those who used it
  avgFacts: number | null; // facts Xyra knew by the end of that week, same group
};

export function ladder(users: RetentionUser[]) {
  const matured = users.filter((u) => u.ageHours >= 72);
  const m = matured.length;
  const count = (f: (u: RetentionUser) => boolean) => matured.filter(f).length;
  const sum = (f: (u: RetentionUser) => number) => users.reduce((a, u) => a + f(u), 0);
  const accountsN = users.length;
  const withFacts = users.filter((u) => u.counts.facts > 0);

  // The compounding test: among users still around in week N of their life, is
  // usage getting DEEPER (days used per week) as Xyra knows more about them?
  const tenure: TenureWeek[] = [];
  for (let w = 0; w < 8; w++) {
    const reached = users.filter((u) => u.ageHours >= (w + 1) * 7 * 24);
    const active = reached.filter((u) => activeInDays(u, w * 7, w * 7 + 7));
    const avg = (f: (u: RetentionUser) => number) => (active.length ? active.reduce((a, u) => a + f(u), 0) / active.length : null);
    tenure.push({
      week: w + 1,
      reachedN: reached.length,
      activeN: active.length,
      avgActiveDays: avg((u) => u.activeDays.filter((d) => d >= w * 7 && d < w * 7 + 7).length),
      avgFacts: avg((u) => u.factDays.filter((d) => d < w * 7 + 7).length),
    });
  }

  return {
    maturedN: m,
    l1: {
      dumped72: count((u) => within72(u.ms.dump)),
      second72: count((u) => within72(u.ms.secondSession)),
      medianFirstDumpMin: median(matured.filter((u) => within72(u.ms.dump) && u.firstDumpMin !== null).map((u) => u.firstDumpMin!)),
    },
    l2: {
      reminder72: count((u) => within72(u.ms.reminder)),
      reminderAgain72: count((u) => within72(u.ms.reminder2)),
      pushOn: users.filter((u) => u.pushEnabled).length,
      accountsN,
      nudgesSent: sum((u) => u.counts.nudgesSent),
      nudgesAnswered: sum((u) => u.counts.nudgesAnswered),
    },
    l3: {
      usersWithFacts: withFacts.length,
      accountsN,
      medianFacts: median(withFacts.map((u) => u.counts.facts)),
      deepMemoryN: users.filter((u) => u.counts.facts >= 10).length,
      tenure,
    },
  };
}

// ── Formatting ───────────────────────────────────────────────────────────────

export function fmtDuration(min: number | null): string {
  if (min === null) return "—";
  if (min < 1) return "<1 min";
  if (min < 90) return `${Math.round(min)} min`;
  if (min < 48 * 60) return `${Math.round(min / 60)}h`;
  return `${Math.round(min / 1440)}d`;
}
