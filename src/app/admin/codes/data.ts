import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { fetchAll } from "@/lib/fetchAll";
import { dropHidden, isExcluded, widenHidden } from "@/lib/teamAccounts";
import { loadHiddenPeople } from "@/lib/hiddenPeople";
import { authUsers, fetchPromoCodes, fetchPromoRedemptions } from "../referrals/data";
import { loadCodeNotes } from "./notes";
import { newestFirst, type CodeItem } from "./stats";

// Data layer for /admin/codes: every promo code (app table promo_codes), who
// used it (promo_redemptions), whether that person was new, and the video note
// kept on our side (notes.ts). The promo queries are the same ones Referrals uses.

export type CodesData = {
  generatedAt: number;
  codes: CodeItem[];
  /** Promo + trial codes, for the form's instant "already taken" check. The server re-checks invite codes too. */
  taken: string[];
  notesReady: boolean;
};

export async function fetchCodesData(): Promise<CodesData | null> {
  const app = supabaseAppAdmin;
  if (!app) return null;

  const [hiddenList, users, promoCodes, allRedemptions, trialCodes, notes] = await Promise.all([
    loadHiddenPeople(),
    authUsers(),
    fetchPromoCodes(),
    fetchPromoRedemptions(),
    fetchAll<{ code: string }>((f, t) => app.from("trial_codes").select("code").order("code").range(f, t), "codes/trial_codes"),
    loadCodeNotes(),
  ]);

  // Hidden people's redemptions are in no number or list here. They still
  // take a slot of max_uses in the app, so `capUsed` keeps the raw count for
  // the "full" check only.
  const hidden = widenHidden(hiddenList, users);
  const promoRedemptions = dropHidden(allRedemptions, hidden, (r) => ({ userId: r.user_id }));
  const rawUses = new Map<string, number>();
  for (const r of allRedemptions) rawUses.set(r.code, (rawUses.get(r.code) ?? 0) + 1);

  const userById = new Map(users.map((u) => [u.id, u]));
  const byCode = new Map<string, typeof promoRedemptions>();
  for (const r of promoRedemptions) {
    const list = byCode.get(r.code) ?? [];
    list.push(r);
    byCode.set(r.code, list);
  }

  const codes: CodeItem[] = promoCodes.map((p) => {
    const reds = (byCode.get(p.code) ?? []).sort((a, b) => b.redeemed_at.localeCompare(a.redeemed_at));
    return {
      code: p.code,
      label: p.label,
      bonus: p.bonus_memories,
      maxUses: p.max_uses,
      active: p.active,
      club: p.club === true,
      sponsor: p.sponsor === true,
      createdAt: p.created_at,
      video: notes.notes.get(p.code) ?? null,
      uses: reds.length,
      capUsed: rawUses.get(p.code) ?? 0,
      lastUsedAt: reds[0]?.redeemed_at ?? null,
      redemptions: reds.map((r) => {
        const u = userById.get(r.user_id);
        const email = (u?.email ?? "").toLowerCase();
        return {
          at: r.redeemed_at,
          userId: r.user_id,
          internal: u ? isExcluded(email, hidden, u.id) : false,
          isNew: !!(u && p.created_at && Date.parse(u.created_at) >= Date.parse(p.created_at)),
        };
      }),
    };
  });

  return {
    generatedAt: Date.now(),
    codes: newestFirst(codes),
    taken: [...promoCodes.map((p) => p.code), ...trialCodes.map((t) => t.code)],
    notesReady: notes.ready,
  };
}
