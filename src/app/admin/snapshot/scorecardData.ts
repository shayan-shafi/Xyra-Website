import { resolveWindow } from "@/app/admin/analytics/data";
import { fetchFunnelData, type FunnelData } from "@/app/admin/funnel/data";
import { outreachFor } from "@/lib/kpiSnapshot";
import { chicagoMidnightIso } from "@/lib/kpiWindows";
import { SCORECARD, addDay, statusOf, valueOf, weekOneEnd, type Measured, type ScoreDef, type ScoreKey, type ScoreStatus } from "@/lib/scorecard";
import { cached } from "@/lib/ttlCache";
import type { GoalInputs } from "@/lib/goalActions";
import { dayKey } from "../_ui/format";

// Server-only: the goals scorecard's measured numbers (definitions and rules:
// src/lib/scorecard.ts), for the scorecard's own period. Each row reads the
// same source as the Snapshot tile or Funnel section that already shows it,
// with team, test and hidden people left out:
//
//   site_conversion   Funnel paths.all: Pressed Start ÷ Visitors
//   signup (+ web,    Funnel startDropoff: made an account ÷ pressed Start
//     mobile)           (byDevice laptop / phone) = Snapshot "Sign-up conversion"
//   ai_connected      Funnel autoSave: connected ÷ new accounts = Snapshot "Connected an AI"
//   skill             Funnel autoSave: working ÷ connected (said it's automatic AND their AI saved since)
//   import            Funnel autoSave: import ran ÷ connected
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
    site_conversion: rate(stepN(d, "all", "start"), stepN(d, "all", "visitors")),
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

/** The scorecard and the Funnel read behind it (Analytics' "Do this, by goal" uses both). */
export async function loadScorecardBundle(nowMs = Date.now()): Promise<{ scorecard: ScorecardData; funnel: FunnelData | null }> {
  const cfg = SCORECARD;
  const today = dayKey(nowMs);
  const w1End = weekOneEnd(cfg);
  const notes: string[] = [];
  const started = today >= cfg.start;
  const to = [addDay(today, 1), cfg.endExclusive].sort()[0];

  const [cur, weekOne, outreach] = await Promise.all([
    started ? funnel(cfg.start, to, notes) : Promise.resolve(null),
    today >= w1End ? funnel(cfg.start, w1End, notes) : Promise.resolve(null),
    started ? outreachSent(cfg.start, to, notes) : Promise.resolve(null),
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
      baselineValue: fromWeekOne ? valueOf(w1[def.key] ?? null, def.kind) : def.baseline,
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

/** Everything "Do this, by goal" needs except Analytics' own site rules (the view adds those). */
export function goalInputsFrom(b: { scorecard: ScorecardData; funnel: FunnelData | null }, goalsWithExperiment: ScoreKey[]): Omit<GoalInputs, "siteActions"> {
  const f = b.funnel;
  const n = (key: string) => (f ? stepN(f, "phone", key) ?? 0 : 0);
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
          phone: { pressed: n("start"), emailSent: n("email"), laptopOpened: n("laptop_open"), accounts: n("account") },
          cohort: f.cohort,
          ai: {
            connected: f.autoSave.connected,
            importRan: f.autoSave.importRan,
            importPressed: f.autoSave.importPressed,
            opened: f.autoSave.opened,
            said: f.autoSave.said,
            working: f.autoSave.working,
          },
        }
      : null,
    goalsWithExperiment,
  };
}
