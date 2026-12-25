import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { isValidEmail } from "@/lib/emailValidation";
import { loadOptOuts, optOut } from "@/lib/emailOptOuts";

// Who asked us to stop (Email Ops → Opted out).
//   GET   the list
//   POST  { email }: opt someone out by hand, e.g. they replied "stop"
// There is no "opt back in" here: only the person can do that, from their link.

export const dynamic = "force-dynamic";

export async function GET() {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const optOuts = await loadOptOuts();
  if (!optOuts) return NextResponse.json({ error: "Couldn't read the opt-out list. Run supabase/migrations/2026-12-25-email-safety.sql." }, { status: 503 });
  return NextResponse.json({ optOuts });
}

export async function POST(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { email?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!isValidEmail(email)) return NextResponse.json({ error: "That isn't a real address." }, { status: 400 });
  if (!(await optOut(email, "manual"))) return NextResponse.json({ error: "Couldn't save it. They are NOT opted out yet." }, { status: 500 });
  return NextResponse.json({ ok: true, email });
}
