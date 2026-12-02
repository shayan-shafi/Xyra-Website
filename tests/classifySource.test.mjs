// npm test → node --test tests/  (Node >= 22.6 strips the .ts types itself)
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  classifySource,
  referrerHost,
  inAppFromUserAgent,
  isPaidMedium,
  sourceKey,
  signupAttributionParams,
  accountAttribution,
} from "../src/lib/classifySource.ts";

const c = (s) => {
  const r = classifySource(s);
  return [r.channel, r.detail];
};

test("utm_source aliases", () => {
  assert.deepEqual(c({ utmSource: "ig" }), ["instagram", "ig"]);
  assert.deepEqual(c({ utmSource: "Instagram" }), ["instagram", null]);
  assert.deepEqual(c({ utmSource: "twitter" }), ["x", "twitter"]);
  assert.deepEqual(c({ utmSource: "t.co" }), ["x", "t.co"]);
  assert.deepEqual(c({ utmSource: "x" }), ["x", null]);
  assert.deepEqual(c({ utmSource: "tiktok" }), ["tiktok", null]);
  assert.deepEqual(c({ utmSource: "linkedin" }), ["linkedin", null]);
  assert.deepEqual(c({ utmSource: "fb" }), ["facebook", "fb"]);
  assert.deepEqual(c({ utmSource: "youtube" }), ["youtube", null]);
  assert.deepEqual(c({ utmSource: "reddit" }), ["reddit", null]);
  assert.deepEqual(c({ utmSource: "email" }), ["email", null]);
  assert.deepEqual(c({ utmSource: "newsletter" }), ["email", "newsletter"]);
  for (const ai of ["chatgpt", "chatgpt.com", "perplexity", "claude", "gemini"]) {
    assert.equal(classifySource({ utmSource: ai }).channel, "ai_search", ai);
  }
  assert.deepEqual(c({ utmSource: "chatgpt.com" }), ["ai_search", "chatgpt"]);
  // Unknown tags keep their own name.
  assert.deepEqual(c({ utmSource: "QR" }), ["qr", null]);
});

test("utm beats referrer", () => {
  assert.deepEqual(c({ utmSource: "instagram", referrer: "https://www.google.com/" }), ["instagram", null]);
});

test("search engines, any google country, android app", () => {
  for (const ref of [
    "https://www.google.com/",
    "https://google.com",
    "https://www.google.de/",
    "https://www.google.co.uk/",
    "https://www.google.com.br/search?q=x",
    "android-app://com.google.android.googlequicksearchbox/",
  ]) {
    assert.deepEqual(c({ referrer: ref }), ["search", "google"], ref);
  }
  assert.deepEqual(c({ referrer: "https://www.bing.com/" }), ["search", "bing"]);
  assert.deepEqual(c({ referrer: "https://cn.bing.com/" }), ["search", "bing"]);
  assert.deepEqual(c({ referrer: "https://duckduckgo.com/" }), ["search", "duckduckgo"]);
  assert.deepEqual(c({ referrer: "https://search.brave.com/" }), ["search", "brave"]);
  assert.deepEqual(c({ referrer: "https://search.yahoo.com/" }), ["search", "yahoo"]);
  assert.deepEqual(c({ referrer: "https://yandex.ru/" }), ["search", "yandex"]);
  assert.deepEqual(c({ referrer: "https://www.ecosia.org/" }), ["search", "ecosia"]);
  assert.deepEqual(c({ referrer: "https://www.startpage.com/" }), ["search", "startpage"]);
  // a bare host (what ft_ref carries) works too
  assert.deepEqual(c({ referrer: "google.fr" }), ["search", "google"]);
});

test("webmail is email, gemini is ai, not search", () => {
  assert.deepEqual(c({ referrer: "https://mail.google.com/" }), ["email", "gmail"]);
  assert.deepEqual(c({ referrer: "android-app://com.google.android.gm/" }), ["email", "gmail"]);
  assert.deepEqual(c({ referrer: "https://outlook.live.com/" }), ["email", "outlook"]);
  assert.deepEqual(c({ referrer: "https://outlook.office.com/" }), ["email", "outlook"]);
  assert.deepEqual(c({ referrer: "https://gemini.google.com/" }), ["ai_search", "gemini"]);
  assert.deepEqual(c({ referrer: "https://chatgpt.com/" }), ["ai_search", "chatgpt"]);
  assert.deepEqual(c({ referrer: "https://www.perplexity.ai/" }), ["ai_search", "perplexity"]);
  assert.deepEqual(c({ referrer: "https://claude.ai/" }), ["ai_search", "claude"]);
});

test("social referrers", () => {
  assert.equal(classifySource({ referrer: "https://l.instagram.com/?u=x" }).channel, "instagram");
  assert.equal(classifySource({ referrer: "android-app://com.instagram.android/" }).channel, "instagram");
  assert.equal(classifySource({ referrer: "https://t.co/abc" }).channel, "x");
  assert.equal(classifySource({ referrer: "https://x.com/" }).channel, "x");
  assert.equal(classifySource({ referrer: "https://lm.facebook.com/" }).channel, "facebook");
  assert.equal(classifySource({ referrer: "https://www.tiktok.com/" }).channel, "tiktok");
  assert.equal(classifySource({ referrer: "https://lnkd.in/x" }).channel, "linkedin");
  assert.equal(classifySource({ referrer: "https://old.reddit.com/" }).channel, "reddit");
  assert.equal(classifySource({ referrer: "https://youtu.be/x" }).channel, "youtube");
});

test("any other referrer is referral with its host, never direct", () => {
  assert.deepEqual(c({ referrer: "https://news.ycombinator.com/item?id=1" }), ["referral", "news.ycombinator.com"]);
  assert.deepEqual(c({ referrer: "https://app.slack.com/" }), ["referral", "app.slack.com"]);
  assert.deepEqual(c({ referrer: "https://www.producthunt.com/posts/xyra" }), ["referral", "producthunt.com"]);
  assert.deepEqual(c({ referrer: "https://news.google.com/" }), ["referral", "news.google.com"]);
});

test("self referrals are ignored", () => {
  for (const ref of ["https://xyra.dev/blog", "https://app.xyra.dev/", "https://xyra-website-git-x.vercel.app/", "http://localhost:3000/", "xyra.dev"]) {
    assert.equal(referrerHost(ref), null, ref);
    assert.deepEqual(c({ referrer: ref }), ["direct", null], ref);
  }
});

test("direct only when there is nothing", () => {
  assert.deepEqual(classifySource({}), { channel: "direct", detail: null, paid: false, via: "none" });
  assert.deepEqual(c({ referrer: "" }), ["direct", null]);
  assert.deepEqual(c({ referrer: "https://" }), ["direct", null]);
});

test("in-app browser hints are a fallback", () => {
  const ig = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 300.0.0.0";
  const fb = "Mozilla/5.0 (iPhone) [FBAN/FBIOS;FBAV/440.0]";
  const tt = "Mozilla/5.0 (iPhone) musical_ly_30.0 BytedanceWebview";
  const tw = "Mozilla/5.0 (iPhone) Twitter for iPhone";
  assert.equal(inAppFromUserAgent(ig), "instagram");
  assert.equal(inAppFromUserAgent(fb), "facebook");
  assert.equal(inAppFromUserAgent(tt), "tiktok");
  assert.equal(inAppFromUserAgent(tw), "x");
  assert.equal(inAppFromUserAgent("Mozilla/5.0 (Macintosh) Safari/605"), null);
  assert.deepEqual(c({ inApp: "instagram" }), ["instagram", "in-app browser"]);
  // a real referrer wins over the hint
  assert.equal(classifySource({ inApp: "instagram", referrer: "https://www.google.com/" }).channel, "search");
  assert.equal(classifySource({ inApp: "instagram" }).via, "in_app");
});

test("paid vs organic", () => {
  assert.equal(isPaidMedium("cpc"), true);
  assert.equal(isPaidMedium("paid_social"), true);
  assert.equal(isPaidMedium("Paid"), true);
  assert.equal(isPaidMedium("ads"), true);
  assert.equal(isPaidMedium("social"), false);
  assert.equal(isPaidMedium("organic"), false);
  assert.equal(classifySource({ utmSource: "x", utmMedium: "paid" }).paid, true);
  assert.equal(classifySource({ utmSource: "instagram", utmMedium: "social" }).paid, false);
  assert.deepEqual(classifySource({ clickIds: ["gclid"] }), { channel: "search", detail: "google", paid: true, via: "click_id" });
  assert.equal(classifySource({ referrer: "https://www.google.com/", clickIds: "gclid" }).paid, true);
  assert.equal(classifySource({ clickIds: ["twclid"] }).channel, "x");
  assert.equal(classifySource({ clickIds: ["ttclid"] }).paid, true);
  // fbclid marks Meta, not paid (Meta adds it to organic link taps too)
  assert.deepEqual(classifySource({ clickIds: ["fbclid"] }), { channel: "facebook", detail: "fbclid", paid: false, via: "click_id" });
  assert.equal(classifySource({ clickIds: ["fbclid"], inApp: "instagram" }).channel, "instagram");
});

test("sourceKey", () => {
  assert.equal(sourceKey(classifySource({ referrer: "https://www.bing.com/" })), "search · bing");
  assert.equal(sourceKey(classifySource({ utmSource: "ig" })), "instagram");
});

test("signup link params: first + last touch, tidy", () => {
  const params = signupAttributionParams({
    first: { utm_source: "instagram", utm_medium: "social", utm_campaign: "organic", utm_content: "bio", referrer: "https://l.instagram.com/?u=1", landing_page: "/", at: "2026-12-01T10:00:00Z" },
    last: { utm_source: "x", utm_medium: "paid", utm_campaign: null, utm_content: "ad-1" },
    visitorId: "0f8fad5b-d9cb-469f-a165-70867728950e",
    sessionReferrer: "https://t.co/abc",
  });
  assert.deepEqual(Object.fromEntries(params), {
    utm_source: "x",
    utm_medium: "paid",
    utm_content: "ad-1",
    ft_source: "instagram",
    ft_medium: "social",
    ft_campaign: "organic",
    ft_content: "bio",
    ft_ref: "l.instagram.com",
    ft_landing: "/",
    ft_at: "2026-12-01T10:00:00.000Z",
    ft_vid: "0f8fad5b-d9cb-469f-a165-70867728950e",
    lt_ref: "t.co",
  });
});

test("signup link params: empty and self values are dropped; gclid -> google/cpc", () => {
  const params = Object.fromEntries(
    signupAttributionParams({
      first: { referrer: "https://xyra.dev/", landing_page: "/blog/a", click_ids: ["gclid"] },
      last: null,
      visitorId: "nope",
      sessionReferrer: "https://app.xyra.dev/",
    }),
  );
  assert.deepEqual(params, { ft_source: "google", ft_medium: "cpc", ft_landing: "/blog/a" });
  assert.deepEqual(signupAttributionParams({ first: null, last: null }), []);
});

test("account attribution: new ft_* fields", () => {
  const a = accountAttribution({
    signup_attribution: { src: "site_hero", utm_source: "x", ft_ref: "www.google.de", ft_landing: "/", ft_vid: "0F8FAD5B-D9CB-469F-A165-70867728950E", lt_ref: "t.co" },
  });
  assert.equal(a.fromSite, true);
  assert.equal(a.visitorId, "0f8fad5b-d9cb-469f-a165-70867728950e");
  assert.equal(a.first.ref, "www.google.de");
  assert.equal(a.last.utm_source, "x");
  assert.equal(a.last.ref, "t.co");
  assert.equal(a.source.channel, "search");
  assert.equal(a.unknownReason, null);
});

test("account attribution: old accounts fall back to utm_*", () => {
  const a = accountAttribution({ signup_attribution: { src: "site_nav", utm_source: "ig", utm_content: "bio" } });
  assert.equal(a.fromSite, true);
  assert.equal(a.first.utm_source, "ig");
  assert.equal(a.source.channel, "instagram");
  assert.equal(a.visitorId, null);
  const b = accountAttribution({ signup_src: "site_hero" });
  assert.equal(b.fromSite, true);
  assert.equal(b.source.channel, "direct");
});

test("account attribution: untracked accounts get a reason", () => {
  assert.equal(accountAttribution({ invite_code: "FRIENDWEEK" }).unknownReason, "invite code");
  assert.equal(accountAttribution({ occupation: "student", age: 20 }).unknownReason, "phone app");
  assert.equal(accountAttribution({ signup_attribution: { platform: "iOS" } }).unknownReason, "ios app");
  assert.equal(accountAttribution({}, "google").unknownReason, "web (google sign-in)");
  assert.equal(accountAttribution({}, "email").unknownReason, "web (typed app.xyra.dev)");
  assert.equal(accountAttribution(null).fromSite, false);
});
