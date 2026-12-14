// A shared-node / shared-world invite by email (2026-12-13, Shayan: "when
// people click to share, with username, also put in the potential of email
// and have it send them that email").
//
// The app makes the invite (create_world_invite / create_space_invite with
// p_email, app Supabase), then asks /api/space-invite-email to mail it. That
// route sends only for an invite the signed-in caller made, to the address on
// the invite, within the hour, once (space_invites.emailed_at). The link is
// the invite itself: app.xyra.dev/join/<token>.
//
// Email copy lives here. Shayan approves any change to it before it ships.

import { resend } from "@/lib/resend";
import { APP_ORIGIN } from "@/lib/site";

export const INVITE_TOKEN_RE = /^[a-f0-9]{32}$/;

export type InviteEmail = {
  /** The inviter as the email says them: "Cole Phillips (@colephil)", "@colephil", "Cole". */
  who: string;
  /** Their first name or username, for the subject and the sender. */
  short: string;
  /** A node's name (node invite), or the world's nodes (world invite). */
  kind: "node" | "world";
  names: string[];
  token: string;
  /** The inviter's own invite code, so a sign-up from the email is their referral too. */
  ref?: string | null;
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const quoted = (names: string[]) => names.map((n) => `"${n}"`);
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function inviteLink(token: string, ref?: string | null): string {
  return `${APP_ORIGIN}/join/${token}${ref ? `?invite=${encodeURIComponent(ref)}` : ""}`;
}

export function buildInviteEmail(e: InviteEmail): { subject: string; text: string; html: string } {
  const what = e.kind === "node"
    ? `${quoted(e.names)[0] ?? "a shared node"}, a shared node`
    : e.names.length
      ? `a shared world with them (${list(quoted(e.names))})`
      : "a shared world with them";
  const subject = e.kind === "node" || e.names.length
    ? `${e.short} shared ${list(quoted(e.names).slice(0, 2))}${e.names.length > 2 ? " and more" : ""} with you on xyra`
    : `${e.short} asked you into a shared world on xyra`;
  const lines = [
    `${e.who} asked you into ${what} on xyra.`,
    "you'd both keep it, and the AIs you each use can read it and add to it.",
    "new to xyra? the link starts your brain first, then you're in.",
  ];
  const button = "see the invite";
  const link = inviteLink(e.token, e.ref);
  const why = `you got this because ${e.short} typed your email into xyra. don't know them? ignore it and nothing happens.`;

  const text = [...lines.flatMap((l) => [l, ""]), `${button}: ${link}`, "", why].join("\n");
  const p = (s: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#111;">${esc(s)}</p>`;
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#fbfaf8;">
<span style="display:none;max-height:0;overflow:hidden;">${esc(lines[0])}</span>
<div style="max-width:520px;margin:0 auto;padding:40px 24px;font-family:Georgia,'Times New Roman',serif;">
<div style="font-size:24px;font-weight:600;color:#000;margin:0 0 28px;">xyra</div>
${lines.map(p).join("\n")}
<p style="margin:28px 0;"><a href="${link}" style="display:inline-block;background:#000;color:#fff;text-decoration:none;padding:13px 26px;border-radius:999px;font-family:Menlo,Consolas,monospace;font-size:13px;letter-spacing:0.02em;">${esc(button)}</a></p>
<p style="margin:0;font-family:Menlo,Consolas,monospace;font-size:11px;line-height:1.6;color:#888;">${esc(why)}</p>
</div></body></html>`;
  return { subject, text, html };
}

/** Sends it. Resend's message id, or null (and logs) when it can't. */
export async function sendInviteEmail(to: string, e: InviteEmail): Promise<string | null> {
  if (!resend) {
    console.error("invite email: RESEND_API_KEY not set");
    return null;
  }
  const from = process.env.HANDOFF_FROM_EMAIL ?? "shayan@xyra.dev";
  const { subject, text, html } = buildInviteEmail(e);
  // The sender's display name: "cole via xyra", never a quote or angle bracket.
  const name = `${e.short.replace(/["<>@]/g, "").trim() || "someone"} via xyra`;
  try {
    const { data, error } = await resend.emails.send({ from: `${name} <${from}>`, to: [to], subject, text, html });
    if (error || !data?.id) {
      console.error("invite email failed:", JSON.stringify(error));
      return null;
    }
    return data.id;
  } catch (err) {
    console.error("invite email error:", err);
    return null;
  }
}
