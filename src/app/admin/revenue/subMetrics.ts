import type { RevenueSub } from "./data";

// Subscription rules of the Revenue tab, as pure functions so the Revenue tab
// and the KPI snapshot (src/lib/kpiSnapshot.ts) count the same way:
//   live      active or past_due (trials don't count until they convert)
//   MRR       sum of live subscriptions' monthly amount after coupons
//   paying    live subscriptions paying more than $0
//   new       started paying (after any trial) inside the window
//   churned   a subscription that had started paying and ended inside the window
//   MRR at t  reconstructed: paying by t and not ended by t, at CURRENT prices
//
// No runtime imports (node:test loads it straight).

export const isLiveSub = (s: Pick<RevenueSub, "status">) => s.status === "active" || s.status === "past_due";

/** When a subscription started paying: after its trial, if it had one. */
export const payingFrom = (s: Pick<RevenueSub, "started" | "trialEnd">) => Math.max(s.started, s.trialEnd ?? 0);

/** MRR (cents) and paying count right now. */
export function liveMrr(subs: RevenueSub[]): { mrr: number; paying: number } {
  const live = subs.filter(isLiveSub);
  return { mrr: live.reduce((n, s) => n + s.monthly, 0), paying: live.filter((s) => s.monthly > 0).length };
}

/** New and churned paying subscriptions in [start, end] (epoch ms, both ends inclusive, as Revenue counts). */
export function subsInWindow(subs: RevenueSub[], start: number, end: number): { newSubs: number; newMrr: number; churned: number; churnedMrr: number } {
  const out = { newSubs: 0, newMrr: 0, churned: 0, churnedMrr: 0 };
  for (const s of subs) {
    if (s.monthly === 0) continue;
    const from = payingFrom(s);
    const converted = s.endedAt === null || s.endedAt > from;
    if (converted && from >= start && from <= end) { out.newSubs++; out.newMrr += s.monthly; }
    if (s.endedAt !== null && s.endedAt >= start && s.endedAt <= end && converted) { out.churned++; out.churnedMrr += s.monthly; }
  }
  return out;
}

/** Reconstructed MRR (cents) and paying count at instant t (the Revenue MRR trend's rule). */
export function mrrAt(subs: RevenueSub[], t: number): { mrr: number; paying: number } {
  let mrr = 0;
  let paying = 0;
  for (const s of subs) {
    if (s.monthly === 0) continue;
    if (payingFrom(s) <= t && (s.endedAt === null || s.endedAt > t)) { mrr += s.monthly; paying++; }
  }
  return { mrr, paying };
}
