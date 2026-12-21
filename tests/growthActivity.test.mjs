// Growth activity log (src/lib/growthActivityShared.ts): validation of what
// the admin and POST /api/activity-log accept, totals that don't double-count
// a day logged by hand AND by the daily review, and the summary lines.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  outreachTotals,
  activitySummaryLines,
  addDays,
  chicagoDay,
  cleanActivityBatch,
  cleanActivityInput,
  cleanActivityPatch,
  countedIds,
  dayBound,
  isYmd,
  summarizeActivity,
} from "../src/lib/growthActivityShared.ts";
import { activityTokenMatches } from "../src/lib/activityToken.ts";

const API = { sources: ["review", "api"], defaultSource: "review", today: "2026-12-09" };
const ADMIN = { sources: ["manual"], defaultSource: "manual", today: "2026-12-09" };

let seq = 0;
const row = (o) => ({ id: `r${++seq}`, day: "2026-12-08", person: "cole", channel: "instagram", kind: "dms_sent", count: 1, note: null, source: "manual", createdAt: null, updatedAt: null, ...o });

test("days: Chicago, validated, window bounds accept dates or instants", () => {
  assert.equal(isYmd("2026-12-08"), true);
  assert.equal(isYmd("2026-02-30"), false);
  assert.equal(isYmd("12/08/2026"), false);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-08", -7), "2026-03-01");
  // 03:00 UTC on Dec 9 is still Dec 8 in Chicago
  assert.equal(chicagoDay("2026-12-09T03:00:00Z"), "2026-12-08");
  assert.equal(dayBound("2026-12-02"), "2026-12-02");
  // analytics resolveWindow() hands Chicago-midnight instants
  assert.equal(dayBound("2026-12-02T06:00:00.000Z"), "2026-12-02");
  assert.equal(dayBound(null), null);
  assert.equal(dayBound("nope"), null);
});

test("a clean row: normalised person/channel/kind, default source and day", () => {
  const c = cleanActivityInput({ person: "  Shayan ", channel: "Instagram", kind: "dms_sent", count: "38" }, API);
  assert.deepEqual(c, { ok: true, value: { day: "2026-12-09", person: "shayan", channel: "instagram", kind: "dms_sent", audience: "unknown", count: 38, note: null, source: "review" } });
});

test("rejects bad rows with a reason", () => {
  const bad = [
    [{ person: "cole", channel: "myspace", kind: "posts", count: 1 }, /channel/],
    [{ person: "cole", channel: "x", kind: "likes", count: 1 }, /kind/],
    [{ person: "cole", channel: "x", kind: "posts", count: -1 }, /count/],
    [{ person: "cole", channel: "x", kind: "posts", count: 10001 }, /count/],
    [{ person: "cole", channel: "x", kind: "posts", count: 2.5 }, /count/],
    [{ person: "cole", channel: "x", kind: "posts" }, /count/],
    [{ channel: "x", kind: "posts", count: 1 }, /person/],
    [{ person: "<script>", channel: "x", kind: "posts", count: 1 }, /person/],
    [{ person: "cole", channel: "x", kind: "posts", count: 1, day: "2026-13-01" }, /day/],
    [{ person: "cole", channel: "x", kind: "posts", count: 1, note: 5 }, /note/],
    ["hello", /object/],
  ];
  for (const [input, re] of bad) {
    const c = cleanActivityInput(input, API);
    assert.equal(c.ok, false, JSON.stringify(input));
    assert.match(c.error, re);
  }
  assert.equal(cleanActivityInput({ person: "cole", channel: "x", kind: "posts", count: 0 }, API).ok, true);
  assert.equal(cleanActivityInput({ person: "cole", channel: "x", kind: "posts", count: 10000 }, API).ok, true);
});

test("each caller may only write its own sources", () => {
  const r = { person: "cole", channel: "x", kind: "posts", count: 1 };
  assert.equal(cleanActivityInput({ ...r, source: "manual" }, API).ok, false);
  assert.equal(cleanActivityInput({ ...r, source: "api" }, API).value.source, "api");
  assert.equal(cleanActivityInput({ ...r, source: "review" }, ADMIN).ok, false);
  assert.equal(cleanActivityInput(r, ADMIN).value.source, "manual");
});

test("notes are trimmed and capped", () => {
  const c = cleanActivityInput({ person: "cole", channel: "x", kind: "posts", count: 1, note: "  " + "a".repeat(400) }, API);
  assert.equal(c.value.note.length, 280);
  assert.equal(cleanActivityInput({ person: "cole", channel: "x", kind: "posts", count: 1, note: "   " }, API).value.note, null);
});

test("batches: one row, an array, or { rows }; errors name the row; duplicates collapse", () => {
  const r = { day: "2026-12-08", person: "cole", channel: "x", kind: "posts", count: 1 };
  assert.equal(cleanActivityBatch(r, API).value.length, 1);
  assert.equal(cleanActivityBatch([r, { ...r, kind: "replies" }], API).value.length, 2);
  assert.equal(cleanActivityBatch({ mode: "set", rows: [r] }, API).value.length, 1);
  const err = cleanActivityBatch([r, { ...r, count: "x" }], API);
  assert.equal(err.ok, false);
  assert.match(err.error, /^Row 2: count/);
  assert.equal(cleanActivityBatch([], API).ok, false);
  assert.equal(cleanActivityBatch(null, API).ok, false);
  assert.equal(cleanActivityBatch(Array(101).fill(r), API).ok, false);
  const dup = cleanActivityBatch([r, { ...r, count: 7 }], API);
  assert.deepEqual(dup.value.map((x) => x.count), [7]);
});

test("patches: only the fields sent, each validated", () => {
  assert.deepEqual(cleanActivityPatch({ count: 12, note: "" }), { ok: true, value: { count: 12, note: null } });
  assert.equal(cleanActivityPatch({ count: 20000 }).ok, false);
  assert.equal(cleanActivityPatch({ channel: "myspace" }).ok, false);
  assert.equal(cleanActivityPatch({}).ok, false);
  assert.deepEqual(cleanActivityPatch({ person: "Cole" }).value, { person: "cole" });
});

test("totals: by channel, kind and person; zero rows count nothing", () => {
  const rows = [
    row({ person: "shayan", count: 38 }),
    row({ person: "shayan", kind: "dm_replies", count: 9 }),
    row({ channel: "x", kind: "posts", count: 3, day: "2026-12-07" }),
    row({ channel: "x", kind: "replies", count: 0 }),
  ];
  const t = summarizeActivity(rows);
  assert.equal(t.total, 50);
  assert.deepEqual(t.byChannel, { instagram: 47, x: 3 });
  assert.deepEqual(t.byKind, { dms_sent: 38, dm_replies: 9, posts: 3 });
  assert.deepEqual(t.byPerson, { shayan: 47, cole: 3 });
  assert.equal(t.days, 2);
});

test("the same day logged by hand and by the review counts once (the larger)", () => {
  const manual = row({ count: 30, source: "manual" });
  const review = row({ count: 38, source: "review" });
  const other = row({ count: 5, person: "shayan", source: "review" });
  const ids = countedIds([manual, review, other]);
  assert.deepEqual([...ids].sort(), [review.id, other.id].sort());
  assert.equal(summarizeActivity([manual, review, other]).total, 43);
  // a tie keeps the hand-logged row
  const m2 = row({ count: 10, day: "2026-12-01" });
  const r2 = row({ count: 10, day: "2026-12-01", source: "review" });
  assert.deepEqual([...countedIds([r2, m2])], [m2.id]);
});

test("summary lines read like an update", () => {
  const t = summarizeActivity([
    row({ person: "shayan", count: 38 }),
    row({ person: "shayan", kind: "dm_replies", count: 9 }),
    row({ channel: "x", kind: "posts", count: 3 }),
    row({ channel: "x", kind: "posts", count: 1, person: "shayan" }),
    row({ channel: "x", kind: "replies", count: 1 }),
    row({ channel: "email", kind: "dms_sent", count: 4 }),
    row({ channel: "other", kind: "comments", count: 2 }),
  ]);
  assert.deepEqual(activitySummaryLines(t), [
    "38 Instagram DMs sent (Shayan), 9 replies",
    "4 X posts (Cole 3, Shayan 1)",
    "1 X reply (Cole)",
    "4 emails sent (Cole)",
    "2 comments elsewhere (Cole)",
  ]);
});

test("replies without DMs sent get their own line; empty totals give no lines", () => {
  const t = summarizeActivity([row({ kind: "dm_replies", count: 1 })]);
  assert.deepEqual(activitySummaryLines(t), ["1 Instagram DM reply (Cole)"]);
  assert.deepEqual(activitySummaryLines(summarizeActivity([])), []);
});

test("token: exact match only, and nobody gets in without one configured", () => {
  assert.equal(activityTokenMatches("Bearer s3cret-token", "s3cret-token"), true);
  assert.equal(activityTokenMatches("bearer s3cret-token", "s3cret-token"), true);
  assert.equal(activityTokenMatches("Bearer s3cret-tokeN", "s3cret-token"), false);
  assert.equal(activityTokenMatches("Bearer s3cret", "s3cret-token"), false);
  assert.equal(activityTokenMatches(null, "s3cret-token"), false);
  assert.equal(activityTokenMatches("Bearer ", undefined), false);
  assert.equal(activityTokenMatches("Bearer ", ""), false);
});

test("outreach: cold/warm on DMs, replies and signups; other kinds stay unknown", () => {
  const cold = cleanActivityInput({ person: "cole", channel: "linkedin", kind: "dms_sent", audience: "Cold", count: 20 }, API);
  assert.equal(cold.ok && cold.value.audience, "cold");
  const post = cleanActivityInput({ person: "cole", channel: "x", kind: "posts", audience: "warm", count: 1 }, API);
  assert.equal(post.ok && post.value.audience, "unknown");
  const bad = cleanActivityInput({ person: "cole", channel: "x", kind: "dms_sent", audience: "lukewarm", count: 1 }, API);
  assert.equal(bad.ok, false);
});

test("outreach totals: sent, replies, signups split cold / warm and by channel", () => {
  const row = (id, channel, kind, audience, count, source = "review") => ({ id, day: "2026-12-20", person: "cole", channel, kind, audience, count, note: null, source, createdAt: null, updatedAt: null });
  const t = outreachTotals([
    row("1", "linkedin", "dms_sent", "cold", 20),
    row("2", "linkedin", "dm_replies", "cold", 3),
    row("3", "linkedin", "signups", "cold", 1),
    row("4", "instagram", "dms_sent", "warm", 5),
    row("5", "instagram", "dm_replies", "warm", 4),
    row("6", "instagram", "dms_sent", "warm", 3, "manual"), // same key, smaller: not counted twice
    row("7", "x", "posts", "unknown", 2),
  ]);
  assert.deepEqual(t.cold, { sent: 20, replies: 3, signups: 1 });
  assert.deepEqual(t.warm, { sent: 5, replies: 4, signups: 0 });
  assert.deepEqual(t.byChannel.linkedin.cold, { sent: 20, replies: 3, signups: 1 });
  assert.equal(t.byChannel.x, undefined);
});
