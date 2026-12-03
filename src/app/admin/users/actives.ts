// Active accounts over any date range, by how they used xyra (Users tab trend).
// The server sends each real account's active days as day numbers; the chart
// buckets them by day, week or month for whatever range is picked, counting a
// person once per bucket: by hand, their AI, or both.

export type ActivityDays = {
  /** Day 0 (YYYY-MM-DD, UTC days like the rest of the tab). */
  start: string;
  /** Today's day number. */
  today: number;
  users: { a: number[]; i: number[]; s: number | null }[]; // app days, AI days, signup day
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
