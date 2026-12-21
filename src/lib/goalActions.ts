// "Do this", by goal: for every goals-scorecard KPI (src/lib/scorecard.ts), the
// few things most likely to move it, each tied to a number from our own data
// and a link to where you act. Replaces the one mixed top-3 list on Analytics.
// Pure (relative imports only), so `npm test` checks it in node:test.
//
// The rules read the date range picked on Analytics (the data you're looking
// at), so every goal has something to act on before the scorecard starts and
// between check-ins. Status and "now" are the scorecard's once it has started;
// before that, the range's own number against the target (`preview`).
//
// Every goal behind target gets, besides its data rules, the size of the gap
// in people ("12 more of 54 need to finish sign-up") and, when nothing is being
// tried for it, "log an experiment". A goal at or past its target stays quiet.

import type { Action } from "../app/admin/_ui/ActionList";
import type { AccountFlags } from "../app/admin/funnel/steps";
import type { DropoffStopKey, OriginRow } from "../app/admin/funnel/data";
import type { OutreachTotals } from "./growthActivityShared";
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
  /** The Analytics range the rules read ("Last 30 days"). */
  rangeLabel?: string;
  /** The scorecard hasn't started: "now" and status come from the range. */
  preview?: boolean;
  start: string;
  endExclusive: string;
  reportOn: string;
  rows: GoalRowInput[];
  /** Analytics' own rules for the range on screen (bounce, sources…), by id. */
  siteActions: SiteAction[];
  /** From the Funnel loader for the Analytics range. null = not readable. */
  funnel: {
    appConnected: boolean;
    stops: { key: DropoffStopKey; n: number; phone: number; laptop: number }[];
    /** Sign-up page refusals, "4 weak password · 1 email taken". */
    refusedNote: string | null;
    phone: { pressed: number; emailSent: number; laptopOpened: number; accounts: number };
    cohort: AccountFlags[];
    /** Funnel autoSave (new accounts since the app started recording setup): connected, then each setup step reached. */
    ai: { connected: number; importPressed: number; importRan: number; opened: number; said: number; working: number };
    /** Visitors and Start presses by device. */
    devices?: { phone: { visitors: number; start: number }; laptop: { visitors: number; start: number } };
    /** Accounts and AI connections by where the account came from. */
    byOrigin?: OriginRow[];
  } | null;
  /** Activity log for the range: sent / replies / signups, cold vs warm and per channel. null = not set up. */
  outreach?: OutreachTotals | null;
  /** Goals with an experiment running (not measured, not stopped) in the experiment log. */
  goalsWithExperiment: ScoreKey[];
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
  /** People stuck at one AI-setup step worth naming (early on, one person is worth a look). */
  setupMin: 1,
  /** Most items per goal. */
  perGoal: 3,
  /** Visitors per device before comparing their Start rates. */
  deviceMinVisitors: 30,
  /** Accounts per origin before comparing their AI rates. */
  originMinAccounts: 5,
  /** Messages per audience / channel before comparing them. */
  outreachMinSent: 5,
} as const;

const int = (n: number) => Math.round(n).toLocaleString("en-US");
const pctOf = (r: number) => `${Math.round(r * 100)}%`;
const CHANNEL_NAME: Record<string, string> = { instagram: "Instagram", x: "X", tiktok: "TikTok", linkedin: "LinkedIn", email: "email", reddit: "Reddit" };
const ORIGIN_NAME: Record<string, string> = { site: "the site", handoff: "phone links", invite: "invites", unknown: "the app directly" };

/** The gap in people, per rate goal: "12 more of the 54 who pressed Start …". */
const GAP: Partial<Record<ScoreKey, (need: number, of: number, target: string) => string>> = {
  site_conversion: (n, o, t) => `To hit ${t}: ${int(n)} more of ${int(o)} visitors need to press Start`,
  signup: (n, o, t) => `To hit ${t}: ${int(n)} more of the ${int(o)} who pressed Start need to finish`,
  signup_web: (n, o, t) => `To hit ${t}: ${int(n)} more of ${int(o)} laptop Start presses need an account`,
  signup_mobile: (n, o, t) => `To hit ${t}: ${int(n)} more of ${int(o)} phone Start presses need an account`,
  ai_connected: (n, o, t) => `To hit ${t}: ${int(n)} more of ${int(o)} new accounts need to connect an AI`,
  skill: (n, o, t) => `To hit ${t}: ${int(n)} more of ${int(o)} connected people need it saving on its own`,
  import: (n, o, t) => `To hit ${t}: ${int(n)} more of ${int(o)} connected people need to run the import`,
};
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
const STOP_FIX: Partial<Record<DropoffStopKey, (n: number) => string>> = {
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
const AUTO_HREF = "/admin/funnel#auto-save";

const behind = (s: ScoreStatus) => s === "behind" || s === "missed";

function stopActions(stops: NonNullable<GoalInputs["funnel"]>["stops"], device: "all" | "phone" | "laptop", refusedNote: string | null): Action[] {
  const count = (s: (typeof stops)[number]) => (device === "all" ? s.n : s[device]);
  return stops
    .filter((s) => !!STOP_FIX[s.key] && (device !== "laptop" || !PHONE_STOPS.has(s.key)))
    .map((s) => ({ s, n: count(s) }))
    .filter((x) => x.n >= GOAL_RULES.stopMin)
    .sort((a, b) => b.n - a.n)
    .slice(0, 2)
    .map(({ s, n }, i): Action => ({
      id: `stop-${device}-${s.key}`,
      tone: i === 0 ? "bad" : "warn",
      priority: i,
      text: STOP_FIX[s.key]!(n),
      metric: s.key === "error" && refusedNote ? refusedNote : `${int(n)} lost`,
      href: DROPOFF_HREF,
    }));
}

function rulesFor(row: GoalRowInput, d: GoalInputs): Action[] {
  const f = d.funnel;
  const now = d.nowMs ?? Date.now();
  const out: Action[] = [];

  switch (row.key) {
    case "site_conversion": {
      out.push(...d.siteActions.filter((a) => SITE_RULE_GOAL[a.id] === "site_conversion"));
      const dv = f?.devices;
      if (dv && dv.phone.visitors >= GOAL_RULES.deviceMinVisitors && dv.laptop.visitors >= GOAL_RULES.deviceMinVisitors) {
        const ph = dv.phone.start / dv.phone.visitors;
        const lp = dv.laptop.start / dv.laptop.visitors;
        const worse = ph <= lp ? "phone" : "laptop";
        const [w, b] = worse === "phone" ? [ph, lp] : [lp, ph];
        if (w < b * 0.75) {
          out.push({
            id: "site-device",
            tone: "warn",
            priority: 2,
            text: `Fix the ${worse} first screen: ${worse} visitors press Start far less`,
            metric: `${pctOf(w)} vs ${pctOf(b)}`,
            href: "#site",
          });
        }
      }
      break;
    }

    case "outreach": {
      const done = row.currentValue ?? 0;
      // Before the scorecard starts, the pace counts from its first day; the count so far is the scorecard's (0 until then).
      const from = d.today < d.start ? d.start : d.today;
      const daysLeft = Math.max(1, Math.round((Date.parse(`${d.endExclusive}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000));
      const left = row.target - done;
      if (left > 0) {
        out.push({
          id: "outreach-pace",
          tone: row.status === "behind" ? "bad" : "info",
          priority: 0,
          text: `Contact ${int(Math.ceil(left / daysLeft))} people a day to reach ${int(row.target)} by ${shortDay(d.reportOn)}`,
          metric: `${int(left)} to go`,
          href: "/admin/activity",
        });
      }
      if (row.currentValue == null) {
        out.push({ id: "outreach-log", tone: "info", priority: 5, text: "Log DMs and emails sent in the activity log", metric: "none logged", href: "/admin/activity" });
      }
      const o = d.outreach;
      if (o) {
        const sum = (c: { sent: number; replies: number; signups: number }[]) => c.reduce((t, x) => ({ sent: t.sent + x.sent, replies: t.replies + x.replies, signups: t.signups + x.signups }), { sent: 0, replies: 0, signups: 0 });
        const by = o.cold.signups + o.warm.signups > 0 ? "signups" : "replies";
        const rateOf = (c: { sent: number; replies: number; signups: number }) => (c.sent ? c[by] / c.sent : 0);
        if (o.cold.sent >= GOAL_RULES.outreachMinSent && o.warm.sent >= GOAL_RULES.outreachMinSent) {
          const cr = rateOf(o.cold), wr = rateOf(o.warm);
          out.push({
            id: "outreach-audience",
            tone: "good",
            priority: 2,
            text: wr >= cr ? `Work the warm list first: warm contacts give more ${by}` : `Cold is working: keep finding new people to message`,
            metric: `${pctOf(wr)} warm vs ${pctOf(cr)} cold`,
            href: "/admin/activity",
          });
        }
        const channels = Object.entries(o.byChannel)
          .filter(([ch]) => ch !== "other")
          .map(([ch, v]) => ({ ch, ...sum(v ? [v.cold, v.warm, v.unknown] : []) }))
          .filter((c) => c.sent >= GOAL_RULES.outreachMinSent);
        if (channels.length >= 2) {
          const best = [...channels].sort((a, b) => rateOf(b) - rateOf(a))[0];
          out.push({
            id: "outreach-channel",
            tone: "good",
            priority: 3,
            text: `Send more on ${CHANNEL_NAME[best.ch] ?? best.ch}: it gets the most ${by} per message`,
            metric: `${int(best[by])} of ${int(best.sent)}`,
            href: "/admin/activity",
          });
        }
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
      // Analytics' "pressed Start, no account" counts accounts its own way; with the Funnel's numbers here, it would contradict the gap line.
      if (!f?.appConnected) out.push(...d.siteActions.filter((a) => SITE_RULE_GOAL[a.id] === "signup"));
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
            text: `Email the ${int(noAi.length)} accounts${d.rangeLabel ? ` from ${d.rangeLabel.toLowerCase()}` : ""} with no AI after a day`,
            metric: `${of(noAi.length, old.length)} accounts`,
            href: "/admin/funnel#latest",
            draft: funnelDraft(noAi),
          });
        }
        const origins = (f.byOrigin ?? []).filter((o) => o.accounts >= GOAL_RULES.originMinAccounts);
        const all = (f.byOrigin ?? []).reduce((t, o) => ({ a: t.a + o.accounts, ai: t.ai + o.ai }), { a: 0, ai: 0 });
        if (origins.length >= 2 && all.a > 0) {
          const worst = [...origins].sort((x, y) => x.ai / x.accounts - y.ai / y.accounts)[0];
          if (worst.ai / worst.accounts < (all.ai / all.a) * 0.75) {
            out.push({
              id: "ai-origin",
              tone: "warn",
              priority: 2,
              text: `Fix connecting for accounts from ${ORIGIN_NAME[worst.origin]}: they lag the rest`,
              metric: `${pctOf(worst.ai / worst.accounts)} vs ${pctOf(all.ai / all.a)}`,
              href: "/admin/funnel",
            });
          }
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
        const neverOpened = f.ai.connected - f.ai.opened;
        const openedNotSaid = f.ai.opened - f.ai.said;
        const saidNotWorking = f.ai.said - f.ai.working;
        if (neverOpened >= GOAL_RULES.setupMin) {
          out.push({ id: "skill-open", tone: "bad", priority: 0, text: "Show \"make it automatic\" right after they connect", metric: `${of(neverOpened, f.ai.connected)} never opened it`, href: AUTO_HREF });
        }
        if (openedNotSaid >= GOAL_RULES.setupMin) {
          out.push({ id: "skill-finish", tone: "warn", priority: 1, text: "Cut the paste step down: people open it and don't finish", metric: `${int(openedNotSaid)} stopped there`, href: AUTO_HREF });
        }
        if (saidNotWorking >= GOAL_RULES.setupMin) {
          out.push({ id: "skill-silent", tone: "warn", priority: 2, text: "Check the rule text: their AI still isn't saving on its own", metric: `${of(saidNotWorking, f.ai.said)} silent`, href: AUTO_HREF });
        }
      }
      break;

    case "import":
      if (f?.appConnected && f.ai.connected > 0) {
        const pressedOnly = f.ai.importPressed - f.ai.importRan;
        if (pressedOnly >= GOAL_RULES.setupMin) {
          out.push({ id: "import-broken", tone: "bad", priority: 0, text: "Check the import prompt: they pressed it, nothing arrived", metric: `${int(pressedOnly)} empty`, href: AUTO_HREF });
        }
        const none = f.ai.connected - f.ai.importPressed;
        if (none >= GOAL_RULES.setupMin) {
          out.push({ id: "import-offer", tone: "warn", priority: 1, text: "Offer the import the moment an AI connects", metric: `${of(none, f.ai.connected)} never tried`, href: AUTO_HREF });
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
    const gap = GAP[row.key];
    if (gap && behind(row.status) && row.current?.of) {
      const need = Math.ceil((row.target / 100) * row.current.of) - row.current.n;
      if (need > 0) actions.push({ id: `gap-${row.key}`, tone: "info", priority: 8, text: gap(need, row.current.of, fmtScore(row.target, "rate")), metric: `${int(row.current.n)} of ${int(row.current.of)}` });
    }
    if (behind(row.status) && !d.goalsWithExperiment.includes(row.key) && d.today < d.reportOn) {
      actions.push({
        id: `experiment-${row.key}`,
        tone: "info",
        priority: 9,
        text: `Nothing is being tried for ${row.metric.replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase())}: log an experiment`,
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

