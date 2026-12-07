import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isValidEmail } from "@/lib/emailValidation";
import { clipStr, pickFirstTouch, safeVisitorId } from "@/lib/waitlistShared";
import { sendXConversion } from "@/lib/xConversions";
import { cleanAttribution, cleanNodeToken, newToken, rememberEmailId, sendHandoffEmail } from "@/lib/handoff";
import { cleanInviteCode } from "@/lib/appInvite";
import { appCors } from "@/lib/appCors";

// POST /api/handoff — "send it to my laptop" (see src/lib/handoff.ts).
// Body: { email, visitor_id?, first_touch?, attribution?, x?, invite?, node? }
// attribution = the sign-up link params the phone would have used (ft_*,
// ft_vid, lt_ref); /l/<token> puts them on the laptop's link.
// invite = the code of the invite page it was sent from (xyra.dev/invite/QUWA):
// kept on the row so the emailed link opens sign-up with it (2026-12-02).
// node = a shared node's invite token, sent by app.xyra.dev/join/<token> on a
// phone (2026-12-07, hence the CORS): the emailed link opens sign-up with
// &node=<token> and the new account joins the node.
//
// New email → row + email #1 + X "Sign up" conversion (consent-gated).
// Same email again → the same link re-sent as email #1, and the reminder
// clock restarts; at most once every 2 minutes (a double tap sends one email).

const RESEND_GAP_MS = 2 * 60 * 1000;

export async function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: appCors(request) });
}

export async function POST(request: Request) {
  const res = await handle(request);
  for (const [k, v] of Object.entries(appCors(request))) res.headers.set(k, v);
  return res;
}

async function handle(request: Request): Promise<NextResponse> {
  try {
    const db = supabaseAdmin;
    if (!db) return NextResponse.json({ error: "not configured" }, { status: 503 });

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid body" }, { status: 400 });

    const raw = clipStr(body.email, 254);
    if (!raw || !isValidEmail(raw)) return NextResponse.json({ error: "that email doesn't look right" }, { status: 400 });
    const email = raw.toLowerCase();
    const invite = body.invite ? cleanInviteCode(String(body.invite)) : null;
    const node = cleanNodeToken(body.node);

    const { data: existing, error: lookupErr } = await db
      .from("handoff_requests")
      .select("id, token, last_email_at, invite_code")
      .eq("email", email)
      .maybeSingle();
    if (lookupErr) {
      console.error("handoff lookup error:", lookupErr);
      return NextResponse.json({ error: "something went wrong" }, { status: 500 });
    }

    const now = new Date();

    if (existing) {
      const last = existing.last_email_at ? Date.parse(existing.last_email_at) : 0;
      const code = invite ?? (existing.invite_code as string | null) ?? null;
      if (invite && invite !== existing.invite_code) await db.from("handoff_requests").update({ invite_code: invite }).eq("id", existing.id);
      if (node) await rememberNode(db, existing.id, node);
      if (now.getTime() - last < RESEND_GAP_MS) return NextResponse.json({ ok: true, resent: false });
      const sent = await sendHandoffEmail(1, email, existing.token, code);
      if (!sent) return NextResponse.json({ error: "couldn't send the email, try again" }, { status: 502 });
      await db
        .from("handoff_requests")
        .update({ emails_sent: 1, first_sent_at: now.toISOString(), last_email_at: now.toISOString(), unsubscribed_at: null })
        .eq("id", existing.id);
      await rememberEmailId(db, existing.id, sent);
      return NextResponse.json({ ok: true, resent: true });
    }

    const x = body.x && typeof body.x === "object" ? (body.x as { allowed?: unknown; twclid?: unknown }) : {};
    const token = newToken();
    const firstTouch = pickFirstTouch(body.first_touch);
    const { data: row, error: insertErr } = await db
      .from("handoff_requests")
      .insert({
        email,
        token,
        visitor_id: safeVisitorId(body.visitor_id),
        ...(firstTouch ?? {}),
        twclid: x.allowed === true ? clipStr(x.twclid, 512) : null,
        invite_code: invite,
      })
      .select("id")
      .single();
    if (insertErr || !row) {
      console.error("handoff insert error:", insertErr);
      return NextResponse.json({ error: "something went wrong" }, { status: 500 });
    }

    // Before the email: the link in it reads the row when it's opened.
    if (node) await rememberNode(db, row.id, node);
    const sent = await sendHandoffEmail(1, email, token, invite);
    if (!sent) {
      // No email went, so no row: they can simply try again.
      await db.from("handoff_requests").delete().eq("id", row.id);
      return NextResponse.json({ error: "couldn't send the email, try again" }, { status: 502 });
    }
    await db
      .from("handoff_requests")
      .update({ emails_sent: 1, first_sent_at: now.toISOString(), last_email_at: now.toISOString() })
      .eq("id", row.id);
    await rememberEmailId(db, row.id, sent);
    await rememberAttribution(db, row.id, body.attribution);

    await sendXConversion({ kind: "signup", request, email, x: body.x });

    return NextResponse.json({ ok: true, resent: false }, { status: 201 });
  } catch (err) {
    console.error("handoff error:", err);
    return NextResponse.json({ error: "something went wrong" }, { status: 500 });
  }
}

/** Its own write, like rememberEmailId: a database without the attribution column
 *  yet (supabase/migrations/2026-12-02-handoff-attribution.sql) loses nothing else. */
async function rememberAttribution(db: NonNullable<typeof supabaseAdmin>, rowId: number, raw: unknown): Promise<void> {
  const attribution = cleanAttribution(raw);
  if (!attribution) return;
  try {
    const { error } = await db.from("handoff_requests").update({ attribution }).eq("id", rowId);
    if (error) console.error("handoff: attribution not saved (column missing?)", error.message);
  } catch {
    /* never in the way */
  }
}

/** Its own write too: a database without node_token yet
 *  (supabase/migrations/2026-12-07-handoff-node.sql) still sends the link. */
async function rememberNode(db: NonNullable<typeof supabaseAdmin>, rowId: number, node: string): Promise<void> {
  try {
    const { error } = await db.from("handoff_requests").update({ node_token: node }).eq("id", rowId);
    if (error) console.error("handoff: node token not saved (column missing?)", error.message);
  } catch {
    /* never in the way */
  }
}
