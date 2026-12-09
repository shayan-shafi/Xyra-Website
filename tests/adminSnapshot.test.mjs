// KPI snapshot + investor update email: windows (src/lib/kpiWindows.ts),
// KPI formatting and deltas (src/lib/kpiDefs.ts), the email builder and the
// send plan (src/lib/investorEmail.ts), Revenue's subscription rules
// (revenue/subMetrics.ts) and weekly actives (users/actives.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  chicagoMidnightIso,
  lastWeeks,
  mondayOf,
  resolveSnapshotRange,
  windowIso,
  windowLabel,
} from "../src/lib/kpiWindows.ts";
import { emptyKpis, fmtKpi, kpiDelta, kpiRows, EMAIL_KPIS } from "../src/lib/kpiDefs.ts";
import {
  barWidths,
  buildInvestorEmailHtml,
  buildInvestorEmailText,
  defaultIntro,
  defaultSubject,
  investorCampaignKey,
  parseRecipientList,
  planInvestorSend,
  INVESTOR_MAX_RECIPIENTS,
} from "../src/lib/investorEmail.ts";
import { isValidEmail } from "../src/lib/emailValidation.ts";
import { liveMrr, mrrAt, subsInWindow } from "../src/app/admin/revenue/subMetrics.ts";
import { windowActives } from "../src/app/admin/users/actives.ts";

// Wednesday Dec 9 2026, noon in Chicago.
const NOW = Date.parse("2026-12-09T18:00:00Z");

test("Chicago midnights follow DST", () => {
  assert.equal(chicagoMidnightIso("2026-12-01"), "2026-12-01T06:00:00.000Z"); // CST
  assert.equal(chicagoMidnightIso("2026-07-01"), "2026-07-01T05:00:00.000Z"); // CDT
  assert.equal(chicagoMidnightIso("2026-11-01"), "2026-11-01T05:00:00.000Z"); // fall-back day starts in CDT
  assert.equal(mondayOf("2026-12-09"), "2026-12-07");
  assert.equal(mondayOf("2026-12-07"), "2026-12-07");
  assert.equal(mondayOf("2026-12-13"), "2026-12-07"); // Sunday belongs to the week before it
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("presets: windows and the windows they compare with", () => {
  const r = (range) => resolveSnapshotRange({ range }, NOW);
  const pick = (x) => [x.fromDay, x.toDay, x.prev.fromDay, x.prev.toDay, x.partial];
  assert.deepEqual(pick(r("thisweek")), ["2026-12-07", "2026-12-10", "2026-11-30", "2026-12-03", true]);
  assert.deepEqual(pick(r("lastweek")), ["2026-11-30", "2026-12-07", "2026-11-23", "2026-11-30", false]);
  assert.deepEqual(pick(r("last7")), ["2026-12-03", "2026-12-10", "2026-11-26", "2026-12-03", true]);
  assert.deepEqual(pick(r("thismonth")), ["2026-12-01", "2026-12-10", "2026-11-01", "2026-11-10", true]);
  assert.deepEqual(pick(r("lastmonth")), ["2026-11-01", "2026-12-01", "2026-10-01", "2026-11-01", false]);
  assert.equal(r("nonsense").key, "lastweek"); // default
  assert.equal(r("lastweek").label, "Nov 30 – Dec 6");
});

test("this month on the 31st compares with all of a shorter last month", () => {
  const x = resolveSnapshotRange({ range: "thismonth" }, Date.parse("2027-03-31T18:00:00Z"));
  assert.deepEqual([x.prev.fromDay, x.prev.toDay], ["2027-02-01", "2027-03-01"]);
});

test("custom range: end exclusive, same-length previous window, bad input falls back", () => {
  const x = resolveSnapshotRange({ start: "2026-11-01", end: "2026-11-15" }, NOW);
  assert.deepEqual([x.key, x.fromDay, x.toDay, x.prev.fromDay, x.prev.toDay], ["custom", "2026-11-01", "2026-11-15", "2026-10-18", "2026-11-01"]);
  assert.equal(x.label, "Nov 1 – Nov 14");
  const bad = resolveSnapshotRange({ start: "2026-11-15", end: "2026-11-15" }, NOW);
  assert.equal(bad.key, "lastweek");
  assert.ok(bad.error);
  assert.ok(resolveSnapshotRange({ start: "2026-11-01" }, NOW).error);
  // ISO bounds are Chicago midnights, exactly what Analytics' custom range uses.
  assert.deepEqual(windowIso(x), { fromIso: "2026-11-01T05:00:00.000Z", toIso: "2026-11-15T06:00:00.000Z" });
  assert.equal(windowLabel({ fromDay: "2026-11-01", toDay: "2026-11-02" }), "Nov 1");
});

test("lastWeeks: Monday weeks, oldest first, this week partial", () => {
  const w = lastWeeks(12, NOW);
  assert.equal(w.length, 12);
  assert.equal(w[11].weekStart, "2026-12-07");
  assert.equal(w[11].toDay, "2026-12-10");
  assert.equal(w[11].partial, true);
  assert.equal(w[11].label, "This wk");
  assert.equal(w[0].weekStart, "2026-09-21");
  assert.equal(w[10].toDay, "2026-12-07");
  assert.ok(w.slice(0, 11).every((x) => !x.partial));
});

test("kpiDelta: sign, percent, tone by which way is good, unknowns", () => {
  assert.deepEqual(kpiDelta("accounts", { value: 13, prev: 10 }), { abs: 3, rel: 0.3, tone: "good", text: "+3 (+30%)" });
  assert.equal(kpiDelta("canceledSubs", { value: 3, prev: 1 }).tone, "bad");
  assert.equal(kpiDelta("canceledSubs", { value: 0, prev: 2 }).tone, "good");
  assert.equal(kpiDelta("mrr", { value: 38000, prev: 42000 }).text, "−$40 (−10%)");
  assert.equal(kpiDelta("conversion", { value: 0.05, prev: 0.035 }).text, "+1.5 pts");
  assert.equal(kpiDelta("visitors", { value: 5, prev: 5 }).text, "no change");
  assert.equal(kpiDelta("visitors", { value: 5, prev: 0 }).text, "+5"); // no % on a zero base
  assert.equal(kpiDelta("mrr", { value: null, prev: 100 }).text, null);
});

test("unknown KPIs read — (never 0) in rows", () => {
  const k = emptyKpis();
  k.visitors = { value: 1234, prev: 1000 };
  const rows = kpiRows({ kpis: k, currency: "usd" });
  assert.equal(rows.length, EMAIL_KPIS.length);
  const byKey = Object.fromEntries(rows.map((r) => [r.key, r]));
  assert.equal(byKey.visitors.value, "1,234");
  assert.equal(byKey.mrr.value, "—");
  assert.equal(byKey.mrr.delta, null);
  assert.equal(fmtKpi("mrr", 38000), "$380");
  assert.equal(fmtKpi("conversion", 0.0266), "2.7%");
});

const EMAIL = {
  subject: "xyra update: nov 30 – dec 6",
  intro: "hey,\n\nquick update <b>& thanks</b>.",
  periodLabel: "Nov 30 – Dec 6",
  prevLabel: "Nov 23 – Nov 29",
  kpis: [
    { label: "MRR", value: "$380", delta: "+$30 (+9%)", tone: "good" },
    { label: "Site visitors", value: "—", delta: null, tone: "neutral" },
  ],
  chart: { title: "accounts, last 3 weeks", bars: [{ label: "Nov 23", value: 10, display: "10" }, { label: "Nov 30", value: 20, display: "20" }, { label: "This wk", value: 5, display: "5", partial: true }] },
  shipped: [{ headline: "Boards you can share", items: ["Share read-only with a link"] }],
  activity: [],
  signoff: "talk soon,\ncole",
};

test("email HTML: tables + inline styles only, escaped, sections in order", () => {
  const html = buildInvestorEmailHtml(EMAIL);
  assert.ok(!/<script|<img|<style|class=/i.test(html), "no scripts, images, style blocks or classes");
  assert.ok(html.includes("&lt;b&gt;&amp; thanks&lt;/b&gt;"), "user text is escaped");
  assert.ok(html.includes("vs nov 23 – nov 29"));
  assert.ok(html.includes("+$30 (+9%)"));
  assert.ok(html.includes('width="100%"') && html.includes('width="50%"') && html.includes('width="25%"'), "bars sized against the widest");
  assert.ok(html.indexOf("the numbers") < html.indexOf("week by week") && html.indexOf("week by week") < html.indexOf("what we shipped"));
  assert.ok(!html.includes("what we did"), "an empty activity section is left out");
  assert.ok(html.includes("talk soon,<br>cole"));
  const withActivity = buildInvestorEmailHtml({ ...EMAIL, activity: [{ text: "posted 4 reels", detail: "instagram" }] });
  assert.ok(withActivity.includes("what we did") && withActivity.includes("posted 4 reels"));
});

test("email text: readable, with a bar per week", () => {
  const text = buildInvestorEmailText(EMAIL);
  assert.ok(text.startsWith("hey,\n\nquick update"));
  assert.ok(text.includes("THE NUMBERS · NOV 30 – DEC 6 (vs Nov 23 – Nov 29)"));
  assert.ok(text.includes("████████████████████ 20"));
  assert.ok(text.includes("5 so far"));
  assert.ok(text.includes("- Boards you can share\n    - Share read-only with a link"));
  assert.ok(text.trimEnd().endsWith("cole"));
});

test("barWidths: unknown and zero are 0, tiny values still show", () => {
  assert.deepEqual(barWidths([null, 0, 1, 200]), [0, 0, 1, 100]);
  assert.deepEqual(barWidths([null, null]), [0, 0]);
});

test("defaults are lowercase and name the period", () => {
  assert.equal(defaultSubject("Nov 30 – Dec 6"), "xyra update: nov 30 – dec 6");
  assert.ok(defaultIntro("Nov 30 – Dec 6").includes("nov 30 – dec 6"));
  assert.equal(defaultIntro("X"), defaultIntro("X").toLowerCase());
});

test("parseRecipientList: any separators, names ignored, deduped, invalid listed", () => {
  const r = parseRecipientList(
    "Ann Lee <ANN@fund.com>, bob@vc.io; carol@angel.co\tdan@x.com\nann@fund.com\n\"Eve\" <eve@seed.vc>\nmailto:fay@co.com\nbad@nodot  @broken.com plainname",
    isValidEmail,
  );
  assert.deepEqual(r.valid, ["ann@fund.com", "bob@vc.io", "carol@angel.co", "dan@x.com", "eve@seed.vc", "fay@co.com"]);
  assert.equal(r.duplicates, 1);
  assert.deepEqual(r.invalid, ["bad@nodot", "@broken.com"]);
});

test("planInvestorSend: strings only, deduped, validated, capped, skips earlier sends", () => {
  const p = planInvestorSend(["A@x.com", "a@x.com", "b@y.com", "nope", 42, null], isValidEmail, new Set(["b@y.com"]));
  assert.deepEqual(p.willSend, ["a@x.com"]);
  assert.deepEqual(p.skippedInvalid, ["nope"]);
  assert.deepEqual(p.skippedDuplicate, ["b@y.com"]);
  assert.equal(p.error, null);
  assert.ok(planInvestorSend([], isValidEmail).error);
  assert.ok(planInvestorSend("a@x.com", isValidEmail).error, "a bare string is not a list");
  assert.ok(planInvestorSend(["nope"], isValidEmail).error);
  assert.ok(planInvestorSend(["b@y.com"], isValidEmail, new Set(["b@y.com"])).error, "everyone already got it");
  const many = Array.from({ length: INVESTOR_MAX_RECIPIENTS + 1 }, (_, i) => `p${i}@x.com`);
  const capped = planInvestorSend(many, isValidEmail);
  assert.ok(capped.error);
  assert.deepEqual(capped.willSend, [], "over the cap sends nobody");
  assert.equal(investorCampaignKey("2026-11-30", "2026-12-07"), "investor-update-2026-11-30-2026-12-07");
});

const D = 86_400_000;
const T0 = Date.parse("2026-11-01T00:00:00Z");
const sub = (o) => ({ id: "s", email: null, userId: null, status: "active", listMonthly: 1000, monthly: 1000, coupon: null, started: T0, trialEnd: null, endedAt: null, renewsAt: null, cancelAtPeriodEnd: false, url: "", ...o });

test("Revenue sub rules: live MRR, new / churned in window, MRR at a past instant", () => {
  const subs = [
    sub({}), // paying since Nov 1
    sub({ monthly: 0 }), // comped: live but $0
    sub({ status: "trialing", started: T0 + 10 * D, trialEnd: T0 + 40 * D }), // trial, converts later
    sub({ status: "canceled", started: T0 + 2 * D, endedAt: T0 + 20 * D }), // churned Nov 21
    sub({ status: "past_due", started: T0 + 15 * D, monthly: 500 }),
  ];
  assert.deepEqual(liveMrr(subs), { mrr: 1500, paying: 2 });
  const w = subsInWindow(subs, T0 + 14 * D, T0 + 21 * D);
  assert.equal(w.newSubs, 1); // the past_due one
  assert.equal(w.churned, 1);
  assert.equal(w.churnedMrr, 1000);
  assert.deepEqual(mrrAt(subs, T0 + 5 * D), { mrr: 2000, paying: 2 });
  assert.deepEqual(mrrAt(subs, T0 + 30 * D), { mrr: 1500, paying: 2 });
});

test("windowActives: a week counts whole, longer windows their last 7 days, future cut off", () => {
  const act = {
    start: "2026-11-01",
    today: 38, // Dec 9
    users: [
      { a: [29], i: [], s: 0 }, // Nov 30
      { a: [], i: [35], s: 1 }, // Dec 6, through their AI
      { a: [20], i: [], s: 2 }, // Nov 21
      { a: [37], i: [37], s: 3 }, // Dec 8
    ],
  };
  assert.equal(windowActives(act, "2026-11-30", "2026-12-07"), 2); // last week
  assert.equal(windowActives(act, "2026-11-01", "2026-12-01"), 1); // November: Nov 24–30 only
  assert.equal(windowActives(act, "2026-12-07", "2026-12-14"), 1); // this week, days past today ignored
  assert.equal(windowActives(act, "2026-12-20", "2026-12-27"), 0); // the future
});
