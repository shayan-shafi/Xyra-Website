import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { MANUAL_TABLE, SCORECARD, manualKey, type ScoreKey } from "@/lib/scorecard";

// Admin-only: set a typed-in scorecard count (direct outreach) for the current period.

export const dynamic = "force-dynamic";

const MANUAL = new Set<string>(SCORECARD.rows.filter((r) => r.manual).map((r) => r.key));

export async function POST(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!supabaseAdmin) return NextResponse.json({ error: "Website database not connected" }, { status: 500 });
  const body = (await request.json().catch(() => null)) as { key?: unknown; value?: unknown } | null;
  const key = typeof body?.key === "string" && MANUAL.has(body.key) ? (body.key as ScoreKey) : null;
  const value = typeof body?.value === "number" ? body.value : Number(body?.value);
  if (!key) return NextResponse.json({ error: "Not a typed-in row" }, { status: 400 });
  if (!Number.isInteger(value) || value < 0 || value > 1_000_000) return NextResponse.json({ error: "Enter a whole number" }, { status: 400 });
  const { error } = await supabaseAdmin.from(MANUAL_TABLE).upsert({ key: manualKey(key), value, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
