// The experiment log (Tools → Experiments). Pure: no server imports, so the
// page, the save route and tests share one set of rules.
//
// One experiment = one sentence: "change X → expect step Y from A% to B%".
// It is written before the change ships, against a benchmark (the goal it
// serves). On the check date the measured result goes on the row, and the
// verdict follows from the numbers: no judging by feel afterwards.

import { SCORECARD, type ScoreKey } from "./scorecard.ts";

export type ExperimentRow = {
  id: string;
  benchmark: string | null;
  goal: ScoreKey | null;
  change: string;
  step: string;
  from_pct: number;
  to_pct: number;
  started_on: string; // YYYY-MM-DD
  check_on: string | null;
  result_pct: number | null;
  stopped: boolean;
  note: string | null;
  created_at: string;
  updated_at: string;
};

export type ExperimentInput = {
  benchmark: string | null;
  goal: ScoreKey | null;
  change: string;
  step: string;
  from_pct: number;
  to_pct: number;
  started_on: string;
  check_on: string | null;
  result_pct: number | null;
  stopped: boolean;
  note: string | null;
};

/** running: waiting for its date · due: date passed, no result yet · hit / missed: measured · stopped: called off. */
export type Verdict = "running" | "due" | "hit" | "missed" | "stopped";

/** Scorecard KPIs an experiment can target: the rates (the sentence is in percents). */
export const GOAL_OPTIONS = SCORECARD.rows.filter((r) => r.kind === "rate").map((r) => ({ key: r.key, label: r.sub ? `${r.metric} sign-up` : r.metric, step: r.definition, target: r.target }));
const GOAL_KEYS = new Set<string>(GOAL_OPTIONS.map((g) => g.key));

/** Experiments still in play (no result, not stopped), by goal. */
export function goalsWithExperiment(rows: Pick<ExperimentRow, "goal" | "result_pct" | "stopped">[]): ScoreKey[] {
  return Array.from(new Set(rows.filter((r) => r.goal && r.result_pct == null && !r.stopped).map((r) => r.goal as ScoreKey)));
}

/** Steps people measure most, offered in the form (anything else can be typed). */
export const SUGGESTED_STEPS = [
  "Visit → account",
  "Account → AI connected",
  "AI connected → memory within 7 days",
  "AI connected → said it saves on its own",
  "Account → paid",
];

const DATE = /^\d{4}-\d{2}-\d{2}$/;

const pct = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1)}%`;
export const fmtPct = pct;

/** The one sentence. */
export function sentence(e: Pick<ExperimentRow, "change" | "step" | "from_pct" | "to_pct">): string {
  return `${e.change} → expect ${e.step} from ${pct(e.from_pct)} to ${pct(e.to_pct)}`;
}

/** Hit when the result reached the target in the direction expected (up, or down for a step meant to drop). */
export function verdict(e: Pick<ExperimentRow, "from_pct" | "to_pct" | "result_pct" | "stopped" | "check_on">, today: string): Verdict {
  if (e.stopped) return "stopped";
  if (e.result_pct == null) return e.check_on && e.check_on <= today ? "due" : "running";
  const up = e.to_pct > e.from_pct;
  return (up ? e.result_pct >= e.to_pct : e.result_pct <= e.to_pct) ? "hit" : "missed";
}

/** How far it moved from the baseline, in points, signed so "+" is always toward the target. */
export function movedPoints(e: Pick<ExperimentRow, "from_pct" | "to_pct" | "result_pct">): number | null {
  if (e.result_pct == null) return null;
  const d = e.result_pct - e.from_pct;
  return Math.round((e.to_pct > e.from_pct ? d : -d) * 10) / 10;
}

function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace("%", "").trim());
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : NaN;
}

function text(v: unknown, max: number): string | null {
  if (typeof v !== "string") return null;
  const t = v.trim().replace(/\s+/g, " ");
  return t ? t.slice(0, max) : null;
}

/** Checks a posted experiment. Returns the clean row or the first problem, in words for the form. */
export function parseExperiment(body: Record<string, unknown> | null | undefined): { ok: true; value: ExperimentInput } | { ok: false; error: string } {
  if (!body) return { ok: false, error: "Nothing sent" };
  const change = text(body.change, 400);
  const step = text(body.step, 160);
  const from = num(body.from_pct);
  const to = num(body.to_pct);
  const result = num(body.result_pct);
  if (!change) return { ok: false, error: "Say what you're changing" };
  if (!step) return { ok: false, error: "Say which step it should move" };
  for (const [label, n] of [["From", from], ["To", to], ["Result", result]] as const) {
    if (Number.isNaN(n) || (n != null && (n < 0 || n > 100))) return { ok: false, error: `${label} has to be a percent between 0 and 100` };
  }
  if (from == null || to == null) return { ok: false, error: "Give the baseline and the target percent" };
  if (from === to) return { ok: false, error: "The target has to differ from the baseline" };
  const started = typeof body.started_on === "string" && DATE.test(body.started_on) ? body.started_on : null;
  if (!started) return { ok: false, error: "Give the date it started" };
  const check = typeof body.check_on === "string" && DATE.test(body.check_on) ? body.check_on : null;
  if (check && check < started) return { ok: false, error: "The check date can't be before the start" };
  return {
    ok: true,
    value: {
      benchmark: text(body.benchmark, 160),
      goal: typeof body.goal === "string" && GOAL_KEYS.has(body.goal) ? (body.goal as ScoreKey) : null,
      change,
      step,
      from_pct: from,
      to_pct: to,
      started_on: started,
      check_on: check,
      result_pct: result,
      stopped: body.stopped === true,
      note: typeof body.note === "string" ? body.note.trim().slice(0, 2000) || null : null,
    },
  };
}

/** Rows grouped by benchmark, groups in the order their newest experiment started; no-benchmark last. */
export function groupByBenchmark<T extends Pick<ExperimentRow, "benchmark" | "started_on" | "created_at">>(rows: T[]): { benchmark: string | null; rows: T[] }[] {
  const sorted = [...rows].sort((a, b) => (b.started_on.localeCompare(a.started_on) || b.created_at.localeCompare(a.created_at)));
  const groups = new Map<string | null, T[]>();
  for (const r of sorted) {
    const k = r.benchmark?.trim() || null;
    const g = groups.get(k);
    if (g) g.push(r);
    else groups.set(k, [r]);
  }
  const out = Array.from(groups, ([benchmark, rs]) => ({ benchmark, rows: rs }));
  return [...out.filter((g) => g.benchmark !== null), ...out.filter((g) => g.benchmark === null)];
}
