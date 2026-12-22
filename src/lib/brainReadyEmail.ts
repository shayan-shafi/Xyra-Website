// The emails to someone who started on a phone (2026-12-22):
//   ready   their AI just saved the first memories: see it on a computer
//   finish  they pressed "finish on my computer"
// Each at most once per account (app table brain_emails). Sent by
// /api/brain-ready-email. The button is the plain sign-in page, never a link
// that signs them in: a forwarded email can't open anyone's brain.
//
// Email copy lives here. Shayan approves any change to it before it ships.

export type BrainEmailKind = "ready" | "finish";
export const isBrainEmailKind = (k: unknown): k is BrainEmailKind => k === "ready" || k === "finish";

const LINK = "https://app.xyra.dev/sign-in";

const COPY: Record<BrainEmailKind, { subject: string; lines: string[]; button: string }> = {
  ready: {
    subject: "your brain is ready to look at",
    lines: [
      "your ai just started filling your brain. open this on your computer to see it.",
      "while you're there, you can bring in more: your other ais, your meeting notes, and your calendar.",
      "sign in with the same account you used on your phone.",
    ],
    button: "see my brain",
  },
  finish: {
    subject: "finish setting up your brain",
    lines: [
      "your account is ready. connect your ai on your computer and what it knows about you comes over.",
      "sign in with the same account you used on your phone.",
    ],
    button: "open my brain",
  },
};

const SIGN_OFF = "shayan, xyra";
const WHY: Record<BrainEmailKind, string> = {
  ready: "you got this because you started your brain on your phone. it's only sent once.",
  finish: "you asked for this on your phone.",
};

export function buildBrainEmail(kind: BrainEmailKind): { subject: string; text: string; html: string } {
  const c = COPY[kind];
  const link = `${LINK}?utm_source=email&utm_medium=email&utm_campaign=phone-${kind}`;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const p = (s: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#111;">${esc(s)}</p>`;
  const text = [...c.lines.flatMap((l) => [l, ""]), `${c.button}: ${link}`, "", `- ${SIGN_OFF}`, "", WHY[kind]].join("\n");
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#fbfaf8;">
<span style="display:none;max-height:0;overflow:hidden;">${esc(c.lines[0])}</span>
<div style="max-width:520px;margin:0 auto;padding:40px 24px;font-family:Georgia,'Times New Roman',serif;">
<div style="font-size:24px;font-weight:600;color:#000;margin:0 0 28px;">xyra</div>
${c.lines.map(p).join("\n")}
<p style="margin:28px 0;"><a href="${esc(link)}" style="display:inline-block;background:#000;color:#fff;text-decoration:none;padding:13px 26px;border-radius:999px;font-family:Menlo,Consolas,monospace;font-size:13px;letter-spacing:0.02em;">${esc(c.button)}</a></p>
<p style="margin:0 0 32px;font-size:16px;line-height:1.5;color:#111;">- ${esc(SIGN_OFF)}</p>
<p style="margin:0;font-family:Menlo,Consolas,monospace;font-size:11px;line-height:1.6;color:#888;">${esc(WHY[kind])}</p>
</div></body></html>`;
  return { subject: c.subject, text, html };
}

// ── once per account ────────────────────────────────────────────────────────

/** What sending needs from the outside, so the rule can be tested without a database. */
export type BrainEmailDeps = {
  /** Take the stamp. False: it's taken (sent already, or being sent). */
  claim: () => Promise<boolean>;
  /** Give it back after a failed send, so the next try can. */
  release: () => Promise<void>;
  send: () => Promise<boolean>;
};

export async function sendOnce(d: BrainEmailDeps): Promise<"sent" | "already" | "failed"> {
  if (!(await d.claim())) return "already";
  let ok = false;
  try { ok = await d.send(); } catch { /* released below */ }
  if (ok) return "sent";
  await d.release();
  return "failed";
}
