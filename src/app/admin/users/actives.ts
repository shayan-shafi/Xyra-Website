// Active accounts over any date range, by how they used xyra (Users tab trend).
// The server sends each real account's active days as day numbers; the chart
// buckets them by day, week or month for whatever range is picked, counting a
// person once per bucket: by hand, their AI, or both.

export type ActivityDays = {
  /** Day 0 (YYYY-MM-DD, UTC days like the rest of the tab). */
  start: string;
  /** Today's day number. */
  today: number;
  // app days, AI days, signup day; x = days they put something in (by hand or
  // through their AI: boards, chat, memories, notes, AI writes; no opens, no AI reads)
  users: { a: number[]; i: number[]; x?: number[]; s: number | null }[];
};

/**
 * How a person counts for DAU / WAU / MAU:
 *   active   – opened xyra (web or phone) or used it, or their AI read or
 *              wrote the brain (the Users tab's rule): everyone who showed up
 *   action   – put something in: a board row, a chat message, a memory or
 *              note, an AI write (agentic writes count)
 *   readonly – showed up but put nothing in (opened the app, or their AI only
 *              read). readonly + action = active, nobody in both.
 * For a window, a person is "action" if they acted on any day in it, else
 * "readonly" if they showed up at all; for DAU the same, day by day.
 */
export type ActiveMode = "active" | "action" | "readonly";

type ActUser = ActivityDays["users"][number];
const anyIn = (days: number[], a: number, b: number) => days.some((d) => d >= a && d <= b);
const hitIn = (u: ActUser, a: number, b: number, mode: ActiveMode) => {
  const acted = anyIn(u.x ?? [], a, b);
  if (mode === "action") return acted;
  const showed = anyIn(u.a, a, b) || anyIn(u.i, a, b) || acted;
  return mode === "readonly" ? showed && !acted : showed;
};
const daysOf = (u: ActUser, mode: ActiveMode) => {
  if (mode === "action") return u.x ?? [];
  const all = [...u.a, ...u.i];
  if (mode === "active") return all;
  const acted = new Set(u.x ?? []);
  return all.filter((d) => !acted.has(d));
};

export type Grain = "day" | "week" | "month";
export type ActiveBucket = { label: string; from: string; to: string; app: number; ai: number; both: number; signups: number };

const DAY = 86_400_000;
export const dayIso = (start: string, n: number) => new Date(Date.parse(`${start}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const dayNum = (start: string, iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY);

/** Day for short ranges, week up to ~6 months, month beyond. */
export function autoGrain(days: number): Grain {
  return days <= 45 ? "day" : days <= 200 ? "week" : "month";
}

const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });

/**
 * Buckets over [from, to] (day numbers, inclusive), oldest first. Weeks run
 * back from `to` in 7-day steps (the last bar ends on `to`); months are
 * calendar months clipped to the range.
 */
export function activeBuckets(act: ActivityDays, from: number, to: number, grain: Grain): ActiveBucket[] {
  if (to < from) return [];
  const ranges: [number, number][] = [];
  if (grain === "day") for (let d = from; d <= to; d++) ranges.push([d, d]);
  else if (grain === "week") for (let end = to; end >= from; end -= 7) ranges.unshift([Math.max(from, end - 6), end]);
  else {
    let d = from;
    while (d <= to) {
      const iso = dayIso(act.start, d);
      const next = new Date(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7), 1)).toISOString().slice(0, 10);
      const end = Math.min(to, dayNum(act.start, next) - 1);
      ranges.push([d, end]);
      d = end + 1;
    }
  }
  const any = (days: number[], a: number, b: number) => days.some((x) => x >= a && x <= b);
  return ranges.map(([a, b]) => {
    let app = 0, ai = 0, both = 0, signups = 0;
    for (const u of act.users) {
      if (u.s !== null && u.s >= a && u.s <= b) signups++;
      const x = any(u.a, a, b), y = any(u.i, a, b);
      if (x && y) both++;
      else if (x) app++;
      else if (y) ai++;
    }
    const fromIso = dayIso(act.start, a), toIso = dayIso(act.start, b);
    const label =
      grain === "day" ? fmt(fromIso, { month: "short", day: "numeric" })
      : grain === "week" ? (b === act.today ? "This wk" : fmt(fromIso, { month: "short", day: "numeric" }))
      : fmt(fromIso, { month: "short", year: "2-digit" });
    return { label, from: fromIso, to: toIso, app, ai, both, signups };
  });
}

/**
 * People active (in the app or through their AI) in [fromDay, toDay) (toDay
 * exclusive, YYYY-MM-DD), counted once each, as the Actives chart counts a
 * week bar. A window of a week or less counts whole; a longer one counts its
 * last 7 days, so the answer is always a WEEKLY active number. Days past
 * today are cut off. Used by the KPI snapshot (src/lib/kpiSnapshot.ts).
 */
export function windowActives(act: ActivityDays, fromDay: string, toDay: string, mode: ActiveMode = "active"): number {
  const b = Math.min(dayNum(act.start, toDay) - 1, act.today);
  const a = Math.max(dayNum(act.start, fromDay), b - 6, 0);
  if (b < a) return 0;
  return act.users.filter((u) => hitIn(u, a, b, mode)).length;
}

/** The window's last day (toDay exclusive) as a day number, capped at today. */
const lastDayOf = (act: ActivityDays, toDay: string) => Math.min(dayNum(act.start, toDay) - 1, act.today);

/**
 * MAU: people active in the 30 days ending on the window's last day (today,
 * if the window runs past it), counted once each. Same activity as the
 * Actives chart (app or AI), or only action days. Used by the KPI snapshot.
 */
export function monthlyActives(act: ActivityDays, toDay: string, mode: ActiveMode = "active"): number {
  const b = lastDayOf(act, toDay);
  const a = Math.max(b - 29, 0);
  if (b < 0) return 0;
  return act.users.filter((u) => hitIn(u, a, b, mode)).length;
}

/**
 * DAU: average people active per day over [fromDay, toDay). Days past today
 * are cut off, and today (still running) is left out unless it's the only
 * day in the window. Used by the KPI snapshot.
 */
export function avgDailyActives(act: ActivityDays, fromDay: string, toDay: string, mode: ActiveMode = "active"): number {
  let b = lastDayOf(act, toDay);
  const a = Math.max(dayNum(act.start, fromDay), 0);
  if (b === act.today && b > a) b--;
  if (b < a) return 0;
  const perDay = new Map<number, Set<number>>();
  act.users.forEach((u, idx) => {
    for (const x of daysOf(u, mode)) {
      if (x < a || x > b) continue;
      const s = perDay.get(x) ?? new Set<number>();
      s.add(idx);
      perDay.set(x, s);
    }
  });
  let total = 0;
  for (const s of perDay.values()) total += s.size;
  return total / (b - a + 1);
}
