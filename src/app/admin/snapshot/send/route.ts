import { NextResponse } from "next/server";
import { tagEmailHtml, tagEmailText } from "@/lib/emailLinkTags";
import { resend } from "@/lib/resend";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { isValidEmail } from "@/lib/emailValidation";
import { INVESTOR_TEMPLATE_ID, investorCampaignKey, planInvestorSend } from "@/lib/investorEmail";
import { buildEmailFromBody, INVESTOR_SENDER } from "../emailServer";

// ── Investor update: REAL send ───────────────────────────────────────────────
// Safety model (server-side, whatever the page does):
//  1. Admin only (isAdminRequest; the route sits under /admin so the
//     path-scoped cookie reaches it).
//  2. Off unless ENABLE_GROWTH_EMAIL_SENDS === "true" (Email Ops' kill switch).
//  3. The typed confirm phrase "send" must come back (the page's Confirm).
//  4. Recipients: an explicit list only, lowercased, deduped, validated
//     (src/lib/emailValidation.ts), capped at INVESTOR_MAX_RECIPIENTS
//     (planInvestorSend). No "send to everyone" path exists.
//  5. The email is rebuilt here from fresh numbers for the posted range; HTML
//     from the browser is never sent.
//  6. One email per recipient, from cole@xyra.dev (on Email Ops' sender list).
//  7. Logged where Email Ops logs (email_campaign_runs + _recipients) under
//     campaign "investor-update-<from>-<to>": each person is claimed before
//     their email goes out (unique on campaign+email), so the same period's
//     update never reaches anyone twice; a rejected send rolls its claim back.

export async function POST(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (process.env.ENABLE_GROWTH_EMAIL_SENDS !== "true") {
    return NextResponse.json({ error: "Real sends are off. Set ENABLE_GROWTH_EMAIL_SENDS=true to enable them." }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (body.confirm !== "send") return NextResponse.json({ error: 'Type "send" to confirm.' }, { status: 400 });
  if (!resend) return NextResponse.json({ error: "RESEND_API_KEY is not configured." }, { status: 500 });
  if (!supabaseAdmin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not configured (needed for the send log)." }, { status: 500 });
  const db = supabaseAdmin;

  // Validate the list before reading anything else.
  const first = planInvestorSend(body.recipients, isValidEmail);
  if (first.error) return NextResponse.json({ error: first.error, skippedInvalid: first.skippedInvalid }, { status: 400 });

  const built = await buildEmailFromBody(body);
  if ("error" in built) return NextResponse.json({ error: built.error }, { status: 400 });
  const campaignKey = investorCampaignKey(built.payload.range.fromDay, built.payload.range.toDay);

  // Already sent this period's update (idempotency).
  const { data: sentRows, error: sentErr } = await db.from("email_campaign_recipients").select("email").eq("campaign_key", campaignKey).in("email", first.willSend);
  if (sentErr) return NextResponse.json({ error: "Couldn't check earlier sends.", detail: sentErr.message }, { status: 500 });
  const plan = planInvestorSend(body.recipients, isValidEmail, new Set((sentRows ?? []).map((r) => String(r.email).toLowerCase())));
  if (plan.error) return NextResponse.json({ error: plan.error, skippedDuplicate: plan.skippedDuplicate, skippedInvalid: plan.skippedInvalid }, { status: 400 });

  const { data: runRow, error: runErr } = await db
    .from("email_campaign_runs")
    .insert({ campaign_key: campaignKey, template_id: INVESTOR_TEMPLATE_ID, subject: built.subject, recipient_count: plan.willSend.length, sent_by: "snapshot" })
    .select("id")
    .single();
  if (runErr) return NextResponse.json({ error: "Couldn't record the send.", detail: runErr.message }, { status: 500 });
  const runId = runRow?.id ?? null;

  const sent: string[] = [];
  const failed: { email: string; message: string }[] = [];
  for (const email of plan.willSend) {
    const { error: claimErr } = await db
      .from("email_campaign_recipients")
      .insert({ campaign_key: campaignKey, template_id: INVESTOR_TEMPLATE_ID, email, run_id: runId, status: "pending" });
    if (claimErr) {
      if (claimErr.code === "23505") continue; // a concurrent send already has them
      failed.push({ email, message: claimErr.message });
      continue;
    }
    const { error: sendErr } = await resend.emails.send({ from: INVESTOR_SENDER, to: email, subject: built.subject, html: tagEmailHtml(built.html, { campaign: campaignKey }), text: tagEmailText(built.text, { campaign: campaignKey }) }); // links tagged: src/lib/emailLinkTags.ts
    if (sendErr) {
      await db.from("email_campaign_recipients").delete().eq("campaign_key", campaignKey).eq("email", email);
      failed.push({ email, message: (sendErr as { message?: string }).message ?? "send failed" });
      continue;
    }
    await db.from("email_campaign_recipients").update({ status: "sent" }).eq("campaign_key", campaignKey).eq("email", email);
    sent.push(email);
  }

  return NextResponse.json({
    sent: true,
    mode: "real",
    runId,
    campaignKey,
    subject: built.subject,
    counts: { sent: sent.length, failed: failed.length, skippedDuplicate: plan.skippedDuplicate.length, skippedInvalid: plan.skippedInvalid.length },
    failed,
    skippedDuplicate: plan.skippedDuplicate,
    skippedInvalid: plan.skippedInvalid,
  });
}
