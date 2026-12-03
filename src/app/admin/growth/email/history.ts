import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { fetchAll } from "@/lib/fetchAll";
import type { Person, RunInfo, SendRow } from "./audiences";

// Server-only, READ-ONLY: the send log (email_campaign_runs +
// email_campaign_recipients), and the two lists a built-in audience starts
// from (app accounts, waitlist). Service role; paged with fetchAll.

export async function loadRuns(): Promise<{ runs: RunInfo[]; error: string | null }> {
  if (!supabaseAdmin) return { runs: [], error: "SUPABASE_SERVICE_ROLE_KEY is not configured." };
  const db = supabaseAdmin;
  let error: string | null = null;
  const rows = await fetchAll<{ id: number; campaign_key: string; template_id: string; subject: string | null; recipient_count: number | null; created_at: string }>(
    async (from, to) => {
      const r = await db
        .from("email_campaign_runs")
        .select("id, campaign_key, template_id, subject, recipient_count, created_at")
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to);
      if (r.error) error = r.error.message;
      return r;
    },
    "email_campaign_runs",
  );
  return {
    error,
    runs: rows.map((r) => ({
      id: r.id,
      campaignKey: r.campaign_key,
      templateId: r.template_id,
      subject: r.subject ?? "",
      count: r.recipient_count ?? 0,
      at: r.created_at,
    })),
  };
}

type RecipientRow = { email: string; run_id: number | null; campaign_key: string; template_id: string | null; status: string; created_at: string | null };
const toSendRow = (r: RecipientRow): SendRow => ({
  email: String(r.email ?? "").trim().toLowerCase(),
  runId: r.run_id ?? null,
  campaignKey: r.campaign_key,
  templateId: r.template_id ?? null,
  status: r.status,
  at: r.created_at ?? null,
});
const RECIPIENT_COLS = "email, run_id, campaign_key, template_id, status, created_at";

/** Every logged recipient. null = couldn't read (callers show "—", never "nobody"). */
export async function loadSendRows(): Promise<SendRow[] | null> {
  if (!supabaseAdmin) return null;
  const db = supabaseAdmin;
  let failed = false;
  const rows = await fetchAll<RecipientRow>(async (from, to) => {
    const r = await db.from("email_campaign_recipients").select(RECIPIENT_COLS).order("id", { ascending: true }).range(from, to);
    if (r.error) failed = true;
    return r;
  }, "email_campaign_recipients");
  return failed ? null : rows.map(toSendRow);
}

/** Who one run reached (claimed rows). People Resend rejected have no row. */
export async function loadRunRecipients(runId: number): Promise<SendRow[] | null> {
  if (!supabaseAdmin) return null;
  const db = supabaseAdmin;
  let failed = false;
  const rows = await fetchAll<RecipientRow>(async (from, to) => {
    const r = await db.from("email_campaign_recipients").select(RECIPIENT_COLS).eq("run_id", runId).order("email").range(from, to);
    if (r.error) failed = true;
    return r;
  }, "email_campaign_recipients/run");
  return failed ? null : rows.map(toSendRow);
}

/** Every email logged for addresses matching `q` (exact when it has an @, else "contains"). */
export async function loadPersonSends(q: string): Promise<SendRow[] | null> {
  if (!supabaseAdmin) return null;
  const db = supabaseAdmin;
  const needle = q.trim().toLowerCase();
  let failed = false;
  const rows = await fetchAll<RecipientRow>(async (from, to) => {
    let query = db.from("email_campaign_recipients").select(RECIPIENT_COLS);
    query = needle.includes("@") ? query.ilike("email", needle.replace(/[%_\\]/g, "\\$&")) : query.ilike("email", `%${needle.replace(/[%_\\]/g, "\\$&")}%`);
    const r = await query.order("created_at", { ascending: false }).range(from, to);
    if (r.error) failed = true;
    return r;
  }, "email_campaign_recipients/person");
  return failed ? null : rows.map(toSendRow);
}

/** Every app account (email + id + name). null = APP_SUPABASE_SERVICE_ROLE_KEY missing or unreadable. */
export async function loadAccounts(): Promise<Person[] | null> {
  if (!supabaseAppAdmin) return null;
  const out: Person[] = [];
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await supabaseAppAdmin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) {
      console.error("admin/email/listUsers:", error.message);
      return null;
    }
    for (const u of data.users) {
      const email = (u.email ?? "").trim().toLowerCase();
      if (email) out.push({ email, name: (u.user_metadata?.name as string | undefined) ?? null, userId: u.id });
    }
    if (data.users.length < 1000) break;
  }
  return out;
}

/** Every waitlist row (email + name). null = unreadable. */
export async function loadWaitlist(): Promise<Person[] | null> {
  if (!supabaseAdmin) return null;
  const db = supabaseAdmin;
  let failed = false;
  const rows = await fetchAll<{ email: string; name: string | null }>(async (from, to) => {
    const r = await db.from("waitlist").select("email, name").order("id").range(from, to);
    if (r.error) failed = true;
    return r;
  }, "waitlist");
  return failed ? null : rows.map((w) => ({ email: String(w.email ?? "").trim().toLowerCase(), name: w.name ?? null }));
}
