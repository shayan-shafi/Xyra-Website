// Pressing Start to sign back in isn't a lost sign-up (src/lib/startPress.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { returningStarters } from "../src/lib/startPress.ts";

const press = (v, at) => ({ visitor_id: v, event_name: "cta_click", created_at: at, metadata: { destination: "app_signup" } });
const ev = (v, name, metadata = {}, at = "2026-12-18T10:00:00Z") => ({ visitor_id: v, event_name: name, created_at: at, metadata });

test("the sign-up page's own signals mark a returning user", () => {
  const out = returningStarters([
    press("a", "2026-12-18T09:00:00Z"), ev("a", "signup_existing", { via: "google" }),
    press("b", "2026-12-18T09:00:00Z"), ev("b", "signup_to_sign_in"),
    press("c", "2026-12-18T09:00:00Z"), ev("c", "signup_view", { signed_in_before: true }),
    press("d", "2026-12-18T09:00:00Z"), ev("d", "signup_error", { code: "already_registered" }),
    press("e", "2026-12-18T09:00:00Z"), ev("e", "signup_view", { signed_in_before: false }), ev("e", "signup_error", { code: "weak_password" }),
  ]);
  assert.deepEqual([...out].sort(), ["a", "b", "c", "d"]);
});

test("an account older than the first Start press marks a returning user; a newer one doesn't", () => {
  const accounts = new Map([["old", "2026-12-01T00:00:00Z"], ["new", "2026-12-18T09:05:00Z"]]);
  const out = returningStarters([press("old", "2026-12-18T09:00:00Z"), press("new", "2026-12-18T09:00:00Z"), press("new", "2026-12-19T09:00:00Z")], accounts);
  assert.deepEqual([...out], ["old"]);
});

test("someone who signs up, then presses Start again to get back in, stays a new sign-up", () => {
  const accounts = new Map([["n", "2026-12-18T09:05:00Z"]]);
  const out = returningStarters([
    press("n", "2026-12-18T09:00:00Z"),
    press("n", "2026-12-19T09:00:00Z"),
    ev("n", "signup_existing", {}, "2026-12-19T09:00:05Z"),
  ], accounts);
  assert.equal(out.has("n"), false);
});
