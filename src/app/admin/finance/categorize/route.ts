import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { clearCached } from "@/lib/ttlCache";
import { isMissingTableError } from "@/lib/hiddenPeople";
import { isCategory, kindOf } from "@/lib/financeRules";
import { RULES_TABLE, TX_TABLE, reapplyRules } from "@/lib/financeSync";

// Recategorize from the Finance tab.
//   POST   { id, category, vendor? }                     this one charge (locked: syncs keep it)
//   POST   { id, category, vendor, pattern }             every charge matching pattern, now and later (a rule)
//   POST   { id, unlock: true }                          hand the charge back to the rules
//   DELETE { pattern }                                   remove a rule
// Admin cookie required. Writes only the site finance_* tables.

export const dynamic = "force-dynamic";

const SETUP = "Finance needs a one-time setup: run supabase/migrations/2026-12-04-admin-finance.sql in the site Supabase project.";

function fail(error: { code?: string; message: string }, what: string) {
  if (isMissingTableError(error)) return NextResponse.json({ error: SETUP }, { status: 503 });
  return NextResponse.json({ error: `${what}: ${error.message}` }, { status: 500 });
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

export async function POST(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = supabaseAdmin;
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not configured." }, { status: 500 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const id = str(body?.id, 100);
  if (!id) return NextResponse.json({ error: "A transaction id is required." }, { status: 400 });

  if (body?.unlock === true) {
    const { error } = await db.from(TX_TABLE).update({ category_locked: false }).eq("id", id);
    if (error) return fail(error, "Couldn't unlock");
    await reapplyRules();
    clearCached("finance:");
    return NextResponse.json({ ok: true });
  }

  const category = body?.category;
  if (!isCategory(category)) return NextResponse.json({ error: "Pick one of the categories." }, { status: 400 });
  const vendor = str(body?.vendor, 80);
  const pattern = str(body?.pattern, 60)?.toLowerCase() ?? null;

  if (pattern) {
    if (pattern.length < 2) return NextResponse.json({ error: "The match text needs at least 2 characters." }, { status: 400 });
    if (!vendor) return NextResponse.json({ error: "Name the vendor for the rule." }, { status: 400 });
    const rule = await db.from(RULES_TABLE).upsert({ pattern, vendor, category, created_at: new Date().toISOString() }, { onConflict: "pattern" });
    if (rule.error) return fail(rule.error, "Couldn't save the rule");
    // This row follows the rule too (unless the rule doesn't match it: then pin it by hand).
    const { error } = await db.from(TX_TABLE).update({ category_locked: false }).eq("id", id);
    if (error) return fail(error, "Couldn't update the charge");
    const changed = await reapplyRules();
    const row = await db.from(TX_TABLE).select("category").eq("id", id).maybeSingle();
    if (row.data && row.data.category !== category) {
      await db.from(TX_TABLE).update({ vendor, category, kind: kindOf(category), category_locked: true }).eq("id", id);
    }
    clearCached("finance:");
    return NextResponse.json({ ok: true, changed });
  }

  const patch: Record<string, unknown> = { category, kind: kindOf(category), category_locked: true };
  if (vendor) patch.vendor = vendor;
  const { error } = await db.from(TX_TABLE).update(patch).eq("id", id);
  if (error) return fail(error, "Couldn't update the charge");
  clearCached("finance:");
  return NextResponse.json({ ok: true, changed: 1 });
}

export async function DELETE(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = supabaseAdmin;
  if (!db) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not configured." }, { status: 500 });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const pattern = str(body?.pattern, 60)?.toLowerCase();
  if (!pattern) return NextResponse.json({ error: "Which rule?" }, { status: 400 });
  const { error } = await db.from(RULES_TABLE).delete().eq("pattern", pattern);
  if (error) return fail(error, "Couldn't remove the rule");
  const changed = await reapplyRules();
  clearCached("finance:");
  return NextResponse.json({ ok: true, changed });
}
