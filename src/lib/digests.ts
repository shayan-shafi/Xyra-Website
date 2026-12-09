// Reads what the founders' daily and weekly digests show and builds them
// (layout: src/lib/digestEmail.ts). SERVER-ONLY.
//
// Every number comes from the KPI snapshot (src/lib/kpiSnapshot.ts), the same
// module /admin/snapshot uses, so the emails match the page:
//   daily   computeKpis for yesterday (Chicago) vs the same weekday a week
//           before; dailyKpiSeries for the 7-day columns; the Users tab's
//           roster (fetchUsersData, shared cache) for yesterday's new accounts.
//   weekly  loadSnapshot({ range: "lastweek" }), i.e. the Snapshot page on
//           "Last wk": KPIs, shipped, what we did. The chart reads
//           weeklyKpiSeries and keeps the last 12 COMPLETE weeks (the page's
//           chart ends with the running week instead).
//
// Used by /api/cron/daily-signups, /api/cron/analytics-report and the admin
// preview /admin/snapshot/digest-preview. `demo` = sample numbers, nothing read.

import { cached } from "@/lib/ttlCache";
import { computeKpis, dailyKpiSeries, weeklyKpiSeries } from "@/lib/kpiSnapshot";
import { addDays, resolveSnapshotRange, windowIso, windowLabel } from "@/lib/kpiWindows";
import type { KpiSnapshot, WeeklyKpiPoint } from "@/lib/kpiDefs";
import { defaultShippedIds } from "@/lib/shippedList";
import { buildDailyDigest, buildWeeklyDigest, dailyWindows, type BuiltDigest, type DigestAccount, type DigestDay } from "@/lib/digestEmail";
import { fetchUsersData } from "@/app/admin/users/data";
import { loadSnapshot, TREND_WEEKS } from "@/app/admin/snapshot/load";
import { sampleSnapshot } from "@/app/admin/snapshot/sample";

export type DigestKind = "daily" | "weekly";

export type DailyDigest = BuiltDigest & {
  /** The Chicago day summarized, YYYY-MM-DD (the send log's key). */
  windowDate: string;
  snapshot: KpiSnapshot;
};

export type WeeklyDigest = BuiltDigest & {
  /** Monday of the week summarized, and the Monday after (exclusive). */
  fromDay: string;
  toDay: string;
  /** 00:00 Chicago on the Monday after the week: a send at or after this covers this week. */
  weekEndIso: string;
  snapshot: KpiSnapshot;
};

// ── daily ───────────────────────────────────────────────────────────────────

/** Accounts made in [fromIso, toIso), as the Users tab lists them (team, test and hidden left out). Null = app db not reachable. */
async function newAccounts(fromIso: string, toIso: string): Promise<DigestAccount[] | null> {
  try {
    // Same cache key as kpiSnapshot.ts, so the roster is read once.
    const data = await cached("kpi:users", 3 * 60_000, fetchUsersData);
    if (!data) return null;
    const from = Date.parse(fromIso);
    const to = Date.parse(toIso);
    return data.users
      .filter((u) => u.hasAccount && !u.internal && u.signedUpAt && Date.parse(u.signedUpAt) >= from && Date.parse(u.signedUpAt) < to)
      .sort((a, b) => (a.signedUpAt ?? "").localeCompare(b.signedUpAt ?? ""))
      .map((u) => ({ name: u.name?.trim() || null, email: u.email, ai: u.aisConnected.length > 0 }));
  } catch (e) {
    console.error("digest/new accounts:", e);
    return null;
  }
}

export async function dailyDigest(opts: { now?: number; demo?: boolean } = {}): Promise<DailyDigest> {
  const now = opts.now ?? Date.now();
  const w = dailyWindows(now);
  if (opts.demo) {
    const { snapshot, days, accounts } = demoDaily(w, now);
    return { ...buildDailyDigest({ snapshot, days, newAccounts: accounts, demo: true }), windowDate: w.day, snapshot };
  }
  const cur = windowIso(w.cur);
  const prev = windowIso(w.prev);
  const [snapshot, days, accounts] = await Promise.all([
    computeKpis({ fromIso: cur.fromIso, toIso: cur.toIso, prevFromIso: prev.fromIso, prevToIso: prev.toIso }),
    dailyKpiSeries(w.series.fromDay, w.series.toDay).catch((e) => {
      console.error("digest/daily series:", e);
      return [] as DigestDay[];
    }),
    newAccounts(cur.fromIso, cur.toIso),
  ]);
  return { ...buildDailyDigest({ snapshot, days, newAccounts: accounts }), windowDate: w.day, snapshot };
}

function demoDaily(w: ReturnType<typeof dailyWindows>, now: number): { snapshot: KpiSnapshot; days: DigestDay[]; accounts: DigestAccount[] } {
  const range = resolveSnapshotRange({ start: w.cur.fromDay, end: w.cur.toDay }, now);
  const base = sampleSnapshot({ ...range, prev: { ...w.prev, label: windowLabel(w.prev) } }, 1).snapshot;
  const k = base.kpis;
  const set = (key: keyof typeof k, value: number, prev: number) => (k[key] = { value, prev });
  set("visitors", 268, 231);
  set("startPressed", 44, 47);
  set("accounts", 9, 6);
  set("conversion", 7 / 268, 4 / 231);
  set("activated", 4, 4);
  const days: DigestDay[] = [];
  const v = [212, 245, 198, 176, 231, 254, 268];
  const a = [5, 7, 4, 3, 6, 8, 9];
  for (let i = 0; i < 7; i++) days.push({ day: addDays(w.series.fromDay, i), visitors: v[i], accounts: a[i] });
  const accounts: DigestAccount[] = [
    { name: "Maya Chen", email: "maya@example.com", ai: true },
    { name: null, email: "j.ortiz@example.com", ai: false },
    { name: "Sam Patel", email: "sam.p@example.com", ai: true },
  ];
  return { snapshot: base, days, accounts };
}

// ── weekly ──────────────────────────────────────────────────────────────────

const DEMO_ACTIVITY = [{ text: "38 Instagram DMs sent (Shayan), 9 replies" }, { text: "4 TikTok posts" }, { text: "12 Reddit comments" }];

export async function weeklyDigest(opts: { demo?: boolean } = {}): Promise<WeeklyDigest> {
  const demo = !!opts.demo;
  const payload = await loadSnapshot({ range: "lastweek" }, demo);
  const { range, snapshot } = payload;
  const series: WeeklyKpiPoint[] = demo ? sampleSnapshot(range, TREND_WEEKS + 1).weekly : await weeklyKpiSeries(TREND_WEEKS + 1);
  const weeks = series.filter((p) => !p.partial).slice(-TREND_WEEKS);
  // The Snapshot page's pre-ticked releases: product only, one per feature.
  const keep = new Set(defaultShippedIds(payload.shipped));
  const shipped = payload.shipped ? payload.shipped.filter((e) => keep.has(e.id)) : null;
  const activity = demo && payload.activity.length === 0 ? DEMO_ACTIVITY : payload.activity;
  const built = buildWeeklyDigest({ snapshot, weeks, shipped, activity, demo });
  return { ...built, fromDay: range.fromDay, toDay: range.toDay, weekEndIso: windowIso(range).toIso, snapshot };
}
