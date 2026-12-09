import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { resend } from "@/lib/resend";
import { dailyDigest } from "@/lib/digests";

// The founders' DAILY digest: yesterday (Chicago) in five numbers (visitors,
// pressed Start, accounts, visit → account, activated) vs the same weekday a
// week before, the last 7 days, and yesterday's new accounts. Numbers come
// from the KPI snapshot, so they match /admin/snapshot (src/lib/digests.ts).
// Schedule: vercel.json, "0 11 * * *" = 5am Chicago in winter (CST, UTC−6),
// 6am in summer (CDT, UTC−5); Vercel cron runs in UTC.
// See it without sending: /admin/snapshot/digest-preview?kind=daily

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function unauthorized() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

// Same cron-secret pattern as /api/cron/analytics-report.
function authOk(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const authHeader = request.headers.get("authorization") ?? "";
  if (authHeader === `Bearer ${secret}`) return true;

  const url = new URL(request.url);
  if (url.searchParams.get("secret") === secret) return true;

  return false;
}

// Resend returns ErrorResponse objects (name, message, statusCode) rather than
// throwing. String() on those produces "[object Object]", so we extract fields
// explicitly and fall back to JSON.stringify for anything unexpected.
function serializeError(err: unknown): Record<string, unknown> {
  if (err == null) return { raw: String(err) };
  if (typeof err === "string") return { message: err };
  if (typeof err !== "object") return { raw: String(err) };
  const e = err as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  if (typeof e.name === "string") result.name = e.name;
  if (typeof e.message === "string") result.message = e.message;
  if (typeof e.statusCode === "number") result.statusCode = e.statusCode;
  if (Object.keys(result).length === 0) {
    try {
      result.raw = JSON.stringify(err);
    } catch {
      result.raw = String(err);
    }
  }
  return result;
}

function recipientList(): string[] {
  const recipientsRaw = process.env.DAILY_SIGNUPS_RECIPIENTS || process.env.ANALYTICS_REPORT_RECIPIENTS || "";
  return recipientsRaw
    .split(",")
    .map(e => e.trim())
    .filter(e => e.includes("@"));
}

export async function GET(request: Request) {
  if (!authOk(request)) return unauthorized();

  const url = new URL(request.url);
  const dryRun = url.searchParams.get("dryRun") === "1";
  const force = url.searchParams.get("force") === "1";
  const previewSend = url.searchParams.get("previewSend") === "1";
  // Sample numbers: only for a dry run (never sent).
  const demo = dryRun && url.searchParams.get("demo") === "1";

  let digest;
  try {
    digest = await dailyDigest({ demo });
  } catch (e) {
    console.error("Daily digest build failed:", e);
    return NextResponse.json({ error: "Failed to build the daily digest.", detail: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
  const windowDate = digest.windowDate; // "YYYY-MM-DD", the Chicago day summarized

  if (dryRun) {
    // Render the actual subject/text/html so the design can be previewed
    // without sending anything — no email send, no DB write below this point.
    return NextResponse.json({
      dryRun: true,
      windowDate,
      kpis: digest.snapshot.kpis,
      notes: digest.snapshot.notes,
      preview: { subject: digest.subject, text: digest.text, html: digest.html },
    });
  }

  const fromEmail = process.env.ANALYTICS_REPORT_FROM_EMAIL ?? "shayan@xyra.dev";

  // ── Preview send: sends the real HTML/text to the real recipients (so you
  // can check actual Gmail rendering), but is entirely separate from the real
  // digest path below — it never reads or writes daily_signup_digest_runs, so
  // it can't trip the unique window_date constraint or interfere with
  // duplicate-send protection. Subject is prefixed so recipients can tell
  // it apart from the real daily digest. ──────────────────────────────────
  if (previewSend) {
    const recipients = recipientList();
    if (recipients.length === 0) {
      return NextResponse.json(
        { error: "No recipients configured. Set DAILY_SIGNUPS_RECIPIENTS or ANALYTICS_REPORT_RECIPIENTS." },
        { status: 500 }
      );
    }
    if (!resend) {
      return NextResponse.json({ error: "RESEND_API_KEY is not configured." }, { status: 500 });
    }

    const subject = `[Preview] ${digest.subject}`;
    const { error: sendError } = await resend.emails.send({
      from: `Xyra Daily Signups <${fromEmail}>`,
      to: recipients,
      subject,
      html: digest.html,
      text: digest.text,
    });

    if (sendError) {
      const detail = serializeError(sendError);
      console.error("Daily signups preview send error:", JSON.stringify(detail));
      return NextResponse.json({ error: "Preview email send failed.", detail }, { status: 500 });
    }

    return NextResponse.json({ previewSent: true, recipients, subject });
  }

  // ── Duplicate-send guard: one send per Chicago calendar date, not a rolling
  // hours-since-last-send check, so a cron firing a few minutes early/late
  // never causes a double-send or a skipped day. ──────────────────────────
  if (!force && supabaseAdmin) {
    const { data: existing } = await supabaseAdmin
      .from("daily_signup_digest_runs")
      .select("id")
      .eq("window_date", windowDate)
      .maybeSingle();

    if (existing) {
      return NextResponse.json({
        skipped: true,
        reason: `Daily digest for ${windowDate} was already sent.`,
      });
    }
  }

  // ── Send email ────────────────────────────────────────────────
  const recipients = recipientList();
  if (recipients.length === 0) {
    return NextResponse.json(
      { error: "No recipients configured. Set DAILY_SIGNUPS_RECIPIENTS or ANALYTICS_REPORT_RECIPIENTS." },
      { status: 500 }
    );
  }

  if (!resend) {
    return NextResponse.json({ error: "RESEND_API_KEY is not configured." }, { status: 500 });
  }

  const { error: sendError } = await resend.emails.send({
    from: `Xyra Daily Signups <${fromEmail}>`,
    to: recipients,
    subject: digest.subject,
    html: digest.html,
    text: digest.text,
  });

  if (sendError) {
    const detail = serializeError(sendError);
    console.error("Daily signups send error:", JSON.stringify(detail));
    return NextResponse.json({ error: "Email send failed.", detail }, { status: 500 });
  }

  // ── Record the run ────────────────────────────────────────────
  if (supabaseAdmin) {
    const { error: dbErr } = await supabaseAdmin
      .from("daily_signup_digest_runs")
      .insert({ window_date: windowDate, recipients: recipients.join(",") });
    // Unique-violation here just means another concurrent invocation already
    // recorded this date — not a real failure.
    if (dbErr && dbErr.code !== "23505") console.error("Failed to record daily signups run:", dbErr.message);
  }

  const k = digest.snapshot.kpis;
  return NextResponse.json({
    sent: true,
    recipients,
    subject: digest.subject,
    windowDate,
    visitors: k.visitors.value,
    accounts: k.accounts.value,
  });
}
