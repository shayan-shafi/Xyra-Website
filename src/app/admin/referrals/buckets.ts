// Chicago-time week/month buckets for the joins chart. Pure, no imports.

const DAY = 86_400_000;
const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });

/** YYYY-MM-DD in Chicago. */
export function chicagoDay(t: number): string {
  return dayFmt.format(new Date(t));
}

/** Monday (YYYY-MM-DD) of the Chicago week containing `t`. */
export function weekKey(t: number): string {
  const d = new Date(`${chicagoDay(t)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** YYYY-MM in Chicago. */
export function monthKey(t: number): string {
  return chicagoDay(t).slice(0, 7);
}

/** Every bucket key from `start` to `end` inclusive, oldest first. */
export function bucketKeys(start: number, end: number, unit: "week" | "month"): string[] {
  const keys: string[] = [];
  if (unit === "week") {
    const d = new Date(`${weekKey(start)}T12:00:00Z`);
    const last = weekKey(end);
    for (let k = d.toISOString().slice(0, 10); k <= last; d.setUTCDate(d.getUTCDate() + 7), k = d.toISOString().slice(0, 10)) keys.push(k);
  } else {
    const [y0, m0] = monthKey(start).split("-").map(Number);
    const last = monthKey(end);
    for (let y = y0, m = m0; ; m === 12 ? ((m = 1), y++) : m++) {
      const k = `${y}-${String(m).padStart(2, "0")}`;
      if (k > last) break;
      keys.push(k);
    }
  }
  return keys;
}

export { DAY };
