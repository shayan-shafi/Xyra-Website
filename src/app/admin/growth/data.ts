import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { normalizeSource } from "@/lib/analyticsSource";

// Paginate via .range() — same reason as the analytics dashboard: PostgREST
// caps every response at the project's max-rows setting (commonly 1000), so a
// growing waitlist would silently truncate with a bare .limit().
const SUPABASE_PAGE_SIZE = 1000;

async function fetchAllRows<T>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  label: string
): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += SUPABASE_PAGE_SIZE) {
    const { data, error } = await buildQuery(from, from + SUPABASE_PAGE_SIZE - 1);
    if (error) {
      console.error(`${label} fetch:`, error.message);
      break;
    }
    const rows = data ?? [];
    all.push(...rows);
    if (rows.length < SUPABASE_PAGE_SIZE) break;
  }
  return all;
}

// ── Types ────────────────────────────────────────────────────────────────────

type WaitlistRow = {
  id: number;
  name: string | null;
  email: string;
  created_at: string;
  ref_code: string | null;
  referred_by: string | null;
  referral_count: number | null;
  first_utm_source: string | null;
  first_utm_medium: string | null;
  first_utm_campaign: string | null;
  first_referrer: string | null;
  first_ref_code: string | null;
  // Present only after supabase/setup.sql section 7 is applied.
  alpha_status?: string | null;
  alpha_invited_at?: string | null;
  admin_notes?: string | null;
  // Present only after supabase/setup.sql section 14 is applied (the /apply form).
  alpha_applied_at?: string | null;
  alpha_whats_up?: string | null;
  alpha_why?: string | null;
  alpha_pay_ok?: boolean | null;
};

export type GrowthUser = {
  id: number;
  name: string | null;
  email: string;
  createdAt: string;
  refCode: string | null;
  referredBy: string | null;
  // Stored reward tally on this user's row (incremented at signup time).
  referralCount: number;
  // Computed from the data: how many waitlist rows name this user's ref_code in
  // referred_by. This is the same reward model, recomputed — shown alongside
  // referralCount so any drift between the two is visible.
  rewardReferrals: number;
  // First-touch source from the shared model (src/lib/classifySource.ts):
  // utm tag, else referrer (search · google, referral · <host>…), else a ref
  // code ("referral · code"), else "direct".
  source: string;
  campaign: string | null;
  alphaStatus: string | null;
  alphaInvitedAt: string | null;
  adminNotes: string | null;
  // The /apply answers (null until they apply; setup.sql §14).
  alphaAppliedAt: string | null;
  alphaWhatsUp: string | null;
  alphaWhy: string | null;
  alphaPayOk: boolean | null;
  // An app account exists with this email (they're in, whatever alpha_status
  // says). Always false when the app database isn't connected.
  hasAccount: boolean;
};

export type LeaderboardRow = {
  name: string | null;
  email: string;
  refCode: string | null;
  referralCount: number;
  rewardReferrals: number;
};

export type GrowthData = {
  generatedAt: number;
  users: GrowthUser[];
  leaderboard: LeaderboardRow[];
  total: number;
  // False until the alpha_* / admin_notes columns exist (setup.sql §7).
  alphaFieldsAvailable: boolean;
  // False until the /apply answer columns exist (setup.sql §14).
  applicationFieldsAvailable: boolean;
  sources: string[];
  campaigns: string[];
  // False when the app database isn't connected, so hasAccount is unknown.
  accountsChecked: boolean;
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function sourceLabel(row: WaitlistRow): string {
  const src = normalizeSource(row.first_utm_source, row.first_referrer, { utmMedium: row.first_utm_medium });
  if (src !== "direct") return src;
  if (row.first_ref_code || row.referred_by) return "referral · code";
  return "direct";
}

// Emails of every app account (the app's own Supabase project), so a waitlist
// row whose person already has an account isn't shown as still waiting.
// Read-only; null when the app database isn't connected or the call fails.
async function appAccountEmails(): Promise<Set<string> | null> {
  const app = supabaseAppAdmin;
  if (!app) return null;
  const emails = new Set<string>();
  for (let page = 1; ; page++) {
    const { data, error } = await app.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      console.error("admin/growth/listUsers:", error.message);
      return null;
    }
    for (const u of data.users) if (u.email) emails.add(u.email.trim().toLowerCase());
    if (data.users.length < 1000) break;
  }
  return emails;
}

// ── Main fetch ─────────────────────────────────────────────────────────────

export async function fetchGrowthData(): Promise<GrowthData | null> {
  if (!supabaseAdmin) return null;

  // Probe whether the alpha columns exist yet, so the UI can degrade gracefully
  // before supabase/setup.sql §7 is applied. A failed probe is expected and not
  // an error condition.
  const probe = await supabaseAdmin.from("waitlist").select("alpha_status").limit(1);
  const alphaFieldsAvailable = !probe.error;
  // Same idea for the /apply answer columns (setup.sql §14).
  const appProbe = await supabaseAdmin.from("waitlist").select("alpha_applied_at").limit(1);
  const applicationFieldsAvailable = !appProbe.error;

  const baseCols = "id,name,email,created_at,ref_code,referred_by,referral_count,first_utm_source,first_utm_medium,first_utm_campaign,first_referrer,first_ref_code";
  const cols =
    baseCols +
    (alphaFieldsAvailable ? ",alpha_status,alpha_invited_at,admin_notes" : "") +
    (applicationFieldsAvailable ? ",alpha_applied_at,alpha_whats_up,alpha_why,alpha_pay_ok" : "");

  const [rows, accounts] = await Promise.all([fetchAllRows<WaitlistRow>(
    (from, to) =>
      // `cols` is built at runtime (alpha columns are conditional), so the
      // typed client can't infer the row shape from the select string — cast
      // to the known WaitlistRow result shape.
      supabaseAdmin!
        .from("waitlist")
        .select(cols)
        .order("created_at", { ascending: false })
        .range(from, to) as unknown as PromiseLike<{ data: WaitlistRow[] | null; error: { message: string } | null }>,
    "growth waitlist"
  ), appAccountEmails()]);

  // Reward attribution recomputed from the data: count rows per referred_by.
  const rewardByCode: Record<string, number> = {};
  for (const r of rows) {
    if (r.referred_by) rewardByCode[r.referred_by] = (rewardByCode[r.referred_by] ?? 0) + 1;
  }

  const users: GrowthUser[] = rows.map(r => ({
    id: r.id,
    name: r.name,
    email: r.email,
    createdAt: r.created_at,
    refCode: r.ref_code,
    referredBy: r.referred_by,
    referralCount: r.referral_count ?? 0,
    rewardReferrals: r.ref_code ? rewardByCode[r.ref_code] ?? 0 : 0,
    source: sourceLabel(r),
    campaign: r.first_utm_campaign,
    alphaStatus: alphaFieldsAvailable ? r.alpha_status ?? null : null,
    alphaInvitedAt: alphaFieldsAvailable ? r.alpha_invited_at ?? null : null,
    adminNotes: alphaFieldsAvailable ? r.admin_notes ?? null : null,
    alphaAppliedAt: applicationFieldsAvailable ? r.alpha_applied_at ?? null : null,
    alphaWhatsUp: applicationFieldsAvailable ? r.alpha_whats_up ?? null : null,
    alphaWhy: applicationFieldsAvailable ? r.alpha_why ?? null : null,
    alphaPayOk: applicationFieldsAvailable ? r.alpha_pay_ok ?? null : null,
    hasAccount: accounts?.has(r.email.trim().toLowerCase()) ?? false,
  }));

  const leaderboard: LeaderboardRow[] = users
    .filter(u => u.referralCount > 0 || u.rewardReferrals > 0)
    .map(u => ({
      name: u.name,
      email: u.email,
      refCode: u.refCode,
      referralCount: u.referralCount,
      rewardReferrals: u.rewardReferrals,
    }))
    .sort((a, b) => b.referralCount - a.referralCount || b.rewardReferrals - a.rewardReferrals)
    .slice(0, 25);

  const sources = Array.from(new Set(users.map(u => u.source))).sort();
  const campaigns = Array.from(
    new Set(users.map(u => u.campaign).filter((c): c is string => Boolean(c)))
  ).sort();

  return {
    generatedAt: Date.now(),
    users,
    leaderboard,
    total: users.length,
    alphaFieldsAvailable,
    applicationFieldsAvailable,
    sources,
    campaigns,
    accountsChecked: accounts !== null,
  };
}
