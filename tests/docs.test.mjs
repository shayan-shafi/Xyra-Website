// docs.xyra.dev's pure rules (src/lib/docsModel.ts) and the admin save check.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  docHref,
  docsLint,
  docsRewritePath,
  headingsOf,
  isValidDocSlug,
  llmsTxt,
  navTree,
  personaPages,
  prevNext,
  toDocSlug,
} from "../src/lib/docsModel.ts";
import { parseDocInput } from "../src/app/admin/docs/validate.ts";
import { sitePath } from "../src/lib/analytics.ts";

const page = (slug, section, position, extra = {}) => ({
  slug,
  section,
  position,
  title: slug,
  summary: null,
  kind: "guide",
  personas: [],
  updated_at: "2026-12-10T00:00:00Z",
  ...extra,
});

test("the docs host maps paths into /docs", () => {
  assert.equal(docsRewritePath("/"), "/docs");
  assert.equal(docsRewritePath("/connect/claude"), "/docs/connect/claude");
  assert.equal(docsRewritePath("/connect/claude.md"), "/docs/md/connect/claude");
  assert.equal(docsRewritePath("/llms.txt"), "/docs/llms.txt");
  assert.equal(docsRewritePath("/sitemap.xml"), "/docs/sitemap.xml");
  assert.equal(docsRewritePath("/robots.txt"), "/docs/robots.txt");
  assert.equal(docsRewritePath("/_next/static/x.js"), null);
  assert.equal(docsRewritePath("/api/analytics"), null);
  assert.equal(docsRewritePath("/icon.png"), null);
  assert.equal(docsRewritePath("/docs/quickstart"), null);
});

test("docs-host page views log under /docs, never as the home page", () => {
  assert.equal(sitePath("docs.xyra.dev", "/"), "/docs");
  assert.equal(sitePath("docs.xyra.dev", "/connect/claude"), "/docs/connect/claude");
  assert.equal(sitePath("xyra.dev", "/"), "/");
  assert.equal(sitePath("localhost", "/docs/quickstart"), "/docs/quickstart");
});

test("links between docs pages work on both hosts", () => {
  assert.equal(docHref("", "/connect/claude"), "/connect/claude");
  assert.equal(docHref("/docs", "/connect/claude"), "/docs/connect/claude");
  assert.equal(docHref("/docs", "/"), "/docs");
  assert.equal(docHref("/docs", "https://app.xyra.dev"), "https://app.xyra.dev");
  assert.equal(docHref("/docs", "#tips"), "#tips");
});

test("slugs keep slashes, lose everything else", () => {
  assert.equal(toDocSlug("Connect your AI / Claude!"), "connect-your-ai/claude");
  assert.equal(toDocSlug("What's xyra?"), "whats-xyra");
  assert.ok(isValidDocSlug("for/student"));
  assert.ok(!isValidDocSlug("For/Student"));
  assert.ok(!isValidDocSlug("a//b"));
  assert.ok(!isValidDocSlug("/a"));
});

test("on this page: h2s only, code fences skipped", () => {
  const md = "intro\n## what you need\n### sub\n```\n## not a heading\n```\n## set it **up**\n";
  assert.deepEqual(headingsOf(md), [
    { text: "what you need", id: "what-you-need" },
    { text: "set it up", id: "set-it-up" },
  ]);
});

test("sidebar follows the section order, then position", () => {
  const pages = [page("faq", "faq", 1), page("b", "get started", 2), page("a", "get started", 1), page("x", "zz custom", 1)];
  assert.deepEqual(
    navTree(pages).map((g) => [g.section, g.pages.map((p) => p.slug)]),
    [
      ["get started", ["a", "b"]],
      ["faq", ["faq"]],
      ["zz custom", ["x"]],
    ],
  );
  assert.equal(prevNext(pages, "b").prev.slug, "a");
  assert.equal(prevNext(pages, "b").next.slug, "faq");
  assert.equal(prevNext(pages, "a").prev, null);
});

test("a persona hub lists its tagged pages, never itself", () => {
  const pages = [
    page("for/student", "who are you?", 1, { kind: "persona", personas: ["student"] }),
    page("use-cases/syllabus", "use cases", 1, { kind: "use_case", personas: ["student"] }),
    page("use-cases/meetings", "use cases", 2, { kind: "use_case", personas: ["working"] }),
  ];
  assert.deepEqual(personaPages(pages, "student").map((p) => p.slug), ["use-cases/syllabus"]);
});

test("llms.txt links every page's markdown", () => {
  const out = llmsTxt([page("quickstart", "get started", 1, { title: "Quickstart", summary: "five minutes" })], "https://docs.xyra.dev");
  assert.match(out, /^# xyra docs/);
  assert.match(out, /## get started/);
  assert.match(out, /- \[Quickstart\]\(https:\/\/docs\.xyra\.dev\/quickstart\.md\): five minutes/);
});

test("the pre-publish check flags business details, not how-to words", () => {
  assert.deepEqual(docsLint("Add the endpoint and your token, then track your sleep."), []);
  assert.ok(docsLint("Use the QUWA promo code").length >= 1);
  assert.ok(docsLint("our MRR is up").includes("business numbers"));
  assert.ok(docsLint("this lands soon").includes("a promise about the future"));
});

test("admin save: clean rows, persona hubs only at for/<persona>", () => {
  const ok = parseDocInput({ title: "Syllabus to classes", kind: "use_case", personas: ["student", "nope", "student"], body_md: "x" });
  assert.equal(ok.ok, true);
  assert.equal(ok.doc.slug, "syllabus-to-classes");
  assert.equal(ok.doc.section, "use cases");
  assert.deepEqual(ok.doc.personas, ["student"]);
  assert.equal(ok.doc.status, "draft");

  assert.equal(parseDocInput({ title: "" }).ok, false);
  assert.equal(parseDocInput({ title: "Students", kind: "persona", slug: "students" }).ok, false);
  assert.equal(parseDocInput({ title: "Students", kind: "persona", slug: "for/student" }).ok, true);
});
