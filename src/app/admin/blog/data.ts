import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { BlogPost } from "@/lib/blog";

// Data layer for the admin Blog dashboard. Reads/writes go through the SITE's
// service-role client (supabaseAdmin) — same project as analytics/waitlist, a
// different project from the app DB used by the Feedback tab. Returns null when
// the service-role key isn't configured, so the page can show a setup notice
// instead of crashing (mirrors the Feedback dashboard's behavior).

export interface AdminBlogPost extends BlogPost {
  /** Lifetime pageviews for /blog/<slug>, derived from analytics_events. */
  views: number;
  /** Pageviews in the last 30 days, and in the 30 days before that. */
  views30: number;
  viewsPrev30: number;
}

export interface BlogAdminData {
  counts: {
    total: number;
    published: number;
    drafts: number;
    totalViews: number;
    views30: number;
    viewsPrev30: number;
  };
  posts: AdminBlogPost[];
  /** Set when the posts query failed (the page shows it instead of an empty list). */
  error?: string;
  generatedAt: number;
}

// PostgREST caps each response at ~1000 rows; page through so a growing
// analytics_events table doesn't silently truncate the view tallies.
const PAGE = 1000;

type ViewCounts = { all: number; last30: number; prev30: number };
const DAY = 86_400_000;

/** slug → pageview counts, from analytics `pageview` events on /blog/<slug>. */
async function fetchViewsBySlug(now: number): Promise<Map<string, ViewCounts>> {
  const views = new Map<string, ViewCounts>();
  if (!supabaseAdmin) return views;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabaseAdmin
      .from("analytics_events")
      .select("path, created_at")
      .eq("event_name", "pageview")
      .like("path", "/blog/%")
      .order("id", { ascending: true }) // stable pages: no skipped or repeated rows
      .range(from, from + PAGE - 1);
    if (error) {
      console.error("blog views fetch:", error.message);
      break;
    }
    const rows = data ?? [];
    for (const r of rows) {
      const path: string = r.path ?? "";
      // Only exact post paths (/blog/<slug>), not the index or nested junk.
      const m = path.match(/^\/blog\/([^/?#]+)\/?$/);
      if (!m) continue;
      const v = views.get(m[1]) ?? { all: 0, last30: 0, prev30: 0 };
      v.all += 1;
      const age = now - Date.parse(r.created_at ?? "");
      if (age < 30 * DAY) v.last30 += 1;
      else if (age < 60 * DAY) v.prev30 += 1;
      views.set(m[1], v);
    }
    if (rows.length < PAGE) break;
  }
  return views;
}

export async function fetchBlogAdminData(): Promise<BlogAdminData | null> {
  if (!supabaseAdmin) return null;
  const now = Date.now();

  const [{ data: postRows, error }, viewsBySlug] = await Promise.all([
    supabaseAdmin
      .from("blog_posts")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(1000),
    fetchViewsBySlug(now),
  ]);

  if (error) {
    console.error("fetchBlogAdminData:", error.message);
    return {
      counts: { total: 0, published: 0, drafts: 0, totalViews: 0, views30: 0, viewsPrev30: 0 },
      posts: [],
      error: error.message,
      generatedAt: now,
    };
  }

  const posts: AdminBlogPost[] = (postRows ?? []).map((p) => {
    const v = viewsBySlug.get(p.slug);
    return { ...(p as BlogPost), views: v?.all ?? 0, views30: v?.last30 ?? 0, viewsPrev30: v?.prev30 ?? 0 };
  });

  return {
    counts: {
      total: posts.length,
      published: posts.filter((p) => p.status === "published").length,
      drafts: posts.filter((p) => p.status === "draft").length,
      totalViews: posts.reduce((sum, p) => sum + p.views, 0),
      views30: posts.reduce((sum, p) => sum + p.views30, 0),
      viewsPrev30: posts.reduce((sum, p) => sum + p.viewsPrev30, 0),
    },
    posts,
    generatedAt: now,
  };
}
