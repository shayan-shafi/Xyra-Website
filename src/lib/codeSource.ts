// A person's own code (a friend's invite code, a promo / org / partner code,
// a trial code) is a source. Someone who opened xyra.dev/invite/SHAYAN from a
// text message has no referrer and no tags, so on signals alone they are
// "direct"; and someone who typed a code into the app's "have a code?" box (or
// redeemed one later) never came through the site at all ("unknown"). In both
// cases the code IS where they came from, so it replaces direct / unknown as
// "invite · CODE" on Analytics, Funnel and Users. A real channel (Instagram, X,
// search…) is kept: the code is then a detail of that channel's row.
//
// Pure module with NO imports (node:test loads it straight).

/** Channel key for a code; label "Invite / referral code" (classifySource LABELS). */
export const CODE_CHANNEL = "invite";

/** "shayan " → "SHAYAN"; anything that isn't a plausible code → null. */
export function cleanCode(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const c = v.trim().toUpperCase();
  return /^[A-Z0-9_-]{2,40}$/.test(c) ? c : null;
}

/** The code in a landing path: /invite/CODE or /ref/CODE (case-insensitive). */
export function codeFromPath(path: string | null | undefined): string | null {
  const m = /^\/(?:invite|ref)\/([^/?#]+)/i.exec(path ?? "");
  if (!m) return null;
  try {
    return cleanCode(decodeURIComponent(m[1]));
  } catch {
    return cleanCode(m[1]);
  }
}

/** A code carried on an analytics event: its path (/invite/CODE, /ref/CODE) or metadata.ref_code. */
export function codeFromEvent(e: { path?: string | null; metadata?: Record<string, unknown> | null }): string | null {
  return codeFromPath(e.path) ?? cleanCode(e.metadata?.ref_code);
}

/**
 * Source key with the code applied: direct / unknown (and "unknown · …") become
 * "invite · CODE", or "invite · CODE (Name)" when the code is a person's own
 * invite code (owners: CODE → their first name, from loadCodeOwners).
 */
export function withCode(source: string, code: string | null | undefined, owners?: ReadonlyMap<string, string> | null): string {
  const c = cleanCode(code);
  if (!c) return source;
  const channel = source.split(" · ")[0];
  if (channel !== "direct" && channel !== "unknown") return source;
  const owner = owners?.get(c);
  return `${CODE_CHANNEL} · ${owner ? `${c} (${owner})` : c}`;
}

/**
 * The code an account came in with: the invite code it signed up with
 * (user_metadata.invite_code), else the earliest code it redeemed (codesByUser).
 */
export function accountCode(
  meta: Record<string, unknown> | null | undefined,
  userId: string,
  codesByUser: ReadonlyMap<string, string> | null | undefined,
): string | null {
  return cleanCode(meta?.invite_code) ?? codesByUser?.get(userId) ?? null;
}

type Redemption = { user: string; code: string; at: string };

/** Earliest code per user across every redemption table. */
export function earliestCodes(rows: Redemption[]): Map<string, string> {
  const best = new Map<string, Redemption>();
  for (const r of rows) {
    const code = cleanCode(r.code);
    if (!r.user || !code) continue;
    const cur = best.get(r.user);
    if (!cur || r.at < cur.at) best.set(r.user, { ...r, code });
  }
  return new Map(Array.from(best, ([u, r]) => [u, r.code]));
}
