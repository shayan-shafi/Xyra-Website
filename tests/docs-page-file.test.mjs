// scripts/docs-page.mjs: the pull/push file format round-trips a row.
import { test } from "node:test";
import assert from "node:assert/strict";
import { toFile, fromFile } from "../scripts/docs-page.mjs";

const row = {
  slug: "together/trip-with-friends",
  kind: "use_case",
  section: "together",
  personas: ["everyone", "student"],
  title: "Plan a trip with friends",
  summary: "One itinerary: every friend's AI reads it.",
  position: 10,
  status: "published",
  body_md: "## set it up\n\nText with a # hash and key: value.\n",
};

test("toFile → fromFile keeps every field", () => {
  const back = fromFile(toFile(row));
  for (const k of Object.keys(row)) assert.deepEqual(back[k], row[k], k);
});

test("missing position/status/personas fall back", () => {
  const back = fromFile("---\nslug: faq\ntitle: FAQ\n---\nbody\n");
  assert.equal(back.position, 100);
  assert.equal(back.status, undefined);
  assert.deepEqual(back.personas, []);
});

test("no frontmatter is an error", () => {
  assert.throws(() => fromFile("# just markdown\n"));
});
