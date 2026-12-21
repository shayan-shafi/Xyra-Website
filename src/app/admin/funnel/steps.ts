// Funnel steps and "Do this" rules for /admin/funnel. Pure (type-only
// imports), so `npm test` checks them in node:test.
//
// One funnel: Visitors → Pressed start → [phone: Email sent → Opened on a
// laptop] → Account → Tour finished → First action → AI connected → Ran the
// import → Made it automatic → Paying.
// Post-signup steps follow the ACCOUNTS made in the window (to wherever they
// have got by now). Each step counts the people who reached that milestone, so
// a step can be larger than the one before it (skipping the tour doesn't block
// connecting an AI); the chart shows that honestly.

import type { Action } from "../_ui/ActionList";
import type { EmailDraft } from "../_ui/emailDraft";

/** What one account has reached. null = unknown until user_activation_v1 is live. */
export type AccountFlags = {
  createdAt: string;
  tourDone: boolean;
  tourSkipped: boolean | null;
  tourTimedOut: boolean | null;
  firstAction: boolean | null;
  ai: boolean;
  /** Their AI ran the import ("bring over what it knows"): memories came in marked as an import. */
  importRan?: boolean;
  /** Did the "make it automatic" step for an AI (said its rule is saved; app records from 2026-12-16). */
  autoSave?: boolean;
  paying: boolean;
  paywall: boolean;
  checkout: boolean;
  backD1: boolean | null;
  backD7: boolean | null;
  /** Who it is, for the "Draft email" hand-off. internal = team, test or hidden (never emailed). */
  email?: string | null;
  name?: string | null;
  internal?: boolean;
};

export type PathKey = "all" | "phone" | "laptop";

export type PathStep = {
  key: string;
  label: string;
  /** null = not tracked yet (pending). */
  n: number | null;
  pending?: boolean;
  /** Short text for a pending row; defaults to "not live yet". */
  pendingLabel?: string;
  info?: string;
};

/** A side metric shown under the funnel as a share of its own base (usually accounts). */
export type SideStep = { key: string; label: string; n: number | null; of: number; pending?: boolean; pendingLabel?: string; info?: string };

export type PathFunnel = { steps: PathStep[]; side: SideStep[] };

export const PENDING_NOTE = "starts when tracking goes live";

const DAY = 86_400_000;

/** The post-signup steps for one cohort of accounts, appended to the site steps. */
export function buildPath(site: PathStep[], cohort: AccountFlags[], live: boolean, nowMs: number = Date.now()): PathFunnel {
  const n = (pred: (a: AccountFlags) => boolean | null) => cohort.filter((a) => pred(a) === true).length;
  const skipped = n((a) => a.tourSkipped);
  const timedOut = n((a) => a.tourTimedOut);
  const matured = (days: number) => cohort.filter((a) => nowMs - Date.parse(a.createdAt) >= days * DAY);
  const d1 = matured(1);
  const d7 = matured(7);

  const steps: PathStep[] = [
    ...site,
    {
      key: "tour",
      label: "Tour finished",
      n: n((a) => a.tourDone),
      info: live
        ? `${skipped} skipped · ${timedOut} timed out. Skipping doesn't block the next steps.`
        : `Tour skipped/timed out ${PENDING_NOTE}.`,
    },
    live
      ? { key: "first_action", label: "First action", n: n((a) => a.firstAction), info: "Made a board, memory or note, chatted, set a reminder or connected something." }
      : { key: "first_action", label: "First action", n: null, pending: true, info: `First action ${PENDING_NOTE}.` },
    { key: "ai", label: "AI connected", n: n((a) => a.ai), info: "Connected Claude, ChatGPT, Gemini, Cursor… (activated)." },
    {
      key: "import",
      label: "Ran the import",
      n: n((a) => a.importRan === true),
      info: "Their AI actually ran \"bring over what it knows\": memories came in marked as an import. Pressing the button alone doesn't count.",
    },
    {
      key: "auto",
      label: "Made it automatic",
      n: n((a) => a.autoSave === true),
      info: "Did the app's \"make it automatic\" step AND their AI has saved to xyra since, outside an import: proof the rule works, not just their word. Can lag until they next use that AI. The app records this from Dec 16; accounts that connected before then can't show it.",
    },
    { key: "paying", label: "Paying", n: n((a) => a.paying), info: "An active paid subscription now." },
  ];

  const side: SideStep[] = [
    live
      ? { key: "skipped", label: "Skipped the tour", n: skipped + timedOut, of: cohort.length, info: `${skipped} skipped, ${timedOut} timed out` }
      : { key: "skipped", label: "Skipped the tour", n: null, of: cohort.length, pending: true },
    { key: "paywall", label: "Saw the paywall", n: n((a) => a.paywall), of: cohort.length },
    { key: "checkout", label: "Started checkout", n: n((a) => a.checkout), of: cohort.length },
    live
      ? { key: "d1", label: "Back on day 1", n: d1.filter((a) => a.backD1).length, of: d1.length, info: "Of accounts at least a day old" }
      : { key: "d1", label: "Back on day 1", n: null, of: d1.length, pending: true },
    live
      ? { key: "d7", label: "Back in week 1", n: d7.filter((a) => a.backD7).length, of: d7.length, info: "Of accounts at least 7 days old" }
      : { key: "d7", label: "Back in week 1", n: null, of: d7.length, pending: true },
  ];
  return { steps, side };
}

/**
 * The biggest loss in PEOPLE between consecutive tracked steps, counting
 * only steps at index ≥ `from` (2 = skip Visitors → Pressed start, which is
 * always the biggest and is Analytics' job).
 * Pending steps are skipped over: the next real step compares with the last
 * real one.
 */
export type Drop = { index: number; lost: number; fromKey: string; toKey: string };

export function biggestDrop(steps: PathStep[], from = 2): Drop | null {
  let best: Drop | null = null;
  let prevN: number | null = null;
  let prevKey = "";
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    if (s.pending || s.n == null) continue;
    if (prevN != null && i >= from) {
      const lost = prevN - s.n;
      if (lost > 0 && (best == null || lost > best.lost)) best = { index: i, lost, fromKey: prevKey, toKey: s.key };
    }
    prevN = s.n;
    prevKey = s.key;
  }
  return best;
}

const int = (n: number) => Math.round(n).toLocaleString("en-US");

/** One imperative per step transition. */
export function dropText(fromKey: string, toKey: string, lost: number): string {
  const n = int(lost);
  switch (toKey) {
    case "start":
      return `Sharpen the landing: ${n} visitors never pressed Start`;
    case "email":
      return `Fix the phone email step: ${n} pressed Start, sent nothing`;
    case "laptop_open":
      return `Remind phone sign-ups: ${n} emails never opened on a laptop`;
    case "account":
      return fromKey === "laptop_open" ? `Fix laptop sign-up: ${n} opened the link, no account` : `Fix sign-up: ${n} pressed Start but made no account`;
    case "tour":
      return `Fix the tour: ${n} new accounts didn't finish it`;
    case "first_action":
      return `Get ${n} new accounts to their first action`;
    case "ai":
      return `Push AI connect: ${n} accounts never connected an AI`;
    case "import":
      return `Get ${n} accounts to run the import`;
    case "auto":
      return `Get ${n} accounts to make their AI automatic`;
    case "paying":
      return `Convert activated accounts: ${n} haven't paid`;
    default:
      return `Fix ${fromKey} → ${toKey}: lost ${n} people`;
  }
}

/** The path with every step from Account on marked pending (app database not connected). */
export function siteOnly(p: PathFunnel): PathFunnel {
  const at = p.steps.findIndex((s) => s.key === "account");
  if (at < 0) return p;
  return {
    steps: p.steps.map((s, i) => (i < at ? s : { ...s, n: null, pending: true, pendingLabel: "no app DB", info: "Needs the app database (APP_SUPABASE_SERVICE_ROLE_KEY)." })),
    side: p.side.map((s) => ({ ...s, n: null, pending: true, pendingLabel: "no app DB" })),
  };
}

export type CreativeStat = { key: string; visitors: number; accounts: number; untagged: boolean };

export const FUNNEL_RULES = {
  dropMin: 3,
  dropBad: 10,
  noAiMinAccounts: 3,
  noAiAfterHours: 24,
  creativeMinVisits: 50,
} as const;

/** "Draft email" for the no-AI nudge: the accounts with an email, team / test / hidden left out. */
export function funnelDraft(accounts: AccountFlags[]): EmailDraft | undefined {
  const seen = new Set<string>();
  const recipients: EmailDraft["recipients"] = [];
  for (const a of accounts) {
    const email = a.email?.trim() ?? "";
    const k = email.toLowerCase();
    if (a.internal || !k.includes("@") || seen.has(k)) continue;
    seen.add(k);
    recipients.push({ name: a.name ?? null, email });
  }
  return recipients.length ? { playbook: "new-no-ai", recipients } : undefined;
}

export function funnelActions(input: {
  /** All, then phone and laptop: the biggest drop across them is the one named. */
  paths: PathFunnel[];
  cohort: AccountFlags[];
  creatives: CreativeStat[];
  appConnected: boolean;
  nowMs?: number;
}): Action[] {
  const now = input.nowMs ?? Date.now();
  const out: Action[] = [];

  // 1. The biggest drop after the landing page. Without the app database the
  // account steps are unknown (not 0), so only site steps count.
  const drop = input.paths
    .map((p) => biggestDrop(input.appConnected ? p.steps : siteOnly(p).steps))
    .reduce<Drop | null>((best, d) => (d && (!best || d.lost > best.lost) ? d : best), null);
  if (drop && drop.lost >= FUNNEL_RULES.dropMin) {
    out.push({
      id: "drop",
      tone: drop.lost >= FUNNEL_RULES.dropBad ? "bad" : "warn",
      priority: drop.lost >= FUNNEL_RULES.dropBad ? 0 : 1,
      text: dropText(drop.fromKey, drop.toKey, drop.lost),
      metric: `−${int(drop.lost)}`,
      href: "#funnel",
    });
  }

  // 2. New accounts past their first day with no AI connected.
  if (input.appConnected) {
    const old = input.cohort.filter((a) => now - Date.parse(a.createdAt) >= FUNNEL_RULES.noAiAfterHours * 3_600_000);
    const noAi = old.filter((a) => !a.ai);
    if (noAi.length >= FUNNEL_RULES.noAiMinAccounts) {
      out.push({
        id: "no-ai",
        tone: "warn",
        priority: 2,
        text: `Nudge ${int(noAi.length)} new accounts with no AI connected`,
        metric: `${int(noAi.length)} of ${int(old.length)}`,
        href: "#latest",
        draft: funnelDraft(noAi),
      });
    }
  }

  // 3. A tagged creative with real traffic and nobody signing up.
  const dud = !input.appConnected ? undefined : input.creatives
    .filter((c) => !c.untagged && c.visitors >= FUNNEL_RULES.creativeMinVisits && c.accounts === 0)
    .sort((a, b) => b.visitors - a.visitors)[0];
  if (dud) {
    out.push({
      id: "creative",
      tone: "warn",
      priority: 3,
      text: `Rework creative '${dud.key}': ${int(dud.visitors)} visits, 0 accounts`,
      metric: `${int(dud.visitors)} → 0`,
      href: "#creatives",
    });
  }

  // 4. People see the paywall and nobody starts checkout.
  const paywall = input.cohort.filter((a) => a.paywall).length;
  const checkout = input.cohort.filter((a) => a.checkout).length;
  if (paywall > 0 && checkout === 0) {
    out.push({
      id: "paywall",
      tone: "warn",
      priority: 4,
      text: `Check pricing copy: ${int(paywall)} saw the paywall, 0 checkouts`,
      metric: `${int(paywall)} → 0`,
      href: "#funnel",
    });
  }
  return out;
}
