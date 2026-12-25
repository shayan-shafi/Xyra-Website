import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { optOut } from "@/lib/emailOptOuts";
import { mailProblem, verifyWebhook } from "@/lib/emailSafety";

// Resend tells us when an email permanently bounced or was marked as spam:
// that address gets no more marketing email. Set up in Resend → Webhooks with
// only email.bounced and email.complained, and RESEND_WEBHOOK_SECRET here.
// A 5xx makes Resend try again, so nothing is lost if the database is down.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret || !supabaseAdmin) return NextResponse.json({ error: "not configured" }, { status: 503 });
  const body = await request.text();
  const id = request.headers.get("svix-id");
  const ok = verifyWebhook(secret, { id, timestamp: request.headers.get("svix-timestamp"), signature: request.headers.get("svix-signature") }, body);
  if (!ok || !id) return NextResponse.json({ error: "bad signature" }, { status: 401 });

  let event: unknown;
  try {
    event = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }
  const problem = mailProblem(event);
  if (!problem) return NextResponse.json({ ignored: true });

  // Opt out first: it matters more than the log, and is safe to repeat.
  for (const email of problem.emails) {
    if (!(await optOut(email, problem.type))) return NextResponse.json({ error: "not saved" }, { status: 500 });
  }
  const { error } = await supabaseAdmin.from("email_events").upsert(
    problem.emails.map((email, i) => ({ svix_id: i ? `${id}:${i}` : id, resend_id: problem.resendId, email, type: problem.type })),
    { onConflict: "svix_id", ignoreDuplicates: true },
  );
  if (error) {
    console.error("resend webhook log:", error.message);
    return NextResponse.json({ error: "not logged" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
