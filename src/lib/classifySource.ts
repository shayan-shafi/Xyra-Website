// ─── classifySource: the one source model ──────────────────────────────────
// Every place that answers "where did this visitor / account come from" calls
// classifySource(): the event API's read side (admin Analytics, Funnel, Users,
// Growth), the email digests, and account attribution. Do not re-declare
// source aliases anywhere else.
//
// Pure module with NO imports, so `npm test` can load it straight into
// node:test (Node strips the types). Keep it that way.
//
// Inputs are raw signals; any of them may be missing:
//   utmSource / utmMedium  the landing URL's tags (or the account's ft_/utm_ tags)
//   referrer               a full URL ("https://www.google.de/") OR a bare host
//                          ("google.de", which is what ft_ref / lt_ref carry)
//   clickIds               names of ad click ids on the landing URL (gclid…)
//   inApp                  in-app browser hint from the user agent (inAppFromUserAgent)
//
// Precedence: utm_source > a real (non-self) referrer > a click id > an
// in-app browser hint > direct. "direct" means there was truly nothing.

export type Channel =
  | "instagram"
  | "x"
  | "tiktok"
  | "linkedin"
  | "facebook"
  | "youtube"
  | "reddit"
  | "threads"
  | "snapchat"
  | "email"
  | "sms"
  | "search"
  | "ai_search"
  | "referral"
  | "direct"
  // An explicit utm_source we don't have an alias for keeps its own value
  // (e.g. "qr", "event", "producthunt"): someone tagged it on purpose.
  | (string & {});

export type SourceClass = {
  /** Grouping used in every admin table. */
  channel: Channel;
  /** More specific: search engine, AI assistant, referrer host, raw tag… null when nothing to add. */
  detail: string | null;
  /** Paid click: a paid utm_medium or a paid ad click id. */
  paid: boolean;
  /** Which signal decided the channel. */
  via: "utm" | "referrer" | "click_id" | "in_app" | "none";
};

export type SourceSignals = {
  utmSource?: string | null;
  utmMedium?: string | null;
  referrer?: string | null;
  clickIds?: readonly string[] | string | null;
  inApp?: string | null;
};

// ── utm_source aliases ──────────────────────────────────────────────────────

const UTM_ALIASES: Record<string, { channel: Channel; detail?: string }> = {
  instagram: { channel: "instagram" },
  ig: { channel: "instagram" },
  "instagram.com": { channel: "instagram" },
  insta: { channel: "instagram" },
  x: { channel: "x" },
  twitter: { channel: "x" },
  "x.com": { channel: "x" },
  "twitter.com": { channel: "x" },
  "t.co": { channel: "x" },
  tiktok: { channel: "tiktok" },
  tt: { channel: "tiktok" },
  "tiktok.com": { channel: "tiktok" },
  linkedin: { channel: "linkedin" },
  li: { channel: "linkedin" },
  "linkedin.com": { channel: "linkedin" },
  facebook: { channel: "facebook" },
  fb: { channel: "facebook" },
  meta: { channel: "facebook" },
  "facebook.com": { channel: "facebook" },
  youtube: { channel: "youtube" },
  yt: { channel: "youtube" },
  "youtube.com": { channel: "youtube" },
  reddit: { channel: "reddit" },
  "reddit.com": { channel: "reddit" },
  threads: { channel: "threads" },
  snapchat: { channel: "snapchat" },
  email: { channel: "email" },
  e_mail: { channel: "email" },
  mail: { channel: "email" },
  newsletter: { channel: "email" },
  resend: { channel: "email" },
  sms: { channel: "sms" },
  text: { channel: "sms" },
  google: { channel: "search", detail: "google" },
  bing: { channel: "search", detail: "bing" },
  duckduckgo: { channel: "search", detail: "duckduckgo" },
  chatgpt: { channel: "ai_search", detail: "chatgpt" },
  "chatgpt.com": { channel: "ai_search", detail: "chatgpt" }, // OpenAI appends utm_source=chatgpt.com itself
  openai: { channel: "ai_search", detail: "chatgpt" },
  perplexity: { channel: "ai_search", detail: "perplexity" },
  "perplexity.ai": { channel: "ai_search", detail: "perplexity" },
  claude: { channel: "ai_search", detail: "claude" },
  "claude.ai": { channel: "ai_search", detail: "claude" },
  gemini: { channel: "ai_search", detail: "gemini" },
  copilot: { channel: "ai_search", detail: "copilot" },
};

// ── referrer hosts ──────────────────────────────────────────────────────────
// Android in-app browsers send "android-app://<package>/" as the referrer, so
// package names are listed beside the web hosts.

type HostRule = { test: (h: string) => boolean; channel: Channel; detail: (h: string) => string | null };

const is = (...hosts: string[]) => (h: string) => hosts.includes(h);
const endsWith = (...suffixes: string[]) => (h: string) => suffixes.some((s) => h === s || h.endsWith(`.${s}`));
const fixed = (d: string) => () => d;

// Order matters: webmail and AI before the generic google.* rule.
const HOST_RULES: HostRule[] = [
  // Webmail = email
  { test: is("mail.google.com", "com.google.android.gm", "inbox.google.com"), channel: "email", detail: fixed("gmail") },
  { test: (h) => /^outlook\.(live|office|office365)\.com$/.test(h) || h === "com.microsoft.office.outlook", channel: "email", detail: fixed("outlook") },
  { test: endsWith("mail.yahoo.com"), channel: "email", detail: fixed("yahoo mail") },
  { test: is("mail.proton.me", "mail.protonmail.com", "app.hey.com", "www.icloud.com", "mail.aol.com", "app.fastmail.com", "mail.superhuman.com"), channel: "email", detail: (h) => h },
  // AI assistants
  { test: endsWith("chatgpt.com", "chat.openai.com"), channel: "ai_search", detail: fixed("chatgpt") },
  { test: endsWith("perplexity.ai"), channel: "ai_search", detail: fixed("perplexity") },
  { test: endsWith("claude.ai"), channel: "ai_search", detail: fixed("claude") },
  { test: is("gemini.google.com", "bard.google.com"), channel: "ai_search", detail: fixed("gemini") },
  { test: endsWith("copilot.microsoft.com"), channel: "ai_search", detail: fixed("copilot") },
  // Search engines
  { test: (h) => /^(www\.)?google\.[a-z]{2,3}(\.[a-z]{2})?$/.test(h) || h === "com.google.android.googlequicksearchbox", channel: "search", detail: fixed("google") },
  { test: endsWith("bing.com"), channel: "search", detail: fixed("bing") },
  { test: endsWith("duckduckgo.com"), channel: "search", detail: fixed("duckduckgo") },
  { test: endsWith("search.brave.com"), channel: "search", detail: fixed("brave") },
  { test: (h) => h === "yahoo.com" || h === "www.yahoo.com" || /(^|\.)search\.yahoo\.[a-z.]+$/.test(h), channel: "search", detail: fixed("yahoo") },
  { test: (h) => /(^|\.)yandex\.[a-z.]+$/.test(h) || h === "ya.ru", channel: "search", detail: fixed("yandex") },
  { test: endsWith("ecosia.org"), channel: "search", detail: fixed("ecosia") },
  { test: endsWith("startpage.com"), channel: "search", detail: fixed("startpage") },
  { test: endsWith("baidu.com"), channel: "search", detail: fixed("baidu") },
  { test: endsWith("search.naver.com"), channel: "search", detail: fixed("naver") },
  { test: endsWith("qwant.com"), channel: "search", detail: fixed("qwant") },
  { test: endsWith("kagi.com"), channel: "search", detail: fixed("kagi") },
  // Social
  { test: (h) => endsWith("instagram.com")(h) || h === "com.instagram.android", channel: "instagram", detail: (h) => h },
  { test: (h) => endsWith("facebook.com", "fb.me", "fb.com", "messenger.com")(h) || h === "com.facebook.katana" || h === "com.facebook.orca", channel: "facebook", detail: (h) => h },
  { test: (h) => endsWith("x.com", "twitter.com")(h) || h === "t.co" || h === "com.twitter.android", channel: "x", detail: (h) => h },
  { test: (h) => endsWith("tiktok.com")(h) || h === "com.zhiliaoapp.musically" || h === "com.ss.android.ugc.trill", channel: "tiktok", detail: (h) => h },
  { test: (h) => endsWith("linkedin.com")(h) || h === "lnkd.in" || h === "com.linkedin.android", channel: "linkedin", detail: (h) => h },
  { test: (h) => endsWith("youtube.com")(h) || h === "youtu.be" || h === "com.google.android.youtube", channel: "youtube", detail: (h) => h },
  { test: (h) => endsWith("reddit.com")(h) || h === "redd.it" || h === "com.reddit.frontpage", channel: "reddit", detail: (h) => h },
  { test: (h) => endsWith("threads.net", "threads.com")(h) || h === "com.instagram.barcelona", channel: "threads", detail: (h) => h },
  { test: (h) => endsWith("snapchat.com")(h) || h === "com.snapchat.android", channel: "snapchat", detail: (h) => h },
];

/** Our own hosts: a referrer from these is a page-to-page hop, not a source. */
export function isSelfHost(host: string): boolean {
  const h = host.toLowerCase();
  return (
    h === "xyra.dev" ||
    h.endsWith(".xyra.dev") ||
    h.endsWith(".vercel.app") ||
    h === "localhost" ||
    h === "127.0.0.1" ||
    h === "0.0.0.0" ||
    h === "[::1]"
  );
}

/**
 * Host of a referrer given as a full URL or a bare host. Lower-case, "www."
 * kept (rules handle it), null for empty, unparsable or self referrers.
 */
export function referrerHost(referrer: string | null | undefined): string | null {
  const raw = (referrer ?? "").trim();
  if (!raw) return null;
  let host = "";
  if (raw.includes("://")) {
    try {
      host = new URL(raw).hostname;
    } catch {
      return null;
    }
  } else {
    host = raw.split(/[/?#]/)[0].split(":")[0];
  }
  host = host.toLowerCase().replace(/\.$/, "");
  if (!host || isSelfHost(host)) return null;
  return host;
}

/** Channel + detail for a referrer host (already self-filtered). Never "direct". */
export function classifyHost(host: string): { channel: Channel; detail: string | null } {
  const h = host.toLowerCase();
  for (const rule of HOST_RULES) {
    if (rule.test(h)) return { channel: rule.channel, detail: rule.detail(h) };
  }
  return { channel: "referral", detail: h.replace(/^www\./, "") };
}

// ── paid / click ids ────────────────────────────────────────────────────────

const PAID_MEDIUMS = new Set(["cpc", "ppc", "paid", "ads", "ad", "cpm", "cpv", "display", "paidsocial", "paid_social", "paid-social", "sponsored", "paidsearch", "paid_search"]);

export function isPaidMedium(medium: string | null | undefined): boolean {
  const m = (medium ?? "").toLowerCase().trim();
  if (!m) return false;
  return PAID_MEDIUMS.has(m) || /(^|[_-])paid([_-]|$)/.test(m);
}

// Click ids that only exist on ad clicks. fbclid is deliberately NOT here:
// Meta appends it to every outbound link from Facebook AND Instagram, organic
// link-in-bio taps included, so it says "came from Meta", not "paid".
const PAID_CLICK_IDS: Record<string, { channel: Channel; detail: string | null }> = {
  gclid: { channel: "search", detail: "google" },
  gbraid: { channel: "search", detail: "google" },
  wbraid: { channel: "search", detail: "google" },
  dclid: { channel: "search", detail: "google" },
  msclkid: { channel: "search", detail: "bing" },
  twclid: { channel: "x", detail: null },
  ttclid: { channel: "tiktok", detail: null },
  li_fat_id: { channel: "linkedin", detail: null },
};
const ORGANIC_CLICK_IDS: Record<string, { channel: Channel; detail: string | null }> = {
  fbclid: { channel: "facebook", detail: "fbclid" },
};

/** Click-id parameter names we read off a landing URL (names only, never values). */
export const CLICK_ID_PARAMS = [...Object.keys(PAID_CLICK_IDS), ...Object.keys(ORGANIC_CLICK_IDS)];

function clickIdList(v: SourceSignals["clickIds"]): string[] {
  if (!v) return [];
  const arr = typeof v === "string" ? v.split(",") : Array.from(v);
  return arr.map((s) => s.trim().toLowerCase()).filter(Boolean);
}

// ── in-app browsers ─────────────────────────────────────────────────────────

/** In-app browser hint from a user agent: "instagram" | "facebook" | "tiktok" | "x" | "linkedin" | "snapchat" | null. */
export function inAppFromUserAgent(ua: string | null | undefined): string | null {
  if (!ua) return null;
  if (/Instagram/i.test(ua)) return "instagram"; // before FB: IG's UA also carries FBAN-ish tokens on some builds
  if (/FBAN|FBAV|FB_IAB|FBIOS|\[FB/i.test(ua)) return "facebook";
  if (/musical_ly|TikTok|BytedanceWebview|trill_/i.test(ua)) return "tiktok";
  if (/Twitter|TwitterAndroid/i.test(ua)) return "x";
  if (/LinkedInApp/i.test(ua)) return "linkedin";
  if (/Snapchat/i.test(ua)) return "snapchat";
  return null;
}

// ── the classifier ──────────────────────────────────────────────────────────

export function classifySource(s: SourceSignals): SourceClass {
  const utm = (s.utmSource ?? "").toLowerCase().trim();
  const clicks = clickIdList(s.clickIds);
  const paid = isPaidMedium(s.utmMedium) || clicks.some((c) => c in PAID_CLICK_IDS);

  if (utm) {
    const alias = UTM_ALIASES[utm];
    if (alias) return { channel: alias.channel, detail: alias.detail ?? (utm !== alias.channel ? utm : null), paid, via: "utm" };
    return { channel: utm, detail: null, paid, via: "utm" };
  }

  const host = referrerHost(s.referrer);
  if (host) {
    const c = classifyHost(host);
    return { channel: c.channel, detail: c.detail, paid, via: "referrer" };
  }

  for (const c of clicks) {
    const hit = PAID_CLICK_IDS[c] ?? ORGANIC_CLICK_IDS[c];
    if (hit) {
      // fbclid + an Instagram in-app browser = Instagram, not Facebook.
      if (c === "fbclid" && s.inApp === "instagram") return { channel: "instagram", detail: "fbclid", paid, via: "click_id" };
      return { channel: hit.channel, detail: hit.detail, paid, via: "click_id" };
    }
  }

  const app = (s.inApp ?? "").toLowerCase().trim();
  if (app) return { channel: app, detail: "in-app browser", paid, via: "in_app" };

  return { channel: "direct", detail: null, paid, via: "none" };
}

/** "instagram" / "search · google" / "referral · news.ycombinator.com" — one string for tables and keys. */
export function sourceKey(c: SourceClass): string {
  if (c.channel === "search" || c.channel === "ai_search" || c.channel === "referral") {
    return c.detail ? `${c.channel} · ${c.detail}` : c.channel;
  }
  return c.channel;
}

// ── labels ──────────────────────────────────────────────────────────────────

const LABELS: Record<string, string> = {
  instagram: "Instagram",
  x: "X",
  twitter: "X",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  facebook: "Facebook",
  youtube: "YouTube",
  reddit: "Reddit",
  threads: "Threads",
  snapchat: "Snapchat",
  email: "Email",
  sms: "SMS",
  search: "Search",
  ai_search: "AI search",
  referral: "Referral",
  invite: "Invite / referral code",
  unknown: "Unknown (app, invite or typed URL)",
  direct: "Direct",
  chatgpt: "ChatGPT",
};

/** Human label for a channel (or sourceKey). */
export function channelLabel(channel: string): string {
  const [ch, detail] = channel.split(" · ");
  const base = LABELS[ch] ?? (ch.charAt(0).toUpperCase() + ch.slice(1));
  return detail ? `${base} · ${detail}` : base;
}

// ─── Sign-up link attribution (xyra.dev → app.xyra.dev/create-account) ─────
// The contract with the app (it stores these on user_metadata.signup_attribution):
//   src                       which xyra.dev button (site_<button>), unchanged
//   utm_source … utm_content  LAST touch: this page's tags, else the first touch's (unchanged)
//   ft_source ft_medium ft_campaign ft_content   FIRST touch utm tags
//   ft_ref                    first touch referrer HOST (no path, no query)
//   ft_landing                first landing path
//   ft_at                     ISO time of the first touch
//   ft_vid                    xyra.dev's anonymous visitor id (joins the account to its visits)
//   lt_ref                    this session's referrer host
// Empty values are left out. No personal data.

export type TouchInput = {
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  referrer?: string | null; // URL or host
  landing_page?: string | null;
  at?: string | null;
  click_ids?: readonly string[] | null;
};

export const SIGNUP_ATTRIBUTION_KEYS = [
  "utm_source", "utm_medium", "utm_campaign", "utm_content",
  "ft_source", "ft_medium", "ft_campaign", "ft_content", "ft_ref", "ft_landing", "ft_at", "ft_vid",
  "lt_ref",
] as const;
export type SignupAttributionKey = (typeof SIGNUP_ATTRIBUTION_KEYS)[number];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);

// Google Analytics' convention: an untagged click carrying an ad click id is
// <network> / cpc. Used only when the first touch has no utm_source at all.
const CLICK_ID_SOURCE: Record<string, string> = {
  gclid: "google", gbraid: "google", wbraid: "google", dclid: "google",
  msclkid: "bing", twclid: "x", ttclid: "tiktok", li_fat_id: "linkedin",
};

const tidy = (v: string | null | undefined, max = 128): string | null => {
  const s = (v ?? "").trim();
  return s ? s.slice(0, max) : null;
};

/** The ordered [key, value] pairs to append to the sign-up URL (empty ones dropped). */
export function signupAttributionParams(input: {
  first: TouchInput | null;
  last: TouchInput | null; // the utm_* to send (adTouch on the site)
  visitorId?: string | null;
  sessionReferrer?: string | null; // URL or host
}): [SignupAttributionKey, string][] {
  const out: [SignupAttributionKey, string][] = [];
  const put = (k: SignupAttributionKey, v: string | null | undefined, max?: number) => {
    const t = tidy(v, max);
    if (t) out.push([k, t]);
  };
  const last = input.last ?? {};
  put("utm_source", last.utm_source);
  put("utm_medium", last.utm_medium);
  put("utm_campaign", last.utm_campaign);
  put("utm_content", last.utm_content);

  const ft = input.first;
  if (ft) {
    let src = tidy(ft.utm_source);
    let med = tidy(ft.utm_medium);
    if (!src) {
      const paidClick = (ft.click_ids ?? []).map((c) => c.toLowerCase()).find((c) => c in CLICK_ID_SOURCE);
      if (paidClick) {
        src = CLICK_ID_SOURCE[paidClick];
        med = med ?? "cpc";
      }
    }
    put("ft_source", src);
    put("ft_medium", med);
    put("ft_campaign", ft.utm_campaign);
    put("ft_content", ft.utm_content);
    put("ft_ref", referrerHost(ft.referrer), 253);
    put("ft_landing", ft.landing_page, 256);
    if (ft.at && !Number.isNaN(Date.parse(ft.at))) put("ft_at", new Date(ft.at).toISOString());
  }
  if (isUuid(input.visitorId)) put("ft_vid", input.visitorId.toLowerCase());
  put("lt_ref", referrerHost(input.sessionReferrer), 253);
  return out;
}

// ─── Account attribution (read side, admin) ────────────────────────────────
// Reads user_metadata.signup_attribution. New accounts carry ft_* (first touch)
// and lt_ref; older ones only src / h / utm_* (last touch at the button), which
// then stand in for the first touch.

export type AccountAttribution = {
  /** Came through xyra.dev at all (a site button, a handoff link, or any tag). */
  fromSite: boolean;
  src: string | null;
  handoff: boolean;
  /** xyra.dev visitor id from ft_vid: an exact join to the account's visits. */
  visitorId: string | null;
  first: { utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; utm_content: string | null; ref: string | null; landing: string | null; at: string | null };
  last: { utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; utm_content: string | null; ref: string | null };
  /** First-touch classification from the account's own tags (no visit join). */
  source: SourceClass;
  /** For accounts with no site attribution: what the app did store. Null when fromSite. */
  unknownReason: string | null;
};

type Meta = Record<string, unknown>;
const s = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

/** Why an account has no site attribution, from whatever the app stored. A heuristic, labelled as such in the UI. */
export function unknownSignupReason(meta: Meta, attr: Meta, provider: string | null): string {
  const platform = s(attr.platform) ?? s(meta.signup_platform) ?? s(meta.platform);
  const src = s(attr.src) ?? s(meta.signup_src);
  if (s(meta.invite_code)) return "invite code";
  if (src && !src.startsWith("site_")) return `app link (${src})`;
  if (platform) return `${platform.toLowerCase()} app`;
  // The phone app's create-account form is the only one asking these.
  if (meta.occupation !== undefined || meta.age !== undefined || meta.gender !== undefined) return "phone app";
  if (provider === "apple") return "phone app (apple sign-in)";
  if (provider && provider !== "email") return `web (${provider} sign-in)`;
  return "web (typed app.xyra.dev)";
}

export function accountAttribution(meta: Meta | null | undefined, provider: string | null = null): AccountAttribution {
  const m = meta ?? {};
  const attr = (m.signup_attribution && typeof m.signup_attribution === "object" ? m.signup_attribution : {}) as Meta;
  const src = s(attr.src) ?? s(m.signup_src);
  const last = {
    utm_source: s(attr.utm_source),
    utm_medium: s(attr.utm_medium),
    utm_campaign: s(attr.utm_campaign),
    utm_content: s(attr.utm_content),
    ref: referrerHost(s(attr.lt_ref)),
  };
  const hasFt = ["ft_source", "ft_medium", "ft_campaign", "ft_content", "ft_ref", "ft_landing", "ft_at", "ft_vid"].some((k) => s(attr[k]));
  const first = hasFt
    ? {
        utm_source: s(attr.ft_source),
        utm_medium: s(attr.ft_medium),
        utm_campaign: s(attr.ft_campaign),
        utm_content: s(attr.ft_content),
        ref: referrerHost(s(attr.ft_ref)),
        landing: s(attr.ft_landing),
        at: s(attr.ft_at),
      }
    : { ...last, landing: null, at: null };
  const handoff = !!s(attr.h);
  const fromSite = !!src?.startsWith("site_") || handoff || !!last.utm_source || hasFt || !!last.ref;
  const vid = s(attr.ft_vid);
  return {
    fromSite,
    src,
    handoff,
    visitorId: isUuid(vid) ? vid.toLowerCase() : null,
    first,
    last,
    source: classifySource({ utmSource: first.utm_source, utmMedium: first.utm_medium, referrer: first.ref }),
    unknownReason: fromSite ? null : unknownSignupReason(m, attr, provider),
  };
}
