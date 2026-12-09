import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { fetchAll } from "@/lib/fetchAll";
import { cleanCode, earliestCodes } from "@/lib/codeSource";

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

// Whose code is it: a person's own invite code (invite_codes) → their first
// name (app users.name, else the auth name, else the email's local part), so
// "invite · 3GEWT7" reads "invite · 3GEWT7 (Shayan)". Promo / org codes are
// already readable and are left as they are.
export async function loadCodeOwners(
  users?: { id: string; email?: string | null; user_metadata?: Record<string, unknown> | null }[],
): Promise<Map<string, string>> {
  const app = supabaseAppAdmin;
  if (!app) return new Map();
  const [codes, profiles] = await Promise.all([
    fetchAll<{ user_id: string; code: string }>((f, t) => app.from("invite_codes").select("user_id, code").range(f, t), "codes/invite_codes"),
    fetchAll<{ auth_id: string | null; name: string | null }>((f, t) => app.from("users").select("auth_id, name").range(f, t), "codes/users"),
  ]);
  const nameOf = new Map<string, string>();
  for (const p of profiles) if (p.auth_id && p.name?.trim()) nameOf.set(p.auth_id, p.name.trim().split(/\s+/)[0]);
  // Fallback: the auth user's own name, else the email's local part.
  for (const u of users ?? []) {
    if (nameOf.has(u.id)) continue;
    const meta = (u.user_metadata ?? {}) as Record<string, unknown>;
    const n = typeof meta.full_name === "string" ? meta.full_name : typeof meta.name === "string" ? meta.name : (u.email ?? "").split("@")[0];
    if (n?.trim()) nameOf.set(u.id, n.trim().split(/\s+/)[0]);
  }
  const out = new Map<string, string>();
  for (const c of codes) {
    const code = cleanCode(c.code);
    const name = nameOf.get(c.user_id);
    if (code && name) out.set(code, name);
  }
  return out;
}
