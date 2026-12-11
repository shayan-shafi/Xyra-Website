// docs.xyra.dev: the shape of the docs and the pure rules on top of the
// pages (sidebar order, prev / next, headings, persona hubs, llms.txt).
// Pages live in the site table docs_pages (supabase/2026-12-10-docs-pages.sql)
// and are edited in /admin/docs; reads are in src/lib/docs.ts.
//
// Pure module with NO imports (node:test loads it straight).

export type DocKind = "guide" | "use_case" | "persona";
export type DocStatus = "draft" | "published";

export type DocSummary = {
  slug: string;
  kind: DocKind;
  section: string;
  personas: string[];
  title: string;
  summary: string | null;
  position: number;
  updated_at: string;
};

export type DocPage = DocSummary & { id: number; status: DocStatus; body_md: string };

// ── "who are you?" ──────────────────────────────────────────────────────────

export type PersonaKey = "student" | "working" | "building" | "everyone";

export const PERSONAS: { key: PersonaKey; label: string; line: string }[] = [
  { key: "student", label: "student", line: "classes, due dates and an AI that already knows your courses" },
  { key: "working", label: "working", line: "meetings, projects and the same context in every AI you use at work" },
  { key: "building", label: "building", line: "founders and developers: your brain inside Claude Code, Cursor and your team" },
  { key: "everyone", label: "curious", line: "introduce yourself once, and every AI you use knows you" },
];

export const PERSONA_KEYS = PERSONAS.map((p) => p.key) as PersonaKey[];
export const isPersona = (k: string): k is PersonaKey => (PERSONA_KEYS as string[]).includes(k);

/** The persona hub's own page lives at for/<key>. */
export const personaSlug = (k: PersonaKey) => `for/${k}`;

// ── sections ────────────────────────────────────────────────────────────────

/** Sidebar order. A page in a section not listed here goes after these, A–Z. */
export const SECTIONS = [
  "get started",
  "using xyra",
  "together",
  "who are you?",
  "use cases",
  "connect your ai",
  "your brain",
  "connectors",
  "plans & limits",
  "privacy & control",
  "for ai tools",
  "faq",
] as const;

const sectionRank = (s: string) => {
  const i = (SECTIONS as readonly string[]).indexOf(s);
  return i === -1 ? SECTIONS.length : i;
};

/** Pages in reading order: section order, then position, then title. */
export function readingOrder<T extends Pick<DocSummary, "section" | "position" | "title">>(pages: readonly T[]): T[] {
  return [...pages].sort(
    (a, b) =>
      sectionRank(a.section) - sectionRank(b.section) ||
      a.section.localeCompare(b.section) ||
      a.position - b.position ||
      a.title.localeCompare(b.title),
  );
}

/** The sidebar: sections in order, each with its pages. */
export function navTree<T extends Pick<DocSummary, "section" | "position" | "title">>(pages: readonly T[]): { section: string; pages: T[] }[] {
  const out: { section: string; pages: T[] }[] = [];
  for (const p of readingOrder(pages)) {
    const last = out[out.length - 1];
    if (last && last.section === p.section) last.pages.push(p);
    else out.push({ section: p.section, pages: [p] });
  }
  return out;
}

/** The page before and after `slug` in reading order. */
export function prevNext<T extends Pick<DocSummary, "slug" | "section" | "position" | "title">>(pages: readonly T[], slug: string): { prev: T | null; next: T | null } {
  const list = readingOrder(pages);
  const i = list.findIndex((p) => p.slug === slug);
  if (i === -1) return { prev: null, next: null };
  return { prev: list[i - 1] ?? null, next: list[i + 1] ?? null };
}

/** Use cases a persona hub lists (its own hub page excluded). */
export function personaPages<T extends Pick<DocSummary, "kind" | "personas" | "section" | "position" | "title">>(pages: readonly T[], persona: string): T[] {
  return readingOrder(pages.filter((p) => p.kind !== "persona" && p.personas.includes(persona)));
}

// ── slugs and headings ──────────────────────────────────────────────────────

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)*$/;

/** Same rule as the table's check constraint. */
export const isValidDocSlug = (s: string) => SLUG_RE.test(s) && s.length <= 120;

/** "Connect your AI / Claude!" → "connect-your-ai/claude" (keeps the slashes). */
export function toDocSlug(input: string): string {
  return input
    .toLowerCase()
    .split("/")
    .map((seg) => seg.replace(/['"’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""))
    .filter(Boolean)
    .join("/")
    .slice(0, 120);
}

/** A heading's anchor id (the legal pages' rule: "2. What we keep" → "what-we-keep"). */
export const headingId = (s: string) =>
  s.toLowerCase().replace(/^\d+\.\s*/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** The page's h2s, for "on this page" (code fences skipped). */
export function headingsOf(md: string): { text: string; id: string }[] {
  const out: { text: string; id: string }[] = [];
  let fenced = false;
  for (const line of md.split("\n")) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    if (fenced) continue;
    const m = /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) {
      const text = m[1].replace(/[*_`]/g, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
      out.push({ text, id: headingId(text) });
    }
  }
  return out;
}

/**
 * Where a docs link points. Docs pages link to each other as "/connect/claude";
 * on docs.xyra.dev that's the path as is, anywhere else (localhost, a preview)
 * the docs sit under /docs.
 */
export function docHref(base: string, href: string): string {
  if (!href.startsWith("/") || href.startsWith("//")) return href;
  if (!base) return href;
  return href === "/" ? base : `${base}${href}`;
}

// ── the docs host ───────────────────────────────────────────────────────────

/**
 * Where a docs.xyra.dev path goes inside the app (src/middleware.ts), or null
 * to leave it alone: docs.xyra.dev/connect/claude → /docs/connect/claude,
 * /<slug>.md → the raw markdown, plus llms.txt, sitemap and robots.
 */
export function docsRewritePath(pathname: string): string | null {
  if (pathname.startsWith("/_next") || pathname.startsWith("/api/")) return null;
  if (pathname === "/docs" || pathname.startsWith("/docs/")) return null; // already inside
  if (pathname === "/llms.txt") return "/docs/llms.txt";
  if (pathname === "/llms-full.txt") return "/docs/llms-full.txt";
  if (pathname === "/sitemap.xml") return "/docs/sitemap.xml";
  if (pathname === "/robots.txt") return "/docs/robots.txt";
  const md = /^\/(.+)\.md$/.exec(pathname);
  if (md) return `/docs/md/${md[1]}`;
  if (/\.[a-z0-9]+$/i.test(pathname)) return null; // icons, images: the site's own files
  return pathname === "/" ? "/docs" : `/docs${pathname}`;
}

// ── llms.txt ────────────────────────────────────────────────────────────────

/** The llms.txt index (llmstxt.org): one line per page, linking its .md. */
export function llmsTxt(pages: readonly Pick<DocSummary, "slug" | "title" | "summary" | "section" | "position">[], origin: string): string {
  const lines = [
    "# xyra docs",
    "",
    "> xyra is one memory for every AI you use. Tell it about yourself once; Claude, ChatGPT, Gemini, Cursor and any MCP client read the same brain and can add to it.",
    "",
  ];
  for (const g of navTree(pages)) {
    lines.push(`## ${g.section}`, "");
    for (const p of g.pages) lines.push(`- [${p.title}](${origin}/${p.slug}.md)${p.summary ? `: ${p.summary}` : ""}`);
    lines.push("");
  }
  return lines.join("\n");
}

// ── pre-publish check ───────────────────────────────────────────────────────

// Public docs carry no admin or business details (the /whats-new rule, made
// lighter: "endpoint", "token", "track" are fine in a how-to). A warning in
// the admin Docs tab, never a block.
const DOCS_PRIVATE: [RegExp, string][] = [
  [/\badmin\b/i, "admin"],
  [/\b(promo|partner|club|sponsor)\s+codes?\b/i, "promo / partner codes"],
  [/\b(quwa|harvard|mib)\b/i, "a partner's name"],
  [/\b(investors?|fundrais\w*|mrr|revenue|runway|burn)\b/i, "business numbers"],
  [/\b(stripe|supabase|vercel|service[ _-]role|webhook|migration|cron)\b/i, "internal tooling"],
  [/\b(coming soon|soon|roadmap|next week)\b/i, "a promise about the future"],
  [/\b(waitlist|join the waitlist)\b/i, "the waitlist (retired)"],
];

/** What on a page looks private, one reason per kind found (empty = clean). */
export function docsLint(md: string): string[] {
  return DOCS_PRIVATE.filter(([re]) => re.test(md)).map(([, why]) => why);
}
