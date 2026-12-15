import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

// A page that sets its own openGraph (or twitter) block replaces the image it
// would have inherited from the root layout, so the link shows no picture in
// iMessage, X or Discord (xyra.dev/invite and /whats-new did, Dec 2026).
// Every such block must name an image: SITE_OG_IMAGE, DOCS_OG_IMAGE or its own.

const APP = "src/app";
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/^(page|layout)\.tsx$/.test(name)) files.push(p);
  }
})(APP);

/** The text of each `key: { ... }` object literal in src (brace-matched). */
function blocks(src, key) {
  const out = [];
  const re = new RegExp(`\\b${key}\\s*:\\s*\\{`, "g");
  let m;
  while ((m = re.exec(src))) {
    let depth = 0;
    let i = m.index + m[0].length - 1;
    for (; i < src.length; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}" && --depth === 0) break;
    }
    out.push(src.slice(m.index, i + 1));
  }
  return out;
}

test("every openGraph / twitter block on a page names an image", () => {
  const missing = [];
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    for (const key of ["openGraph", "twitter"]) {
      for (const b of blocks(src, key)) {
        // the root layout's image comes from src/app/opengraph-image.png + twitter-image.png
        if (f === join(APP, "layout.tsx")) continue;
        if (!/\bimages\b/.test(b)) missing.push(`${f} ${key}`);
      }
    }
  }
  assert.deepEqual(missing, []);
});

test("the root has its cover files", () => {
  for (const f of ["opengraph-image.png", "twitter-image.png"]) assert.ok(statSync(join(APP, f)).size > 10_000, f);
});
