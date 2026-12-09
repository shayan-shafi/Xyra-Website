import { fmtKpiInt, fmtKpiMoney, kpiRows, TREND_METRICS, type KpiSnapshot, type TrendMetric, type WeeklyKpiPoint } from "@/lib/kpiDefs";
import type { EmailActivity, EmailShipped, InvestorEmailInput } from "@/lib/investorEmail";
import { shippedTitles } from "@/lib/shippedList";

// Snapshot data + what Cole typed → the investor email's input. Shared by the
// page (live preview, copy) and the send / test-send routes (which re-read the
// numbers on the server and call this with them), so both build the same email.

/** A release as the page and the email see it (kpiSnapshot.ts ShippedItem, minus server-only bits). */
export type ShippedEntry = { id: number; kind: string; at: string; headline: string; items: string[] };

export type ComposerFields = {
  subject: string;
  intro: string;
  signoff: string;
  chartMetric: TrendMetric;
  /** Releases to include (ids); null = all of them. */
  shippedIds: number[] | null;
};

export function chartFor(points: WeeklyKpiPoint[], metric: TrendMetric, currency = "usd"): InvestorEmailInput["chart"] {
  const m = TREND_METRICS.find((t) => t.key === metric) ?? TREND_METRICS[0];
  const bars = points.map((p) => {
    const v = p[m.key];
    return { label: p.label, value: v, display: m.format === "money" ? fmtKpiMoney(v, currency) : fmtKpiInt(v), partial: p.partial };
  });
  if (bars.every((b) => b.value == null)) return null; // source not connected: leave the chart out
  return { title: `${m.label.toLowerCase()}, last ${points.length} weeks (mon–sun)`, bars };
}

/**
 * The ticked releases as the email lists them: titles only, near-duplicates
 * collapsed, untitled ones dropped, capped with "+N more" (src/lib/shippedList.ts).
 */
export function shippedFor(shipped: ShippedEntry[] | null, ids: number[] | null): { shipped: EmailShipped[]; more: number } {
  const keep = ids ? new Set(ids) : null;
  const { titles, more } = shippedTitles((shipped ?? []).filter((s) => !keep || keep.has(s.id)));
  return { shipped: titles.map((headline) => ({ headline })), more };
}

export function investorEmailInput(args: {
  snapshot: KpiSnapshot;
  weekly: WeeklyKpiPoint[];
  shipped: ShippedEntry[] | null;
  activity: EmailActivity[];
  fields: ComposerFields;
}): InvestorEmailInput {
  const { snapshot: s, fields: f } = args;
  return {
    subject: f.subject,
    intro: f.intro,
    signoff: f.signoff,
    periodLabel: s.window.label,
    prevLabel: s.prevWindow.label,
    kpis: kpiRows(s).map((r) => ({ label: r.label, value: r.value, delta: r.delta, tone: r.tone })),
    chart: chartFor(args.weekly, f.chartMetric, s.currency),
    ...(() => {
      const s = shippedFor(args.shipped, f.shippedIds);
      return { shipped: s.shipped, shippedMore: s.more };
    })(),
    activity: args.activity,
  };
}
