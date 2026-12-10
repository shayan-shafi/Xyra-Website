// Users tab: actives over any range (users/actives.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { activeBuckets, autoGrain, avgDailyActives, dayIso, dayNum, monthlyActives, windowActives } from "../src/app/admin/users/actives.ts";

const act = {
  start: "2026-01-01",
  today: 40,
  users: [
    { a: [1, 2, 38], i: [], s: 0 }, // by hand
    { a: [], i: [39], s: 30 }, // only their AI
    { a: [40], i: [36], s: null }, // both in the last week, on different days
  ],
};

test("dayIso / dayNum round-trip", () => {
  assert.equal(dayIso("2026-01-01", 31), "2026-02-01");
  assert.equal(dayNum("2026-01-01", "2026-02-01"), 31);
});

test("autoGrain: day, week, month by span", () => {
  assert.equal(autoGrain(30), "day");
  assert.equal(autoGrain(90), "week");
  assert.equal(autoGrain(365), "month");
});

test("activeBuckets by week: each person once per bar, by how", () => {
  const w = activeBuckets(act, 34, 40, "week");
  assert.equal(w.length, 1);
  assert.deepEqual({ app: w[0].app, ai: w[0].ai, both: w[0].both, signups: w[0].signups }, { app: 1, ai: 1, both: 1, signups: 0 });
  assert.equal(w[0].label, "This wk");
});

test("activeBuckets by day and month", () => {
  const d = activeBuckets(act, 0, 2, "day");
  assert.deepEqual(d.map((b) => b.app), [0, 1, 1]);
  assert.equal(d[0].signups, 1);
  const m = activeBuckets(act, 0, 40, "month");
  assert.deepEqual(m.map((b) => [b.from, b.to]), [["2026-01-01", "2026-01-31"], ["2026-02-01", "2026-02-10"]]);
  assert.equal(m[0].app, 1);
  assert.equal(m[1].both, 1);
});

test("monthlyActives: once each in the 30 days ending on the window's last day, capped at today", () => {
  assert.equal(monthlyActives(act, dayIso(act.start, 41)), 3); // days 11–40
  assert.equal(monthlyActives(act, dayIso(act.start, 60)), 3); // runs past today → ends today
  assert.equal(monthlyActives(act, dayIso(act.start, 10)), 1); // days 0–9: only the first person
});

test("avgDailyActives: average per day, today left out unless it's the only day", () => {
  // days 34–39 (today, 40, dropped): 36 → 1, 38 → 1, 39 → 1 → 3 / 6
  assert.equal(avgDailyActives(act, dayIso(act.start, 34), dayIso(act.start, 41)), 0.5);
  assert.equal(avgDailyActives(act, dayIso(act.start, 40), dayIso(act.start, 41)), 1); // today only
  const twice = { start: "2026-01-01", today: 10, users: [{ a: [5], i: [5], s: null }] };
  assert.equal(avgDailyActives(twice, dayIso(twice.start, 5), dayIso(twice.start, 6)), 1); // app + AI same day = 1
});

test("action mode: only days they put something in (no opens, no AI reads)", () => {
  const acts = {
    start: "2026-01-01",
    today: 40,
    users: [
      { a: [38, 39], i: [], x: [39], s: null }, // opened on 38, added on 39
      { a: [], i: [37], x: [], s: null }, // their AI only read
      { a: [40], i: [], s: null }, // no action days recorded at all
    ],
  };
  const to = dayIso(acts.start, 41);
  assert.equal(windowActives(acts, dayIso(acts.start, 34), to), 3);
  assert.equal(windowActives(acts, dayIso(acts.start, 34), to, "action"), 1);
  assert.equal(monthlyActives(acts, to), 3);
  assert.equal(monthlyActives(acts, to, "action"), 1);
  // days 34–39 (today dropped): one action day → 1 / 6
  assert.equal(avgDailyActives(acts, dayIso(acts.start, 34), to, "action"), 1 / 6);
});

test("readonly mode: showed up but added nothing; readonly + action = active", () => {
  const acts = {
    start: "2026-01-01",
    today: 40,
    users: [
      { a: [38, 39], i: [], x: [39], s: null }, // opened on 38, added on 39 → action
      { a: [], i: [37], x: [], s: null }, // their AI only read → read-only
      { a: [], i: [36], x: [36], s: null }, // their AI wrote a memory → action
      { a: [40], i: [], s: null }, // opened today, nothing added → read-only
    ],
  };
  const from = dayIso(acts.start, 34), to = dayIso(acts.start, 41);
  assert.equal(windowActives(acts, from, to, "readonly"), 2);
  assert.equal(windowActives(acts, from, to, "action"), 2);
  assert.equal(windowActives(acts, from, to, "readonly") + windowActives(acts, from, to, "action"), windowActives(acts, from, to));
  assert.equal(monthlyActives(acts, to, "readonly"), 2);
  // per day (34–39, today dropped): 38 read-only (opened, acted next day), 37 read-only → 2 / 6
  assert.equal(avgDailyActives(acts, from, to, "readonly"), 2 / 6);
});
