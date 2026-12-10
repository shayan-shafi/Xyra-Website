// What of a release note may go public (src/lib/publicShips.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { isPublicSafe, publicView } from "../src/lib/publicShips.ts";

test("app news is public", () => {
  for (const t of [
    "the brain's file pane can now be resized by dragging",
    "memory plans arrive on iPhone, plus tighter chat answers and safer sign out",
    "web sign-up now says free for the first 100 and accepts codes",
    "shared nodes arrive on the web app",
  ]) assert.ok(isPublicSafe(t), t);
});

test("codes, tracking, admin and people are not", () => {
  for (const t of [
    "new QUWA promo code for the Harvard MIB flyer",
    "club promo codes now welcome members by their club's name",
    "the server now tracks paywall and subscription funnel events",
    "web app now remembers where new accounts came from and closes the handoff link",
    "admin Finance tab: burn and runway",
    'the away card now shows "@ali added 2 memories in lisbon trip"',
    "When a user's memory is full, chat now answers with a memory_full error",
    "the fact extractor quietly skips saving",
    "Unpaid accounts now have the MCP connector locked",
    "for example work/fundraising becomes work/xyra/fundraising",
    "",
  ]) assert.ok(!isPublicSafe(t), t);
});

test("publicView drops the release on a private headline, only the bullet otherwise", () => {
  assert.equal(publicView({ headline: "partner codes thank the sponsor", items: ["x"] }), null);
  const v = publicView({ headline: "shared nodes get smoother", items: ['shows "@ali added 2 memories"', "copying a link confirms it"] });
  assert.deepEqual(v.items, ["copying a link confirms it"]);
});
