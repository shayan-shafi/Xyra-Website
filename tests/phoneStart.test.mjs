// Starting on a phone (src/lib/phoneSignup.ts, src/lib/brainReadyEmail.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { phoneCanSignUp } from "../src/lib/phoneSignup.ts";
import { buildBrainEmail, isBrainEmailKind, sendOnce } from "../src/lib/brainReadyEmail.ts";
import { startKind } from "../src/lib/startPress.ts";

const safari = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1";
const visit = { on: true, userAgent: safari, sources: [null], xClick: false };

test("a phone's own browser signs up; the switch, in-app browsers and X ads don't", () => {
  assert.equal(phoneCanSignUp(visit), true);
  assert.equal(phoneCanSignUp({ ...visit, sources: ["instagram", "email"] }), true);
  assert.equal(phoneCanSignUp({ ...visit, on: false }), false);
  assert.equal(phoneCanSignUp({ ...visit, userAgent: `${safari} Instagram 400.0` }), false);
  assert.equal(phoneCanSignUp({ ...visit, userAgent: `${safari} Twitter for iPhone` }), false);
  assert.equal(phoneCanSignUp({ ...visit, xClick: true }), false);
  for (const s of ["x", "X", "twitter", "x_ads"]) assert.equal(phoneCanSignUp({ ...visit, sources: [null, s] }), false, s);
});

test("a phone sign-up press counts as a phone start", () => {
  assert.equal(startKind({ event_name: "cta_click", created_at: "2026-12-23", metadata: { destination: "phone_signup" } }), "phone");
});

test("the emails link to sign-in and carry nothing secret", () => {
  for (const k of ["ready", "finish"]) {
    const { subject, text, html } = buildBrainEmail(k);
    assert.ok(subject);
    assert.match(text, /https:\/\/app\.xyra\.dev\/sign-in\?/);
    assert.match(html, /href="https:\/\/app\.xyra\.dev\/sign-in\?utm_source=email&amp;/);
    assert.doesNotMatch(text + html, /token|undefined/i);
  }
  assert.equal(isBrainEmailKind("other"), false);
});

const box = (send) => {
  let taken = false, sends = 0;
  return { deps: { claim: async () => (taken ? false : (taken = true)), release: async () => { taken = false; }, send: async () => { sends++; return send(); } }, sends: () => sends };
};

test("two asks at once send one email", async () => {
  const b = box(() => true);
  assert.deepEqual((await Promise.all([sendOnce(b.deps), sendOnce(b.deps)])).sort(), ["already", "sent"]);
  assert.equal(b.sends(), 1);
});

test("a failed send can be tried again", async () => {
  let up = false;
  const b = box(() => { if (!up) throw new Error("down"); return true; });
  assert.equal(await sendOnce(b.deps), "failed");
  up = true;
  assert.equal(await sendOnce(b.deps), "sent");
  assert.equal(b.sends(), 2);
});
