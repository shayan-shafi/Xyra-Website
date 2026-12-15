// "What people do on the homepage" (src/app/admin/analytics/homepage.ts):
// one base (homepage visits), parts in page order, Start rate per part, findings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHomeJourney, homeInsights, HOME_PARTS } from "../src/app/admin/analytics/homepage.ts";

const ev = (session_id, event_name, metadata = null, path = "/") => ({ session_id, visitor_id: `v-${session_id}`, event_name, path, metadata, created_at: "2026-12-10T00:00:00Z" });
const visit = (id, sections = [], { start = false, ms, scroll, device } = {}) => [
  ev(id, "pageview", device ? { device } : null),
  ...sections.map((name) => ev(id, "section_view", { section_name: name })),
  ...(start ? [ev(id, "cta_click", { cta_location: "brain_hero", button_label: "start your brain", destination: "app_signup" })] : []),
  ...(ms != null ? [ev(id, "page_engaged", { ms })] : []),
  ...(scroll ? [ev(id, "scroll_depth", { threshold: scroll })] : []),
];

test("every number is of homepage visits; other pages don't count", () => {
  const j = buildHomeJourney([...visit("a", ["brain_hero", "logos"]), ev("b", "pageview", null, "/privacy"), ev("b", "section_view", { section_name: "logos" }, "/privacy")]);
  assert.equal(j.visits, 1);
  assert.equal(j.steps.find((s) => s.section === "logos").saw, 1);
});

test("parts come in page order with Start rate of those who saw them", () => {
  const events = [
    ...visit("a", ["brain_hero", "logos", "pricing"], { start: true }),
    ...visit("b", ["brain_hero", "logos"]),
    ...visit("c", ["brain_hero"]),
    ...visit("d", ["brain_hero"]),
  ];
  const j = buildHomeJourney(events);
  assert.deepEqual(j.steps.map((s) => s.section), HOME_PARTS.map((p) => p.section));
  const pricing = j.steps.find((s) => s.section === "pricing");
  assert.equal(pricing.pct, 25);
  assert.equal(pricing.startPct, 100);
  assert.equal(j.pressedStart, 1);
  assert.equal(j.startPct, 25);
  assert.equal(j.topOnly, 2); // c and d saw nothing below the top and didn't scroll
});

test("scrolling counts as getting past the top even without a section view", () => {
  const j = buildHomeJourney([...visit("a", ["brain_hero"], { scroll: 25 })]);
  assert.equal(j.topOnly, 0);
});

test("time: median and quick leaves use timed homepage visits only", () => {
  const j = buildHomeJourney([...visit("a", [], { ms: 4000 }), ...visit("b", [], { ms: 6000 }), ...visit("c", [], { ms: 120000 }), ...visit("d")]);
  assert.equal(j.timed, 3);
  assert.equal(j.medianSec, 6);
  assert.equal(j.quickLeaves, 2);
});

test("findings: most visits stuck at the top, and the part that converts", () => {
  const events = [];
  for (let i = 0; i < 60; i++) events.push(...visit(`top${i}`, ["brain_hero"]));
  for (let i = 0; i < 40; i++) events.push(...visit(`deep${i}`, ["brain_hero", "logos", "how", "pricing"], { start: i < 12 }));
  const text = homeInsights(buildHomeJourney(events)).map((x) => x.text).join("\n");
  assert.match(text, /60% of homepage visits never scroll past the top/);
  assert.match(text, /Visits that reach .* press Start 30% of the time/);
});

test("too few visits: says so instead of guessing", () => {
  const out = homeInsights(buildHomeJourney(visit("a", ["brain_hero"])));
  assert.equal(out.length, 1);
  assert.match(out[0].text, /too few/);
});

test("a press on a non-Start button (pricing) isn't a Start", () => {
  const j = buildHomeJourney([...visit("a", ["brain_hero"]), ev("a", "cta_click", { cta_location: "hero_nav", button_label: "pricing" })]);
  assert.equal(j.pressedStart, 0);
});

test("phone vs laptop: each part and scroll depth split by the visit's device", () => {
  const events = [
    ...visit("p1", ["brain_hero"], { device: "phone" }),
    ...visit("p2", ["brain_hero", "logos"], { device: "phone", scroll: 25 }),
    ...visit("l1", ["brain_hero", "logos"], { device: "desktop", start: true, scroll: 25 }),
    ...visit("old", ["brain_hero"]), // before the device split: in the totals, in neither device
  ];
  const j = buildHomeJourney(events);
  assert.equal(j.phoneVisits, 2);
  assert.equal(j.laptopVisits, 1);
  const logos = j.steps.find((s) => s.section === "logos");
  assert.equal(logos.phone.pct, 50);
  assert.equal(logos.laptop.pct, 100);
  assert.equal(logos.laptop.startPct, 100);
  assert.equal(j.laptopStartPct, 100);
  assert.equal(j.phoneStartPct, 0);
  const s25 = j.scroll.find((s) => s.threshold === 25);
  assert.deepEqual([s25.all, s25.phone, s25.laptop], [2, 1, 1]);
  assert.equal(s25.allPct, 50);
});

test("biggest drop skips the fall off the top and names the parts", () => {
  const events = [];
  for (let i = 0; i < 50; i++) events.push(...visit(`a${i}`, ["brain_hero", "logos", "how", ...(i < 10 ? ["pricing"] : [])]));
  for (let i = 0; i < 50; i++) events.push(...visit(`b${i}`, ["brain_hero"]));
  const j = buildHomeJourney(events);
  assert.equal(j.biggestDrop.after, "how");
  assert.equal(j.biggestDrop.next, "pricing");
  assert.equal(j.biggestDrop.drop, 40);
  assert.ok(homeInsights(j).some((x) => x.id === "drop" && /after How it works/.test(x.text)));
});
