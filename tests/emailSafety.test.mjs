// Unsubscribe links, the footer every email carries, and Resend's webhook.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { mailProblem, unsubscribeHeaders, unsubscribeUrl, verifyWebhook } from "../src/lib/emailSafety.ts";
import { GROWTH_TEMPLATES, defaultValues, defaultSections } from "../src/lib/growthEmailTemplates.ts";
import { tagEmailHtml, tagEmailText } from "../src/lib/emailLinkTags.ts";

const TOKEN = "0b9e2c1a-1111-4222-8333-444455556666";
const LINK = unsubscribeUrl("https://xyra.dev/", TOKEN);

test("every template shows the unsubscribe link and the postal address, in HTML and text", () => {
  for (const tpl of GROWTH_TEMPLATES) {
    const v = { ...defaultValues(tpl), unsubscribe_link: LINK, postal_address: "PO Box 1, Austin, TX 78701" };
    const html = tagEmailHtml(tpl.buildHtml(v, defaultSections(tpl)), { campaign: "c" });
    const text = tagEmailText(tpl.buildText(v, defaultSections(tpl)), { campaign: "c" });
    assert.ok(html.includes(`href="${LINK}"`), `${tpl.id}: html link, not rewritten by link tags`);
    assert.ok(text.includes(LINK), `${tpl.id}: text link`);
    for (const body of [html, text]) assert.ok(body.includes("PO Box 1, Austin, TX 78701"), `${tpl.id}: address`);
  }
});

test("the link and headers carry no email address", () => {
  assert.equal(LINK, `https://xyra.dev/api/email/unsubscribe?t=${TOKEN}`);
  assert.deepEqual(unsubscribeHeaders(LINK), { "List-Unsubscribe": `<${LINK}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
});

test("webhook signature: right key and body only, within five minutes", () => {
  const key = Buffer.from("a-test-key-of-some-length");
  const secret = `whsec_${key.toString("base64")}`;
  const now = 1_800_000_000_000;
  const timestamp = String(now / 1000);
  const sign = (body) => `v1,${createHmac("sha256", key).update(`m1.${timestamp}.${body}`).digest("base64")}`;
  const h = { id: "m1", timestamp, signature: `v1,bm9wZQ== ${sign("{}")}` };
  assert.ok(verifyWebhook(secret, h, "{}", now));
  assert.ok(!verifyWebhook(secret, h, '{"x":1}', now), "changed body");
  assert.ok(!verifyWebhook(secret, h, "{}", now + 6 * 60_000), "old");
  assert.ok(!verifyWebhook("whsec_b3RoZXI=", h, "{}", now), "wrong key");
  assert.ok(!verifyWebhook("", h, "{}", now), "no secret");
  assert.ok(!verifyWebhook(secret, { ...h, signature: null }, "{}", now));
});

test("only spam reports and permanent bounces opt someone out", () => {
  const ev = (type, extra = {}) => ({ type, data: { email_id: "e1", to: ["Maya <Maya@Example.com>"], ...extra } });
  assert.deepEqual(mailProblem(ev("email.complained")), { type: "complained", emails: ["maya@example.com"], resendId: "e1" });
  assert.equal(mailProblem(ev("email.bounced", { bounce: { type: "Permanent" } }))?.type, "bounced");
  assert.equal(mailProblem(ev("email.bounced", { bounce: { type: "Transient" } })), null);
  assert.equal(mailProblem(ev("email.delivered")), null);
  assert.equal(mailProblem(null), null);
});
