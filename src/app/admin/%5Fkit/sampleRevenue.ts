import { dayKey, type RevenueData, type RevenueSub, type RevenueTxn } from "../revenue/data";

// Synthetic RevenueData (fake people, fake money) so /admin/_kit?view=revenue
// can show the reference tab without a Stripe key. Never used by the real tab.

const DAY = 86_400_000;

export function sampleRevenue(): RevenueData {
  const now = Date.now();
  const windowStart = now - 30 * DAY;
  const sub = (i: number, email: string, monthly: number, daysAgo: number, extra: Partial<RevenueSub> = {}): RevenueSub => ({
    id: `sub_demo${i}`,
    email,
    userId: null,
    status: "active",
    listMonthly: monthly,
    monthly,
    coupon: null,
    started: now - daysAgo * DAY,
    trialEnd: null,
    endedAt: null,
    renewsAt: now + ((30 - (daysAgo % 30)) % 30 || 30) * DAY,
    cancelAtPeriodEnd: false,
    url: "#",
    ...extra,
  });
  const subs: RevenueSub[] = [
    sub(1, "maya@example.com", 800, 61),
    sub(2, "priya@example.com", 800, 44),
    sub(3, "devon@example.com", 800, 40, { status: "past_due" }),
    sub(4, "lee@example.com", 800, 33),
    sub(5, "noor@example.com", 800, 25, { cancelAtPeriodEnd: true }),
    sub(6, "ana@example.com", 800, 19),
    sub(7, "tom@example.com", 800, 12),
    sub(8, "kai@example.com", 800, 6),
    sub(9, "rui@example.com", 800, 3, { status: "trialing", trialEnd: now + 4 * DAY }),
    sub(10, "friend@example.com", 0, 50, { listMonthly: 800, coupon: "XYRAFRIEND · 100% off" }),
    sub(11, "sam@example.com", 800, 70, { status: "canceled", endedAt: now - 9 * DAY, renewsAt: null }),
  ];
  const txns: RevenueTxn[] = [];
  let k = 0;
  for (const s of subs) {
    if (s.monthly === 0 || s.status === "trialing") continue;
    for (let t = s.started; t < (s.endedAt ?? now); t += 30 * DAY) {
      const failed = s.status === "past_due" && t + 30 * DAY > now;
      txns.push({
        id: `ch_demo${++k}`,
        created: t,
        email: s.email,
        description: "Subscription update",
        amount: s.monthly,
        refunded: 0,
        fee: failed ? 0 : 53,
        net: failed ? 0 : s.monthly - 53,
        currency: "usd",
        status: failed ? "failed" : "paid",
        failure: failed ? "Your card was declined." : null,
        url: "#",
      });
    }
  }
  const inWin = txns.filter((t) => t.created >= windowStart);
  const prevWin = txns.filter((t) => t.created < windowStart && t.created >= windowStart - 30 * DAY);
  const tot = (xs: RevenueTxn[]) => ({
    gross: xs.filter((t) => t.status !== "failed").reduce((n, t) => n + t.amount, 0),
    refunds: 0,
    fees: xs.reduce((n, t) => n + t.fee, 0),
    net: xs.reduce((n, t) => n + t.net, 0),
    paidCount: xs.filter((t) => t.status !== "failed").length,
    failedCount: xs.filter((t) => t.status === "failed").length,
  });
  const paying = subs.filter((s) => (s.status === "active" || s.status === "past_due") && s.monthly > 0);
  const mrr = paying.reduce((n, s) => n + s.monthly, 0);
  const mrrSeries = Array.from({ length: 31 }, (_, i) => {
    const t = windowStart + i * DAY;
    const v = subs.filter((s) => s.monthly > 0 && s.status !== "trialing" && s.started <= t && (!s.endedAt || s.endedAt > t)).reduce((n, s) => n + s.monthly, 0);
    return { date: dayKey(t), mrr: v };
  });
  const monthly = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now);
    d.setUTCDate(15);
    d.setUTCMonth(d.getUTCMonth() - (11 - i));
    const m = d.toISOString().slice(0, 7);
    const xs = txns.filter((t) => dayKey(t.created).slice(0, 7) === m && t.status !== "failed");
    return { month: m, gross: xs.reduce((n, t) => n + t.amount, 0), refunds: 0, net: xs.reduce((n, t) => n + t.net, 0) };
  });
  return {
    generatedAt: now,
    range: "30",
    windowStart,
    windowEnd: now,
    currency: "usd",
    mrr,
    arr: mrr * 12,
    arpu: Math.round(mrr / paying.length),
    counts: { paying: paying.length, free: 1, trialing: 1, pastDue: 1, canceling: 1 },
    window: { ...tot(inWin), newSubs: 4, newMrr: 3200, churned: 1, churnedMrr: 800 },
    prevWindow: tot(prevWin),
    allTime: tot(txns),
    mrrSeries,
    monthly,
    txns: inWin.sort((a, b) => b.created - a.created),
    subs,
    warnings: [],
  };
}
