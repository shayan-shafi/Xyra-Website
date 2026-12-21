// The Snapshot's baseline (Cole, 2026-12-21): the KPIs of one fixed week,
// Mon Dec 14 – Sun Dec 20 2026 (Chicago), so every tile can show where it started.
// SERVER-ONLY.
//
// Frozen once in the site table kpi_baseline (supabase/migrations/
// 2026-12-21-outreach-audience-and-baseline.sql): the first Snapshot load
// after the week ends computes it with computeKpis and saves it; after that
// it's read back and never changes, even as those accounts keep activating.
// Until then (or while the table isn't there) it's computed live and marked
// provisional.

import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { cached } from "@/lib/ttlCache";
import { chicagoMidnightIso } from "@/lib/kpiWindows";
import { computeKpis } from "@/lib/kpiSnapshot";
import type { KpiKey } from "@/lib/kpiDefs";

// A Monday–Sunday week (Cole, 2026-12-21): the same weeks as the Snapshot's
// chart and its "Last wk" range, so the baseline is a number the page shows.
export const BASELINE_WINDOW = { fromDay: "2026-12-14", toDay: "2026-12-21", label: "Dec 14–20" } as const;
const TABLE = "kpi_baseline";
const ID = "main";

export type KpiBaseline = {
  label: string;
  /** Saved for good. False = computed live (week not over yet, or the table isn't set up). */
  frozen: boolean;
  kpis: Partial<Record<KpiKey, number | null>>;
};

const isMissing = (e: { code?: string; message?: string } | null) => !!e && (e.code === "42P01" || e.code === "PGRST205" || /kpi_baseline/i.test(e.message ?? ""));

export function loadBaseline(): Promise<KpiBaseline | null> {
  return cached("kpi:baseline", 3 * 60_000, readBaseline);
}

async function readBaseline(): Promise<KpiBaseline | null> {
  const fromIso = chicagoMidnightIso(BASELINE_WINDOW.fromDay);
  const toIso = chicagoMidnightIso(BASELINE_WINDOW.toDay);
  let tableOk = false;
  if (supabaseAdmin) {
    const { data, error } = await supabaseAdmin.from(TABLE).select("kpis").eq("id", ID).maybeSingle();
    if (!error) {
      tableOk = true;
      if (data?.kpis) return { label: BASELINE_WINDOW.label, frozen: true, kpis: data.kpis as KpiBaseline["kpis"] };
    } else if (!isMissing(error)) {
      console.error("kpi baseline read:", error.message);
    }
  }
  try {
    const snap = await computeKpis({ fromIso, toIso });
    const kpis = Object.fromEntries(Object.entries(snap.kpis).map(([k, v]) => [k, v.value])) as KpiBaseline["kpis"];
    // Freeze only once the week is over and every source answered.
    const complete = snap.sources.site && snap.sources.app && snap.sources.stripe && snap.notes.length === 0;
    if (tableOk && Date.now() >= Date.parse(toIso) && complete && supabaseAdmin) {
      const { error } = await supabaseAdmin
        .from(TABLE)
        .insert({ id: ID, from_day: BASELINE_WINDOW.fromDay, to_day: BASELINE_WINDOW.toDay, kpis });
      // 23505: another load froze it first; read that one next time.
      if (!error || error.code === "23505") return { label: BASELINE_WINDOW.label, frozen: !error, kpis };
      console.error("kpi baseline freeze:", error.message);
    }
    return { label: BASELINE_WINDOW.label, frozen: false, kpis };
  } catch (e) {
    console.error("kpi baseline:", e);
    return null;
  }
}
