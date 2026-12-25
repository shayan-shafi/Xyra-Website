import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { appCors } from "@/lib/appCors";
import { resend } from "@/lib/resend";
import { buildBrainEmail, isBrainEmailKind, sendOnce } from "@/lib/brainReadyEmail";

// POST /api/brain-ready-email { kind: "ready" | "finish" } (src/lib/brainReadyEmail.ts)
// Two callers:
//   - app.xyra.dev/start, with the user's own session token
//   - the app's AI connector (api/_lib/phoneBrainEmail), with BRAIN_EMAIL_SECRET
//     and { user_id }: "ready" only, and only an account made on a phone
// It only ever writes to the account's own confirmed address, once per kind,
// and "ready" needs a real batch of memories to be there.

export async function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: appCors(request) });
}

export async function POST(request: Request) {
  const res = await handle(request);
  for (const [k, v] of Object.entries(appCors(request))) res.headers.set(k, v);
  return res;
}

/** One stray memory isn't a brain to look at (2026-12-25: ChatGPT that knew nobody saved one). Same as the app's lib/phoneStart. */
const ENOUGH = 5;

const no = (error: string, status: number) => NextResponse.json({ error }, { status });
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isServer(token: string): boolean {
  const secret = (process.env.BRAIN_EMAIL_SECRET ?? "").trim();
  if (!secret) return false;
  const a = Buffer.from(token), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function handle(request: Request): Promise<NextResponse> {
  try {
    const db = supabaseAppAdmin;
    if (!db || !resend) return no("not configured", 503);
    const mail = resend;
    const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (!token) return no("sign in first", 401);
    const body = await request.json().catch(() => null);
    const kind = body?.kind;
    if (!isBrainEmailKind(kind)) return no("unknown email", 400);

    const server = isServer(token);
    if (server && (kind !== "ready" || !UUID_RE.test(String(body.user_id ?? "")))) return no("bad request", 400);
    const { data, error } = server ? await db.auth.admin.getUserById(String(body.user_id)) : await db.auth.getUser(token);
    const user = data?.user;
    if (error || !user) return no("sign in first", 401);
    if (server && user.user_metadata?.firstrun_on !== "phone") return no("not a phone start", 409);
    if (!user.email || !user.email_confirmed_at) return no("no confirmed email", 409);

    if (kind === "ready") {
      const { count, error: countErr } = await db.from("user_facts").select("id", { count: "exact", head: true }).eq("user_id", user.id)
        .like("source", "agent:%"); // from their AI: what they answered before signing up isn't "your ai started filling your brain"
      if (countErr) { console.error("brain email count:", countErr.message); return no("something went wrong", 500); }
      if ((count ?? 0) < ENOUGH) return no("not enough saved yet", 409); // the next save asks again
    }

    const col = kind === "ready" ? "ready_sent_at" : "finish_sent_at";
    const to = user.email;
    const { error: rowErr } = await db.from("brain_emails").upsert({ user_id: user.id }, { onConflict: "user_id", ignoreDuplicates: true });
    if (rowErr) { console.error("brain email row:", rowErr.message); return no("something went wrong", 500); }

    const out = await sendOnce({
      claim: async () => {
        const { data: got, error: e } = await db.from("brain_emails").update({ [col]: new Date().toISOString() }).eq("user_id", user.id).is(col, null).select("user_id");
        if (e) throw new Error(e.message);
        return !!got?.length;
      },
      release: async () => { await db.from("brain_emails").update({ [col]: null }).eq("user_id", user.id); },
      send: async () => {
        const from = process.env.HANDOFF_FROM_EMAIL ?? "shayan@xyra.dev";
        const { data: sent, error: e } = await mail.emails.send({ from: `shayan from xyra <${from}>`, to: [to], ...buildBrainEmail(kind) });
        if (e || !sent?.id) console.error("brain email failed:", JSON.stringify(e));
        return !e && !!sent?.id;
      },
    });
    if (out === "failed") return no("couldn't send the email, try again", 502);
    return NextResponse.json({ ok: true, sent: out === "sent" });
  } catch (err) {
    console.error("brain email error:", err);
    return no("something went wrong", 500);
  }
}
