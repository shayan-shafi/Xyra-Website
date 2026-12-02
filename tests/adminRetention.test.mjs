// Retention aggregations + Do-this rules (retention/metrics.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cohortGrid,
  headline,
  firstActions,
  tourSplit,
  resolveWindow,
  chicagoMidnight,
  retentionRules,
  predictors,
  outcome72,
  signedUpIn,
} from "../src/app/admin/retention/metrics.ts";

const H = 3_600_000;
const D = 24 * H;
const NOW = Date.UTC(2026, 11, 2, 18);

let n = 0;
/** ageDays + activeDays (day-of-life offsets) + act overrides. */
function ru({ age = 30, days = [0], act = {}, ...rest } = {}) {
  const id = `r${++n}`;
  const t0 = NOW - age * D;
  return {
    id,
    email: `${id}@mail.com`,
    name: null,
    internal: false,
    signedUpAt: new Date(t0).toISOString(),
    ageHours: age * 24,
    hours72: days.filter((d) => d < 3).map((d) => d * 24 + 1),
    activeDays: days,
    lastActiveAt: null,
    firstDumpMin: null,
    ms: { dump: null, secondSession: null, secondBoard: null, reminder: null, reminder2: null, nudgeReply: null, facts3: null },
    counts: { dashboards: 0, items: 0, messages: 0, reminders: 0, nudgesSent: 0, nudgesAnswered: 0, facts: 0, memoryMessages: 0 },
    factDays: [],
    pushEnabled: false,
    act: {
      tracked: false, tour: null, firstKind: null, firstSecs: null, aiApp: null, aiAt: null, activated: days.length > 0,
      backD1: age >= 2 ? days.includes(1) : null,
      backD7: age >= 14 ? days.some((d) => d >= 7 && d < 14) : null,
      derived: [],
      ...act,
    },
    ...rest,
  };
}

test("cohortGrid: weeks since signup, blanks for the future, * while running", () => {
  // Two people in one week cohort: 30 and 26 days old (same Monday? pick ages in the same week)
  const a = ru({ age: 30, days: [0, 8, 15] });
  const b = ru({ age: 30.2, days: [0, 9] });
  const young = ru({ age: 10, days: [0, 8] });
  const { periods, rows } = cohortGrid([a, b, young], "week");
  assert.equal(periods.length, 8);
  assert.equal(periods[0], "Wk 1");
  const old = rows.find((r) => r.size === 2);
  assert.deepEqual(old.cells[0], { kept: 2, of: 2, incomplete: false }); // days 7–13
  assert.deepEqual(old.cells[1], { kept: 1, of: 2, incomplete: false }); // days 14–20
  assert.equal(old.cells[4], null); // week 5 (days 35–41) not reached
  const y = rows.find((r) => r.size === 1 && r.cells[0] === null);
  assert.ok(y, "a 10-day-old cohort has no complete week 1 yet");
});

test("cohortGrid counts app opens / AI-only days (activeDays already include them)", () => {
  const aiOnly = ru({ age: 20, days: [0, 10], act: { activated: false } });
  const { rows } = cohortGrid([aiOnly], "month");
  assert.deepEqual(rows[0].cells[0], { kept: 1, of: 1, incomplete: false });
});

test("headline: D1 over 48h+, D7 over 14d+, activation over day-old, median first action", () => {
  const list = [
    ru({ age: 20, days: [0, 1, 8], act: { firstSecs: 60, activated: true } }),
    ru({ age: 20, days: [0], act: { firstSecs: 180, activated: true } }),
    ru({ age: 5, days: [0, 1], act: { tracked: true, firstSecs: 120, activated: true, derived: ["returned_d1", "first_action_at"] } }),
    ru({ age: 0.5, days: [], act: { activated: false } }),
  ];
  const h = headline(list);
  assert.deepEqual(h.d1, { kept: 2, of: 3 });
  assert.deepEqual(h.d7, { kept: 1, of: 2 });
  assert.deepEqual(h.activation, { kept: 3, of: 3 });
  assert.equal(h.medianFirstSecs, 120);
  assert.equal(h.derived.d1, true);
  assert.equal(h.derived.d7, false);
});

test("firstActions + tourSplit", () => {
  const list = [
    ru({ age: 20, days: [0, 8], act: { firstKind: "board", tour: "completed" } }),
    ru({ age: 20, days: [0], act: { firstKind: "board", tour: "skipped" } }),
    ru({ age: 20, days: [0], act: { firstKind: "chat" } }),
    ru({ age: 3, days: [], act: { firstKind: null, activated: false } }),
  ];
  const f = firstActions(list);
  assert.equal(f.rows[0].kind, "board");
  assert.equal(f.rows[0].n, 2);
  assert.deepEqual(f.rows[0].d7, { kept: 1, of: 2 });
  assert.equal(f.none, 1);
  const t = tourSplit(list);
  assert.deepEqual([t.completed, t.skipped, t.timed_out, t.unknown, t.tracked], [1, 1, 0, 2, 2]);
});

test("resolveWindow: presets, custom Chicago dates, all time", () => {
  const w = resolveWindow("30", undefined, undefined, NOW);
  assert.equal(w.to - w.from, 30 * D + 1);
  assert.equal(w.prev.to, w.from);
  assert.equal(w.vs, "vs prev 30d");
  assert.equal(resolveWindow("bogus", undefined, undefined, NOW).label, "90 days");
  const all = resolveWindow("all", undefined, undefined, NOW);
  assert.equal(all.from, null);
  assert.equal(all.prev, null);
  const c = resolveWindow(undefined, "2026-11-01", "2026-11-08", NOW);
  assert.equal(c.from, chicagoMidnight("2026-11-01"));
  assert.equal(new Date(c.from).toISOString(), "2026-11-01T05:00:00.000Z"); // CDT
  assert.equal(new Date(chicagoMidnight("2026-12-01")).toISOString(), "2026-12-01T06:00:00.000Z"); // CST
  const u = ru({ age: 1 });
  assert.ok(signedUpIn(u, w.from, w.to));
  assert.ok(!signedUpIn(u, c.from, c.to));
});

test("Do this: quiet 72h nudge, tour skippers, D1 drop, best lever", () => {
  const quiet = ru({ age: 1.5, days: [0], act: { activated: false }, name: "Sam Lee" });
  assert.equal(outcome72(quiet), "inflight-quiet");
  const pred = predictors([]);
  const head = headline([quiet]);
  const one = retentionRules({ users: [quiet], head, prevHead: null, grid: [], pred, vs: null }).filter(Boolean);
  assert.equal(one.length, 1);
  assert.equal(one[0].text, "Nudge Sam: signed up 36h ago, not back");
  assert.equal(one[0].href, "#tracker-quiet");

  // tour: 4 of 6 skip → fires; D1 drop 20 pts on bases of 10
  const tourUsers = Array.from({ length: 6 }, (_, i) => ru({ age: 20, act: { tour: i < 4 ? "skipped" : "completed" } }));
  const cur = { d1: { kept: 3, of: 10 }, d7: { kept: 0, of: 0 }, activation: { kept: 0, of: 0 }, medianFirstSecs: null, derived: { d1: false, d7: false, first: false } };
  const prev = { ...cur, d1: { kept: 5, of: 10 } };
  const ids = retentionRules({ users: tourUsers, head: cur, prevHead: prev, grid: [], pred, vs: "vs prev 30d" }).filter(Boolean).map((r) => r.id);
  assert.deepEqual(ids.sort(), ["d1-drop", "tour-skip"]);

  // small drop or small base: no alarm
  const noisy = retentionRules({ users: [], head: { ...cur, d1: { kept: 1, of: 4 } }, prevHead: { ...cur, d1: { kept: 4, of: 4 } }, grid: [], pred, vs: null }).filter(Boolean);
  assert.equal(noisy.length, 0);
});

test("Do this: lagging cohort and the strongest predictor", () => {
  const cell = (kept, of) => ({ kept, of, incomplete: false });
  const grid = [
    { key: "c4", label: "Nov 23", size: 10, cells: [cell(1, 10)] },
    { key: "c3", label: "Nov 16", size: 10, cells: [cell(5, 10)] },
    { key: "c2", label: "Nov 9", size: 10, cells: [cell(5, 10)] },
  ];
  const head = headline([]);
  const lag = retentionRules({ users: [], head, prevHead: null, grid, pred: predictors([]), vs: null }).filter(Boolean);
  assert.equal(lag[0].id, "cohort-lag");
  assert.equal(lag[0].text, "Nov 23 signups are 27 pts under in week 2: ask why");

  // reminder setters (≥5) stay 4/5; others (≥5) 1/5 → 4× lift
  const users = [
    ...Array.from({ length: 5 }, (_, i) => ru({ age: 30, days: i < 4 ? [0, 8] : [0], ms: { dump: null, secondSession: null, secondBoard: null, reminder: 2, reminder2: null, nudgeReply: null, facts3: null } })),
    ...Array.from({ length: 5 }, (_, i) => ru({ age: 30, days: i < 1 ? [0, 8] : [0] })),
  ];
  const rules = retentionRules({ users, head, prevHead: null, grid: [], pred: predictors(users), vs: null }).filter(Boolean);
  const lever = rules.find((r) => r.id === "lever");
  assert.ok(lever);
  assert.equal(lever.text, "Get new people to set a reminder early: more of them stay");
  assert.equal(lever.metric, "4.0× stay");
});
