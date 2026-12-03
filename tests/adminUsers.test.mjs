// Users tab aggregations + Do-this rules (users/signups.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { signedUpBetween, signupStats, signupSeries, inSegment, usersRules, channelOf } from "../src/app/admin/users/signups.ts";
import { isTeamOrTest } from "../src/lib/teamAccounts.ts";

const D = 86_400_000;
const NOW = Date.UTC(2026, 11, 2, 18);

let n = 0;
function user(over = {}) {
  const age = over.age ?? 3; // days
  const id = `u${++n}`;
  const { age: _a, act, ...rest } = over;
  return {
    key: id,
    email: `${id}@mail.com`,
    name: null,
    status: "active",
    hasAccount: true,
    activated: false,
    signedUpAt: new Date(NOW - age * D).toISOString(),
    daysSinceActive: 0,
    activeDays30: 1,
    aiDays30: 0,
    mode30: "app",
    plan: "free",
    subscription: null,
    internal: false,
    feedback: 0,
    pushEnabled: true,
    source: "reddit",
    act: act === null ? null : {
      tour: null, firstKind: null, firstSecs: null, aiApp: null, activated: false,
      backD1: age >= 2 ? false : null, backD7: null, derived: [], ...act,
    },
    ...rest,
  };
}
const overview = (o = {}) => ({ paying: 0, trial: 0, ...o });

test("signedUpBetween excludes team/test and waitlist rows", () => {
  const list = [user({ age: 1 }), user({ age: 5 }), user({ age: 9 }), user({ age: 2, internal: true }), user({ age: 2, hasAccount: false })];
  assert.equal(signedUpBetween(list, NOW, 7, 0).length, 2);
  assert.equal(signedUpBetween(list, NOW, 14, 7).length, 1);
});

test("isTeamOrTest matches the shared rule", () => {
  assert.ok(isTeamOrTest("me@xyraconsult.com"));
  assert.ok(isTeamOrTest("qa+test1@gmail.com"));
  assert.ok(isTeamOrTest("seed@example.com"));
  assert.ok(isTeamOrTest("Shayan+demo@gmail.com"));
  assert.ok(!isTeamOrTest("maya@gmail.com"));
});

test("isTeamOrTest catches Shayan's test inboxes", () => {
  for (const e of [
    "admin@puppy.tools",
    "shiffed@puppy.tools",
    "shiffed@xyra.now",
    "info@xyra.now",
    "xyraa@xyra.now",
    "security@xyra.now",
    "info@xrpdomains.xyz",
    "hello@xrplre.quest",
    "puppygamingdev@gmail.com",
    "ShayanShafi@gmail.com ",
  ])
    assert.ok(isTeamOrTest(e), e);
  // Only those exact gmail inboxes, and only those domains as the whole domain.
  assert.ok(!isTeamOrTest("shayanshafi2@gmail.com"));
  assert.ok(!isTeamOrTest("me@xyra.nowhere.com"));
  assert.ok(!isTeamOrTest("jo@puppy.toolsmith.io"));
});

test("signupStats: tour, first action, AI, activation over day-old people, D1", () => {
  const list = [
    user({ age: 3, activated: true, act: { tour: "completed", firstKind: "board", firstSecs: 120, aiApp: "claude", activated: true, backD1: true } }),
    user({ age: 3, act: { tour: "skipped" } }),
    user({ age: 0.2, act: { tour: "timed_out" } }), // too young for activation / D1
    user({ age: 4, activated: true, act: { firstKind: "memory", firstSecs: 600, activated: true, derived: ["first_action_kind"] }, source: "x · t.co" }),
  ];
  const s = signupStats(list, NOW);
  assert.equal(s.n, 4);
  assert.deepEqual(s.activated, { kept: 2, of: 3 });
  assert.equal(s.medianFirstSecs, 360);
  assert.deepEqual([s.tour.completed, s.tour.skipped, s.tour.timed_out, s.tour.unknown], [1, 1, 1, 1]);
  assert.equal(s.first.board, 1);
  assert.equal(s.first.memory, 1);
  assert.equal(s.first.none, 2);
  assert.equal(s.ai.claude, 1);
  assert.equal(s.ai.none, 3);
  assert.deepEqual(s.d1, { kept: 1, of: 3 });
  assert.deepEqual(s.topSource, { key: "reddit", n: 3 });
  assert.equal(s.derived, true);
  assert.equal(channelOf("search · google"), "search");
  assert.equal(channelOf(null), "unknown");
});

test("signupSeries: daily buckets to 30d, weekly beyond", () => {
  const list = [user({ age: 0.5 }), user({ age: 0.6 }), user({ age: 6.5 })];
  const s7 = signupSeries(list, NOW, 7);
  assert.equal(s7.length, 7);
  assert.equal(s7[6], 2); // today
  assert.equal(s7[0], 1);
  assert.equal(signupSeries(list, NOW, 90).length, 13);
});

test("Do this: paying-quiet first, skipped-tour beats generic stuck, max one new-signup rule", () => {
  const list = [
    user({ age: 60, plan: "paying", daysSinceActive: 12, name: "Maya Chen" }),
    user({ age: 3, act: { tour: "skipped" } }),
    user({ age: 4, act: { tour: "timed_out" } }),
    user({ age: 5 }), // stuck, tour unknown
    user({ age: 5, subscription: "incomplete", activated: true, act: { activated: true } }),
  ];
  const rules = usersRules(list, overview({ paying: 1 }), NOW).filter(Boolean);
  const ids = rules.map((r) => r.id);
  // the checkout person is also new with no AI; doThis() later keeps the top 3 by tone
  assert.deepEqual(ids, ["paying-quiet", "new-skipped", "checkout", "new-no-ai"]);
  assert.equal(rules[0].text, "Check in with Maya: paying, quiet 12 days");
  assert.equal(rules[0].tone, "bad");
  assert.equal(rules[1].text, "Reach out to 2 new users who skipped the tour and did nothing");
  assert.equal(rules[1].metric, "2 of 4 new");
  assert.equal(rules[1].href, "#roster-new-skipped");
  // the link's segment holds exactly the people the rule counted
  assert.equal(inSegment(list, "new-skipped", NOW).length, 2);
});

test("Do this: stuck when no tour data; no-AI nudge; nothing fires on a quiet base", () => {
  const list = [user({ age: 3 }), user({ age: 3, activated: true, act: { activated: true } })];
  const ids = usersRules(list, overview(), NOW).filter(Boolean).map((r) => r.id);
  assert.deepEqual(ids, ["new-stuck", "new-no-ai"]);
  const healthy = [user({ age: 30, activated: true, act: { activated: true, aiApp: "claude" } })];
  assert.deepEqual(usersRules(healthy, overview(), NOW).filter(Boolean), []);
});

test("team accounts never trigger a rule", () => {
  const list = [user({ age: 3, internal: true, act: { tour: "skipped" } }), user({ age: 60, plan: "paying", daysSinceActive: 20, internal: true })];
  assert.deepEqual(usersRules(list, overview(), NOW).filter(Boolean), []);
});
