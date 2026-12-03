// Codes tab: code suggestion + validation against the app's rules, the pinned
// comment, tracking links, and the counting (codes/codeRules.ts, codes/stats.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CODE_RE,
  appLinePreview,
  checkCode,
  cleanBonus,
  cleanMaxUses,
  cleanVideoSlug,
  commentLine,
  inviteLink,
  looksLikeInviteCode,
  normalizeCode,
  suggestCode,
  trackingLinks,
} from "../src/app/admin/codes/codeRules.ts";
import { codeCounts, newestFirst, staleCodes, summarize } from "../src/app/admin/codes/stats.ts";

test("suggests a code from a video slug", () => {
  assert.equal(suggestCode("switched-to-claude-lost-nothing", 50), "SWITCHED50");
  assert.equal(suggestCode("switched-to-claude-lost-nothing", 100), "SWITCHED100");
  assert.equal(suggestCode("I Switched to Claude, lost nothing", 50), "SWITCHED50");
  assert.equal(suggestCode("how-i-remember-everything", 50), "REMEMBER50");
  assert.equal(suggestCode("", 50), "");
  assert.equal(suggestCode("--", 50), "");
});

test("suggestions always pass the app's check", () => {
  for (const s of ["a", "ai", "the-the", "x", "supercalifragilisticexpialidocious", "brain-dump-2", "my-ai"]) {
    for (const b of [1, 7, 50, 100, 500]) {
      const c = suggestCode(s, b);
      assert.ok(CODE_RE.test(c), `${s}/${b} → ${c}`);
      assert.ok(checkCode(c).ok, `${s}/${b} → ${c}`);
    }
  }
});

test("a suggestion skips taken codes", () => {
  assert.equal(suggestCode("switched-to-claude", 50, ["switched50"]), "SWITCHEDCLAUDE50");
  const c = suggestCode("switched-to-claude", 50, ["SWITCHED50", "SWITCHEDCLAUDE50"]);
  assert.ok(c && !["SWITCHED50", "SWITCHEDCLAUDE50"].includes(c) && checkCode(c).ok, c);
});

test("a suggestion never has the shape of a personal invite code", () => {
  // CHAT + 75 = CHAT75: 6 characters, all in the invite alphabet.
  const c = suggestCode("chat", 75);
  assert.ok(!looksLikeInviteCode(c), c);
  assert.ok(checkCode(c).ok, c);
});

test("checkCode matches the app's promo_codes rule", () => {
  assert.deepEqual(checkCode(" friend week "), { ok: true, code: "FRIENDWEEK" });
  assert.equal(normalizeCode("quwa-labs!"), "QUWALABS");
  assert.equal(checkCode("abc").ok, false);
  assert.equal(checkCode("A".repeat(17)).ok, false);
  assert.equal(checkCode("").ok, false);
  assert.equal(checkCode("A".repeat(16)).ok, true);
  assert.equal(checkCode("quwa", ["QUWA"]).ok, false);
  assert.match(checkCode("quwa", ["QUWA"]).error, /taken/);
});

test("checkCode refuses invite-shaped codes, allows 0/1/O/I ones", () => {
  assert.equal(looksLikeInviteCode("ABCDEF"), true);
  assert.equal(checkCode("ABCDEF").ok, false);
  assert.equal(checkCode("chat75").ok, false);
  assert.equal(checkCode("BRAIN5").ok, true); // I is never in an invite code
  assert.equal(checkCode("LOST50").ok, true); // O and 0 never appear in invite codes
  assert.equal(checkCode("ABCDEFG").ok, true);
  assert.equal(checkCode("ABCDE").ok, true);
});

test("bonus and max uses", () => {
  assert.equal(cleanBonus(50), 50);
  assert.equal(cleanBonus("100"), 100);
  assert.equal(cleanBonus(""), null);
  assert.equal(cleanBonus(0), null);
  assert.equal(cleanBonus(501), null);
  assert.equal(cleanBonus(12.5), null);
  assert.equal(cleanMaxUses(""), null);
  assert.equal(cleanMaxUses("200"), 200);
  assert.equal(cleanMaxUses("0"), undefined);
  assert.equal(cleanMaxUses("x"), undefined);
});

test("the pinned comment line", () => {
  assert.equal(commentLine("SWITCHED50", 50), "50 extra free memories: go to xyra.dev/invite/SWITCHED50 (or use code SWITCHED50)");
  assert.equal(commentLine("BIG100", 100), "100 extra free memories: go to xyra.dev/invite/BIG100 (or use code BIG100)");
  assert.equal(inviteLink("BIG100"), "xyra.dev/invite/BIG100");
});

test("video slugs and tracking links follow /go/ rules", () => {
  assert.equal(cleanVideoSlug("Switched to Claude, lost nothing!"), "switched-to-claude-lost-nothing");
  assert.equal(cleanVideoSlug("--a--b--"), "a-b");
  assert.equal(cleanVideoSlug("x".repeat(80)).length, 64);
  assert.deepEqual(trackingLinks("switched-to-claude-lost-nothing"), {
    ig: "xyra.dev/go/ig/switched-to-claude-lost-nothing",
    x: "xyra.dev/go/x/switched-to-claude-lost-nothing",
  });
  assert.equal(trackingLinks(""), null);
  const s = cleanVideoSlug("  ...Wild Idea_v2.  ");
  assert.match(s, /^[a-z0-9][a-z0-9_.-]{0,63}$/);
});

test("app line preview reads like the app's chat line", () => {
  assert.equal(appLinePreview("a friend", 50), "a friend's code is on: 50 extra memories.");
  assert.equal(appLinePreview("  ", 100), "a friend's code is on: 100 extra memories.");
});

const D = 86_400_000;
const NOW = Date.UTC(2026, 11, 3, 18);
const iso = (daysAgo) => new Date(NOW - daysAgo * D).toISOString();
const code = (over = {}) => ({
  code: "X50",
  label: "a friend",
  bonus: 50,
  maxUses: null,
  active: true,
  club: false,
  sponsor: false,
  createdAt: iso(20),
  video: null,
  uses: 0,
  redemptions: [],
  lastUsedAt: null,
  ...over,
});
const red = (daysAgo, over = {}) => ({ at: iso(daysAgo), userId: `u${daysAgo}`, internal: false, isNew: true, ...over });

test("counts leave out team accounts and split new signups", () => {
  const c = code({ redemptions: [red(1), red(2, { isNew: false }), red(3, { internal: true }), red(40)] });
  assert.deepEqual(codeCounts(c, { start: NOW - 30 * D, end: NOW + 1 }), { uses: 2, signups: 1 });
  assert.deepEqual(codeCounts(c, { start: 0, end: NOW + 1 }), { uses: 3, signups: 2 });
});

test("summary: codes made, uses, best code", () => {
  const codes = [
    code({ code: "A50", createdAt: iso(5), redemptions: [red(1), red(2)] }),
    code({ code: "B50", createdAt: iso(50), redemptions: [red(1), red(2, { isNew: false }), red(3, { isNew: false })] }),
    code({ code: "C50", createdAt: iso(2), active: false }),
  ];
  const s = summarize(codes, { start: NOW - 30 * D, end: NOW + 1 });
  assert.equal(s.made, 2);
  assert.equal(s.on, 2);
  assert.equal(s.uses, 5);
  assert.equal(s.signups, 3);
  assert.deepEqual(s.best, { code: "A50", uses: 2, signups: 2 });
  assert.equal(summarize([code()], { start: 0, end: NOW + 1 }).best, null);
});

test("stale rule: on, 14+ days old, no real uses", () => {
  const codes = [
    code({ code: "OLD50", createdAt: iso(20) }),
    code({ code: "OLDER50", createdAt: iso(30) }),
    code({ code: "NEW50", createdAt: iso(3) }),
    code({ code: "USED50", createdAt: iso(30), redemptions: [red(1)] }),
    code({ code: "TEAM50", createdAt: iso(30), redemptions: [red(1, { internal: true })] }),
    code({ code: "OFF50", createdAt: iso(30), active: false }),
  ];
  assert.deepEqual(staleCodes(codes, NOW).map((c) => c.code), ["OLDER50", "TEAM50", "OLD50"]);
});

test("list is newest first", () => {
  const out = newestFirst([code({ code: "A", createdAt: iso(9) }), code({ code: "B", createdAt: iso(1) }), code({ code: "C", createdAt: null })]);
  assert.deepEqual(out.map((c) => c.code), ["B", "A", "C"]);
});
