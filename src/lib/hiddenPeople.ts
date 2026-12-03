import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { HiddenSet } from "@/lib/teamAccounts";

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
