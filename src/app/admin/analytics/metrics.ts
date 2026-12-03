// Pure helpers for the Analytics and Funnel tabs: no imports (type-only ones
// are erased), so `npm test` loads this file straight into node:test.

/** One row of the app's public.user_activation_v1 view (service role only). */
export type ActivationRow = {
  user_id: string;
  signup_at: string | null;
  first_action_at: string | null;
  first_ai_connected_at: string | null;
  last_seen_at: string | null;
  signup_method: string | null;
  platform: string | null;
  via_handoff: boolean | null;
  tour_outcome: "completed" | "skipped" | "timed_out" | null;
  tour_last_step: string | null;
  first_action_kind: "board" | "memory" | "note" | "chat" | "connect" | "reminder" | null;
  first_action_source: string | null;
  first_ai_connected_app: "claude" | "chatgpt" | "gemini" | "cursor" | "other" | null;
  activated: boolean | null;
  returned_d1: boolean | null;
  returned_d7: boolean | null;
  invited_by: string | null;
  time_to_first_action_s: number | null;
  boards_7d: number | null;
  memories_7d: number | null;
  active_days_7d: number | null;
};

/**
 * True when a PostgREST/Postgres error means "this view or column isn't there
 * (yet)": 42P01 undefined table, 42703 undefined column, PGRST205 table not in
 * the schema cache, PGRST204 column not in the schema cache.
 */
export function isMissingRelation(err: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!err) return false;
  const code = (err.code ?? "").toUpperCase();
  if (code === "42P01" || code === "42703" || code === "PGRST205" || code === "PGRST204") return true;
  const msg = (err.message ?? "").toLowerCase();
  return /does not exist|could not find the (table|relation|column)|schema cache/.test(msg);
}

const DAY = 86_400_000;

/**
 * The previous window of equal length, ending where this one starts.
 * Presets have an open end (now); "all time" has no previous window.
 */
export function previousWindow(
  startIso: string | null,
  endIso: string | null,
  nowMs: number = Date.now(),
): { startIso: string; endIso: string } | null {
  if (!startIso) return null;
  const start = Date.parse(startIso);
  const end = endIso ? Date.parse(endIso) : nowMs;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return null;
  const len = end - start;
  return { startIso: new Date(start - len).toISOString(), endIso: new Date(start).toISOString() };
}

/** Relative change (0.25 = +25%), null when there is no base to compare with. */
export function relChange(cur: number, prev: number | null | undefined): number | null {
  if (prev == null || prev <= 0) return null;
  return (cur - prev) / prev;
}

/** a / b as a ratio, null when b is 0. */
export function ratio(a: number, b: number): number | null {
  return b > 0 ? a / b : null;
}

/** Evenly sample a long series down to ~n points (keeps first and last). */
export function sample<T>(xs: T[], n = 40): T[] {
  if (xs.length <= n) return xs;
  const step = (xs.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => xs[Math.round(i * step)]);
}

/** The channel part of a source key ("search · google" → "search"). */
export function channelOf(sourceKey: string): string {
  return sourceKey.split(" · ")[0];
}

/** Whole days between an ISO time and now (floored). */
export function ageDays(iso: string, nowMs: number = Date.now()): number {
  return Math.floor((nowMs - Date.parse(iso)) / DAY);
}

// ── Accounts per day, stacked by source ────────────────────────────────────
// The chart has 6 colour slots; channels that share a slot (instagram +
// facebook) or have none fold into "Other". Unknown is always its own series,
// drawn last. Series keys are "src:<channel>" because the chart's x key is
// "x", which is also X's channel name.

export type DayAccount = { day: string; source: string };
export type StackSeries = { key: string; label: string; slot: number | "other" | "unknown" };

export function stackAccountsBySource(
  days: string[],
  accounts: DayAccount[],
  slotOf: (channel: string) => number | null,
  labelOf: (channel: string) => string,
  maxSeries = 5,
): { series: StackSeries[]; data: ({ x: string } & Record<string, number | string>)[] } {
  const isUnknown = (s: string) => s === "unknown";
  // Rank channels by accounts; keep the top ones whose slot is free.
  const totals = new Map<string, number>();
  for (const a of accounts) {
    const ch = channelOf(a.source);
    if (isUnknown(ch)) continue;
    totals.set(ch, (totals.get(ch) ?? 0) + 1);
  }
  const ranked = Array.from(totals.entries()).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]));
  const kept: StackSeries[] = [];
  const usedSlots = new Set<number>();
  for (const [ch] of ranked) {
    const slot = slotOf(ch);
    if (slot == null || usedSlots.has(slot) || kept.length >= maxSeries) continue;
    usedSlots.add(slot);
    kept.push({ key: `src:${ch}`, label: labelOf(ch), slot });
  }
  const keptKeys = new Set(kept.map((s) => s.key));
  const folded = ranked.filter(([ch]) => !keptKeys.has(`src:${ch}`)).map(([ch]) => ch);
  const hasOther = folded.length > 0;
  const hasUnknown = accounts.some((a) => isUnknown(channelOf(a.source)));
  const series: StackSeries[] = [
    ...kept,
    ...(hasOther ? [{ key: "src:_other", label: folded.includes("direct") ? "Direct & other" : "Other sources", slot: "other" as const }] : []),
    ...(hasUnknown ? [{ key: "src:unknown", label: "Unknown", slot: "unknown" as const }] : []),
  ];
  const byDay = new Map<string, Record<string, number>>();
  for (const d of days) byDay.set(d, Object.fromEntries(series.map((s) => [s.key, 0])));
  for (const a of accounts) {
    const row = byDay.get(a.day);
    if (!row) continue;
    const ch = channelOf(a.source);
    const key = isUnknown(ch) ? "src:unknown" : keptKeys.has(`src:${ch}`) ? `src:${ch}` : "src:_other";
    row[key] = (row[key] ?? 0) + 1;
  }
  return { series, data: days.map((d) => ({ x: d, ...byDay.get(d)! })) };
}

/** Trailing-window ratio per point (sum of num / sum of den over the last `w` points); 0 when den is 0. */
export function rollingRatio(num: number[], den: number[], w = 7): number[] {
  return num.map((_, i) => {
    let a = 0;
    let b = 0;
    for (let j = Math.max(0, i - w + 1); j <= i; j++) {
      a += num[j] ?? 0;
      b += den[j] ?? 0;
    }
    return b > 0 ? a / b : 0;
  });
}
