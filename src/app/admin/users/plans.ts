// A person's plan, with Stripe as the source of truth. Pure and
// self-contained (no value imports) so `npm test` can load it.
//
// The app keeps its own copy in subscriptions.status (written by its Stripe
// webhook). It drifts: Cole saw "Paying 23" on Users while Stripe (Revenue
// tab) said 15. So when the admin has a Stripe key, the plan comes from
// Stripe, matched to the account by the customer's metadata.user_id (the app
// sets it at checkout) or else by email; the app's table is only the fallback.

export type Plan = "paying" | "canceling" | "trial" | "comped" | "lapsed" | "free";

/** Paying now, including subscriptions set to end at the period's close (Revenue counts those too). */
export const isPaying = (p: Plan) => p === "paying" || p === "canceling";

/** The subset of the Revenue tab's RevenueSub this needs. */
export type StripeSubLite = { status: string; monthly: number; cancelAtPeriodEnd: boolean };

export type StripePlan = { plan: Plan; status: string };

const RANK: Record<string, number> = { paying: 0, canceling: 1, trial: 2, comped: 3, lapsed: 4, incomplete: 5 };

function one(s: StripeSubLite): { key: string; plan: Plan; status: string } {
  switch (s.status) {
    case "active":
    case "past_due":
      if (s.monthly <= 0) return { key: "comped", plan: "comped", status: s.status };
      return s.cancelAtPeriodEnd ? { key: "canceling", plan: "canceling", status: s.status } : { key: "paying", plan: "paying", status: s.status };
    case "trialing":
      return { key: "trial", plan: "trial", status: s.status };
    case "incomplete":
      // Started checkout, never paid: not a plan, but "Unfinished checkout" reads it.
      return { key: "incomplete", plan: "free", status: "incomplete" };
    default:
      return { key: "lapsed", plan: "lapsed", status: s.status }; // canceled, unpaid, incomplete_expired, paused
  }
}

/** One person's Stripe subscriptions → their plan (the best one wins). Null = no subscription in Stripe. */
export function stripePlan(subs: StripeSubLite[]): StripePlan | null {
  let best: { key: string; plan: Plan; status: string } | null = null;
  for (const s of subs) {
    const x = one(s);
    if (!best || RANK[x.key] < RANK[best.key]) best = x;
  }
  return best ? { plan: best.plan, status: best.status } : null;
}

/** The app's subscriptions.status → plan (the fallback when Stripe isn't configured). */
export function appPlan(status: string | null | undefined): Plan {
  switch (status) {
    case "active":
      return "paying";
    case "trialing":
      return "trial";
    case "comped":
      return "comped";
    case null:
    case undefined:
      return "free";
    default:
      return "lapsed"; // past_due, canceled, incomplete, unpaid …
  }
}

/**
 * Final plan for one account. With Stripe: Stripe's answer; no Stripe
 * subscription → "comped" if the app comps them (comps never touch Stripe),
 * else free. `mismatch` = the app gives paid features (status active) but
 * Stripe has nothing paying: they may be getting paid features free.
 */
export function resolvePlan(
  app: string | null | undefined,
  stripe: StripePlan | null,
  stripeOn: boolean,
): { plan: Plan; subscription: string | null; mismatch: boolean } {
  if (!stripeOn) return { plan: appPlan(app), subscription: app ?? null, mismatch: false };
  const plan: Plan = stripe ? stripe.plan : app === "comped" ? "comped" : "free";
  const mismatch = app === "active" && !(isPaying(plan) || plan === "comped" || plan === "trial");
  return { plan, subscription: stripe?.status ?? (app === "comped" ? "comped" : null), mismatch };
}
