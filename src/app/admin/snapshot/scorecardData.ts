import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { resolveWindow } from "@/app/admin/analytics/data";
import { fetchFunnelData, type FunnelData } from "@/app/admin/funnel/data";
import { MANUAL_TABLE, SCORECARD, addDay, manualKey, statusOf, valueOf, weekOneEnd, type Measured, type ScoreDef, type ScoreKey, type ScoreStatus } from "@/lib/scorecard";
import { cached } from "@/lib/ttlCache";
import type { GoalInputs } from "@/lib/goalActions";
import { dayKey } from "../_ui/format";

// Server-only: the goals scorecard's measured numbers (definitions and rules:
// src/lib/scorecard.ts). Every rate comes from the Funnel tab's loader for the
// scorecard period, so a row reads the same as Funnel set to those dates, with
// team, test and hidden people left out. Direct outreach has no source: it is
// typed in on the card and kept in admin_scorecard_counts (site project).

export type ScorecardRow = ScoreDef & {
  current: Measured;
  currentValue: number | null;
  /** The baseline to show: the fixed one, or week 1 once it's over (null while it's being measured). */
  baselineValue: number | null;
  baselineFromWeekOne: boolean;
  status: ScoreStatus;
};

export type ScorecardData = {
  title: string;
  start: string;
  endExclusive: string;
  reportOn: string;
  today: string;
  weekOneEnd: string;
  rows: ScorecardRow[];
  /** Typed-in counts can be saved (the table exists). */
  manualReady: boolean;
  manualUpdatedAt: Partial<Record<ScoreKey, string>>;
  notes: string[];
};

const rate = (n: number | null | undefined, of: number | null | undefined): Measured => (n == null || of == null ? null : { n, of });
const stepN = (d: FunnelData, path: "all" | "phone" | "laptop", key: string) => d.paths[path].steps.find((s) => s.key === key)?.n ?? null;

/** Funnel numbers → one measurement per scorecard row (outreach is typed in, not read here). */
export function measuredFrom(d: FunnelData | null): Partial<Record<ScoreKey, Measured>> {
  if (!d) return {};
  // Accounts live in the app database: without it, every "→ account" rate is unknown, not 0%.
  const ai = d.appConnected;
  return {
    site_conversion: rate(stepN(d, "all", "start"), stepN(d, "all", "visitors")),
    signup: ai ? rate(stepN(d, "all", "account"), stepN(d, "all", "start")) : null,
    signup_web: ai ? rate(stepN(d, "laptop", "account"), stepN(d, "laptop", "start")) : null,
    signup_mobile: ai ? rate(stepN(d, "phone", "account"), stepN(d, "phone", "start")) : null,
    ai_connected: ai ? rate(d.totals.activated, d.totals.accounts) : null,
    skill: ai ? rate(d.aiSetupCounts.savedSince, d.aiSetupCounts.connected) : null,
    import: ai ? rate(d.aiSetupCounts.importLanded, d.aiSetupCounts.connected) : null,
  };
}

async function funnel(start: string, endExclusive: string, notes: string[]): Promise<FunnelData | null> {
  const w = resolveWindow({ start, end: endExclusive });
  if (w.error) {
    notes.push(`Scorecard window ${start} → ${endExclusive}: ${w.error}`);
    return null;
  }
  try {
    // The Funnel read is the heavy part: shared for 3 minutes by Snapshot and Analytics. Typed-in counts are never cached.
    return await cached(`admin:scorecard:funnel:${start}:${endExclusive}`, 3 * 60_000, () => fetchFunnelData(w, false));
  } catch (e) {
    notes.push(`Funnel didn't load for ${start} → ${endExclusive}: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

async function manualCounts(notes: string[]): Promise<{ ready: boolean; values: Partial<Record<ScoreKey, { value: number; at: string }>> }> {
  if (!supabaseAdmin) return { ready: false, values: {} };
  const keys = SCORECARD.rows.filter((r) => r.manual).map((r) => manualKey(r.key));
  const { data, error } = await supabaseAdmin.from(MANUAL_TABLE).select("key, value, updated_at").in("key", keys);
  if (error) {
    if (!/admin_scorecard_counts|schema cache|does not exist/.test(error.message)) notes.push(`Typed-in counts didn't load: ${error.message}`);
    return { ready: false, values: {} };
  }
  const values: Partial<Record<ScoreKey, { value: number; at: string }>> = {};
  for (const r of data ?? []) {
    const key = String(r.key).split(":")[1] as ScoreKey;
    values[key] = { value: Number(r.value), at: String(r.updated_at) };
  }
  return { ready: true, values };
}

/** The scorecard and the Funnel read behind it (Analytics' "Do this, by goal" uses both). */
export function loadScorecardBundle(): Promise<{ scorecard: ScorecardData; funnel: FunnelData | null }> {
  return readScorecard(Date.now());
}

export async function loadScorecard(): Promise<ScorecardData> {
  return (await loadScorecardBundle()).scorecard;
}

async function readScorecard(nowMs: number): Promise<{ scorecard: ScorecardData; funnel: FunnelData | null }> {
  const cfg = SCORECARD;
  const today = dayKey(nowMs);
  const w1End = weekOneEnd(cfg);
  const notes: string[] = [];
  const started = today >= cfg.start;
  const to = [addDay(today, 1), cfg.endExclusive].sort()[0];

  const [cur, weekOne, manual] = await Promise.all([
    started ? funnel(cfg.start, to, notes) : Promise.resolve(null),
    today >= w1End ? funnel(cfg.start, w1End, notes) : Promise.resolve(null),
    manualCounts(notes),
  ]);
  const now = measuredFrom(cur);
  const w1 = measuredFrom(weekOne);

  const rows: ScorecardRow[] = cfg.rows.map((def) => {
    const m = def.manual ? (manual.values[def.key] ? { n: manual.values[def.key]!.value, of: null } : started ? { n: 0, of: null } : null) : now[def.key] ?? null;
    const currentValue = valueOf(m, def.kind);
    const fromWeekOne = def.baseline == null;
    return {
      ...def,
      current: m,
      currentValue,
      baselineValue: fromWeekOne ? valueOf(w1[def.key] ?? null, def.kind) : def.baseline,
      baselineFromWeekOne: fromWeekOne,
      status: statusOf(def, currentValue, today, cfg),
    };
  });

  const manualUpdatedAt: Partial<Record<ScoreKey, string>> = {};
  for (const [k, v] of Object.entries(manual.values)) manualUpdatedAt[k as ScoreKey] = v!.at;

  return {
    scorecard: { title: cfg.title, start: cfg.start, endExclusive: cfg.endExclusive, reportOn: cfg.reportOn, today, weekOneEnd: w1End, rows, manualReady: manual.ready, manualUpdatedAt, notes },
    funnel: cur,
  };
}

/** Everything "Do this, by goal" needs except Analytics' own site rules (the view adds those). */
export function goalInputsFrom(b: { scorecard: ScorecardData; funnel: FunnelData | null }, goalsWithExperiment: ScoreKey[]): Omit<GoalInputs, "siteActions"> {
  const f = b.funnel;
  const n = (path: "phone", key: string) => (f ? stepN(f, path, key) ?? 0 : 0);
  return {
    today: b.scorecard.today,
    start: b.scorecard.start,
    endExclusive: b.scorecard.endExclusive,
    reportOn: b.scorecard.reportOn,
    rows: b.scorecard.rows.map((r) => ({ key: r.key, metric: r.metric, sub: r.sub, kind: r.kind, target: r.target, currentValue: r.currentValue, current: r.current, status: r.status })),
    funnel: f
      ? {
          appConnected: f.appConnected,
          stops: f.startDropoff.stops.map((s) => ({ key: s.key, n: s.n, phone: s.phone, laptop: s.laptop })),
          refusedNote: f.site.signup.find((s) => s.label === "Refused and didn't finish")?.note ?? null,
          phone: { pressed: n("phone", "start"), emailSent: n("phone", "email"), laptopOpened: n("phone", "laptop_open"), accounts: n("phone", "account") },
          cohort: f.cohort,
          ai: f.aiSetupCounts,
        }
      : null,
    goalsWithExperiment,
    outreachUpdatedAt: b.scorecard.manualUpdatedAt.outreach ?? null,
  };
}
