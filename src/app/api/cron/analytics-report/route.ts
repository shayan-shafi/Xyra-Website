import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { resend } from "@/lib/resend";
import { weeklyDigest } from "@/lib/digests";

// The founders' WEEKLY digest ("analytics report"): last Mon–Sun (Chicago) as
// the Snapshot page shows it on "Last wk": KPIs vs the week before, 12 weeks
// of visitors and accounts, what we shipped, what we did (src/lib/digests.ts).
//
// Schedule: vercel.json "0 15 * * 1" = Monday 15:00 UTC = 9am Chicago in
// winter (CST, UTC−6), 10am in summer (CDT, UTC−5). Vercel cron runs in UTC
// and has no time zones; move it to "0 14 * * 1" for 9am during DST.
//
// Once per week: a send is skipped when analytics_digest_runs already has a
// send at or after the end of the week being summarized (00:00 Chicago on the
// Monday after it), so a re-run or retry never double-sends. ?force=1 skips
// the check. ?dryRun=1 returns the email without sending or recording.
// See it in the browser: /admin/snapshot/digest-preview?kind=weekly

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function unauthorized() {
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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
  // Include the full stringified value if none of the expected fields are present
  // so we never silently swallow an unexpected error shape.
  if (Object.keys(result).length === 0) {
    try { result.raw = JSON.stringify(err); } catch { result.raw = String(err); }
  }
  return result;
}

function authOk(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  // Vercel Cron sends: Authorization: Bearer <CRON_SECRET>
  const authHeader = request.headers.get("authorization") ?? "";
  if (authHeader === `Bearer ${secret}`) return true;

  // Allow query-param for local curl tests: ?secret=<CRON_SECRET>
  const url = new URL(request.url);
  if (url.searchParams.get("secret") === secret) return true;

  return false;
}

export async function GET(request: Request) {
  if (!authOk(request)) return unauthorized();

  const url = new URL(request.url);
  const dryRun = url.searchParams.get("dryRun") === "1";
  const force = url.searchParams.get("force") === "1";
  // Sample numbers: only for a dry run (never sent).
  const demo = dryRun && url.searchParams.get("demo") === "1";

  // ── Fetch + build ─────────────────────────────────────────────
  let digest;
  try {
    digest = await weeklyDigest({ demo });
  } catch (e) {
    console.error("Weekly digest build failed:", e);
    return NextResponse.json({ error: "Failed to build the weekly digest.", detail: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }

  // Dry-run: return the email without sending or recording.
  if (dryRun) {
    return NextResponse.json({
      dryRun: true,
      week: { fromDay: digest.fromDay, toDay: digest.toDay },
      kpis: digest.snapshot.kpis,
      notes: digest.snapshot.notes,
      preview: { subject: digest.subject, text: digest.text, html: digest.html },
    });
  }

  // ── Once per week ─────────────────────────────────────────────
  if (!force && supabaseAdmin) {
    const { data: lastRun } = await supabaseAdmin
      .from("analytics_digest_runs")
      .select("sent_at")
      .order("sent_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lastRun?.sent_at && Date.parse(lastRun.sent_at) >= Date.parse(digest.weekEndIso)) {
      return NextResponse.json({
        skipped: true,
        reason: `The weekly digest for ${digest.fromDay} → ${digest.toDay} was already sent (${lastRun.sent_at}).`,
      });
    }
  }

  // ── Send email ────────────────────────────────────────────────
  const recipientsRaw = process.env.ANALYTICS_REPORT_RECIPIENTS ?? "";
  const recipients = recipientsRaw
    .split(",")
    .map(e => e.trim())
    .filter(e => e.includes("@"));

  if (recipients.length === 0) {
    return NextResponse.json(
      { error: "ANALYTICS_REPORT_RECIPIENTS is not set or contains no valid emails." },
      { status: 500 }
    );
  }

  if (!resend) {
    return NextResponse.json(
      { error: "RESEND_API_KEY is not configured." },
      { status: 500 }
    );
  }

  const fromEmail =
    process.env.ANALYTICS_REPORT_FROM_EMAIL ?? "shayan@xyra.dev";

  const { error: sendError } = await resend.emails.send({
    from: `Xyra Analytics <${fromEmail}>`,
    to: recipients,
    subject: digest.subject,
    html: digest.html,
    text: digest.text,
  });

  if (sendError) {
    const detail = serializeError(sendError);
    console.error("Digest send error:", JSON.stringify(detail));
    return NextResponse.json(
      { error: "Email send failed.", detail },
      { status: 500 }
    );
  }

  // ── Record the run ────────────────────────────────────────────
  if (supabaseAdmin) {
    const { error: dbErr } = await supabaseAdmin
      .from("analytics_digest_runs")
      .insert({
        recipients: recipients.join(","),
        window_days: 7,
      });
    if (dbErr) console.error("Failed to record digest run:", dbErr.message);
  }

  return NextResponse.json({
    sent: true,
    recipients,
    subject: digest.subject,
    week: { fromDay: digest.fromDay, toDay: digest.toDay },
  });
}
