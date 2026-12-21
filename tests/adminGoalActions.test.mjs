// "Do this, by goal" (src/lib/goalActions.ts): one targeted list per scorecard KPI.
import { test } from "node:test";
import assert from "node:assert/strict";
import { goalActions, otherSiteActions } from "../src/lib/goalActions.ts";
import { goalsWithExperiment, parseExperiment } from "../src/lib/experiments.ts";

const NOW = Date.parse("2026-12-30T18:00:00Z");
const H = 3_600_000;
const row = (key, extra = {}) => ({ key, metric: key, kind: "rate", target: 50, currentValue: 10, current: { n: 1, of: 10 }, status: "behind", ...extra });
const acct = (hoursOld, ai, extra = {}) => ({ createdAt: new Date(NOW - hoursOld * H).toISOString(), ai, tourDone: true, tourSkipped: false, tourTimedOut: false, firstAction: true, paying: false, paywall: false, checkout: false, backD1: null, backD7: null, email: `p${hoursOld}${ai}@x.com`, name: null, internal: false, ...extra });
const funnel = (over = {}) => ({
  appConnected: true,
  stops: [
    { key: "before_tracking", n: 30, phone: 10, laptop: 20 },
    { key: "phone_no_send", n: 9, phone: 9, laptop: 0 },
    { key: "page_idle", n: 6, phone: 1, laptop: 5 },
    { key: "pressed_no_finish", n: 4, phone: 0, laptop: 4 },
    { key: "error", n: 3, phone: 1, laptop: 2 },
  ],
  refusedNote: "2 weak password · 1 email taken",
  phone: { pressed: 20, emailSent: 8, laptopOpened: 2, accounts: 1 },
  cohort: [acct(48, false), acct(30, false), acct(30, true), acct(2, false)],
  ai: { connected: 10, importPressed: 5, importRan: 3, opened: 4, said: 3, working: 1 },
  ...over,
});
const base = (over = {}) => ({
  today: "2026-12-30", start: "2026-12-22", endExclusive: "2027-01-12", reportOn: "2027-01-11",
  rows: [
    row("site_conversion", { target: 10, currentValue: 3 }),
    row("outreach", { kind: "count", target: 500, currentValue: 100, current: { n: 100, of: null } }),
    row("signup", { target: 75, currentValue: 20 }),
    row("signup_web", { target: 90, currentValue: 30, sub: true }),
    row("signup_mobile", { target: 50, currentValue: 5, sub: true }),
    row("ai_connected", { target: 75, currentValue: 40 }),
    row("skill", { target: 50, currentValue: 10 }),
    row("import", { target: 60, currentValue: 30 }),
  ],
  siteActions: [
    { id: "bounce", tone: "warn", priority: 5, text: "Rework the first screen", metric: "70%" },
    { id: "traffic-fell", tone: "bad", priority: 1, text: "Traffic fell", metric: "-40%" },
    { id: "cta-gap", tone: "warn", priority: 3, text: "Test sign-up", metric: "30 → 3" },
  ],
  funnel: funnel(),
  goalsWithExperiment: [],
  nowMs: NOW,
  ...over,
});
const byKey = (gs) => Object.fromEntries(gs.map((g) => [g.key, g]));
const ids = (g) => g.actions.map((a) => a.id);

test("one group per KPI, in scorecard order, at most 3 items each", () => {
  const gs = goalActions(base());
  assert.deepEqual(gs.map((g) => g.key), ["site_conversion", "outreach", "signup", "signup_web", "signup_mobile", "ai_connected", "skill", "import"]);
  for (const g of gs) assert.ok(g.actions.length <= 3, g.key);
  assert.equal(gs[0].line, "3% → 10%");
  assert.equal(gs[1].line, "100 → 500");
});

test("a goal at or past target stays quiet", () => {
  const gs = byKey(goalActions(base({ rows: [row("skill", { status: "on_track" })] })));
  assert.deepEqual(gs.skill.actions, []);
});

test("site rules go to their goal; the rest are 'not tied to a goal'", () => {
  const g = byKey(goalActions(base()));
  assert.ok(ids(g.site_conversion).includes("bounce"));
  // With the Funnel's numbers, Analytics' own Start→account rule would contradict the gap line: only without them.
  assert.ok(!ids(g.signup).includes("cta-gap"));
  assert.ok(ids(byKey(goalActions(base({ funnel: funnel({ appConnected: false }) }))).signup).includes("cta-gap"));
  assert.deepEqual(otherSiteActions(base().siteActions).map((a) => a.id), ["traffic-fell"]);
});

test("sign-up: device split names the bigger gap; errors carry the refusal codes", () => {
  const g = byKey(goalActions(base()));
  const device = g.signup.actions.find((a) => a.id === "signup-device");
  assert.match(device.text, /^Phone sign-up/); // 5/50 is further from target than 30/90
  const err = g.signup.actions.find((a) => a.id === "stop-all-error");
  assert.equal(err.metric, "2 weak password · 1 email taken");
});

test("web and mobile get their own device's drop-off reasons", () => {
  const g = byKey(goalActions(base()));
  assert.deepEqual(ids(g.signup_web).slice(0, 2), ["stop-laptop-page_idle", "stop-laptop-pressed_no_finish"]);
  assert.equal(ids(g.signup_mobile)[0], "stop-phone-phone_no_send");
  assert.ok(ids(g.signup_mobile).includes("phone-laptop-open"));
  assert.ok(!ids(g.signup_web).some((id) => id.includes("phone_no_send")));
});

test("AI connected: nudge accounts a day old with no AI, with a draft email", () => {
  const nudge = byKey(goalActions(base())).ai_connected.actions.find((a) => a.id === "ai-nudge");
  assert.equal(nudge.metric, "2 of 3 accounts");
  assert.equal(byKey(goalActions(base({ rangeLabel: "Last 30 days" }))).ai_connected.actions.find((a) => a.id === "ai-nudge").text, "Email the 2 accounts from last 30 days with no AI after a day");
  assert.equal(nudge.draft.playbook, "new-no-ai");
  assert.equal(nudge.draft.recipients.length, 2);
});

test("skill and import name the step people stop at", () => {
  const g = byKey(goalActions(base()));
  assert.deepEqual(ids(g.skill), ["skill-open", "skill-finish", "skill-silent"]); // 6 never opened, 1 opened-not-said, 2 said-not-working
  assert.equal(g.skill.actions[0].metric, "6 of 10 never opened it");
  assert.deepEqual(ids(g.import).slice(0, 2), ["import-broken", "import-offer"]);
  assert.equal(g.import.actions[1].metric, "5 of 10 never tried");
});

test("outreach: daily pace to the target, and a nudge when nothing is logged", () => {
  const g = byKey(goalActions(base()));
  const pace = g.outreach.actions.find((a) => a.id === "outreach-pace");
  assert.match(pace.text, /^Contact 31 people a day to reach 500 by Jan 11$/); // 400 left over 13 days
  assert.equal(pace.href, "/admin/activity");
  assert.ok(!ids(g.outreach).includes("outreach-log"));
  const none = byKey(goalActions(base({ rows: [row("outreach", { kind: "count", target: 500, currentValue: null, current: null })] }))).outreach;
  assert.ok(ids(none).includes("outreach-log"));
});

test("presses from before tracking are never named as a drop-off reason", () => {
  const g = byKey(goalActions(base()));
  for (const k of ["signup", "signup_web", "signup_mobile"]) assert.ok(!ids(g[k]).some((id) => id.includes("before_tracking")), k);
});

test("experiment prompt keeps acronyms: 'AI connected', not 'ai connected'", () => {
  const g = byKey(goalActions(base({ rows: [row("ai_connected", { metric: "AI connected" }), row("skill", { metric: "Skill connected" })], funnel: null })));
  assert.match(g.ai_connected.actions.find((a) => a.id === "experiment-ai_connected").text, /for AI connected:/);
  assert.match(g.skill.actions.find((a) => a.id === "experiment-skill").text, /for skill connected:/);
});

test("behind with nothing running asks for an experiment; a running one silences it", () => {
  const g = byKey(goalActions(base({ rows: [row("skill")], funnel: null })));
  assert.deepEqual(ids(g.skill), ["gap-skill", "experiment-skill"]);
  assert.equal(g.skill.actions[1].href, "/admin/experiments?goal=skill");
  const quiet = byKey(goalActions(base({ rows: [row("skill")], funnel: null, goalsWithExperiment: ["skill"] })));
  assert.deepEqual(ids(quiet.skill), ["gap-skill"]);
});

test("without the app database, account-side rules stay quiet (unknown, not 0)", () => {
  const g = byKey(goalActions(base({ funnel: funnel({ appConnected: false }), goalsWithExperiment: ["signup", "signup_web", "signup_mobile", "ai_connected", "skill", "import"] })));
  for (const k of ["signup_web", "signup_mobile", "ai_connected", "skill", "import"]) assert.deepEqual(ids(g[k]).filter((id) => !id.startsWith("gap-")), [], k);
});

test("experiments: goal is kept when valid; running ones count per goal", () => {
  const ok = parseExperiment({ goal: "skill", change: "x", step: "y", from_pct: 1, to_pct: 2, started_on: "2026-12-22" });
  assert.equal(ok.value.goal, "skill");
  assert.equal(parseExperiment({ goal: "outreach", change: "x", step: "y", from_pct: 1, to_pct: 2, started_on: "2026-12-22" }).value.goal, null);
  assert.deepEqual(goalsWithExperiment([
    { goal: "skill", result_pct: null, stopped: false },
    { goal: "import", result_pct: 40, stopped: false },
    { goal: "signup", result_pct: null, stopped: true },
    { goal: null, result_pct: null, stopped: false },
  ]), ["skill"]);
});

test("the gap in people: how many more it takes to reach the target", () => {
  const g = byKey(goalActions(base({ rows: [row("signup", { target: 75, currentValue: 20, current: { n: 20, of: 74 } })], siteActions: [], funnel: null })));
  const gap = g.signup.actions.find((a) => a.id === "gap-signup");
  assert.equal(gap.text, "To hit 75%: 36 more of the 74 who pressed Start need to finish"); // ceil(55.5) − 20
  assert.equal(gap.metric, "20 of 74");
  // At target: no gap, no list.
  assert.deepEqual(byKey(goalActions(base({ rows: [row("signup", { status: "on_track" })] }))).signup.actions, []);
});

test("site conversion: names the device that presses Start far less", () => {
  const f = funnel({ devices: { phone: { visitors: 400, start: 8 }, laptop: { visitors: 200, start: 20 } } });
  const a = byKey(goalActions(base({ funnel: f, siteActions: [] }))).site_conversion.actions.find((x) => x.id === "site-device");
  assert.match(a.text, /^Fix the phone first screen/);
  assert.equal(a.metric, "2% vs 10%");
  const even = funnel({ devices: { phone: { visitors: 400, start: 36 }, laptop: { visitors: 200, start: 20 } } });
  assert.ok(!ids(byKey(goalActions(base({ funnel: even, siteActions: [] }))).site_conversion).includes("site-device"));
});

test("outreach: warm vs cold and the best channel, from the activity log", () => {
  const c = (sent, replies, signups) => ({ sent, replies, signups });
  const outreach = {
    cold: c(40, 4, 1), warm: c(10, 5, 3), unknown: c(0, 0, 0),
    byChannel: { instagram: { cold: c(30, 2, 0), warm: c(5, 2, 1), unknown: c(0, 0, 0) }, x: { cold: c(10, 2, 1), warm: c(5, 3, 2), unknown: c(0, 0, 0) } },
  };
  const g = byKey(goalActions(base({ outreach }))).outreach;
  const aud = g.actions.find((a) => a.id === "outreach-audience");
  assert.match(aud.text, /^Work the warm list first/);
  assert.equal(aud.metric, "30% warm vs 3% cold");
  const ch = g.actions.find((a) => a.id === "outreach-channel");
  assert.match(ch.text, /^Send more on X: it gets the most signups per message$/);
  assert.equal(ch.metric, "3 of 15");
});

test("outreach pace counts from the scorecard's first day before it starts", () => {
  const rows = [row("outreach", { kind: "count", target: 500, currentValue: 0, current: { n: 0, of: null }, status: "not_started" })];
  const g = byKey(goalActions(base({ today: "2026-12-21", rows }))).outreach;
  assert.match(g.actions[0].text, /^Contact 24 people a day to reach 500 by Jan 11$/); // 500 over 21 days
});

test("AI connected: names the sign-up origin that connects least", () => {
  const byOrigin = [
    { origin: "site", accounts: 20, tour: 10, ai: 10, paying: 0 },
    { origin: "invite", accounts: 10, tour: 5, ai: 1, paying: 0 },
    { origin: "unknown", accounts: 2, tour: 0, ai: 0, paying: 0 },
  ];
  const a = byKey(goalActions(base({ funnel: funnel({ byOrigin }) }))).ai_connected.actions.find((x) => x.id === "ai-origin");
  assert.match(a.text, /from invites/);
  assert.equal(a.metric, "10% vs 34%");
});
