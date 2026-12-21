// Goals scorecard rules (src/lib/scorecard.ts): values, pace, verdicts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SCORECARD, valueOf, elapsed, statusOf, weekOneEnd, fmtScore, manualKey } from "../src/lib/scorecard.ts";

const cfg = { ...SCORECARD, start: "2026-12-22", endExclusive: "2027-01-12", reportOn: "2027-01-11" };
const rate = { kind: "rate", target: 10 };
const count = { kind: "count", target: 500 };

test("the scorecard matches the agreed table", () => {
  assert.deepEqual(SCORECARD.rows.map((r) => [r.key, r.baseline, r.target]), [
    ["site_conversion", 3.7, 10], ["outreach", 0, 500], ["signup", 14, 75], ["signup_web", 17, 90],
    ["signup_mobile", 13, 50], ["ai_connected", 43, 75], ["skill", null, 50], ["import", null, 60],
  ]);
  assert.equal(SCORECARD.reportOn, "2027-01-11");
});

test("valueOf: percent to one decimal, null with nothing to divide by", () => {
  assert.equal(valueOf({ n: 37, of: 1000 }, "rate"), 3.7);
  assert.equal(valueOf({ n: 1, of: 3 }, "rate"), 33.3);
  assert.equal(valueOf({ n: 0, of: 0 }, "rate"), null);
  assert.equal(valueOf(null, "rate"), null);
  assert.equal(valueOf({ n: 120, of: null }, "count"), 120);
});

test("elapsed counts today as gone", () => {
  assert.equal(elapsed("2026-12-21", cfg.start, cfg.endExclusive), 0);
  assert.equal(elapsed("2026-12-22", cfg.start, cfg.endExclusive), 1 / 21);
  assert.equal(elapsed("2027-01-11", cfg.start, cfg.endExclusive), 1);
  assert.equal(elapsed("2027-02-01", cfg.start, cfg.endExclusive), 1);
});

test("rates: on track at target, behind under it, hit/missed from the report date", () => {
  assert.equal(statusOf(rate, 12, "2026-12-21", cfg), "not_started");
  assert.equal(statusOf(rate, null, "2026-12-23", cfg), "no_data");
  assert.equal(statusOf(rate, 10, "2026-12-23", cfg), "on_track");
  assert.equal(statusOf(rate, 9.9, "2026-12-23", cfg), "behind");
  assert.equal(statusOf(rate, 10, "2027-01-11", cfg), "hit");
  assert.equal(statusOf(rate, 9.9, "2027-01-11", cfg), "missed");
});

test("counts are judged against their pace", () => {
  // Day 7 of 21: pace = floor(500 × 7/21) = 166.
  assert.equal(statusOf(count, 166, "2026-12-28", cfg), "on_track");
  assert.equal(statusOf(count, 165, "2026-12-28", cfg), "behind");
  assert.equal(statusOf(count, 499, "2027-01-11", cfg), "missed");
  assert.equal(statusOf(count, 500, "2027-01-11", cfg), "hit");
});

test("week one ends 7 days in; manual keys are per period; formatting", () => {
  assert.equal(weekOneEnd(cfg), "2026-12-29");
  assert.equal(manualKey("outreach", "2026-12-22"), "2026-12-22:outreach");
  assert.equal(fmtScore(3.7, "rate"), "3.7%");
  assert.equal(fmtScore(75, "rate"), "75%");
  assert.equal(fmtScore(1200, "count"), "1,200");
  assert.equal(fmtScore(null, "rate"), "—");
});
