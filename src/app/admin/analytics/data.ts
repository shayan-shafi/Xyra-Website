import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { INVITE_JOIN, returningStarters, starterIds, startKind } from "@/lib/startPress";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { normalizeSource } from "@/lib/analyticsSource";
import { accountAttribution, classifySource, referrerHost } from "@/lib/classifySource";
import { fetchActivation } from "./activation";
import { previousWindow } from "./metrics";
import { chunk, fetchAll, fetchAllParallel, mapLimit } from "@/lib/fetchAll";
import { cached } from "@/lib/ttlCache";
import { mondayOf } from "@/lib/kpiWindows";
import { hidesNobody, isExcluded, isHiddenVisitor, type HiddenScope } from "@/lib/teamAccounts";
import { hiddenScope, loadHiddenPeople } from "@/lib/hiddenPeople";
import { accountCode, codeFromEvent, codeFromPath, withCode } from "@/lib/codeSource";
import { loadCodeOwners, loadCodesByUser } from "@/lib/codeRedemptions";
import type { User } from "@supabase/supabase-js";
import { buildHomeJourney, type HomeJourney } from "./homepage";
import { buildSite, siteHeadline, type SiteHeadline, type SiteReport } from "./site";

// PostgREST caps every response at max-rows (1000): reads page through with
// src/lib/fetchAll.ts (fetchAll / fetchAllParallel), never a bare .limit().

// ── Row types ────────────────────────────────────────────────────────────────

type EventRow = {
  visitor_id: string;
  session_id: string;
  event_name: string;
  created_at: string;
  path: string | null;
  referrer: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  metadata: Record<string, unknown> | null;
};

type WaitlistRow = {
  visitor_id: string | null;
  first_utm_source: string | null;
  first_utm_medium: string | null;
  first_utm_campaign: string | null;
  first_utm_content: string | null;
  first_referrer: string | null;
  first_landing_page: string | null;
  first_ref_code: string | null;
  created_at: string;
};

// ── Public types ─────────────────────────────────────────────────────────────

export type DateRange = "7d" | "30d" | "90d" | "all";

// Preset OR a custom start/end range. "custom" is resolved from explicit
// start/end query params; the three presets are rolling windows.
export type RangePreset = "7d" | "30d" | "90d" | "all" | "custom";

// A fully-resolved analytics window. All downstream code works off this, so
// presets and custom ranges share one code path.
//   - startIso: inclusive lower bound (UTC ISO) or null for "all"/open start
//   - endIso:   EXCLUSIVE upper bound (UTC ISO) or null for open end (now)
//   - startDateCT / endDateCT: the Chicago calendar dates the user picked
//     (YYYY-MM-DD), echoed back for the date inputs. endDateCT is the
//     exclusive day (traffic on that day is NOT included).
// Custom ranges are interpreted in America/Chicago (see resolveWindow).
export type ResolvedWindow = {
  preset: RangePreset;
  startIso: string | null;
  endIso: string | null;
  startDateCT: string | null;
  endDateCT: string | null;
  label: string;
  // Non-null when the user passed invalid start/end params; the UI surfaces it
  // and we fall back to the default 30-day preset.
  error: string | null;
};

export type Summary = {
  // Since 2026-11-30 a "signup" here is an ACCOUNT made on app.xyra.dev (the
  // waitlist is gone): successfulSignups = accounts that came through a
  // xyra.dev button, realSignups = every account, legacySignups = accounts
  // with no xyra.dev tags (phone app, invite link, typed the address).
  uniqueVisitors: number;
  ctaToAccountRate: number;
  handoffEmails: number;
  inviteAccounts: number;
  totalSessions: number;
  ctaClickers: number;
  // Tracked, non-import signups: visitor_id present + after
  // ANALYTICS_TRACKING_START_DATE. Used for all conversion rates.
  successfulSignups: number;
  // Total accounts in the date range (includes imports + pre-tracking).
  totalSignups: number;
  // Real signups (non-import) in the window, tracked or not — what a founder
  // means by "how many people actually signed up". Excludes imports only.
  realSignups: number;
  // Backfilled/imported contacts (survey_import / notion_import). Excluded from
  // all attribution + conversion; surfaced separately in its own note card.
  importSignups: number;
  // Real signups that pre-date analytics tracking or have no visitor_id.
  // Excludes imports (which are counted under importSignups instead).
  legacySignups: number;
  // legacySignups broken down by what the app did store (invite code, phone
  // app, web sign-in…), e.g. [{ reason: "invite code", count: 3 }]. Shown as
  // "unknown: signed up in app / invite / typed URL". See unknownSignupReason().
  untrackedBreakdown: { reason: string; count: number }[];
  // Of the accounts from the site, how many could be joined to their exact
  // visits through ft_vid (accounts made after 2026-12 sign-up links).
  accountsJoinedToVisits: number;
  conversionRate: number;
  // Accounts in the window (any source) with an AI connected by now: the
  // app's user_activation_v1 view when it is live, else agent_tokens. Null
  // when the app database isn't connected.
  activated: number | null;
  // Accounts with no site attribution (the "unknown" source row).
  unknownAccounts: number;
};

// The previous window of equal length (null for "all time"), for tile deltas
// and the dashed comparison line.
export type PrevPeriod = {
  startIso: string;
  endIso: string;
  uniqueVisitors: number;
  realSignups: number;
  successfulSignups: number;
  activated: number | null;
  // Visitors per Chicago day, aligned by index with signupsOverTime.
  visitorsByDay: number[];
};

// On-site behaviour (src/lib/engagement.ts, from 2026-12). Bounce = a session
// with one pageview and under 10 s engaged; only sessions that sent engaged
// time count (older sessions have none).
export type EngagementData = {
  sessionsWithTiming: number;
  medianEngagedSec: number;
  avgEngagedSec: number;
  bounces: number;
  bounceRate: number;
  pages: { path: string; views: number; avgEngagedSec: number }[];
  outbound: { host: string; clicks: number; uniqueClickers: number }[];
};

export type TrafficSource = {
  source: string;
  // Distinct raw utm_source/first_utm_source values rolled into this row,
  // kept for debugging since normalization is lossy by design.
  rawSources: string[];
  visitors: number;
  signups: number;
  conversionRate: number;
  // Visitors whose first touch was a paid click (paid utm_medium or an ad click id).
  paidVisitors: number;
  // Accounts in this row whose first touch was a paid click.
  paidSignups: number;
  // Accounts in this row with an AI connected by now (null: app not connected).
  activated: number | null;
};

export type CtaRow = {
  location: string;
  label: string;
  clicks: number;
  uniqueClickers: number;
};

export type SectionRow = {
  section: string;
  /** The page it sits on ("/", "/x"); pctOfSessions is of that page's sessions. */
  page: string;
  /** Not on any live page anymore (old homepage blocks, /apply, the waitlist): shown apart as "old pages". */
  retired: boolean;
  uniqueSessions: number;
  pctOfSessions: number;
};

export type ScrollRow = {
  threshold: number;
  sessions: number;
  /** Sessions that viewed the homepage (the base of pctOfSessions). */
  of: number;
  pctOfSessions: number;
};

// IMPORTANT: this is a marketing-attribution view, NOT the app's actual
// referral reward/leaderboard logic. The real reward credit (referral_count
// increments in src/app/api/waitlist/route.ts) is first-touch-priority:
// `firstTouch.first_ref_code || referredBy-param || null`, where the
// referredBy param is only ever sent by the /ref/[code] page (never the
// homepage form) and only used when first_ref_code is absent. So a visitor
// whose first-ever touch had no ref code, who later clicked a *different*
// referral link before signing up on the homepage, gets ZERO real referral
// credit — but attributedSignups below (session/conversion-event based,
// matching Campaign/Content Breakdown) would still attribute that signup to
// the later code. Don't treat this table as a leaderboard of record.
export type ReferralRow = {
  refCode: string;
  visitors: number;
  sessions: number;
  // Signups whose MARKETING attribution credits this code, using the SAME
  // logic as Campaign/Content Breakdown: the converting session's ref code
  // at signup time, falling back to the visitor's persisted first-touch ref
  // code only when no conversion event was tracked at all. This intentionally
  // matches Campaign Breakdown (not the real reward logic above) so a code
  // never shows signups here that don't also show up there, or vice versa.
  attributedSignups: number;
  // Subset of attributedSignups backed by an actual tracked conversion event
  // (the account's button press in a tracked session, or its own tags).
  matchedSignups: number;
  firstVisit: string | null;
  lastVisit: string | null;
  firstSignupAt: string | null;
  lastSignupAt: string | null;
  // Null when not meaningful (no tracked visitors, or attributedSignups >
  // visitors — see conversionLabel for what to show instead).
  conversionRate: number | null;
  conversionLabel: string;
};

// One row per distinct utm_source + utm_medium + utm_campaign + utm_content +
// ref_code + referrer domain + landing path combination — i.e. one row per
// specific link/post/story/DM/QR, not per rolled-up channel.
export type CampaignRow = {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  refCode: string | null;
  landingPath: string | null;
  referrerDomain: string | null;
  visitors: number;
  sessions: number;
  // Accounts attributed to this exact row: the session whose button press made
  // the account (joined by ft_vid), or the tags the visit had at the press.
  // `approxSignups` (a subset) are ft_vid accounts whose press wasn't tracked.
  signups: number;
  approxSignups: number;
  conversionRate: number;
};

// One row per distinct marketing identity (normalized source + medium +
// campaign + content + ref code) — the "which post/ad/link drove this"
// question, without splitting rows over debug-only signals like referrer
// domain or landing path. This is the primary, decision-friendly table;
// CampaignRow (above) remains available as the raw/debug breakdown.
export type MarketingRow = {
  source: string;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  refCode: string | null;
  visitors: number;
  sessions: number;
  signups: number;
  approxSignups: number;
  conversionRate: number;
};

// One row per normalized source (e.g. "instagram") — the rollup of every
// MarketingRow that shares that source, deduped so a visitor/session with
// two campaign touches under the same source isn't double-counted. This is
// what answers "how much overall came from Instagram", with MarketingRow
// providing the campaign/content breakdown underneath it.
export type MarketingSourceTotal = {
  source: string;
  visitors: number;
  sessions: number;
  signups: number;
  approxSignups: number;
  conversionRate: number;
};

// A signup attributed to a source/campaign tuple with zero tracked
// visitors/sessions in this window — the visitor's converting session (or
// their persisted first-touch tuple, used as a fallback) never matched any
// tracked analytics_events session. Usually means their actual visit wasn't
// tracked at all (ad blocker, private browsing, or a first touch outside the
// selected date range), not a campaign that converted at 0 visitors. Kept
// separate from MarketingRow so the main table never implies that.
export type UnmatchedSignupRow = {
  source: string;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  refCode: string | null;
  signups: number;
};

// Full debug context for one MarketingRow — for diagnosing confusing rows
// (e.g. why two Instagram link-in-bio variants exist) without cluttering the
// main breakdown table. Internal/admin-only; never shown by default.
export type MarketingRowDebug = {
  source: string;
  medium: string | null;
  campaign: string | null;
  content: string | null;
  refCode: string | null;
  visitors: number;
  sessions: number;
  signups: number;
  approxSignups: number;
  // Date range of tracked traffic (session entry touches) for this exact tuple.
  firstSeen: string | null;
  lastSeen: string | null;
  // Date range of signups attributed to this tuple — answers "when did these
  // signups happen" directly, e.g. for a specific source/campaign.
  firstSignupAt: string | null;
  lastSignupAt: string | null;
  // Distinct raw utm_source values that normalized into this row's source
  // (e.g. both "ig" and "instagram"), so historical naming drift is visible.
  rawSources: string[];
  sampleLandingPath: string | null;
  sampleReferrerDomain: string | null;
};

// One point per Chicago calendar day inside the window, gap-filled so missing
// days render as zero. Drives the "signups over time" + "visitors vs signups"
// charts. signups = real (non-import) signups that day; visitors = distinct
// tracked visitors with any event that day.
export type TimePoint = {
  date: string; // YYYY-MM-DD (America/Chicago)
  signups: number;
  // Accounts made through a xyra.dev button that day (the conversion numerator).
  siteSignups: number;
  // Accounts made that day that have an AI connected by now.
  activated: number;
  visitors: number;
};

// One account in the window, reduced to what the source-by-day chart needs.
export type AccountDay = { day: string; source: string };

// Performance of a specific creative/post (utm_content), grouped with its
// source. This is what makes per-ad analysis work once each ad ships a unique
// utm_content (e.g. graveyard_v2, prof_promo_v2).
export type ContentRow = {
  content: string;
  source: string;
  campaign: string | null;
  visitors: number;
  signups: number;
  conversionRate: number;
};

// Per-campaign rollup (utm_campaign) with % of total real signups.
export type CampaignPerfRow = {
  campaign: string;
  source: string;
  visitors: number;
  signups: number;
  conversionRate: number;
  pctOfSignups: number;
};

// The page's "Do this" rules and tiles live in AnalyticsView.tsx / rules.ts;
// the conversion funnel lives on /admin/funnel. Removed in the 2026-12
// redesign: featureCards (feature_card_click was never fired), funnel,
// sourceChart (duplicate of trafficSources), imports, insights/actions prose.
export type DashboardData = {
  summary: Summary;
  trafficSources: TrafficSource[];
  ctaPerformance: CtaRow[];
  sectionEngagement: SectionRow[];
  scrollDepth: ScrollRow[];
  engagement: EngagementData;
  /** The homepage, part by part, on one base (src/app/admin/analytics/homepage.ts). */
  homeJourney: HomeJourney;
  /** "Site: what's working" (site.ts): headline, pages, links out. */
  site: SiteReport;
  /** The same headline for the previous period (null for all time). */
  sitePrev: SiteHeadline | null;
  referrals: ReferralRow[];
  marketingSourceTotals: MarketingSourceTotal[];
  marketing: MarketingRow[];
  unmatchedSignups: UnmatchedSignupRow[];
  marketingDebug: MarketingRowDebug[];
  campaigns: CampaignRow[];
  // New for custom-range analysis:
  signupsOverTime: TimePoint[];
  // Unique visitors per Chicago week (Monday YYYY-MM-DD → count), weeks
  // clipped to the window. Visitors don't add up across days, so the KPI
  // snapshot's week-by-week trend (src/lib/kpiSnapshot.ts) reads this.
  visitorsByWeek: Record<string, number>;
  // Unique Start pressers per Chicago week, and code accounts per Chicago day
  // (the snapshot's week-by-week trend for those tiles).
  startersByWeek: Record<string, number>;
  codeAccountsByDay: Record<string, number>;
  accountDays: AccountDay[];
  campaignPerformance: CampaignPerfRow[];
  contentPerformance: ContentRow[];
  prev: PrevPeriod | null;
  // False when APP_SUPABASE_SERVICE_ROLE_KEY isn't set: every account number is 0.
  appConnected: boolean;
  // True once the app's user_activation_v1 view answers.
  activationLive: boolean;
  generatedAt: number;
  // The resolved window this data was computed for (echoed back for display).
  window: ResolvedWindow;
  // ISO string if ANALYTICS_TRACKING_START_DATE is set, otherwise null.
  trackingStartDate: string | null;
};

// ── Helpers ──────────────────────────────────────────────────────────────────

// ── Timezone helpers (America/Chicago) ────────────────────────────────────────
// analytics_events.created_at and waitlist.created_at are stored UTC
// (TIMESTAMPTZ). The founder thinks in Chicago time, and paid-ad windows are
// expressed as Chicago calendar dates, so custom ranges and day-bucketing are
// done in America/Chicago. This handles CDT/CST (DST) automatically via Intl
// rather than hard-coding a fixed UTC offset.

const CT_TZ = "America/Chicago";
// en-CA formats as YYYY-MM-DD, which sorts lexicographically = chronologically.
const CT_DAY_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: CT_TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

// The Chicago calendar date (YYYY-MM-DD) an instant falls on.
function chicagoDayKey(iso: string): string {
  return CT_DAY_FMT.format(new Date(iso));
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

// Converts a Chicago wall-clock midnight (YYYY-MM-DD 00:00 America/Chicago) to
// the exact UTC instant, accounting for DST. Works by measuring the zone's
// offset near that date via a toLocaleString round-trip. Returns null for
// malformed input.
function chicagoMidnightToUtcIso(dateStr: string): string | null {
  if (!YMD_RE.test(dateStr)) return null;
  const naiveUtc = new Date(`${dateStr}T00:00:00Z`);
  if (isNaN(naiveUtc.getTime())) return null;
  // Offset (ms) of America/Chicago relative to UTC at this instant.
  const asCt = new Date(naiveUtc.toLocaleString("en-US", { timeZone: CT_TZ }));
  const asUtc = new Date(naiveUtc.toLocaleString("en-US", { timeZone: "UTC" }));
  const offsetMs = asCt.getTime() - asUtc.getTime();
  // Real UTC instant of local midnight = naive midnight minus the local offset.
  return new Date(naiveUtc.getTime() - offsetMs).toISOString();
}

// Enumerates Chicago day keys from startKey..endKey inclusive. Used to gap-fill
// the time series so days with no signups still render as zero.
function enumerateChicagoDays(startKey: string, endKey: string): string[] {
  if (startKey > endKey) return [];
  const out: string[] = [];
  // Step through days at UTC noon (safe from DST edges) and read the CT key.
  let cursor = new Date(`${startKey}T12:00:00Z`);
  const guard = new Date(`${endKey}T12:00:00Z`);
  guard.setUTCDate(guard.getUTCDate() + 1);
  let key = chicagoDayKey(cursor.toISOString());
  let safety = 0;
  while (key <= endKey && cursor < guard && safety < 5000) {
    out.push(key);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    key = chicagoDayKey(cursor.toISOString());
    safety++;
  }
  return out;
}

// Resolves the ?range / ?start / ?end query params into one window.
// Custom (explicit start+end) is interpreted in America/Chicago with an
// INCLUSIVE start and EXCLUSIVE end. Presets are rolling windows ending "now".
export function resolveWindow(params: {
  range?: string | null;
  start?: string | null;
  end?: string | null;
}): ResolvedWindow {
  const start = params.start?.trim() || null;
  const end = params.end?.trim() || null;

  // Custom range requested (either bound present) → validate strictly.
  if (start || end) {
    if (!start || !end) {
      return fallbackWindow("Enter both a start and an end date for a custom range.");
    }
    if (!YMD_RE.test(start) || !YMD_RE.test(end)) {
      return fallbackWindow("Dates must be in YYYY-MM-DD format.");
    }
    if (end < start) {
      return fallbackWindow("End date must be on or after the start date.");
    }
    if (end === start) {
      return fallbackWindow("End date is exclusive — pick an end at least one day after the start.");
    }
    const startIso = chicagoMidnightToUtcIso(start);
    const endIso = chicagoMidnightToUtcIso(end);
    if (!startIso || !endIso) {
      return fallbackWindow("Could not parse those dates.");
    }
    return {
      preset: "custom",
      startIso,
      endIso,
      startDateCT: start,
      endDateCT: end,
      label: `${start} → ${end}`,
      error: null,
    };
  }

  // Preset range.
  const range = params.range === "7d" || params.range === "90d" || params.range === "all" ? params.range : "30d";
  if (range === "all") {
    return { preset: "all", startIso: null, endIso: null, startDateCT: null, endDateCT: null, label: "All time", error: null };
  }
  const days = range === "7d" ? 7 : range === "90d" ? 90 : 30;
  const d = new Date();
  d.setDate(d.getDate() - days);
  return {
    preset: range,
    startIso: d.toISOString(),
    endIso: null,
    startDateCT: null,
    endDateCT: null,
    label: `Last ${days} days`,
    error: null,
  };
}

// 30-day default, tagged with a validation error for the UI to surface.
function fallbackWindow(error: string): ResolvedWindow {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  return {
    preset: "30d",
    startIso: d.toISOString(),
    endIso: null,
    startDateCT: null,
    endDateCT: null,
    label: "Last 30 days",
    error,
  };
}

// ── Import detection ───────────────────────────────────────────────────────────
// Backfilled contact imports (old survey responses, Notion beta tracker) are
// tagged at import time with a distinctive source/landing/campaign. They are
// real waitlist rows but NOT organic signups, so they're excluded from all
// attribution + conversion and shown only in a separate note.
const IMPORT_SOURCES = new Set(["survey_import", "notion_import"]);
const IMPORT_LANDINGS = new Set(["survey_import", "notion_import"]);
const IMPORT_CAMPAIGN_RE = /(^|_)import(_|$)|old_survey_import|notion_contact/i;

function isImportSignup(w: WaitlistRow): boolean {
  const src = (w.first_utm_source ?? "").toLowerCase().trim();
  const land = (w.first_landing_page ?? "").toLowerCase().trim();
  const camp = w.first_utm_campaign ?? "";
  return IMPORT_SOURCES.has(src) || IMPORT_LANDINGS.has(land) || IMPORT_CAMPAIGN_RE.test(camp);
}

// Returns the ISO string from ANALYTICS_TRACKING_START_DATE, or null.
function getTrackingStartDate(): string | null {
  const val = process.env.ANALYTICS_TRACKING_START_DATE;
  if (!val) return null;
  const d = new Date(val);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

function pct(num: number, denom: number): number {
  if (denom === 0) return 0;
  return Math.round((num / denom) * 1000) / 10;
}

function str(val: unknown): string {
  if (typeof val === "string") return val;
  if (typeof val === "number") return String(val);
  return "";
}

// normalizeSource + source aliases now live in src/lib/analyticsSource.ts so the
// server data layer and the chart/table components share one definition (and one
// color map). Imported at the top of this file.

// Internal dev/QA artifacts (manual curl tests, local validation runs) that
// sometimes land in production analytics_events/waitlist rows. They're real
// rows — never deleted/mutated — but they're noise in decision-facing views,
// so marketing-facing tables/digests filter them out while the raw/debug
// views (which read campaignMap directly, not this filter) still show them.
const TEST_ARTIFACT_SOURCES = new Set(["test", "test_source", "localhost"]);
const TEST_ARTIFACT_TEXT = /local_analytics_test|analytics_validation|analytics_test|local_test/i;

function isTestArtifact(
  source: string,
  medium: string | null,
  campaign: string | null,
  content: string | null
): boolean {
  if (TEST_ARTIFACT_SOURCES.has(source)) return true;
  return TEST_ARTIFACT_TEXT.test(medium ?? "") || TEST_ARTIFACT_TEXT.test(campaign ?? "") || TEST_ARTIFACT_TEXT.test(content ?? "");
}

// Extracts just the hostname from a referrer URL, e.g.
// "https://l.instagram.com/?u=..." -> "l.instagram.com". Returns null for
// empty/invalid referrers (including same-origin/relative values).
// Accepts a full URL (events) or a bare host (accounts' ft_ref / lt_ref).
// Our own hosts (xyra.dev, previews, localhost) count as no referrer.
function referrerDomain(referrer: string | null): string | null {
  return referrerHost(referrer);
}

// The extra source signals an event carries in metadata (2026-12): ad
// click-id names on the landing URL, and the in-app browser it was sent from.
function eventExtras(e: EventRow): { clickIds: string | null; inApp: string | null } {
  return {
    clickIds: typeof e.metadata?.clid === "string" ? e.metadata.clid : null,
    inApp: typeof e.metadata?.inapp === "string" ? e.metadata.inapp : null,
  };
}

// Homepage sections in page order (src/app/page.tsx → BrainHero, LogoMarquee,
// HowItWorks, Pricing, Explainer: vent → phone → socials → cta; Footer). Keep in step with the page.
const HOME_SECTIONS = ["brain_hero", "logos", "how", "pricing", "explainer", "vent", "phone_canvas", "socials", "cta", "footer"];
// Sections on other live pages (/x, the X ad landing). Any other name seen
// (alpha_apply, waitlist…) is from a retired page or block.
const OTHER_LIVE_SECTIONS = ["x_landing"];

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ── Main fetch ───────────────────────────────────────────────────────────────

// ── Accounts as signups ──────────────────────────────────────────────────────
// The CTA on xyra.dev goes to app.xyra.dev/create-account?src=site_<button>
// + utm_* (last touch) + ft_* / ft_vid / lt_ref (first touch, since 2026-12;
// a phone visitor's "send it to my laptop" link adds h=<token>). The app keeps
// them on user_metadata.signup_attribution; accountAttribution() reads them
// (older accounts: utm_* stands in for the first touch).
// visitor_id: the real xyra.dev visitor id (ft_vid) when the account has one,
// so it joins to its visits exactly; else a synthetic "acct:" id for accounts
// that came through the site (tracked, counted in conversion); null for
// accounts with no site attribution at all (phone app, invite, typed URL).
// Team, test and hidden accounts (isExcluded) are left out.
const ACCOUNT_VISITOR = "acct:";
type AccountRow = WaitlistRow & {
  user_id: string;
  invite: boolean;
  /** True when visitor_id is the account's real ft_vid. */
  joined: boolean;
  /** Last touch at the button: utm_* + this session's referrer host. */
  last: { utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; utm_content: string | null; ref: string | null };
  /** Set for accounts with no site attribution: what the app stored instead. */
  unknownReason: string | null;
};

// Every account (not just the window): the caller splits them into the window
// and the previous window.
// Also returns the hidden people widened to their site visitor ids, so their
// own visits leave the traffic numbers too (hiddenScope, src/lib/hiddenPeople.ts).
async function accountRows(): Promise<{ rows: AccountRow[]; hidden: HiddenScope; owners: Map<string, string> }> {
  const app = supabaseAppAdmin;
  const hiddenList = await loadHiddenPeople();
  if (!app) return { rows: [], hidden: await hiddenScope(hiddenList, [], { visitors: true }), owners: new Map() };
  const users: User[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await app.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      console.error("admin/analytics/listUsers:", error.message);
      break;
    }
    users.push(...data.users);
    if (data.users.length < 1000) break;
  }
  const hidden = await hiddenScope(hiddenList, users, { visitors: true });
  // Codes redeemed in the app (the "have a code?" box, or later), for people
  // whose sign-up didn't carry one (src/lib/codeSource.ts).
  const [codesByUser, owners] = await Promise.all([loadCodesByUser(), loadCodeOwners(users)]);
  const rows: AccountRow[] = [];
  {
    for (const u of users) {
      const email = (u.email ?? "").toLowerCase();
      if (isExcluded(email, hidden, u.id)) continue; // team, test, hidden
      const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
      const provider = typeof u.app_metadata?.provider === "string" ? u.app_metadata.provider : null;
      const a = accountAttribution(meta, provider);
      const invite = accountCode(meta, u.id, codesByUser);
      rows.push({
        user_id: u.id,
        visitor_id: a.visitorId ?? (a.fromSite ? `${ACCOUNT_VISITOR}${u.id}` : null),
        joined: !!a.visitorId,
        first_utm_source: a.first.utm_source,
        first_utm_medium: a.first.utm_medium,
        first_utm_campaign: a.first.utm_campaign,
        first_utm_content: a.first.utm_content,
        first_referrer: a.first.ref,
        first_landing_page: a.first.landing ?? a.src,
        first_ref_code: invite,
        created_at: u.created_at,
        invite: !!invite,
        last: a.last,
        unknownReason: a.unknownReason,
      });
    }
  }
  return { rows: rows.sort((a, b) => a.created_at.localeCompare(b.created_at)), hidden, owners };
}

// ── Event loading ──────────────────────────────────────────────────────────
// Source attribution needs each visitor's true first-ever touch: if only the
// selected window were read, a returning visitor's earliest event inside it
// would pass for their first touch, and their source would change with the
// range picked ("direct" in 7d, "instagram" in 30d). Reading the whole table
// for that made this tab slow (the full history, every request), so:
//   1. read the window + the previous period (deltas) only;
//   2. for the visitors that matter before that (everyone seen in the window,
//      and accounts joined to a visit), read just enough history:
//      - admin_visitor_first_touch (supabase/migrations/2026-12-02-analytics-first-touch.sql)
//        returns one first-touch row per visitor, when applied;
//      - otherwise their own earlier events, by visitor id;
//      - joined accounts always get their full earlier history: the button
//        press that made the account (and its session's entry) can predate it.
// The result feeds the same computation as before, so numbers don't change.

const EVENT_COLS = "visitor_id,session_id,event_name,created_at,path,referrer,utm_source,utm_medium,utm_campaign,utm_content,metadata";
const FIRST_TOUCH_RPC = "admin_visitor_first_touch";
/** Synthetic event name for a first-touch row from the RPC (never matches a real event). */
const FIRST_TOUCH_EVENT = "(first_touch)";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isAdminPath = (e: EventRow) => (e.path ?? "").startsWith("/admin");

/** Events in [fromIso, toIso), oldest first; stable order so pages can load in parallel. */
function eventsBetween(fromIso: string | null, toIso: string | null): Promise<EventRow[]> {
  return fetchAllParallel<EventRow>((from, to) => {
    let q = supabaseAdmin!.from("analytics_events").select(EVENT_COLS);
    if (fromIso) q = q.gte("created_at", fromIso);
    if (toIso) q = q.lt("created_at", toIso);
    return q.order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, to);
  }, "analytics_events");
}

/** Every event of these visitors in [fromIso, beforeIso), by visitor-id chunks in parallel. */
async function historyOf(visitorIds: string[], fromIso: string | null, beforeIso: string): Promise<EventRow[]> {
  const ids = visitorIds.filter(v => UUID_RE.test(v));
  const parts = await mapLimit(chunk(ids, 200), 10, part =>
    fetchAll<EventRow>((from, to) => {
      let q = supabaseAdmin!.from("analytics_events").select(EVENT_COLS).in("visitor_id", part).lt("created_at", beforeIso);
      if (fromIso) q = q.gte("created_at", fromIso);
      return q.order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, to);
    }, "analytics_events/history"),
  );
  return parts.flat();
}

type FirstTouchRow = {
  visitor_id: string;
  session_id: string;
  created_at: string;
  path: string | null;
  referrer: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  clid: string | null;
  inapp: string | null;
};

const isMissingFunction = (e: { code?: string | null; message?: string | null } | null) =>
  !!e && (e.code === "PGRST202" || e.code === "42883" || /could not find the function|function .* does not exist/i.test(e.message ?? ""));

/** One first-touch row per visitor before `beforeIso`, via the RPC. Null when the RPC isn't applied (or fails). */
async function firstTouches(visitorIds: string[], fromIso: string | null, beforeIso: string): Promise<EventRow[] | null> {
  const ids = visitorIds.filter(v => UUID_RE.test(v));
  if (ids.length === 0) return [];
  // ≤ 1000 ids per call: one row per visitor stays under PostgREST's max-rows cap.
  const parts = await mapLimit(chunk(ids, 1000), 4, async part => {
    const { data, error } = await supabaseAdmin!.rpc(FIRST_TOUCH_RPC, { visitor_ids: part, after_ts: fromIso, before_ts: beforeIso });
    if (error) {
      if (!isMissingFunction(error)) console.error(`admin/${FIRST_TOUCH_RPC}:`, error.message);
      return null;
    }
    return (data ?? []) as FirstTouchRow[];
  });
  if (parts.some(p => p === null)) return null;
  return (parts as FirstTouchRow[][]).flat().map(r => ({
    visitor_id: r.visitor_id,
    session_id: r.session_id,
    event_name: FIRST_TOUCH_EVENT,
    created_at: r.created_at,
    path: r.path,
    referrer: r.referrer,
    utm_source: r.utm_source,
    utm_medium: r.utm_medium,
    utm_campaign: r.utm_campaign,
    utm_content: r.utm_content,
    metadata: { clid: r.clid, inapp: r.inapp },
  }));
}

/**
 * The events the dashboard needs, oldest first: everything from `fetchFrom`
 * (window + previous period) plus the earlier history described above.
 * `fetchFrom` null = read from the tracking start (all time).
 */
async function loadEvents(
  fetchFrom: string | null,
  rangeStart: string | null,
  rangeEnd: string | null,
  trackingStart: string | null,
  accountsPromise: Promise<AccountRow[]>,
): Promise<EventRow[]> {
  const from = fetchFrom && trackingStart && trackingStart > fetchFrom ? trackingStart : fetchFrom ?? trackingStart;
  const [range, accounts] = await Promise.all([eventsBetween(from, rangeEnd), accountsPromise]);
  if (!fetchFrom || from !== fetchFrom) return range; // nothing tracked before it

  const inWin = (iso: string) => (!rangeStart || iso >= rangeStart) && (!rangeEnd || iso < rangeEnd);
  const joined = new Set(accounts.filter(w => w.joined && w.visitor_id && inWin(w.created_at)).map(w => w.visitor_id!));
  const need = new Set<string>();
  for (const e of range) if (inWin(e.created_at) && !isAdminPath(e) && !joined.has(e.visitor_id)) need.add(e.visitor_id);

  const [joinedHistory, touches] = await Promise.all([
    historyOf([...joined], trackingStart, fetchFrom),
    firstTouches([...need], trackingStart, fetchFrom),
  ]);
  const earlier = touches ?? (await historyOf([...need], trackingStart, fetchFrom));
  const history = [...joinedHistory, ...earlier].sort((a, b) => a.created_at.localeCompare(b.created_at));
  return [...history, ...range];
}

// Analytics can be a few minutes stale: each range is re-read at most every
// 3 minutes per server instance (generatedAt still says when it was read).
const CACHE_MS = 3 * 60_000;

export async function fetchDashboardData(window: ResolvedWindow): Promise<DashboardData | null> {
  if (!supabaseAdmin) return null;
  const key = `analytics:${window.preset}:${window.startDateCT ?? ""}:${window.endDateCT ?? ""}`;
  return cached(key, CACHE_MS, () => readDashboardData(window));
}

/** Uncached read. `fullHistory` = the pre-2026-12 loader (whole table), kept to check the lean loader against. */
export async function readDashboardData(window: ResolvedWindow, opts: { fullHistory?: boolean } = {}): Promise<DashboardData | null> {
  if (!supabaseAdmin) return null;

  // Inclusive start / exclusive end. Either may be null (open bound).
  const rangeStart = window.startIso;
  const rangeEnd = window.endIso;
  const trackingStart = getTrackingStartDate();

  // Signups = ACCOUNTS made on app.xyra.dev in the window (2026-11-30; this
  // used to read the old waitlist table). See accountRows().
  const now = Date.now();
  const prevWin = previousWindow(rangeStart, rangeEnd, now);
  const inRange = (iso: string, start: string | null, end: string | null) => (!start || iso >= start) && (!end || iso < end);
  const accountsAndHidden = accountRows();
  const accountsPromise = accountsAndHidden.then((a) => a.rows);
  const eventsPromise = opts.fullHistory
    ? eventsBetween(trackingStart, null)
    : loadEvents(prevWin?.startIso ?? rangeStart, rangeStart, rangeEnd, trackingStart, accountsPromise);
  const [loadedEvents, { rows: allAccounts, hidden, owners: codeOwners }, activation] = await Promise.all([eventsPromise, accountsAndHidden, fetchActivation()]);
  // A hidden person's own visits are not traffic either (their accounts are already out).
  const allEvents = hidesNobody(hidden) && hidden.visitorIds.size === 0 ? loadedEvents : loadedEvents.filter((e) => !isHiddenVisitor(hidden, e.visitor_id));
  const appConnected = !!supabaseAppAdmin;
  const waitlist = allAccounts.filter(w => inRange(w.created_at, rangeStart, rangeEnd));
  const isActivated = (w: AccountRow) => activation.aiAt.has(w.user_id);
  // The admin pages share the site layout, so the team's own /admin visits were
  // tracked until 2026-12. They are not traffic.
  const events = allEvents.filter(e => !isAdminPath(e));

  // Events that actually fall inside the selected window (inclusive start,
  // exclusive end). Used for everything EXCEPT source attribution, which needs
  // the full `events` history above to compute each visitor's true first touch.
  const windowedEvents = events.filter(
    e => (!rangeStart || e.created_at >= rangeStart) && (!rangeEnd || e.created_at < rangeEnd)
  );

  // ── Split waitlist: imports vs real; tracked vs legacy ────────
  // 1. Imports (backfilled contacts) are removed from all attribution up front.
  // 2. Of the remaining REAL signups, a row is "tracked" when it has a
  //    visitor_id AND was created after the tracking start date (if set).
  //    Legacy = real but untracked; excluded from conversion rates.
  const importWaitlist = waitlist.filter(isImportSignup);
  const realWaitlist = waitlist.filter(w => !isImportSignup(w));
  const trackedWaitlist = realWaitlist.filter(
    w => w.visitor_id !== null && (!trackingStart || w.created_at >= trackingStart)
  );
  const totalSignups = waitlist.length;
  const importSignups = importWaitlist.length;
  const realSignupCount = realWaitlist.length;
  const trackedSignups = trackedWaitlist.length;
  const legacySignups = realSignupCount - trackedSignups;

  // ── Per-event sets ───────────────────────────────────────────
  // A visitor = someone who loaded a page in the period (2026-12-21), the
  // Funnel's rule: not a tab left open from before, nor the app's sign-up page.
  const allVisitors = new Set(windowedEvents.filter(e => e.event_name === "pageview").map(e => e.visitor_id));
  const allSessions = new Set(windowedEvents.map(e => e.session_id));

  const evVisitors: Record<string, Set<string>> = {};
  for (const e of windowedEvents) {
    (evVisitors[e.event_name] ??= new Set()).add(e.visitor_id);
  }
  const vBy = (name: string) => evVisitors[name]?.size ?? 0;

  const uniqueVisitors = allVisitors.size;
  const totalSessions = allSessions.size;
  // People who pressed a real Start button or sent themselves the laptop link
  // (src/lib/startPress.ts), not pricing / sign in / other buttons.
  // People who already had an account and pressed Start to sign back in are
  // left out (src/lib/startPress.ts returningStarters), as on the Funnel tab.
  const accountAtByVisitor = new Map<string, string>();
  for (const w of realWaitlist) {
    if (!w.joined || !w.visitor_id) continue;
    const k = w.visitor_id.toLowerCase();
    const p = accountAtByVisitor.get(k);
    if (!p || w.created_at < p) accountAtByVisitor.set(k, w.created_at);
  }
  const returning = returningStarters(events, accountAtByVisitor);
  const starters = starterIds(windowedEvents);
  const ctaClickers = Array.from(starters).filter((v) => !returning.has(v)).length;
  // successfulSignups = tracked only. Used in every conversion ratio.
  const successfulSignups = trackedSignups;
  const conversionRate = pct(successfulSignups, uniqueVisitors);
  const ctaToAccountRate = pct(successfulSignups, ctaClickers);
  const handoffEmails = vBy("handoff_success");
  const inviteAccounts = realWaitlist.filter(w => w.invite).length;

  // Accounts with no site attribution, by what the app did store.
  const untrackedByReason: Record<string, number> = {};
  for (const w of realWaitlist) {
    if (w.visitor_id !== null) continue;
    const reason = w.unknownReason ?? "no attribution";
    untrackedByReason[reason] = (untrackedByReason[reason] ?? 0) + 1;
  }
  const untrackedBreakdown = Object.entries(untrackedByReason)
    .map(([reason, count]) => ({ reason, count }))
    .sort((a, b) => b.count - a.count);

  // ── Summary ──────────────────────────────────────────────────
  const summary: Summary = {
    uniqueVisitors,
    ctaToAccountRate,
    handoffEmails,
    inviteAccounts,
    totalSessions,
    ctaClickers,
    successfulSignups,
    totalSignups,
    realSignups: realSignupCount,
    importSignups,
    legacySignups,
    untrackedBreakdown,
    accountsJoinedToVisits: trackedWaitlist.filter(w => w.joined).length,
    conversionRate,
    activated: appConnected ? realWaitlist.filter(isActivated).length : null,
    unknownAccounts: realWaitlist.filter(w => w.visitor_id === null).length,
  };

  // ── Traffic Sources ───────────────────────────────────────────
  // Attribution uses each visitor's true first-ever touch (from the full,
  // unwindowed `events` history) so a visitor's source never changes depending
  // on which date range is selected. We then only count visitors/signups that
  // fall inside the selected window (allVisitors / trackedWaitlist already do).
  // One source model for visitors AND accounts: classifySource() over the
  // visitor's first event (utm, referrer, click ids, in-app browser).
  // A visit only counts as "direct" when none of those exist.
  const rawLabelOf = (utm: string | null, ref: string | null, inApp: string | null) =>
    utm?.toLowerCase().trim() || (ref ? `referrer:${ref}` : inApp ? `in-app:${inApp}` : "direct");
  const visitorFirstSource: Record<string, string> = {};
  const visitorFirstPaid: Record<string, boolean> = {};
  const sourceRaw: Record<string, Set<string>> = {};
  for (const e of events) {
    if (visitorFirstSource[e.visitor_id]) continue;
    const ref = referrerDomain(e.referrer);
    const x = eventExtras(e);
    // Landed on xyra.dev/invite/CODE (or /ref/CODE) with nothing else: the code is the source.
    const src = withCode(normalizeSource(e.utm_source, ref, { ...x, utmMedium: e.utm_medium }), codeFromEvent(e), codeOwners);
    visitorFirstSource[e.visitor_id] = src;
    visitorFirstPaid[e.visitor_id] = classifySource({ utmSource: e.utm_source, utmMedium: e.utm_medium, referrer: ref, ...x }).paid;
    // Raw tags behind the visitors this window counts (not every visitor ever).
    if (allVisitors.has(e.visitor_id)) (sourceRaw[src] ??= new Set()).add(rawLabelOf(e.utm_source, ref, x.inApp));
  }
  const sourceVisitors: Record<string, Set<string>> = {};
  const sourcePaid: Record<string, number> = {};
  for (const vid of allVisitors) {
    const src = visitorFirstSource[vid] ?? "direct";
    (sourceVisitors[src] ??= new Set()).add(vid);
    if (visitorFirstPaid[vid]) sourcePaid[src] = (sourcePaid[src] ?? 0) + 1;
  }
  // An account's source: its visitor's first touch when ft_vid joins it to
  // tracked visits (exactly what the visitors column used), else its own
  // first-touch tags. Accounts with no site attribution go to "unknown".
  const accountSource = (w: AccountRow): string => {
    if (w.visitor_id === null) return withCode("unknown", w.first_ref_code, codeOwners);
    if (w.joined && visitorFirstSource[w.visitor_id]) return withCode(visitorFirstSource[w.visitor_id], w.first_ref_code, codeOwners);
    return withCode(normalizeSource(w.first_utm_source, w.first_referrer, { utmMedium: w.first_utm_medium }), w.first_ref_code, codeOwners);
  };
  // Was the account's first touch a paid click? Same signal as the visitors column.
  const accountPaid = (w: AccountRow): boolean => {
    if (w.visitor_id === null) return false;
    if (w.joined && w.visitor_id in visitorFirstPaid) return visitorFirstPaid[w.visitor_id];
    return classifySource({ utmSource: w.first_utm_source, utmMedium: w.first_utm_medium, referrer: w.first_referrer }).paid;
  };
  const sourceSignups: Record<string, number> = {};
  const sourcePaidSignups: Record<string, number> = {};
  const sourceActivated: Record<string, number> = {};
  for (const w of trackedWaitlist) {
    const src = accountSource(w);
    sourceSignups[src] = (sourceSignups[src] ?? 0) + 1;
    if (accountPaid(w)) sourcePaidSignups[src] = (sourcePaidSignups[src] ?? 0) + 1;
    if (isActivated(w)) sourceActivated[src] = (sourceActivated[src] ?? 0) + 1;
    (sourceRaw[src] ??= new Set()).add(rawLabelOf(w.first_utm_source, w.first_referrer, null));
  }
  // No site visit but a code (typed in the app, or an invite link opened on the
  // phone app): the code's own row, outside conversion like "unknown".
  for (const w of realWaitlist) {
    if (w.visitor_id !== null || !w.first_ref_code) continue;
    const src = accountSource(w);
    sourceSignups[src] = (sourceSignups[src] ?? 0) + 1;
    if (isActivated(w)) sourceActivated[src] = (sourceActivated[src] ?? 0) + 1;
    (sourceRaw[src] ??= new Set()).add(`code ${w.first_ref_code}, no site visit`);
  }
  const untracked = realWaitlist.filter(w => w.visitor_id === null && !w.first_ref_code);
  if (untracked.length > 0) {
    // Not in conversion (no visit to convert from): its own row so totals add up.
    sourceSignups.unknown = untracked.length;
    sourceActivated.unknown = untracked.filter(isActivated).length;
    sourceRaw.unknown = new Set(untrackedBreakdown.map(r => `${r.reason} (${r.count})`));
  }
  const allSrcs = new Set([...Object.keys(sourceVisitors), ...Object.keys(sourceSignups)]);
  const trafficSources: TrafficSource[] = Array.from(allSrcs)
    .map(src => {
      const visitors = sourceVisitors[src]?.size ?? 0;
      const signups = sourceSignups[src] ?? 0;
      const rawSources = Array.from(sourceRaw[src] ?? []).sort();
      return {
        source: src,
        rawSources,
        visitors,
        signups,
        conversionRate: pct(signups, visitors),
        paidVisitors: sourcePaid[src] ?? 0,
        paidSignups: sourcePaidSignups[src] ?? 0,
        activated: appConnected ? sourceActivated[src] ?? 0 : null,
      };
    })
    .sort((a, b) => (a.source === "unknown" ? 1 : 0) - (b.source === "unknown" ? 1 : 0) || b.signups - a.signups || b.visitors - a.visitors);

  // ── CTA Performance ──────────────────────────────────────────
  const ctaMap: Record<string, { clicks: number; clickers: Set<string> }> = {};
  for (const e of windowedEvents.filter(e => e.event_name === "cta_click")) {
    const key = `${str(e.metadata?.cta_location) || "unknown"}__${str(e.metadata?.button_label) || "unknown"}`;
    const entry = (ctaMap[key] ??= { clicks: 0, clickers: new Set() });
    entry.clicks++;
    entry.clickers.add(e.visitor_id);
  }
  const ctaPerformance: CtaRow[] = Object.entries(ctaMap)
    .map(([key, v]) => {
      const [location, label] = key.split("__");
      return { location, label, clicks: v.clicks, uniqueClickers: v.clickers.size };
    })
    .sort((a, b) => b.clicks - a.clicks);

  // ── Section Engagement ───────────────────────────────────────
  // section_view fires once per session when a section is SEEN on screen
  // (useSectionView), not clicked. Each share is of the sessions that viewed
  // the page the section sits on (a section on a small page against all
  // sessions reads like a click rate).
  const pathOf = (e: EventRow) => (e.path ?? "").split("?")[0].split("#")[0] || "/";
  const pageSessions: Record<string, Set<string>> = {};
  for (const e of windowedEvents) {
    if (e.event_name === "pageview") (pageSessions[pathOf(e)] ??= new Set()).add(e.session_id);
  }
  const sectionMap: Record<string, { page: Record<string, number>; sessions: Set<string> }> = {};
  for (const e of windowedEvents.filter(e => e.event_name === "section_view")) {
    const name = str(e.metadata?.section_name);
    if (!name || name === "undefined") continue; // old builds sent no name
    const m = (sectionMap[name] ??= { page: {}, sessions: new Set() });
    m.sessions.add(e.session_id);
    m.page[pathOf(e)] = (m.page[pathOf(e)] ?? 0) + 1;
  }
  // Home sections first in page order, then other live pages, then retired names.
  const live = new Set([...HOME_SECTIONS, ...OTHER_LIVE_SECTIONS]);
  const sectionNames = [...HOME_SECTIONS, ...OTHER_LIVE_SECTIONS, ...Object.keys(sectionMap).filter(s => !live.has(s)).sort()];
  const sectionEngagement: SectionRow[] = sectionNames.map(s => {
    const m = sectionMap[s];
    const page = m ? Object.entries(m.page).sort((a, b) => b[1] - a[1])[0][0] : "/";
    const n = m?.sessions.size ?? 0;
    return { section: s, page, retired: !live.has(s), uniqueSessions: n, pctOfSessions: pct(n, pageSessions[page]?.size ?? 0) };
  });

  // ── Scroll Depth (homepage) ──────────────────────────────────
  // Of the sessions that viewed "/", how far down it they scrolled. Mixing every
  // page made a short page and a long one look like one number.
  const homeSessions = pageSessions["/"]?.size ?? 0;
  const scrollMap: Record<number, Set<string>> = {};
  for (const e of windowedEvents.filter(e => e.event_name === "scroll_depth" && pathOf(e) === "/")) {
    const threshold = typeof e.metadata?.threshold === "number" ? e.metadata.threshold : 0;
    (scrollMap[threshold] ??= new Set()).add(e.session_id);
  }
  const scrollDepth: ScrollRow[] = [25, 50, 75, 90].map(t => ({
    threshold: t,
    sessions: scrollMap[t]?.size ?? 0,
    of: homeSessions,
    pctOfSessions: pct(scrollMap[t]?.size ?? 0, homeSessions),
  }));

  // ── Engagement: engaged time, bounce, outbound links ──────────
  const engagedBySession: Record<string, number> = {};
  const engagedByPath: Record<string, number> = {};
  const pageviewsBySession: Record<string, number> = {};
  const pageviewsByPath: Record<string, number> = {};
  const outboundMap: Record<string, { clicks: number; clickers: Set<string> }> = {};
  for (const e of windowedEvents) {
    if (e.event_name === "page_engaged") {
      const ms = typeof e.metadata?.ms === "number" ? e.metadata.ms : 0;
      engagedBySession[e.session_id] = (engagedBySession[e.session_id] ?? 0) + ms;
      const p = e.path ?? "(unknown)";
      engagedByPath[p] = (engagedByPath[p] ?? 0) + ms;
    } else if (e.event_name === "pageview") {
      pageviewsBySession[e.session_id] = (pageviewsBySession[e.session_id] ?? 0) + 1;
      const p = e.path ?? "(unknown)";
      pageviewsByPath[p] = (pageviewsByPath[p] ?? 0) + 1;
    } else if (e.event_name === "outbound_click") {
      const host = str(e.metadata?.host) || "unknown";
      const o = (outboundMap[host] ??= { clicks: 0, clickers: new Set() });
      o.clicks++;
      o.clickers.add(e.visitor_id);
    }
  }
  const timedSessions = Object.keys(engagedBySession);
  const engagedSecs = timedSessions.map(s => engagedBySession[s] / 1000);
  const bounces = timedSessions.filter(s => (pageviewsBySession[s] ?? 1) <= 1 && engagedBySession[s] < 10_000).length;
  const engagement: EngagementData = {
    sessionsWithTiming: timedSessions.length,
    medianEngagedSec: Math.round(median(engagedSecs)),
    avgEngagedSec: engagedSecs.length ? Math.round(engagedSecs.reduce((a, b) => a + b, 0) / engagedSecs.length) : 0,
    bounces,
    bounceRate: pct(bounces, timedSessions.length),
    pages: Object.keys(engagedByPath)
      .map(path => ({ path, views: pageviewsByPath[path] ?? 0, avgEngagedSec: Math.round(engagedByPath[path] / 1000 / Math.max(1, pageviewsByPath[path] ?? 1)) }))
      .sort((a, b) => b.views - a.views)
      .slice(0, 15),
    outbound: Object.entries(outboundMap)
      .map(([host, o]) => ({ host, clicks: o.clicks, uniqueClickers: o.clickers.size }))
      .sort((a, b) => b.clicks - a.clicks),
  };

  // ── Referrals: visit tracking (credited signups are computed later, once
  // the conversion-event attribution loop below has run — see refCreditMap).
  const refVisitors: Record<string, Set<string>> = {};
  const refSessions: Record<string, Set<string>> = {};
  const refFirstSeen: Record<string, string> = {};
  const refLastSeen: Record<string, string> = {};
  for (const e of windowedEvents.filter(e => e.event_name === "ref_link_visit")) {
    const code = str(e.metadata?.ref_code) || "unknown";
    (refVisitors[code] ??= new Set()).add(e.visitor_id);
    (refSessions[code] ??= new Set()).add(e.session_id);
    refFirstSeen[code] = minStr(refFirstSeen[code] ?? null, e.created_at);
    refLastSeen[code] = maxStr(refLastSeen[code] ?? null, e.created_at);
  }
  const refCreditMap: Record<string, { signups: number; matchedSignups: number; firstSignupAt: string | null; lastSignupAt: string | null }> = {};

  // ── Campaign / Session Attribution ────────────────────────────
  // Unlike Traffic Sources (deduped to one row per visitor's true first-ever
  // touch), this table is session-level and intentionally granular: the same
  // visitor can land in multiple rows if they arrived through multiple
  // distinct links/sessions in this window. That's expected — this table
  // answers "which specific link/post/DM/QR drove this visit", not "what
  // channel originally acquired this visitor".
  type CampaignTouch = {
    utm_source: string | null;
    utm_medium: string | null;
    utm_campaign: string | null;
    utm_content: string | null;
    ref_code: string | null;
    referrer_domain: string | null;
    landing_path: string | null;
    // Source signals only (not part of the row key): click-id names, in-app browser.
    click_ids?: string | null;
    in_app?: string | null;
  };
  type CampaignBucket = CampaignTouch & { visitors: Set<string>; sessions: Set<string>; signups: number; approxSignups: number };

  function campaignKey(t: CampaignTouch): string {
    return [t.utm_source, t.utm_medium, t.utm_campaign, t.utm_content, t.ref_code, t.referrer_domain, t.landing_path]
      .map(v => v ?? "")
      .join("");
  }

  // The clean marketing identity for a touch — normalized source, raw
  // medium/campaign/content/ref_code, deliberately excluding referrer domain
  // and landing path (those are debug-only signals, not campaign identity).
  type MarketingTouch = { source: string; medium: string | null; campaign: string | null; content: string | null; refCode: string | null };
  // Debug-only context carried alongside each bucket so confusing rows (e.g.
  // multiple Instagram link-in-bio variants) can be traced back to their raw
  // origin without cluttering the main table. Never shown as a clean signal.
  type MarketingDebug = {
    firstSeen: string | null;
    lastSeen: string | null;
    firstSignupAt: string | null;
    lastSignupAt: string | null;
    rawSources: Set<string>;
    sampleLandingPath: string | null;
    sampleReferrerDomain: string | null;
  };
  type MarketingBucket = MarketingTouch & MarketingDebug & { visitors: Set<string>; sessions: Set<string>; signups: number; approxSignups: number };

  function newMarketingBucket(m: MarketingTouch): MarketingBucket {
    return {
      ...m,
      visitors: new Set(),
      sessions: new Set(),
      signups: 0,
      approxSignups: 0,
      firstSeen: null,
      lastSeen: null,
      firstSignupAt: null,
      lastSignupAt: null,
      rawSources: new Set(),
      sampleLandingPath: null,
      sampleReferrerDomain: null,
    };
  }

  function minStr(a: string | null, b: string): string {
    return a === null || b < a ? b : a;
  }
  function maxStr(a: string | null, b: string): string {
    return a === null || b > a ? b : a;
  }

  function toMarketingTouch(t: CampaignTouch): MarketingTouch {
    return {
      source: withCode(normalizeSource(t.utm_source, t.referrer_domain, { clickIds: t.click_ids, inApp: t.in_app, utmMedium: t.utm_medium }), t.ref_code ?? codeFromPath(t.landing_path), codeOwners),
      medium: t.utm_medium,
      campaign: t.utm_campaign,
      content: t.utm_content,
      refCode: t.ref_code ?? codeFromPath(t.landing_path),
    };
  }

  // Pure direct/unknown traffic (no medium/campaign/content/ref code at all)
  // collapses into one canonical "direct" row rather than many near-empty
  // ones. Anything with even one piece of marketing identity — including a
  // referral code on otherwise-direct traffic — keeps its own row.
  function marketingKey(m: MarketingTouch): string {
    const isPureDirect = m.source === "direct" && !m.medium && !m.campaign && !m.content && !m.refCode;
    if (isPureDirect) return "direct";
    return [m.source, m.medium, m.campaign, m.content, m.refCode].map(v => v ?? "").join("");
  }

  // Entry touch per session = the session's earliest event (windowedEvents is
  // already ordered ascending by created_at, so "first seen" = earliest).
  type SessionTouch = CampaignTouch & { visitor_id: string; created_at: string };
  const entryOf = (e: EventRow): SessionTouch => {
    const x = eventExtras(e);
    return {
      utm_source: e.utm_source,
      utm_medium: e.utm_medium,
      utm_campaign: e.utm_campaign,
      utm_content: e.utm_content,
      ref_code: null,
      referrer_domain: referrerDomain(e.referrer),
      landing_path: e.path,
      click_ids: x.clickIds,
      in_app: x.inApp,
      visitor_id: e.visitor_id,
      created_at: e.created_at,
    };
  };
  const sessionEntry: Record<string, SessionTouch> = {};
  for (const e of windowedEvents) {
    if (!sessionEntry[e.session_id]) sessionEntry[e.session_id] = entryOf(e);
  }
  // Same, over the full history: an account made in the window may have
  // pressed its button in a session that started before the window.
  const anySessionEntry: Record<string, SessionTouch> = {};
  for (const e of events) {
    if (!anySessionEntry[e.session_id]) anySessionEntry[e.session_id] = entryOf(e);
  }
  // A ref_link_visit anywhere in the session attaches that ref code to it.
  for (const e of events) {
    if (e.event_name === "ref_link_visit") {
      const code = str(e.metadata?.ref_code) || null;
      if (code && sessionEntry[e.session_id]) sessionEntry[e.session_id].ref_code = code;
      if (code && anySessionEntry[e.session_id]) anySessionEntry[e.session_id].ref_code = code;
    }
  }

  const campaignMap: Record<string, CampaignBucket> = {};
  const marketingMap: Record<string, MarketingBucket> = {};
  for (const t of Object.values(sessionEntry)) {
    const key = campaignKey(t);
    (campaignMap[key] ??= { ...t, visitors: new Set(), sessions: new Set(), signups: 0, approxSignups: 0 }).visitors.add(t.visitor_id);

    const m = toMarketingTouch(t);
    const mKey = marketingKey(m);
    const mBucket = (marketingMap[mKey] ??= newMarketingBucket(m));
    mBucket.visitors.add(t.visitor_id);
    mBucket.firstSeen = minStr(mBucket.firstSeen, t.created_at);
    mBucket.lastSeen = maxStr(mBucket.lastSeen, t.created_at);
    mBucket.rawSources.add(t.utm_source ?? "(none)");
    if (!mBucket.sampleLandingPath && t.landing_path) mBucket.sampleLandingPath = t.landing_path;
    if (!mBucket.sampleReferrerDomain && t.referrer_domain) mBucket.sampleReferrerDomain = t.referrer_domain;
  }
  for (const [sid, t] of Object.entries(sessionEntry)) {
    campaignMap[campaignKey(t)].sessions.add(sid);
    marketingMap[marketingKey(toMarketingTouch(t))].sessions.add(sid);
  }

  // Accounts are matched to the session that produced them. An account with
  // ft_vid (sign-up links since 2026-12) is the visitor itself: its last
  // button press (cta_click / handoff_success) before the account was made
  // names the session, and the account is credited to that session's entry
  // touch, the same key its visit is counted under. Older accounts (no ft_vid)
  // use the tags the visit had when the button was pressed (utm_* + lt_ref),
  // which is exact too. Only an ft_vid account whose press wasn't tracked
  // (ad blocker, opted out) is approximate.
  // (Replaces the waitlist-era match on waitlist_email_success events, which
  // app accounts never fire.)
  const pressesByVisitor: Record<string, EventRow[]> = {};
  for (const e of events) {
    if (e.event_name === "cta_click" || e.event_name === "handoff_success") (pressesByVisitor[e.visitor_id] ??= []).push(e);
  }

  for (const w of trackedWaitlist) {
    if (!w.visitor_id) continue;
    const press = w.joined
      ? (pressesByVisitor[w.visitor_id] ?? []).filter(e => e.created_at <= w.created_at).pop()
      : undefined;
    const pressed = press ? anySessionEntry[press.session_id] : undefined;
    const isApprox = w.joined && !pressed;
    const t: CampaignTouch = pressed
      ? {
          utm_source: pressed.utm_source,
          utm_medium: pressed.utm_medium,
          utm_campaign: pressed.utm_campaign,
          utm_content: pressed.utm_content,
          ref_code: pressed.ref_code,
          referrer_domain: pressed.referrer_domain,
          landing_path: pressed.landing_path,
          click_ids: pressed.click_ids,
          in_app: pressed.in_app,
        }
      : {
          utm_source: w.last.utm_source,
          utm_medium: w.last.utm_medium,
          utm_campaign: w.last.utm_campaign,
          utm_content: w.last.utm_content,
          ref_code: w.first_ref_code,
          referrer_domain: referrerDomain(w.last.ref),
          landing_path: w.first_landing_page,
        };
    const key = campaignKey(t);
    const bucket = (campaignMap[key] ??= { ...t, visitors: new Set(), sessions: new Set(), signups: 0, approxSignups: 0 });
    bucket.signups += 1;
    if (isApprox) bucket.approxSignups += 1;

    if (t.ref_code) {
      const rc = (refCreditMap[t.ref_code] ??= { signups: 0, matchedSignups: 0, firstSignupAt: null, lastSignupAt: null });
      rc.signups += 1;
      if (!isApprox) rc.matchedSignups += 1;
      rc.firstSignupAt = minStr(rc.firstSignupAt, w.created_at);
      rc.lastSignupAt = maxStr(rc.lastSignupAt, w.created_at);
    }

    const m = toMarketingTouch(t);
    const mKey = marketingKey(m);
    const mBucket = (marketingMap[mKey] ??= newMarketingBucket(m));
    mBucket.signups += 1;
    if (isApprox) mBucket.approxSignups += 1;
    mBucket.firstSignupAt = minStr(mBucket.firstSignupAt, w.created_at);
    mBucket.lastSignupAt = maxStr(mBucket.lastSignupAt, w.created_at);
    mBucket.rawSources.add(t.utm_source ?? "(none)");
    if (!mBucket.sampleLandingPath && t.landing_path) mBucket.sampleLandingPath = t.landing_path;
    if (!mBucket.sampleReferrerDomain && t.referrer_domain) mBucket.sampleReferrerDomain = t.referrer_domain;
  }

  // A code can have attributed signups with zero tracked visitors (visit
  // never tracked) or visitors with zero attributed signups (no one
  // converted yet) — both are valid, so the rate is only meaningful when
  // there's a real denominator and the numerator doesn't exceed it.
  function refConversion(visitors: number, attributed: number): { rate: number | null; label: string } {
    if (visitors === 0) return { rate: null, label: attributed > 0 ? "N/A*" : "—" };
    if (attributed > visitors) return { rate: null, label: ">100%*" };
    const rate = pct(attributed, visitors);
    return { rate, label: `${rate}%` };
  }

  const allRefCodes = new Set([...Object.keys(refVisitors), ...Object.keys(refCreditMap)]);
  const referrals: ReferralRow[] = Array.from(allRefCodes)
    .map(code => {
      const visitors = refVisitors[code]?.size ?? 0;
      const sessions = refSessions[code]?.size ?? 0;
      const credit = refCreditMap[code];
      const attributedSignups = credit?.signups ?? 0;
      const matchedSignups = credit?.matchedSignups ?? 0;
      const { rate, label } = refConversion(visitors, attributedSignups);
      return {
        refCode: code,
        visitors,
        sessions,
        attributedSignups,
        matchedSignups,
        firstVisit: refFirstSeen[code] ?? null,
        lastVisit: refLastSeen[code] ?? null,
        firstSignupAt: credit?.firstSignupAt ?? null,
        lastSignupAt: credit?.lastSignupAt ?? null,
        conversionRate: rate,
        conversionLabel: label,
      };
    })
    .sort((a, b) => b.attributedSignups - a.attributedSignups || b.visitors - a.visitors);

  const cleanMarketingBuckets = Object.values(marketingMap).filter(
    b => !isTestArtifact(b.source, b.medium, b.campaign, b.content)
  );

  // Roll every campaign-tuple bucket up to its normalized source, deduping
  // visitors/sessions across tuples (e.g. a visitor with both a link_in_bio
  // and a paid_social touch under "instagram" should only count once).
  const sourceTotalMap: Record<string, { visitors: Set<string>; sessions: Set<string>; signups: number; approxSignups: number }> = {};
  for (const b of cleanMarketingBuckets) {
    const t = (sourceTotalMap[b.source] ??= { visitors: new Set(), sessions: new Set(), signups: 0, approxSignups: 0 });
    for (const v of b.visitors) t.visitors.add(v);
    for (const s of b.sessions) t.sessions.add(s);
    t.signups += b.signups;
    t.approxSignups += b.approxSignups;
  }
  const marketingSourceTotals: MarketingSourceTotal[] = Object.entries(sourceTotalMap)
    .map(([source, t]) => ({
      source,
      visitors: t.visitors.size,
      sessions: t.sessions.size,
      signups: t.signups,
      approxSignups: t.approxSignups,
      conversionRate: pct(t.signups, t.visitors.size),
    }))
    .sort((a, b) => b.signups - a.signups || b.visitors - a.visitors);

  // Cluster the campaign-tuple breakdown by source (in source-total order),
  // so the table reads as "source, then its campaigns" without needing
  // nested/indented rows.
  const sourceRank: Record<string, number> = {};
  marketingSourceTotals.forEach((s, i) => (sourceRank[s.source] = i));

  const allMarketingRows: MarketingRow[] = cleanMarketingBuckets.map(b => ({
    source: b.source,
    medium: b.medium,
    campaign: b.campaign,
    content: b.content,
    refCode: b.refCode,
    visitors: b.visitors.size,
    sessions: b.sessions.size,
    signups: b.signups,
    approxSignups: b.approxSignups,
    conversionRate: pct(b.signups, b.visitors.size),
  }));

  // Rows with zero tracked visitors/sessions are signups whose converting
  // session (or fallback first-touch tuple) never matched a tracked
  // analytics_events session — almost always missing tracking data, not a
  // campaign that converted at 0 visitors. Surfaced separately so the main
  // table never implies that.
  const marketing: MarketingRow[] = allMarketingRows
    .filter(r => r.visitors > 0 || r.sessions > 0)
    .sort((a, b) => sourceRank[a.source] - sourceRank[b.source] || b.signups - a.signups || b.visitors - a.visitors);

  const unmatchedSignups: UnmatchedSignupRow[] = allMarketingRows
    .filter(r => r.visitors === 0 && r.sessions === 0 && r.signups > 0)
    .map(r => ({ source: r.source, medium: r.medium, campaign: r.campaign, content: r.content, refCode: r.refCode, signups: r.signups }))
    .sort((a, b) => b.signups - a.signups);

  // Full debug context per marketing row — traffic date range, signup date
  // range, and sample raw values — so a confusing row (e.g. two different
  // Instagram link-in-bio variants) can be traced back to its origin without
  // cluttering the main breakdown table above. Includes 0-visitor rows too.
  const marketingDebug: MarketingRowDebug[] = cleanMarketingBuckets
    .map(b => ({
      source: b.source,
      medium: b.medium,
      campaign: b.campaign,
      content: b.content,
      refCode: b.refCode,
      visitors: b.visitors.size,
      sessions: b.sessions.size,
      signups: b.signups,
      approxSignups: b.approxSignups,
      firstSeen: b.firstSeen,
      lastSeen: b.lastSeen,
      firstSignupAt: b.firstSignupAt,
      lastSignupAt: b.lastSignupAt,
      rawSources: Array.from(b.rawSources).sort(),
      sampleLandingPath: b.sampleLandingPath,
      sampleReferrerDomain: b.sampleReferrerDomain,
    }))
    .sort((a, b) => sourceRank[a.source] - sourceRank[b.source] || b.signups - a.signups || b.visitors - a.visitors);

  const campaigns: CampaignRow[] = Object.values(campaignMap)
    .map(b => ({
      utmSource: b.utm_source,
      utmMedium: b.utm_medium,
      utmCampaign: b.utm_campaign,
      utmContent: b.utm_content,
      refCode: b.ref_code,
      landingPath: b.landing_path,
      referrerDomain: b.referrer_domain,
      visitors: b.visitors.size,
      sessions: b.sessions.size,
      signups: b.signups,
      approxSignups: b.approxSignups,
      conversionRate: pct(b.signups, b.visitors.size),
    }))
    .sort((a, b) => b.sessions - a.sessions || b.signups - a.signups);

  // ── Signups over time (per Chicago day, gap-filled) ────────────
  // Signups = real (non-import) waitlist rows in the window, bucketed by the
  // Chicago calendar day they were created. Visitors = distinct tracked
  // visitors with any event that day. Both are gap-filled across the observed
  // range so quiet days render as zero rather than collapsing the axis.
  const signupsByDay: Record<string, number> = {};
  const siteSignupsByDay: Record<string, number> = {};
  const activatedByDay: Record<string, number> = {};
  const trackedSet = new Set(trackedWaitlist);
  for (const w of realWaitlist) {
    const k = chicagoDayKey(w.created_at);
    signupsByDay[k] = (signupsByDay[k] ?? 0) + 1;
    if (trackedSet.has(w)) siteSignupsByDay[k] = (siteSignupsByDay[k] ?? 0) + 1;
    if (isActivated(w)) activatedByDay[k] = (activatedByDay[k] ?? 0) + 1;
  }
  const dailyVisitors = (evs: EventRow[]) => {
    const m: Record<string, Set<string>> = {};
    for (const e of evs) (m[chicagoDayKey(e.created_at)] ??= new Set()).add(e.visitor_id);
    return m;
  };
  const visitorsByDay = dailyVisitors(windowedEvents);
  const weekVisitors: Record<string, Set<string>> = {};
  for (const e of windowedEvents) (weekVisitors[mondayOf(chicagoDayKey(e.created_at))] ??= new Set()).add(e.visitor_id);
  const visitorsByWeek = Object.fromEntries(Object.entries(weekVisitors).map(([wk, v]) => [wk, v.size]));
  // Same per week for Start presses (people, as summary.ctaClickers counts them).
  const weekStarters: Record<string, Set<string>> = {};
  for (const e of windowedEvents) if (starters.has(e.visitor_id) && !returning.has(e.visitor_id) && (startKind(e) !== null || e.event_name === INVITE_JOIN || e.event_name === "signup_view")) (weekStarters[mondayOf(chicagoDayKey(e.created_at))] ??= new Set()).add(e.visitor_id);
  const startersByWeek = Object.fromEntries(Object.entries(weekStarters).map(([wk, v]) => [wk, v.size]));
  // Accounts that came in with a code, per Chicago day (summary.inviteAccounts by day).
  const codeAccountsByDay: Record<string, number> = {};
  for (const w of realWaitlist) if (w.invite) codeAccountsByDay[chicagoDayKey(w.created_at)] = (codeAccountsByDay[chicagoDayKey(w.created_at)] ?? 0) + 1;
  // A bounded window spans every Chicago day in it (quiet days are zeros, and
  // day i lines up with day i of the previous window); "all time" spans the
  // days that have data.
  const nowIso = new Date(now).toISOString();
  const lastInstant = (endIso: string | null) => (endIso ? new Date(Date.parse(endIso) - 1).toISOString() : nowIso);
  const dayKeys = [...Object.keys(signupsByDay), ...Object.keys(visitorsByDay)].sort();
  const firstDay = rangeStart ? chicagoDayKey(rangeStart) : dayKeys[0];
  const lastDay = rangeStart ? chicagoDayKey(lastInstant(rangeEnd)) : dayKeys[dayKeys.length - 1];
  const signupsOverTime: TimePoint[] = firstDay && lastDay
    ? enumerateChicagoDays(firstDay, lastDay).map(date => ({
        date,
        signups: signupsByDay[date] ?? 0,
        siteSignups: siteSignupsByDay[date] ?? 0,
        activated: activatedByDay[date] ?? 0,
        visitors: visitorsByDay[date]?.size ?? 0,
      }))
    : [];
  const accountDays: AccountDay[] = realWaitlist.map(w => ({ day: chicagoDayKey(w.created_at), source: accountSource(w) }));

  // ── Previous window (same length, ending where this one starts) ──
  let prev: PrevPeriod | null = null;
  let sitePrev: SiteHeadline | null = null;
  if (prevWin) {
    const prevEvents = events.filter(e => inRange(e.created_at, prevWin.startIso, prevWin.endIso));
    sitePrev = siteHeadline(prevEvents);
    const prevReal = allAccounts.filter(w => inRange(w.created_at, prevWin.startIso, prevWin.endIso) && !isImportSignup(w));
    const prevByDay = dailyVisitors(prevEvents);
    const prevDays = enumerateChicagoDays(chicagoDayKey(prevWin.startIso), chicagoDayKey(lastInstant(prevWin.endIso)));
    prev = {
      startIso: prevWin.startIso,
      endIso: prevWin.endIso,
      uniqueVisitors: new Set(prevEvents.map(e => e.visitor_id)).size,
      realSignups: prevReal.length,
      successfulSignups: prevReal.filter(w => w.visitor_id !== null && (!trackingStart || w.created_at >= trackingStart)).length,
      activated: appConnected ? prevReal.filter(isActivated).length : null,
      visitorsByDay: prevDays.map(d => prevByDay[d]?.size ?? 0),
    };
  }
  const totalSourceSignups = marketingSourceTotals.reduce((s, r) => s + r.signups, 0);

  // ── Campaign performance (utm_campaign rollup) ─────────────────
  const campaignAgg: Record<string, { campaign: string; source: string; visitors: Set<string>; signups: number }> = {};
  for (const b of cleanMarketingBuckets) {
    if (!b.campaign) continue;
    const key = `${b.source}||${b.campaign}`;
    const c = (campaignAgg[key] ??= { campaign: b.campaign, source: b.source, visitors: new Set(), signups: 0 });
    for (const v of b.visitors) c.visitors.add(v);
    c.signups += b.signups;
  }
  const campaignPerformance: CampaignPerfRow[] = Object.values(campaignAgg)
    .map(c => ({
      campaign: c.campaign,
      source: c.source,
      visitors: c.visitors.size,
      signups: c.signups,
      conversionRate: pct(c.signups, c.visitors.size),
      pctOfSignups: pct(c.signups, totalSourceSignups),
    }))
    .sort((a, b) => b.signups - a.signups || b.visitors - a.visitors);

  // ── Content / creative performance (utm_content rollup) ────────
  // Grouped by source + content so each ad/post/creative is its own row. This
  // is the table that makes per-ad analysis work once ads ship a unique
  // utm_content (e.g. graveyard_v2, prof_promo_v2).
  const contentAgg: Record<string, { content: string; source: string; campaign: string | null; visitors: Set<string>; signups: number }> = {};
  for (const b of cleanMarketingBuckets) {
    if (!b.content) continue;
    const key = `${b.source}||${b.content}`;
    const c = (contentAgg[key] ??= { content: b.content, source: b.source, campaign: b.campaign, visitors: new Set(), signups: 0 });
    for (const v of b.visitors) c.visitors.add(v);
    c.signups += b.signups;
  }
  const contentPerformance: ContentRow[] = Object.values(contentAgg)
    .map(c => ({
      content: c.content,
      source: c.source,
      campaign: c.campaign,
      visitors: c.visitors.size,
      signups: c.signups,
      conversionRate: pct(c.signups, c.visitors.size),
    }))
    .sort((a, b) => b.signups - a.signups || b.visitors - a.visitors);

  return {
    summary,
    trafficSources,
    ctaPerformance,
    sectionEngagement,
    scrollDepth,
    engagement,
    homeJourney: buildHomeJourney(windowedEvents),
    site: buildSite(windowedEvents),
    sitePrev,
    referrals,
    marketingSourceTotals,
    marketing,
    unmatchedSignups,
    marketingDebug,
    campaigns,
    signupsOverTime,
    visitorsByWeek,
    startersByWeek,
    codeAccountsByDay,
    accountDays,
    campaignPerformance,
    contentPerformance,
    prev,
    appConnected,
    activationLive: activation.view !== null,
    generatedAt: now,
    window,
    trackingStartDate: trackingStart,
  };
}
