import { NextResponse } from "next/server";
import { tagEmailHtml, tagEmailText } from "@/lib/emailLinkTags";
import { resend } from "@/lib/resend";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { getGrowthTemplate, buildRecipientValues, cleanCode, missingRequiredGlobals, PER_RECIPIENT_KEYS, SERVER_KEYS, NAME_PLACEHOLDER, resolveSenderFrom } from "@/lib/growthEmailTemplates";
import { issueDryRunToken, verifyDryRunToken } from "@/lib/growthDryRunToken";
import { isValidEmail } from "@/lib/emailValidation";
import { resolveRecipients, isLiveInviteCode, type KnownRecipient } from "@/lib/emailRecipients";
import { isExcluded } from "@/lib/teamAccounts";
import { loadHiddenPeople } from "@/lib/hiddenPeople";
import { loadOptOuts } from "@/lib/emailOptOuts";
import { unsubscribeHeaders, unsubscribeUrl } from "@/lib/emailSafety";

// ── Guarded real send to SELECTED people (accounts or waitlist) ─────────────
//
// Safety model (all enforced server-side):
//  1. Admin auth required.
//  2. Hard-disabled unless ENABLE_GROWTH_EMAIL_SENDS === "true".
//  3. Recipients must be an explicit, non-empty list. There is no "send to all"
//     path — the route only ever emails the emails it is handed, after
//     verifying each one has a xyra account or a waitlist row.
//  4. Capped at GROWTH_MAX_SEND (default 1000) recipients per call.
//  5. A dry run (dryRun:true) is required first and returns exactly who would
//     be emailed / skipped, without sending or writing anything.
//  6. A real send requires the exact typed confirm phrase for the template.
//  7. Per-recipient idempotency: a claim row is inserted in
//     email_campaign_recipients (unique on campaign_key+email) BEFORE sending,
//     so the same campaign can never email the same person twice.
//  8. Team, test and hidden people (isExcluded, src/lib/teamAccounts.ts) are
//     never emailed for real; they get test sends instead.
// 10. Anyone in email_optouts (unsubscribed, spam report, bounced) is skipped,
//     the list is re-read right before each email, and a list we can't read
//     stops the send. Every email carries an unsubscribe link and the postal
//     address (EMAIL_POSTAL_ADDRESS); without the address nothing is sent.
//  9. Per-recipient personalization (first_name, referral_link) is derived from
//     their account / waitlist data here — never trusted from the client.

const MAX_SEND = (() => {
  const n = parseInt(process.env.GROWTH_MAX_SEND ?? "", 10);
  return Number.isFinite(n) && n > 0 ? n : 1000;
})();

function siteBaseUrl(): string {
  return (process.env.GROWTH_SITE_URL || "https://xyra.dev").replace(/\/$/, "");
}

function serializeError(err: unknown): Record<string, unknown> {
  if (err == null) return { raw: String(err) };
  if (typeof err === "string") return { message: err };
  if (typeof err !== "object") return { raw: String(err) };
  const e = err as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  if (typeof e.name === "string") out.name = e.name;
  if (typeof e.message === "string") out.message = e.message;
  if (typeof e.statusCode === "number") out.statusCode = e.statusCode;
  if (Object.keys(out).length === 0) {
    try { out.raw = JSON.stringify(err); } catch { out.raw = String(err); }
  }
  return out;
}


export async function POST(request: Request) {
  if (!isAdminRequest()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Hard kill-switch. Without the flag, real sends are impossible — the UI
  // still offers preview, test-send, and CSV export.
  if (process.env.ENABLE_GROWTH_EMAIL_SENDS !== "true") {
    return NextResponse.json(
      { error: "Real sends are disabled. Set ENABLE_GROWTH_EMAIL_SENDS=true to enable selected-recipient sends." },
      { status: 403 }
    );
  }

  let body: {
    templateId?: unknown;
    values?: unknown;
    subject?: unknown;
    sections?: unknown;
    recipients?: unknown;
    campaignKey?: unknown;
    confirm?: unknown;
    dryRun?: unknown;
    dryRunToken?: unknown;
    sentBy?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const templateId = typeof body.templateId === "string" ? body.templateId : "";
  const tpl = getGrowthTemplate(templateId);
  if (!tpl) return NextResponse.json({ error: "Unknown templateId" }, { status: 400 });

  const campaignKey = typeof body.campaignKey === "string" ? body.campaignKey.trim() : "";
  if (!campaignKey) return NextResponse.json({ error: "campaignKey is required (e.g. 'alpha-2026-06-29')." }, { status: 400 });

  const sections: Record<string, boolean> = {};
  if (body.sections && typeof body.sections === "object") {
    for (const [k, val] of Object.entries(body.sections as Record<string, unknown>)) {
      if (typeof val === "boolean") sections[k] = val;
    }
  }

  const dryRun = body.dryRun === true;

  // Global values from the admin; per-recipient keys are stripped so they can
  // never be injected from the client — they're rebuilt from server data.
  const globalValues: Record<string, string> = {};
  if (body.values && typeof body.values === "object") {
    for (const [k, v] of Object.entries(body.values as Record<string, unknown>)) {
      if (typeof v === "string" && !PER_RECIPIENT_KEYS.includes(k as (typeof PER_RECIPIENT_KEYS)[number]) && !SERVER_KEYS.includes(k)) {
        globalValues[k] = v;
      }
    }
  }

  // Recipients: explicit, non-empty, de-duplicated, capped.
  const rawRecipients = Array.isArray(body.recipients) ? body.recipients : [];
  const allRecipients = Array.from(
    new Set(rawRecipients.filter((e): e is string => typeof e === "string" && e.trim().length > 0).map(e => e.trim().toLowerCase()))
  );
  // Malformed addresses are excluded here, server-side, BEFORE any recipient
  // lookup or send — they are never handed to Resend. Enforced independent of
  // any UI filtering. The known bad legacy addresses (no dot in the domain)
  // are caught here.
  const recipients = allRecipients.filter(e => isValidEmail(e));
  const skippedInvalid = allRecipients.filter(e => !isValidEmail(e));
  if (allRecipients.length === 0) {
    return NextResponse.json({ error: "recipients must be a non-empty list of emails." }, { status: 400 });
  }
  if (recipients.length === 0) {
    return NextResponse.json(
      { error: "No valid recipient emails after excluding malformed addresses.", skippedInvalid },
      { status: 400 }
    );
  }
  if (recipients.length > MAX_SEND) {
    return NextResponse.json({ error: `Too many recipients (${recipients.length}). Max is ${MAX_SEND}.` }, { status: 400 });
  }

  if (!supabaseAdmin) {
    return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY is not configured." }, { status: 500 });
  }

  // Authoritative recipient data: only people with a xyra account or a
  // waitlist row can be emailed (see lib/emailRecipients.ts).
  const [{ known: byEmail, error: lookupErr }, hidden, optOuts] = await Promise.all([resolveRecipients(recipients), loadHiddenPeople(), loadOptOuts()]);
  if (!optOuts) {
    return NextResponse.json({ error: "Couldn't read who opted out, so nothing can be sent. Run supabase/migrations/2026-12-25-email-safety.sql if it hasn't been." }, { status: 503 });
  }
  const postalAddress = (process.env.EMAIL_POSTAL_ADDRESS ?? "").trim();
  if (lookupErr) {
    return NextResponse.json({ error: "Failed to look up recipients.", detail: lookupErr }, { status: 500 });
  }

  // Already-sent for this campaign (idempotency).
  const { data: sentRows, error: sentErr } = await supabaseAdmin
    .from("email_campaign_recipients")
    .select("email")
    .eq("campaign_key", campaignKey)
    .in("email", recipients);
  if (sentErr) {
    return NextResponse.json({ error: "Failed to check prior sends.", detail: sentErr.message }, { status: 500 });
  }
  const alreadySent = new Set((sentRows ?? []).map(r => (r.email as string).toLowerCase()));

  const skippedExcluded = recipients.filter(e => isExcluded(e, hidden));
  const excludedSet = new Set(skippedExcluded);
  const optedOut = new Set(optOuts.map(o => o.email));
  const skippedOptedOut = recipients.filter(e => !excludedSet.has(e) && optedOut.has(e));
  for (const e of skippedOptedOut) excludedSet.add(e);
  const skippedUnknown = recipients.filter(e => !excludedSet.has(e) && !byEmail.has(e));
  const skippedDuplicate = recipients.filter(e => !excludedSet.has(e) && byEmail.has(e) && alreadySent.has(e));
  const willSend = recipients.filter(e => !excludedSet.has(e) && byEmail.has(e) && !alreadySent.has(e));

  // Recipients who will receive a neutral greeting (no usable name) because
  // their name is blank or the import placeholder. Surfaced in the
  // dry run so the sender knows; personalization suppression itself happens in
  // buildRecipientValues at send time.
  const isPlaceholderName = (n: string | null) => {
    const t = (n ?? "").trim();
    return !t || t.toLowerCase() === NAME_PLACEHOLDER.toLowerCase();
  };
  const placeholderNameRecipients = willSend.filter(e => isPlaceholderName(byEmail.get(e)?.name ?? null));

  const subjectOverride = typeof body.subject === "string" && body.subject.trim() ? body.subject.trim() : null;
  const subject = subjectOverride ?? tpl.buildSubject(globalValues);

  // Required global content must be present — never send a half-filled email.
  // Disabled sections are excluded from the requirement.
  const missingGlobals = missingRequiredGlobals(tpl, globalValues, sections);

  // People without their own invite code get the shared fallback code. Make
  // sure it's real before anyone is sent a link that goes nowhere.
  const inviteOn = tpl.sections.some(s => s.key === "referral") && sections.referral !== false && (templateId !== "general-message" || Boolean(globalValues.referral_intro?.trim()));
  const fallbackCode = cleanCode(globalValues.fallback_invite_code);
  const needFallback = inviteOn ? willSend.filter(e => !byEmail.get(e)?.inviteCode) : [];
  const fallbackLive = fallbackCode && needFallback.length ? await isLiveInviteCode(fallbackCode) : true;
  const inviteFallback = inviteOn ? { code: fallbackCode, people: needFallback.length, live: fallbackLive } : null;
  if (inviteOn && fallbackCode && needFallback.length && !fallbackLive) {
    missingGlobals.push("fallback_invite_code");
  }

  // Bind a signed token to the exact send payload (template, campaign key,
  // subject, global content, sections, and requested recipients). The real send
  // requires it back and re-verifies, so a send can't be made directly without
  // a matching, recent dry run.
  const fingerprintInput = { templateId, campaignKey, subject, values: globalValues, sections, recipients };

  if (dryRun) {
    return NextResponse.json({
      dryRun: true,
      templateId,
      campaignKey,
      subject,
      missingGlobals,
      missingAddress: !postalAddress,
      inviteFallback,
      counts: {
        requested: allRecipients.length,
        valid: recipients.length,
        willSend: willSend.length,
        skippedDuplicate: skippedDuplicate.length,
        skippedUnknown: skippedUnknown.length,
        skippedInvalid: skippedInvalid.length,
        skippedExcluded: skippedExcluded.length,
        skippedOptedOut: skippedOptedOut.length,
        placeholderName: placeholderNameRecipients.length,
      },
      willSend,
      skippedDuplicate,
      skippedUnknown,
      skippedInvalid,
      skippedExcluded,
      skippedOptedOut,
      placeholderNameRecipients,
      dryRunToken: issueDryRunToken(fingerprintInput),
    });
  }

  // ── Real send from here ──────────────────────────────────────────────────
  // Require proof of a recent, matching dry run before anything else in the
  // send path. This is enforced server-side and does not trust the client UI.
  const dryRunToken = typeof body.dryRunToken === "string" ? body.dryRunToken : "";
  const dryRunCheck = verifyDryRunToken(dryRunToken, fingerprintInput);
  if (!dryRunCheck.ok) {
    return NextResponse.json({ error: dryRunCheck.reason }, { status: 400 });
  }

  if (!postalAddress) {
    return NextResponse.json({ error: "Set EMAIL_POSTAL_ADDRESS first: marketing email must show a postal address." }, { status: 400 });
  }

  const expected = tpl.confirmPhrase;
  if (body.confirm !== expected) {
    return NextResponse.json({ error: `Confirmation phrase mismatch. Type "${expected}" to send.` }, { status: 400 });
  }
  if (missingGlobals.length > 0) {
    return NextResponse.json({ error: `Missing required fields: ${missingGlobals.map(k => `{{${k}}}`).join(", ")}.` }, { status: 400 });
  }
  if (!subjectOverride && !tpl.buildSubject(globalValues).trim()) {
    return NextResponse.json({ error: "Subject is required." }, { status: 400 });
  }
  if (!resend) {
    return NextResponse.json({ error: "RESEND_API_KEY is not configured." }, { status: 500 });
  }
  if (willSend.length === 0) {
    return NextResponse.json({ error: "Nothing to send — all recipients are unknown, team/test/hidden, opted out, or already sent.", skippedDuplicate, skippedUnknown, skippedExcluded, skippedOptedOut }, { status: 400 });
  }

  // Growth emails send from GROWTH_EMAIL_FROM (separate from the analytics/
  // digest sender), falling back to the analytics sender for local compat.
  // If the configured value already includes a display name ("Name <email>"),
  // use it verbatim; only a bare address gets wrapped with a default display
  // name (re-wrapping a "Name <email>" produces an invalid 422 `from`).
  const fromConfigured = process.env.GROWTH_EMAIL_FROM || process.env.ANALYTICS_REPORT_FROM_EMAIL || "shayan@xyra.dev";
  const resolved = resolveSenderFrom({ templateId, values: globalValues, fallbackAddress: fromConfigured, requireWhitelistedPlainAddress: true });
  if (!resolved.from) return NextResponse.json({ error: resolved.error }, { status: 400 });
  const from = resolved.from;
  const sentBy = typeof body.sentBy === "string" ? body.sentBy.slice(0, 200) : null;
  const base = siteBaseUrl();

  // Record the run.
  const { data: runRow, error: runErr } = await supabaseAdmin
    .from("email_campaign_runs")
    .insert({ campaign_key: campaignKey, template_id: templateId, subject, recipient_count: willSend.length, sent_by: sentBy })
    .select("id")
    .single();
  if (runErr) {
    return NextResponse.json({ error: "Failed to record campaign run.", detail: runErr.message }, { status: 500 });
  }
  const runId = runRow?.id ?? null;

  const sent: string[] = [];
  const failed: { email: string; detail: Record<string, unknown> }[] = [];

  let optedOutMeanwhile = 0;

  for (const email of willSend) {
    // A long send takes minutes: someone may have unsubscribed since it began.
    const { data: gone, error: goneErr } = await supabaseAdmin.from("email_optouts").select("email").eq("email", email).maybeSingle();
    if (goneErr) {
      failed.push({ email, detail: { message: `opt-out check failed: ${goneErr.message}` } });
      continue;
    }
    if (gone) {
      optedOutMeanwhile++;
      continue;
    }
    const who: KnownRecipient = byEmail.get(email)!;

    // Claim the recipient first (unique index on campaign_key+email). A
    // unique-violation here means a concurrent run already claimed it — skip.
    const { data: claim, error: claimErr } = await supabaseAdmin
      .from("email_campaign_recipients")
      .insert({ campaign_key: campaignKey, template_id: templateId, email, run_id: runId, status: "pending" })
      .select("unsub_token")
      .single();
    if (claimErr) {
      if (claimErr.code === "23505") continue; // already sent by a concurrent run
      failed.push({ email, detail: { message: claimErr.message } });
      continue;
    }

    const unsubscribe = unsubscribeUrl(base, claim.unsub_token as string);
    const values = { ...buildRecipientValues(globalValues, { name: who.name, inviteCode: who.inviteCode }, base), unsubscribe_link: unsubscribe, postal_address: postalAddress };
    // Every xyra link says it came from this email (src/lib/emailLinkTags.ts),
    // so clicks land as Email · <campaign> on Analytics instead of "direct".
    const tag = { campaign: campaignKey };
    const html = tagEmailHtml(tpl.buildHtml(values, sections), tag);
    const text = tagEmailText(tpl.buildText(values, sections), tag);

    const { data: accepted, error: sendErr } = await resend.emails.send({
      from,
      to: email,
      subject,
      html,
      text,
      headers: unsubscribeHeaders(unsubscribe),
    });

    if (sendErr) {
      // Roll back the claim so this recipient can be retried on a later run.
      await supabaseAdmin.from("email_campaign_recipients").delete().eq("campaign_key", campaignKey).eq("email", email);
      failed.push({ email, detail: serializeError(sendErr) });
      continue;
    }

    await supabaseAdmin
      .from("email_campaign_recipients")
      .update({ status: "sent", resend_id: accepted?.id ?? null })
      .eq("campaign_key", campaignKey)
      .eq("email", email);
    sent.push(email);
  }

  // People who opted out mid-send were left out on purpose: don't let the log
  // call them "didn't get it" and offer a retry.
  if (optedOutMeanwhile > 0 && runId != null) {
    await supabaseAdmin.from("email_campaign_runs").update({ recipient_count: willSend.length - optedOutMeanwhile }).eq("id", runId);
  }

  return NextResponse.json({
    sent: true,
    mode: "real",
    runId,
    campaignKey,
    subject,
    counts: {
      requested: allRecipients.length,
      valid: recipients.length,
      sent: sent.length,
      failed: failed.length,
      skippedDuplicate: skippedDuplicate.length,
      skippedUnknown: skippedUnknown.length,
      skippedInvalid: skippedInvalid.length,
      skippedExcluded: skippedExcluded.length,
      skippedOptedOut: skippedOptedOut.length + optedOutMeanwhile,
      placeholderName: placeholderNameRecipients.length,
    },
    failed,
    skippedDuplicate,
    skippedUnknown,
    skippedInvalid,
    skippedExcluded,
  });
}
