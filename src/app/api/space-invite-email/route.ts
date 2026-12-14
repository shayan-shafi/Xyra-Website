import { NextResponse } from "next/server";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { appCors } from "@/lib/appCors";
import { isValidEmail } from "@/lib/emailValidation";
import { cleanInviteCode } from "@/lib/appInvite";
import { INVITE_TOKEN_RE, sendInviteEmail, type InviteEmail } from "@/lib/spaceInviteEmail";

// POST /api/space-invite-email — app.xyra.dev, right after it made an invite
// with an email on it (see src/lib/spaceInviteEmail.ts).
// Headers: Authorization: Bearer <the user's app session token>. Body: { token, ref? }
// (ref = the inviter's own invite code, put on the link like a copied one).
// Sends only when: the caller is who made the invite, it has an email, it's
// open (not used, taken back or run out), made in the last hour, and not
// mailed before. One email per invite, ever. The app already caps invites at
// 30 a day per person.

const FRESH_MS = 60 * 60 * 1000;

export async function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: appCors(request) });
}

export async function POST(request: Request) {
  const res = await handle(request);
  for (const [k, v] of Object.entries(appCors(request))) res.headers.set(k, v);
  return res;
}

const no = (error: string, status: number) => NextResponse.json({ error }, { status });

async function handle(request: Request): Promise<NextResponse> {
  try {
    const db = supabaseAppAdmin;
    if (!db) return no("not configured", 503);
    const jwt = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!jwt) return no("sign in first", 401);
    const { data: who, error: authErr } = await db.auth.getUser(jwt);
    if (authErr || !who?.user) return no("sign in first", 401);
    const me = who.user.id;

    const body = await request.json().catch(() => null);
    const token = body && typeof body.token === "string" ? body.token : "";
    if (!INVITE_TOKEN_RE.test(token)) return no("that invite doesn't exist", 400);

    const { data: inv, error } = await db
      .from("space_invites")
      .select("id, space_id, world_id, invited_by, email, created_at, expires_at, accepted_at, revoked_at, emailed_at")
      .eq("token", token)
      .maybeSingle();
    if (error) { console.error("invite email lookup:", error.message); return no("something went wrong", 500); }
    if (!inv || inv.invited_by !== me) return no("that invite doesn't exist", 404);
    if (!inv.email || !isValidEmail(inv.email)) return no("that invite has no email on it", 400);
    if (inv.emailed_at) return NextResponse.json({ ok: true, sent: false });
    if (inv.accepted_at || inv.revoked_at || Date.parse(inv.expires_at) <= Date.now()) return no("that invite is closed", 409);
    if (Date.now() - Date.parse(inv.created_at) > FRESH_MS) return no("that invite is too old to email; make a new one", 409);

    // Claim it before sending, so a double tap mails once.
    const { data: claimed } = await db
      .from("space_invites")
      .update({ emailed_at: new Date().toISOString() })
      .eq("id", inv.id)
      .is("emailed_at", null)
      .select("id");
    if (!claimed?.length) return NextResponse.json({ ok: true, sent: false });

    const ref = body.ref ? cleanInviteCode(String(body.ref)) : null;
    const email = await describe(db, inv, me, token);
    if (email) email.ref = ref;
    const id = email ? await sendInviteEmail(String(inv.email), email) : null;
    if (!id) {
      await db.from("space_invites").update({ emailed_at: null }).eq("id", inv.id);
      return no("couldn't send the email, try again", 502);
    }
    return NextResponse.json({ ok: true, sent: true });
  } catch (err) {
    console.error("invite email error:", err);
    return no("something went wrong", 500);
  }
}

type Db = NonNullable<typeof supabaseAppAdmin>;

/** Who's asking and into what, as the email says it. */
async function describe(db: Db, inv: { space_id: string | null; world_id: string | null }, me: string, token: string): Promise<InviteEmail | null> {
  const [{ data: profile }, { data: user }] = await Promise.all([
    db.from("profiles").select("username, display_name").eq("user_id", me).maybeSingle(),
    db.from("users").select("name").eq("auth_id", me).limit(1).maybeSingle(),
  ]);
  const real = String(profile?.display_name || user?.name || "").trim().replace(/\s+/g, " ");
  const handle = profile?.username ? `@${profile.username}` : "";
  const who = real && handle ? `${real} (${handle})` : real || handle || "someone";
  const short = real ? real.split(" ")[0] : handle || "someone";

  if (inv.space_id) {
    const { data: s } = await db.from("spaces").select("name").eq("id", inv.space_id).maybeSingle();
    if (!s) return null;
    return { who, short, kind: "node", names: [String(s.name)], token };
  }
  const { data: nodes } = await db.from("spaces").select("name, created_at").eq("world_id", inv.world_id).is("archived_at", null).order("created_at");
  return { who, short, kind: "world", names: (nodes ?? []).map((n) => String(n.name)), token };
}
