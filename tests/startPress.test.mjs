// Pressing Start to sign back in isn't a lost sign-up (src/lib/startPress.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { extraStarts, returningStarters, starterIds } from "../src/lib/startPress.ts";
import { BOT_EMAIL, isTeamOrTest, widenHidden } from "../src/lib/teamAccounts.ts";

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

// Real cases from Dec 15–21 2026 (visitor ids shortened).
const rv = (visitor_id, event_name, created_at, metadata = {}) => ({ visitor_id, event_name, created_at, metadata });

test("extra starts: invite Join, and Do Not Track visitors the sign-up page saw", () => {
  const events = [
    // Praneeth: LinkedIn invite page → Join → Google. No Start press.
    rv("praneeth", "pageview", "2026-12-17T17:59:33Z", { device: "desktop" }),
    rv("praneeth", "invite_join_click", "2026-12-17T17:59:34Z", { device: "desktop", code: "COLELINKEDIN" }),
    rv("praneeth", "signup_view", "2026-12-17T17:59:36Z", { device: "desktop", from_site: true }),
    // Edosa: Do Not Track on, so the site saw nothing; the sign-up page did.
    rv("edosa", "signup_view", "2026-12-20T11:28:12Z", { device: "phone", from_site: true }),
    rv("edosa", "signup_method", "2026-12-20T11:28:20Z", { device: "phone", method: "google" }),
    // Opened the app's sign-up page directly (not from the site): not a start.
    rv("direct", "signup_view", "2026-12-17T02:48:00Z", { device: "desktop", from_site: false }),
    // A normal laptop press: counted by startKind, not again here.
    rv("pressed", "cta_click", "2026-12-19T13:52:00Z", { device: "desktop", destination: "app_signup" }),
    rv("pressed", "signup_view", "2026-12-19T13:52:05Z", { device: "desktop", from_site: true }),
    // A tracked visitor who reached sign-up without a counted press stays out (the site saw them).
    rv("tracked", "pageview", "2026-12-19T10:00:00Z", { device: "desktop" }),
    rv("tracked", "signup_view", "2026-12-19T10:01:00Z", { device: "desktop", from_site: true }),
  ];
  const x = extraStarts(events);
  assert.deepEqual([...x.keys()].sort(), ["edosa", "praneeth"]);
  assert.equal(x.get("edosa").device, "phone");
  assert.equal(x.get("praneeth").device, "laptop");
  assert.deepEqual([...starterIds(events)].sort(), ["edosa", "praneeth", "pressed"]);
});

test("an extra start whose account is older is a returning user", () => {
  const events = [rv("old", "signup_view", "2026-12-20T10:00:00Z", { device: "desktop", from_site: true })];
  assert.ok(returningStarters(events, new Map([["old", "2026-11-01T00:00:00Z"]])).has("old"));
  assert.ok(!returningStarters(events, new Map([["old", "2026-12-20T10:01:00Z"]])).has("old"));
});

test("sign-up bots: dotted Gmail addresses are left out and hidden with their visits", () => {
  for (const e of ["b.ak.er.p.wl.wjiant.ho.n.y@gmail.com", "i.x.a.vevum.i.l.i5.3@gmail.com"]) {
    assert.ok(BOT_EMAIL.test(e), e);
    assert.ok(isTeamOrTest(e), e);
  }
  for (const e of ["john.smith@gmail.com", "a.b.c@gmail.com", "edosaenabulele877@gmail.com", "first.middle.last.jr.x@company.com"]) assert.ok(!BOT_EMAIL.test(e), e);
  const scope = widenHidden(null, [
    { id: "u1", email: "b.ak.er.p.wl.wjiant.ho.n.y@gmail.com", user_metadata: { signup_attribution: { ft_vid: "E274F849-0000-0000-0000-000000000000" } } },
    { id: "u2", email: "real.person@gmail.com", user_metadata: {} },
  ]);
  assert.ok(scope.userIds.has("u1") && !scope.userIds.has("u2"));
  assert.ok(scope.visitorIds.has("e274f849-0000-0000-0000-000000000000"));
});
