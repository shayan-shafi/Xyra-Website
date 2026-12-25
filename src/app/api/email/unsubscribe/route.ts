import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { optOut, undoUnsubscribe } from "@/lib/emailOptOuts";
import { UUID_RE } from "@/lib/emailSafety";

// The unsubscribe link in Email Ops emails.
//   GET   shows one button. It changes nothing: inbox security scanners open
//         every link, and would unsubscribe people who never asked.
//   POST  unsubscribes. Also what Gmail / Apple Mail call for their own
//         Unsubscribe button (RFC 8058). undo=1 turns email back on.

export const dynamic = "force-dynamic";

const page = (title: string, line: string, extra = "", status = 200) =>
  new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>xyra emails</title></head>
<body style="margin:0;background:#fbfaf8;font-family:Georgia,'Times New Roman',serif;color:#111;">
<main style="max-width:440px;margin:0 auto;padding:72px 24px;">
<div style="font-size:24px;font-weight:600;margin:0 0 24px;">xyra</div>
<h1 style="font-size:20px;font-weight:400;line-height:1.5;margin:0 0 12px;">${title}</h1>
<p style="font-size:16px;line-height:1.5;color:#555;margin:0 0 28px;">${line}</p>${extra}
</main></body></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );

const button = (label: string, undo = false) =>
  `<form method="post">${undo ? '<input type="hidden" name="undo" value="1">' : ""}<button style="font:16px Georgia,serif;padding:13px 26px;border-radius:999px;border:1px solid #111;cursor:pointer;${undo ? "background:none;color:#111;" : "background:#111;color:#fff;"}">${label}</button></form>`;

const broken = () => page("this link doesn't work.", "reply to any of our emails and we'll take you off by hand.", "", 404);
const failed = () => page("that didn't save.", "try again in a minute, or reply to the email and we'll take you off by hand.", button("try again"), 500);

type Found = { email: string } | "missing" | "error";
async function find(request: Request): Promise<Found> {
  const token = new URL(request.url).searchParams.get("t") ?? "";
  if (!UUID_RE.test(token)) return "missing";
  if (!supabaseAdmin) return "error";
  const { data, error } = await supabaseAdmin.from("email_campaign_recipients").select("email").eq("unsub_token", token).maybeSingle();
  if (error) {
    console.error("unsubscribe lookup:", error.message);
    return "error";
  }
  return data ? { email: String(data.email).trim().toLowerCase() } : "missing";
}

// A test send's link: shows the page, changes nothing.
const isTest = (request: Request) => new URL(request.url).searchParams.get("t") === "test";

export async function GET(request: Request) {
  if (!isTest(request)) {
    const who = await find(request);
    if (who === "missing") return broken();
    if (who === "error") return failed();
  }
  return page("stop getting emails from xyra?", "you'll still get the ones your account needs, like sign-in links.", button("unsubscribe"));
}

export async function POST(request: Request) {
  const undo = (await request.formData().catch(() => null))?.get("undo") === "1";
  if (!isTest(request)) {
    const who = await find(request);
    if (who === "missing") return broken();
    if (who === "error") return failed();
    if (!(undo ? await undoUnsubscribe(who.email) : await optOut(who.email, "unsubscribed"))) return failed();
  }
  return undo
    ? page("you're back on the list.", "thanks for sticking around.")
    : page("done. no more emails.", "you'll still get the ones your account needs, like sign-in links.", button("that was a mistake", true));
}
