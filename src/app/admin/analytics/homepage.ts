// What people do on the homepage, in plain words (Cole, 2026-12-14: "explain
// that better … it's not really making sense or actionable"). One base for
// everything: the sessions that viewed xyra.dev/ in the period. For each part
// of the page, in page order: how many of those visits saw it, and of those,
// how many pressed Start. Then a few findings, each with something to try.
// Pure (no IO) so tests/adminHomeJourney.test.mjs can drive it.
// 2026-12-14: phone vs laptop per part (metadata.device, set server-side from
// the user agent) and scroll depth per device; the biggest drop
// is worked out here so the view can mark that row. "Pressed Start" is
// src/lib/startPress.ts, the same rule as the Funnel tab and the tiles.
// 2026-12-16 (Cole: "how do they press Start on the phone demo when there's no
// button there"): a part is credited only with presses made AFTER it was on
// screen, split by device, and `buttons` says which Start button was pressed.
// No "best part" finding any more: people who scroll far are keener anyway, so
// it only ever named whatever sat lowest on the page.

import { startKind } from "../../../lib/startPress.ts";

export type HomeEvent = {
  event_name: string;
  session_id: string;
  visitor_id: string;
  path: string | null;
  metadata: Record<string, unknown> | null;
  /** ISO time. Only used to tell old (pre-2026-11-15) Start presses apart. */
  created_at?: string;
};

export type Device = "phone" | "laptop";
/** Phone or laptop (anything not a phone: laptop, desktop, tablet). Null on events from before the split. */
export function deviceOf(e: HomeEvent): Device | null {
  const d = e.metadata?.device;
  return d === "phone" ? "phone" : d === "desktop" ? "laptop" : null;
}
/** One device per visit: the first event that says. */
export function sessionDevices(events: HomeEvent[]): Map<string, Device> {
  const m = new Map<string, Device>();
  for (const e of events) {
    if (m.has(e.session_id)) continue;
    const d = deviceOf(e);
    if (d) m.set(e.session_id, d);
  }
  return m;
}
export function isStartPress(e: HomeEvent): boolean {
  // An event with no time is treated as new (so an untyped click doesn't count).
  return startKind({ event_name: e.event_name, created_at: e.created_at ?? "9999", metadata: e.metadata }) !== null;
}

/** The Start buttons, by cta_location (StartButton's `location`). Anything else is another page's button. */
export const START_BUTTONS: { location: string; label: string }[] = [
  { location: "brain_hero", label: "Big button at the top" },
  { location: "hero_nav", label: "Small link in the top corner" },
  { location: "pricing", label: "Under Pricing" },
  { location: "cta_bottom", label: "Last Start button" },
];
const OTHER_BUTTON = "On another page";

/** The homepage, top to bottom (src/app/page.tsx → BrainHero, LogoMarquee,
 *  HowItWorks, Pricing, Explainer: vent → phone → socials → cta; Footer).
 *  Keep in step with the page. `section` is the useSectionView name. */
export const HOME_PARTS: { section: string; label: string; hint: string }[] = [
  { section: "brain_hero", label: "Top of the page", hint: "the brain and the first Start button" },
  { section: "logos", label: "Logo strip", hint: "the apps it works with" },
  { section: "how", label: "How it works", hint: "" },
  { section: "pricing", label: "Pricing", hint: "" },
  { section: "vent", label: "“just vent.” video", hint: "" },
  { section: "phone_canvas", label: "Phone demo", hint: "" },
  { section: "socials", label: "Reels and feedback", hint: "" },
  { section: "cta", label: "Last Start button", hint: "" },
  { section: "footer", label: "Bottom of the page", hint: "" },
];

export type StepSplit = { saw: number; pct: number; pressedStart: number; startPct: number };

export type HomeStep = {
  section: string;
  label: string;
  hint: string;
  /** Homepage visits that saw this part. */
  saw: number;
  /** saw / visits, 0–100. */
  pct: number;
  /** Of the visits that saw it, how many pressed Start (any Start button) after it was on screen. */
  pressedStart: number;
  startPct: number;
  phone: StepSplit;
  laptop: StepSplit;
};

/** Visits by the Start button they pressed first. The rows add up to pressedStart. */
export type ButtonRow = { label: string; all: number; phone: number; laptop: number };

export type ScrollStep = { threshold: number; all: number; allPct: number; phone: number; phonePct: number; laptop: number; laptopPct: number };

export type HomeJourney = {
  visits: number;
  steps: HomeStep[];
  pressedStart: number;
  startPct: number;
  phoneStarts: number;
  laptopStarts: number;
  buttons: ButtonRow[];
  /** Start rate of the visits that never got past the top. */
  startPctTopOnly: number;
  topOnly: number;
  /** Homepage visits with engaged time (tracked since Dec 2026). */
  timed: number;
  medianSec: number;
  avgSec: number;
  /** Timed visits that saw one page and left inside 10 s. */
  quickLeaves: number;
  pricingButton: number;
  videoSaw: number;
  videoUnmuted: number;
  outbound: { host: string; people: number }[];
  outboundPeople: number;
  /** Homepage visits by device (visits from before the split are in neither). */
  phoneVisits: number;
  laptopVisits: number;
  phoneStartPct: number;
  laptopStartPct: number;
  /** How far down the homepage, of homepage visits (the tracker fires 25/50/75/90). */
  scroll: ScrollStep[];
  /** The biggest fall in "saw it" between two parts in page order (null under 10 points). */
  biggestDrop: { after: string; next: string; from: number; to: number; drop: number } | null;
};

const pathOf = (e: HomeEvent) => (e.path ?? "").split("?")[0].split("#")[0] || "/";
const s = (v: unknown) => (typeof v === "string" ? v : "");
const pc = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);
const isStart = isStartPress;
const loc = (e: HomeEvent) => s(e.metadata?.cta_location).replace(/_/g, " ");

export function buildHomeJourney(unordered: HomeEvent[]): HomeJourney {
  // oldest first (stable), so "pressed after seeing it" can be told
  const events = [...unordered].sort((a, b) => (a.created_at ?? "").localeCompare(b.created_at ?? ""));
  const home = new Set<string>();
  for (const e of events) if (e.event_name === "pageview" && pathOf(e) === "/") home.add(e.session_id);

  const seen: Record<string, Set<string>> = {};
  const seenAt: Record<string, Map<string, string>> = {}; // part → visit → when it was first on screen
  const started = new Set<string>();
  const lastStart = new Map<string, string>(); // visit → its last Start press
  const firstButton = new Map<string, string>(); // visit → the Start button it pressed first
  const pageviews: Record<string, number> = {};
  const engaged: Record<string, number> = {};
  const pricingBtn = new Set<string>();
  const unmuted = new Set<string>();
  const outbound: Record<string, Set<string>> = {};
  for (const e of events) {
    if (!home.has(e.session_id)) continue;
    if (e.event_name === "section_view") {
      const name = s(e.metadata?.section_name);
      if (name) {
        (seen[name] ??= new Set()).add(e.session_id);
        const at = (seenAt[name] ??= new Map());
        if (!at.has(e.session_id)) at.set(e.session_id, e.created_at ?? "");
      }
    } else if (isStart(e)) {
      started.add(e.session_id);
      lastStart.set(e.session_id, e.created_at ?? "");
      if (!firstButton.has(e.session_id)) firstButton.set(e.session_id, s(e.metadata?.cta_location));
    }
    else if (e.event_name === "cta_click" && loc(e) === "hero nav" && /pricing/i.test(s(e.metadata?.button_label))) pricingBtn.add(e.visitor_id);
    else if (e.event_name === "cta_click" && /vent/.test(loc(e)) && /unmute/i.test(s(e.metadata?.button_label))) unmuted.add(e.session_id);
    else if (e.event_name === "pageview") pageviews[e.session_id] = (pageviews[e.session_id] ?? 0) + 1;
    else if (e.event_name === "page_engaged" && pathOf(e) === "/") engaged[e.session_id] = (engaged[e.session_id] ?? 0) + (typeof e.metadata?.ms === "number" ? e.metadata.ms : 0);
    else if (e.event_name === "outbound_click") (outbound[s(e.metadata?.host) || "unknown"] ??= new Set()).add(e.visitor_id);
  }

  const visits = home.size;
  const dev = sessionDevices(events.filter((e) => home.has(e.session_id)));
  const homeOf = (d: Device) => [...home].filter((x) => dev.get(x) === d).length;
  const phoneVisits = homeOf("phone"), laptopVisits = homeOf("laptop");
  // Pressed Start (any button) once this part had been on screen. Same instant counts.
  const startedAfter = (section: string, id: string) => started.has(id) && (lastStart.get(id) ?? "") >= (seenAt[section]?.get(id) ?? "");
  const split = (section: string, set: Set<string>, d: Device, base: number): StepSplit => {
    const ids = [...set].filter((x) => dev.get(x) === d);
    const st = ids.filter((x) => startedAfter(section, x)).length;
    return { saw: ids.length, pct: pc(ids.length, base), pressedStart: st, startPct: pc(st, ids.length) };
  };
  const steps: HomeStep[] = HOME_PARTS.map((p) => {
    const set = seen[p.section] ?? new Set<string>();
    const st = [...set].filter((x) => startedAfter(p.section, x)).length;
    return {
      ...p,
      saw: set.size,
      pct: pc(set.size, visits),
      pressedStart: st,
      startPct: pc(st, set.size),
      phone: split(p.section, set, "phone", phoneVisits),
      laptop: split(p.section, set, "laptop", laptopVisits),
    };
  });
  const scrolled: Record<number, Set<string>> = {};
  for (const e of events) {
    if (e.event_name !== "scroll_depth" || pathOf(e) !== "/" || !home.has(e.session_id)) continue;
    const t = typeof e.metadata?.threshold === "number" ? e.metadata.threshold : 0;
    (scrolled[t] ??= new Set()).add(e.session_id);
  }
  const scroll: ScrollStep[] = [25, 50, 75, 90].map((t) => {
    const set = scrolled[t] ?? new Set<string>();
    const ph = [...set].filter((x) => dev.get(x) === "phone").length;
    const lp = [...set].filter((x) => dev.get(x) === "laptop").length;
    return { threshold: t, all: set.size, allPct: pc(set.size, visits), phone: ph, phonePct: pc(ph, phoneVisits), laptop: lp, laptopPct: pc(lp, laptopVisits) };
  });
  const startedOn = (d: Device) => [...started].filter((x) => dev.get(x) === d).length;

  const buttons: ButtonRow[] = [...START_BUTTONS.map((b) => b.label), OTHER_BUTTON].map((label) => {
    const ids = [...firstButton].filter(([, where]) => (START_BUTTONS.find((b) => b.location === where)?.label ?? OTHER_BUTTON) === label).map(([id]) => id);
    return { label, all: ids.length, phone: ids.filter((x) => dev.get(x) === "phone").length, laptop: ids.filter((x) => dev.get(x) === "laptop").length };
  });

  // biggest drop between two parts that were seen at all, in page order (not off the top: "never scrolled" covers that)
  const seenSteps = steps.filter((x) => x.saw > 0);
  let worst: HomeJourney["biggestDrop"] = null;
  for (let i = 1; i < seenSteps.length; i++) {
    const a = seenSteps[i - 1], b = seenSteps[i];
    if (a.section === HOME_PARTS[0].section) continue;
    const drop = Math.round((a.pct - b.pct) * 10) / 10;
    if (drop >= 10 && (!worst || drop > worst.drop)) worst = { after: a.section, next: b.section, from: a.pct, to: b.pct, drop };
  }
  // "never got past the top": no section after the hero, and under 25% scroll
  const below = new Set<string>();
  for (const p of HOME_PARTS.slice(1)) for (const x of seen[p.section] ?? []) below.add(x);
  for (const e of events) if (e.event_name === "scroll_depth" && pathOf(e) === "/" && home.has(e.session_id)) below.add(e.session_id);
  const topOnlySet = [...home].filter((x) => !below.has(x));
  const timedIds = Object.keys(engaged);
  const secs = timedIds.map((x) => engaged[x] / 1000).sort((a, b) => a - b);
  const mid = secs.length ? (secs.length % 2 ? secs[(secs.length - 1) / 2] : (secs[secs.length / 2 - 1] + secs[secs.length / 2]) / 2) : 0;
  const out = Object.entries(outbound).map(([host, v]) => ({ host: host.replace(/^www\./, ""), people: v.size })).sort((a, b) => b.people - a.people);
  return {
    visits,
    steps,
    pressedStart: started.size,
    startPct: pc(started.size, visits),
    phoneStarts: startedOn("phone"),
    laptopStarts: startedOn("laptop"),
    buttons,
    topOnly: topOnlySet.length,
    startPctTopOnly: pc(topOnlySet.filter((x) => started.has(x)).length, topOnlySet.length),
    timed: timedIds.length,
    medianSec: Math.round(mid),
    avgSec: secs.length ? Math.round(secs.reduce((a, b) => a + b, 0) / secs.length) : 0,
    quickLeaves: timedIds.filter((x) => (pageviews[x] ?? 1) <= 1 && engaged[x] < 10_000).length,
    pricingButton: pricingBtn.size,
    videoSaw: seen.vent?.size ?? 0,
    videoUnmuted: unmuted.size,
    outbound: out,
    outboundPeople: new Set(Object.values(outbound).flatMap((v) => [...v])).size,
    phoneVisits,
    laptopVisits,
    phoneStartPct: pc(startedOn("phone"), phoneVisits),
    laptopStartPct: pc(startedOn("laptop"), laptopVisits),
    scroll,
    biggestDrop: worst,
  };
}

export type HomeInsight = {
  /** Stable name so the site "Do this" list can pick and order findings. */
  id: "few" | "top_only" | "drop" | "pricing_early" | "quick" | "video" | "socials";
  tone: "bad" | "good" | "info";
  text: string;
  tryThis?: string;
};

const P = (n: number) => `${Math.round(n)}%`;
export const partLabel = (section: string) => HOME_PARTS.find((p) => p.section === section)?.label ?? section.replace(/_/g, " ");

/** A few plain findings, most important first. Needs some volume to say anything. */
export function homeInsights(j: HomeJourney): HomeInsight[] {
  if (j.visits < 30) return [{ id: "few", tone: "info", text: `Only ${j.visits} homepage visits in this period: too few to read much into. Pick a longer range.` }];
  const out: HomeInsight[] = [];

  // 1. how many never get past the first screen
  const topOnlyPct = pc(j.topOnly, j.visits);
  if (topOnlyPct >= 35) {
    out.push({
      id: "top_only",
      tone: "bad",
      text: `${P(topOnlyPct)} of homepage visits never scroll past the top of the page. For them, the first screen is the whole website.`,
      tryThis: "Make the first screen sell on its own: say what Xyra does in one line, show the price, keep Start in view. Test a different headline or top video.",
    });
  }

  // 2. the biggest drop between two parts, in page order
  const d = j.biggestDrop;
  if (d) {
    out.push({
      id: "drop",
      tone: "bad",
      text: `The biggest drop is after ${partLabel(d.after)}: ${P(d.from)} of homepage visits see it, only ${P(d.to)} get to ${partLabel(d.next)}.`,
      tryThis: `Shorten ${partLabel(d.after)}, or move what comes after it higher up.`,
    });
  }

  // 3. people want the price early
  const how = j.steps.find((x) => x.section === "how"), pricing = j.steps.find((x) => x.section === "pricing");
  if (how && pricing && pricing.pct > how.pct + 5 && j.pricingButton >= 10) {
    out.push({
      id: "pricing_early",
      tone: "info",
      text: `More visits see Pricing (${P(pricing.pct)}) than How it works (${P(how.pct)}), because ${j.pricingButton} people jumped there with the Pricing button at the top.`,
      tryThis: "People want the price early. Put “free to start” and the price in the first screen.",
    });
  }

  // 4. quick leavers
  if (j.timed >= 30) {
    const q = pc(j.quickLeaves, j.timed);
    if (q >= 25) out.push({ id: "quick", tone: "bad", text: `${P(q)} of homepage visits leave within 10 seconds without opening another page. Half of them last under ${j.medianSec}s (the average, ${j.avgSec}s, is pulled up by a few long ones).`, tryThis: "They decide in seconds. Check where these visits come from (Sources): a link or ad that promises something the top of the page doesn't show loses them." });
  }

  // 5. the video
  if (j.videoSaw >= 20) {
    const u = pc(j.videoUnmuted, j.videoSaw);
    out.push({ id: "video", tone: u >= 25 ? "good" : "info", text: `${j.videoUnmuted} of the ${j.videoSaw} visits that reached the “just vent.” video turned the sound on (${P(u)}).`, tryThis: u < 25 ? "Most watch it muted. Put captions on it, or make it work without sound." : undefined });
  }

  // 6. leaving for socials
  if (j.outboundPeople >= 10) {
    const hosts = j.outbound.slice(0, 2).map((o) => `${o.host} (${o.people})`).join(" and ");
    out.push({ id: "socials", tone: "info", text: `${j.outboundPeople} people clicked off the site, mostly to ${hosts}.`, tryThis: "Links to your socials pull people away before they press Start. Keep them below the last Start button." });
  }
  return out;
}
