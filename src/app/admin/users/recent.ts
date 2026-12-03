// "Were they on today? yesterday?" for the roster. Pure and self-contained
// (no value imports), so `npm test` can load it. Days are Chicago calendar
// days (Cole is in Texas), like every date in the admin.

const TZ = "America/Chicago";
const DAY_KEY = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const DAY = 86_400_000;

/** Chicago calendar day of an instant, "YYYY-MM-DD". */
export const chicagoDay = (ms: number) => DAY_KEY.format(new Date(ms));

/** The last `n` Chicago day keys, oldest first, today last. */
export function lastDayKeys(now: number, n = 7): string[] {
  const today = Date.parse(`${chicagoDay(now)}T12:00:00Z`);
  return Array.from({ length: n }, (_, i) => new Date(today - (n - 1 - i) * DAY).toISOString().slice(0, 10));
}

/** Active on each of the last `n` Chicago days? Oldest first, today last. */
export function recentDays(activeDays: ReadonlySet<string>, now: number, n = 7): boolean[] {
  return lastDayKeys(now, n).map((k) => activeDays.has(k));
}

/** Whole Chicago calendar days between two instants (0 = same day). */
export function daysBetween(then: number, now: number): number {
  return Math.round((Date.parse(`${chicagoDay(now)}T12:00:00Z`) - Date.parse(`${chicagoDay(then)}T12:00:00Z`)) / DAY);
}

/** "today · 3h ago", "yesterday", "2d ago", then "Nov 3". Null → "never". */
export function fmtLastActive(iso: string | null | undefined, now: number): string {
  if (!iso) return "never";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "never";
  const d = daysBetween(t, now);
  if (d <= 0) {
    const s = Math.max(0, (now - t) / 1000);
    return s < 60 ? "today · just now" : s < 3600 ? `today · ${Math.floor(s / 60)}m ago` : `today · ${Math.floor(s / 3600)}h ago`;
  }
  if (d === 1) return "yesterday";
  if (d < 14) return `${d}d ago`;
  return new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: TZ, ...(new Date(t).getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) });
}

/** What the activity counts say someone did, for accounts with no tracked first action. */
export function didFromCounts(u: { dashboards: number; items: number; chats: number; dumps: number; stored: number; memories: number; notes: number }): string | null {
  if (u.dashboards > 0) return "made a board";
  if (u.items > 0) return "added to a board";
  if (u.chats + u.dumps > 0) return "chatted";
  if (u.memories > 0 || u.stored > 0) return "saved memories";
  if (u.notes > 0) return "wrote a note";
  return null;
}
