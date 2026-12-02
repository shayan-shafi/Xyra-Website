import type { SupabaseClient } from "@supabase/supabase-js";
import type { ActivationViewRow } from "./activation";

// Reads public.user_activation_v1 from the app project (service role).
// Returns null when the view isn't there yet (migration not applied) or the
// read fails for any reason: callers then build everything from row
// timestamps (activation.ts), so the page never breaks on this.

const PAGE = 1000;

export async function fetchActivationView(app: SupabaseClient): Promise<Map<string, ActivationViewRow> | null> {
  const out = new Map<string, ActivationViewRow>();
  try {
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await app.from("user_activation_v1").select("*").range(from, from + PAGE - 1);
      if (error) {
        // 42P01 / PGRST205 = no such relation: expected until the app migration ships.
        const missing = error.code === "42P01" || error.code === "PGRST205" || /does not exist|could not find/i.test(error.message);
        if (!missing) console.error("admin/user_activation_v1:", error.message);
        return null;
      }
      const rows = (data ?? []) as ActivationViewRow[];
      for (const r of rows) if (r?.user_id) out.set(r.user_id, r);
      if (rows.length < PAGE) break;
    }
  } catch (e) {
    console.error("admin/user_activation_v1:", e);
    return null;
  }
  return out;
}
