import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isAdminRequest } from "@/lib/adminApiAuth";

// Delete ONE row from the site waitlist table (a test or junk sign-up).
//   DELETE { id, email, confirm: "delete" }
// Both id and email must match the same row, so a stale page can't delete the
// wrong person. App accounts are never deleted from here (that belongs in the
// app); hide them instead. Admin cookie required.

export const dynamic = "force-dynamic";

const DELETE_PHRASE = "delete";

export async function DELETE(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!supabaseAdmin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not configured." }, { status: 500 });

  let body: { id?: unknown; email?: unknown; confirm?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const id = typeof body.id === "number" ? body.id : Number(body.id);
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!Number.isInteger(id) || id <= 0 || !email) return NextResponse.json({ error: "id and email are required." }, { status: 400 });
  if (body.confirm !== DELETE_PHRASE) return NextResponse.json({ error: `Type "${DELETE_PHRASE}" to confirm.` }, { status: 400 });

  const { data: row, error: readErr } = await supabaseAdmin.from("waitlist").select("id, email").eq("id", id).maybeSingle();
  if (readErr) return NextResponse.json({ error: `Couldn't read the waitlist: ${readErr.message}` }, { status: 500 });
  if (!row) return NextResponse.json({ error: "That waitlist row is already gone." }, { status: 404 });
  if (String(row.email ?? "").trim().toLowerCase() !== email) return NextResponse.json({ error: "That row's email changed. Reload and try again." }, { status: 409 });

  const { error } = await supabaseAdmin.from("waitlist").delete().eq("id", id);
  if (error) return NextResponse.json({ error: `Couldn't delete: ${error.message}` }, { status: 500 });
  return NextResponse.json({ deleted: true, id, email });
}
