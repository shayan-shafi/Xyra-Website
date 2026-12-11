// First-party anonymous analytics utility.
//
// - All identifiers are random UUIDs generated locally; we never collect email,
//   name, IP, user-agent, or any free-form input. (The X ad pixel and the
//   server-side X Conversion API at the bottom of this file are separate,
//   consent-gated, and do send hashed email / IP / user-agent to X.)
// - Visitor identity lives in localStorage; session rotates after 30 min idle.
// - Tracking is gated by an opt-out flag and by navigator.doNotTrack.
// - Events are sent via sendBeacon when available, with a keepalive fetch
//   fallback so they survive page-unload.

const VISITOR_KEY = "xyra_visitor_id";
const SESSION_ID_KEY = "xyra_session_id";
const SESSION_LAST_KEY = "xyra_session_last";
const FIRST_TOUCH_KEY = "xyra_first_touch";
const OPT_OUT_KEY = "xyra_analytics_opt_out";
const CONSENT_SEEN_KEY = "xyra_consent_seen";
const ONCE_SESSION_KEY = "xyra_session_once";
const SESSION_REF_KEY = "xyra_session_ref";

const SESSION_TIMEOUT_MS = 30 * 60 * 1000; // 30 minutes
const ENDPOINT = "/api/analytics";

// Click-id parameter NAMES we note on a landing (never their values): they
// tell paid clicks apart (gclid, twclid…) and Meta taps (fbclid).
const CLICK_ID_PARAMS = ["gclid", "gbraid", "wbraid", "dclid", "msclkid", "twclid", "ttclid", "li_fat_id", "fbclid"];

export type FirstTouch = {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  referrer: string | null;
  landing_page: string | null;
  ref_code: string | null;
  /** ISO time the first touch was captured (missing on first touches stored before 2026-12). */
  at?: string | null;
  /** Ad click-id parameter names on the first landing URL, e.g. ["gclid"]. */
  click_ids?: string[];
};

export type CurrentTouch = {
  path: string;
  referrer: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
};

export type TrackMetadata = Record<string, string | number | boolean | null>;

function isBrowser(): boolean {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

function safeGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // localStorage may be disabled (private mode, quota). Tracking degrades to no-op.
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function randomUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // Fallback (older browsers): RFC4122 v4-ish from Math.random.
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getVisitorId(): string {
  if (!isBrowser()) return "";
  const existing = safeGet(VISITOR_KEY);
  if (existing) return existing;
  const id = randomUUID();
  safeSet(VISITOR_KEY, id);
  return id;
}

export function getSessionId(): string {
  if (!isBrowser()) return "";
  const now = Date.now();
  const lastRaw = safeGet(SESSION_LAST_KEY);
  const last = lastRaw ? parseInt(lastRaw, 10) : 0;
  const existing = safeGet(SESSION_ID_KEY);
  if (existing && last && now - last < SESSION_TIMEOUT_MS) {
    safeSet(SESSION_LAST_KEY, String(now));
    return existing;
  }
  const id = randomUUID();
  safeSet(SESSION_ID_KEY, id);
  safeSet(SESSION_LAST_KEY, String(now));
  return id;
}

function readUtmsFromLocation(): {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
} {
  const params = new URLSearchParams(window.location.search);
  const get = (k: string) => {
    const v = params.get(k);
    return v && v.length > 0 ? v.slice(0, 128) : null;
  };
  return {
    utm_source: get("utm_source"),
    utm_medium: get("utm_medium"),
    utm_campaign: get("utm_campaign"),
    utm_content: get("utm_content"),
  };
}

function readClickIdsFromLocation(): string[] {
  const params = new URLSearchParams(window.location.search);
  return CLICK_ID_PARAMS.filter((k) => !!params.get(k));
}

function extractRefCodeFromPath(): string | null {
  const match = window.location.pathname.match(/^\/ref\/([a-z0-9_-]{1,32})\/?$/i);
  return match ? match[1] : null;
}

// Backfills ref_code into an already-stored first-touch record when that
// field is currently null. Called every time a visitor hits /ref/[code],
// even on later visits — so a creator's link gets reward credit for
// homepage signups, not only for signups that happen directly on the
// /ref/[code] page. First-referral-wins semantics are preserved: if
// ref_code is already set this is a no-op.
export function backfillFirstTouchRefCode(code: string): void {
  if (!isBrowser()) return;
  const existing = safeGet(FIRST_TOUCH_KEY);
  if (!existing) return; // first-touch not captured yet — getFirstTouch() handles it
  try {
    const parsed = JSON.parse(existing) as FirstTouch;
    if (!parsed.ref_code) {
      parsed.ref_code = code;
      safeSet(FIRST_TOUCH_KEY, JSON.stringify(parsed));
    }
  } catch {
    // analytics must never throw or break the page
  }
}

export function getFirstTouch(): FirstTouch {
  if (!isBrowser()) {
    return {
      utm_source: null,
      utm_medium: null,
      utm_campaign: null,
      utm_content: null,
      referrer: null,
      landing_page: null,
      ref_code: null,
    };
  }
  const existing = safeGet(FIRST_TOUCH_KEY);
  if (existing) {
    try {
      return JSON.parse(existing) as FirstTouch;
    } catch {
      // fall through and re-capture
    }
  }
  const utms = readUtmsFromLocation();
  const referrer = document.referrer ? document.referrer.slice(0, 512) : null;
  const landing_page = sitePath(window.location.hostname, window.location.pathname).slice(0, 512);
  const captured: FirstTouch = {
    ...utms,
    referrer,
    landing_page,
    ref_code: extractRefCodeFromPath(),
    at: new Date().toISOString(),
    click_ids: readClickIdsFromLocation(),
  };
  safeSet(FIRST_TOUCH_KEY, JSON.stringify(captured));
  return captured;
}

/**
 * The page path as analytics records it. docs.xyra.dev is this same site
 * rewritten into /docs (src/middleware.ts), so its paths get the /docs prefix:
 * docs.xyra.dev/ must never count as a visit to xyra.dev's home page.
 */
export function sitePath(host: string, pathname: string): string {
  if (!host.toLowerCase().startsWith("docs.") || pathname === "/docs" || pathname.startsWith("/docs/")) return pathname;
  return pathname === "/" ? "/docs" : `/docs${pathname}`;
}

export function getCurrentTouch(): CurrentTouch {
  if (!isBrowser()) {
    return {
      path: "",
      referrer: null,
      utm_source: null,
      utm_medium: null,
      utm_campaign: null,
      utm_content: null,
    };
  }
  return {
    path: sitePath(window.location.hostname, window.location.pathname).slice(0, 512),
    referrer: document.referrer ? document.referrer.slice(0, 512) : null,
    ...readUtmsFromLocation(),
  };
}

// ─── This session's outside referrer (lt_ref on the sign-up link) ──────────
// document.referrer only describes the current page load: after an in-site
// full page load it is xyra.dev itself. So the first OUTSIDE referrer seen in
// a session is kept, keyed by session id.

function outsideReferrerHost(ref: string): string | null {
  try {
    const h = new URL(ref).hostname.toLowerCase();
    if (!h || h === "xyra.dev" || h.endsWith(".xyra.dev") || h.endsWith(".vercel.app") || h === "localhost" || h === "127.0.0.1") return null;
    return h;
  } catch {
    return null;
  }
}

/** Call once per page load: records this session's outside referrer host, if any. */
export function noteSessionReferrer(): void {
  if (!isBrowser()) return;
  const sid = getSessionId();
  const host = document.referrer ? outsideReferrerHost(document.referrer) : null;
  try {
    const prev = JSON.parse(safeGet(SESSION_REF_KEY) ?? "null") as { sid?: string; host?: string | null } | null;
    if (prev && prev.sid === sid && prev.host) return; // first outside referrer of the session wins
  } catch {
    // fall through and overwrite
  }
  safeSet(SESSION_REF_KEY, JSON.stringify({ sid, host }));
}

/** This session's outside referrer host, or null. */
export function getSessionReferrer(): string | null {
  if (!isBrowser()) return null;
  try {
    const v = JSON.parse(safeGet(SESSION_REF_KEY) ?? "null") as { sid?: string; host?: string | null } | null;
    // Read the stored session id without refreshing it.
    return v && v.sid === safeGet(SESSION_ID_KEY) && v.host ? v.host : null;
  } catch {
    return null;
  }
}

export function isOptedOut(): boolean {
  if (!isBrowser()) return true;
  // Respect explicit user choice first.
  if (safeGet(OPT_OUT_KEY) === "1") return true;
  // Respect Do Not Track signals (1 = on across vendor variants).
  const dnt =
    navigator.doNotTrack ||
    (window as unknown as { doNotTrack?: string }).doNotTrack ||
    (navigator as unknown as { msDoNotTrack?: string }).msDoNotTrack;
  if (dnt === "1" || dnt === "yes") return true;
  return false;
}

export function optOut(): void {
  if (!isBrowser()) return;
  safeSet(OPT_OUT_KEY, "1");
}

export function optIn(): void {
  if (!isBrowser()) return;
  safeRemove(OPT_OUT_KEY);
}

export function hasSeenConsent(): boolean {
  if (!isBrowser()) return true;
  return safeGet(CONSENT_SEEN_KEY) === "1";
}

export function markConsentSeen(): void {
  if (!isBrowser()) return;
  safeSet(CONSENT_SEEN_KEY, "1");
}

/** The admin pages run the same layout; the team's own clicks there are not traffic. */
function isInternalPath(): boolean {
  return window.location.pathname.startsWith("/admin");
}

function buildPayload(eventName: string, metadata?: TrackMetadata, pathOverride?: string) {
  // Touch the session timestamp so activity keeps the session alive.
  const visitor_id = getVisitorId();
  const session_id = getSessionId();
  const current = getCurrentTouch();
  let meta: TrackMetadata | null = metadata ?? null;
  if (eventName === "pageview") {
    const clicks = readClickIdsFromLocation();
    if (clicks.length) meta = { ...(meta ?? {}), clid: clicks.join(",") };
  }
  return {
    visitor_id,
    session_id,
    event_name: eventName,
    path: pathOverride ?? current.path,
    referrer: current.referrer,
    utm_source: current.utm_source,
    utm_medium: current.utm_medium,
    utm_campaign: current.utm_campaign,
    utm_content: current.utm_content,
    metadata: meta,
  };
}

function send(body: string): void {
  // sendBeacon first — survives unload, doesn't block.
  try {
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      const blob = new Blob([body], { type: "application/json" });
      const ok = navigator.sendBeacon(ENDPOINT, blob);
      if (ok) return;
    }
  } catch {
    // fall through to fetch
  }

  // Fallback: keepalive fetch.
  try {
    void fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    });
  } catch {
    // swallow — analytics must never break the page
  }
}

export function track(eventName: string, metadata?: TrackMetadata): void {
  if (!isBrowser()) return;
  if (isOptedOut() || isInternalPath()) return;
  send(JSON.stringify(buildPayload(eventName, metadata)));
}

// ─── Batched events (engaged time) ─────────────────────────────────────────
// Queued in memory and sent together as { batch: [...] } in one beacon when
// the tab is hidden or the page unloads (flushQueue). Keeps one request per
// tab switch instead of one per page.

const MAX_BATCH = 20;
let queue: ReturnType<typeof buildPayload>[] = [];

export function queueEvent(eventName: string, metadata: TrackMetadata, path?: string): void {
  if (!isBrowser()) return;
  if (isOptedOut() || isInternalPath()) return;
  queue.push(buildPayload(eventName, metadata, path));
  if (queue.length >= MAX_BATCH) flushQueue();
}

export function flushQueue(): void {
  if (!isBrowser() || queue.length === 0) return;
  const batch = queue.slice(0, MAX_BATCH);
  queue = queue.slice(MAX_BATCH);
  send(JSON.stringify({ batch }));
  if (queue.length) flushQueue();
}

// Fire an event at most once per current session, keyed by a dedup string.
// The dedup state is scoped to the current session_id; when the session rotates
// (after 30 min idle), the slate is wiped so the next session can fire again.
export function trackOncePerSession(
  dedupKey: string,
  eventName: string,
  metadata?: TrackMetadata,
): void {
  if (!isBrowser()) return;
  if (isOptedOut()) return;

  const sid = getSessionId();
  let firedKeys: string[] = [];
  try {
    const raw = safeGet(ONCE_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { sid?: string; keys?: unknown };
      if (parsed && parsed.sid === sid && Array.isArray(parsed.keys)) {
        firedKeys = parsed.keys.filter((k): k is string => typeof k === "string");
      }
    }
  } catch {
    firedKeys = [];
  }

  if (firedKeys.includes(dedupKey)) return;
  firedKeys.push(dedupKey);
  safeSet(ONCE_SESSION_KEY, JSON.stringify({ sid, keys: firedKeys }));

  track(eventName, metadata);
}

// ─── X (Twitter) ad measurement ─────────────────────────────────────────────
// The X pixel and the server-side Conversion API only run when the visitor
// hasn't opted out (footer → privacy settings, or Do Not Track) and isn't
// sending Global Privacy Control — GPC is a legally binding "do not share"
// signal in California, and an ad pixel counts as sharing.

const TWCLID_KEY = "xyra_twclid";
const TWCLID_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // matches X's 30-day click window

export const X_PIXEL_ID = "rihth";

export type XConversionKind = "waitlist" | "alpha_apply" | "signup";

// Event IDs (tw-rihth-xxxxx) come from X Events Manager. They are not secret;
// NEXT_PUBLIC_ so the browser pixel and the server send the same event.
export const X_EVENT_IDS: Record<XConversionKind, string | undefined> = {
  waitlist: process.env.NEXT_PUBLIC_X_EVENT_WAITLIST,
  alpha_apply: process.env.NEXT_PUBLIC_X_EVENT_ALPHA_APPLY,
  // "send it to my laptop" email captured (and, later, app sign-up). Unset = not sent.
  signup: process.env.NEXT_PUBLIC_X_EVENT_SIGNUP,
};

export function adTrackingAllowed(): boolean {
  if (isOptedOut()) return false;
  const gpc = (navigator as unknown as { globalPrivacyControl?: boolean }).globalPrivacyControl;
  return gpc !== true;
}

/** Stores the twclid from an ad click's landing URL (last click wins). */
export function captureTwclid(): void {
  if (!isBrowser()) return;
  const twclid = new URLSearchParams(window.location.search).get("twclid");
  if (twclid && twclid.length <= 512) {
    safeSet(TWCLID_KEY, JSON.stringify({ v: twclid, at: Date.now() }));
  }
}

function getTwclid(): string | null {
  const raw = safeGet(TWCLID_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { v?: unknown; at?: unknown };
    if (typeof parsed.v !== "string" || typeof parsed.at !== "number") return null;
    if (Date.now() - parsed.at > TWCLID_MAX_AGE_MS) {
      safeRemove(TWCLID_KEY);
      return null;
    }
    return parsed.v;
  } catch {
    return null;
  }
}

export type XAttribution = {
  allowed: boolean;
  conversion_id: string;
  twclid: string | null;
};

/**
 * Sent in a signup request body so the server can report the conversion. The
 * same conversion_id goes to the browser pixel via fireXConversion, so X
 * counts the signup once.
 */
export function getXAttribution(): XAttribution {
  if (!isBrowser()) return { allowed: false, conversion_id: "", twclid: null };
  const allowed = adTrackingAllowed();
  return {
    allowed,
    conversion_id: randomUUID(),
    twclid: allowed ? getTwclid() : null,
  };
}

/** Browser half of a conversion: fires only if the pixel loaded. */
export function fireXConversion(kind: XConversionKind, attribution: XAttribution): void {
  if (!isBrowser() || !attribution.allowed) return;
  const eventId = X_EVENT_IDS[kind];
  const twq = (window as unknown as { twq?: (...args: unknown[]) => void }).twq;
  if (!eventId || typeof twq !== "function") return;
  try {
    twq("event", eventId, { conversion_id: attribution.conversion_id });
  } catch {
    // ad measurement must never break the page
  }
}

// Test purchase event (tw-rihth-rihwp). xyra.dev has no purchase page —
// payment happens in the app — so this fires on the post-signup success
// state instead, once per successful signup, so the event can be tested.
const X_PURCHASE_EVENT_ID = "tw-rihth-rihwp";

export function fireXPurchase(attribution: XAttribution): void {
  if (!isBrowser() || !attribution.allowed) return;
  const twq = (window as unknown as { twq?: (...args: unknown[]) => void }).twq;
  if (typeof twq !== "function") return;
  try {
    twq("event", X_PURCHASE_EVENT_ID, {
      value: 1.0,
      currency: "USD",
    });
  } catch {
    // ad measurement must never break the page
  }
}

// Visible to debugging / tests in the browser console.
export const __analyticsStorageKeys = {
  VISITOR_KEY,
  SESSION_ID_KEY,
  SESSION_LAST_KEY,
  FIRST_TOUCH_KEY,
  OPT_OUT_KEY,
  CONSENT_SEEN_KEY,
  ONCE_SESSION_KEY,
  TWCLID_KEY,
};
