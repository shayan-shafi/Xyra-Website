// Pure Users-tab math: who signed up in the period, how their first days
// went, the roster segments, and the "Do this" rules. No server imports
// (type-only imports are erased), so `npm test` can run it.

import type { Action } from "../_ui/ActionList";
import type { EmailDraft, PlaybookKey } from "../_ui/emailDraft";
import type { AlphaUser, Overview } from "./data";
import type { ActionKind, AiApp, TourOutcome } from "./activation";

// Mirrors activation.ts (kept local: a value import would need a file
// extension for `node --test`).
const ACTION_KINDS: ActionKind[] = ["board", "memory", "note", "chat", "connect", "reminder"];
const AI_APPS: AiApp[] = [
  "claude", "chatgpt", "gemini", "cursor", "perplexity", "grok", "copilot", "windsurf", "codex", "mistral", "raycast", "zed",
  "cline", "goose", "hermes", "n8n", "zapier", "make", "poke", "manus", "muse", "instinct", "inspector", "other",
];

const DAY = 86_400_000;

export const USER_RANGES = [
  { key: "7", days: 7, label: "7d" },
  { key: "30", days: 30, label: "30d" },
  { key: "90", days: 90, label: "90d" },
] as const;
export type UserRangeKey = (typeof USER_RANGES)[number]["key"];

export const ageDays = (u: Pick<AlphaUser, "signedUpAt">, now: number) =>
  u.signedUpAt ? (now - new Date(u.signedUpAt).getTime()) / DAY : null;

/** Real accounts (team and test excluded) that signed up between `fromDaysAgo` and `toDaysAgo`. */
export function signedUpBetween(users: AlphaUser[], now: number, fromDaysAgo: number, toDaysAgo: number): AlphaUser[] {
  return users.filter((u) => {
    if (!u.hasAccount || u.internal) return false;
    const d = ageDays(u, now);
    return d !== null && d < fromDaysAgo && d >= toDaysAgo;
  });
}

export type Ratio = { kept: number; of: number };

export type SignupStats = {
  n: number;
  /** Made something, among people at least a day old. */
  activated: Ratio;
  medianFirstSecs: number | null;
  tour: Record<TourOutcome, number> & { unknown: number };
  first: Record<ActionKind, number> & { none: number };
  ai: Record<AiApp, number> & { none: number };
  /** Back the next day, among people 48h+ old. */
  d1: Ratio;
  /** Most common source channel ("reddit"), with its count. */
  topSource: { key: string; n: number } | null;
  /** Some numbers here were inferred from rows, not recorded by the app. */
  derived: boolean;
};

export const channelOf = (source: string | null) => (source ?? "unknown").split(" · ")[0].trim().toLowerCase() || "unknown";

export function median(vals: number[]): number | null {
  if (vals.length === 0) return null;
  const s = [...vals].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function signupStats(list: AlphaUser[], now: number): SignupStats {
  const tour = { completed: 0, skipped: 0, timed_out: 0, unknown: 0 };
  const first = Object.fromEntries([...ACTION_KINDS, "none"].map((k) => [k, 0])) as SignupStats["first"];
  const ai = Object.fromEntries([...AI_APPS, "none"].map((k) => [k, 0])) as SignupStats["ai"];
  const sources = new Map<string, number>();
  let dayOld = 0, activated = 0, d1Of = 0, d1Kept = 0, derived = false;
  const secs: number[] = [];
  for (const u of list) {
    const a = u.act;
    const ch = channelOf(u.source);
    if (ch !== "unknown") sources.set(ch, (sources.get(ch) ?? 0) + 1);
    if (!a) continue;
    if (a.derived.length) derived = true;
    tour[a.tour ?? "unknown"] += 1;
    first[a.firstKind ?? "none"] += 1;
    ai[a.aiApp ?? "none"] += 1;
    if (a.firstSecs !== null) secs.push(a.firstSecs);
    if ((ageDays(u, now) ?? 0) >= 1) {
      dayOld += 1;
      if (a.activated) activated += 1;
    }
    if (a.backD1 !== null) {
      d1Of += 1;
      if (a.backD1) d1Kept += 1;
    }
  }
  let topSource: SignupStats["topSource"] = null;
  for (const [key, n] of sources) if (!topSource || n > topSource.n) topSource = { key, n };
  return {
    n: list.length,
    activated: { kept: activated, of: dayOld },
    medianFirstSecs: median(secs),
    tour,
    first,
    ai,
    d1: { kept: d1Kept, of: d1Of },
    topSource,
    derived,
  };
}

/** Signups per bucket across the window, oldest first: daily up to 30 days, weekly beyond. */
export function signupSeries(users: AlphaUser[], now: number, days: number): number[] {
  const step = days > 30 ? 7 : 1;
  const out: number[] = [];
  for (let end = days; end > 0; end -= step) out.push(signedUpBetween(users, now, end, Math.max(0, end - step)).length);
  return out;
}

// ── Roster segments ──────────────────────────────────────────────────────────
// One definition, used by the roster chips AND the Do-this rules, so a rule's
// count always equals what its link shows.

type Seg = { key: string; label: string; hint: string; match: (u: AlphaUser, now: number) => boolean };

const isNew = (u: AlphaUser, now: number, minDays: number) => {
  const d = ageDays(u, now);
  return u.hasAccount && d !== null && d >= minDays && d < 14;
};
const quiet = (u: AlphaUser) => u.daysSinceActive === null || u.daysSinceActive > 7;
// Mirrors plans.ts isPaying (kept local: a value import would need a file extension for `node --test`).
const paid = (u: AlphaUser) => u.plan === "paying" || u.plan === "canceling";

export const SEGMENTS: Seg[] = [
  { key: "paying", label: "Paying", hint: "paying now in Stripe, canceling included", match: paid },
  { key: "canceling", label: "Canceling", hint: "paying, set to end at the period's close", match: (u) => u.plan === "canceling" },
  { key: "plan-mismatch", label: "App says paid", hint: "the app gives them paid features, Stripe has no paying subscription", match: (u) => u.planMismatch },
  { key: "trial", label: "On trial", hint: "Stripe trial running", match: (u) => u.plan === "trial" },
  { key: "checkout-unfinished", label: "Unfinished checkout", hint: "started Stripe checkout, never paid", match: (u) => u.subscription === "incomplete" },
  { key: "paying-quiet", label: "Paying, gone quiet", hint: "paying, nothing in 8+ days: churn risk", match: (u) => paid(u) && quiet(u) },
  { key: "new-skipped", label: "Skipped tour, did nothing", hint: "new in 14 days, a day+ old, skipped the tour and made nothing", match: (u, now) => isNew(u, now, 1) && !u.activated && (u.act?.tour === "skipped" || u.act?.tour === "timed_out") },
  { key: "new-stuck", label: "New, nothing saved", hint: "signed up in the last 14 days, nothing in the brain yet", match: (u, now) => isNew(u, now, 0) && !u.activated },
  { key: "new-no-ai", label: "New, no AI yet", hint: "new in 14 days, 2+ days old, made something but connected no AI", match: (u, now) => isNew(u, now, 2) && u.activated && !u.act?.aiApp },
  { key: "ai-users", label: "Uses their AI", hint: "an outside AI (Claude, ChatGPT…) used their brain in the last 30 days", match: (u) => u.aiDays30 > 0 },
  { key: "app-only", label: "Only by hand", hint: "used the xyra app themselves in the last 30 days, no outside AI", match: (u) => u.mode30 === "app" },
  { key: "power", label: "Power users", hint: "5+ active days in the last 30", match: (u) => u.activeDays30 >= 5 },
  { key: "winback", label: "Win-back", hint: "were active, now quiet 8+ days", match: (u) => u.status === "cooling" || u.status === "dormant" },
  { key: "stuck", label: "Stuck at signup", hint: "account but never created anything", match: (u) => u.status === "idle" },
  { key: "invited-no-account", label: "Invited, no account", hint: "nudge them to install", match: (u) => u.status === "invited" },
  { key: "feedback-givers", label: "Gave feedback", hint: "sent at least one ticket", match: (u) => u.feedback > 0 },
  { key: "no-push", label: "Push off", hint: "accounts with no push token", match: (u) => u.hasAccount && !u.pushEnabled },
];

export const segment = (key: string) => SEGMENTS.find((s) => s.key === key);

/** Real accounts in a segment. */
export function inSegment(users: AlphaUser[], key: string, now: number): AlphaUser[] {
  const s = segment(key);
  return s ? users.filter((u) => u.hasAccount && !u.internal && s.match(u, now)) : [];
}

// ── Do this ──────────────────────────────────────────────────────────────────

const who = (u: AlphaUser) => u.name?.split(" ")[0] || u.email.split("@")[0];

/**
 * The "Draft email" hand-off for a rule: the same people its roster link
 * shows (team, test and hidden left out), with the playbook that fits. Mirrors
 * _ui/emailDraft.ts emailDraft() (kept local: a value import would need a
 * file extension for `node --test`).
 */
export function usersDraft(key: PlaybookKey, people: AlphaUser[]): EmailDraft | undefined {
  const seen = new Set<string>();
  const recipients = people
    .filter((u) => !u.internal && !u.hidden && u.email.includes("@") && !seen.has(u.email.toLowerCase()) && seen.add(u.email.toLowerCase()))
    .map((u) => ({ name: u.name, email: u.email }));
  return recipients.length ? { playbook: key, recipients } : undefined;
}

/**
 * Candidate "Do this" rows from Cole's needs-attention list plus the new-signup
 * rules (falsy = didn't fire). The page passes them to the kit's doThis(),
 * which sorts bad → warn → good → info and keeps 3. Each links to the roster
 * filtered to exactly those people (#roster-<segment>).
 */
/** Days an Email Ops send counts as "handled" for a Do this nudge. */
export const EMAILED_GRACE_DAYS = 7;

/**
 * Not emailed through Email Ops in the last EMAILED_GRACE_DAYS: once you send
 * the nudge, those people drop out of its Do this row (the roster segment
 * still lists everyone, with their last email).
 */
export function notRecentlyEmailed(people: AlphaUser[], now: number): AlphaUser[] {
  const cutoff = now - EMAILED_GRACE_DAYS * 86_400_000;
  return people.filter((u) => {
    const at = u.lastEmailed?.at ? Date.parse(u.lastEmailed.at) : NaN;
    return !(at >= cutoff);
  });
}

export function usersRules(users: AlphaUser[], o: Overview, now: number): (Action | false)[] {
  const todo = (key: string) => notRecentlyEmailed(inSegment(users, key, now), now);
  const payingQuiet = todo("paying-quiet");
  const checkout = todo("checkout-unfinished");
  const mismatch = inSegment(users, "plan-mismatch", now);
  const skipped = todo("new-skipped");
  const stuck = todo("new-stuck");
  const noAi = todo("new-no-ai");
  const trialTodo = todo("trial");
  const newAll = users.filter((u) => u.hasAccount && !u.internal && isNew(u, now, 0));

  return [
    payingQuiet.length > 0 && {
      id: "paying-quiet",
      tone: "bad",
      text:
        payingQuiet.length === 1
          ? `Check in with ${who(payingQuiet[0])}: paying, quiet ${payingQuiet[0].daysSinceActive ?? "30+"} days`
          : `Check in with ${payingQuiet.length} paying users quiet 7+ days`,
      metric: `${payingQuiet.length} of ${o.paying} paying`,
      href: "#roster-paying-quiet",
      draft: usersDraft("paying-quiet", payingQuiet),
    },
    mismatch.length > 0 && {
      id: "plan-mismatch",
      tone: "warn",
      text:
        mismatch.length <= 2
          ? `Fix app billing for ${mismatch.map(who).join(" and ")}: paid in app, not Stripe`
          : `Fix app billing: ${mismatch.length} paid in the app, not in Stripe`,
      metric: `${mismatch.length} not in Stripe`,
      href: "#roster-plan-mismatch",
    },
    // The sharper new-signup rule wins when the tour data can say why.
    skipped.length > 0
      ? {
          id: "new-skipped",
          tone: "warn",
          text: skipped.length === 1 ? `Reach out to ${who(skipped[0])}: skipped the tour, did nothing` : `Reach out to ${skipped.length} new users who skipped the tour and did nothing`,
          metric: `${skipped.length} of ${newAll.length} new`,
          href: "#roster-new-skipped",
          draft: usersDraft("new-skipped", skipped),
        }
      : stuck.length > 0 && {
          id: "new-stuck",
          tone: "warn",
          text: stuck.length === 1 ? `Nudge ${who(stuck[0])}: new, hasn't made anything` : `Nudge ${stuck.length} new accounts that haven't made anything`,
          metric: `${stuck.length} of ${newAll.length} new`,
          href: "#roster-new-stuck",
          draft: usersDraft("new-stuck", stuck),
        },
    checkout.length > 0 && {
      id: "checkout",
      tone: "warn",
      text: checkout.length === 1 ? `Ask ${who(checkout[0])} what stopped their checkout` : `Ask the ${checkout.length} who started checkout what stopped them`,
      metric: `${checkout.length} unpaid`,
      href: "#roster-checkout-unfinished",
      draft: usersDraft("checkout", checkout),
    },
    noAi.length > 0 && {
      id: "new-no-ai",
      tone: "info",
      text: noAi.length === 1 ? `Help ${who(noAi[0])} connect an AI` : `Help ${noAi.length} new users connect an AI`,
      metric: `${noAi.length} of ${newAll.length} new`,
      href: "#roster-new-no-ai",
      draft: usersDraft("new-no-ai", noAi),
    },
    trialTodo.length > 0 && {
      id: "trial",
      tone: "info",
      text: trialTodo.length === 1 ? "Help your trial user build the habit" : `Help ${trialTodo.length} trial users build the habit`,
      metric: `${trialTodo.length} of ${o.trial} on trial`,
      href: "#roster-trial",
      draft: usersDraft("trial", trialTodo),
    },
  ];
}
