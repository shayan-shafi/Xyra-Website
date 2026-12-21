import { resolveWindow, type ResolvedWindow } from "@/app/admin/analytics/data";
import { fetchFunnelData, type FunnelData } from "@/app/admin/funnel/data";
import { outreachFor } from "@/lib/kpiSnapshot";
import { chicagoMidnightIso } from "@/lib/kpiWindows";
import { SCORECARD, addDay, statusOf, valueOf, weekOneEnd, type Measured, type ScoreDef, type ScoreKey, type ScoreStatus } from "@/lib/scorecard";
import { cached } from "@/lib/ttlCache";
import { BASELINE_WINDOW } from "@/lib/kpiBaseline";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { GoalInputs } from "@/lib/goalActions";
import type { OutreachTotals } from "@/lib/growthActivityShared";
import { dayKey } from "../_ui/format";

// Server-only: the goals scorecard's measured numbers (definitions and rules:
// src/lib/scorecard.ts), for the scorecard's own period. Each row reads the
// same source as the Snapshot tile or Funnel section that already shows it,
// with team, test and hidden people left out:
//
//   site_conversion   Funnel paths.all: Account ÷ Visitors (2026-12-21, Cole: a visit
//                     that ends in an account, not a Start press) = Snapshot "Visit → account"
//   signup (+ web,    Funnel startDropoff: made an account ÷ pressed Start
//     mobile)           (byDevice laptop / phone) = Snapshot "Sign-up conversion"
//   ai_connected      Funnel autoSave: connected ÷ new accounts = Snapshot "Connected an AI"
//   skill             Funnel autoSave: working ÷ connected (said it's automatic AND their AI saved since)
//   import            Funnel autoSave: import ran ÷ connected
//   baselines         the same rows over the Snapshot baseline week (Dec 14–20), frozen
//   outreach          Activity log: DMs and emails sent (= Snapshot "Outreach sent")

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
  notes: string[];
};

const rate = (n: number | null | undefined, of: number | null | undefined): Measured => (n == null || of == null ? null : { n, of });
const stepN = (d: FunnelData, path: "all" | "phone" | "laptop", key: string) => d.paths[path].steps.find((s) => s.key === key)?.n ?? null;

/** Funnel numbers → one measurement per scorecard row (outreach comes from the activity log). */
export function measuredFrom(d: FunnelData | null): Partial<Record<ScoreKey, Measured>> {
  if (!d) return {};
  // Accounts live in the app database: without it, every "→ account" rate is unknown, not 0%.
  const app = d.appConnected;
  const sd = d.startDropoff;
  const a = d.autoSave;
  return {
    site_conversion: rate(stepN(d, "all", "account"), stepN(d, "all", "visitors")),
    signup: app ? rate(sd.madeAccount, sd.pressed) : null,
    signup_web: app ? rate(sd.byDevice.laptop.made, sd.byDevice.laptop.pressed) : null,
    signup_mobile: app ? rate(sd.byDevice.phone.made, sd.byDevice.phone.pressed) : null,
    ai_connected: app ? rate(a.connected, a.newAccounts) : null,
    skill: app ? rate(a.working, a.connected) : null,
    import: app ? rate(a.importRan, a.connected) : null,
  };
}

async function funnel(start: string, endExclusive: string, notes: string[]): Promise<FunnelData | null> {
  const w = resolveWindow({ start, end: endExclusive });
  if (w.error) {
    notes.push(`Scorecard window ${start} → ${endExclusive}: ${w.error}`);
    return null;
  }
  try {
    // The Funnel read is the heavy part: shared for 3 minutes by Snapshot and Analytics.
    return await cached(`admin:scorecard:funnel:${start}:${endExclusive}`, 3 * 60_000, () => fetchFunnelData(w, false));
  } catch (e) {
    notes.push(`Funnel didn't load for ${start} → ${endExclusive}: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

async function outreachSent(start: string, endExclusive: string, notes: string[]): Promise<Measured> {
  try {
    const o = await outreachFor({ fromIso: chicagoMidnightIso(start), toIso: chicagoMidnightIso(endExclusive) });
    return o.kpis.outreachSent == null ? null : { n: o.kpis.outreachSent, of: null };
  } catch (e) {
    notes.push(`Activity log didn't load: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/**
 * The "baseline_week" rows' baselines: the scorecard's own measurements over
 * the Snapshot baseline week, so a baseline and "now" never use different
 * rules. Frozen in kpi_baseline (id "scorecard") the first time every row
 * reads, after that week is over; read back from then on.
 */
const SCORECARD_BASELINE_ID = "scorecard";
type BaselineVals = Partial<Record<ScoreKey, number | null>>;

function baselineWeek(notes: string[]): Promise<BaselineVals> {
  return cached("admin:scorecard:baseline", 3 * 60_000, async () => {
    if (supabaseAdmin) {
      const { data, error } = await supabaseAdmin.from("kpi_baseline").select("kpis").eq("id", SCORECARD_BASELINE_ID).maybeSingle();
      if (!error && data?.kpis) return data.kpis as BaselineVals;
    }
    const { fromDay, toDay } = BASELINE_WINDOW;
    const [f, o] = await Promise.all([funnel(fromDay, toDay, notes), outreachSent(fromDay, toDay, notes)]);
    const m: Partial<Record<ScoreKey, Measured>> = { ...measuredFrom(f), outreach: o };
    const vals: BaselineVals = Object.fromEntries(
      SCORECARD.rows.filter((r) => r.baseline === "baseline_week").map((r) => [r.key, valueOf(m[r.key] ?? null, r.kind)]),
    );
    const complete = !!f?.appConnected && Object.values(vals).every((v) => v != null);
    if (complete && supabaseAdmin && Date.now() >= Date.parse(chicagoMidnightIso(toDay))) {
      const { error } = await supabaseAdmin.from("kpi_baseline").insert({ id: SCORECARD_BASELINE_ID, from_day: fromDay, to_day: toDay, kpis: vals });
      if (error && error.code !== "23505") console.error("scorecard baseline freeze:", error.message);
    }
    return vals;
  });
}

/** The scorecard and the Funnel read behind it (Analytics' "Do this, by goal" uses both). */
export async function loadScorecardBundle(nowMs = Date.now()): Promise<{ scorecard: ScorecardData; funnel: FunnelData | null }> {
  const cfg = SCORECARD;
  const today = dayKey(nowMs);
  const w1End = weekOneEnd(cfg);
  const notes: string[] = [];
  const started = today >= cfg.start;
  const to = [addDay(today, 1), cfg.endExclusive].sort()[0];

  const [cur, weekOne, outreach, base] = await Promise.all([
    started ? funnel(cfg.start, to, notes) : Promise.resolve(null),
    today >= w1End ? funnel(cfg.start, w1End, notes) : Promise.resolve(null),
    started ? outreachSent(cfg.start, to, notes) : Promise.resolve(null),
    baselineWeek(notes).catch(() => ({}) as BaselineVals),
  ]);
  const now = { ...measuredFrom(cur), outreach };
  const w1 = measuredFrom(weekOne);

  const rows: ScorecardRow[] = cfg.rows.map((def) => {
    const m = now[def.key] ?? null;
    const currentValue = valueOf(m, def.kind);
    const fromWeekOne = def.baseline == null;
    return {
      ...def,
      current: m,
      currentValue,
      baselineValue: fromWeekOne ? valueOf(w1[def.key] ?? null, def.kind) : base[def.key] ?? null,
      baselineFromWeekOne: fromWeekOne,
      status: statusOf(def, currentValue, today, cfg),
    };
  });

  return {
    scorecard: { title: cfg.title, start: cfg.start, endExclusive: cfg.endExclusive, reportOn: cfg.reportOn, today, weekOneEnd: w1End, rows, notes },
    funnel: cur,
  };
}

export async function loadScorecard(): Promise<ScorecardData> {
  return (await loadScorecardBundle()).scorecard;
}

/** The Funnel and activity log for any window (Analytics' range): what "Do this, by goal" reads. */
export async function loadRangeInputs(w: ResolvedWindow): Promise<{ funnel: FunnelData | null; outreach: OutreachTotals | null; label: string }> {
  const key = `${w.startIso ?? "all"}:${w.endIso ?? (w.startDateCT ? "" : dayKey(Date.now()))}`;
  const [funnel, outreach] = await Promise.all([
    cached(`admin:goals:funnel:${key}`, 3 * 60_000, () => fetchFunnelData(w, false)).catch((e) => {
      console.error("admin/goals/funnel:", e);
      return null;
    }),
    outreachFor({ fromIso: w.startIso ?? "2026-01-01T00:00:00.000Z", toIso: w.endIso ?? new Date().toISOString() })
      .then((o) => o.totals)
      .catch(() => null),
  ]);
  return { funnel, outreach, label: w.label };
}

/**
 * Everything "Do this, by goal" needs except Analytics' own site rules (the
 * view adds those). The rules read `range` (the data on screen). Status and
 * "now" are the scorecard's once it has started; before that, rates come from
 * the range (preview) and counts stay at the scorecard's 0.
 */
export function goalInputsFrom(
  b: { scorecard: ScorecardData; funnel: FunnelData | null },
  goalsWithExperiment: ScoreKey[],
  range?: { funnel: FunnelData | null; outreach: OutreachTotals | null; label: string },
): Omit<GoalInputs, "siteActions"> {
  const sc = b.scorecard;
  const preview = sc.today < sc.start;
  const f = range?.funnel ?? b.funnel;
  const rangeNow = preview ? measuredFrom(range?.funnel ?? null) : {};
  const n = (path: "phone" | "laptop", key: string) => (f ? stepN(f, path, key) ?? 0 : 0);
  return {
    today: sc.today,
    start: sc.start,
    endExclusive: sc.endExclusive,
    reportOn: sc.reportOn,
    rangeLabel: range?.label,
    preview,
    rows: sc.rows.map((r) => {
      if (!preview) return { key: r.key, metric: r.metric, sub: r.sub, kind: r.kind, target: r.target, currentValue: r.currentValue, current: r.current, status: r.status };
      if (r.kind === "count") return { key: r.key, metric: r.metric, sub: r.sub, kind: r.kind, target: r.target, currentValue: 0, current: { n: 0, of: null }, status: "not_started" as const };
      const m = rangeNow[r.key] ?? null;
      const v = valueOf(m, r.kind);
      // Judged as if the scorecard had started: at target or not.
      return { key: r.key, metric: r.metric, sub: r.sub, kind: r.kind, target: r.target, currentValue: v, current: m, status: statusOf(r, v, sc.start) };
    }),
    funnel: f
      ? {
          appConnected: f.appConnected,
          stops: f.startDropoff.stops.map((s) => ({ key: s.key, n: s.n, phone: s.phone, laptop: s.laptop })),
          refusedNote: f.site.signup.find((s) => s.label === "Refused and didn't finish")?.note ?? null,
          phone: { pressed: n("phone", "start"), emailSent: n("phone", "email"), laptopOpened: n("phone", "laptop_open"), accounts: n("phone", "account") },
          cohort: f.cohort,
          ai: {
            connected: f.autoSave.connected,
            importRan: f.autoSave.importRan,
            importPressed: f.autoSave.importPressed,
            opened: f.autoSave.opened,
            said: f.autoSave.said,
            working: f.autoSave.working,
          },
          devices: {
            phone: { visitors: n("phone", "visitors"), start: n("phone", "start") },
            laptop: { visitors: n("laptop", "visitors"), start: n("laptop", "start") },
          },
          byOrigin: f.byOrigin,
        }
      : null,
    outreach: range?.outreach ?? null,
    goalsWithExperiment,
  };
}
