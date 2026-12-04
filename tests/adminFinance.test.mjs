// Finance tab math (admin/finance/reduce.ts): burn, runway, transfers, unit economics.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFinance } from "../src/app/admin/finance/reduce.ts";

const NOW = Date.UTC(2026, 11, 15, 18); // Dec 15 2026
const TODAY = "2026-12-15";

let n = 0;
const tx = (day, spend, kind, category, vendor = category, extra = {}) => ({
  id: `t${n++}`, source: "card", brex_type: "PURCHASE", posted_on: day, spend_cents: spend, currency: "USD",
  description: vendor, merchant_raw: vendor, mcc: null, vendor, category, kind, category_locked: false, expense_id: null, ...extra,
});

function base(over = {}) {
  const rows = [];
  for (const m of ["2026-08", "2026-09", "2026-10", "2026-11", "2026-12"]) {
    rows.push(tx(`${m}-03`, 30_000, "cogs", "Infra", "Supabase"));
    rows.push(tx(`${m}-05`, 70_000, "opex", "Tools", "Figma"));
    // paying off the card from cash: must never count
    rows.push(tx(`${m}-02`, 100_000, "transfer", "Transfer", "Brex card repayment", { source: "cash", brex_type: "CARD_COLLECTION" }));
    // Stripe paying out into Brex: money in, not negative burn
    rows.push(tx(`${m}-26`, -20_000, "income", "Stripe payouts", "Stripe", { source: "cash", brex_type: "PAYMENT", description: "STRIPE TRANSFER" }));
  }
  return {
    now: NOW, today: TODAY, range: "mtd", rows,
    balances: [{ day: "2026-12-14", kind: "cash", current_cents: 1_200_000, currency: "USD" }, { day: "2026-12-14", kind: "card", current_cents: 40_000, currency: "USD" }],
    rules: [], stripe: { mrr: 50_000, monthly: new Map([["2026-09", 20_000], ["2026-10", 20_000], ["2026-11", 20_000]]) },
    stripeConfigured: true, actives: new Map([["2026-11", 40]]), lastRun: null, warnings: [],
    ...over,
  };
}

test("transfers and money in never count as spend", () => {
  const d = buildFinance(base());
  const nov = d.months.find((m) => m.month === "2026-11");
  assert.equal(nov.gross, 100_000); // 30k infra + 70k tools; not the 100k card repayment
  assert.equal(nov.cogs, 30_000);
  assert.equal(nov.net, 80_000); // minus Stripe's 20k
});

test("runway = cash ÷ average net burn of the last 3 full months", () => {
  const d = buildFinance(base());
  assert.deepEqual(d.runway.basis, ["Sep 2026", "Oct 2026", "Nov 2026"]); // Aug is the first (partial) month: skipped
  assert.equal(d.runway.avgNet, 80_000);
  assert.equal(d.runway.months, 15); // 1.2M / 80k
  assert.equal(d.cash, 1_200_000);
  assert.equal(d.cardOwed, 40_000);
});

test("cash-flow positive shows no runway number", () => {
  const d = buildFinance(base({ stripe: { mrr: 500_000, monthly: new Map([["2026-09", 500_000], ["2026-10", 500_000], ["2026-11", 500_000]]) } }));
  assert.equal(d.runway.positive, true);
  assert.equal(d.runway.months, null);
});

test("cost per active and gross margin use the last full month", () => {
  const d = buildFinance(base());
  assert.deepEqual(d.costPerActive, { month: "2026-11", cogs: 30_000, active: 40, value: 750 });
  assert.equal(d.grossMargin.value, (50_000 - 30_000) / 50_000);
});

test("this-month window compares with the same days last month", () => {
  const d = buildFinance(base());
  assert.equal(d.windowStart, "2026-12-01");
  assert.equal(d.window.spend, 100_000);
  assert.equal(d.window.prevSpend, 100_000);
  assert.deepEqual(d.txns.map((t) => t.kind).sort(), ["cogs", "opex", "transfer"]); // the log keeps transfers (greyed), totals don't; the Dec 26 payout is after today
});

test("new vendors and 30%+ jumps are flagged", () => {
  const b = base();
  b.rows.push(tx("2026-11-18", 9_900, "opex", "Growth", "Higgsfield"));
  b.rows.push(tx("2026-10-09", 10_000, "cogs", "AI", "OpenAI"), tx("2026-11-09", 40_000, "cogs", "AI", "OpenAI"));
  const d = buildFinance(b);
  assert.deepEqual(d.changes.newVendors.map((v) => v.vendor), ["Higgsfield"]);
  assert.deepEqual(d.changes.risers.map((v) => v.vendor), ["OpenAI"]);
});

test("a Stripe transfer counted as money out raises the sign warning", () => {
  const b = base();
  b.rows.push(tx("2026-12-10", 20_000, "opex", "Uncategorized", "Stripe", { source: "cash", description: "STRIPE TRANSFER" }));
  const d = buildFinance(b);
  assert.ok(d.warnings.some((w) => w.includes("CASH_OUTFLOW_IS_NEGATIVE")));
  assert.equal(d.uncategorized.count, 1);
});

test("a fresh Brex connection shows no fake comparisons or unit economics", () => {
  const d = buildFinance(base({ rows: [tx("2026-12-03", 6_750, "opex", "Uncategorized", "City Mailroom")] }));
  assert.equal(d.window.spend, 6_750);
  assert.equal(d.window.prevSpend, null); // nothing synced before Dec 3: no "↑ vs last month"
  assert.equal(d.costPerActive, null);
  assert.equal(d.grossMargin, null);
  assert.equal(d.runway.months, null);
});
