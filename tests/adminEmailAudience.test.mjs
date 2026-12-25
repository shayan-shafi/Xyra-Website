// The one exclusion rule (src/lib/teamAccounts.ts) and Email Ops audiences +
// send history (src/app/admin/growth/email/audiences.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { isExcluded, isHidden, NO_HIDDEN } from "../src/lib/teamAccounts.ts";
import { buildAudience, lastEmailedByEmail, parseSkipDays, runIndex, DEFAULT_SKIP_DAYS } from "../src/app/admin/growth/email/audiences.ts";

const D = 86_400_000;
const NOW = Date.UTC(2026, 11, 3, 12);
const iso = (daysAgo) => new Date(NOW - daysAgo * D).toISOString();
const hidden = { emails: new Set(["fake@gmail.com"]), userIds: new Set(["u-hidden"]) };
const valid = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

test("isExcluded: team and test by address, hidden by email or user id", () => {
  assert.ok(isExcluded("me@xyraconsult.com"));
  assert.ok(isExcluded("qa+test1@gmail.com", NO_HIDDEN));
  assert.ok(isExcluded("Shayan+demo@gmail.com"));
  assert.ok(isExcluded(" FAKE@gmail.com ", hidden), "hidden list is matched case- and space-insensitively");
  assert.ok(isExcluded("renamed@gmail.com", hidden, "u-hidden"), "hidden by user id even if the email changed");
  assert.ok(!isExcluded("maya@gmail.com", hidden, "u-1"));
  assert.ok(!isExcluded("maya@gmail.com"));
  assert.ok(!isExcluded(null, hidden));
  assert.ok(!isExcluded("fake@gmail.com", null), "no hidden list = address rule only");
});

test("isHidden is only the by-hand part", () => {
  assert.ok(isHidden("fake@gmail.com", hidden));
  assert.ok(!isHidden("me@xyraconsult.com", hidden));
  assert.ok(!isHidden("fake@gmail.com", undefined));
});

const runs = [
  { id: 1, campaignKey: "push", templateId: "t", subject: "Want to try Xyra?", count: 3, at: iso(70) },
  { id: 2, campaignKey: "news-1", templateId: "n", subject: "Newsletter 1", count: 2, at: iso(10) },
  { id: 3, campaignKey: "news-2", templateId: "n", subject: "Newsletter 2", count: 1, at: iso(3) },
];
const row = (email, runId, campaignKey, status, daysAgo) => ({ email, runId, campaignKey, templateId: null, status, at: daysAgo == null ? null : iso(daysAgo) });

test("lastEmailedByEmail: newest delivered send per person, pending ignored, run fallback by key", () => {
  const rows = [
    row("a@gmail.com", 1, "push", "sent", 70),
    row("a@gmail.com", 2, "news-1", "sent", 10),
    row("b@gmail.com", 1, "push", "sent", 70),
    row("b@gmail.com", 3, "news-2", "pending", 3),
    row("C@gmail.com", null, "news-2", "sent", null), // old row: no run id, no timestamp
  ];
  const m = lastEmailedByEmail(rows, runs);
  assert.deepEqual(m.get("a@gmail.com"), { subject: "Newsletter 1", campaignKey: "news-1", at: iso(10) });
  assert.equal(m.get("b@gmail.com").subject, "Want to try Xyra?");
  assert.equal(m.get("c@gmail.com").subject, "Newsletter 2");
  assert.equal(m.get("c@gmail.com").at, iso(3));
  assert.equal(runIndex(runs)({ runId: 99, campaignKey: "nope" }), null);
});

const accounts = [
  { email: "has-account@gmail.com", name: "Acc", userId: "u-1" },
  { email: "me@xyraconsult.com", name: "Team", userId: "u-2" },
  { email: "Ghost@gmail.com", name: "Hidden acct", userId: "u-hidden" },
];
const waitlist = [
  { email: "has-account@gmail.com", name: "Acc" }, // made an account: out
  { email: "new@gmail.com", name: "New" },
  { email: "NEW@gmail.com", name: "Dup" }, // duplicate row
  { email: "recent@gmail.com", name: "Recent" },
  { email: "old@gmail.com", name: "Old" },
  { email: "fake@gmail.com", name: "Hidden" },
  { email: "test123@gmail.com", name: null },
  { email: "broken@gmail", name: null },
];
const lastSent = new Map([
  ["recent@gmail.com", { at: iso(5) }],
  ["old@gmail.com", { at: iso(40) }],
]);
const base = { optedOut: new Set(), accounts, waitlist, excluded: (e, id) => isExcluded(e, hidden, id), valid, lastSent, now: NOW };

test("audience: waitlist, never made an account, skip emailed in the last 14 days", () => {
  const r = buildAudience({ ...base, key: "waitlist-no-account", skipDays: 14 });
  assert.deepEqual(r.members.map((m) => m.email), ["new@gmail.com", "old@gmail.com"]);
  assert.equal(r.members[0].name, "New", "first row for an address wins");
  assert.deepEqual(r.counts, { base: 6, excluded: 2, optedOut: 0, recent: 1, invalid: 1, members: 2 });
});

test("audience: skipDays 0 keeps recently emailed people; a longer window drops more", () => {
  assert.deepEqual(buildAudience({ ...base, key: "waitlist-no-account", skipDays: 0 }).members.map((m) => m.email), ["new@gmail.com", "recent@gmail.com", "old@gmail.com"]);
  assert.deepEqual(buildAudience({ ...base, key: "waitlist-no-account", skipDays: 60 }).members.map((m) => m.email), ["new@gmail.com"]);
});

test("audience: accounts leave out team, test and hidden (by user id too)", () => {
  const r = buildAudience({ ...base, key: "accounts", skipDays: null });
  assert.deepEqual(r.members, [{ email: "has-account@gmail.com", name: "Acc" }]);
  assert.equal(r.counts.excluded, 2);
});

test("audience: people who opted out are never loaded, even with skipDays 0", () => {
  const r = buildAudience({ ...base, optedOut: new Set(["new@gmail.com"]), key: "waitlist-no-account", skipDays: 0 });
  assert.deepEqual(r.members.map((m) => m.email), ["recent@gmail.com", "old@gmail.com"]);
  assert.equal(r.counts.optedOut, 1);
});

test("parseSkipDays clamps and defaults", () => {
  assert.equal(parseSkipDays("14"), 14);
  assert.equal(parseSkipDays(""), DEFAULT_SKIP_DAYS);
  assert.equal(parseSkipDays(null), DEFAULT_SKIP_DAYS);
  assert.equal(parseSkipDays("0"), 0);
  assert.equal(parseSkipDays("-3"), 0);
  assert.equal(parseSkipDays("9999"), 365);
  assert.equal(parseSkipDays("7.9"), 7);
});
