import { fmtCompact, fmtDayKey, fmtInt, fmtMoney, fmtMoneyCompact, fmtPct } from "../format";

export type YFormat = "int" | "money" | "pct";
export type XFormat = "day" | "month" | "label";

/**
 * Clean axis: top and 3–5 round ticks from 0. `integer` (counts of people)
 * keeps every tick a whole number: no "0.5 accounts" on a quiet week.
 */
export function niceTicks(max: number, target = 4, integer = false): { top: number; ticks: number[] } {
  if (!(max > 0)) return { top: 1, ticks: [0, 1] };
  const raw = max / target;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const mults = integer ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10];
  let step = mults.map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow;
  if (integer) step = Math.max(1, Math.round(step));
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 1e6; v += step) ticks.push(Number(v.toFixed(10)));
  return { top, ticks };
}

export function fmtAxis(v: number, f: YFormat, currency = "usd"): string {
  if (f === "money") return fmtMoneyCompact(v, currency);
  if (f === "pct") return fmtPct(v, 0);
  return fmtCompact(v);
}

export function fmtValue(v: number | null | undefined, f: YFormat, currency = "usd"): string {
  if (f === "money") return fmtMoney(v, currency);
  if (f === "pct") return fmtPct(v);
  return fmtInt(v);
}

export function fmtX(x: string, f: XFormat): string {
  if (f === "day") return fmtDayKey(x);
  if (f === "month") {
    const d = new Date(`${x.slice(0, 7)}-15T12:00:00Z`);
    return d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
  }
  return x;
}

export type SeriesColor = number | "prev" | "other" | "unknown";

/**
 * Series colour by slot (1–6), "prev" (comparison), "other" (neutral tail) or
 * "unknown" (the no-site-visit account bucket: "other" at 45%, drawn with a
 * ring so it reads as "not known", not as a channel).
 */
export function seriesColor(c: SeriesColor | undefined, i = 0): string {
  if (c === "prev") return "rgb(var(--ui-series-prev))";
  if (c === "other") return "rgb(var(--ui-series-other))";
  if (c === "unknown") return "rgb(var(--ui-series-other) / 0.45)";
  const slot = typeof c === "number" ? c : (i % 6) + 1;
  return `rgb(var(--ui-series-${slot}))`;
}
