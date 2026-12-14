// "What people do on the homepage" (src/app/admin/analytics/homepage.ts):
// one base (homepage visits), parts in page order, Start rate per part, findings.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildHomeJourney, homeInsights, HOME_PARTS } from "../src/app/admin/analytics/homepage.ts";

const ev = (session_id, event_name, metadata = null, path = "/") => ({ session_id, visitor_id: `v-${session_id}`, event_name, path, metadata });
const visit = (id, sections = [], { start = false, ms, scroll } = {}) => [
  ev(id, "pageview"),
  ...sections.map((name) => ev(id, "section_view", { section_name: name })),
  ...(start ? [ev(id, "cta_click", { cta_location: "brain_hero", button_label: "start your brain" })] : []),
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
  assert.match(text, /60% of visits never scroll past the top/);
  assert.match(text, /Visits that reach .* press Start 30% of the time/);
});

test("too few visits: says so instead of guessing", () => {
  const out = homeInsights(buildHomeJourney(visit("a", ["brain_hero"])));
  assert.equal(out.length, 1);
  assert.match(out[0].text, /too few/);
});
