import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { isValidEmail } from "@/lib/emailValidation";

// Server-side, READ-ONLY data for Email Ops: config flags, the last sends with
// how many actually went out, who is reachable at all, and saved shared drafts.
// Nothing here writes or sends. Every query degrades to null/[] + an error
// string, so one missing table never takes the page down.

export type RecentRun = {
  id: number | null;
  campaignKey: string;
  templateId: string;
  subject: string;
  /** People the run set out to email (willSend at send time). */
  count: number;
  /** Logged as delivered to Resend (status "sent"). null = couldn't read. */
  sent: number | null;
  /** Claimed but never confirmed (crash/timeout mid-send). */
  pending: number | null;
  /** count − sent − pending: rejected by Resend (claim rolled back) or never reached. */
  failed: number | null;
  at: string;
};

export type Audience = { total: number; accounts: number; waitlistOnly: number; /** false = APP_SUPABASE_SERVICE_ROLE_KEY missing, accounts not counted (and not emailable). */ accountsReadable: boolean };
export type SavedDraft = { templateId: string; subject: string; updatedAt: string | null };

export type EmailOpsConfig = {
  sendsEnabled: boolean;
  internalRecipients: string[];
  imageUploadReady: boolean;
  aiDraftReady: boolean;
  growthFromEmail: string;
  usingFallbackSender: boolean;
};

export type EmailOpsData = {
  generatedAt: number;
  config: EmailOpsConfig;
  runs: RecentRun[];
  runsError: string | null;
  audience: Audience | null;
  audienceError: string | null;
  drafts: SavedDraft[];
};

function config(imageUploadReady: boolean): EmailOpsConfig {
  // Same env resolution as before the redesign (and as the send/test routes).
  const internalRecipients = (
    process.env.GROWTH_EMAIL_TEST_RECIPIENTS ||
    process.env.ANALYTICS_REPORT_RECIPIENTS ||
    process.env.DAILY_SIGNUPS_RECIPIENTS ||
    ""
  )
    .split(",")
    .map((e) => e.trim())
    .filter((e) => e.includes("@"));
  return {
    sendsEnabled: process.env.ENABLE_GROWTH_EMAIL_SENDS === "true",
    internalRecipients,
    imageUploadReady,
    aiDraftReady: Boolean(process.env.ANTHROPIC_API_KEY),
    growthFromEmail: process.env.GROWTH_EMAIL_FROM || process.env.ANALYTICS_REPORT_FROM_EMAIL || "shayan@xyra.dev",
    usingFallbackSender: !process.env.GROWTH_EMAIL_FROM,
  };
}

// Is the image-upload storage bucket present and public? Drives whether the
// drag-and-drop uploader is active or shows a "setup needed" state.
async function checkImageUploadReady(): Promise<boolean> {
  if (!supabaseAdmin) return false;
  const bucket = process.env.GROWTH_IMAGE_BUCKET || "email-assets";
  try {
    const { data, error } = await supabaseAdmin.storage.getBucket(bucket);
    return !error && Boolean(data?.public);
  } catch {
    return false;
  }
}

// The last 8 sends, newest first, with delivered/failed counts from the
// per-recipient log. A recipient Resend rejected has its claim rolled back, and
// people a run never reached (timeout) have no row, so both show as failed;
// re-running the same campaign key emails exactly those people.
async function recentRuns(): Promise<{ runs: RecentRun[]; error: string | null }> {
  if (!supabaseAdmin) return { runs: [], error: "SUPABASE_SERVICE_ROLE_KEY is not configured." };
  const { data, error } = await supabaseAdmin
    .from("email_campaign_runs")
    .select("id, campaign_key, template_id, subject, recipient_count, created_at")
    .order("created_at", { ascending: false })
    .limit(8);
  if (error) return { runs: [], error: error.message };
  const rows = data ?? [];
  const ids = rows.map((r) => r.id as number).filter((n) => typeof n === "number");

  const sent = new Map<number, number>();
  const pending = new Map<number, number>();
  let tallyOk = ids.length > 0;
  if (ids.length > 0) {
    const { data: rec, error: recErr } = await supabaseAdmin
      .from("email_campaign_recipients")
      .select("run_id, status")
      .in("run_id", ids);
    if (recErr) tallyOk = false;
    for (const r of rec ?? []) {
      const id = r.run_id as number;
      const m = r.status === "sent" ? sent : r.status === "pending" ? pending : null;
      if (m) m.set(id, (m.get(id) ?? 0) + 1);
    }
  }

  return {
    error: null,
    runs: rows.map((r) => {
      const id = (r.id as number) ?? null;
      const count = (r.recipient_count as number) ?? 0;
      const s = tallyOk && id != null ? sent.get(id) ?? 0 : null;
      const p = tallyOk && id != null ? pending.get(id) ?? 0 : null;
      return {
        id,
        campaignKey: r.campaign_key as string,
        templateId: r.template_id as string,
        subject: (r.subject as string) ?? "",
        count,
        sent: s,
        pending: p,
        failed: s == null || p == null ? null : Math.max(0, count - s - p),
        at: r.created_at as string,
      };
    }),
  };
}

// Everyone Email Ops may email: a xyra account (app project) or a waitlist row
// (site project), deduped by address. Mirrors lib/emailRecipients.ts.
async function audience(): Promise<{ audience: Audience | null; error: string | null }> {
  try {
    const accounts = new Set<string>();
    if (supabaseAppAdmin) {
      for (let page = 1; page <= 10; page++) {
        const { data, error } = await supabaseAppAdmin.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) return { audience: null, error: `Could not read app accounts: ${error.message}` };
        for (const u of data.users) {
          const e = (u.email ?? "").trim().toLowerCase();
          if (isValidEmail(e)) accounts.add(e);
        }
        if (data.users.length < 1000) break;
      }
    }
    const waitlist = new Set<string>();
    if (supabaseAdmin) {
      const { data, error } = await supabaseAdmin.from("waitlist").select("email").limit(20000);
      if (error) return { audience: null, error: `Could not read the waitlist: ${error.message}` };
      for (const w of data ?? []) {
        const e = String(w.email ?? "").trim().toLowerCase();
        if (isValidEmail(e) && !accounts.has(e)) waitlist.add(e);
      }
    }
    if (!supabaseAppAdmin && !supabaseAdmin) return { audience: null, error: "No database keys configured." };
    return { audience: { total: accounts.size + waitlist.size, accounts: accounts.size, waitlistOnly: waitlist.size, accountsReadable: !!supabaseAppAdmin }, error: null };
  } catch (e) {
    return { audience: null, error: String(e) };
  }
}

// Shared drafts saved from the composer (growth_email_templates). Missing
// table = no shared drafts yet (setup.sql §9), not an error.
async function savedDrafts(): Promise<SavedDraft[]> {
  if (!supabaseAdmin) return [];
  try {
    const { data, error } = await supabaseAdmin.from("growth_email_templates").select("template_id, subject, updated_at");
    if (error) return [];
    return (data ?? []).map((d) => ({
      templateId: d.template_id as string,
      subject: (d.subject as string) ?? "",
      updatedAt: (d.updated_at as string) ?? null,
    }));
  } catch {
    return [];
  }
}

export async function fetchEmailOpsData(): Promise<EmailOpsData> {
  const [imageUploadReady, runs, aud, drafts] = await Promise.all([checkImageUploadReady(), recentRuns(), audience(), savedDrafts()]);
  return {
    generatedAt: Date.now(),
    config: config(imageUploadReady),
    runs: runs.runs,
    runsError: runs.error,
    audience: aud.audience,
    audienceError: aud.error,
    drafts,
  };
}
