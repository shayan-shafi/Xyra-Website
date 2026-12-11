// The admin Docs tab's save rules, pure so tests can load them.
import { SECTIONS, isPersona, isValidDocSlug, toDocSlug, type DocKind, type DocStatus } from "../../../lib/docsModel.ts";

export type DocInput = {
  id: number | null;
  slug: string;
  kind: DocKind;
  section: string;
  personas: string[];
  title: string;
  summary: string | null;
  body_md: string;
  position: number;
  status: DocStatus;
};

const KINDS: DocKind[] = ["guide", "use_case", "persona"];

/** A save request → a clean row, or the first thing wrong with it. */
export function parseDocInput(body: Record<string, unknown>): { ok: true; doc: DocInput } | { ok: false; error: string } {
  const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const title = str(body.title);
  if (!title) return { ok: false, error: "Title is required." };
  const slug = toDocSlug(str(body.slug) || title);
  if (!isValidDocSlug(slug)) return { ok: false, error: `"${slug}" isn't a valid path: lowercase words, dashes and slashes only.` };
  const kind = (KINDS as string[]).includes(str(body.kind)) ? (str(body.kind) as DocKind) : "guide";
  const personas = Array.isArray(body.personas) ? [...new Set((body.personas as unknown[]).map((p) => String(p).trim()).filter(isPersona))] : [];
  if (kind === "persona") {
    const key = slug.replace(/^for\//, "");
    if (!slug.startsWith("for/") || !isPersona(key)) return { ok: false, error: "A persona hub's path is for/student, for/working, for/building or for/everyone." };
  }
  const section = str(body.section).toLowerCase() || (kind === "use_case" ? "use cases" : kind === "persona" ? "who are you?" : SECTIONS[0]);
  const position = Number.isFinite(Number(body.position)) ? Math.round(Number(body.position)) : 100;
  return {
    ok: true,
    doc: {
      id: typeof body.id === "number" ? body.id : null,
      slug,
      kind,
      section,
      personas,
      title,
      summary: str(body.summary) || null,
      body_md: typeof body.body_md === "string" ? body.body_md : "",
      position,
      status: str(body.status) === "published" ? "published" : "draft",
    },
  };
}
