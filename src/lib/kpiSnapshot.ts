// Company KPIs for any window, and a week-by-week trend. SERVER-ONLY: it
// reads with service-role clients and the Stripe admin key, so never import
// it from a client component (types live in src/lib/kpiDefs.ts for that).
//
// Used by /admin/snapshot (page, investor email send / test-send) and the
// founders' daily and weekly digests (src/lib/digests.ts).
//
//   computeKpis({ fromIso, toIso })   KPIs for [fromIso, toIso) and the
//                                     previous equal window (for deltas)
//   weeklyKpiSeries(weeks = 12)       one point per Chicago week (Mon–Sun)
//   dailyKpiSeries(fromDay, toDay)    one point per Chicago day (daily digest)
//   shippedBetween(fromIso, toIso)    live releases in the window (changelog)
//
// The numbers are NOT re-derived here. Each comes from the loader of the
// admin tab that shows it, with that tab's rules, so a snapshot of a window
// reads the same as the tab set to that window:
//
//   KPI                     loader                                     same as
//   visitors                analytics/data.ts fetchDashboardData       Analytics → Visitors (custom range)
//   startPressed            ″ summary.ctaClickers (lib/startPress.ts)  Analytics → Pressed Start
//   accounts                ″ summary.realSignups                      Analytics → Accounts
//   conversion              ″ successfulSignups ÷ uniqueVisitors       Analytics → Visit → account
//   activated               ″ summary.activated (agent tokens minus    Analytics → Activated
//                             the iPhone widget, lib/agentTokens.ts)
//   codeSignups             ″ summary.inviteAccounts (lib/codeSource)  Analytics → Accounts with an invite code
//   weeklyActives           users/data.ts fetchUsersData → activity,   Users → Actives chart (week)
//                             counted with users/actives.ts windowActives
//   daily/weekly/monthly-   ″ activity, users/actives.ts               (snapshot only)
//   ReadOnly                  avgDailyActives / windowActives /
//                             monthlyActives, mode "readonly"
//   daily/weekly/monthly-     ″ same helpers, mode "action" (put
//   Actions                   something in; no opens, no AI reads)
//   paying, mrr             revenue/data.ts fetchCountedSubs +         Revenue → MRR / Paying
//                             revenue/subMetrics.ts (live now, or the
//                             MRR-trend reconstruction at a past end)
//   newSubs, canceledSubs   revenue/subMetrics.ts subsInWindow         Revenue → New / Churned
//   startToAccount(+Phone,  funnel/data.ts fetchFunnelData             Funnel → Pressed Start → made an account?
//     +Laptop)                startDropoff (made ÷ pressed, by device)
//   aiConnected, aiHasMemory, ″ autoSave (÷ new accounts made since     Funnel → New accounts → set up their AI?
//   aiImported, aiAutomatic   2026-12-16)
//   outreachSent, cold/warm  lib/growthActivity.ts outreachTotals      Activity → Outreach
//   Reply/SignupRate          (replies or signups ÷ sent)
//
// Team, test and hidden people are left out by those loaders (isExcluded,
// hiddenScope; Revenue drops hidden people with isHidden, as its tab does).
// A source that isn't reachable (no app service key, no Stripe key, a read
// that failed) gives null for its KPIs, shown as "—", never a fake 0.
//
// Cached per server instance (src/lib/ttlCache.ts) for 3 minutes, on top of
// the loaders' own caches.

import { cached } from "@/lib/ttlCache";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { isStripeConfigured } from "@/lib/stripeAdmin";
import { fetchDashboardData, type DashboardData, type ResolvedWindow } from "@/app/admin/analytics/data";
import { fetchUsersData } from "@/app/admin/users/data";
import { avgDailyActives, monthlyActives, windowActives, type ActivityDays } from "@/app/admin/users/actives";
import { fetchCountedSubs, type RevenueSub } from "@/app/admin/revenue/data";
import { liveMrr, mrrAt, subsInWindow } from "@/app/admin/revenue/subMetrics";
import { fetchShipEvents } from "@/app/admin/changelog/data";
import { fetchFunnelData } from "@/app/admin/funnel/data";
import { AI_SETUP_SINCE } from "@/app/admin/funnel/aiSetup";
import { loadGrowthActivity, outreachTotals, type OutreachTotals } from "@/lib/growthActivity";
import { addDays, chicagoDay, chicagoMidnightIso, lastWeeks, windowLabel } from "@/lib/kpiWindows";
import { emptyKpis, type KpiSnapshot, type KpiWindowInfo, type WeeklyKpiPoint } from "@/lib/kpiDefs";

export type { KpiSnapshot, WeeklyKpiPoint, KpiKey, KpiValue } from "@/lib/kpiDefs";

const CACHE_MS = 3 * 60_000;

// ── windows ─────────────────────────────────────────────────────────────────

function windowInfo(fromIso: string, toIso: string): KpiWindowInfo {
  const fromDay = chicagoDay(fromIso);
  // toIso is exclusive: the last instant inside is toIso − 1 ms.
  const toDay = addDays(chicagoDay(Date.parse(toIso) - 1), 1);
  return { fromIso, toIso, fromDay, toDay, label: windowLabel({ fromDay, toDay }) };
}

/** True when an ISO instant is 00:00 in Chicago (a whole-day bound). */
const isChicagoMidnight = (iso: string) => chicagoMidnightIso(chicagoDay(iso)) === new Date(iso).toISOString();

/**
 * The same window Analytics builds for a custom range. Whole Chicago days keep
 * the Analytics cache key (its dates); any other instant gets its ISO in the
 * key so two different windows never share a cache entry.
 */
function analyticsWindow(w: KpiWindowInfo): ResolvedWindow {
  const whole = isChicagoMidnight(w.fromIso) && isChicagoMidnight(w.toIso);
  return {
    preset: "custom",
    startIso: new Date(w.fromIso).toISOString(),
    endIso: new Date(w.toIso).toISOString(),
    startDateCT: whole ? w.fromDay : w.fromIso,
    endDateCT: whole ? w.toDay : w.toIso,
    label: `${w.fromDay} → ${w.toDay}`,
    error: null,
  };
}

// ── sources (each null when unreachable) ────────────────────────────────────

async function analyticsFor(w: KpiWindowInfo, notes: string[]): Promise<DashboardData | null> {
  if (!supabaseAdmin) return null;
  try {
    return await fetchDashboardData(analyticsWindow(w));
  } catch (e) {
    notes.push(`Site analytics didn't load (${w.label}): ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** Every real account's active days (the Users tab's read, cached here: it's a big one). */
async function activity(notes: string[]): Promise<ActivityDays | null> {
  if (!supabaseAppAdmin) return null;
  try {
    const data = await cached("kpi:users", CACHE_MS, fetchUsersData);
    return data?.overview.activity ?? null;
  } catch (e) {
    notes.push(`Users didn't load: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

async function subscriptions(notes: string[]): Promise<RevenueSub[] | null> {
  if (!isStripeConfigured) return null;
  try {
    return await fetchCountedSubs();
  } catch (e) {
    notes.push(`Stripe didn't load: ${e instanceof Error ? e.message : String(e)}`);
    return null;
  }
}

/** The Funnel tab's sign-up and activation shares for a window (null when unreachable). */
const FUNNEL_KEYS = ["startToAccount", "startToAccountPhone", "startToAccountLaptop", "aiConnected", "aiHasMemory", "aiImported", "aiAutomatic"] as const;
type FunnelKpis = Record<(typeof FUNNEL_KEYS)[number], number | null>;
const NO_FUNNEL: FunnelKpis = Object.fromEntries(FUNNEL_KEYS.map((k) => [k, null])) as FunnelKpis;
const share = (n: number, of: number) => (of > 0 ? n / of : null);

async function funnelFor(w: KpiWindowInfo, notes: string[]): Promise<FunnelKpis> {
  if (!supabaseAdmin || !supabaseAppAdmin) return NO_FUNNEL;
  try {
    const d = await fetchFunnelData(analyticsWindow(w), false);
    if (!d || !d.appConnected) return NO_FUNNEL;
    const sd = d.startDropoff;
    const a = d.autoSave;
    // The AI steps are only recorded from AI_SETUP_SINCE: earlier windows read —.
    const aiOn = w.toIso > `${AI_SETUP_SINCE}T00:00:00.000Z`;
    return {
      startToAccount: share(sd.madeAccount, sd.pressed),
      startToAccountPhone: share(sd.byDevice.phone.made, sd.byDevice.phone.pressed),
      startToAccountLaptop: share(sd.byDevice.laptop.made, sd.byDevice.laptop.pressed),
      aiConnected: aiOn ? share(a.connected, a.newAccounts) : null,
      aiHasMemory: aiOn ? share(a.hasMemory, a.newAccounts) : null,
      aiImported: aiOn ? share(a.importRan, a.newAccounts) : null,
      aiAutomatic: aiOn ? share(a.working, a.newAccounts) : null,
    };
  } catch (e) {
    notes.push(`Funnel didn't load (${w.label}): ${e instanceof Error ? e.message : String(e)}`);
    return NO_FUNNEL;
  }
}

/** Outreach from the activity log: sent, and reply / signup rates cold vs warm. */
const OUTREACH_KEYS = ["outreachSent", "coldReplyRate", "warmReplyRate", "coldSignupRate", "warmSignupRate"] as const;
type OutreachKpis = Record<(typeof OUTREACH_KEYS)[number], number | null>;
const NO_OUTREACH: OutreachKpis = Object.fromEntries(OUTREACH_KEYS.map((k) => [k, null])) as OutreachKpis;

export async function outreachFor(w: { fromIso: string; toIso: string }): Promise<{ kpis: OutreachKpis; totals: OutreachTotals | null }> {
  const g = await loadGrowthActivity({ fromIso: w.fromIso, toIso: w.toIso });
  if (g.setupNeeded || g.error) return { kpis: NO_OUTREACH, totals: null };
  const t = outreachTotals(g.rows);
  return {
    totals: t,
    kpis: {
      outreachSent: t.cold.sent + t.warm.sent + t.unknown.sent,
      coldReplyRate: share(t.cold.replies, t.cold.sent),
      warmReplyRate: share(t.warm.replies, t.warm.sent),
      coldSignupRate: share(t.cold.signups, t.cold.sent),
      warmSignupRate: share(t.warm.signups, t.warm.sent),
    },
  };
}

// ── KPI rules on top of the loaders ─────────────────────────────────────────

// Weekly actives: users/actives.ts windowActives (a week or less counts whole,
// longer windows their last 7 days). The Users tab keys activity by UTC day;
// the Chicago dates map onto those days.

/** MRR + paying at the end of a window: live numbers when it runs into now, else the Revenue trend's reconstruction. */
function mrrAtEnd(subs: RevenueSub[], toIso: string, now: number): { mrr: number; paying: number } {
  const end = Date.parse(toIso);
  return end >= now ? liveMrr(subs) : mrrAt(subs, end - 1);
}

// ── public API ──────────────────────────────────────────────────────────────

/**
 * KPIs for [fromIso, toIso) and for the previous window (default: the same
 * length just before). Pass whole Chicago days (src/lib/kpiWindows.ts
 * windowIso) to line up with the tabs' day-based ranges.
 */
export async function computeKpis(opts: { fromIso: string; toIso: string; prevFromIso?: string; prevToIso?: string }): Promise<KpiSnapshot> {
  const from = Date.parse(opts.fromIso);
  const to = Date.parse(opts.toIso);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) throw new Error("computeKpis: fromIso must be before toIso");
  const prevFromIso = opts.prevFromIso ?? new Date(from - (to - from)).toISOString();
  const prevToIso = opts.prevToIso ?? new Date(from).toISOString();
  const key = `kpi:snap:${opts.fromIso}:${opts.toIso}:${prevFromIso}:${prevToIso}`;
  return cached(key, CACHE_MS, () => readKpis(windowInfo(opts.fromIso, opts.toIso), windowInfo(prevFromIso, prevToIso)));
}

async function readKpis(cur: KpiWindowInfo, prev: KpiWindowInfo): Promise<KpiSnapshot> {
  const now = Date.now();
  const notes: string[] = [];
  const [a, ap, act, subs, fc, fp] = await Promise.all([
    analyticsFor(cur, notes),
    analyticsFor(prev, notes),
    activity(notes),
    subscriptions(notes),
    funnelFor(cur, notes),
    funnelFor(prev, notes),
  ]);
  const [oc, op] = await Promise.all([outreachFor(cur), outreachFor(prev)]);

  const kpis = emptyKpis();
  const site = (d: DashboardData | null) => (d ? d.summary : null);
  const app = (d: DashboardData | null) => (d && d.appConnected ? d.summary : null);
  const put = <K extends keyof typeof kpis>(k: K, f: (d: DashboardData | null) => number | null) => {
    kpis[k] = { value: f(a), prev: f(ap) };
  };

  put("visitors", (d) => site(d)?.uniqueVisitors ?? null);
  put("startPressed", (d) => site(d)?.ctaClickers ?? null);
  put("accounts", (d) => app(d)?.realSignups ?? null);
  put("conversion", (d) => {
    const s = app(d);
    return s && s.uniqueVisitors > 0 ? s.successfulSignups / s.uniqueVisitors : null;
  });
  put("activated", (d) => app(d)?.activated ?? null);
  put("codeSignups", (d) => app(d)?.inviteAccounts ?? null);

  for (const k of FUNNEL_KEYS) kpis[k] = { value: fc[k], prev: fp[k] };
  for (const k of OUTREACH_KEYS) kpis[k] = { value: oc.kpis[k], prev: op.kpis[k] };

  if (act) {
    kpis.weeklyActives = { value: windowActives(act, cur.fromDay, cur.toDay), prev: windowActives(act, prev.fromDay, prev.toDay) };
    kpis.dailyReadOnly = { value: avgDailyActives(act, cur.fromDay, cur.toDay, "readonly"), prev: avgDailyActives(act, prev.fromDay, prev.toDay, "readonly") };
    kpis.weeklyReadOnly = { value: windowActives(act, cur.fromDay, cur.toDay, "readonly"), prev: windowActives(act, prev.fromDay, prev.toDay, "readonly") };
    kpis.monthlyReadOnly = { value: monthlyActives(act, cur.toDay, "readonly"), prev: monthlyActives(act, prev.toDay, "readonly") };
    kpis.dailyActions = { value: avgDailyActives(act, cur.fromDay, cur.toDay, "action"), prev: avgDailyActives(act, prev.fromDay, prev.toDay, "action") };
    kpis.weeklyActions = { value: windowActives(act, cur.fromDay, cur.toDay, "action"), prev: windowActives(act, prev.fromDay, prev.toDay, "action") };
    kpis.monthlyActions = { value: monthlyActives(act, cur.toDay, "action"), prev: monthlyActives(act, prev.toDay, "action") };
  }

  if (subs) {
    const c = mrrAtEnd(subs, cur.toIso, now);
    const p = mrrAtEnd(subs, prev.toIso, now);
    kpis.mrr = { value: c.mrr, prev: p.mrr };
    kpis.paying = { value: c.paying, prev: p.paying };
    const w = subsInWindow(subs, Date.parse(cur.fromIso), Math.min(Date.parse(cur.toIso), now));
    const wp = subsInWindow(subs, Date.parse(prev.fromIso), Math.min(Date.parse(prev.toIso), now));
    kpis.newSubs = { value: w.newSubs, prev: wp.newSubs };
    kpis.canceledSubs = { value: w.churned, prev: wp.churned };
  }

  const sources = { site: !!a, app: !!(a?.appConnected || act), stripe: !!subs };
  if (!supabaseAdmin) notes.push("Site analytics not connected (SUPABASE_SERVICE_ROLE_KEY): visitors and Start presses read —.");
  if (!supabaseAppAdmin) notes.push("App database not connected (APP_SUPABASE_SERVICE_ROLE_KEY): accounts, activation, active / action DAU, WAU, MAU and code signups read —.");
  if (!isStripeConfigured) notes.push("Stripe not connected (STRIPE_ADMIN_KEY): MRR and subscriptions read —.");

  return { generatedAt: now, window: cur, prevWindow: prev, kpis, sources, currency: "usd", notes };
}

/** One point per Chicago week (Mon–Sun), oldest first; the last is this week so far. */
export async function weeklyKpiSeries(weeks = 12): Promise<WeeklyKpiPoint[]> {
  const n = Math.max(1, Math.min(52, Math.floor(weeks)));
  return cached(`kpi:weekly:${n}:${chicagoDay(Date.now())}`, CACHE_MS, () => readWeekly(n));
}

async function readWeekly(n: number): Promise<WeeklyKpiPoint[]> {
  const now = Date.now();
  const ws = lastWeeks(n, now);
  const notes: string[] = [];
  const span = windowInfo(chicagoMidnightIso(ws[0].fromDay), chicagoMidnightIso(ws[ws.length - 1].toDay));
  // The Funnel's shares are per week (each its own read), only for weeks
  // since the sign-up page started recording; earlier weeks read —.
  const funnelWeeks = Promise.all(
    ws.map((w) =>
      w.toDay > "2026-12-16" ? funnelFor(windowInfo(chicagoMidnightIso(w.fromDay), chicagoMidnightIso(w.toDay)), notes) : Promise.resolve(NO_FUNNEL),
    ),
  );
  const outreachWeeks = Promise.all(ws.map((w) => outreachFor({ fromIso: chicagoMidnightIso(w.fromDay), toIso: chicagoMidnightIso(w.toDay) }).then((o) => o.kpis)));
  const [d, act, subs, fw, ow] = await Promise.all([analyticsFor(span, notes), activity(notes), subscriptions(notes), funnelWeeks, outreachWeeks]);
  if (notes.length) console.error("kpi weekly:", notes.join(" · "));

  return ws.map((w, i) => {
    const days = d ? d.signupsOverTime.filter((p) => p.date >= w.fromDay && p.date < w.toDay) : [];
    const appOn = !!d && d.appConnected;
    const sum = (f: (p: (typeof days)[number]) => number) => days.reduce((s, p) => s + f(p), 0);
    const visitors = d ? d.visitorsByWeek[w.weekStart] ?? 0 : null;
    const fromIso = chicagoMidnightIso(w.fromDay);
    const toIso = chicagoMidnightIso(w.toDay);
    const end = mrrAtEnd(subs ?? [], toIso, now);
    const moved = subs ? subsInWindow(subs, Date.parse(fromIso), Math.min(Date.parse(toIso), now)) : null;
    const siteAccounts = sum((p) => p.siteSignups);
    return {
      weekStart: w.weekStart,
      label: w.label,
      partial: w.partial,
      visitors,
      startPressed: d ? d.startersByWeek[w.weekStart] ?? 0 : null,
      accounts: appOn ? sum((p) => p.signups) : null,
      // Same rule as the conversion tile: site-tracked accounts ÷ visitors.
      conversion: appOn && visitors ? siteAccounts / visitors : null,
      activated: appOn ? sum((p) => p.activated) : null,
      codeSignups: appOn ? Object.entries(d!.codeAccountsByDay).reduce((s, [day, n]) => (day >= w.fromDay && day < w.toDay ? s + n : s), 0) : null,
      weeklyActives: act ? windowActives(act, w.fromDay, w.toDay) : null,
      dailyReadOnly: act ? avgDailyActives(act, w.fromDay, w.toDay, "readonly") : null,
      weeklyReadOnly: act ? windowActives(act, w.fromDay, w.toDay, "readonly") : null,
      monthlyReadOnly: act ? monthlyActives(act, w.toDay, "readonly") : null,
      dailyActions: act ? avgDailyActives(act, w.fromDay, w.toDay, "action") : null,
      weeklyActions: act ? windowActives(act, w.fromDay, w.toDay, "action") : null,
      monthlyActions: act ? monthlyActives(act, w.toDay, "action") : null,
      mrr: subs ? end.mrr : null,
      paying: subs ? end.paying : null,
      newSubs: moved ? moved.newSubs : null,
      canceledSubs: moved ? moved.churned : null,
      ...fw[i],
      ...ow[i],
    };
  });
}

export type DailyKpiPoint = { day: string; visitors: number | null; accounts: number | null; activated: number | null };

/**
 * One point per Chicago day in [fromDay, toDay), oldest first: Analytics'
 * own per-day series (signupsOverTime) for that custom range, so each day
 * reads as Analytics set to that one day.
 */
export async function dailyKpiSeries(fromDay: string, toDay: string): Promise<DailyKpiPoint[]> {
  return cached(`kpi:daily:${fromDay}:${toDay}`, CACHE_MS, async () => {
    const notes: string[] = [];
    const d = await analyticsFor(windowInfo(chicagoMidnightIso(fromDay), chicagoMidnightIso(toDay)), notes);
    if (notes.length) console.error("kpi daily:", notes.join(" · "));
    const byDay = new Map((d?.signupsOverTime ?? []).map((p) => [p.date, p]));
    const appOn = !!d && d.appConnected;
    const out: DailyKpiPoint[] = [];
    for (let day = fromDay; day < toDay; day = addDays(day, 1)) {
      const p = byDay.get(day);
      out.push({ day, visitors: d ? p?.visitors ?? 0 : null, accounts: appOn ? p?.signups ?? 0 : null, activated: appOn ? p?.activated ?? 0 : null });
    }
    return out;
  });
}

export type ShippedItem = {
  id: number;
  kind: string;
  at: string;
  headline: string;
  /** "New" and "Fixed" lines of its release note (under-the-hood left out). */
  items: string[];
};

/**
 * Live releases in [fromIso, toIso), newest first, as the Changelog tab
 * words them (its headline, else the first commit). Null when the site
 * database or the ship_events table isn't there.
 */
export async function shippedBetween(fromIso: string, toIso: string): Promise<ShippedItem[] | null> {
  if (!supabaseAdmin) return null;
  const { events, tableMissing } = await cached("kpi:ship_events", CACHE_MS, fetchShipEvents);
  if (tableMissing) return null;
  const from = Date.parse(fromIso);
  const to = Date.parse(toIso);
  return events
    .filter((e) => e.status === "live" && Date.parse(e.shipped_at) >= from && Date.parse(e.shipped_at) < to)
    .map((e) => ({
      id: e.id,
      kind: e.kind,
      at: e.shipped_at,
      headline: e.summary?.headline ?? e.commits[0]?.subject ?? "Release",
      items: (e.summary?.items ?? []).filter((i) => i.type !== "under_the_hood").map((i) => i.text),
    }));
}
