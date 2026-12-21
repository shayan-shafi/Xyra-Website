// The goals scorecard on /admin/snapshot: the metrics we report as hit or miss
// on one date. Pure (no server imports): the definitions, the period, and the
// verdict rules live here; src/app/admin/snapshot/scorecardData.ts fills in the
// measured numbers from the Funnel tab's loader and the Activity log.
//
// To set the next scorecard, change SCORECARD (period + rows) and nothing else.

export type ScoreKind = "rate" | "count";

export type ScoreDef = {
  key: ScoreKey;
  metric: string;
  definition: string;
  /**
   * "baseline_week" = measured over the Snapshot's baseline week (Mon Dec 14 –
   * Sun Dec 20, lib/kpiBaseline BASELINE_WINDOW) with the same rules as "now",
   * frozen once (2026-12-21: the hand-typed numbers predated the Funnel fixes).
   * null = "measure week 1": the period's first 7 days become the baseline.
   */
  baseline: "baseline_week" | null;
  target: number;
  kind: ScoreKind;
  /** Shown as a sub-row (↳) of the row above. */
  sub?: boolean;
};

export type ScoreKey = "site_conversion" | "outreach" | "signup" | "signup_web" | "signup_mobile" | "ai_connected" | "skill" | "import";

export const SCORECARD: { title: string; start: string; endExclusive: string; reportOn: string; rows: ScoreDef[] } = {
  title: "Goals scorecard",
  // Mon Dec 22 → Sun Jan 11 (Chicago days), three whole weeks.
  start: "2026-12-22",
  endExclusive: "2027-01-12",
  reportOn: "2027-01-11",
  rows: [
    { key: "site_conversion", metric: "Site conversion", definition: "Site visits → “Start Your Brain” click", baseline: "baseline_week", target: 10, kind: "rate" },
    { key: "outreach", metric: "Direct outreach", definition: "People contacted 1:1 (DMs, emails)", baseline: "baseline_week", target: 500, kind: "count" },
    { key: "signup", metric: "Signup completion", definition: "Click → account created, all devices", baseline: "baseline_week", target: 75, kind: "rate" },
    { key: "signup_web", metric: "Web", definition: "Desktop click → account", baseline: "baseline_week", target: 90, kind: "rate", sub: true },
    { key: "signup_mobile", metric: "Mobile", definition: "Phone click → account", baseline: "baseline_week", target: 50, kind: "rate", sub: true },
    { key: "ai_connected", metric: "AI connected", definition: "Account → AI connected", baseline: "baseline_week", target: 75, kind: "rate" },
    { key: "skill", metric: "Skill connected", definition: "Share of AI-connected users whose skill sends memories automatically", baseline: null, target: 50, kind: "rate" },
    { key: "import", metric: "Memory import", definition: "Share of AI-connected users who complete an import", baseline: null, target: 60, kind: "rate" },
  ],
};

/** A measured value: a rate as n of `of`, or a plain count. null = can't be read right now. */
export type Measured = { n: number; of: number | null } | null;

export type ScoreStatus = "not_started" | "on_track" | "behind" | "hit" | "missed" | "no_data";

const DAY = 86_400_000;
const dayMs = (d: string) => Date.parse(`${d}T12:00:00Z`);

export function addDay(d: string, n: number): string {
  return new Date(dayMs(d) + n * DAY).toISOString().slice(0, 10);
}

/** The value as a number: a percent for rates (null when nothing to divide by), the count for counts. */
export function valueOf(m: Measured, kind: ScoreKind): number | null {
  if (!m) return null;
  if (kind === "count") return m.n;
  if (!m.of) return null;
  return Math.round((m.n / m.of) * 1000) / 10;
}

/** Share of the period gone by, 0…1, on Chicago day `today`. */
export function elapsed(today: string, start = SCORECARD.start, endExclusive = SCORECARD.endExclusive): number {
  const total = (dayMs(endExclusive) - dayMs(start)) / DAY;
  const done = (dayMs(addDay(today, 1)) - dayMs(start)) / DAY;
  return Math.min(1, Math.max(0, done / total));
}

/**
 * Before the report date a rate is on track when it is at or past its target
 * already, and a count when it is at its pace (target × share of the period
 * gone). From the report date on, it's hit or missed.
 */
export function statusOf(def: Pick<ScoreDef, "kind" | "target">, value: number | null, today: string, cfg = SCORECARD): ScoreStatus {
  if (today < cfg.start) return "not_started";
  if (value == null) return "no_data";
  const final = today >= cfg.reportOn;
  if (final) return value >= def.target ? "hit" : "missed";
  if (def.kind === "count") return value >= Math.floor(def.target * elapsed(today, cfg.start, cfg.endExclusive)) ? "on_track" : "behind";
  return value >= def.target ? "on_track" : "behind";
}

/** "Measure week 1" rows: their baseline is the first 7 days, readable once those are over. */
export function weekOneEnd(cfg = SCORECARD): string {
  return addDay(cfg.start, 7);
}

export function fmtScore(v: number | null, kind: ScoreKind): string {
  if (v == null) return "—";
  if (kind === "count") return v.toLocaleString("en-US");
  return `${Number.isInteger(v) ? v : v.toFixed(1)}%`;
}
