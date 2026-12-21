import { lastWeeks, windowIso, type SnapshotRange } from "@/lib/kpiWindows";
import { emptyKpis, type KpiSnapshot, type WeeklyKpiPoint } from "@/lib/kpiDefs";
import type { ShippedEntry } from "./emailInput";

// ?demo=1: synthetic numbers (no database or Stripe read) to check the layout
// and the email locally, like the Users and Retention tabs' sample data.
// Never used for a real send: the routes refuse demo mode.

export function sampleSnapshot(range: SnapshotRange, weeks: number): { snapshot: KpiSnapshot; weekly: WeeklyKpiPoint[]; shipped: ShippedEntry[] } {
  const now = Date.now();
  const cur = windowIso(range);
  const prev = windowIso(range.prev);
  const kpis = emptyKpis();
  const set = (k: keyof typeof kpis, value: number, p: number) => (kpis[k] = { value, prev: p });
  set("visitors", 1842, 1517);
  set("startPressed", 311, 268);
  set("accounts", 64, 51);
  set("conversion", 49 / 1842, 41 / 1517);
  set("activated", 27, 19);
  set("weeklyActives", 143, 131);
  set("dailyReadOnly", 22, 19);
  set("weeklyReadOnly", 82, 76);
  set("monthlyReadOnly", 176, 160);
  set("dailyActions", 19, 17);
  set("weeklyActions", 61, 55);
  set("monthlyActions", 122, 110);
  set("paying", 38, 35);
  set("mrr", 38_000, 35_000);
  set("newSubs", 4, 3);
  set("canceledSubs", 1, 2);
  set("codeSignups", 12, 7);
  set("startToAccount", 6 / 17, 4 / 15);
  set("startToAccountPhone", 2 / 8, 1 / 7);
  set("startToAccountLaptop", 4 / 9, 3 / 8);
  set("aiConnected", 7 / 10, 5 / 9);
  set("aiHasMemory", 5 / 10, 3 / 9);
  set("aiImported", 3 / 10, 2 / 9);
  set("aiAutomatic", 2 / 10, 1 / 9);
  set("outreachSent", 64, 40);
  set("coldReplyRate", 6 / 50, 3 / 32);
  set("warmReplyRate", 9 / 14, 5 / 8);
  set("coldSignupRate", 1 / 50, 0);
  set("warmSignupRate", 3 / 14, 2 / 8);

  const ws = lastWeeks(weeks, now);
  const weekly: WeeklyKpiPoint[] = ws.map((w, i) => {
    const g = 1 + i * 0.09;
    const wob = 1 + 0.12 * Math.sin(i * 1.7);
    const part = w.partial ? 0.45 : 1;
    const v = (base: number) => Math.round(base * g * wob * part);
    const visitors = v(900);
    return {
      weekStart: w.weekStart,
      label: w.label,
      partial: w.partial,
      visitors,
      startPressed: v(150),
      accounts: v(28),
      conversion: visitors ? v(24) / visitors : null,
      activated: v(11),
      codeSignups: v(5),
      weeklyActives: Math.round(70 + i * 7 * wob),
      dailyReadOnly: Math.round(11 + i * wob),
      weeklyReadOnly: Math.round(40 + i * 4 * wob),
      monthlyReadOnly: Math.round(90 + i * 7),
      dailyActions: Math.round(9 + i * wob),
      weeklyActions: Math.round(30 + i * 3 * wob),
      monthlyActions: Math.round(70 + i * 5),
      mrr: 18_000 + i * 1_800 + (i % 3) * 400,
      paying: 18 + Math.round(i * 1.8),
      newSubs: Math.round(2 + (i % 4) * part),
      canceledSubs: i % 3 === 0 ? 1 : 0,
      startToAccount: 0.25 + (i % 4) * 0.03,
      startToAccountPhone: 0.15 + (i % 3) * 0.03,
      startToAccountLaptop: 0.35 + (i % 4) * 0.03,
      aiConnected: 0.5 + (i % 3) * 0.05,
      aiHasMemory: 0.4 + (i % 3) * 0.05,
      aiImported: 0.25 + (i % 3) * 0.04,
      aiAutomatic: 0.15 + (i % 4) * 0.03,
      outreachSent: v(40),
      coldReplyRate: 0.08 + (i % 3) * 0.02,
      warmReplyRate: 0.5 + (i % 3) * 0.05,
      coldSignupRate: 0.01 + (i % 3) * 0.005,
      warmSignupRate: 0.15 + (i % 3) * 0.03,
    };
  });

  const at = (d: number) => new Date(Date.parse(cur.fromIso) + d * 86_400_000 + 15 * 3_600_000).toISOString();
  const shipped: ShippedEntry[] = [
    { id: -1, kind: "web", at: at(4), headline: "Boards you can share with a link", items: ["Share any board read-only with one link", "Fixed: long notes no longer cut off on phones"] },
    { id: -2, kind: "phone", at: at(2), headline: "iPhone build 1.8 with the new home screen widget", items: ["Your to-dos on the home screen, tick them off without opening xyra"] },
    { id: -3, kind: "functions", at: at(1), headline: "Faster memory search for connected AIs", items: [] },
  ];

  return {
    snapshot: {
      generatedAt: now,
      window: { fromIso: cur.fromIso, toIso: cur.toIso, fromDay: range.fromDay, toDay: range.toDay, label: range.label },
      prevWindow: { fromIso: prev.fromIso, toIso: prev.toIso, fromDay: range.prev.fromDay, toDay: range.prev.toDay, label: range.prev.label },
      kpis,
      sources: { site: true, app: true, stripe: true },
      currency: "usd",
      notes: [],
    },
    weekly,
    shipped,
  };
}
