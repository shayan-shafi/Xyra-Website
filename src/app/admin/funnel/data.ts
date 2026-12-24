import { AI_SETUP_SINCE, aiSetupOf, type AgentWrite, type AiSetup } from "./aiSetup";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { INVITE_JOIN, extraStarts, startKind } from "@/lib/startPress";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { fetchAll, fetchAllParallel } from "@/lib/fetchAll";
import { cached } from "@/lib/ttlCache";
import type { ResolvedWindow } from "../analytics/data";
import { normalizeSource } from "@/lib/analyticsSource";
import { accountAttribution, type AccountAttribution } from "@/lib/classifySource";
import { fetchActivation, type ActivationRow } from "../analytics/activation";
import { previousWindow } from "../analytics/metrics";
import { accountSourceKey } from "../analytics/sources";
import { accountCode, codeFromEvent, withCode } from "@/lib/codeSource";
import { loadCodeOwners, loadCodesByUser } from "@/lib/codeRedemptions";
import { buildPath, type AccountFlags, type PathFunnel, type PathKey } from "./steps";
import { isExcluded, isHidden, isHiddenVisitor } from "@/lib/teamAccounts";
import { hiddenScope, loadHiddenPeople } from "@/lib/hiddenPeople";
import { normalizeTour } from "../users/activation";

// Data layer for /admin/funnel (Brain/01-xyra/funnel-optimization-plan.md, stage 2).
//
// One path, two databases:
//   site (xyra.dev Supabase)  analytics_events → handoff_requests
//   app  (app.xyra.dev)       auth.users (signup_attribution, firstrun_*) →
//                             agent_tokens → user_integrations → product_events
//                             (paywall_view, checkout_started, subscription_started)
//                             → subscriptions
// Nothing new is stored for this page: every step is a row that already exists.
//
// Cohort rule: site steps count events inside the window; app steps follow the
// ACCOUNTS CREATED inside the window, to wherever they have got by now.


export type Path = "phone" | "laptop" | "unknown";
// How the account was made. "unknown" = not through xyra.dev at all (phone
// app, typed app.xyra.dev): the same bucket Analytics calls "unknown", never
// "direct" (which in both tabs means a site visit with no source signal).
export type Source = "handoff" | "site" | "invite" | "unknown";

/** One funnel row. `ofFirst` rows sit beside the path (shown as a share of the first step, not of the row above). */
export type Step = { label: string; n: number; note?: string; ofFirst?: boolean };

export type CreativeRow = {
  key: string; // utm_content, or "(no ad tags) · <source>" (same key for visitors, emails and accounts)
  source: string | null;
  campaign: string | null;
  visitors: number;
  ctaClicks: number;
  emails: number;
  accounts: number;
  activated: number;
  paid: number;
};

export type RecentAccount = {
  id: string;
  email: string;
  createdAt: string;
  source: Source;
  // Source key from the shared model, the same one Analytics shows ("x",
  // "search · google", "direct", "unknown").
  sourceKey: string;
  // For "unknown" accounts: what the app stored instead (a best guess).
  unknownReason: string | null;
  creative: string | null;
  reached: string; // furthest step
  internal: boolean;
  flags: AccountFlags;
  setup: AiSetup;
  // The activation view's row, when it is live.
  activation: Pick<
    ActivationRow,
    | "tour_outcome"
    | "tour_last_step"
    | "first_action_kind"
    | "first_action_at"
    | "time_to_first_action_s"
    | "first_ai_connected_app"
    | "first_ai_connected_at"
    | "active_days_7d"
    | "boards_7d"
    | "memories_7d"
    | "last_seen_at"
    | "platform"
    | "signup_method"
  > | null;
};

export type OriginRow = { origin: Source; accounts: number; tour: number; ai: number; paying: number };

export type FunnelData = {
  window: ResolvedWindow;
  includeInternal: boolean;
  appConnected: boolean;
  deviceTaggedSince: string | null; // first event carrying metadata.device
  site: {
    visitors: { total: number; phone: number; desktop: number; untagged: number };
    phone: Step[];
    /** Signing up on the phone itself (app.xyra.dev/start). */
    phoneStart: Step[];
    laptop: Step[];
    /** app.xyra.dev/create-account, from the app's sign-up events (2026-12-13). */
    signup: Step[];
    /** Visitors the sign-up page showed already have an account. */
    existingUsers: number;
    ctaUntyped: number;
  };
  /** People who pressed Start but made no account, and where each stopped. */
  startDropoff: StartDropoff;
  app: Step[];
  /** After connecting an AI: did they finish setting it up (2026-12-16). */
  aiSetup: Step[];
  /** Connected an AI → made it automatic, for AIs connected since the app started recording it. */
  autoSave: AutoSave;
  totals: { accounts: number; activated: number; paying: number };
  bySource: Record<Source, number>;
  // "unknown" accounts by what the app stored (phone app, web sign-in…).
  unknownBreakdown: { reason: string; count: number }[];
  unattributed: { siteAccounts: number; withoutAdTags: number };
  creatives: CreativeRow[];
  recent: RecentAccount[];
  // ── 2026-12 redesign ──
  // One funnel per path; post-signup steps follow that path's accounts.
  paths: Record<PathKey, PathFunnel>;
  // Every account in the window reduced to its milestones (no emails), for the "Do this" rules.
  cohort: AccountFlags[];
  byOrigin: OriginRow[];
  // Previous window of equal length (null for all time).
  prev: { visitors: number; accounts: number; activated: number } | null;
  // True once the app's user_activation_v1 view answers.
  activationLive: boolean;
  generatedAt: number;
};

// ── Pressed Start, no account (2026-12-21) ─────────────────────────────────
// Follows each new person from their Start press to an account, by visitor
// id: the sign-up page and the phone→laptop link both carry it (ft_vid). The
// sign-up page only records from SIGNUP_TRACKED_SINCE, so presses before that
// aren't counted here.
export const SIGNUP_TRACKED_SINCE = "2026-12-17T00:00:00.000Z";

export type DropoffStopKey = "before_tracking" | "phone_no_send" | "phone_link_unused" | "phone_never_arrived" | "laptop_never_arrived" | "page_idle" | "typed_no_press" | "pressed_no_finish" | "error";

export const DROPOFF_STOPS: { key: DropoffStopKey; label: string; hint: string }[] = [
  { key: "phone_no_send", label: "On a phone: closed the box without sending themselves the laptop link", hint: "Start on a phone opens a box asking for their email. They left it." },
  { key: "phone_never_arrived", label: "On a phone: pressed Start, the sign-up page never loaded", hint: "They were sent to sign up on the phone and it never saw them." },
  { key: "phone_link_unused", label: "On a phone: sent the laptop link, never opened it", hint: "The email went out; the sign-up page never saw them." },
  { key: "laptop_never_arrived", label: "On a laptop: never reached the sign-up page", hint: "They pressed Start but app.xyra.dev/create-account never loaded for them: closed the tab, slow load, or an ad blocker." },
  { key: "page_idle", label: "Saw the sign-up page, left without touching it", hint: "The page loaded; they didn't type or press anything." },
  { key: "typed_no_press", label: "Started typing, then left", hint: "Typed an email or password, never pressed Google or Create account." },
  { key: "pressed_no_finish", label: "Pressed Google or Create account, didn't finish", hint: "Most often Google: they left at Google's own screen." },
  { key: "error", label: "Got an error and gave up", hint: "The page refused them (weak password, bad email…) and they didn't try again successfully." },
  { key: "before_tracking", label: "Pressed Start before Dec 16: can't see where they stopped", hint: "The sign-up page only started recording on Dec 16, so for earlier presses we only know they made no account." },
];

export type StartDropoff = {
  since: string;
  /** New people (not existing users) who pressed Start in the period: the funnel's Pressed Start. */
  pressed: number;
  madeAccount: number;
  noAccount: number;
  /** Pressed Start but turned out to already have an account: left out above. */
  existing: number;
  /** Of madeAccount: accounts whose visit link was lost, matched to the closest earlier Start press. */
  matchedByTime: number;
  /** The same, split by the device of their first press (presses from before the phone/laptop split are in neither). */
  byDevice: { phone: { pressed: number; made: number }; laptop: { pressed: number; made: number } };
  stops: { key: DropoffStopKey; label: string; hint: string; n: number; phone: number; laptop: number }[];
  /** How this lines up with the main funnel's Pressed Start → Account (same period). */
  vsFunnel: {
    pressed: number;
    /** The funnel's Account step (every account in the period). */
    accounts: number;
    /** Accounts that didn't come from the site (app, invite code, typed URL): no Start press to match. */
    otherAccounts: number;
    /** Funnel presses before tracking began: not followed here. */
    pressedBefore: number;
    /** Funnel accounts not tied to a Start press counted here (pressed earlier, or no visit link). */
    accountsNotFollowed: number;
    /** Accounts counted here that the funnel files elsewhere (invite code, typed URL…). */
    accountsElsewhere: number;
  };
  /** Most recent people who left, newest first. Anonymous: no email exists yet. */
  recent: { visitor: string; at: string; device: "phone" | "laptop" | "unknown"; source: string; stop: DropoffStopKey; error: string | null }[];
};

// ── Connected an AI → made it automatic (2026-12-21) ───────────────────────
// A connected AI only saves when asked until its rule is pasted into its own
// settings ("make it automatic" in the app). Counted for accounts whose first
// AI connection is on or after AI_SETUP_SINCE, when the app started recording
// the step, so older connections don't drag the share down.
export type AutoSaveStage = "not_opened" | "opened" | "said" | "working";
export type ImportStage = "not_pressed" | "pressed" | "ran";

export type AutoSave = {
  since: string;
  /** Accounts made in the period, on or after `since`: the base of every share. */
  newAccounts: number;
  connected: number;
  /** Have at least one memory in their brain (by hand or from their AI; background tool syncs don't count). */
  hasMemory: number;
  /** Pressed "bring over what it knows". */
  importPressed: number;
  /** Their AI actually ran it: memories came in marked as an import. */
  importRan: number;
  opened: number;
  said: number;
  working: number;
  /** Newest connection first. */
  people: { id: string; email: string; name: string | null; internal: boolean; connectedAt: string; stage: AutoSaveStage; importStage: ImportStage; imported: number; memories: number; apps: string[] }[];
};

const SETUP_KEY = /^ai_setup_(claude|chatgpt|gemini|perplexity|grok|muse)$/;
/** AIs the person has started setting up in the app (any ai_setup_<app> key). */
function setupApps(meta: Record<string, unknown> | null | undefined): string[] {
  return Object.keys(meta ?? {}).map((k) => SETUP_KEY.exec(k)?.[1]).filter((a): a is string => !!a);
}

type EventRow = {
  visitor_id: string;
  event_name: string;
  utm_source: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  referrer: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

type HandoffRow = {
  visitor_id: string | null;
  first_referrer: string | null;
  created_at: string;
  opened_at: string | null;
  laptop_opened_at: string | null;
  claimed_at: string | null;
  first_utm_source: string | null;
  first_utm_campaign: string | null;
  first_utm_content: string | null;
  email: string | null; // only until claimed; read to leave hidden people out
  token: string | null;
};

type AuthUser = { id: string; email?: string; created_at: string; user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown> };
type Attribution = { src?: string; h?: string; utm_source?: string; utm_campaign?: string; utm_content?: string };

const inWindow = (iso: string, w: ResolvedWindow) =>
  (!w.startIso || iso >= w.startIso) && (!w.endIso || iso < w.endIso);

const NO_TAGS = "(no ad tags)";

// An untagged visit still says where it came from: the shared source model
// (src/lib/classifySource.ts: search engine, AI, social app, referral host,
// in-app browser…), so the key is "(no ad tags) · search · google" etc.
// Visitors, emails and accounts without a utm_content all use this same key.
function untaggedKey(source: string): string {
  return `${NO_TAGS} · ${source}`;
}

function eventSource(e: EventRow): string {
  return normalizeSource(e.utm_source, e.referrer, {
    clickIds: typeof e.metadata?.clid === "string" ? e.metadata.clid : null,
    inApp: typeof e.metadata?.inapp === "string" ? e.metadata.inapp : null,
  });
}

// The app's sign-up page (lib/signupEvents.ts in the app, 2026-12-13).
const SIGNUP_EVENTS = ["signup_view", "signup_existing", "signup_start", "signup_method", "signup_error", "signup_success", "signup_to_sign_in"];
/** app.xyra.dev/begin, the questions before sign-up: quiz_step's { step }, in order. */
const QUIZ: [string, string][] = [
  ["ai", "Question 1: which AI"],
  ["life", "Question 2: your life"],
  ["uses", "Question 3: what for"],
  ["repeat", "Question 4: re-explaining"],
  ["now", "Question 5: working on"],
  ["brain", "Saw their brain"],
];
/** app.xyra.dev/start on a phone (2026-12-22), in order. */
const PHONE_START: [string, string][] = [
  ["phone_ai_pick", "Picked an AI"],
  ["phone_ai_open", "Opened it to connect"],
  ["phone_ai_connected", "AI connected"],
  ["phone_import_open", "Opened the import chat"],
  ["phone_memories_landed", "Came back to memories in"],
  ["phone_email_sent", "Emailed for their computer"],
  ["phone_call_open", "Opened the free call page"],
  ["phone_brain_send", "Sent their brain to a computer"],
];

// `fromIso` may reach back before the window (the previous period, for deltas).
function siteEvents(w: ResolvedWindow, fromIso: string | null) {
  const db = supabaseAdmin!;
  // Ordered by id (unique), so pages can be read in parallel.
  return fetchAllParallel<EventRow>((from, to) => {
    let q = db
      .from("analytics_events")
      .select("visitor_id, event_name, utm_source, utm_campaign, utm_content, referrer, metadata, created_at")
      .in("event_name", ["pageview", "cta_click", "handoff_open", "handoff_success", INVITE_JOIN, ...SIGNUP_EVENTS, "quiz_step", ...PHONE_START.map(([e]) => e)]);
    if (fromIso) q = q.gte("created_at", fromIso);
    if (w.endIso) q = q.lt("created_at", w.endIso);
    return q.order("id", { ascending: true }).range(from, to);
  }, "funnel/analytics_events");
}

function handoffRows(w: ResolvedWindow) {
  const db = supabaseAdmin!;
  return fetchAll<HandoffRow>((from, to) => {
    let q = db
      .from("handoff_requests")
      .select("visitor_id, first_referrer, created_at, opened_at, laptop_opened_at, claimed_at, first_utm_source, first_utm_campaign, first_utm_content, email, token");
    if (w.startIso) q = q.gte("created_at", w.startIso);
    if (w.endIso) q = q.lt("created_at", w.endIso);
    return q.order("id", { ascending: true }).range(from, to);
  }, "funnel/handoff_requests");
}

async function authUsers(): Promise<AuthUser[]> {
  const app = supabaseAppAdmin!;
  const all: AuthUser[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await app.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      console.error("admin/funnel/listUsers:", error.message);
      break;
    }
    all.push(...(data.users as AuthUser[]));
    if (data.users.length < 1000) break;
  }
  return all;
}

const firstBy = <T extends { user_id: string; created_at: string }>(rows: T[], keep: (r: T) => boolean = () => true) => {
  const m = new Map<string, string>();
  for (const r of rows) {
    if (!keep(r)) continue;
    const prev = m.get(r.user_id);
    if (!prev || r.created_at < prev) m.set(r.user_id, r.created_at);
  }
  return m;
};

function sourceOf(u: AuthUser, codes: ReadonlyMap<string, string>): { source: Source; attr: Attribution; a: AccountAttribution; code: string | null } {
  const meta = u.user_metadata ?? {};
  // The code they came in with: on the sign-up link, or redeemed in the app (src/lib/codeSource.ts).
  const code = accountCode(meta, u.id, codes);
  const provider = typeof u.app_metadata?.provider === "string" ? u.app_metadata.provider : null;
  const a = accountAttribution(meta, provider);
  const attr = (meta.signup_attribution && typeof meta.signup_attribution === "object" ? meta.signup_attribution : {}) as Attribution;
  if (a.handoff) return { source: "handoff", attr, a, code };
  if (a.fromSite) return { source: "site", attr, a, code };
  if (code) return { source: "invite", attr, a, code };
  return { source: "unknown", attr, a, code };
}

// Read-only and fine a few minutes stale: each range is re-read at most every
// 3 minutes per server instance (generatedAt says when it was read).
const CACHE_MS = 3 * 60_000;

export async function fetchFunnelData(w: ResolvedWindow, includeInternal: boolean): Promise<FunnelData | null> {
  if (!supabaseAdmin) return null;
  const key = `funnel:${w.preset}:${w.startDateCT ?? ""}:${w.endDateCT ?? ""}:${includeInternal ? 1 : 0}`;
  return cached(key, CACHE_MS, () => readFunnelData(w, includeInternal));
}

async function readFunnelData(w: ResolvedWindow, includeInternal: boolean): Promise<FunnelData | null> {
  if (!supabaseAdmin) return null;

  const now = Date.now();
  const prevWin = previousWindow(w.startIso, w.endIso, now);
  const [allFetched, allHandoffs, activation, hiddenList, users] = await Promise.all([
    siteEvents(w, prevWin?.startIso ?? w.startIso),
    handoffRows(w),
    supabaseAppAdmin ? fetchActivation() : Promise.resolve(null),
    loadHiddenPeople(),
    supabaseAppAdmin ? authUsers() : Promise.resolve([] as AuthUser[]),
  ]);
  // Hidden people are in no step, even with "Show team" on: their accounts,
  // their visits (visitor ids joined through sign-up attribution and handoff
  // rows) and their phone-link requests are dropped here.
  // Whose code (a person's invite code → their first name), for "invite · CODE (Name)".
  const [hidden, codeOwners] = await Promise.all([
    hiddenScope(hiddenList, users, { visitors: true }),
    supabaseAppAdmin ? loadCodeOwners(users) : Promise.resolve(new Map<string, string>()),
  ]);
  const fetched = allFetched.filter((e) => !isHiddenVisitor(hidden, e.visitor_id));
  const handoffs = allHandoffs.filter(
    (h) => !isHiddenVisitor(hidden, h.visitor_id) && !isHidden(h.email, hidden) && !(h.token && hidden.handoffTokens.has(h.token)),
  );
  const events = fetched.filter((e) => inWindow(e.created_at, w));
  const view = activation?.view ?? null;

  // ── site ───────────────────────────────────────────────────────────────
  const visitorDevice = new Map<string, string>();
  const visitorCreative = new Map<string, { content: string; source: string | null; campaign: string | null }>();
  const visitorUntagged = new Map<string, string>(); // first referrer bucket, for visitors with no ad tags
  // Only real start presses count (src/lib/startPress.ts): not pricing, sign in…
  const ctaUntyped = new Set<string>(); // start presses from before the phone/laptop split (2026-11-15)
  const pageviewVisitors = new Set<string>();
  const ctaPhone = new Set<string>();
  const ctaLaptop = new Set<string>();
  const sheetOpened = new Set<string>();
  const emailSent = new Set<string>();
  // Sign-up page: who opened it, who turned out to have an account already
  // (signed in and sent on, pressed "sign in", their email was taken, or the
  // browser had been signed in before), and how far the rest got.
  const suView = new Set<string>();
  const suExisting = new Set<string>();
  const suStart = new Set<string>();
  const suMethod = new Map<string, string>(); // visitor → google | github | email (first pick)
  const suError = new Map<string, string>(); // visitor → error code (latest)
  const suSuccess = new Set<string>();
  const suLast = new Map<string, string>(); // visitor → their latest sign-up page event
  // Each visitor's first Start press in the period (events arrive by id ≈ time).
  const firstPress = new Map<string, { at: string; device: "phone" | "laptop" }>();
  const notePress = (v: string, at: string, device: "phone" | "laptop") => {
    const p = firstPress.get(v);
    if (!p || at < p.at) firstPress.set(v, { at, device });
  };
  let deviceTaggedSince: string | null = null;
  const phoneDirect = new Set<string>(); // pressed Start and signed up on the phone itself
  const quizSteps = new Map(QUIZ.map(([k]) => [k, new Set<string>()]));
  const phoneSteps = new Map(PHONE_START.map(([k]) => [k, new Set<string>()]));

  for (const e of events) {
    if (e.event_name === "quiz_step") quizSteps.get(String(e.metadata?.step ?? ""))?.add(e.visitor_id);
    phoneSteps.get(e.event_name)?.add(e.visitor_id);
    if (e.event_name === "cta_click" && e.metadata?.destination === "phone_signup") phoneDirect.add(e.visitor_id);
    const device = typeof e.metadata?.device === "string" ? e.metadata.device : null;
    if (device) {
      if (!visitorDevice.has(e.visitor_id)) visitorDevice.set(e.visitor_id, device);
      if (!deviceTaggedSince) deviceTaggedSince = e.created_at;
    }
    if (e.utm_content && !visitorCreative.has(e.visitor_id)) {
      visitorCreative.set(e.visitor_id, { content: e.utm_content, source: e.utm_source, campaign: e.utm_campaign });
    }
    if (!visitorUntagged.has(e.visitor_id)) visitorUntagged.set(e.visitor_id, withCode(eventSource(e), codeFromEvent(e), codeOwners));
    if (e.event_name === "pageview") pageviewVisitors.add(e.visitor_id);
    else if (e.event_name === "cta_click") {
      const k = startKind(e);
      if (k === "phone" || k === "laptop") notePress(e.visitor_id, e.created_at, k);
      if (k === "phone") ctaPhone.add(e.visitor_id);
      else if (k === "laptop") ctaLaptop.add(e.visitor_id);
      else if (k === "untyped") ctaUntyped.add(e.visitor_id);
    } else if (e.event_name === "handoff_open") sheetOpened.add(e.visitor_id);
    else if (e.event_name === "handoff_success") {
      emailSent.add(e.visitor_id);
      notePress(e.visitor_id, e.created_at, "phone");
    }
    else if (e.event_name.startsWith("signup_")) {
      const m = e.metadata ?? {};
      const v = e.visitor_id;
      if (!(suLast.get(v)! >= e.created_at)) suLast.set(v, e.created_at);
      if (e.event_name === "signup_view") {
        suView.add(v);
        if (m.signed_in_before === true) suExisting.add(v);
      } else if (e.event_name === "signup_existing" || e.event_name === "signup_to_sign_in") {
        suView.add(v);
        suExisting.add(v);
      } else if (e.event_name === "signup_start") suStart.add(v);
      else if (e.event_name === "signup_method") {
        if (!suMethod.has(v) && typeof m.method === "string") suMethod.set(v, m.method);
      } else if (e.event_name === "signup_error") {
        const code = typeof m.code === "string" ? m.code : "other";
        suError.set(v, code);
        if (code === "already_registered") suExisting.add(v);
      } else if (e.event_name === "signup_success") suSuccess.add(v);
    }
  }
  // Sending yourself the laptop link (e.g. from an /invite or /x page, with no
  // start press) is a phone start, so Phone + Laptop add up to All.
  emailSent.forEach((v) => { if (!ctaLaptop.has(v)) ctaPhone.add(v); });
  // The invite page's Join button, and Do Not Track visitors the sign-up page
  // saw coming from the site (lib/startPress extraStarts): Starts too.
  extraStarts(events).forEach((p, v) => {
    if (ctaPhone.has(v) || ctaLaptop.has(v) || ctaUntyped.has(v)) return;
    (p.device === "phone" ? ctaPhone : ctaLaptop).add(v);
    notePress(v, p.at, p.device);
  });

  let phoneV = 0, desktopV = 0, untagged = 0;
  pageviewVisitors.forEach((v) => {
    const d = visitorDevice.get(v);
    if (d === "phone") phoneV++;
    else if (d === "desktop") desktopV++;
    else untagged++;
  });

  // ── app ────────────────────────────────────────────────────────────────
  const appConnected = !!supabaseAppAdmin;
  let accounts: (AuthUser & { source: Source; attr: Attribution; a: AccountAttribution; code: string | null; internal: boolean })[] = [];
  let prevAccounts: AuthUser[] = [];
  const tokenAt = activation?.aiAt ?? new Map<string, string>();
  let integrationAt = new Map<string, string>();
  const eventAt: Record<string, Map<string, string>> = {};
  const writesBy = new Map<string, AgentWrite[]>();
  const subStatus = new Map<string, { status: string | null; customer: string | null }>();

  if (supabaseAppAdmin) {
    const app = supabaseAppAdmin;
    const [codesByUser, integrations, pevents, subs, writes] = await Promise.all([
      loadCodesByUser(),
      fetchAll<{ user_id: string; created_at: string }>(
        (from, to) => app.from("user_integrations").select("user_id, created_at").range(from, to),
        "funnel/user_integrations",
      ),
      fetchAll<{ user_id: string; event_name: string; created_at: string }>(
        (from, to) =>
          app
            .from("product_events")
            .select("user_id, event_name, created_at")
            .in("event_name", ["paywall_view", "checkout_started", "subscription_started"])
            .range(from, to),
        "funnel/product_events",
      ),
      fetchAll<{ user_id: string; status: string | null; stripe_customer_id: string | null }>(
        (from, to) => app.from("subscriptions").select("user_id, status, stripe_customer_id").range(from, to),
        "funnel/subscriptions",
      ),
      // Only what the AI setup steps need: never the content.
      fetchAll<AgentWrite & { user_id: string }>(
        (from, to) => app.from("agent_events").select("user_id, created_at, agent_name, import_id:after->>import").order("created_at", { ascending: true }).order("id").range(from, to),
        "funnel/agent_events",
      ),
    ]);

    accounts = users
      .filter((u) => inWindow(u.created_at, w) && !isHidden(u.email, hidden, u.id))
      .map((u) => {
        return { ...u, ...sourceOf(u, codesByUser), internal: isExcluded(u.email, hidden, u.id) };
      })
      .filter((u) => includeInternal || !u.internal)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    if (prevWin) {
      prevAccounts = users.filter(
        (u) =>
          u.created_at >= prevWin.startIso &&
          u.created_at < prevWin.endIso &&
          !isHidden(u.email, hidden, u.id) &&
          (includeInternal || !isExcluded(u.email, hidden, u.id)),
      );
    }
    integrationAt = firstBy(integrations);
    for (const name of ["paywall_view", "checkout_started", "subscription_started"]) {
      eventAt[name] = firstBy(pevents, (e) => e.event_name === name);
    }
    for (const e of writes) { const l = writesBy.get(e.user_id); if (l) l.push(e); else writesBy.set(e.user_id, [e]); }
    for (const s of subs) subStatus.set(s.user_id, { status: s.status, customer: s.stripe_customer_id });
  }

  const reachedOf = (u: (typeof accounts)[number]) => {
    const meta = u.user_metadata ?? {};
    const sub = subStatus.get(u.id);
    return {
      tourStarted: !!meta.firstrun_at,
      tourDone: meta.firstrun_done === true,
      ai: tokenAt.has(u.id),
      tool: integrationAt.has(u.id),
      connected: tokenAt.has(u.id) || integrationAt.has(u.id),
      paywall: eventAt.paywall_view?.has(u.id) ?? false,
      checkout: (eventAt.checkout_started?.has(u.id) ?? false) || !!sub?.customer,
      trial: sub?.status === "trialing",
      paid: sub?.status === "active",
    };
  };

  const setupBy = new Map(accounts.map((u) => [u.id, aiSetupOf(u.user_metadata, writesBy.get(u.id) ?? [])]));
  const withAi = accounts.filter((u) => tokenAt.has(u.id));
  const aiSetup: Step[] = [
    { label: "Connected an AI", n: withAi.length },
    { label: "Brought over what it knows", n: withAi.filter((u) => setupBy.get(u.id)!.broughtOver).length, note: "an import landed, or they pressed the button", ofFirst: true },
    { label: "Opened the save-on-its-own step", n: withAi.filter((u) => setupBy.get(u.id)!.openedRule).length, note: `recorded from ${AI_SETUP_SINCE}`, ofFirst: true },
    { label: "Said it's saved", n: withAi.filter((u) => setupBy.get(u.id)!.saidSaved).length, note: "their word: xyra can't see the AI's settings", ofFirst: true },
    { label: "That AI saved something since", n: withAi.filter((u) => setupBy.get(u.id)!.savedSince).length, note: "outside an import; asked for or on its own", ofFirst: true },
  ];

  // New accounts since the app started recording the setup steps; the ones
  // that connected an AI are followed below.
  const setupCohort = accounts.filter((u) => u.created_at >= AI_SETUP_SINCE);
  const autoPeople: AutoSave["people"] = setupCohort
    .filter((u) => tokenAt.has(u.id))
    .map((u) => {
      const st = setupBy.get(u.id)!;
      const stage: AutoSaveStage = st.savedSince ? "working" : st.saidSaved ? "said" : st.openedRule ? "opened" : "not_opened";
      const meta = u.user_metadata ?? {};
      const name = typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : null;
      const importStage: ImportStage = st.importRan ? "ran" : st.importPressed ? "pressed" : "not_pressed";
      return { id: u.id, email: u.email ?? "", name, internal: u.internal, connectedAt: tokenAt.get(u.id)!, stage, importStage, imported: st.imported, memories: 0, apps: st.apps.length ? st.apps : setupApps(meta) };
    })
    .sort((x, y) => y.connectedAt.localeCompare(x.connectedAt));
  // Memories in their brain: user_facts, minus background syncs from connected
  // tools (source "connector…"), the same rule as the Users tab's Memories.
  if (supabaseAppAdmin && autoPeople.length) {
    const app = supabaseAppAdmin;
    const ids = autoPeople.map((p) => p.id);
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
    const rows = (
      await Promise.all(
        chunks.map((c) =>
          fetchAll<{ user_id: string; source: string | null }>(
            (from, to) => app.from("user_facts").select("user_id, source").in("user_id", c).order("created_at").range(from, to),
            "funnel/user_facts",
          ),
        ),
      )
    ).flat();
    const n = new Map<string, number>();
    for (const r of rows) if (!(r.source ?? "").startsWith("connector")) n.set(r.user_id, (n.get(r.user_id) ?? 0) + 1);
    for (const p of autoPeople) p.memories = n.get(p.id) ?? 0;
  }
  const autoSave: AutoSave = {
    since: AI_SETUP_SINCE,
    newAccounts: setupCohort.length,
    connected: autoPeople.length,
    hasMemory: autoPeople.filter((p) => p.memories > 0).length,
    importPressed: autoPeople.filter((p) => p.importStage !== "not_pressed").length,
    importRan: autoPeople.filter((p) => p.importStage === "ran").length,
    opened: autoPeople.filter((p) => p.stage !== "not_opened").length,
    said: autoPeople.filter((p) => p.stage === "said" || p.stage === "working").length,
    working: autoPeople.filter((p) => p.stage === "working").length,
    people: autoPeople,
  };

  const count = (pred: (r: ReturnType<typeof reachedOf>) => boolean) => accounts.filter((u) => pred(reachedOf(u))).length;

  const app: Step[] = appConnected
    ? [
        { label: "Account created", n: accounts.length },
        { label: "Tour started", n: count((r) => r.tourStarted), note: "accounts made since the paywall launch" },
        { label: "Tour finished", n: count((r) => r.tourDone) },
        { label: "Saw the paywall", n: count((r) => r.paywall), note: "web, recorded from 2026-11-15" },
        { label: "Started checkout", n: count((r) => r.checkout) },
        { label: "Trial or paying", n: count((r) => r.trial || r.paid), note: `${count((r) => r.paid)} paying · ${count((r) => r.trial)} on a code trial` },
        { label: "AI connected (activated)", n: count((r) => r.ai), note: "Claude, ChatGPT… via MCP; share of accounts", ofFirst: true },
        { label: "Any connection", n: count((r) => r.connected), note: "an AI or a tool; share of accounts", ofFirst: true },
      ]
    : [];
  const activated = count((r) => r.ai);
  const paying = count((r) => r.paid);

  const bySource: Record<Source, number> = { handoff: 0, site: 0, invite: 0, unknown: 0 };
  const unknownByReason: Record<string, number> = {};
  for (const u of accounts) {
    bySource[u.source]++;
    if (u.source === "unknown") {
      const r = u.a.unknownReason ?? "no attribution";
      unknownByReason[r] = (unknownByReason[r] ?? 0) + 1;
    }
  }
  const unknownBreakdown = Object.entries(unknownByReason)
    .map(([reason, count]) => ({ reason, count }))
    .sort((x, y) => y.count - x.count);

  const siteAccounts = accounts.filter((u) => u.source === "site" || u.source === "handoff");
  const unattributed = { siteAccounts: siteAccounts.length, withoutAdTags: siteAccounts.filter((u) => !u.attr.utm_source).length };

  const handoffAccounts = accounts.filter((u) => u.source === "handoff");
  const laptopAccounts = accounts.filter((u) => u.source === "site");

  // ── Pressed Start, no account ─────────────────────────────────────────
  // Account ↔ visitor: the account's ft_vid, a claimed phone→laptop link, or
  // the sign-up page's own success. Not filtered by period: an account made
  // just after the period still counts as made.
  const accountAtByVisitor = new Map<string, string>();
  const noteAccount = (v: string | null | undefined, at: string) => {
    if (!v) return;
    const k = v.toLowerCase();
    const p = accountAtByVisitor.get(k);
    if (!p || at < p) accountAtByVisitor.set(k, at);
  };
  for (const u of users) {
    if (isHidden(u.email, hidden, u.id)) continue;
    const provider = typeof u.app_metadata?.provider === "string" ? u.app_metadata.provider : null;
    noteAccount(accountAttribution(u.user_metadata, provider).visitorId, u.created_at);
  }
  for (const h of handoffs) if (h.claimed_at) noteAccount(h.visitor_id, h.claimed_at);
  // Already had an account: the sign-up page said so (signed in, pressed sign
  // in, email taken, came back from Google to an old account), or their
  // account is older than their Start press. These people pressed Start to get
  // back in, so they're left out of every Pressed Start count.
  const existing = new Set(suExisting);
  firstPress.forEach((p, v) => {
    const accAt = accountAtByVisitor.get(v.toLowerCase());
    if (accAt && accAt < p.at) existing.add(v);
    // Made their account after their first press: new, even if they came back
    // later and the sign-up page then saw them signed in.
    else if (accAt) existing.delete(v);
  });
  const isNew = (v: string) => !existing.has(v);
  const newOf = (set: Set<string>) => Array.from(set).filter(isNew).length;

  const phone: Step[] = [
    { label: "Pressed start on a phone", n: newOf(ctaPhone), note: "people who already had an account left out" },
    { label: "Sheet opened", n: newOf(sheetOpened) },
    { label: "Email sent", n: newOf(emailSent), note: `${handoffs.length} rows in handoff_requests` },
    { label: "Link opened (any device)", n: handoffs.filter((h) => h.opened_at).length },
    { label: "Link opened on a laptop", n: handoffs.filter((h) => h.laptop_opened_at).length },
    { label: "Account created", n: handoffs.filter((h) => h.claimed_at).length, note: `${handoffAccounts.length} accounts carry a link token` },
  ];
  const phoneStart: Step[] = [
    { label: "Pressed start, signing up on the phone", n: newOf(phoneDirect) },
    ...QUIZ.map(([k, label]) => ({ label, n: newOf(quizSteps.get(k)!) })),
    { label: "Opened the sign-up page", n: Array.from(phoneDirect).filter((v) => isNew(v) && suView.has(v)).length },
    { label: "Account made", n: Array.from(phoneDirect).filter((v) => isNew(v) && (suSuccess.has(v) || accountAtByVisitor.has(v.toLowerCase()))).length },
    ...PHONE_START.map(([k, label]) => ({ label, n: newOf(phoneSteps.get(k)!) })),
  ];
  // New people only: anyone who already had an account is left out.
  const newOn = Array.from(suView).filter(isNew);
  const touched = newOn.filter((v) => suStart.has(v) || suMethod.has(v));
  const picked = newOn.filter((v) => suMethod.has(v));
  const byMethod = (k: string) => picked.filter((v) => suMethod.get(v) === k).length;
  const failed = newOn.filter((v) => suError.has(v) && !suSuccess.has(v));
  const codes = new Map<string, number>();
  failed.forEach((v) => codes.set(suError.get(v)!, (codes.get(suError.get(v)!) ?? 0) + 1));
  const signup: Step[] = [
    { label: "Opened the sign-up page", n: suView.size },
    { label: "Already had an account", n: Array.from(suView).filter((v) => !isNew(v)).length, ofFirst: true, note: "signed in already, pressed sign in, email taken, signed back in with Google, or this browser was signed in before" },
    { label: "New people on the page", n: newOn.length, ofFirst: true },
    { label: "Typed or picked a way in", n: touched.length },
    { label: "Pressed Google or create", n: picked.length, note: `${byMethod("google")} Google · ${byMethod("email")} email${byMethod("github") ? ` · ${byMethod("github")} GitHub` : ""}` },
    { label: "Made an account", n: newOn.filter((v) => suSuccess.has(v)).length, note: "email, or Google once the app reports it" },
    {
      label: "Refused and didn't finish",
      n: failed.length,
      note: failed.length ? Array.from(codes).map(([c, n]) => `${n} ${c.replace(/_/g, " ")}`).join(" · ") : undefined,
    },
  ];

  const laptop: Step[] = [
    { label: "Pressed start on a laptop", n: newOf(ctaLaptop), note: "people who already had an account left out" },
    { label: "Account created", n: laptopAccounts.length, note: "site button or ad tags, no link token" },
  ];

  // ── one funnel per path (2026-12) ─────────────────────────────────────
  // Post-signup milestones come from user_activation_v1 when it is live (the
  // app's own definitions); until then the tour uses firstrun_done, AI uses
  // agent_tokens, and first action / skipped / came back are pending.
  const live = view !== null;
  const flagsOf = (u: (typeof accounts)[number]): AccountFlags => {
    const r = reachedOf(u);
    const v = view?.get(u.id);
    const tour = normalizeTour(v?.tour_outcome);
    return {
      createdAt: u.created_at,
      // The view says "finished_unknown" when the app only set firstrun_done
      // (the live web tour, Dec 2026), so read it the way the Users tab does;
      // no view row, or one still in progress, falls back to firstrun_done.
      tourDone: tour === "completed" || (tour === null && r.tourDone),
      tourSkipped: live ? tour === "skipped" : null,
      tourTimedOut: live ? tour === "timed_out" : null,
      firstAction: live ? !!v?.first_action_at : null,
      ai: r.ai,
      importRan: setupBy.get(u.id)?.importRan ?? false,
      // Proven (2026-12-21, Cole): said it's saved AND that AI has saved since, outside an import.
      autoSave: setupBy.get(u.id)?.savedSince ?? false,
      paying: r.paid,
      paywall: r.paywall,
      checkout: r.checkout,
      backD1: live ? v?.returned_d1 === true : null,
      backD7: live ? v?.returned_d7 === true : null,
      email: u.email ?? null,
      name: typeof u.user_metadata?.full_name === "string" ? u.user_metadata.full_name : typeof u.user_metadata?.name === "string" ? u.user_metadata.name : null,
      internal: u.internal,
    };
  };
  const flagMap = new Map(accounts.map((u) => [u.id, flagsOf(u)]));
  const cohortOf = (list: typeof accounts) => list.map((u) => flagMap.get(u.id)!);
  // Existing users who pressed Start only to get back in aren't lost sign-ups.
  const pressedAny = new Set([...Array.from(ctaPhone), ...Array.from(ctaLaptop), ...Array.from(ctaUntyped)].filter(isNew));

  // Exactly the funnel's Pressed Start people (pressedAny), so the two agree:
  // each is either made an account, or lost at one stop. Presses from before
  // the sign-up page recorded can't be placed, so they get their own row.
  let sdExisting = 0;
  const sdDevice = { phone: { pressed: 0, made: 0 }, laptop: { pressed: 0, made: 0 } };
  const sdMade: string[] = [];
  const sdLost: StartDropoff["recent"] = [];
  new Set([...Array.from(ctaPhone), ...Array.from(ctaLaptop), ...Array.from(ctaUntyped)]).forEach((v) => {
    if (!isNew(v)) {
      sdExisting++;
      return;
    }
    const p = firstPress.get(v);
    const dev = p ? sdDevice[p.device] : null;
    if (dev) dev.pressed++;
    if (accountAtByVisitor.has(v.toLowerCase()) || suSuccess.has(v)) {
      sdMade.push(v);
      if (dev) dev.made++;
      return;
    }
    let stop: DropoffStopKey;
    if (!p || p.at < SIGNUP_TRACKED_SINCE) stop = "before_tracking";
    else if (suError.has(v)) stop = "error";
    else if (suMethod.has(v)) stop = "pressed_no_finish";
    else if (suStart.has(v)) stop = "typed_no_press";
    else if (suView.has(v)) stop = "page_idle";
    else if (p.device === "laptop") stop = "laptop_never_arrived";
    else if (emailSent.has(v)) stop = "phone_link_unused";
    else if (phoneDirect.has(v)) stop = "phone_never_arrived";
    else stop = "phone_no_send";
    sdLost.push({ visitor: v, at: p?.at ?? "", device: p?.device ?? "unknown", source: visitorUntagged.get(v) ?? "direct", stop, error: suError.get(v) ?? null });
  });
  // Site accounts whose visit link didn't make it onto the account (2026-12-21:
  // Ayodamola, a phone Google sign-up; Tanmay, before sign-up tracking) are
  // still accounts from a Start press: each takes the person who pressed Start
  // and was last seen closest before the account was made (within 7 days), so
  // Made an account always equals the funnel's site accounts.
  let sdByTime = 0;
  {
    const tied = new Set(sdMade.map((v) => v.toLowerCase()));
    const loose = siteAccounts
      .filter((u) => !(u.a.visitorId && tied.has(u.a.visitorId.toLowerCase())))
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
    for (const u of loose) {
      const madeAt = u.created_at;
      const weekBefore = new Date(Date.parse(madeAt) - 7 * 86_400_000).toISOString();
      let best = -1;
      let bestAt = "";
      sdLost.forEach((x, i) => {
        if (!x.at || x.at > madeAt || x.at < weekBefore) return;
        const seen = suLast.get(x.visitor);
        const t = seen && seen <= madeAt && seen > x.at ? seen : x.at;
        if (t > bestAt) { best = i; bestAt = t; }
      });
      if (best < 0) continue;
      const [x] = sdLost.splice(best, 1);
      sdMade.push(x.visitor);
      if (x.device === "phone" || x.device === "laptop") sdDevice[x.device].made++;
      sdByTime++;
    }
  }
  sdLost.sort((a, b) => b.at.localeCompare(a.at));
  const startDropoff: StartDropoff = {
    since: SIGNUP_TRACKED_SINCE,
    pressed: sdMade.length + sdLost.length,
    madeAccount: sdMade.length,
    noAccount: sdLost.length,
    existing: sdExisting,
    matchedByTime: sdByTime,
    byDevice: sdDevice,
    stops: DROPOFF_STOPS.map((s) => {
      const of = sdLost.filter((x) => x.stop === s.key);
      return { ...s, n: of.length, phone: of.filter((x) => x.device === "phone").length, laptop: of.filter((x) => x.device === "laptop").length };
    }),
    recent: sdLost.filter((x) => x.at).slice(0, 25),
    vsFunnel: (() => {
      const made = new Set(sdMade.map((v) => v.toLowerCase()));
      const siteVids = new Set(siteAccounts.map((u) => u.a.visitorId?.toLowerCase()).filter((v): v is string => !!v));
      return {
        pressed: pressedAny.size,
        accounts: accounts.length,
        otherAccounts: accounts.length - siteAccounts.length,
        pressedBefore: sdLost.filter((x) => x.stop === "before_tracking").length,
        accountsNotFollowed: siteAccounts.filter((u) => !(u.a.visitorId && made.has(u.a.visitorId.toLowerCase()))).length,
        accountsElsewhere: Array.from(made).filter((v) => !siteVids.has(v)).length,
      };
    })(),
  };

  const otherAccounts = accounts.length - siteAccounts.length;
  const accountInfo = (what: string) =>
    `${what}${otherAccounts > 0 ? ` ${otherAccounts} more came from the app, an invite or a typed URL (see By origin).` : ""}`;
  const paths: Record<PathKey, PathFunnel> = {
    all: buildPath(
      [
        { key: "visitors", label: "Visitors", n: pageviewVisitors.size, info: "Unique people with a pageview in the window." },
        { key: "start", label: "Pressed Start", n: pressedAny.size, info: "Pressed a start button on a phone or laptop, or sent themselves the laptop link. Other buttons (pricing, sign in…) don't count, nor do people who already had an account (they pressed Start to sign back in)." },
        { key: "account", label: "Account", n: siteAccounts.length, info: accountInfo("Accounts made through xyra.dev (a site button or a phone link).") },
      ],
      cohortOf(siteAccounts),
      live,
      now,
    ),
    phone: buildPath(
      [
        { key: "visitors", label: "Phone visitors", n: phoneV, info: `Visitors tagged as on a phone. ${untagged} visitors from before device tagging are only in All.` },
        { key: "start", label: "Pressed Start", n: newOf(ctaPhone), info: "Pressed start on a phone (opens the send-to-laptop sheet), or sent themselves the laptop link from another page. People who already had an account left out." },
        { key: "email", label: "Email sent", n: newOf(emailSent), info: "Sent themselves the laptop link." },
        { key: "laptop_open", label: "Opened on a laptop", n: handoffs.filter((h) => h.laptop_opened_at).length },
        { key: "account", label: "Account", n: handoffAccounts.length, info: "Accounts that carry a phone-link token." },
      ],
      cohortOf(handoffAccounts),
      live,
      now,
    ),
    laptop: buildPath(
      [
        { key: "visitors", label: "Laptop visitors", n: desktopV, info: `Visitors tagged as on a laptop or desktop. ${untagged} untagged visitors are only in All.` },
        { key: "start", label: "Pressed Start", n: newOf(ctaLaptop), info: "Pressed start on a laptop (straight to app sign-up), existing users left out." },
        { key: "account", label: "Account", n: laptopAccounts.length, info: "Site button or ad tags, no phone-link token." },
      ],
      cohortOf(laptopAccounts),
      live,
      now,
    ),
  };
  const byOrigin: OriginRow[] = (["site", "handoff", "invite", "unknown"] as Source[]).map((origin) => {
    const c = cohortOf(accounts.filter((u) => u.source === origin));
    return {
      origin,
      accounts: c.length,
      tour: c.filter((f) => f.tourDone).length,
      ai: c.filter((f) => f.ai).length,
      paying: c.filter((f) => f.paying).length,
    };
  });

  // ── previous window (deltas) ───────────────────────────────────────────
  let prev: FunnelData["prev"] = null;
  if (prevWin) {
    const pv = new Set<string>();
    for (const e of fetched) {
      if (e.event_name === "pageview" && e.created_at >= prevWin.startIso && e.created_at < prevWin.endIso) pv.add(e.visitor_id);
    }
    prev = { visitors: pv.size, accounts: prevAccounts.length, activated: prevAccounts.filter((u) => tokenAt.has(u.id)).length };
  }

  // ── per creative ───────────────────────────────────────────────────────
  const rows = new Map<string, CreativeRow>();
  const row = (key: string | null | undefined, source?: string | null, campaign?: string | null) => {
    // X's ad link field has slipped spaces into pasted links ("first-dat   e-h1"),
    // so a key is the tag with all whitespace removed: one row per ad either way.
    // Untagged keys are ours ("(no ad tags) · search · google") and keep their spaces.
    const k = key?.startsWith(NO_TAGS) ? key : (key ?? "").replace(/\s+/g, "") || NO_TAGS;
    let r = rows.get(k);
    if (!r) {
      r = { key: k, source: source ?? null, campaign: campaign ?? null, visitors: 0, ctaClicks: 0, emails: 0, accounts: 0, activated: 0, paid: 0 };
      rows.set(k, r);
    }
    if (!r.source && source) r.source = source;
    if (!r.campaign && campaign) r.campaign = campaign;
    return r;
  };
  const rowFor = (v: string) => {
    const c = visitorCreative.get(v);
    if (c) return row(c.content, c.source, c.campaign);
    const src = visitorUntagged.get(v) ?? "direct";
    return row(untaggedKey(src), src);
  };
  // Emails and accounts: their own utm_content if they have one; else the row
  // their visitor is counted under (exact, via the visitor id); else the
  // untagged key of their own first-touch source. Never a bare "(no ad tags)".
  const rowForTagged = (
    content: string | null | undefined,
    source: string | null | undefined,
    campaign: string | null | undefined,
    visitorId: string | null,
    fallbackSource: () => string,
  ) => {
    if ((content ?? "").replace(/\s+/g, "")) return row(content, source, campaign);
    if (visitorId && (visitorCreative.has(visitorId) || visitorUntagged.has(visitorId))) return rowFor(visitorId);
    const src = fallbackSource();
    return row(untaggedKey(src), src, campaign);
  };
  pageviewVisitors.forEach((v) => { rowFor(v).visitors++; });
  // The X landing (/x) has its email form inline, with no start button before it,
  // so anyone who sent an email counts as having pressed start.
  new Set([...Array.from(ctaPhone), ...Array.from(ctaLaptop), ...Array.from(ctaUntyped)]).forEach((v) => { rowFor(v).ctaClicks++; });
  for (const h of handoffs) {
    rowForTagged(h.first_utm_content, h.first_utm_source, h.first_utm_campaign, h.visitor_id, () =>
      normalizeSource(h.first_utm_source, h.first_referrer),
    ).emails++;
  }
  for (const u of siteAccounts) {
    const r = rowForTagged(u.attr.utm_content, u.attr.utm_source, u.attr.utm_campaign, u.a.visitorId, () =>
      withCode(normalizeSource(u.a.first.utm_source, u.a.first.ref, { utmMedium: u.a.first.utm_medium }), u.code, codeOwners),
    );
    const reached = reachedOf(u);
    r.accounts++;
    if (reached.ai) r.activated++;
    if (reached.paid) r.paid++;
  }
  const isUntagged = (k: string) => (k.startsWith(NO_TAGS) ? 1 : 0);
  const creatives = Array.from(rows.values()).sort(
    (a, b) => isUntagged(a.key) - isUntagged(b.key) || b.accounts - a.accounts || b.visitors - a.visitors,
  );

  // ── recent accounts (for a hand count) ─────────────────────────────────
  const recent: RecentAccount[] = accounts.slice(0, 25).map((u) => {
    const r = reachedOf(u);
    const f = flagMap.get(u.id)!;
    const reached = r.paid ? "paying" : r.trial ? "trial" : r.checkout ? "checkout" : r.paywall ? "paywall" : r.ai ? "AI connected" : r.tool ? "tool connected" : f.firstAction ? "first action" : f.tourDone ? "tour done" : r.tourStarted ? "tour started" : "account";
    const v = view?.get(u.id);
    return {
      id: u.id,
      email: u.email ?? "",
      createdAt: u.created_at,
      source: u.source,
      sourceKey: withCode(accountSourceKey(u.a), u.code, codeOwners),
      unknownReason: u.a.unknownReason,
      creative: u.attr.utm_content ?? null,
      reached,
      internal: u.internal,
      flags: f,
      setup: setupBy.get(u.id)!,
      activation: v
        ? {
            tour_outcome: v.tour_outcome,
            tour_last_step: v.tour_last_step,
            first_action_kind: v.first_action_kind,
            first_action_at: v.first_action_at,
            time_to_first_action_s: v.time_to_first_action_s,
            first_ai_connected_app: v.first_ai_connected_app,
            first_ai_connected_at: v.first_ai_connected_at,
            active_days_7d: v.active_days_7d,
            boards_7d: v.boards_7d,
            memories_7d: v.memories_7d,
            last_seen_at: v.last_seen_at,
            platform: v.platform,
            signup_method: v.signup_method,
          }
        : null,
    };
  });

  return {
    window: w,
    includeInternal,
    appConnected,
    deviceTaggedSince,
    site: { visitors: { total: pageviewVisitors.size, phone: phoneV, desktop: desktopV, untagged }, phone, phoneStart, laptop, signup, existingUsers: Array.from(suView).filter((v) => !isNew(v)).length, ctaUntyped: ctaUntyped.size },
    startDropoff,
    app,
    aiSetup,
    autoSave,
    totals: { accounts: accounts.length, activated, paying },
    bySource,
    unknownBreakdown,
    unattributed,
    creatives,
    recent,
    paths,
    cohort: accounts.map((u) => flagMap.get(u.id)!),
    byOrigin,
    prev,
    activationLive: live,
    generatedAt: now,
  };
}
