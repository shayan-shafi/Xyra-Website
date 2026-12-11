// Founders' daily + weekly digests (src/lib/digestEmail.ts), the shared email
// blocks (src/lib/emailKit.ts) and the "what we shipped" list the investor
// email and the weekly digest share (src/lib/shippedList.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDailyDigest, buildWeeklyDigest, dailyWindows, DAILY_KPIS, dayLabel, SNAPSHOT_URL, NEW_ACCOUNTS_MAX } from "../src/lib/digestEmail.ts";
import { dedupeShipped, defaultShippedIds, isUntitled, shippedTitles, similarTitles, EMAIL_SHIPPED_MAX } from "../src/lib/shippedList.ts";
import { tileGrid, miniColumns, esc } from "../src/lib/emailKit.ts";
import { emptyKpis, kpiRows, EMAIL_KPIS } from "../src/lib/kpiDefs.ts";
import { buildInvestorEmailHtml, buildInvestorEmailText } from "../src/lib/investorEmail.ts";

// Wednesday Dec 9 2026, noon in Chicago.
const NOW = Date.parse("2026-12-09T18:00:00Z");

function snap({ fromDay, toDay, prevFrom, prevTo, label, prevLabel, fill = true }) {
  const kpis = emptyKpis();
  if (fill) {
    const set = (k, value, prev) => (kpis[k] = { value, prev });
    set("visitors", 268, 231);
    set("startPressed", 44, 47);
    set("accounts", 9, 6);
    set("conversion", 7 / 268, 4 / 231);
    set("activated", 4, 4);
    set("weeklyActives", 143, 131);
    set("paying", 38, 35);
    set("mrr", 38_000, 35_000);
    set("newSubs", 4, 3);
    set("canceledSubs", 1, 2);
    set("codeSignups", 2, 1);
  }
  const w = (f, t, l) => ({ fromIso: `${f}T06:00:00.000Z`, toIso: `${t}T06:00:00.000Z`, fromDay: f, toDay: t, label: l });
  return { generatedAt: NOW, window: w(fromDay, toDay, label), prevWindow: w(prevFrom, prevTo, prevLabel), kpis, sources: { site: fill, app: fill, stripe: fill }, currency: "usd", notes: [] };
}

const dailySnap = (fill = true) => snap({ fromDay: "2026-12-08", toDay: "2026-12-09", prevFrom: "2026-12-01", prevTo: "2026-12-02", label: "Dec 8", prevLabel: "Dec 1", fill });
const weeklySnap = (fill = true) => snap({ fromDay: "2026-11-30", toDay: "2026-12-07", prevFrom: "2026-11-23", prevTo: "2026-11-30", label: "Nov 30 – Dec 6", prevLabel: "Nov 23 – Nov 29", fill });

const days = ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08"].map((day, i) => ({ day, visitors: 200 + i, accounts: i }));

// ── windows ─────────────────────────────────────────────────────────────────

test("daily window: yesterday in Chicago vs the same weekday a week before", () => {
  const w = dailyWindows(NOW);
  assert.equal(w.day, "2026-12-08");
  assert.deepEqual(w.cur, { fromDay: "2026-12-08", toDay: "2026-12-09" });
  assert.deepEqual(w.prev, { fromDay: "2026-12-01", toDay: "2026-12-02" });
  assert.deepEqual(w.series, { fromDay: "2026-12-02", toDay: "2026-12-09" });
  // 11:00 UTC (the cron) on Dec 9 is 5am in Chicago: still Dec 9 there.
  assert.equal(dailyWindows(Date.parse("2026-12-09T11:00:00Z")).day, "2026-12-08");
  // 03:00 UTC Dec 9 is still Dec 8 in Chicago.
  assert.equal(dailyWindows(Date.parse("2026-12-09T03:00:00Z")).day, "2026-12-07");
  assert.equal(dayLabel("2026-12-08"), "Tue, Dec 8");
});

// ── daily ───────────────────────────────────────────────────────────────────

test("daily digest: the five KPIs with deltas vs last week's same day, 7 days, new accounts, snapshot link", () => {
  const d = buildDailyDigest({ snapshot: dailySnap(), days, newAccounts: [{ name: "Maya Chen", email: "maya@example.com", ai: true }, { name: null, email: "j@example.com", ai: false }] });
  assert.equal(d.subject, "xyra daily · Tue, Dec 8 · 268 visitors, 9 accounts");
  for (const label of ["Site visitors", "Pressed Start", "Accounts created", "Visit → account", "Activated"]) {
    assert.ok(d.html.includes(esc(label)), label);
    assert.ok(d.text.includes(label), label);
  }
  assert.equal(DAILY_KPIS.length, 5);
  assert.ok(d.html.includes("+37 (+16%)")); // visitors 268 vs 231
  assert.ok(d.html.includes("last Tue: 231"));
  assert.ok(d.html.includes("same weekday last week"));
  assert.ok(d.html.includes("Last 7 days"));
  assert.ok(d.html.includes("maya@example.com") && d.html.includes("Maya Chen · maya@example.com · connected an AI"));
  assert.ok(d.html.includes(SNAPSHOT_URL));
  assert.ok(d.text.includes(`Snapshot: ${SNAPSHOT_URL}`));
  assert.ok(d.text.includes("NEW ACCOUNTS YESTERDAY (2)"));
  // Nothing beyond the brief: no shipped / did sections in the daily.
  assert.ok(!/shipped/i.test(d.html) && !/what we did/i.test(d.html));
});

test("daily digest: unreachable sources read — (never 0), and the new-accounts list is left out", () => {
  const d = buildDailyDigest({ snapshot: dailySnap(false), days: days.map((x) => ({ ...x, visitors: null, accounts: null })), newAccounts: null });
  assert.ok(d.subject.includes("— visitors, — accounts"));
  assert.ok(d.html.includes(esc("source isn't reachable")) && d.text.includes("source isn't reachable"));
  assert.ok(!d.html.includes("New accounts yesterday"));
  assert.ok(!d.html.includes("Last 7 days")); // no data → no columns
  assert.ok(!/>0</.test(d.html));
});

test("daily digest: long account lists are capped with +N more", () => {
  const many = Array.from({ length: NEW_ACCOUNTS_MAX + 3 }, (_, i) => ({ name: null, email: `p${i}@example.com`, ai: false }));
  const d = buildDailyDigest({ snapshot: dailySnap(), days, newAccounts: many });
  assert.ok(d.html.includes("+3 more") && d.text.includes("+3 more"));
  assert.ok(!d.html.includes(`p${NEW_ACCOUNTS_MAX}@example.com`));
});

test("digest html is email-safe: no scripts, stylesheets, classes or images; names escaped", () => {
  const d = buildDailyDigest({ snapshot: dailySnap(), days, newAccounts: [{ name: "<b>x</b>", email: "a@example.com", ai: false }] });
  const w = buildWeeklyDigest({ snapshot: weeklySnap(), weeks: [], shipped: [], activity: [] });
  for (const html of [d.html, w.html]) {
    assert.ok(!/<script|<link|<style|class=|<img/i.test(html));
    assert.ok(html.includes('name="viewport"'));
  }
  assert.ok(d.html.includes("&lt;b&gt;x&lt;/b&gt;") && !d.html.includes("<b>x</b>"));
});

// ── weekly ──────────────────────────────────────────────────────────────────

const weeks = Array.from({ length: 12 }, (_, i) => ({ weekStart: `w${i}`, label: `W${i}`, partial: false, visitors: 900 + i * 50, accounts: 20 + i, activated: 8, weeklyActives: 100, mrr: 30_000 }));

test("weekly digest: all KPIs with week-over-week deltas, two 12-week charts, shipped, did, link", () => {
  const shipped = [
    { id: 1, kind: "web", at: "2026-12-03T18:00:00Z", headline: "Boards you can share with a link", items: ["a", "b"] },
    { id: 2, kind: "database", at: "2026-12-03T17:00:00Z", headline: "Share boards with a link (tables)", items: [] },
  ];
  const w = buildWeeklyDigest({ snapshot: weeklySnap(), weeks, shipped, activity: [{ text: "38 Instagram DMs sent (Shayan), 9 replies" }] });
  assert.equal(w.subject, "xyra weekly · Nov 30 – Dec 6 · 9 accounts (+3) · $380 MRR");
  for (const r of kpiRows(weeklySnap(), EMAIL_KPIS)) {
    assert.ok(w.html.includes(esc(r.label)), r.label);
    assert.ok(w.text.includes(r.label), r.label);
  }
  assert.ok(w.html.includes("MRR") && w.html.includes("+$30 (+9%)"));
  assert.ok(w.html.includes("Visitors per week, last 12 weeks") && w.html.includes("Accounts per week, last 12 weeks"));
  assert.ok(w.text.includes("VISITORS PER WEEK, LAST 12 WEEKS"));
  // Same feature twice on the same day → listed once, title only.
  assert.ok(w.html.includes("Boards you can share with a link"));
  assert.ok(!w.html.includes("(tables)"));
  assert.ok(!w.html.includes(">a</li>"));
  assert.ok(w.html.includes("38 Instagram DMs sent (Shayan), 9 replies"));
  assert.ok(w.html.includes(SNAPSHOT_URL));
});

test("weekly digest: missing sources say so instead of inventing numbers", () => {
  const w = buildWeeklyDigest({ snapshot: weeklySnap(false), weeks: weeks.map((p) => ({ ...p, visitors: null, accounts: null })), shipped: null, activity: [] });
  assert.ok(w.subject.includes("— accounts") && w.subject.includes("— MRR"));
  assert.ok(!w.html.includes("Week over week"));
  assert.ok(w.html.includes(esc("changelog isn't readable")));
  assert.ok(w.html.includes("Nothing logged"));
  assert.ok(w.text.includes("WHAT WE SHIPPED") && w.text.includes("WHAT WE DID"));
});

// ── email blocks ────────────────────────────────────────────────────────────

test("tileGrid splits rows; miniColumns highlights the last day", () => {
  const t = (label) => ({ label, value: "1", delta: null, tone: "neutral" });
  const html = tileGrid([t("a"), t("b"), t("c"), t("d"), t("e")], 3);
  assert.equal((html.match(/width="33%"/g) || []).length, 3);
  assert.equal((html.match(/width="50%"/g) || []).length, 2);
  const cols = miniColumns("x", [{ label: "Mon", value: 1, display: "1" }, { label: "Tue", value: 4, display: "4", highlight: true }]);
  assert.ok(cols.includes('height="44"'));
});

// ── what we shipped ─────────────────────────────────────────────────────────

const rel = (id, kind, at, headline, items = []) => ({ id, kind, at, headline, items });

test("untitled releases are dropped", () => {
  assert.ok(isUntitled("Release") && isUntitled(" release ") && isUntitled("") && isUntitled(null));
  assert.ok(!isUntitled("Release notes page"));
});

test("similar titles: overlapping content words, not just any shared word", () => {
  assert.ok(similarTitles("Brain gets pages", "Brain pages (database)"));
  assert.ok(similarTitles("QUWA quiz flow", "QUWA quiz flow: fixes"));
  assert.ok(similarTitles("Faster memory search", "Memory search is faster for connected AIs"));
  assert.ok(!similarTitles("Faster memory search", "Memory export to CSV"));
  assert.ok(!similarTitles("New home screen widget", "Boards you can share"));
});

test("dedupeShipped collapses same-day repeats, keeps the clearest, keeps order", () => {
  const list = [
    rel(10, "functions", "2026-12-04T20:00:00Z", "Brain gets pages: functions"),
    rel(9, "database", "2026-12-04T19:00:00Z", "Brain gets pages (tables)"),
    rel(8, "web", "2026-12-04T18:00:00Z", "Brain gets pages", ["Pages in the brain", "Fixed: x"]),
    rel(7, "web", "2026-12-04T17:00:00Z", "Brain gets pages, polish", []),
    rel(6, "web", "2026-12-03T18:00:00Z", "Brain gets pages"), // a different day: kept
    rel(5, "phone", "2026-12-03T17:00:00Z", "Release"),
    rel(4, "web", "2026-12-03T16:00:00Z", "Calendar sync for Outlook"),
  ];
  const out = dedupeShipped(list).map((e) => e.id);
  assert.deepEqual(out, [8, 6, 4]);
});

test("same title on the same Chicago day, different UTC days, still collapses", () => {
  // 03:00 UTC Dec 5 = 9pm Dec 4 in Chicago.
  const out = dedupeShipped([rel(2, "database", "2026-12-05T03:00:00Z", "QUWA onboarding"), rel(1, "web", "2026-12-04T18:00:00Z", "QUWA onboarding")]);
  assert.deepEqual(out.map((e) => e.id), [1]);
});

test("defaultShippedIds: product releases only (no website/admin), titled, one per feature", () => {
  const list = [
    rel(4, "website", "2026-12-04T20:00:00Z", "Admin snapshot page"),
    rel(3, "database", "2026-12-04T19:00:00Z", "Shared boards (tables)"),
    rel(2, "web", "2026-12-04T18:00:00Z", "Shared boards", ["a"]),
    rel(1, "phone", "2026-12-02T18:00:00Z", "Release"),
  ];
  assert.deepEqual(defaultShippedIds(list), [2]);
  assert.deepEqual(defaultShippedIds(null), []);
});

test("shippedTitles caps at 8 with +N more", () => {
  const list = Array.from({ length: 11 }, (_, i) => rel(i, "web", `2026-11-${String(10 + i).padStart(2, "0")}T18:00:00Z`, `Feature number ${i} alpha${i}`));
  const { titles, more } = shippedTitles(list);
  assert.equal(EMAIL_SHIPPED_MAX, 8);
  assert.equal(titles.length, 8);
  assert.equal(more, 3);
  assert.deepEqual(shippedTitles([]), { titles: [], more: 0 });
});

test("investor email: titles only and a +N more line", () => {
  const input = {
    subject: "s",
    intro: "hi",
    signoff: "cole",
    periodLabel: "Dec 1 – Dec 7",
    prevLabel: "Nov 24 – Nov 30",
    kpis: [],
    chart: null,
    shipped: [{ headline: "Shared boards" }],
    shippedMore: 4,
  };
  const html = buildInvestorEmailHtml(input);
  const text = buildInvestorEmailText(input);
  assert.ok(html.includes("Shared boards") && html.includes("+4 more"));
  assert.ok(text.includes("- Shared boards\n+4 more"));
  assert.ok(!html.includes("<ul style=\"margin:4px 0 0 0")); // no sub-bullets
});

test("dedupe: a docs link on any same-day release of one feature rides the one that's kept", () => {
  const web = { id: 1, kind: "web", at: "2026-12-11T18:00:00Z", headline: "outside AIs can now edit your boards", items: ["a", "b", "c"], docs: "use-your-own-ai" };
  const fn = { id: 2, kind: "functions", at: "2026-12-11T17:00:00Z", headline: "outside AIs can now edit your boards", items: ["a"] };
  const other = { id: 3, kind: "web", at: "2026-12-10T18:00:00Z", headline: "username settings on the laptop", items: [] };
  const out = dedupeShipped([fn, web, other]);
  assert.equal(out.length, 2);
  assert.equal(out.find((s) => s.headline.startsWith("outside")).docs, "use-your-own-ai");
  assert.equal(out.find((s) => s.id === 3).docs, undefined);
  // An entry with its own link keeps it.
  assert.equal(dedupeShipped([{ ...fn, docs: "reference/mcp" }, web])[0].docs !== undefined, true);
});
