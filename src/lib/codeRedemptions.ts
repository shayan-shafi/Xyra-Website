import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { fetchAll } from "@/lib/fetchAll";
import { earliestCodes } from "@/lib/codeSource";

// Every code a person redeemed in the app, earliest first per person:
// invite_redemptions (a friend's code), promo_redemptions (org / partner /
// custom codes, the "have a code?" box), trial_redemptions (trial codes).
// Read-only. A missing table just contributes nothing.
export async function loadCodesByUser(): Promise<Map<string, string>> {
  const app = supabaseAppAdmin;
  if (!app) return new Map();
  const [invites, promos, trials] = await Promise.all([
    fetchAll<{ invitee_id: string; code: string; redeemed_at: string }>(
      (f, t) => app.from("invite_redemptions").select("invitee_id, code, redeemed_at").range(f, t), "codes/invite_redemptions"),
    fetchAll<{ user_id: string; code: string; redeemed_at: string }>(
      (f, t) => app.from("promo_redemptions").select("user_id, code, redeemed_at").range(f, t), "codes/promo_redemptions"),
    fetchAll<{ user_id: string; code: string; redeemed_at: string }>(
      (f, t) => app.from("trial_redemptions").select("user_id, code, redeemed_at").range(f, t), "codes/trial_redemptions"),
  ]);
  return earliestCodes([
    ...invites.map((r) => ({ user: r.invitee_id, code: r.code, at: r.redeemed_at })),
    ...promos.map((r) => ({ user: r.user_id, code: r.code, at: r.redeemed_at })),
    ...trials.map((r) => ({ user: r.user_id, code: r.code, at: r.redeemed_at })),
  ]);
}
