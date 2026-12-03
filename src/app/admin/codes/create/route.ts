import { NextResponse } from "next/server";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { LABEL_DEFAULT, LABEL_MAX, TITLE_MAX, checkCode, cleanBonus, cleanMaxUses, cleanVideoSlug } from "../codeRules";
import { saveCodeNote } from "../notes";

// POST /admin/codes/create { code, bonus, label?, maxUses?, video?, title? }
// Makes one promo code in the APP's promo_codes, shaped like FRIENDWEEK's row
// (active, not a club's, not a partner's). Admin cookie required.
// Refuses a code that's already a promo, trial or personal invite code, in any case.

export const dynamic = "force-dynamic";

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const b = await request.json();
    return b && typeof b === "object" ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export async function POST(request: Request) {
  if (!isAdminRequest()) return bad("Unauthorized", 401);
  const app = supabaseAppAdmin;
  if (!app) return bad("The app database isn't connected (APP_SUPABASE_SERVICE_ROLE_KEY).", 503);
  const body = await readBody(request);
  if (!body) return bad("Send JSON.");

  const check = checkCode(body.code);
  if (!check.ok) return bad(check.error);
  const code = check.code;
  const bonus = cleanBonus(body.bonus);
  if (bonus == null) return bad("Bonus must be a whole number from 1 to 500.");
  const maxUses = cleanMaxUses(body.maxUses);
  if (maxUses === undefined) return bad("Max uses must be blank or a whole number of at least 1.");
  const label = (str(body.label) || LABEL_DEFAULT).slice(0, LABEL_MAX);
  const slug = cleanVideoSlug(body.video) || null;
  const title = str(body.title).slice(0, TITLE_MAX) || null;

  // One namespace: the invite link tries invite_codes first, the upgrade card
  // tries promo_codes first, then Stripe's trial_codes. A clash in any of them
  // would send people to the wrong place. ilike with only A-Z0-9 = exact, any case.
  const clash = await Promise.all(
    (["promo_codes", "trial_codes", "invite_codes"] as const).map(async (table) => {
      const { data, error } = await app.from(table).select("code").ilike("code", code).limit(1);
      if (error) throw new Error(`${table}: ${error.message}`);
      return (data ?? []).length > 0 ? table : null;
    }),
  ).catch((e: unknown) => (e instanceof Error ? e : new Error(String(e))));
  if (clash instanceof Error) return bad(`Couldn't check the code: ${clash.message}`, 500);
  const hit = clash.find(Boolean);
  if (hit) return bad(hit === "invite_codes" ? `${code} is someone's invite code` : hit === "trial_codes" ? `${code} is a trial code` : `${code} is already taken`, 409);

  const { error } = await app.from("promo_codes").insert({ code, label, bonus_memories: bonus, max_uses: maxUses, active: true, club: false, sponsor: false });
  if (error) {
    if (error.code === "23505") return bad(`${code} is already taken`, 409);
    return bad(`Couldn't make the code: ${error.message}`, 500);
  }

  const warning = await saveCodeNote(code, { slug, title });
  return NextResponse.json({ code, bonus, label, maxUses, video: slug, title, warning });
}
