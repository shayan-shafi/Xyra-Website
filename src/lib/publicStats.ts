import { aiTokensOnly } from "@/lib/agentTokens";
import { fetchAll } from "@/lib/fetchAll";
import { loadHiddenPeople } from "@/lib/hiddenPeople";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { isExcluded } from "@/lib/teamAccounts";
import { cached } from "@/lib/ttlCache";
import { publicView } from "@/lib/publicShips";
import { dedupeShipped } from "@/lib/shippedList";

// Server-only: the PUBLIC reads behind shayanshafi.com (api/public/*) and
// xyra.dev/whats-new (publicChangelog).
// Everything here leaves the building, so each function returns aggregates or
// hand-picked fields and nothing else: no ids, emails, shas, commit text or
// notes. Counts follow the admin rule (team, test and hidden people left out)
// so the public number never beats what /admin says. Both are cached for an
// hour per server instance on top of the CDN's s-maxage, so the app database
// (Nano) sees about one read an hour.

const HOUR = 60 * 60 * 1000;

export type PublicStats = {
  /** real people with an account */
  accounts: number;
  /** memories across those accounts, on the app's own meter (fact = 1, board row = 1, note = 280 chars) */
  memories: number;
  /** outside AIs (Claude, ChatGPT, …) connected to a brain and used at least once */
  aiConnections: number;
  generatedAt: string;
};

export async function publicStats(): Promise<PublicStats | null> {
  const app = supabaseAppAdmin;
  if (!app) return null;
  return cached("public/stats", HOUR, async () => {
    const [users, usage, tokens, hidden] = await Promise.all([
      fetchAll<{ auth_id: string | null; email: string | null }>((from, to) => app.from("users").select("auth_id, email").range(from, to), "public/users"),
      fetchAll<{ user_id: string; total: number }>((from, to) => app.rpc("memory_usage_all").range(from, to), "public/memory_usage_all"),
      fetchAll<{ user_id: string; name: string | null }>(
        (from, to) => app.from("agent_tokens").select("user_id, name").not("last_used_at", "is", null).range(from, to),
        "public/agent_tokens",
      ),
      loadHiddenPeople(),
    ]);
    // A failed read returns [] from fetchAll; never publish a zero.
    if (users.length === 0) throw new Error("public/stats: no users read");

    const real = new Set<string>();
    for (const u of users) if (u.auth_id && !isExcluded(u.email, hidden, u.auth_id)) real.add(u.auth_id);

    const memories = usage.reduce((n, r) => n + (real.has(r.user_id) ? Number(r.total) || 0 : 0), 0);
    const aiConnections = aiTokensOnly(tokens).filter((t) => real.has(t.user_id)).length;
    return { accounts: real.size, memories, aiConnections, generatedAt: new Date().toISOString() };
  });
}

export type PublicShip = {
  shippedAt: string;
  /** where it went: the phone app, the web app, or the brain's server side */
  surface: "phone" | "web" | "server";
  headline: string;
  /** the summary's "new" items only, never fixes or under-the-hood notes */
  items: string[];
  /** docs.xyra.dev page that explains it (ship_events.docs_slug), when set */
  docs?: string;
};

const SURFACE: Record<string, PublicShip["surface"]> = { phone: "phone", web: "web", functions: "server" };

export type PublicShipped = {
  ships: PublicShip[];
  /** releases per day (any surface, website included) for the last `DAYS` days, oldest first, UTC dates */
  days: { date: string; count: number }[];
};

const DAYS = 84;

type Summary = { headline?: unknown; items?: { type?: unknown; text?: unknown }[] } | null;

/** The summary's "new" lines (never fixes or under-the-hood notes). */
const newItems = (summary: Summary) =>
  (summary?.items ?? [])
    .filter((i) => i?.type === "new" && typeof i.text === "string" && i.text.trim())
    .map((i) => String(i.text).trim());

export async function publicShipped(limit = 8): Promise<PublicShipped | null> {
  const site = supabaseAdmin;
  if (!site) return null;
  return cached(`public/shipped/${limit}`, HOUR, async () => {
    const since = new Date(Date.now() - DAYS * 24 * HOUR);
    since.setUTCHours(0, 0, 0, 0);
    const recent = await site
      .from("ship_events")
      .select("shipped_at")
      .eq("status", "live")
      .gte("shipped_at", since.toISOString())
      .range(0, 4999);
    if (recent.error) throw new Error(`public/shipped/days: ${recent.error.message}`);
    const perDay = new Map<string, number>();
    for (const r of recent.data ?? []) {
      const d = String(r.shipped_at).slice(0, 10);
      perDay.set(d, (perDay.get(d) ?? 0) + 1);
    }
    const days: PublicShipped["days"] = [];
    for (let i = 0; i <= DAYS; i++) {
      const date = new Date(since.getTime() + i * 24 * HOUR).toISOString().slice(0, 10);
      days.push({ date, count: perDay.get(date) ?? 0 });
    }

    const { data, error } = await site
      .from("ship_events")
      .select("kind, shipped_at, summary")
      .eq("status", "live")
      .in("kind", Object.keys(SURFACE))
      .not("summary", "is", null)
      .order("shipped_at", { ascending: false })
      .limit(limit * 3);
    if (error) throw new Error(`public/shipped: ${error.message}`);

    const out: PublicShip[] = [];
    for (const row of data ?? []) {
      const summary = row.summary as { headline?: unknown; items?: { type?: unknown; text?: unknown }[] } | null;
      const headline = typeof summary?.headline === "string" ? summary.headline.trim() : "";
      if (!headline) continue;
      const items = newItems(summary);
      // Public-safe only (src/lib/publicShips.ts): no codes, tracking, admin or people.
      const ship = publicView({ shippedAt: String(row.shipped_at), surface: SURFACE[String(row.kind)], headline, items });
      if (!ship) continue;
      out.push(ship);
      if (out.length >= limit) break;
    }
    return { ships: out, days };
  });
}

// ── xyra.dev/whats-new ──────────────────────────────────────────────────────

export type PublicChangelog = {
  /** newest first: app releases only, public-safe, same-day repeats collapsed */
  ships: PublicShip[];
  /** how far back the list goes (ISO) */
  since: string;
};

const CHANGELOG_DAYS = 180;

/**
 * Every app release of the last ~6 months for the public "what's new" page:
 * phone, web app and brain (server) only, never the marketing site or admin.
 * One feature that went out as a web + server release on the same day shows
 * once (src/lib/shippedList.ts dedupeShipped, the investor email's rule), and
 * each release passes the public filter (src/lib/publicShips.ts).
 */
export async function publicChangelog(): Promise<PublicChangelog | null> {
  const site = supabaseAdmin;
  if (!site) return null;
  return cached("public/changelog", HOUR, async () => {
    const since = new Date(Date.now() - CHANGELOG_DAYS * 24 * HOUR).toISOString();
    const read = (cols: string) =>
      site
        .from("ship_events")
        .select(cols)
        .eq("status", "live")
        .in("kind", Object.keys(SURFACE))
        .not("summary", "is", null)
        .gte("shipped_at", since)
        .order("shipped_at", { ascending: false })
        .limit(600);
    // docs_slug arrives with supabase/2026-12-11-ship-events-docs-slug.sql; until
    // it's there, the page still lists every release, just without docs links.
    type Row = { id: number; kind: string; shipped_at: string; summary: unknown; docs_slug?: string | null };
    let res = await read("id, kind, shipped_at, summary, docs_slug");
    if (res.error && /docs_slug/.test(res.error.message)) res = await read("id, kind, shipped_at, summary");
    if (res.error) throw new Error(`public/changelog: ${res.error.message}`);
    const data = res.data as unknown as Row[] | null;

    const rows = (data ?? []).flatMap((row) => {
      const summary = row.summary as Summary;
      const headline = typeof summary?.headline === "string" ? summary.headline.trim() : "";
      const docs = typeof row.docs_slug === "string" && row.docs_slug ? row.docs_slug : null;
      const ship = publicView({ id: Number(row.id), kind: String(row.kind), at: String(row.shipped_at), headline, items: newItems(summary), docs }, 6);
      return ship ? [ship] : [];
    });
    const ships = dedupeShipped(rows).map((r) => ({ shippedAt: r.at, surface: SURFACE[r.kind], headline: r.headline, items: r.items ?? [], ...(r.docs ? { docs: r.docs } : {}) }));
    return { ships, since };
  });
}
