// Hidden people are in no admin number (src/lib/teamAccounts.ts, "Hidden
// people, everywhere"): widening the hidden list to user ids, emails, site
// visitor ids and handoff tokens, and dropping rows on either side.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  NO_HIDDEN,
  dropHidden,
  hidesNobody,
  isExcluded,
  isHidden,
  isHiddenVisitor,
  widenHidden,
  withHandoffVisitors,
} from "../src/lib/teamAccounts.ts";
import { codeCounts, summarize, staleCodes } from "../src/app/admin/codes/stats.ts";

const VID = "11111111-2222-4333-8444-555555555555";
const accounts = [
  { id: "u-hidden-by-email", email: "Promo.Tester@Gmail.com", user_metadata: { signup_attribution: { ft_vid: VID.toUpperCase(), h: "tok-1" } } },
  { id: "u-hidden-by-id", email: "other@mail.com", user_metadata: {} },
  { id: "u-real", email: "real@mail.com", user_metadata: { signup_attribution: { ft_vid: "99999999-2222-4333-8444-555555555555" } } },
];
const hiddenList = { emails: new Set(["promo.tester@gmail.com"]), userIds: new Set(["u-hidden-by-id"]) };

test("nobody hidden: nothing changes and nothing is widened", () => {
  assert.equal(hidesNobody(NO_HIDDEN), true);
  assert.equal(hidesNobody(null), true);
  const s = widenHidden(NO_HIDDEN, accounts);
  assert.equal(s.userIds.size + s.emails.size + s.visitorIds.size, 0);
  const rows = [{ user_id: "u-real" }];
  assert.deepEqual(dropHidden(rows, s, (r) => ({ userId: r.user_id })), rows);
});

test("widening joins email-hidden people to their user id, and id-hidden people to their email", () => {
  const s = widenHidden(hiddenList, accounts);
  assert.ok(s.userIds.has("u-hidden-by-email"));
  assert.ok(s.emails.has("other@mail.com"));
  assert.ok(!s.userIds.has("u-real"));
  assert.ok(!s.emails.has("real@mail.com"));
  // A table with only a user id (promo_redemptions) now matches the email-hidden person.
  assert.equal(isHidden(null, s, "u-hidden-by-email"), true);
  // A table with only an email (Stripe, waitlist) matches the id-hidden person.
  assert.equal(isHidden("OTHER@mail.com", s), true);
  assert.equal(isHidden("real@mail.com", s, "u-real"), false);
  // The original list is not mutated.
  assert.equal(hiddenList.userIds.has("u-hidden-by-email"), false);
});

test("widening picks up site visitor ids and handoff tokens from sign-up attribution", () => {
  const s = widenHidden(hiddenList, accounts);
  assert.equal(isHiddenVisitor(s, VID), true);
  assert.equal(isHiddenVisitor(s, VID.toUpperCase()), true);
  assert.equal(isHiddenVisitor(s, "99999999-2222-4333-8444-555555555555"), false);
  assert.equal(isHiddenVisitor(s, null), false);
  assert.ok(s.handoffTokens.has("tok-1"));
});

test("handoff rows add the visitor ids of hidden people (by email before claim, by token after)", () => {
  const s = withHandoffVisitors(widenHidden(hiddenList, accounts), [
    { email: "other@mail.com", token: "tok-9", visitor_id: "aaaaaaaa-0000-4000-8000-000000000001" }, // unclaimed, id-hidden person's email
    { email: null, token: "tok-1", visitor_id: "aaaaaaaa-0000-4000-8000-000000000002" }, // claimed (email erased), token from attribution
    { email: "real@mail.com", token: "tok-3", visitor_id: "aaaaaaaa-0000-4000-8000-000000000003" },
  ]);
  assert.equal(isHiddenVisitor(s, "aaaaaaaa-0000-4000-8000-000000000001"), true);
  assert.equal(isHiddenVisitor(s, "aaaaaaaa-0000-4000-8000-000000000002"), true);
  assert.equal(isHiddenVisitor(s, "aaaaaaaa-0000-4000-8000-000000000003"), false);
});

test("dropHidden removes rows by user id or email, whichever the table has", () => {
  const s = widenHidden(hiddenList, accounts);
  const redemptions = [
    { user_id: "u-hidden-by-email", code: "FRIEND" },
    { user_id: "u-hidden-by-id", code: "FRIEND" },
    { user_id: "u-real", code: "FRIEND" },
  ];
  assert.deepEqual(dropHidden(redemptions, s, (r) => ({ userId: r.user_id })).map((r) => r.user_id), ["u-real"]);
  const stripe = [{ email: "promo.tester@gmail.com" }, { email: "real@mail.com" }, { email: null }];
  assert.equal(dropHidden(stripe, s, (r) => ({ email: r.email })).length, 2);
});

test("a referral is dropped when the inviter OR the invitee is hidden", () => {
  const s = widenHidden(hiddenList, accounts);
  const joins = [
    { inviter_id: "u-real", invitee_id: "u-hidden-by-email" },
    { inviter_id: "u-hidden-by-id", invitee_id: "u-real" },
    { inviter_id: "u-real", invitee_id: "u-other" },
    { inviter_id: null, invitee_id: "u-other2" },
  ];
  const kept = joins.filter((r) => !isHidden(null, s, r.invitee_id) && !isHidden(null, s, r.inviter_id));
  assert.deepEqual(kept.map((r) => r.invitee_id), ["u-other", "u-other2"]);
});

test("isExcluded still covers team, test and hidden", () => {
  const s = widenHidden(hiddenList, accounts);
  assert.equal(isExcluded("x@xyraconsult.com", s), true);
  assert.equal(isExcluded("qa+test@mail.com", s), true);
  assert.equal(isExcluded(null, s, "u-hidden-by-email"), true);
  assert.equal(isExcluded("real@mail.com", s, "u-real"), false);
});

test("codes: dropped hidden redemptions leave every count, the cap check keeps the raw number", () => {
  const W = { start: Date.UTC(2026, 10, 1), end: Date.UTC(2026, 11, 31) };
  const code = {
    code: "FRIEND",
    label: "",
    bonus: 50,
    maxUses: 1,
    active: true,
    club: false,
    sponsor: false,
    createdAt: "2026-10-01T00:00:00Z",
    video: null,
    uses: 0, // the hidden tester's redemption was dropped in data.ts
    capUsed: 1,
    redemptions: [],
    lastUsedAt: null,
  };
  assert.deepEqual(codeCounts(code, W), { uses: 0, signups: 0 });
  assert.equal(summarize([code], W).uses, 0);
  assert.equal(staleCodes([code], Date.UTC(2026, 11, 3)).length, 1);
});
