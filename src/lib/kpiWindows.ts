// Chicago-time windows for the KPI snapshot (src/lib/kpiSnapshot.ts) and,
// later, the daily / weekly digests.
//
// Every window is whole Chicago calendar days: [fromDay, toDay) with toDay
// EXCLUSIVE, the same convention as Analytics' custom range (?start=&end=,
// analytics/data.ts resolveWindow). That is what makes the numbers line up:
// a snapshot for Dec 1 → Dec 8 is the Analytics tab's custom range
// 2026-12-01 → 2026-12-08.
//
// Weeks run Monday → Sunday (Chicago). The previous window is the one the
// deltas compare with:
//   this week   Mon → today       vs  last week's Mon → the same weekday
//   last week   Mon → Sun         vs  the week before
//   last 7 days today−6 → today   vs  the 7 days before
//   this month  1st → today       vs  last month's 1st → the same day (clipped)
//   last month  the whole month   vs  the month before
//   custom      start → end       vs  the same number of days just before
//
// Pure module with NO imports (node:test loads it straight).

export type SnapshotRangeKey = "thisweek" | "lastweek" | "last7" | "thismonth" | "lastmonth" | "custom";

export const SNAPSHOT_RANGES: { key: Exclude<SnapshotRangeKey, "custom">; label: string; title: string }[] = [
  // Short labels so the six options (with Custom) fit a 390px phone.
  { key: "thisweek", label: "This wk", title: "This week: Monday to now (Chicago)" },
  { key: "lastweek", label: "Last wk", title: "Last week: Monday to Sunday (Chicago)" },
  { key: "last7", label: "7 days", title: "Last 7 days, ending today (Chicago)" },
  { key: "thismonth", label: "This mo", title: "This month: the 1st to now (Chicago)" },
  { key: "lastmonth", label: "Last mo", title: "Last month: the whole calendar month (Chicago)" },
];

export const DEFAULT_SNAPSHOT_RANGE: SnapshotRangeKey = "lastweek";

export type DayWindow = {
  /** First Chicago day, YYYY-MM-DD (inclusive). */
  fromDay: string;
  /** Day after the last one, YYYY-MM-DD (exclusive). */
  toDay: string;
};

export type SnapshotRange = DayWindow & {
  key: SnapshotRangeKey;
  /** "Dec 1 – Dec 7" */
  label: string;
  /** The window runs into today (numbers still moving). */
  partial: boolean;
  prev: DayWindow & { label: string };
  /** Set when a custom range was invalid; the default range is used instead. */
  error: string | null;
};

const TZ = "America/Chicago";
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const DAY_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** The Chicago calendar day an instant falls on. */
export function chicagoDay(v: number | string | Date): string {
  return DAY_FMT.format(v instanceof Date ? v : new Date(v));
}

/** YYYY-MM-DD + n days (calendar arithmetic, no time zone involved). */
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Whole days from a to b (b − a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** The Monday on or before a day. */
export function mondayOf(day: string): string {
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(day, -((dow + 6) % 7));
}

/** The 1st of the day's month. */
export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** The 1st of the month before. */
export function prevMonthStart(day: string): string {
  const [y, m] = day.split("-").map(Number);
  return m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, "0")}-01`;
}

/**
 * 00:00 America/Chicago on a day, as a UTC ISO instant (DST-aware). Same
 * method as analytics/data.ts chicagoMidnightToUtcIso, so the instants match.
 */
export function chicagoMidnightIso(day: string): string {
  const naive = new Date(`${day}T00:00:00Z`);
  const asCt = new Date(naive.toLocaleString("en-US", { timeZone: TZ }));
  const asUtc = new Date(naive.toLocaleString("en-US", { timeZone: "UTC" }));
  return new Date(naive.getTime() - (asCt.getTime() - asUtc.getTime())).toISOString();
}

/** A day window as UTC instants: [fromIso, toIso). */
export function windowIso(w: DayWindow): { fromIso: string; toIso: string } {
  return { fromIso: chicagoMidnightIso(w.fromDay), toIso: chicagoMidnightIso(w.toDay) };
}

const short = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** "Dec 1 – Dec 7" (toDay is exclusive); one day reads "Dec 1". */
export function windowLabel(w: DayWindow): string {
  const last = addDays(w.toDay, -1);
  return last <= w.fromDay ? short(w.fromDay) : `${short(w.fromDay)} – ${short(last)}`;
}

function withPrev(key: SnapshotRangeKey, w: DayWindow, prev: DayWindow, today: string, error: string | null = null): SnapshotRange {
  return {
    key,
    ...w,
    label: windowLabel(w),
    partial: w.toDay > today,
    prev: { ...prev, label: windowLabel(prev) },
    error,
  };
}

/** Same length, just before. */
function before(w: DayWindow): DayWindow {
  const n = daysBetween(w.fromDay, w.toDay);
  return { fromDay: addDays(w.fromDay, -n), toDay: w.fromDay };
}

/**
 * Resolves ?range= / ?start= / ?end= (Chicago dates, end exclusive) into a
 * window and the one before it. An invalid custom range falls back to the
 * default (last week) with `error` set.
 */
export function resolveSnapshotRange(params: { range?: string | null; start?: string | null; end?: string | null }, now: number = Date.now()): SnapshotRange {
  const today = chicagoDay(now);
  const tomorrow = addDays(today, 1);
  const start = params.start?.trim() || null;
  const end = params.end?.trim() || null;

  let error: string | null = null;
  if (start || end) {
    if (!start || !end) error = "Pick both a start and an end date.";
    else if (!YMD.test(start) || !YMD.test(end)) error = "Dates must be YYYY-MM-DD.";
    else if (end <= start) error = "The end date is exclusive: pick an end at least one day after the start.";
    else if (daysBetween(start, end) > 400) error = "Pick a range of 400 days or less.";
    else {
      const w = { fromDay: start, toDay: end };
      return withPrev("custom", w, before(w), today);
    }
  }

  const key = (SNAPSHOT_RANGES.find((r) => r.key === params.range)?.key ?? DEFAULT_SNAPSHOT_RANGE) as SnapshotRangeKey;
  const monday = mondayOf(today);
  switch (key) {
    case "thisweek": {
      const w = { fromDay: monday, toDay: tomorrow };
      return withPrev(key, w, { fromDay: addDays(monday, -7), toDay: addDays(tomorrow, -7) }, today, error);
    }
    case "last7": {
      const w = { fromDay: addDays(today, -6), toDay: tomorrow };
      return withPrev(key, w, before(w), today, error);
    }
    case "thismonth": {
      const from = monthStart(today);
      const prevFrom = prevMonthStart(today);
      const prevTo = addDays(prevFrom, daysBetween(from, tomorrow));
      return withPrev(key, { fromDay: from, toDay: tomorrow }, { fromDay: prevFrom, toDay: prevTo < from ? prevTo : from }, today, error);
    }
    case "lastmonth": {
      const from = prevMonthStart(today);
      return withPrev(key, { fromDay: from, toDay: monthStart(today) }, { fromDay: prevMonthStart(from), toDay: from }, today, error);
    }
    case "lastweek":
    default: {
      const w = { fromDay: addDays(monday, -7), toDay: monday };
      return withPrev("lastweek", w, before(w), today, error);
    }
  }
}

export type KpiWeek = DayWindow & { weekStart: string; label: string; partial: boolean };

/**
 * The last `n` Chicago weeks (Mon–Sun), oldest first; the last one is this
 * week, still running (toDay = tomorrow, partial).
 */
export function lastWeeks(n: number, now: number = Date.now()): KpiWeek[] {
  const today = chicagoDay(now);
  const tomorrow = addDays(today, 1);
  const thisMonday = mondayOf(today);
  const out: KpiWeek[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const weekStart = addDays(thisMonday, -7 * i);
    const end = addDays(weekStart, 7);
    const partial = end > tomorrow;
    out.push({ weekStart, fromDay: weekStart, toDay: partial ? tomorrow : end, label: i === 0 ? "This wk" : short(weekStart), partial });
  }
  return out;
}
