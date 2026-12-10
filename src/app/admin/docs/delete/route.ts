import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

// Admin-only: delete a docs page for good (unpublish keeps it as a draft instead).
export async function POST(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!supabaseAdmin) return NextResponse.json({ error: "Site database not connected." }, { status: 501 });
  const { id } = (await request.json().catch(() => ({}))) as { id?: unknown };
  if (typeof id !== "number") return NextResponse.json({ error: "Missing id." }, { status: 400 });
  const { error } = await supabaseAdmin.from("docs_pages").delete().eq("id", id);
  if (error) return NextResponse.json({ error: `Delete failed: ${error.message}` }, { status: 500 });
  return NextResponse.json({ deleted: true });
}
