// Number + date formatting for the admin. One place, so every tab reads the
// same way. Rules (SPEC.md §6):
//   • tiles use short numbers (1.2k), tables + tooltips use full (1,234)
//   • money is whole dollars unless cents matter (exact = true)
//   • missing is "—", never 0 or NaN
//   • a percentage on a small base always travels with its count: "3 of 7"
//   • dates are America/Chicago

export const TZ = "America/Chicago";
export const DASH = "—";

type Num = number | null | undefined;
const ok = (n: Num): n is number => typeof n === "number" && Number.isFinite(n);

/** 1,234 */
export function fmtInt(n: Num): string {
  return ok(n) ? Math.round(n).toLocaleString("en-US") : DASH;
}

/** 999 · 1.2k · 15k · 150k · 1.2M (Plausible-style: floor, 1 decimal under 100k) */
export function fmtCompact(n: Num): string {
  if (!ok(n)) return DASH;
  const a = Math.abs(n);
  const sign = n < 0 ? "−" : "";
  const unit = (v: number, s: string) => {
    const d = v >= 100 ? Math.floor(v) : Math.floor(v * 10) / 10;
    return `${sign}${d.toString().replace(/\.0$/, "")}${s}`;
  };
  if (a >= 1e9) return unit(a / 1e9, "B");
  if (a >= 1e6) return unit(a / 1e6, "M");
  if (a >= 1e3) return unit(a / 1e3, "k");
  return `${sign}${Math.round(a)}`;
}

/** Cents → "$1,234" or "$1,234.56" (exact). Whole-dollar values drop ".00". */
export function fmtMoney(cents: Num, currency = "usd", exact = false): string {
  if (!ok(cents)) return DASH;
  const v = cents / 100;
  const whole = Number.isInteger(v);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
    minimumFractionDigits: exact && !whole ? 2 : 0,
    maximumFractionDigits: exact ? 2 : v !== 0 && Math.abs(v) < 10 && !whole ? 2 : 0,
  }).format(v);
}

/** Cents → "$1.2k" for tiles once ≥ $10k, else fmtMoney. */
export function fmtMoneyCompact(cents: Num, currency = "usd"): string {
  if (!ok(cents)) return DASH;
  if (Math.abs(cents) < 1_000_000) return fmtMoney(cents, currency);
  const sym = new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(0).replace(/[\d.,\s]/g, "");
  return `${cents < 0 ? "−" : ""}${sym}${fmtCompact(Math.abs(cents) / 100)}`;
}

/** 0.123 → "12%" (1 decimal under 10%, trailing .0 dropped). Input is a ratio. */
export function fmtPct(ratio: Num, digits?: number): string {
  if (!ok(ratio)) return DASH;
  const p = ratio * 100;
  const d = digits ?? (Math.abs(p) < 10 && p !== 0 ? 1 : 0);
  return `${p.toFixed(d).replace(/\.0$/, "")}%`;
}

/** "3 of 7" — use beside any % whose base is under SMALL_N. */
export function fmtOf(part: Num, whole: Num): string {
  return `${fmtInt(part)} of ${fmtInt(whole)}`;
}

/** Below this base a % or Δ% is noise: show counts, grey the delta. */
export const SMALL_N = 10;

/** Signed delta text: "+3", "−$40", "+12%", "+4 pts". Uses a real minus sign. */
export function fmtSigned(n: Num, kind: "int" | "pct" | "pts" | "money" = "int", currency = "usd"): string {
  if (!ok(n)) return DASH;
  const sign = n > 0 ? "+" : n < 0 ? "−" : "±";
  const a = Math.abs(n);
  switch (kind) {
    case "pct": return `${sign}${fmtPct(a)}`;
    case "pts": return `${sign}${(a * 100).toFixed(a * 100 < 10 ? 1 : 0).replace(/\.0$/, "")} pts`;
    case "money": return `${sign}${fmtMoney(a, currency)}`;
    default: return `${sign}${fmtInt(a)}`;
  }
}

/** "2m 05s", "1h 2m", "45s" */
export function fmtDuration(seconds: Num): string {
  if (!ok(seconds)) return DASH;
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

const asDate = (v: string | number | Date) => (v instanceof Date ? v : new Date(v));

/** "Dec 2" (adds year if not this year) */
export function fmtDate(v: string | number | Date | null | undefined): string {
  if (v == null) return DASH;
  const d = asDate(v);
  if (Number.isNaN(d.getTime())) return DASH;
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }), timeZone: TZ });
}

/** "Dec 2, 3:14 PM" */
export function fmtDateTime(v: string | number | Date | null | undefined): string {
  if (v == null) return DASH;
  const d = asDate(v);
  if (Number.isNaN(d.getTime())) return DASH;
  return d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: TZ });
}

/** "3:14 PM" (Chicago) */
export function fmtTime(v: string | number | Date | null | undefined): string {
  if (v == null) return DASH;
  const d = asDate(v);
  if (Number.isNaN(d.getTime())) return DASH;
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
}

// en-CA formats as YYYY-MM-DD, which sorts as text = chronologically.
const DAY_KEY = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** The Chicago calendar day an instant falls on, as a YYYY-MM-DD key (for bucketing by day). */
export function dayKey(v: string | number | Date): string {
  return DAY_KEY.format(asDate(v));
}

/** A YYYY-MM-DD key (already Chicago) → "Dec 2", no timezone shift. */
export function fmtDayKey(key: string): string {
  const d = new Date(`${key.slice(0, 10)}T12:00:00Z`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** "just now", "5m ago", "3h ago", "2d ago", then a date. */
export function fmtAgo(v: string | number | Date | null | undefined, now = Date.now()): string {
  if (v == null) return DASH;
  const t = asDate(v).getTime();
  if (Number.isNaN(t)) return DASH;
  const s = Math.max(0, (now - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 14) return `${Math.floor(s / 86400)}d ago`;
  return fmtDate(t);
}

/** "1 person" / "3 people"; plural("subscriber", n) → "subscribers" */
export function plural(word: string, n: number, pluralForm?: string): string {
  return n === 1 ? word : pluralForm ?? `${word}s`;
}
export function count(n: number, word: string, pluralForm?: string): string {
  return `${fmtInt(n)} ${plural(word, n, pluralForm)}`;
}
