// Experiment log rules (src/lib/experiments.ts): the sentence, the verdict, input checks.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sentence, verdict, movedPoints, parseExperiment, groupByBenchmark } from "../src/lib/experiments.ts";

const base = { change: "Skill button records a date", step: "AI connected → memory within 7 days", from_pct: 29, to_pct: 60 };

test("sentence reads as change X → expect step Y from A% to B%", () => {
  assert.equal(sentence(base), "Skill button records a date → expect AI connected → memory within 7 days from 29% to 60%");
  assert.equal(sentence({ ...base, from_pct: 12.5, to_pct: 20 }), "Skill button records a date → expect AI connected → memory within 7 days from 12.5% to 20%");
});

test("verdict: running, due, hit, missed, stopped", () => {
  const e = { ...base, result_pct: null, stopped: false, check_on: "2027-01-12" };
  assert.equal(verdict(e, "2026-12-21"), "running");
  assert.equal(verdict(e, "2027-01-12"), "due");
  assert.equal(verdict({ ...e, result_pct: 60 }, "2027-01-12"), "hit");
  assert.equal(verdict({ ...e, result_pct: 45 }, "2027-01-12"), "missed");
  assert.equal(verdict({ ...e, result_pct: 70, stopped: true }, "2027-01-12"), "stopped");
  assert.equal(verdict({ ...e, check_on: null }, "2030-01-01"), "running");
});

test("a step meant to drop is hit when it goes at or below the target", () => {
  const drop = { from_pct: 40, to_pct: 25, stopped: false, check_on: null };
  assert.equal(verdict({ ...drop, result_pct: 25 }, "2027-01-01"), "hit");
  assert.equal(verdict({ ...drop, result_pct: 30 }, "2027-01-01"), "missed");
  assert.equal(movedPoints({ ...drop, result_pct: 30 }), 10);
  assert.equal(movedPoints({ ...drop, result_pct: 45 }), -5);
});

test("movedPoints is toward the target", () => {
  assert.equal(movedPoints({ ...base, result_pct: 45 }), 16);
  assert.equal(movedPoints({ ...base, result_pct: null }), null);
});

test("parseExperiment cleans and refuses", () => {
  const ok = parseExperiment({ ...base, from_pct: "29%", to_pct: "60", started_on: "2026-12-22", check_on: "2027-01-12", benchmark: "  Jan 12  ", result_pct: "" });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.from_pct, 29);
  assert.equal(ok.value.benchmark, "Jan 12");
  assert.equal(ok.value.result_pct, null);
  assert.equal(ok.value.stopped, false);

  const bad = (b) => parseExperiment({ ...base, started_on: "2026-12-22", ...b });
  assert.match(bad({ change: " " }).error, /changing/);
  assert.match(bad({ to_pct: 29 }).error, /differ/);
  assert.match(bad({ to_pct: 120 }).error, /between 0 and 100/);
  assert.match(bad({ from_pct: "abc" }).error, /between 0 and 100/);
  assert.match(bad({ started_on: "soon" }).error, /date it started/);
  assert.match(bad({ check_on: "2026-12-01" }).error, /before the start/);
  assert.equal(parseExperiment(null).ok, false);
});

test("groupByBenchmark: newest group first, no-benchmark last", () => {
  const r = (benchmark, started_on) => ({ benchmark, started_on, created_at: `${started_on}T00:00:00Z` });
  const g = groupByBenchmark([r(null, "2026-12-30"), r("A", "2026-12-01"), r("B", "2026-12-20"), r("A", "2026-12-25")]);
  assert.deepEqual(g.map((x) => x.benchmark), ["A", "B", null]);
  assert.deepEqual(g[0].rows.map((x) => x.started_on), ["2026-12-25", "2026-12-01"]);
});
