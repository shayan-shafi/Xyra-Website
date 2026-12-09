import { computeKpis, shippedBetween, weeklyKpiSeries } from "@/lib/kpiSnapshot";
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
  /** ?demo=1: synthetic numbers, nothing read, sending disabled. */
  demo: boolean;
};

export async function loadSnapshot(params: { range?: string | null; start?: string | null; end?: string | null }, demo = false): Promise<SnapshotPayload> {
  const range = resolveSnapshotRange(params);
  if (demo) return { range, ...sampleSnapshot(range, TREND_WEEKS), activity: [], demo: true };
  const cur = windowIso(range);
  const prev = windowIso(range.prev);
  const [snapshot, weekly, shipped, activity] = await Promise.all([
    computeKpis({ fromIso: cur.fromIso, toIso: cur.toIso, prevFromIso: prev.fromIso, prevToIso: prev.toIso }),
    weeklyKpiSeries(TREND_WEEKS),
    shippedBetween(cur.fromIso, cur.toIso).catch((e) => {
      console.error("snapshot/shipped:", e);
      return null;
    }),
    snapshotActivity(cur),
  ]);
  return { range, snapshot, weekly, shipped, activity, demo: false };
}
