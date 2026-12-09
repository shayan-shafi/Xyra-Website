// A person's code is a source (src/lib/codeSource.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { accountCode, cleanCode, codeFromEvent, codeFromPath, earliestCodes, withCode } from "../src/lib/codeSource.ts";

test("a code replaces direct and unknown, never a real channel", () => {
  assert.equal(withCode("direct", "shayan"), "invite · SHAYAN");
  assert.equal(withCode("unknown", "QUWA"), "invite · QUWA");
  assert.equal(withCode("unknown · invite link", "QUWA"), "invite · QUWA");
  assert.equal(withCode("instagram", "SHAYAN"), "instagram");
  assert.equal(withCode("search · google", "SHAYAN"), "search · google");
  assert.equal(withCode("direct", null), "direct");
  assert.equal(withCode("direct", "  "), "direct");
});

test("codes from invite and ref paths", () => {
  assert.equal(codeFromPath("/invite/shayan"), "SHAYAN");
  assert.equal(codeFromPath("/invite/AGENTICUIUC?s=qr"), "AGENTICUIUC");
  assert.equal(codeFromPath("/ref/abc123"), "ABC123");
  assert.equal(codeFromPath("/"), null);
  assert.equal(codeFromPath("/admin/invite/x"), null);
  assert.equal(codeFromEvent({ path: "/", metadata: { ref_code: "cole" } }), "COLE");
  assert.equal(cleanCode("has space"), null);
});

test("an account's code: sign-up code first, else the earliest redemption", () => {
  const codes = earliestCodes([
    { user: "u1", code: "late", at: "2026-12-05" },
    { user: "u1", code: "shayan", at: "2026-12-01" },
    { user: "u2", code: "quwa", at: "2026-12-02" },
  ]);
  assert.equal(codes.get("u1"), "SHAYAN");
  assert.equal(accountCode({ invite_code: "friend" }, "u1", codes), "FRIEND");
  assert.equal(accountCode({}, "u2", codes), "QUWA");
  assert.equal(accountCode({}, "u3", codes), null);
});

test("a person's own code shows their name", () => {
  const owners = new Map([["3GEWT7", "Shayan"]]);
  assert.equal(withCode("direct", "3gewt7", owners), "invite · 3GEWT7 (Shayan)");
  assert.equal(withCode("unknown", "QUWA", owners), "invite · QUWA");
  assert.equal(withCode("instagram", "3GEWT7", owners), "instagram");
});
