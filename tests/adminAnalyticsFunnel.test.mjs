// Analytics + Funnel admin tabs: "Do this" rules and the pure aggregations.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  isMissingRelation,
  previousWindow,
  relChange,
  ratio,
  sample,
  channelOf,
  rollingRatio,
  stackAccountsBySource,
} from "../src/app/admin/analytics/metrics.ts";
import { analyticsActions } from "../src/app/admin/analytics/rules.ts";
import { buildPath, biggestDrop, dropText, funnelActions, siteOnly } from "../src/app/admin/funnel/steps.ts";

const NOW = Date.parse("2026-12-02T18:00:00Z");
const ago = (h) => new Date(NOW - h * 3_600_000).toISOString();

// ── metrics ─────────────────────────────────────────────────────────────────

test("isMissingRelation: view not applied yet", () => {
  assert.equal(isMissingRelation({ code: "42P01", message: 'relation "public.user_activation_v1" does not exist' }), true);
  assert.equal(isMissingRelation({ code: "PGRST205", message: "Could not find the table 'public.user_activation_v1' in the schema cache" }), true);
  assert.equal(isMissingRelation({ code: "42703", message: "column user_activation_v1.tour_outcome does not exist" }), true);
  assert.equal(isMissingRelation({ code: "42501", message: "permission denied for view user_activation_v1" }), false);
  assert.equal(isMissingRelation(null), false);
});

test("previousWindow: same length, ends where this one starts", () => {
  const p = previousWindow("2026-11-25T18:00:00.000Z", null, NOW);
  assert.deepEqual(p, { startIso: "2026-11-18T18:00:00.000Z", endIso: "2026-11-25T18:00:00.000Z" });
  const c = previousWindow("2026-11-01T05:00:00.000Z", "2026-11-11T06:00:00.000Z", NOW);
  assert.equal(c.endIso, "2026-11-01T05:00:00.000Z");
  assert.equal(Date.parse(c.endIso) - Date.parse(c.startIso), Date.parse("2026-11-11T06:00:00.000Z") - Date.parse("2026-11-01T05:00:00.000Z"));
  assert.equal(previousWindow(null, null, NOW), null); // all time
});

test("relChange / ratio / sample / channelOf / rollingRatio", () => {
  assert.equal(relChange(150, 100), 0.5);
  assert.equal(relChange(5, 0), null);
  assert.equal(relChange(5, null), null);
  assert.equal(ratio(1, 0), null);
  assert.equal(ratio(1, 4), 0.25);
  const s = sample(Array.from({ length: 100 }, (_, i) => i), 10);
  assert.equal(s.length, 10);
  assert.equal(s[0], 0);
  assert.equal(s[9], 99);
  assert.equal(channelOf("search · google"), "search");
  assert.equal(channelOf("x"), "x");
  assert.deepEqual(rollingRatio([1, 0, 1], [10, 0, 10], 2), [0.1, 0.1, 0.1]);
  assert.deepEqual(rollingRatio([0], [0]), [0]);
});

test("stackAccountsBySource: one series per free slot, shared slots fold, unknown last", () => {
  const SLOT = { x: 1, reddit: 2, search: 3, instagram: 5, facebook: 5 };
  const days = ["2026-12-01", "2026-12-02"];
  const accounts = [
    { day: "2026-12-01", source: "x" },
    { day: "2026-12-01", source: "x" },
    { day: "2026-12-01", source: "instagram" },
    { day: "2026-12-01", source: "instagram" },
    { day: "2026-12-02", source: "facebook" }, // shares instagram's slot → Other
    { day: "2026-12-02", source: "search · google" },
    { day: "2026-12-02", source: "direct" }, // no slot → Other
    { day: "2026-12-02", source: "unknown" },
    { day: "2026-11-30", source: "x" }, // outside the days: ignored
  ];
  const { series, data } = stackAccountsBySource(days, accounts, (c) => SLOT[c] ?? null, (c) => c.toUpperCase());
  assert.deepEqual(
    series.map((s) => [s.key, s.slot]),
    [["src:x", 1], ["src:instagram", 5], ["src:search", 3], ["src:_other", "other"], ["src:unknown", "unknown"]],
  );
  assert.equal(series.find((s) => s.key === "src:_other").label, "Direct & other");
  // the x-axis key stays the date even though X's channel is "x"
  assert.deepEqual(data[0], { x: "2026-12-01", "src:x": 2, "src:instagram": 2, "src:search": 0, "src:_other": 0, "src:unknown": 0 });
  assert.deepEqual(data[1], { x: "2026-12-02", "src:x": 0, "src:instagram": 0, "src:search": 1, "src:_other": 2, "src:unknown": 1 });
});

// ── analytics "Do this" ───────────────────────────────────────────────────

const base = {
  visitors: 1000,
  prevVisitors: 900,
  siteAccounts: 30,
  accounts: 40,
  unknownAccounts: 10,
  ctaClickers: 60,
  sources: [],
  timedSessions: 100,
  bounceRate: 0.3,
  sessions: 1200,
  halfwayRate: 0.6,
};
const src = (source, visitors, accounts, paidVisitors = 0, paidAccounts = 0) => ({
  source,
  label: source === "x" ? "X" : source.charAt(0).toUpperCase() + source.slice(1),
  visitors,
  accounts,
  paidVisitors,
  paidAccounts,
});
const ids = (as) => as.map((a) => a.id).sort();

test("analytics: healthy data → nothing to do", () => {
  assert.deepEqual(analyticsActions({ ...base, sources: [src("x", 500, 15), src("direct", 400, 10)] }), []);
});

test("analytics: paid source with visits and no accounts → pause or fix", () => {
  const a = analyticsActions({ ...base, sources: [src("x", 1100, 0, 1079, 0), src("direct", 400, 30)] });
  const r = a.find((x) => x.id === "paid-zero");
  assert.equal(r.text, "Pause or fix X ads: 1,079 visits, 0 accounts");
  assert.equal(r.metric, "1,079 → 0");
  assert.equal(r.tone, "bad");
  // the same source isn't flagged twice as an organic zero
  assert.equal(a.find((x) => x.id === "source-zero"), undefined);
});

test("analytics: organic source with no accounts, but direct/unknown never", () => {
  const a = analyticsActions({ ...base, sources: [src("reddit", 64, 0), src("direct", 500, 0), src("unknown", 0, 20)] });
  assert.deepEqual(ids(a), ["source-zero"]);
  assert.equal(a[0].text, "Reddit sent 64 visitors, 0 accounts: check its landing");
  assert.deepEqual(analyticsActions({ ...base, sources: [src("reddit", 29, 0)] }), []);
});

test("analytics: unknown share over 40% → use /go links", () => {
  const a = analyticsActions({ ...base, accounts: 44, unknownAccounts: 28 });
  const r = a.find((x) => x.id === "unknown-share");
  assert.equal(r.text, "Use /go links: 28 of 44 accounts have no source");
  assert.equal(r.metric, "64%");
  // small base: no rule
  assert.equal(analyticsActions({ ...base, accounts: 4, unknownAccounts: 4 }).find((x) => x.id === "unknown-share"), undefined);
});

test("analytics: traffic fell ≥ 30% on a base of ≥ 100", () => {
  const a = analyticsActions({ ...base, visitors: 600, prevVisitors: 1000 });
  const r = a.find((x) => x.id === "traffic-fell");
  assert.equal(r.text, "Traffic fell 40%: post or ship something");
  assert.equal(r.metric, "1,000 → 600");
  assert.equal(analyticsActions({ ...base, visitors: 50, prevVisitors: 99 }).find((x) => x.id === "traffic-fell"), undefined);
  assert.equal(analyticsActions({ ...base, prevVisitors: null }).find((x) => x.id === "traffic-fell"), undefined);
});

test("analytics: many presses, few accounts → test sign-up", () => {
  const r = analyticsActions({ ...base, ctaClickers: 40, siteAccounts: 9 }).find((x) => x.id === "cta-gap");
  assert.equal(r.text, "Test sign-up: 31 pressed Start, made no account");
  assert.equal(analyticsActions({ ...base, ctaClickers: 9, siteAccounts: 0 }).find((x) => x.id === "cta-gap"), undefined);
});

test("analytics: high bounce beats low scroll; low scroll alone is info", () => {
  const a = analyticsActions({ ...base, bounceRate: 0.68, halfwayRate: 0.2 });
  assert.ok(a.some((x) => x.id === "bounce" && x.text === "Rework the first screen: 68% of visits bounce"));
  assert.ok(!a.some((x) => x.id === "scroll"));
  const b = analyticsActions({ ...base, halfwayRate: 0.32 });
  assert.equal(b.find((x) => x.id === "scroll").text, "Move the explainer higher: 32% reach halfway");
  // too few timed sessions: no bounce rule
  assert.ok(!analyticsActions({ ...base, timedSessions: 12, bounceRate: 0.9 }).some((x) => x.id === "bounce"));
});

test("analytics: source at ≥ 2× average conversion with ≥ 3 accounts → double down", () => {
  const a = analyticsActions({ ...base, visitors: 1000, siteAccounts: 20, sources: [src("reddit", 50, 4), src("x", 900, 16)] });
  const r = a.find((x) => x.id === "double-down");
  assert.equal(r.text, "Double down on Reddit: 8% of visitors make accounts");
  assert.equal(r.metric, "4 of 50");
  assert.equal(r.tone, "good");
});

test("analytics: every rule text is ≤ 12 words", () => {
  const all = analyticsActions({
    ...base,
    visitors: 600,
    prevVisitors: 1000,
    accounts: 44,
    unknownAccounts: 28,
    ctaClickers: 40,
    siteAccounts: 9,
    bounceRate: 0.7,
    sources: [src("x", 1100, 0, 1079, 0), src("reddit", 64, 0), src("search · google", 40, 5)],
  });
  assert.ok(all.length >= 5);
  for (const a of all) assert.ok(a.text.split(/\s+/).length <= 12, a.text);
});

// ── funnel ──────────────────────────────────────────────────────────────────

const acct = (over = {}) => ({
  createdAt: ago(48),
  tourDone: false,
  tourSkipped: null,
  tourTimedOut: null,
  firstAction: null,
  ai: false,
  paying: false,
  paywall: false,
  checkout: false,
  backD1: null,
  backD7: null,
  ...over,
});
const site = (visitors, start, account) => [
  { key: "visitors", label: "Visitors", n: visitors },
  { key: "start", label: "Pressed Start", n: start },
  { key: "account", label: "Account", n: account },
];

test("buildPath: without the view, first action and side steps are pending", () => {
  const cohort = [acct({ tourDone: true, ai: true, importRan: true, autoSave: true }), acct({ tourDone: true, ai: true }), acct()];
  const p = buildPath(site(100, 10, 3), cohort, false, NOW);
  assert.deepEqual(p.steps.map((s) => [s.key, s.n, !!s.pending]), [
    ["visitors", 100, false],
    ["start", 10, false],
    ["account", 3, false],
    ["tour", 2, false],
    ["first_action", null, true],
    ["ai", 2, false],
    ["import", 1, false],
    ["auto", 1, false],
    ["paying", 0, false],
  ]);
  assert.ok(p.side.find((s) => s.key === "skipped").pending);
  assert.ok(p.side.find((s) => s.key === "d7").pending);
  assert.equal(p.side.find((s) => s.key === "paywall").pending, undefined);
});

test("buildPath: with the view, skipped/first action/came back are counted on matured accounts", () => {
  const cohort = [
    acct({ createdAt: ago(24 * 10), tourDone: true, tourSkipped: false, tourTimedOut: false, firstAction: true, ai: true, backD1: true, backD7: true }),
    acct({ createdAt: ago(30), tourSkipped: true, tourTimedOut: false, firstAction: true, backD1: false, backD7: false }),
    acct({ createdAt: ago(2), tourTimedOut: true, tourSkipped: false, firstAction: false, backD1: false, backD7: false }),
  ];
  const p = buildPath(site(100, 10, 3), cohort, true, NOW);
  assert.equal(p.steps.find((s) => s.key === "first_action").n, 2);
  const side = Object.fromEntries(p.side.map((s) => [s.key, [s.n, s.of]]));
  assert.deepEqual(side.skipped, [2, 3]);
  assert.deepEqual(side.d1, [1, 2]); // the 2-hour-old account isn't a day old yet
  assert.deepEqual(side.d7, [1, 1]);
});

test("biggestDrop: ignores Visitors → Start, skips pending steps", () => {
  const steps = [
    { key: "visitors", n: 1000 },
    { key: "start", n: 40 },
    { key: "account", n: 30 },
    { key: "tour", n: 25 },
    { key: "first_action", n: null, pending: true },
    { key: "ai", n: 9 },
    { key: "paying", n: 2 },
  ];
  assert.deepEqual(biggestDrop(steps), { index: 5, lost: 16, fromKey: "tour", toKey: "ai" });
  assert.equal(biggestDrop([{ key: "visitors", n: 10 }, { key: "start", n: 1 }, { key: "account", n: 1 }]), null);
});

test("dropText: one imperative per step", () => {
  assert.equal(dropText("start", "account", 31), "Fix sign-up: 31 pressed Start but made no account");
  assert.equal(dropText("laptop_open", "account", 4), "Fix laptop sign-up: 4 opened the link, no account");
  assert.equal(dropText("tour", "ai", 13), "Push AI connect: 13 accounts never connected an AI");
  assert.equal(dropText("ai", "import", 3), "Get 3 accounts to run the import");
  assert.equal(dropText("import", "auto", 4), "Get 4 accounts to make their AI automatic");
});

test("funnel: drop, nudge, creative and paywall rules", () => {
  const cohort = [
    acct({ createdAt: ago(48), ai: true, paywall: true }),
    acct({ createdAt: ago(48), paywall: true }),
    acct({ createdAt: ago(30) }),
    acct({ createdAt: ago(26) }),
    acct({ createdAt: ago(2) }), // too new to nudge
  ];
  const path = buildPath(site(800, 40, 5), cohort, false, NOW);
  const a = funnelActions({
    paths: [path],
    cohort,
    creatives: [
      { key: "brain-v2", visitors: 80, accounts: 0, untagged: false },
      { key: "(no ad tags) · direct", visitors: 400, accounts: 0, untagged: true },
      { key: "first-date-h1", visitors: 60, accounts: 2, untagged: false },
    ],
    appConnected: true,
    nowMs: NOW,
  });
  const by = Object.fromEntries(a.map((x) => [x.id, x]));
  assert.equal(by.drop.text, "Fix sign-up: 35 pressed Start but made no account");
  assert.equal(by.drop.metric, "−35");
  assert.equal(by.drop.tone, "bad");
  assert.equal(by["no-ai"].text, "Nudge 3 new accounts with no AI connected");
  assert.equal(by["no-ai"].metric, "3 of 4");
  assert.equal(by.creative.text, "Rework creative 'brain-v2': 80 visits, 0 accounts");
  assert.equal(by.paywall.text, "Check pricing copy: 2 saw the paywall, 0 checkouts");
});

test("funnel: no app connection → no nudge; small drops stay quiet", () => {
  const cohort = [acct(), acct(), acct(), acct()];
  const path = buildPath(site(10, 4, 3), cohort, false, NOW);
  const off = funnelActions({ paths: [path], cohort, creatives: [], appConnected: false, nowMs: NOW });
  assert.ok(!off.some((x) => x.id === "no-ai"));
  const on = funnelActions({ paths: [path], cohort, creatives: [], appConnected: true, nowMs: NOW });
  // start 4 → account 3 is a loss of 1 (< 3), account 3 → tour 0 is 3: flagged
  assert.equal(on.find((x) => x.id === "drop").text, "Fix the tour: 3 new accounts didn't finish it");
});

test("analytics: without the app database, account rules stay quiet", () => {
  const a = analyticsActions({
    ...base,
    accountsKnown: false,
    siteAccounts: 0,
    accounts: 0,
    sources: [src("x", 1100, 0, 1079, 0), src("reddit", 64, 0)],
    ctaClickers: 100,
    visitors: 600,
    prevVisitors: 1000,
  });
  assert.deepEqual(ids(a), ["traffic-fell"]);
});

test("funnel: without the app database, account steps are pending and not flagged", () => {
  const path = buildPath(site(800, 40, 0), [], false, NOW);
  const a = funnelActions({ paths: [path], cohort: [], creatives: [], appConnected: false, nowMs: NOW });
  assert.equal(a.find((x) => x.id === "drop"), undefined);
  const s = siteOnly(path);
  assert.deepEqual(s.steps.map((x) => !!x.pending), [false, false, true, true, true, true, true, true, true]);
});

test("funnel: the biggest drop across All / Phone / Laptop is the one named", () => {
  const all = buildPath(site(2349, 118, 0), [], false, NOW);
  const phone = buildPath(
    [
      { key: "visitors", label: "Phone visitors", n: 214 },
      { key: "start", label: "Pressed Start", n: 14 },
      { key: "email", label: "Email sent", n: 5 },
      { key: "laptop_open", label: "Opened on a laptop", n: 3 },
      { key: "account", label: "Account", n: 0 },
    ],
    [],
    false,
    NOW,
  );
  const a = funnelActions({ paths: [all, phone], cohort: [], creatives: [], appConnected: false, nowMs: NOW });
  assert.equal(a.find((x) => x.id === "drop").text, "Fix the phone email step: 9 pressed Start, sent nothing");
});
