// Email links carry utm_source=email (src/lib/emailLinkTags.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { tagEmailHtml, tagEmailText, tagUrl } from "../src/lib/emailLinkTags.ts";

const tag = { campaign: "newsletter-2026-12-07" };

test("xyra links get tagged, others don't", () => {
  assert.equal(tagUrl("https://xyra.dev/invite/FRIENDWEEK", tag), "https://xyra.dev/invite/FRIENDWEEK?utm_source=email&utm_medium=email&utm_campaign=newsletter-2026-12-07");
  assert.equal(tagUrl("https://app.xyra.dev/create-account?invite=X", tag), "https://app.xyra.dev/create-account?invite=X&utm_source=email&utm_medium=email&utm_campaign=newsletter-2026-12-07");
  assert.equal(tagEmailText("see https://google.com and https://xyra.dev.", tag), "see https://google.com and https://xyra.dev?utm_source=email&utm_medium=email&utm_campaign=newsletter-2026-12-07.");
});

test("existing tags, api links and hashes", () => {
  assert.equal(tagUrl("https://xyra.dev/?utm_source=ig", tag), "https://xyra.dev/?utm_source=ig");
  assert.equal(tagUrl("https://xyra.dev/api/handoff/stop?t=1", tag), "https://xyra.dev/api/handoff/stop?t=1");
  assert.equal(tagUrl("https://xyra.dev/blog#top", tag), "https://xyra.dev/blog?utm_source=email&utm_medium=email&utm_campaign=newsletter-2026-12-07#top");
});

test("html: only hrefs, &amp; separators, visible text untouched", () => {
  const html = `<a href="https://xyra.dev/invite/FRIENDWEEK?s=a&amp;b=1" style="x">https://xyra.dev/invite/FRIENDWEEK</a>`;
  assert.equal(
    tagEmailHtml(html, { campaign: "Nov 30 Newsletter!" }),
    `<a href="https://xyra.dev/invite/FRIENDWEEK?s=a&amp;b=1&amp;utm_source=email&amp;utm_medium=email&amp;utm_campaign=nov-30-newsletter" style="x">https://xyra.dev/invite/FRIENDWEEK</a>`,
  );
});
