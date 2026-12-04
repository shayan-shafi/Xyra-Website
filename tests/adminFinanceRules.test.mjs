// Finance categorizer (src/lib/financeRules.ts): Brex type first, then rules.
import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, cleanVendor, ruleMatches, spendOf, kindOf } from "../src/lib/financeRules.ts";

const card = (raw, amount = 1000, type = "PURCHASE") => ({ source: "card", brexType: type, spend: spendOf("card", type, amount), merchantRaw: raw, description: raw });
const cash = (desc, amount, type = "PAYMENT") => ({ source: "cash", brexType: type, spend: spendOf("cash", type, amount), merchantRaw: null, description: desc });

test("known vendors land in the right category", () => {
  assert.deepEqual(classify(card("SUPABASE.COM"), []).category, "Infra");
  assert.equal(classify(card("OPENAI *API USAGE"), []).category, "AI");
  assert.equal(classify(card("OPENAI *CHATGPT SUBSCR"), []).category, "Tools"); // seats before the API
  assert.equal(classify(card("CLAUDE.AI SUBSCRIPTION"), []).category, "Tools");
  assert.equal(classify(card("ANTHROPIC"), []).vendor, "Anthropic");
  assert.equal(classify(card("TWITTER ONLINE ADS"), []).category, "Growth");
  assert.equal(classify(card("VERCEL INC."), []).kind, "cogs");
});

test("rules match whole words only", () => {
  assert.equal(ruleMatches("aws emea", "aws"), true);
  assert.equal(ruleMatches("lawson's deli", "aws"), false);
  assert.equal(ruleMatches("canvas cafe", "canva"), false);
  assert.equal(ruleMatches("google*gsuite_xyra", "gsuite"), true);
  assert.equal(classify(card("LAWSON STATION"), []).category, "Uncategorized");
});

test("admin rules win over built-ins", () => {
  const rules = [{ pattern: "openai", vendor: "OpenAI", category: "Tools" }];
  assert.equal(classify(card("OPENAI *API USAGE"), rules).category, "Tools");
});

test("card refunds are negative spend, card repayments are transfers", () => {
  assert.equal(spendOf("card", "REFUND", 1500), -1500);
  assert.equal(spendOf("card", "REFUND", -1500), -1500);
  assert.equal(spendOf("card", "PURCHASE", -1500), 1500);
  const repay = classify(card("Brex card payment", -50000, "COLLECTION"), []);
  assert.equal(repay.kind, "transfer");
});

test("cash: card repayment never counts as burn; Stripe in is income", () => {
  assert.equal(classify(cash("Brex Card Payment", -250000, "CARD_COLLECTION"), []).kind, "transfer");
  const payout = classify(cash("STRIPE TRANSFER ST-ABC123", 98000), []);
  assert.equal(payout.category, "Stripe payouts");
  assert.equal(payout.kind, "income");
  assert.equal(classify(cash("Interest", 1200, "INTEREST"), []).kind, "income");
  const ach = classify(cash("ACH to Acme Legal LLP", -300000), []);
  assert.equal(ach.kind, "opex");
  assert.equal(ach.category, "Uncategorized");
});

test("unknown vendors get a readable name", () => {
  assert.equal(cleanVendor("SQ *BLUE BOTTLE COFFEE SAN FRANCISCO CA"), "Blue Bottle Coffee");
  assert.equal(cleanVendor("OPENAI *CHATGPT SUBSCR"), "Openai");
  assert.equal(kindOf("Transfer"), "transfer");
});
