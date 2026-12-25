import { createHmac, timingSafeEqual } from "crypto";

// The rules every marketing email follows. Pure (no "@/" imports), so
// `npm test` loads it. The database half is src/lib/emailOptOuts.ts.

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The unsubscribe link for one logged email. Under /api/, so link tagging leaves it alone. */
export const unsubscribeUrl = (base: string, token: string) => `${base.replace(/\/$/, "")}/api/email/unsubscribe?t=${encodeURIComponent(token)}`;

/** Gives Gmail and Apple Mail their own one-tap Unsubscribe button (RFC 8058). */
export const unsubscribeHeaders = (url: string): Record<string, string> => ({
  "List-Unsubscribe": `<${url}>`,
  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
});

const TOLERANCE_S = 5 * 60;

/** Is this webhook really from Resend? (Svix signature over the raw body.) */
export function verifyWebhook(
  secret: string,
  h: { id: string | null; timestamp: string | null; signature: string | null },
  body: string,
  nowMs: number = Date.now(),
): boolean {
  if (!secret || !h.id || !h.timestamp || !h.signature) return false;
  const ts = Number(h.timestamp);
  if (!Number.isFinite(ts) || Math.abs(nowMs / 1000 - ts) > TOLERANCE_S) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  if (key.length === 0) return false;
  const want = createHmac("sha256", key).update(`${h.id}.${h.timestamp}.${body}`).digest();
  return h.signature.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    if (version !== "v1" || !sig) return false;
    const got = Buffer.from(sig, "base64");
    return got.length === want.length && timingSafeEqual(got, want);
  });
}

export type MailProblem = { type: "bounced" | "complained"; emails: string[]; resendId: string | null };

/**
 * A Resend event we act on: a spam report, or a permanent bounce. A temporary
 * bounce (full inbox, server down) is not a reason to stop. Anything else: null.
 */
export function mailProblem(event: unknown): MailProblem | null {
  const e = event as { type?: unknown; data?: { email_id?: unknown; to?: unknown; bounce?: { type?: unknown } } } | null;
  if (!e || typeof e !== "object" || !e.data) return null;
  const type = e.type === "email.complained" ? "complained" : e.type === "email.bounced" ? "bounced" : null;
  if (!type) return null;
  if (type === "bounced" && String(e.data.bounce?.type ?? "").toLowerCase() !== "permanent") return null;
  const to = Array.isArray(e.data.to) ? e.data.to : [e.data.to];
  const emails = to.filter((x): x is string => typeof x === "string" && x.includes("@")).map((x) => x.replace(/^.*<([^>]+)>.*$/, "$1").trim().toLowerCase());
  return emails.length ? { type, emails, resendId: typeof e.data.email_id === "string" ? e.data.email_id : null } : null;
}
