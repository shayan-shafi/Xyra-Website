import { computeKpis, outreachFor, shippedBetween, weeklyKpiSeries } from "@/lib/kpiSnapshot";
import { loadBaseline, type KpiBaseline } from "@/lib/kpiBaseline";
import type { OutreachTotals } from "@/lib/growthActivityShared";
import { resolveSnapshotRange, windowIso, type SnapshotRange } from "@/lib/kpiWindows";
import type { KpiSnapshot, WeeklyKpiPoint } from "@/lib/kpiDefs";
import type { EmailActivity } from "@/lib/investorEmail";
import { snapshotActivity } from "./activity";
import { sampleSnapshot } from "./sample";
import type { ShippedEntry } from "./emailInput";

// Server-only: everything the Snapshot page shows for a range, read once.
// The send / test-send routes call this too, so the email they send is built
// from fresh server numbers, never from what the browser posts.

export const TREND_WEEKS = 12;

export type SnapshotPayload = {
  range: SnapshotRange;
  snapshot: KpiSnapshot;
  weekly: WeeklyKpiPoint[];
  /** null = ship_events isn't readable. */
  shipped: ShippedEntry[] | null;
  activity: EmailActivity[];
  /** The fixed starting week every tile is compared with (null = couldn't read). */
  baseline: KpiBaseline | null;
  /** Outreach this period, cold vs warm, per channel (null = log not set up). */
  outreach: OutreachTotals | null;
  /** ?demo=1: synthetic numbers, nothing read, sending disabled. */
  demo: boolean;
};

export async function loadSnapshot(params: { range?: string | null; start?: string | null; end?: string | null }, demo = false): Promise<SnapshotPayload> {
  const range = resolveSnapshotRange(params);
  if (demo) return { range, ...sampleSnapshot(range, TREND_WEEKS), activity: [], baseline: null, outreach: null, demo: true };
  const cur = windowIso(range);
  const prev = windowIso(range.prev);
  const [snapshot, weekly, shipped, activity, baseline, outreach] = await Promise.all([
    computeKpis({ fromIso: cur.fromIso, toIso: cur.toIso, prevFromIso: prev.fromIso, prevToIso: prev.toIso }),
    weeklyKpiSeries(TREND_WEEKS),
    shippedBetween(cur.fromIso, cur.toIso).catch((e) => {
      console.error("snapshot/shipped:", e);
      return null;
    }),
    snapshotActivity(cur),
    loadBaseline().catch(() => null),
    outreachFor(cur).then((o) => o.totals).catch(() => null),
  ]);
  return { range, snapshot, weekly, shipped, activity, baseline, outreach, demo: false };
}
