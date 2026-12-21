import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { hidesNobody, isTeamOrTest, widenHidden, withHandoffVisitors, type HiddenScope, type HiddenSet } from "@/lib/teamAccounts";
import { cached } from "@/lib/ttlCache";

// Server-only: the "hidden from stats" list (site table admin_hidden_people,
// supabase/migrations/2026-12-03-admin-hidden-people.sql). Every admin tab
// passes it to isExcluded() in src/lib/teamAccounts.ts.
//
// Until that migration is run the table doesn't exist: we treat the list as
// empty, log it once per server instance, and the Hide button says so.

export type HiddenPerson = { email: string; userId: string | null; reason: string | null; hiddenAt: string | null };
export type HiddenPeople = HiddenSet & { rows: HiddenPerson[]; /** false = table missing or unreadable */ ready: boolean };

export const HIDDEN_TABLE = "admin_hidden_people";

/** Postgres "undefined_table", or PostgREST's "not in the schema cache". */
export function isMissingTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return err.code === "42P01" || err.code === "PGRST205" || /does not exist|schema cache/i.test(err.message ?? "");
}

let warned = false;

export async function loadHiddenPeople(): Promise<HiddenPeople> {
  const empty: HiddenPeople = { emails: new Set(), userIds: new Set(), rows: [], ready: false };
  if (!supabaseAdmin) return empty;
  try {
    const { data, error } = await supabaseAdmin.from(HIDDEN_TABLE).select("email, user_id, reason, hidden_at").order("hidden_at", { ascending: false }).range(0, 9999);
    if (error) {
      if (!warned) {
        warned = true;
        console.warn(
          isMissingTableError(error)
            ? `admin: ${HIDDEN_TABLE} doesn't exist yet (run supabase/migrations/2026-12-03-admin-hidden-people.sql); nobody is hidden`
            : `admin/${HIDDEN_TABLE}: ${error.message}`,
        );
      }
      return empty;
    }
    const rows: HiddenPerson[] = (data ?? []).map((r) => ({
      email: String(r.email ?? "").trim().toLowerCase(),
      userId: (r.user_id as string | null) ?? null,
      reason: (r.reason as string | null) ?? null,
      hiddenAt: (r.hidden_at as string | null) ?? null,
    }));
    return {
      emails: new Set(rows.map((r) => r.email).filter(Boolean)),
      userIds: new Set(rows.map((r) => r.userId).filter((x): x is string => !!x)),
      rows,
      ready: true,
    };
  } catch (e) {
    if (!warned) {
      warned = true;
      console.warn(`admin/${HIDDEN_TABLE}:`, e);
    }
    return empty;
  }
}

/**
 * The hidden list widened to everything that leads back to a hidden person
 * (widenHidden in src/lib/teamAccounts.ts): their app user ids and emails via
 * `accounts`, and, with `visitors`, their site visitor ids from their sign-up
 * attribution and from the handoff_requests rows that are theirs (one small
 * read, skipped when nobody is hidden).
 */
export async function hiddenScope(
  hidden: HiddenSet,
  accounts: Parameters<typeof widenHidden>[1],
  opts: { visitors?: boolean } = {},
): Promise<HiddenScope> {
  const scope = await hiddenPeopleScope(hidden, accounts, opts);
  if (!opts.visitors) return scope;
  // Team browsers' visits are never traffic (Cole, 2026-12-21): any browser
  // that has opened /admin (its events there carry its visitor id; since
  // 2026-12-21 opening /admin also turns tracking off in it, AdminShell), and
  // the visitor ids team and test accounts signed up with.
  const team = new Set(await teamBrowsers());
  for (const a of accounts ?? []) {
    if (!isTeamOrTest(a.email ?? "")) continue;
    const vid = (a.user_metadata?.signup_attribution as Record<string, unknown> | undefined)?.ft_vid;
    if (typeof vid === "string" && vid) team.add(vid.toLowerCase());
  }
  if (team.size === 0) return scope;
  return { ...scope, visitorIds: new Set([...Array.from(scope.visitorIds), ...Array.from(team)]) };
}

/** Visitor ids that have ever loaded an /admin page: the team's own browsers. */
export function teamBrowsers(): Promise<string[]> {
  return cached("admin:team-browsers", 10 * 60_000, async () => {
    if (!supabaseAdmin) return [];
    const { data, error } = await supabaseAdmin.from("analytics_events").select("visitor_id").like("path", "/admin%").limit(20000);
    if (error) {
      console.error("admin/team browsers:", error.message);
      return [];
    }
    return Array.from(new Set((data ?? []).map((r: { visitor_id: string | null }) => (r.visitor_id ?? "").toLowerCase()).filter(Boolean)));
  });
}

async function hiddenPeopleScope(
  hidden: HiddenSet,
  accounts: Parameters<typeof widenHidden>[1],
  opts: { visitors?: boolean },
): Promise<HiddenScope> {
  const scope = widenHidden(hidden, accounts);
  if (!opts.visitors || hidesNobody(scope) || !supabaseAdmin) return scope;
  const db = supabaseAdmin;
  const emails = Array.from(scope.emails);
  const tokens = Array.from(scope.handoffTokens);
  type Row = { email: string | null; token: string | null; visitor_id: string | null };
  try {
    const reads = await Promise.all([
      emails.length ? db.from("handoff_requests").select("email, token, visitor_id").in("email", emails).limit(1000) : null,
      tokens.length ? db.from("handoff_requests").select("email, token, visitor_id").in("token", tokens).limit(1000) : null,
    ]);
    const rows: Row[] = [];
    for (const r of reads) {
      if (!r) continue;
      if (r.error) console.error("admin/hidden handoff_requests:", r.error.message);
      else rows.push(...((r.data ?? []) as Row[]));
    }
    return withHandoffVisitors(scope, rows);
  } catch (e) {
    console.error("admin/hidden handoff_requests:", e);
    return scope;
  }
}
