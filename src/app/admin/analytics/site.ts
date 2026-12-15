// "Site: what's working" on /admin/analytics (Cole, 2026-12-14: "the sections
// and the scroll, pages, outbound links … make that part better so we can
// actually figure out what's working and what's not on the site"). Pure
// functions over the window's analytics_events (team, hidden and /admin
// traffic already removed by data.ts), tested in tests/adminSite.test.mjs:
//   siteHeadline  the five numbers at the top, each with a plain meaning
//   sitePages     every page under a plain name, with Start and fast-leave rates
//   siteOutbound  where people leave to, and whether that's good or a leak
//   siteActions   the "Do this" list: what we saw + one thing to try
// The homepage parts and scroll depth come from homepage.ts (buildHomeJourney).
// Words: a "visit" is one sitting (a session); a "person" is one browser.

import { deviceOf, homeInsights, isStartPress, partLabel, sessionDevices, type Device, type HomeEvent, type HomeInsight, type HomeJourney } from "./homepage.ts";

export type SiteEvent = HomeEvent;

const pathOf = (e: HomeEvent) => (e.path ?? "").split("?")[0].split("#")[0] || "/";
const pc = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);
const str = (v: unknown) => (typeof v === "string" ? v : "");
const P = (n: number) => `${Math.round(n)}%`;
const QUICK_MS = 10_000;

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// ── Headline ───────────────────────────────────────────────────────────────

export type SiteHeadline = {
  /** People (browsers) seen on the site. Same count as the Visitors tile. */
  visitors: number;
  /** People who pressed a Start button (src/lib/startPress.ts). */
  starters: number;
  startPct: number;
  /** Visits that sent time-on-page (tracked since Dec 2026). */
  timed: number;
  medianSec: number;
  /** Timed visits that saw one page and were over inside 10 s. */
  quick: number;
  quickPct: number;
  homeVisits: number;
  /** Homepage visits that scrolled at least halfway down it. */
  halfway: number;
  halfwayPct: number;
  /** People on a phone, of people whose device is known. */
  phonePeople: number;
  laptopPeople: number;
};

export function siteHeadline(events: SiteEvent[]): SiteHeadline {
  const people = new Set<string>();
  const starters = new Set<string>();
  const engaged: Record<string, number> = {};
  const views: Record<string, number> = {};
  const home = new Set<string>();
  const half = new Set<string>();
  const dev = new Map<string, Device>();
  for (const e of events) {
    people.add(e.visitor_id);
    const d = deviceOf(e);
    if (d && !dev.has(e.visitor_id)) dev.set(e.visitor_id, d);
    if (isStartPress(e)) starters.add(e.visitor_id);
    else if (e.event_name === "page_engaged") engaged[e.session_id] = (engaged[e.session_id] ?? 0) + (typeof e.metadata?.ms === "number" ? e.metadata.ms : 0);
    else if (e.event_name === "pageview") {
      views[e.session_id] = (views[e.session_id] ?? 0) + 1;
      if (pathOf(e) === "/") home.add(e.session_id);
    } else if (e.event_name === "scroll_depth" && pathOf(e) === "/" && typeof e.metadata?.threshold === "number" && e.metadata.threshold >= 50) half.add(e.session_id);
  }
  const timedIds = Object.keys(engaged);
  const quick = timedIds.filter((x) => (views[x] ?? 1) <= 1 && engaged[x] < QUICK_MS).length;
  const halfway = [...half].filter((x) => home.has(x)).length;
  const phonePeople = [...dev.values()].filter((d) => d === "phone").length;
  return {
    visitors: people.size,
    starters: starters.size,
    startPct: pc(starters.size, people.size),
    timed: timedIds.length,
    medianSec: Math.round(median(timedIds.map((x) => engaged[x] / 1000))),
    quick,
    quickPct: pc(quick, timedIds.length),
    homeVisits: home.size,
    halfway,
    halfwayPct: pc(halfway, home.size),
    phonePeople,
    laptopPeople: dev.size - phonePeople,
  };
}

/** The headline for phone visits only and laptop visits only (events from before the split are in neither). */
export function headlineByDevice(events: SiteEvent[]): Record<Device, SiteHeadline> {
  const dev = sessionDevices(events);
  return {
    phone: siteHeadline(events.filter((e) => dev.get(e.session_id) === "phone")),
    laptop: siteHeadline(events.filter((e) => dev.get(e.session_id) === "laptop")),
  };
}

const oneIn = (pct: number) => (pct > 0 ? Math.max(1, Math.round(100 / pct)) : 0);

/** One plain sentence per headline number. */
export function headlineMeanings(h: SiteHeadline): Record<"visitors" | "start" | "time" | "quick" | "halfway", string> {
  const known = h.phonePeople + h.laptopPeople;
  return {
    visitors: known >= 10 ? `${P(pc(h.phonePeople, known))} on a phone, the rest on a laptop or desktop.` : "People who opened xyra.dev, counted once each.",
    start:
      h.starters > 0
        ? `About 1 in ${oneIn(h.startPct)} people pressed a Start button. This is the number to grow.`
        : "Nobody pressed a Start button yet in this period.",
    time: h.timed > 0 ? `Half of all visits are over in ${h.medianSec} seconds or less. That's how long the site has to make its case.` : "Time on page isn't tracked for this period.",
    quick: h.timed > 0 ? `About 1 in ${oneIn(h.quickPct) || "—"} visits looked at one page for under 10 seconds and left.` : "Time on page isn't tracked for this period.",
    halfway: h.homeVisits > 0 ? `Of visits to the homepage, ${P(h.halfwayPct)} scrolled at least halfway down. Everything below that is seen by few.` : "No homepage visits in this period.",
  };
}

// ── Pages ──────────────────────────────────────────────────────────────────

export type PageKind = "home" | "landing" | "content" | "legal" | "other";

/** Plain name for a path, grouping the many-address ones (/invite/ABC → "Invite links"). */
export function pageName(path: string | null): { key: string; label: string; kind: PageKind } {
  const p = ((path ?? "").split("?")[0].split("#")[0] || "/").replace(/\/+$/, "") || "/";
  if (p === "/") return { key: "/", label: "Homepage", kind: "home" };
  if (p === "/x") return { key: "/x", label: "X ad page (/x)", kind: "landing" };
  if (p.startsWith("/invite/") || p === "/invite") return { key: "/invite/*", label: "Invite links (/invite/…)", kind: "landing" };
  if (p.startsWith("/ref/")) return { key: "/ref/*", label: "Referral links (/ref/…)", kind: "landing" };
  if (p.startsWith("/l/")) return { key: "/l/*", label: "Phone → laptop links (/l/…)", kind: "landing" };
  if (p.startsWith("/go/")) return { key: "/go/*", label: "Tracking links (/go/…)", kind: "landing" };
  if (p === "/blog") return { key: "/blog", label: "Blog list", kind: "content" };
  if (p.startsWith("/blog/")) return { key: "/blog/*", label: "Blog posts", kind: "content" };
  if (p === "/docs" || p.startsWith("/docs/")) return { key: "/docs*", label: "Docs", kind: "content" };
  if (p === "/demo") return { key: "/demo", label: "Demo", kind: "content" };
  if (p === "/whats-new") return { key: "/whats-new", label: "What's new", kind: "content" };
  if (p === "/privacy" || p === "/terms") return { key: "/legal", label: "Privacy and terms", kind: "legal" };
  return { key: p, label: p, kind: "other" };
}

export type PageRow = {
  key: string;
  label: string;
  kind: PageKind;
  /** Visits that opened this page (one visit counts once per page group). */
  visits: number;
  /** Visits that started on this page. */
  landed: number;
  timed: number;
  medianSec: number;
  /** Visits that pressed Start while on this page. */
  starters: number;
  startPct: number;
  /** Timed visits where this was the only page and it lasted under 10 s. */
  quick: number;
  quickPct: number;
  /** Has traffic (≥ NO_START_MIN visits), isn't legal, and nobody pressed Start on it. */
  noStarts: boolean;
};

export const NO_START_MIN = 20;

export function sitePages(events: SiteEvent[]): PageRow[] {
  type Acc = { kind: PageKind; label: string; visits: Set<string>; landed: Set<string>; ms: Record<string, number>; started: Set<string> };
  const acc: Record<string, Acc> = {};
  const firstPage: Record<string, string> = {};
  const viewCount: Record<string, number> = {};
  const totalMs: Record<string, number> = {};
  const get = (path: string | null) => {
    const n = pageName(path);
    return (acc[n.key] ??= { kind: n.kind, label: n.label, visits: new Set(), landed: new Set(), ms: {}, started: new Set() });
  };
  for (const e of events) {
    if (e.event_name === "pageview") {
      const a = get(e.path);
      a.visits.add(e.session_id);
      viewCount[e.session_id] = (viewCount[e.session_id] ?? 0) + 1;
      if (!(e.session_id in firstPage)) {
        firstPage[e.session_id] = pageName(e.path).key;
        a.landed.add(e.session_id);
      }
    } else if (e.event_name === "page_engaged") {
      const ms = typeof e.metadata?.ms === "number" ? e.metadata.ms : 0;
      const a = get(e.path);
      a.ms[e.session_id] = (a.ms[e.session_id] ?? 0) + ms;
      totalMs[e.session_id] = (totalMs[e.session_id] ?? 0) + ms;
    } else if (isStartPress(e) && e.path) get(e.path).started.add(e.session_id);
  }
  return Object.entries(acc)
    .filter(([, a]) => a.visits.size > 0)
    .map(([key, a]) => {
      const timedIds = Object.keys(a.ms).filter((x) => a.visits.has(x));
      const quick = timedIds.filter((x) => (viewCount[x] ?? 1) <= 1 && (totalMs[x] ?? 0) < QUICK_MS).length;
      const starters = [...a.started].filter((x) => a.visits.has(x)).length;
      return {
        key,
        label: a.label,
        kind: a.kind,
        visits: a.visits.size,
        landed: a.landed.size,
        timed: timedIds.length,
        medianSec: Math.round(median(timedIds.map((x) => a.ms[x] / 1000))),
        starters,
        startPct: pc(starters, a.visits.size),
        quick,
        quickPct: pc(quick, timedIds.length),
        noStarts: a.kind !== "legal" && a.visits.size >= NO_START_MIN && starters === 0,
      };
    })
    .sort((a, b) => b.visits - a.visits);
}

// ── Outbound links ─────────────────────────────────────────────────────────

export type OutboundKind = "instagram" | "tiktok" | "x" | "linkedin" | "youtube" | "app" | "other";
export const SOCIAL: OutboundKind[] = ["instagram", "tiktok", "x", "linkedin", "youtube"];
const OUT_LABEL: Record<OutboundKind, string> = {
  instagram: "Instagram",
  tiktok: "TikTok",
  x: "X (Twitter)",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  app: "The app / app stores",
  other: "Other sites",
};

export function outboundKind(host: string): OutboundKind {
  const h = host.toLowerCase().replace(/^www\./, "");
  const is = (d: string) => h === d || h.endsWith(`.${d}`);
  if (is("instagram.com")) return "instagram";
  if (is("tiktok.com")) return "tiktok";
  if (is("x.com") || is("twitter.com") || h === "t.co") return "x";
  if (is("linkedin.com") || h === "lnkd.in") return "linkedin";
  if (is("youtube.com") || h === "youtu.be") return "youtube";
  if (is("xyra.dev") || h === "apps.apple.com" || h === "play.google.com") return "app";
  return "other";
}

export type OutboundGroup = {
  kind: OutboundKind;
  label: string;
  verdict: "good" | "leak" | "neutral";
  people: number;
  clicks: number;
  /** People who left this way in a visit where they never pressed Start. */
  beforeStart: number;
  /** The page most of these clicks came from (plain name). */
  fromPage: string | null;
  /** The homepage part last seen before the click, most often. */
  nearPart: string | null;
  hosts: string[];
};

export type SiteOutbound = {
  groups: OutboundGroup[];
  /** People who pressed Start (that's the way to the app: those buttons aren't outbound clicks). */
  toApp: number;
  /** People who left for a social site in a visit without pressing Start. */
  socialLeak: number;
  people: number;
  takeaway: string;
};

function top(m: Record<string, number>): string | null {
  const e = Object.entries(m).sort((a, b) => b[1] - a[1])[0];
  return e ? e[0] : null;
}

export function siteOutbound(events: SiteEvent[]): SiteOutbound {
  const ordered = events.some((e) => e.created_at) ? [...events].sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? "")) : events;
  const startedSessions = new Set<string>();
  const starters = new Set<string>();
  for (const e of ordered) if (isStartPress(e)) {
    startedSessions.add(e.session_id);
    starters.add(e.visitor_id);
  }
  const lastPart: Record<string, string> = {};
  type Acc = { people: Set<string>; clicks: number; before: Set<string>; pages: Record<string, number>; parts: Record<string, number>; hosts: Set<string> };
  const acc: Partial<Record<OutboundKind, Acc>> = {};
  const all = new Set<string>();
  for (const e of ordered) {
    if (e.event_name === "section_view" && pathOf(e) === "/") {
      const n = str(e.metadata?.section_name);
      if (n) lastPart[e.session_id] = n;
    } else if (e.event_name === "outbound_click") {
      const host = (str(e.metadata?.host) || "unknown").replace(/^www\./, "");
      const k = outboundKind(host);
      const a = (acc[k] ??= { people: new Set(), clicks: 0, before: new Set(), pages: {}, parts: {}, hosts: new Set() });
      a.people.add(e.visitor_id);
      all.add(e.visitor_id);
      a.clicks++;
      a.hosts.add(host);
      if (!startedSessions.has(e.session_id)) a.before.add(e.visitor_id);
      const page = pageName(e.path).label;
      a.pages[page] = (a.pages[page] ?? 0) + 1;
      if (pathOf(e) === "/" && lastPart[e.session_id]) a.parts[lastPart[e.session_id]] = (a.parts[lastPart[e.session_id]] ?? 0) + 1;
    }
  }
  const groups: OutboundGroup[] = (Object.entries(acc) as [OutboundKind, Acc][])
    .map(([kind, a]) => ({
      kind,
      label: OUT_LABEL[kind],
      verdict: kind === "app" ? ("good" as const) : SOCIAL.includes(kind) && a.before.size > 0 ? ("leak" as const) : ("neutral" as const),
      people: a.people.size,
      clicks: a.clicks,
      beforeStart: a.before.size,
      fromPage: top(a.pages),
      nearPart: top(a.parts) ? partLabel(top(a.parts)!) : null,
      hosts: [...a.hosts].sort(),
    }))
    .sort((a, b) => b.people - a.people);
  const socialLeak = new Set(
    (Object.entries(acc) as [OutboundKind, Acc][]).filter(([k]) => SOCIAL.includes(k)).flatMap(([, a]) => [...a.before]),
  ).size;
  const toApp = starters.size;
  const topLeak = groups.find((g) => g.verdict === "leak");
  const takeaway =
    all.size === 0
      ? `Nobody clicked a link to another site. ${toApp} people pressed Start (that's how people get to the app).`
      : socialLeak === 0
        ? `${toApp} people went to the app by pressing Start; the ${all.size} who clicked away had already pressed it or went somewhere harmless. Nothing leaking.`
        : socialLeak >= toApp / 2
          ? `${socialLeak} people left for socials without pressing Start, against ${toApp} who pressed it. The social links are pulling people away${topLeak?.nearPart ? `, mostly from ${topLeak.nearPart}` : ""}.`
          : `${socialLeak} people left for socials without pressing Start, against ${toApp} who pressed it. A small leak${topLeak ? `, mostly to ${topLeak.label}` : ""}.`;
  return { groups, toApp, socialLeak, people: all.size, takeaway };
}

// ── Do this ────────────────────────────────────────────────────────────────

export type SiteAction = {
  id: string;
  tone: "bad" | "good" | "info";
  /** What we saw, with the numbers. */
  saw: string;
  /** One concrete thing to try. */
  tryThis: string;
};

export type SiteReport = {
  headline: SiteHeadline;
  byDevice: Record<Device, SiteHeadline>;
  pages: PageRow[];
  outbound: SiteOutbound;
};

export function buildSite(events: SiteEvent[]): SiteReport {
  return { headline: siteHeadline(events), byDevice: headlineByDevice(events), pages: sitePages(events), outbound: siteOutbound(events) };
}

/** Each rule needs this many visits on its own base before it says anything. */
export const MIN_BASE = 30;

/**
 * The "Do this" list, most useful first (≤ 6). Rules:
 *   drop       the biggest fall between two homepage parts (≥ 10 points)
 *   top_only   ≥ 35% of homepage visits never scroll past the first screen
 *   no_starts  the busiest page with ≥ 20 visits and nobody pressing Start on it
 *   leak       ≥ 5 people left for socials without pressing Start, ≥ a quarter as many as pressed it
 *   phone      phone visits leave in 10 s ≥ 10 points more often than laptop ones, or press Start under half as often
 *   quick      ≥ 30% of all visits are one page and under 10 s (when the phone rule didn't fire)
 *   best       the homepage part whose viewers press Start ≥ 1.5× the average
 *   pricing_early, video  from homeInsights
 */
export function siteActions(site: SiteReport, j: HomeJourney, insights: HomeInsight[] = homeInsights(j)): SiteAction[] {
  const h = site.headline;
  if (h.visitors < MIN_BASE) return [{ id: "few", tone: "info", saw: `Only ${h.visitors} people visited in this period.`, tryThis: "Pick a longer range (30d or 90d) before changing anything." }];
  const out: SiteAction[] = [];
  const from = (id: HomeInsight["id"]) => {
    const x = insights.find((i) => i.id === id);
    if (x?.tryThis) out.push({ id, tone: x.tone, saw: x.text, tryThis: x.tryThis });
  };

  from("drop");
  from("top_only");

  const dead = site.pages.find((p) => p.noStarts);
  if (dead) {
    out.push({
      id: "no_starts",
      tone: "bad",
      saw: `${dead.label} had ${dead.visits} visits and nobody pressed Start on it${dead.timed >= 10 ? ` (half were over in ${dead.medianSec}s)` : ""}.`,
      tryThis: dead.kind === "content" ? `Put a Start button at the top and bottom of ${dead.label}, with one line on what Xyra is.` : `Check ${dead.label} on a phone: is there a Start button on the first screen, and does it work?`,
    });
  }

  const o = site.outbound;
  if (o.socialLeak >= 5 && o.socialLeak >= o.toApp / 4) {
    const where = o.groups.filter((g) => g.verdict === "leak").slice(0, 2).map((g) => g.label).join(" and ");
    const near = o.groups.find((g) => g.verdict === "leak")?.nearPart;
    out.push({
      id: "leak",
      tone: "bad",
      saw: `${o.socialLeak} people left for ${where} without pressing Start${near ? ` (most from ${near})` : ""}. ${o.toApp} pressed Start.`,
      tryThis: "Move social links below the last Start button (footer only), or open them in a new tab so the site stays open.",
    });
  }

  const ph = site.byDevice.phone, lp = site.byDevice.laptop;
  let phoneFired = false;
  if (ph.timed >= 20 && lp.timed >= 20 && ph.quickPct - lp.quickPct >= 10) {
    phoneFired = true;
    out.push({
      id: "phone",
      tone: "bad",
      saw: `On a phone, ${P(ph.quickPct)} of visits are over within 10 seconds; on a laptop, ${P(lp.quickPct)}. ${P(pc(h.phonePeople, h.phonePeople + h.laptopPeople))} of people are on a phone.`,
      tryThis: "Open xyra.dev on your phone: does the first screen say what Xyra is and show Start without scrolling, and does it load fast?",
    });
  } else if (ph.visitors >= MIN_BASE && lp.visitors >= MIN_BASE && lp.startPct >= 2 && ph.startPct < lp.startPct / 2) {
    phoneFired = true;
    out.push({
      id: "phone",
      tone: "bad",
      saw: `People on a phone press Start ${P(ph.startPct)} of the time; on a laptop, ${P(lp.startPct)}.`,
      tryThis: "On a phone, Start asks to send a link to their laptop. Try letting phone people sign up right there, or say why the laptop up front.",
    });
  }
  if (!phoneFired && h.timed >= MIN_BASE && h.quickPct >= 30) {
    out.push({
      id: "quick",
      tone: "bad",
      saw: `${P(h.quickPct)} of visits look at one page for under 10 seconds and leave. Half of all visits are over in ${h.medianSec}s.`,
      tryThis: "Check where these come from (Sources below): a post or ad that promises something the first screen doesn't show loses them.",
    });
  }

  from("best");
  from("pricing_early");
  from("video");
  return out.slice(0, 6);
}
