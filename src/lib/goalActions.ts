// "Do this", by goal: for every goals-scorecard KPI (src/lib/scorecard.ts), the
// few things most likely to move it, each tied to a number from our own data
// and a link to where you act. Replaces the one mixed top-3 list on Analytics.
// Pure (relative imports only), so `npm test` checks it in node:test.
//
// Every goal gets a list even when no data rule fires: a goal that's behind
// with nothing running gets "log an experiment for it", so no KPI sits behind
// target without an owner. A goal at or past its target says so and stays quiet.

import type { Action } from "../app/admin/_ui/ActionList";
import type { AccountFlags } from "../app/admin/funnel/steps";
import type { DropoffStopKey } from "../app/admin/funnel/data";
import { funnelDraft } from "../app/admin/funnel/steps.ts";
import { fmtScore, type ScoreKey, type ScoreKind, type ScoreStatus } from "./scorecard.ts";

export type GoalRowInput = {
  key: ScoreKey;
  metric: string;
  sub?: boolean;
  kind: ScoreKind;
  target: number;
  currentValue: number | null;
  current: { n: number; of: number | null } | null;
  status: ScoreStatus;
};

/** Site rules already on Analytics, routed to the goal they serve (lib: analytics/rules.ts). */
export type SiteAction = Action;

export type GoalInputs = {
  today: string;
  start: string;
  endExclusive: string;
  reportOn: string;
  rows: GoalRowInput[];
  /** Analytics' own rules for the range on screen (bounce, sources…), by id. */
  siteActions: SiteAction[];
  /** From the Funnel loader for the scorecard period. null = not readable. */
  funnel: {
    appConnected: boolean;
    stops: { key: DropoffStopKey; n: number; phone: number; laptop: number }[];
    /** Sign-up page refusals, "4 weak password · 1 email taken". */
    refusedNote: string | null;
    phone: { pressed: number; emailSent: number; laptopOpened: number; accounts: number };
    cohort: AccountFlags[];
    ai: { connected: number; importLanded: number; pressedImportOnly: number; openedRule: number; saidSaved: number; savedSince: number };
  } | null;
  /** Goals with an experiment running (not measured, not stopped) in the experiment log. */
  goalsWithExperiment: ScoreKey[];
  /** When the typed-in outreach count was last updated. */
  outreachUpdatedAt: string | null;
  nowMs?: number;
};

export type GoalGroup = {
  key: ScoreKey;
  metric: string;
  sub: boolean;
  status: ScoreStatus;
  /** "3.1% → 10%" */
  line: string;
  actions: Action[];
};

export const GOAL_RULES = {
  /** A drop-off reason worth naming. */
  stopMin: 2,
  /** Accounts this old with no AI get the nudge email. */
  noAiAfterHours: 24,
  noAiMin: 2,
  /** People stuck at one AI-setup step worth naming. */
  setupMin: 2,
  /** Days before a typed-in count is called stale. */
  staleDays: 3,
  /** Most items per goal. */
  perGoal: 3,
} as const;

const int = (n: number) => Math.round(n).toLocaleString("en-US");
const of = (n: number, d: number) => `${int(n)} of ${int(d)}`;

/** Analytics rule id → the goal it serves. Ids not listed (traffic, untagged accounts) aren't about a goal. */
const SITE_RULE_GOAL: Record<string, ScoreKey> = {
  bounce: "site_conversion",
  scroll: "site_conversion",
  "source-zero": "site_conversion",
  "paid-zero": "site_conversion",
  "double-down": "site_conversion",
  "cta-gap": "signup",
};

/** The fix for each place people stop between Start and an account. */
const STOP_FIX: Record<DropoffStopKey, (n: number) => string> = {
  phone_no_send: (n) => `Shorten the phone box: ${int(n)} closed it without sending the laptop link`,
  phone_link_unused: (n) => `Rewrite the laptop-link email: ${int(n)} got it and never opened it`,
  laptop_never_arrived: (n) => `Check Start → sign-up loads: ${int(n)} never reached the page`,
  page_idle: (n) => `Simplify the sign-up page: ${int(n)} saw it and left untouched`,
  typed_no_press: (n) => `Make the create button obvious: ${int(n)} typed, then left`,
  pressed_no_finish: (n) => `Check Google sign-in: ${int(n)} pressed it and didn't finish`,
  error: (n) => `Fix sign-up errors: ${int(n)} hit one and gave up`,
};
const PHONE_STOPS = new Set<DropoffStopKey>(["phone_no_send", "phone_link_unused"]);
const DROPOFF_HREF = "/admin/funnel#start-no-account";

const behind = (s: ScoreStatus) => s === "behind" || s === "missed";

function stopActions(stops: NonNullable<GoalInputs["funnel"]>["stops"], device: "all" | "phone" | "laptop", refusedNote: string | null): Action[] {
  const count = (s: (typeof stops)[number]) => (device === "all" ? s.n : s[device]);
  return stops
    .filter((s) => device !== "laptop" || !PHONE_STOPS.has(s.key))
    .map((s) => ({ s, n: count(s) }))
    .filter((x) => x.n >= GOAL_RULES.stopMin)
    .sort((a, b) => b.n - a.n)
    .slice(0, 2)
    .map(({ s, n }, i): Action => ({
      id: `stop-${device}-${s.key}`,
      tone: i === 0 ? "bad" : "warn",
      priority: i,
      text: STOP_FIX[s.key](n),
      metric: s.key === "error" && refusedNote ? refusedNote : `${int(n)} lost`,
      href: DROPOFF_HREF,
    }));
}

function rulesFor(row: GoalRowInput, d: GoalInputs): Action[] {
  const f = d.funnel;
  const now = d.nowMs ?? Date.now();
  const out: Action[] = [];

  switch (row.key) {
    case "site_conversion":
      out.push(...d.siteActions.filter((a) => SITE_RULE_GOAL[a.id] === "site_conversion"));
      break;

    case "outreach": {
      const done = row.currentValue ?? 0;
      const daysLeft = Math.max(1, Math.round((Date.parse(`${d.endExclusive}T12:00:00Z`) - Date.parse(`${d.today}T12:00:00Z`)) / 86_400_000));
      const left = row.target - done;
      if (left > 0 && d.today >= d.start) {
        out.push({
          id: "outreach-pace",
          tone: row.status === "behind" ? "bad" : "info",
          priority: 0,
          text: `Contact ${int(Math.ceil(left / daysLeft))} people a day to reach ${int(row.target)} by ${shortDay(d.reportOn)}`,
          metric: `${int(left)} to go`,
        });
      }
      const stale = !d.outreachUpdatedAt || now - Date.parse(d.outreachUpdatedAt) > GOAL_RULES.staleDays * 86_400_000;
      if (stale && d.today >= d.start) {
        out.push({ id: "outreach-stale", tone: "info", priority: 5, text: "Update the outreach count on Snapshot", metric: d.outreachUpdatedAt ? "3+ days old" : "never set", href: "/admin/snapshot" });
      }
      break;
    }

    case "signup": {
      if (f?.appConnected) {
        const web = d.rows.find((r) => r.key === "signup_web");
        const mob = d.rows.find((r) => r.key === "signup_mobile");
        if (web?.currentValue != null && mob?.currentValue != null && web.current?.of && mob.current?.of) {
          const worse = web.currentValue / web.target <= mob.currentValue / mob.target ? web : mob;
          out.push({
            id: "signup-device",
            tone: "warn",
            priority: 2,
            text: `${worse.key === "signup_web" ? "Laptop" : "Phone"} sign-up is the bigger gap: fix it first`,
            metric: `${fmtScore(worse.currentValue, "rate")} vs ${fmtScore(worse.target, "rate")}`,
            href: DROPOFF_HREF,
          });
        }
        const errors = f.stops.find((s) => s.key === "error");
        if (errors && errors.n >= GOAL_RULES.stopMin) out.push(...stopActions([errors], "all", f.refusedNote));
      }
      out.push(...d.siteActions.filter((a) => SITE_RULE_GOAL[a.id] === "signup"));
      break;
    }

    case "signup_web":
      if (f?.appConnected) out.push(...stopActions(f.stops.filter((s) => s.key !== "error"), "laptop", f.refusedNote));
      break;

    case "signup_mobile":
      if (f?.appConnected) {
        out.push(...stopActions(f.stops.filter((s) => s.key !== "error"), "phone", f.refusedNote));
        const p = f.phone;
        if (p.emailSent >= GOAL_RULES.stopMin && p.laptopOpened < p.emailSent / 2) {
          out.push({
            id: "phone-laptop-open",
            tone: "warn",
            priority: 2,
            text: "Make the laptop-link email easier to act on later",
            metric: `${of(p.laptopOpened, p.emailSent)} opened`,
            href: DROPOFF_HREF,
          });
        }
      }
      break;

    case "ai_connected":
      if (f?.appConnected) {
        const old = f.cohort.filter((a) => now - Date.parse(a.createdAt) >= GOAL_RULES.noAiAfterHours * 3_600_000);
        const noAi = old.filter((a) => !a.ai);
        if (noAi.length >= GOAL_RULES.noAiMin) {
          out.push({
            id: "ai-nudge",
            tone: "bad",
            priority: 0,
            text: `Email the ${int(noAi.length)} accounts with no AI after a day`,
            metric: of(noAi.length, old.length),
            href: "/admin/funnel#latest",
            draft: funnelDraft(noAi),
          });
        }
        const skippedNoAi = f.cohort.filter((a) => a.tourSkipped === true && !a.ai).length;
        if (skippedNoAi >= GOAL_RULES.noAiMin) {
          out.push({
            id: "ai-tour-skip",
            tone: "warn",
            priority: 1,
            text: `Ask to connect even when the tour is skipped: ${int(skippedNoAi)} skipped, no AI`,
            metric: `${int(skippedNoAi)} skipped`,
            href: "/admin/funnel",
          });
        }
      }
      break;

    case "skill":
      if (f?.appConnected && f.ai.connected > 0) {
        const neverOpened = f.ai.connected - f.ai.openedRule;
        const openedNotSaved = f.ai.openedRule - f.ai.saidSaved;
        const saidNoSave = f.ai.saidSaved - f.ai.savedSince;
        if (neverOpened >= GOAL_RULES.setupMin) {
          out.push({ id: "skill-open", tone: "bad", priority: 0, text: "Show the save-on-its-own step right after they connect", metric: `${of(neverOpened, f.ai.connected)} never opened it`, href: "/admin/funnel" });
        }
        if (openedNotSaved >= GOAL_RULES.setupMin) {
          out.push({ id: "skill-finish", tone: "warn", priority: 1, text: "Cut the paste step down: people open it and don't finish", metric: `${int(openedNotSaved)} stopped there`, href: "/admin/funnel" });
        }
        if (saidNoSave >= GOAL_RULES.setupMin) {
          out.push({ id: "skill-silent", tone: "warn", priority: 2, text: "Check the rule text: their AI still isn't saving on its own", metric: `${of(saidNoSave, f.ai.saidSaved)} silent`, href: "/admin/funnel" });
        }
      }
      break;

    case "import":
      if (f?.appConnected && f.ai.connected > 0) {
        if (f.ai.pressedImportOnly >= GOAL_RULES.setupMin) {
          out.push({ id: "import-broken", tone: "bad", priority: 0, text: "Check the import prompt: they pressed it, nothing arrived", metric: `${int(f.ai.pressedImportOnly)} empty`, href: "/admin/funnel" });
        }
        const none = f.ai.connected - f.ai.importLanded - f.ai.pressedImportOnly;
        if (none >= GOAL_RULES.setupMin) {
          out.push({ id: "import-offer", tone: "warn", priority: 1, text: "Offer the import the moment an AI connects", metric: `${of(none, f.ai.connected)} never tried`, href: "/admin/funnel" });
        }
      }
      break;
  }
  return out;
}

function shortDay(day: string): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** One group per scorecard row, in scorecard order. */
export function goalActions(d: GoalInputs): GoalGroup[] {
  return d.rows.map((row) => {
    const line = `${fmtScore(row.currentValue, row.kind)} → ${fmtScore(row.target, row.kind)}`;
    const base = { key: row.key, metric: row.metric, sub: !!row.sub, status: row.status, line };
    if (row.status === "on_track" || row.status === "hit") return { ...base, actions: [] };

    const actions = rulesFor(row, d);
    if (behind(row.status) && !d.goalsWithExperiment.includes(row.key) && d.today < d.reportOn) {
      actions.push({
        id: `experiment-${row.key}`,
        tone: "info",
        priority: 9,
        text: `Nothing is being tried for ${row.metric.toLowerCase()}: log an experiment`,
        metric: "0 running",
        href: `/admin/experiments?goal=${row.key}`,
      });
    }
    const sorted = actions
      .sort((a, b) => (a.priority ?? 5) - (b.priority ?? 5))
      .filter((a, i, all) => all.findIndex((x) => x.id === a.id) === i)
      .slice(0, GOAL_RULES.perGoal);
    return { ...base, actions: sorted };
  });
}

/** Analytics rules that serve no goal (shown under the goals, not dropped). */
export function otherSiteActions(siteActions: SiteAction[]): SiteAction[] {
  return siteActions.filter((a) => !SITE_RULE_GOAL[a.id]);
}

