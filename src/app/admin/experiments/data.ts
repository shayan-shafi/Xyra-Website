import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { fetchAll } from "@/lib/fetchAll";
import type { ExperimentRow } from "@/lib/experiments";

// Data layer for Tools → Experiments: admin_experiments in the WEBSITE project
// (supabase/migrations/2026-12-21-admin-experiments.sql).

export type ExperimentsData = { rows: ExperimentRow[]; tableMissing: boolean; notConnected: boolean };

const toNum = (v: unknown) => (v == null ? null : Number(v));

export async function fetchExperiments(): Promise<ExperimentsData> {
  if (!supabaseAdmin) return { rows: [], tableMissing: false, notConnected: true };
  let missing = false;
  let failed: string | null = null;
  const raw = await fetchAll<Record<string, unknown>>(async (from, to) => {
    const r = await supabaseAdmin!.from("admin_experiments").select("*")
      .order("started_on", { ascending: false }).order("created_at", { ascending: false }).order("id").range(from, to);
    if (r.error) {
      if (/admin_experiments|schema cache|does not exist/.test(r.error.message)) missing = true;
      else failed = r.error.message;
    }
    return r;
  }, "admin_experiments");
  // A log that silently reads as empty would invite re-entering everything.
  if (failed) throw new Error(failed);
  // numeric columns come back as strings from PostgREST.
  const rows = raw.map((r) => ({
    ...(r as unknown as ExperimentRow),
    from_pct: Number(r.from_pct),
    to_pct: Number(r.to_pct),
    result_pct: toNum(r.result_pct),
  }));
  return { rows, tableMissing: missing, notConnected: false };
}
