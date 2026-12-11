#!/usr/bin/env node
// Edit docs.xyra.dev pages from the terminal (the same rows as /admin/docs).
// Used by the keep-docs-current skill (~/Brain/04-skills/keep-docs-current.md).
//
//   node scripts/docs-page.mjs list                  every page: status, section, position, slug, updated
//   node scripts/docs-page.mjs find <words>          pages whose title/summary/body mention the words (any status)
//   node scripts/docs-page.mjs pull <slug> [file]    page → markdown file with frontmatter (stdout without file)
//   node scripts/docs-page.mjs push <file> [...]     upsert by slug; runs the admin save rules + docs lint
//   node scripts/docs-page.mjs unpublish <slug>      back to draft (off the site, row kept)
//   node scripts/docs-page.mjs changelog [days]      public app releases (xyra.dev/whats-new) of the last
//                                                    days (default 14) and the docs page each links to
//   node scripts/docs-page.mjs link <id> <slug|none> link a release to a docs page: whats-new shows
//                                                    "more in the docs →" (only while the page is live)
//
// File format (what pull writes, what push reads):
//   ---
//   slug: together/trip-with-friends
//   kind: use_case
//   section: together
//   personas: everyone, student
//   title: Plan a trip with friends
//   summary: One line for cards, search and the meta description.
//   position: 10
//   status: draft
//   ---
//   markdown body…
//
// kind: guide | use_case | persona. section: one of SECTIONS in
// src/lib/docsModel.ts. status: draft | published (missing = draft).
// No inline comments in the frontmatter: everything after "key:" is the value.
//
// Needs NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY (from .env.local
// in this checkout, or the environment). Never prints the key.
// The live site caches pages for 5 minutes; a local `next dev` keeps its
// in-memory cache until restarted.

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { parseDocInput } from "../src/app/admin/docs/validate.ts";
import { SECTIONS, docsLint, isValidDocSlug } from "../src/lib/docsModel.ts";
import { isPublicSafe } from "../src/lib/publicShips.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

function env(name) {
  if (process.env[name]) return process.env[name];
  const file = join(ROOT, ".env.local");
  if (!existsSync(file)) return "";
  const line = readFileSync(file, "utf8").split("\n").find((l) => l.startsWith(`${name}=`));
  return line ? line.slice(name.length + 1).trim().replace(/^["']|["']$/g, "") : "";
}

function db() {
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) die("missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY (.env.local)");
  return createClient(url, key, { auth: { persistSession: false } });
}

function die(msg) {
  console.error(`docs-page: ${msg}`);
  process.exit(1);
}

const FIELDS = ["slug", "kind", "section", "personas", "title", "summary", "position", "status"];

export function toFile(row) {
  const head = FIELDS.map((f) => {
    const v = row[f];
    return `${f}: ${Array.isArray(v) ? v.join(", ") : v ?? ""}`;
  }).join("\n");
  return `---\n${head}\n---\n${(row.body_md ?? "").replace(/^\n+/, "")}`;
}

export function fromFile(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error("no frontmatter: the file must start with --- … ---");
  const meta = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i === -1 || line.trim().startsWith("#")) continue;
    meta[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return {
    ...meta,
    personas: (meta.personas ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    position: meta.position === undefined || meta.position === "" ? 100 : Number(meta.position),
    body_md: m[2].trim() + "\n",
  };
}

async function list() {
  const { data, error } = await db()
    .from("docs_pages")
    .select("slug,kind,section,position,status,updated_at")
    .order("section")
    .order("position");
  if (error) die(error.message);
  const order = (s) => {
    const i = SECTIONS.indexOf(s);
    return i === -1 ? SECTIONS.length : i;
  };
  data.sort((a, b) => order(a.section) - order(b.section) || a.position - b.position);
  for (const r of data) {
    console.log(
      [r.status === "published" ? "live " : "draft", r.section.padEnd(18), String(r.position).padStart(3), r.slug.padEnd(42), r.updated_at.slice(0, 10)].join("  "),
    );
  }
  console.log(`${data.length} pages (${data.filter((r) => r.status === "published").length} live)`);
}

async function find(words) {
  const q = words.join(" ").trim();
  if (!q) die("find <words>");
  const like = `%${q.replace(/[%_,()]/g, " ")}%`;
  const { data, error } = await db()
    .from("docs_pages")
    .select("slug,status,title,body_md")
    .or(`title.ilike.${like},summary.ilike.${like},body_md.ilike.${like}`)
    .order("slug");
  if (error) die(error.message);
  const needle = q.toLowerCase();
  for (const r of data) {
    const hits = r.body_md.split("\n").filter((l) => l.toLowerCase().includes(needle)).length;
    console.log(`${r.status === "published" ? "live " : "draft"}  ${r.slug.padEnd(42)} ${hits} line${hits === 1 ? "" : "s"}  ${r.title}`);
  }
  console.log(`${data.length} page${data.length === 1 ? "" : "s"} mention "${q}"`);
}

async function pull(slug, file) {
  if (!slug) die("pull <slug> [file]");
  const { data, error } = await db().from("docs_pages").select("*").eq("slug", slug).maybeSingle();
  if (error) die(error.message);
  if (!data) die(`no page "${slug}"`);
  if (file) {
    writeFileSync(file, toFile(data));
    console.log(`pulled ${slug} → ${file}`);
  } else process.stdout.write(toFile(data));
}

async function push(files) {
  if (!files.length) die("push <file> [file…]");
  const client = db();
  let bad = 0;
  for (const file of files) {
    let raw;
    try {
      raw = fromFile(readFileSync(file, "utf8"));
    } catch (e) {
      console.error(`✗ ${file}: ${e.message}`);
      bad++;
      continue;
    }
    if (!raw.slug || !isValidDocSlug(raw.slug)) {
      console.error(`✗ ${file}: slug "${raw.slug ?? ""}" isn't exact: lowercase words, dashes and slashes only`);
      bad++;
      continue;
    }
    const parsed = parseDocInput(raw);
    if (!parsed.ok) {
      console.error(`✗ ${file}: ${parsed.error}`);
      bad++;
      continue;
    }
    const { id: _id, ...doc } = parsed.doc;
    const problems = docsLint(`${doc.title}\n${doc.summary ?? ""}\n${doc.body_md}`);
    if (!SECTIONS.includes(doc.section)) problems.push(`section "${doc.section}" isn't in SECTIONS (src/lib/docsModel.ts); it won't show in the sidebar`);
    if (doc.status === "published" && !doc.summary) problems.push("published pages need a summary (cards, search, meta description)");
    if (problems.length) {
      console.error(`✗ ${file} (${doc.slug}):\n  - ${problems.join("\n  - ")}`);
      bad++;
      continue;
    }
    const { error } = await client.from("docs_pages").upsert(doc, { onConflict: "slug" });
    if (error) {
      console.error(`✗ ${doc.slug}: ${error.message}`);
      bad++;
    } else console.log(`✓ ${doc.status === "published" ? "live " : "draft"} ${doc.slug}`);
  }
  if (bad) process.exit(1);
}

async function unpublish(slug) {
  if (!slug) die("unpublish <slug>");
  const { data, error } = await db().from("docs_pages").update({ status: "draft" }).eq("slug", slug).select("slug");
  if (error) die(error.message);
  if (!data.length) die(`no page "${slug}"`);
  console.log(`draft ${slug} (off the site)`);
}

// Releases whats-new can show: app surfaces, live, with a summary (src/lib/publicStats.ts).
const APP_KINDS = ["web", "phone", "functions"];

async function changelog(days) {
  const n = Number(days ?? 14);
  if (!Number.isFinite(n) || n <= 0) die("changelog [days]");
  const since = new Date(Date.now() - n * 864e5).toISOString();
  const client = db();
  const { data, error } = await client
    .from("ship_events")
    .select("id, kind, shipped_at, summary, docs_slug")
    .eq("status", "live")
    .in("kind", APP_KINDS)
    .not("summary", "is", null)
    .gte("shipped_at", since)
    .order("shipped_at", { ascending: false });
  if (error) die(error.message);
  const { data: pages } = await client.from("docs_pages").select("slug").eq("status", "published");
  const live = new Set((pages ?? []).map((p) => p.slug));
  let shown = 0;
  for (const r of data) {
    const headline = String(r.summary?.headline ?? "").trim();
    if (!headline || !isPublicSafe(headline)) continue; // whats-new never shows it
    shown++;
    const day = String(r.shipped_at).slice(0, 10);
    const docs = r.docs_slug ? (live.has(r.docs_slug) ? `→ ${r.docs_slug}` : `→ ${r.docs_slug} (not live: hidden)`) : "· no docs link";
    console.log(`${String(r.id).padStart(5)}  ${day}  ${r.kind.padEnd(9)} ${headline.slice(0, 70).padEnd(70)}  ${docs}`);
  }
  console.log(`${shown} public release${shown === 1 ? "" : "s"} in the last ${n} days (same-day repeats of one feature show once on the page; link any one of them)`);
}

async function link(id, slug) {
  if (!id || !/^\d+$/.test(id) || !slug) die("link <ship id> <docs slug | none>");
  const client = db();
  const docs = slug === "none" ? null : slug;
  if (docs) {
    if (!isValidDocSlug(docs)) die(`slug "${docs}" isn't exact: lowercase words, dashes and slashes only`);
    const { data: page } = await client.from("docs_pages").select("status").eq("slug", docs).maybeSingle();
    if (!page) die(`no docs page "${docs}" (npm run docs -- list)`);
    if (page.status !== "published") console.error(`note: "${docs}" is a draft; whats-new shows the link once it's published`);
  }
  const { data, error } = await client.from("ship_events").update({ docs_slug: docs }).eq("id", Number(id)).select("id, summary");
  if (error) die(error.message);
  if (!data.length) die(`no release ${id} (npm run docs -- changelog)`);
  console.log(docs ? `linked ${id} "${data[0].summary?.headline ?? ""}" → ${docs}` : `unlinked ${id}`);
}

const [cmd, ...args] = process.argv.slice(2);
if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? "")) {
  if (cmd === "list") await list();
  else if (cmd === "find") await find(args);
  else if (cmd === "pull") await pull(args[0], args[1]);
  else if (cmd === "push") await push(args);
  else if (cmd === "unpublish") await unpublish(args[0]);
  else if (cmd === "changelog") await changelog(args[0]);
  else if (cmd === "link") await link(args[0], args[1]);
  else die("list | find <words> | pull <slug> [file] | push <file…> | unpublish <slug> | changelog [days] | link <id> <slug|none>");
}
