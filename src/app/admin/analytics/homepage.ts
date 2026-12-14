// What people do on the homepage, in plain words (Cole, 2026-12-14: "explain
// that better … it's not really making sense or actionable"). One base for
// everything: the sessions that viewed xyra.dev/ in the period. For each part
// of the page, in page order: how many of those visits saw it, and of those,
// how many pressed Start. Then a few findings, each with something to try.
// Pure (no IO) so tests/adminHomeJourney.test.mjs can drive it.

export type HomeEvent = {
  event_name: string;
  session_id: string;
  visitor_id: string;
  path: string | null;
  metadata: Record<string, unknown> | null;
};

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

export type HomeStep = {
  section: string;
  label: string;
  hint: string;
  /** Homepage visits that saw this part. */
  saw: number;
  /** saw / visits, 0–100. */
  pct: number;
  /** Of the visits that saw it, how many pressed Start (any Start button). */
  pressedStart: number;
  startPct: number;
};

export type HomeJourney = {
  visits: number;
  steps: HomeStep[];
  pressedStart: number;
  startPct: number;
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
};

const pathOf = (e: HomeEvent) => (e.path ?? "").split("?")[0].split("#")[0] || "/";
const s = (v: unknown) => (typeof v === "string" ? v : "");
const pc = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : 0);
const isStart = (e: HomeEvent) => e.event_name === "cta_click" && /start/i.test(s(e.metadata?.button_label));
const loc = (e: HomeEvent) => s(e.metadata?.cta_location).replace(/_/g, " ");

export function buildHomeJourney(events: HomeEvent[]): HomeJourney {
  const home = new Set<string>();
  for (const e of events) if (e.event_name === "pageview" && pathOf(e) === "/") home.add(e.session_id);

  const seen: Record<string, Set<string>> = {};
  const started = new Set<string>();
  const pageviews: Record<string, number> = {};
  const engaged: Record<string, number> = {};
  const pricingBtn = new Set<string>();
  const unmuted = new Set<string>();
  const outbound: Record<string, Set<string>> = {};
  for (const e of events) {
    if (!home.has(e.session_id)) continue;
    if (e.event_name === "section_view") {
      const name = s(e.metadata?.section_name);
      if (name) (seen[name] ??= new Set()).add(e.session_id);
    } else if (isStart(e)) started.add(e.session_id);
    else if (e.event_name === "cta_click" && loc(e) === "hero nav" && /pricing/i.test(s(e.metadata?.button_label))) pricingBtn.add(e.visitor_id);
    else if (e.event_name === "cta_click" && /vent/.test(loc(e)) && /unmute/i.test(s(e.metadata?.button_label))) unmuted.add(e.session_id);
    else if (e.event_name === "pageview") pageviews[e.session_id] = (pageviews[e.session_id] ?? 0) + 1;
    else if (e.event_name === "page_engaged" && pathOf(e) === "/") engaged[e.session_id] = (engaged[e.session_id] ?? 0) + (typeof e.metadata?.ms === "number" ? e.metadata.ms : 0);
    else if (e.event_name === "outbound_click") (outbound[s(e.metadata?.host) || "unknown"] ??= new Set()).add(e.visitor_id);
  }

  const visits = home.size;
  const steps: HomeStep[] = HOME_PARTS.map((p) => {
    const set = seen[p.section] ?? new Set<string>();
    const st = [...set].filter((x) => started.has(x)).length;
    return { ...p, saw: set.size, pct: pc(set.size, visits), pressedStart: st, startPct: pc(st, set.size) };
  });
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
  };
}

export type HomeInsight = { tone: "bad" | "good" | "info"; text: string; tryThis?: string };

const P = (n: number) => `${Math.round(n)}%`;

/** A few plain findings, most important first. Needs some volume to say anything. */
export function homeInsights(j: HomeJourney): HomeInsight[] {
  if (j.visits < 30) return [{ tone: "info", text: `Only ${j.visits} homepage visits in this period: too few to read much into. Pick a longer range.` }];
  const out: HomeInsight[] = [];
  const top = j.steps[0];
  const seenSteps = j.steps.filter((x) => x.saw > 0);

  // 1. how many never get past the first screen
  const topOnlyPct = pc(j.topOnly, j.visits);
  if (topOnlyPct >= 35) {
    out.push({
      tone: "bad",
      text: `${P(topOnlyPct)} of visits never scroll past the top of the page. For them, the first screen is the whole website.`,
      tryThis: "Make the first screen sell on its own: say what Xyra does in one line, show the price, keep Start in view. Test a different headline or top video.",
    });
  }

  // 2. the biggest drop between two parts, in page order
  let worst: { a: HomeStep; b: HomeStep; drop: number } | null = null;
  for (let i = 1; i < seenSteps.length; i++) {
    const a = seenSteps[i - 1], b = seenSteps[i];
    const drop = a.pct - b.pct;
    if (drop > 0 && (!worst || drop > worst.drop)) worst = { a, b, drop };
  }
  if (worst && worst.drop >= 10 && worst.a !== top) {
    out.push({
      tone: "bad",
      text: `The biggest drop is after ${worst.a.label}: ${P(worst.a.pct)} of visits see it, only ${P(worst.b.pct)} get to ${worst.b.label}.`,
      tryThis: `Shorten ${worst.a.label}, or move what comes after it higher up.`,
    });
  }

  // 3. which part goes with pressing Start
  const ranked = seenSteps.filter((x) => x.saw >= 20 && x !== top).sort((a, b) => b.startPct - a.startPct);
  const best = ranked[0];
  if (best && best.startPct >= j.startPct * 1.5 && best.startPct >= 5) {
    out.push({
      tone: "good",
      text: `Visits that reach ${best.label} press Start ${P(best.startPct)} of the time, against ${P(j.startPct)} for the homepage overall${j.topOnly >= 20 ? ` and ${P(j.startPctTopOnly)} for visits that stay at the top` : ""}.`,
      tryThis: `${best.label} is doing the convincing. Try moving it (or a short version of it) higher up the page.`,
    });
  }

  // 4. people want the price early
  const how = j.steps.find((x) => x.section === "how"), pricing = j.steps.find((x) => x.section === "pricing");
  if (how && pricing && pricing.pct > how.pct + 5 && j.pricingButton >= 10) {
    out.push({
      tone: "info",
      text: `More visits see Pricing (${P(pricing.pct)}) than How it works (${P(how.pct)}), because ${j.pricingButton} people jumped there with the Pricing button at the top.`,
      tryThis: "People want the price early. Put “free to start” and the price in the first screen.",
    });
  }

  // 5. quick leavers
  if (j.timed >= 30) {
    const q = pc(j.quickLeaves, j.timed);
    if (q >= 25) out.push({ tone: "bad", text: `${P(q)} of visits leave within 10 seconds without opening another page. Half of all visits last under ${j.medianSec}s (the average, ${j.avgSec}s, is pulled up by a few long ones).`, tryThis: "They decide in seconds. Check where these visits come from (Sources above): a link or ad that promises something the top of the page doesn't show loses them." });
  }

  // 6. the video
  if (j.videoSaw >= 20) {
    const u = pc(j.videoUnmuted, j.videoSaw);
    out.push({ tone: u >= 25 ? "good" : "info", text: `${j.videoUnmuted} of the ${j.videoSaw} visits that reached the “just vent.” video turned the sound on (${P(u)}).`, tryThis: u < 25 ? "Most watch it muted. Put captions on it, or make it work without sound." : undefined });
  }

  // 7. leaving for socials
  if (j.outboundPeople >= 10) {
    const hosts = j.outbound.slice(0, 2).map((o) => `${o.host} (${o.people})`).join(" and ");
    out.push({ tone: "info", text: `${j.outboundPeople} people clicked off the site, mostly to ${hosts}.`, tryThis: "Links to your socials pull people away before they press Start. Keep them below the last Start button." });
  }
  return out;
}
