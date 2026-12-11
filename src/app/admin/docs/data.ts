import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { DocPage } from "@/lib/docsModel";

// Every docs page (drafts too) for the admin Docs tab, plus 30-day views per
// page from analytics `pageview` events (docs.xyra.dev paths arrive as /docs/<slug>).

export type DocsAdminData = { pages: DocPage[]; views: Record<string, number> };

export async function fetchDocsAdminData(): Promise<DocsAdminData | null> {
  if (!supabaseAdmin) return null;
  const { data, error } = await supabaseAdmin.from("docs_pages").select("*").order("section").order("position").limit(1000);
  if (error) throw new Error(error.message);

  const views: Record<string, number> = {};
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const PAGE = 1000;
  for (let from = 0; from < 50_000; from += PAGE) {
    const { data: rows, error: e } = await supabaseAdmin
      .from("analytics_events")
      .select("path")
      .eq("event_name", "pageview")
      .like("path", "/docs/%")
      .gte("created_at", since)
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (e) {
      console.error("docs views:", e.message);
      break;
    }
    for (const r of (rows ?? []) as { path: string | null }[]) {
      const slug = (r.path ?? "").replace(/^\/docs\//, "").replace(/[?#].*$/, "").replace(/\/$/, "");
      if (slug) views[slug] = (views[slug] ?? 0) + 1;
    }
    if ((rows ?? []).length < PAGE) break;
  }
  return { pages: (data ?? []) as DocPage[], views };
}
