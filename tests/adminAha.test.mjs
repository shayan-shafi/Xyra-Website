// Memories and staying (src/app/admin/retention/aha.ts): the aha number,
// how fast brains fill, 30-day retention by signup week, surfaces.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ahaBuckets,
  ahaTakeaway,
  cohorts30,
  firstWeekMemories,
  memoryPace,
  paceTakeaway,
  signupWeek,
  stayedDays8to30,
  surfaceSplit,
  surfaceTakeaway,
} from "../src/app/admin/retention/aha.ts";

const D = 86_400_000;
const NOW = Date.UTC(2026, 11, 14, 18);
const S0 = { ai: 0, phone: 0, web: 0, hand: 0 };

/** age in days, memories as [day, count] pairs, active day offsets. */
function mu({ age = 40, mem = [], days = [0], surface = S0, signedUp } = {}) {
  return {
    signedUpAt: signedUp ?? new Date(NOW - age * D).toISOString(),
    ageHours: age * 24,
    activeDays: days,
    memDays: mem.flatMap(([d, n]) => Array.from({ length: n }, () => d)),
    surface30: surface,
  };
}
const many = (k, make) => Array.from({ length: k }, (_, i) => make(i));

test("firstWeekMemories counts days 0–6 only; stayed = active on days 7–29", () => {
  const u = mu({ mem: [[0, 5], [6, 2], [7, 9]], days: [0, 29] });
  assert.equal(firstWeekMemories(u), 7);
  assert.equal(stayedDays8to30(u), true);
  assert.equal(stayedDays8to30(mu({ days: [0, 6, 30] })), false);
});

test("ahaBuckets: only people 14+ days old, bucketed by week-one memories", () => {
  const users = [
    mu({ age: 10, mem: [[0, 50]], days: [0, 8] }), // too young
    mu({ age: 20, mem: [], days: [0] }),
    mu({ age: 20, mem: [[0, 3]], days: [0, 9] }),
    mu({ age: 20, mem: [[0, 120]], days: [0, 12] }),
  ];
  const a = ahaBuckets(users);
  assert.equal(a.eligible, 3);
  assert.equal(a.kept, 2);
  assert.equal(a.partial, 3);
  const by = Object.fromEntries(a.rows.map((r) => [r.key, r]));
  assert.deepEqual([by["0"].n, by["1"].n, by["100"].n, by["10"].n], [1, 1, 1, 0]);
  assert.equal(by["100"].rate, 1);
  assert.equal(by["10"].rate, null);
  assert.equal(a.aha, null, "all buckets too small");
});

test("ahaBuckets finds the biggest jump between big-enough neighbours", () => {
  const users = [
    ...many(10, (i) => mu({ mem: [[0, 3]], days: i < 2 ? [0, 10] : [0] })), // 1–9: 20%
    ...many(10, (i) => mu({ mem: [[0, 15]], days: i < 3 ? [0, 10] : [0] })), // 10–24: 30%
    ...many(10, (i) => mu({ mem: [[1, 30]], days: i < 8 ? [0, 20] : [0] })), // 25–49: 80%
    ...many(6, () => mu({ mem: [[0, 60]], days: [0, 15] })), // 50–99: 100%
    ...many(2, () => mu({ mem: [[0, 200]], days: [0] })), // 100+: small
  ];
  const a = ahaBuckets(users);
  assert.equal(a.aha.min, 25);
  assert.equal(a.aha.rate, 0.8);
  assert.equal(a.aha.below, 0.3);
  assert.ok(Math.abs(a.aha.jump - 0.5) < 1e-9);
  assert.equal(a.rows.find((r) => r.key === "100").small, true);
  const t = ahaTakeaway(a);
  assert.match(t.what, /25\+ memories/);
  assert.match(t.what, /80%/);
  assert.match(t.todo, /25 memories in week one/);
});

test("ahaBuckets ignores jumps under 15 points", () => {
  const users = [
    ...many(10, (i) => mu({ mem: [[0, 3]], days: i < 5 ? [0, 10] : [0] })),
    ...many(10, (i) => mu({ mem: [[0, 15]], days: i < 6 ? [0, 10] : [0] })),
  ];
  const a = ahaBuckets(users);
  assert.equal(a.aha, null);
  assert.match(ahaTakeaway(a).what, /No clear jump/);
  assert.match(ahaTakeaway(ahaBuckets([])).what, /2 weeks ago/);
});

test("memoryPace: first sitting, daily pace after, hit 100, days to 100", () => {
  const users = [
    // imports 40 on day 2, then 2 a day on days 3–30 (28 days)
    mu({ age: 40, mem: [[2, 40], ...Array.from({ length: 28 }, (_, i) => [3 + i, 2])] }),
    // imports 80 on day 0, 5 a day after → 100th memory on day 4
    mu({ age: 40, mem: [[0, 80], ...Array.from({ length: 30 }, (_, i) => [1 + i, 5])] }),
    // saved 10 on day 0, only 3 days old: no pace yet
    mu({ age: 3, mem: [[0, 10]] }),
    mu({ age: 5, mem: [] }), // never saved
    mu({ age: 0.5, mem: [[0, 4]] }), // under a day: left out
  ];
  const p = memoryPace(users);
  assert.deepEqual(p.saved, { kept: 3, of: 4 });
  assert.equal(p.firstSitting, 40); // median of 40, 80, 10
  assert.equal(p.perDayN, 2);
  assert.equal(p.perDayAfter, 3.5); // median of 2 and 5
  assert.deepEqual(p.hit100, { kept: 1, of: 4 });
  assert.equal(p.daysTo100, 4);
  const t = paceTakeaway(p);
  assert.match(t.what, /saves 40 on day one, then about 3\.5 a day: at that pace the free 100 fill in about 18 days/);
});

test("memoryPace with nobody: dashes and a plain line", () => {
  const p = memoryPace([]);
  assert.equal(p.firstSitting, null);
  assert.equal(p.daysTo100, null);
  assert.match(paceTakeaway(p).what, /No one is a day old/);
});

test("signupWeek keys on the Monday (UTC)", () => {
  assert.equal(signupWeek("2026-12-13T23:00:00Z").key, "2026-12-07"); // Sunday
  assert.equal(signupWeek("2026-12-14T01:00:00Z").key, "2026-12-14"); // Monday
});

test("cohorts30: only people 30+ days old count toward the rate; * while filling", () => {
  const users = [
    // Week of Nov 2: two 40-day-olds (one stayed), one 33-day-old who stayed.
    mu({ signedUp: "2026-11-03T12:00:00Z", age: 41, days: [0, 15], mem: [[0, 30]] }),
    mu({ signedUp: "2026-11-04T12:00:00Z", age: 40, days: [0], mem: [[0, 2]] }),
    mu({ signedUp: "2026-11-05T12:00:00Z", age: 39, days: [0, 29], mem: [[0, 120]] }),
    // Week of Nov 30: too new.
    mu({ signedUp: "2026-12-01T12:00:00Z", age: 13, days: [0, 8], mem: [[0, 8]] }),
  ];
  const { rows, all } = cohorts30(users);
  assert.deepEqual(rows.map((r) => r.key), ["2026-11-30", "2026-11-02"]);
  const [fresh, old] = rows;
  assert.deepEqual(fresh.stayed, { kept: 0, of: 0 });
  assert.equal(fresh.filling, true);
  assert.deepEqual(old.stayed, { kept: 2, of: 3 });
  assert.equal(old.filling, false);
  assert.equal(old.firstWeek, 30);
  assert.equal(old.hit100, 1);
  assert.deepEqual(all, { kept: 2, of: 3 });
});

test("surfaceSplit: AI only vs app only vs both, people and days per surface", () => {
  const users = [
    mu({ surface: { ai: 5, phone: 0, web: 0, hand: 0 } }),
    mu({ surface: { ai: 2, phone: 3, web: 0, hand: 1 } }),
    mu({ surface: { ai: 0, phone: 0, web: 4, hand: 2 } }),
    mu({ surface: { ai: 0, phone: 0, web: 0, hand: 1 } }),
    mu({ surface: S0 }), // not active
  ];
  const s = surfaceSplit(users);
  assert.equal(s.active, 4);
  assert.deepEqual([s.aiOnly, s.both, s.appOnly], [1, 1, 2]);
  assert.deepEqual(s.people, { ai: 2, phone: 1, web: 1, hand: 3 });
  assert.deepEqual(s.days, { ai: 7, phone: 3, web: 4, hand: 4 });
  assert.match(surfaceTakeaway(s).what, /Of 4 people .* 1 only did it through their AI/);
  assert.equal(surfaceTakeaway(s).todo, undefined); // 25% < 30%
  assert.match(surfaceTakeaway(surfaceSplit([users[0], users[2]])).todo, /connected but not engaged/);
});
