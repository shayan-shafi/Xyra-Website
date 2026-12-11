import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { parseDocInput } from "../validate";

// Admin-only: create or update a docs page (docs.xyra.dev). Under /admin so
// the path-scoped admin cookie is sent. Live on the docs within 5 minutes.
export async function POST(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!supabaseAdmin) return NextResponse.json({ error: "Site database not connected (missing service-role key)." }, { status: 501 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = parseDocInput(body);
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { id, ...row } = parsed.doc;

  const q = id
    ? supabaseAdmin.from("docs_pages").update(row).eq("id", id).select("*").maybeSingle()
    : supabaseAdmin.from("docs_pages").insert(row).select("*").maybeSingle();
  const { data, error } = await q;
  if (error) {
    if (error.code === "23505") return NextResponse.json({ error: `A page at "${row.slug}" already exists.` }, { status: 409 });
    console.error("docs save:", error.message);
    return NextResponse.json({ error: `Save failed: ${error.message}` }, { status: 500 });
  }
  return NextResponse.json({ saved: true, page: data });
}
