// "Do this" rules for /admin/analytics. Pure (type-only imports), so
// `npm test` checks them in node:test. Each rule: a threshold on real data,
// an imperative of ≤ 12 words naming the thing, the number that triggered it,
// and a link to where you act (SPEC §7). The view passes the result to
// doThis(), which keeps the top 3 by priority.

import type { Action } from "../_ui/ActionList";

export type SourceStat = {
  /** Source key from the shared model ("x", "search · google", "direct", "unknown"). */
  source: string;
  label: string;
  visitors: number;
  accounts: number;
  paidVisitors: number;
  paidAccounts: number;
};

export type AnalyticsRuleInput = {
  /** False when the app database isn't readable: every account count is a fake 0, so account rules stay quiet. */
  accountsKnown?: boolean;
  visitors: number;
  prevVisitors: number | null;
  /** Accounts made through a xyra.dev button (the conversion numerator). */
  siteAccounts: number;
  /** Every account in the window. */
  accounts: number;
  /** Accounts with no site visit at all (phone app, invite, typed app URL). */
  unknownAccounts: number;
  ctaClickers: number;
  sources: SourceStat[];
  /** Sessions that sent engaged time, and how many of those bounced (ratio 0..1). */
  timedSessions: number;
  bounceRate: number;
  /** Homepage visits (base of halfwayRate). */
  sessions: number;
  /** Share of sessions that scrolled half the page (ratio 0..1). */
  halfwayRate: number;
};

const int = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (r: number) => {
  const p = r * 100;
  return `${p.toFixed(Math.abs(p) < 10 && p !== 0 ? 1 : 0).replace(/\.0$/, "")}%`;
};

// Thresholds, named so the tests and the ⓘ text can quote them.
export const RULES = {
  zeroAccountsMinVisits: 30,
  unknownShare: 0.4,
  unknownMinAccounts: 5,
  trafficDrop: -0.3,
  trafficDropMinPrev: 100,
  ctaGapMultiple: 3,
  ctaGapMinClickers: 10,
  bounceHigh: 0.6,
  bounceMinSessions: 30,
  halfwayLow: 0.4,
  halfwayMinSessions: 20,
  doubleDownMultiple: 2,
  doubleDownMinAccounts: 3,
  doubleDownMinVisitors: 10,
} as const;

const NOT_A_CHANNEL = new Set(["direct", "unknown"]);

export function analyticsActions(d: AnalyticsRuleInput): Action[] {
  const out: Action[] = [];
  const known = d.accountsKnown !== false;
  const channels = known ? d.sources.filter((s) => !NOT_A_CHANNEL.has(s.source)) : [];

  // 1. Paid traffic that makes no accounts: money going nowhere.
  const paidWaste = channels
    .filter((s) => s.paidVisitors >= RULES.zeroAccountsMinVisits && s.paidAccounts === 0)
    .sort((a, b) => b.paidVisitors - a.paidVisitors)[0];
  if (paidWaste) {
    out.push({
      id: "paid-zero",
      tone: "bad",
      priority: 0,
      text: `Pause or fix ${paidWaste.label} ads: ${int(paidWaste.paidVisitors)} visits, 0 accounts`,
      metric: `${int(paidWaste.paidVisitors)} → 0`,
      href: "#sources",
    });
  }

  // 2. Traffic fell hard vs the previous window.
  if (d.prevVisitors != null && d.prevVisitors >= RULES.trafficDropMinPrev) {
    const change = (d.visitors - d.prevVisitors) / d.prevVisitors;
    if (change <= RULES.trafficDrop) {
      out.push({
        id: "traffic-fell",
        tone: "bad",
        priority: 1,
        text: `Traffic fell ${pct(-change)}: post or ship something`,
        metric: `${int(d.prevVisitors)} → ${int(d.visitors)}`,
        href: "#visitors",
      });
    }
  }

  // 3. Too many accounts with no source at all.
  if (known && d.accounts >= RULES.unknownMinAccounts && d.unknownAccounts / d.accounts > RULES.unknownShare) {
    out.push({
      id: "unknown-share",
      tone: "warn",
      priority: 2,
      text: `Use /go links: ${int(d.unknownAccounts)} of ${int(d.accounts)} accounts have no source`,
      metric: pct(d.unknownAccounts / d.accounts),
      href: "#sources",
    });
  }

  // 4. People press Start but don't finish sign-up.
  if (known && d.ctaClickers >= RULES.ctaGapMinClickers && d.ctaClickers >= RULES.ctaGapMultiple * d.siteAccounts) {
    out.push({
      id: "cta-gap",
      tone: "warn",
      priority: 3,
      text: `Test sign-up: ${int(d.ctaClickers - d.siteAccounts)} pressed Start, made no account`,
      metric: `${int(d.ctaClickers)} → ${int(d.siteAccounts)}`,
      href: "/admin/funnel",
    });
  }

  // 5. An unpaid source with real traffic and no accounts.
  const organicZero = channels
    .filter((s) => s !== paidWaste && s.visitors >= RULES.zeroAccountsMinVisits && s.accounts === 0 && s.paidVisitors * 2 < s.visitors)
    .sort((a, b) => b.visitors - a.visitors)[0];
  if (organicZero) {
    out.push({
      id: "source-zero",
      tone: "warn",
      priority: 4,
      text: `${organicZero.label} sent ${int(organicZero.visitors)} visitors, 0 accounts: check its landing`,
      metric: `${int(organicZero.visitors)} → 0`,
      href: "#sources",
    });
  }

  // 6. Visitors leave without reading.
  if (d.timedSessions >= RULES.bounceMinSessions && d.bounceRate >= RULES.bounceHigh) {
    out.push({
      id: "bounce",
      tone: "warn",
      priority: 5,
      text: `Rework the first screen: ${pct(d.bounceRate)} of visits bounce`,
      metric: `${int(Math.round(d.bounceRate * d.timedSessions))} of ${int(d.timedSessions)}`,
      href: "#engagement",
    });
  } else if (d.sessions >= RULES.halfwayMinSessions && d.halfwayRate < RULES.halfwayLow) {
    out.push({
      id: "scroll",
      tone: "info",
      priority: 5,
      text: `Move the explainer higher: ${pct(d.halfwayRate)} reach halfway`,
      metric: `${pct(d.halfwayRate)} at 50%`,
      href: "#engagement",
    });
  }

  // 7. A source that converts far above average: do more of it.
  const overall = d.visitors > 0 ? d.siteAccounts / d.visitors : 0;
  const best = channels
    .filter((s) => s.accounts >= RULES.doubleDownMinAccounts && s.visitors >= RULES.doubleDownMinVisitors)
    .map((s) => ({ s, conv: s.accounts / s.visitors }))
    .filter((x) => overall > 0 && x.conv >= RULES.doubleDownMultiple * overall)
    .sort((a, b) => b.conv - a.conv)[0];
  if (best) {
    out.push({
      id: "double-down",
      tone: "good",
      priority: 6,
      text: `Double down on ${best.s.label}: ${pct(best.conv)} of visitors make accounts`,
      metric: `${int(best.s.accounts)} of ${int(best.s.visitors)}`,
      href: "#sources",
    });
  }

  return out;
}
