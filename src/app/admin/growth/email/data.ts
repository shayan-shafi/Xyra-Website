import { isTeamInbox } from "@/lib/teamAccounts";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { isValidEmail } from "@/lib/emailValidation";
import { isExcluded, type HiddenSet } from "@/lib/teamAccounts";
import { loadHiddenPeople } from "@/lib/hiddenPeople";
import { loadOptOuts } from "@/lib/emailOptOuts";
import { loadAccounts, loadRuns, loadSendRows, loadWaitlist } from "./history";

// Server-side, READ-ONLY data for Email Ops: config flags, every send with
// how many actually went out, who is reachable at all, and saved shared drafts.
// Nothing here writes or sends. Every query degrades to null/[] + an error
// string, so one missing table never takes the page down.

export type RecentRun = {
  id: number;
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

export type Audience = { total: number; accounts: number; waitlistOnly: number; /** Team, test or hidden: never emailed for real. */ excluded: number; /** false = APP_SUPABASE_SERVICE_ROLE_KEY missing, accounts not counted (and not emailable). */ accountsReadable: boolean };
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
  /** Every send, newest first. */
  runs: RecentRun[];
  runsError: string | null;
  /** Emails delivered, all time (null = couldn't read the log). */
  logged: number | null;
  /** admin_hidden_people exists (false = migration not run yet). */
  hiddenReady: boolean;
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
    .filter((e) => e.includes("@") && isTeamInbox(e));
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

// Every send, newest first, with delivered/failed counts from the
// per-recipient log (paged, so nothing is cut off). A recipient Resend rejected
// has its claim rolled back, and people a run never reached (timeout) have no
// row, so both show as failed; re-running the same campaign key emails
// exactly those people.
async function allRuns(): Promise<{ runs: RecentRun[]; error: string | null; logged: number | null }> {
  const [{ runs, error }, rows] = await Promise.all([loadRuns(), loadSendRows()]);
  if (error) return { runs: [], error, logged: null };
  const sent = new Map<number, number>();
  const pending = new Map<number, number>();
  for (const r of rows ?? []) {
    if (r.runId == null) continue;
    const m = r.status === "sent" ? sent : r.status === "pending" ? pending : null;
    if (m) m.set(r.runId, (m.get(r.runId) ?? 0) + 1);
  }
  const tallyOk = rows !== null;
  return {
    error: null,
    logged: rows ? rows.filter((r) => r.status === "sent").length : null,
    runs: runs.map((r) => {
      const s = tallyOk ? sent.get(r.id) ?? 0 : null;
      const p = tallyOk ? pending.get(r.id) ?? 0 : null;
      return {
        id: r.id,
        campaignKey: r.campaignKey,
        templateId: r.templateId,
        subject: r.subject,
        count: r.count,
        sent: s,
        pending: p,
        failed: s == null || p == null ? null : Math.max(0, r.count - s - p),
        at: r.at,
      };
    }),
  };
}

// Everyone Email Ops may email: a xyra account (app project) or a waitlist row
// (site project), deduped by address, minus team / test / hidden people (the
// send route skips them too). Mirrors lib/emailRecipients.ts.
async function audience(hidden: HiddenSet): Promise<{ audience: Audience | null; error: string | null }> {
  try {
    if (!supabaseAppAdmin && !supabaseAdmin) return { audience: null, error: "No database keys configured." };
    const [accountList, waitlistList, optOuts] = await Promise.all([loadAccounts(), loadWaitlist(), loadOptOuts()]);
    const optedOut = new Set(optOuts?.map((o) => o.email));
    if (supabaseAppAdmin && !accountList) return { audience: null, error: "Could not read app accounts." };
    if (supabaseAdmin && !waitlistList) return { audience: null, error: "Could not read the waitlist." };
    const accounts = new Set<string>();
    let excluded = 0;
    for (const a of accountList ?? []) {
      if (!isValidEmail(a.email) || accounts.has(a.email)) continue;
      if (isExcluded(a.email, hidden, a.userId)) excluded++;
      else if (!optedOut.has(a.email)) accounts.add(a.email);
    }
    const waitlist = new Set<string>();
    const seen = new Set(accountList?.map((a) => a.email) ?? []);
    for (const w of waitlistList ?? []) {
      if (!isValidEmail(w.email) || seen.has(w.email) || waitlist.has(w.email)) continue;
      seen.add(w.email);
      if (isExcluded(w.email, hidden)) excluded++;
      else if (!optedOut.has(w.email)) waitlist.add(w.email);
    }
    return {
      audience: { total: accounts.size + waitlist.size, accounts: accounts.size, waitlistOnly: waitlist.size, excluded, accountsReadable: !!supabaseAppAdmin },
      error: null,
    };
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
  const hidden = await loadHiddenPeople();
  const [imageUploadReady, runs, aud, drafts] = await Promise.all([checkImageUploadReady(), allRuns(), audience(hidden), savedDrafts()]);
  return {
    generatedAt: Date.now(),
    config: config(imageUploadReady),
    runs: runs.runs,
    runsError: runs.error,
    logged: runs.logged,
    hiddenReady: hidden.ready,
    audience: aud.audience,
    audienceError: aud.error,
    drafts,
  };
}
