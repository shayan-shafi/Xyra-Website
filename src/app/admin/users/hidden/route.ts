import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { isValidEmail } from "@/lib/emailValidation";
import { clearCached } from "@/lib/ttlCache";
import { HIDDEN_TABLE, isMissingTableError, loadHiddenPeople } from "@/lib/hiddenPeople";

// Hide / unhide a person from every admin number (and from real email sends).
//   GET                                   the hidden list
//   POST   { email, userId?, reason? }    hide (upsert)
//   DELETE { email }                      unhide
// Admin cookie required. Writes only the site table admin_hidden_people; it
// never touches the person's account or waitlist row.

export const dynamic = "force-dynamic";

// Analytics and Funnel keep each range for 3 minutes (ttlCache); drop them so
// a hide/unhide shows on the next load (this server instance; others catch up
// within the 3 minutes).
function forgetCachedStats() {
  clearCached("analytics:");
  clearCached("funnel:");
}

const SETUP = "Hiding needs a one-time setup: run supabase/migrations/2026-12-03-admin-hidden-people.sql in the site Supabase project.";

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = await request.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export async function GET() {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const hidden = await loadHiddenPeople();
  return NextResponse.json({ ready: hidden.ready, hidden: hidden.rows });
}

export async function POST(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!supabaseAdmin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not configured." }, { status: 500 });
  const body = await readBody(request);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !email.includes("@") || email.length > 254) return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
  const userId = typeof body?.userId === "string" && body.userId.trim() && !body.userId.startsWith("wl:") ? body.userId.trim().slice(0, 100) : null;
  const reason = typeof body?.reason === "string" && body.reason.trim() ? body.reason.trim().slice(0, 300) : null;

  const { error } = await supabaseAdmin.from(HIDDEN_TABLE).upsert({ email, user_id: userId, reason, hidden_at: new Date().toISOString() }, { onConflict: "email" });
  if (error) {
    if (isMissingTableError(error)) return NextResponse.json({ error: SETUP, setupNeeded: true }, { status: 503 });
    return NextResponse.json({ error: `Couldn't hide: ${error.message}` }, { status: 500 });
  }
  forgetCachedStats();
  return NextResponse.json({ hidden: true, email, validAddress: isValidEmail(email) });
}

export async function DELETE(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!supabaseAdmin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not configured." }, { status: 500 });
  const body = await readBody(request);
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email) return NextResponse.json({ error: "email is required." }, { status: 400 });

  const { error } = await supabaseAdmin.from(HIDDEN_TABLE).delete().eq("email", email);
  if (error) {
    if (isMissingTableError(error)) return NextResponse.json({ error: SETUP, setupNeeded: true }, { status: 503 });
    return NextResponse.json({ error: `Couldn't unhide: ${error.message}` }, { status: 500 });
  }
  forgetCachedStats();
  return NextResponse.json({ hidden: false, email });
}
