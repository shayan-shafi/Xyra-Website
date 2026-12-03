// Users tab: plan from Stripe with app drift (users/plans.ts) and what
// people use xyra for (users/usage.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { stripePlan, resolvePlan, appPlan, isPaying } from "../src/app/admin/users/plans.ts";
import { boardArea, writerOf, UsageTally, topAreas, usageOverview, asArea, writtenByWindow } from "../src/app/admin/users/usage.ts";

const sub = (status, monthly = 1000, cancelAtPeriodEnd = false) => ({ status, monthly, cancelAtPeriodEnd });

test("stripePlan: best subscription wins; canceling is its own state", () => {
  assert.equal(stripePlan([]), null);
  assert.deepEqual(stripePlan([sub("active")]), { plan: "paying", status: "active" });
  assert.deepEqual(stripePlan([sub("active", 1000, true)]), { plan: "canceling", status: "active" });
  assert.deepEqual(stripePlan([sub("canceled"), sub("trialing")]), { plan: "trial", status: "trialing" });
  assert.deepEqual(stripePlan([sub("active", 0)]), { plan: "comped", status: "active" });
  assert.deepEqual(stripePlan([sub("incomplete")]), { plan: "free", status: "incomplete" });
  assert.deepEqual(stripePlan([sub("canceled"), sub("active")]).plan, "paying");
  assert.equal(stripePlan([sub("past_due")]).plan, "paying");
});

test("resolvePlan: Stripe is the truth, app 'active' without Stripe is drift", () => {
  const on = true;
  assert.deepEqual(resolvePlan("active", { plan: "paying", status: "active" }, on), { plan: "paying", subscription: "active", mismatch: false });
  assert.deepEqual(resolvePlan("active", null, on), { plan: "free", subscription: null, mismatch: true });
  assert.deepEqual(resolvePlan("active", { plan: "lapsed", status: "canceled" }, on), { plan: "lapsed", subscription: "canceled", mismatch: true });
  assert.equal(resolvePlan("active", { plan: "canceling", status: "active" }, on).mismatch, false);
  assert.equal(resolvePlan("comped", null, on).plan, "comped");
  assert.equal(resolvePlan(null, null, on).plan, "free");
  // No Stripe key: the app's table, no drift flag.
  assert.deepEqual(resolvePlan("active", null, false), { plan: "paying", subscription: "active", mismatch: false });
  assert.equal(appPlan("trialing"), "trial");
  assert.ok(isPaying("canceling") && !isPaying("trial"));
});

test("boardArea follows the app's Brain filing order", () => {
  assert.equal(boardArea({ bucket: "finance", title: "Gym", type: "workout" }), "finance"); // where they put it
  assert.equal(boardArea({ title: "Work journal", type: "journal" }), "work"); // name beats type
  assert.equal(boardArea({ title: "Workout log", type: "todo" }), "health"); // "workout" isn't Work
  assert.equal(boardArea({ title: "Stuff", life_area: "relationships" }), "social");
  assert.equal(boardArea({ title: "Stuff", type: "homework" }), "learning");
  assert.equal(boardArea({ title: "Stuff", type: "budget" }), "finance");
  assert.equal(boardArea({ title: "Stuff" }), "other");
});

test("writerOf: by hand, outside AI, connector", () => {
  assert.equal(writerOf("agent:claude"), "ai");
  assert.equal(writerOf("connector:granola"), "connector");
  assert.equal(writerOf("chat"), "hand");
  assert.equal(writerOf(null), "hand");
  assert.equal(asArea("Health"), "health");
  assert.equal(asArea("whatever"), "other");
});

test("UsageTally + topAreas + usageOverview", () => {
  const t = new UsageTally();
  for (let i = 0; i < 6; i++) t.memory("work", "chat");
  for (let i = 0; i < 3; i++) t.memory("health", "agent:chatgpt");
  t.memory("other", "connector:calendar");
  t.board({ type: "todo" });
  const u = t.done();
  assert.deepEqual(u.areas[0], { key: "work", memories: 6, boards: 1 });
  assert.deepEqual(u.written, { hand: 6, ai: 3, connector: 1 });
  assert.deepEqual(topAreas(u), ["work", "health"]); // 3 ≥ 7/3
  const t2 = new UsageTally();
  for (let i = 0; i < 9; i++) t2.memory("finance", "chat");
  t2.memory("goals", "chat");
  assert.deepEqual(topAreas(t2.done()), ["finance"]); // goals too small to mention
  const o = usageOverview([{ usage: u }, { usage: t2.done() }]);
  assert.equal(o.areas.find((a) => a.key === "work").users, 1);
  assert.deepEqual(o.written, { hand: 16, ai: 3, connector: 1 });
});

test("writtenByWindow: counts live memories per writer per window, real accounts only", () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  const ago = (d) => new Date(now - d * 86_400_000).toISOString();
  const rows = [
    { user_id: "a", created_at: ago(1), source: "agent:claude" },
    { user_id: "a", created_at: ago(10), source: "chat" },
    { user_id: "a", created_at: ago(45), source: "connector:calendar" },
    { user_id: "a", created_at: ago(200), source: null },
    { user_id: "a", created_at: ago(2), source: "agent:chatgpt", status: "deleted" },
    { user_id: "team", created_at: ago(1), source: "agent:claude" },
  ];
  const w = writtenByWindow(rows, new Set(["a"]), now);
  assert.deepEqual(w["7"], { hand: 0, ai: 1, connector: 0 });
  assert.deepEqual(w["30"], { hand: 1, ai: 1, connector: 0 });
  assert.deepEqual(w["60"], { hand: 1, ai: 1, connector: 1 });
  assert.deepEqual(w.all, { hand: 2, ai: 1, connector: 1 });
});
