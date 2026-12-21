import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { parseExperiment } from "@/lib/experiments";

// Admin-only: add an experiment, or change one ({ id } given).

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;

export async function POST(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!supabaseAdmin) return NextResponse.json({ error: "Website database not connected" }, { status: 500 });

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const parsed = parseExperiment(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const id = typeof body?.id === "string" && UUID.test(body.id) ? body.id : null;
  const q = id
    ? supabaseAdmin.from("admin_experiments").update({ ...parsed.value, updated_at: new Date().toISOString() }).eq("id", id).select("id").single()
    : supabaseAdmin.from("admin_experiments").insert(parsed.value).select("id").single();
  const { data, error } = await q;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, id: data?.id ?? id });
}
