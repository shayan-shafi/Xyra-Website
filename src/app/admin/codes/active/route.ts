import { NextResponse } from "next/server";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { CODE_RE, normalizeCode } from "../codeRules";

// POST /admin/codes/active { code, active }: turn a promo code off or back on.
// Codes are never deleted (promo_redemptions points at them). Admin cookie required.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const app = supabaseAppAdmin;
  if (!app) return NextResponse.json({ error: "The app database isn't connected." }, { status: 503 });
  let body: Record<string, unknown> | null = null;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    /* handled below */
  }
  const code = normalizeCode(body?.code);
  if (!CODE_RE.test(code) || typeof body?.active !== "boolean") return NextResponse.json({ error: "Send { code, active }." }, { status: 400 });

  const { data, error } = await app.from("promo_codes").update({ active: body.active }).eq("code", code).select("code, active");
  if (error) return NextResponse.json({ error: `Couldn't update ${code}: ${error.message}` }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: `No promo code ${code}` }, { status: 404 });
  return NextResponse.json({ code, active: data[0].active });
}
