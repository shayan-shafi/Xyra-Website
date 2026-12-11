import { headers } from "next/headers";
import { unstable_noStore as noStore } from "next/cache";
import { supabase } from "@/lib/supabase";
import { cached } from "@/lib/ttlCache";
import type { DocPage, DocSummary } from "@/lib/docsModel";

// docs.xyra.dev reads. Public pages go through the anon client, which RLS
// limits to PUBLISHED rows (supabase/2026-12-10-docs-pages.sql); the admin
// Docs tab reads and writes with the service role (src/app/admin/docs).
// Cached 5 minutes per server instance, so an edit in the admin is live
// within 5 minutes with no deploy.

const TTL = 5 * 60_000;
const LIST = "slug, kind, section, personas, title, summary, position, updated_at";

/** Every published page without its body (sidebar, search, cards). */
export async function publishedDocs(): Promise<DocSummary[]> {
  return (await publishedDocsFull()).map(({ id: _id, status: _s, body_md: _b, ...rest }) => rest);
}

/** One published page (served from the full cached list: one cache key for all pages). */
export async function publishedDoc(slug: string): Promise<DocPage | null> {
  return (await publishedDocsFull()).find((p) => p.slug === slug) ?? null;
}

/** Every published page with its body (llms-full and .md exports). */
export async function publishedDocsFull(): Promise<DocPage[]> {
  // Never Next's fetch cache: it kept supabase reads for a year, so admin edits
  // never showed. The 5-minute cache below is the only one.
  noStore();
  if (!supabase) return [];
  const db = supabase;
  return cached("docs:full", TTL, async () => {
    const { data, error } = await db.from("docs_pages").select(`id, status, body_md, ${LIST}`).eq("status", "published").limit(1000);
    if (error) {
      console.error("docs full:", error.message);
      return [];
    }
    return (data ?? []) as DocPage[];
  });
}

/** True when the request came in on the docs host (docs.xyra.dev, docs.localhost). */
export function onDocsHost(): boolean {
  const host = (headers().get("host") ?? "").toLowerCase();
  return host.startsWith("docs.");
}

/** Prefix for links between docs pages: "" on the docs host, "/docs" elsewhere. */
export const docsBase = () => (onDocsHost() ? "" : "/docs");
