import { NextResponse } from "next/server";
import { tagEmailHtml, tagEmailText } from "@/lib/emailLinkTags";
import { resend } from "@/lib/resend";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { internalTestRecipients } from "@/lib/emailTestRecipients";
import { buildEmailFromBody, INVESTOR_SENDER } from "../emailServer";

// ── Investor update: TEST send ───────────────────────────────────────────────
// Goes ONLY to the internal test recipients (the same rule as Email Ops' test
// send: GROWTH_EMAIL_TEST_RECIPIENTS, team work inboxes only), with [TEST] in
// the subject. Any recipient list in the body is ignored: there is no code
// path here that can email anyone else. Nothing is logged, so a test never
// counts as a send in the log.
// Lives under /admin so the path-scoped admin cookie reaches it.

export async function POST(request: Request) {
  // Like Email Ops' test send, this works without ENABLE_GROWTH_EMAIL_SENDS:
  // it can only reach the founders' own inboxes.
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const recipients = internalTestRecipients();
  if (recipients.length === 0) {
    return NextResponse.json({ error: "No internal test recipients. Set GROWTH_EMAIL_TEST_RECIPIENTS." }, { status: 500 });
  }
  if (!resend) return NextResponse.json({ error: "RESEND_API_KEY is not configured." }, { status: 500 });

  const built = await buildEmailFromBody(body);
  if ("error" in built) return NextResponse.json({ error: built.error }, { status: 400 });

  const subject = `[TEST] ${built.subject}`;
  const { error } = await resend.emails.send({ from: INVESTOR_SENDER, to: recipients, subject, html: tagEmailHtml(built.html, { campaign: "investor-update-test" }), text: tagEmailText(built.text, { campaign: "investor-update-test" }) });
  if (error) {
    console.error("snapshot/test-send:", error);
    return NextResponse.json({ error: `Test email failed: ${(error as { message?: string }).message ?? "unknown error"}` }, { status: 500 });
  }
  return NextResponse.json({ sent: true, mode: "test", recipients, subject });
}
