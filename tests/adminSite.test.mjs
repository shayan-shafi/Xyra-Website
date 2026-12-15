// "Site: what's working" (src/app/admin/analytics/site.ts): headline numbers,
// pages under plain names, where people leave to, and the Do this rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSite, headlineMeanings, outboundKind, pageName, siteActions, siteHeadline, siteOutbound, sitePages } from "../src/app/admin/analytics/site.ts";
import { buildHomeJourney } from "../src/app/admin/analytics/homepage.ts";

let clock = 0;
const at = () => new Date(Date.UTC(2026, 11, 10) + clock++ * 1000).toISOString();
const ev = (session_id, event_name, metadata = null, path = "/", visitor_id = `v-${session_id}`) => ({ session_id, visitor_id, event_name, path, metadata, created_at: at() });
const start = (id, path = "/") => ev(id, "cta_click", { cta_location: "brain_hero", button_label: "start your brain", destination: "app_signup" }, path);
const visit = (id, { path = "/", device = "desktop", ms, start: s = false, scroll, more = [] } = {}) => [
  ev(id, "pageview", { device }, path),
  ...(scroll ? [ev(id, "scroll_depth", { threshold: scroll, device }, path)] : []),
  ...(s ? [start(id, path)] : []),
  ...more.map((p) => ev(id, "pageview", { device }, p)),
  ...(ms != null ? [ev(id, "page_engaged", { ms, device }, path)] : []),
];

test("headline: people, Start rate, median time, fast leaves, halfway", () => {
  const events = [
    ...visit("a", { ms: 4000, start: true, scroll: 50 }),
    ...visit("b", { ms: 6000, scroll: 25, device: "phone" }),
    ...visit("c", { ms: 30000, more: ["/blog/x"], scroll: 75 }),
    ...visit("d", { path: "/x" }),
  ];
  const h = siteHeadline(events);
  assert.equal(h.visitors, 4);
  assert.equal(h.starters, 1);
  assert.equal(h.startPct, 25);
  assert.equal(h.timed, 3);
  assert.equal(h.medianSec, 6);
  assert.equal(h.quick, 2); // a and b: one page, under 10 s (c opened a second page)
  assert.equal(h.homeVisits, 3);
  assert.equal(h.halfway, 2); // 50 and 75 count, 25 doesn't
  assert.equal(h.phonePeople, 1);
  assert.match(headlineMeanings(h).start, /1 in 4 people/);
});

test("page names group many-address pages and keep the rest readable", () => {
  assert.equal(pageName("/").label, "Homepage");
  assert.equal(pageName("/invite/ABC123?qr=1").key, "/invite/*");
  assert.equal(pageName("/blog/some-post").label, "Blog posts");
  assert.equal(pageName("/terms").kind, "legal");
  assert.equal(pageName("/docs/mcp").key, "/docs*");
  assert.equal(pageName("/x/").key, "/x");
});

test("pages: visits, Start rate and fast leaves per page; flags traffic with no Starts", () => {
  const events = [];
  for (let i = 0; i < 25; i++) events.push(...visit(`inv${i}`, { path: `/invite/C${i}`, ms: 3000 }));
  for (let i = 0; i < 10; i++) events.push(...visit(`h${i}`, { ms: 20000, start: i < 5 }));
  for (let i = 0; i < 30; i++) events.push(...visit(`p${i}`, { path: "/privacy", ms: 3000 }));
  const rows = sitePages(events);
  const inv = rows.find((r) => r.key === "/invite/*");
  assert.equal(inv.visits, 25);
  assert.equal(inv.quickPct, 100);
  assert.equal(inv.noStarts, true);
  const home = rows.find((r) => r.key === "/");
  assert.equal(home.startPct, 50);
  assert.equal(home.noStarts, false);
  assert.equal(rows.find((r) => r.key === "/legal").noStarts, false); // legal pages aren't expected to sell
});

test("outbound: grouped by destination; socials without a Start are a leak", () => {
  assert.equal(outboundKind("l.instagram.com"), "instagram");
  assert.equal(outboundKind("t.co"), "x");
  assert.equal(outboundKind("www.tiktok.com"), "tiktok");
  assert.equal(outboundKind("example.com"), "other");
  const events = [
    ev("a", "pageview"),
    ev("a", "section_view", { section_name: "socials" }),
    ev("a", "outbound_click", { host: "www.instagram.com" }),
    ev("b", "pageview"),
    start("b"),
    ev("b", "outbound_click", { host: "tiktok.com" }),
    ev("c", "pageview"),
    ev("c", "outbound_click", { host: "github.com" }),
  ];
  const o = siteOutbound(events);
  const ig = o.groups.find((g) => g.kind === "instagram");
  assert.equal(ig.verdict, "leak");
  assert.equal(ig.nearPart, "Reels and feedback");
  assert.equal(ig.fromPage, "Homepage");
  assert.equal(o.groups.find((g) => g.kind === "tiktok").verdict, "neutral"); // pressed Start first
  assert.equal(o.groups.find((g) => g.kind === "other").verdict, "neutral");
  assert.equal(o.socialLeak, 1);
  assert.equal(o.toApp, 1);
  assert.match(o.takeaway, /1 people left for socials without pressing Start/);
});

test("Do this: page with no Starts, social leak, phone leaving fast", () => {
  const events = [];
  // laptop homepage visits: stay, some press Start
  for (let i = 0; i < 40; i++) events.push(...visit(`l${i}`, { ms: 40000, start: i < 8 }));
  // phone homepage visits: most leave fast, several leave for Instagram
  for (let i = 0; i < 40; i++) events.push(...visit(`p${i}`, { device: "phone", ms: i < 24 ? 3000 : 30000 }), ...(i < 10 ? [ev(`p${i}`, "outbound_click", { host: "instagram.com", device: "phone" })] : []));
  // invite links: traffic, nobody presses Start
  for (let i = 0; i < 22; i++) events.push(...visit(`i${i}`, { path: `/invite/K${i}`, ms: 15000 }));
  const site = buildSite(events);
  const acts = siteActions(site, buildHomeJourney(events));
  const ids = acts.map((a) => a.id);
  assert.ok(ids.includes("no_starts"), ids.join());
  assert.ok(ids.includes("leak"), ids.join());
  assert.ok(ids.includes("phone"), ids.join());
  assert.match(acts.find((a) => a.id === "no_starts").saw, /Invite links .* 22 visits and nobody pressed Start/);
  assert.match(acts.find((a) => a.id === "phone").saw, /On a phone, 60% of visits are over within 10 seconds; on a laptop, 0%/);
  for (const a of acts) assert.ok(a.saw && a.tryThis, a.id);
});

test("Do this: too little traffic says so instead of guessing", () => {
  const acts = siteActions(buildSite(visit("a")), buildHomeJourney(visit("a")));
  assert.deepEqual(acts.map((a) => a.id), ["few"]);
});
