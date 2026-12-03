// Promo code rules for /admin/codes. Pure and import-free (tests/adminCodes.test.mjs).
//
// What the app accepts (xyrav2 backend/supabase/migrations/20261130000000_promo_memories.sql):
//   promo_codes.code   check (code ~ '^[A-Z0-9]{4,16}$'), primary key
//   redeem_promo()     upper(trim(code)), then an exact match on an ACTIVE row
//   xyra.dev/invite/X  strips anything but A-Z0-9 first (cleanInviteCode)
// Personal invite codes (invite_codes) are 6 random characters from
// ABCDEFGHJKLMNPQRSTUVWXYZ23456789, are looked up BEFORE promo codes on the
// invite link, and my_invite() only checks invite_codes when it makes a new
// one. So a 6-character code made only of those characters could become
// someone's invite code later: we never make one.

export const CODE_MIN = 4;
export const CODE_MAX = 16;
export const CODE_RE = /^[A-Z0-9]{4,16}$/;
export const BONUS_DEFAULT = 50;
export const BONUS_PRESETS = [50, 100] as const;
export const BONUS_MAX = 500;
export const MAX_USES_MAX = 100_000;
export const LABEL_MAX = 60;
export const TITLE_MAX = 120;
/** promo_codes.label is shown to the person who uses the code ("a friend's code is on"). FRIENDWEEK uses this one. */
export const LABEL_DEFAULT = "a friend";

const INVITE_SHAPE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;

/** "switched 50" → "SWITCHED50": upper case, letters and digits only. */
export function normalizeCode(raw: unknown): string {
  return String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Could be someone's personal invite code one day (6 characters, invite alphabet). */
export function looksLikeInviteCode(code: string): boolean {
  return INVITE_SHAPE.test(code);
}

export type CodeCheck = { ok: true; code: string } | { ok: false; code: string; error: string };

/** Shape + clash check. `taken` = codes already in use (any case); the server re-checks every table. */
export function checkCode(raw: unknown, taken: Iterable<string> = []): CodeCheck {
  const code = normalizeCode(raw);
  if (!code) return { ok: false, code, error: "Type a code" };
  if (code.length < CODE_MIN) return { ok: false, code, error: `At least ${CODE_MIN} letters or digits` };
  if (code.length > CODE_MAX) return { ok: false, code, error: `At most ${CODE_MAX} letters or digits` };
  if (looksLikeInviteCode(code)) return { ok: false, code, error: "6-character codes can clash with invite codes: make it longer" };
  for (const t of taken) if (normalizeCode(t) === code) return { ok: false, code, error: `${code} is already taken` };
  return { ok: true, code };
}

const STOP = new Set([
  "a", "an", "the", "to", "i", "im", "my", "me", "we", "you", "your", "how", "why", "what", "when", "and", "or", "of",
  "in", "on", "for", "is", "it", "its", "this", "that", "with", "just", "so", "be", "do", "vs",
]);

function words(source: string): string[] {
  const all = String(source ?? "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const kept = all.filter((w) => !STOP.has(w));
  return (kept.length ? kept : all).map((w) => w.toUpperCase());
}

/**
 * A code from a video slug or title: its first real word + the bonus.
 * "switched-to-claude-lost-nothing", 50 → "SWITCHED50". Skips codes in `taken`
 * (tries more words, then a digit). "" when there's nothing to build from.
 */
export function suggestCode(source: string, bonus: number = BONUS_DEFAULT, taken: Iterable<string> = []): string {
  const w = words(source);
  if (!w.length) return "";
  const suffix = Number.isInteger(bonus) && bonus > 0 ? String(bonus) : "";
  const room = CODE_MAX - suffix.length;
  const takenSet = new Set([...taken].map(normalizeCode));
  const pad = (c: string) => (c.length >= CODE_MIN ? c : c + "X".repeat(CODE_MIN - c.length));

  // Longer and longer bases: SWITCHED, SWITCHEDCLAUDE, ... (cut to fit).
  const bases: string[] = [];
  let base = "";
  for (const word of w) {
    const next = (base + word).slice(0, room);
    if (next === base) break;
    base = next;
    if (base.length >= 3) bases.push(base);
  }
  if (!bases.length) bases.push(base);

  const candidates: string[] = [];
  for (const b of bases) {
    const c = pad(b + suffix);
    candidates.push(looksLikeInviteCode(c) ? pad((b + "X").slice(0, room) + suffix) : c);
  }
  for (let k = 2; k <= 9; k++) candidates.push(pad(bases[0].slice(0, room - 1) + k + suffix));
  return candidates.find((c) => checkCode(c, takenSet).ok) ?? "";
}

/** Bonus memories: a whole number, 1 to BONUS_MAX. null when it isn't one. */
export function cleanBonus(raw: unknown): number | null {
  const s = typeof raw === "number" ? raw : String(raw ?? "").trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= BONUS_MAX ? n : null;
}

/** Max uses: blank = no cap (null); else a whole number 1 to MAX_USES_MAX. undefined = not valid. */
export function cleanMaxUses(raw: unknown): number | null | undefined {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isInteger(n) && n >= 1 && n <= MAX_USES_MAX ? n : undefined;
}

/** A video slug the way /go/ links take it: lower case, a-z 0-9 . _ -, ≤ 64, starts and ends with a letter or digit. */
export function cleanVideoSlug(raw: unknown): string {
  return String(raw ?? "")
    .toLowerCase()
    .trim()
    .replace(/[\s/]+/g, "-")
    .replace(/[^a-z0-9_.-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^[-_.]+/, "")
    .slice(0, 64)
    .replace(/[-_.]+$/, "");
}

/**
 * The sign-up link for a code. Opening it shows the code's welcome page and the
 * code applies itself when they make an account (no typing). Same page friend
 * invites and club codes (AGENTICUIUC) use: src/app/invite/[code]/page.tsx.
 */
export function inviteLink(code: string): string {
  return `xyra.dev/invite/${code}`;
}

/** The pinned comment under the video: the link, since the code applies itself from it. */
export function commentLine(code: string, bonus: number): string {
  return `${bonus} extra free memories: go to ${inviteLink(code)} (or use code ${code})`;
}

/** Short tracking links (docs/tracking-links.md) for anywhere that can carry a link. null without a slug. */
export function trackingLinks(slug: string): { ig: string; x: string } | null {
  const s = cleanVideoSlug(slug);
  if (!s) return null;
  return { ig: `xyra.dev/go/ig/${s}`, x: `xyra.dev/go/x/${s}` };
}

/** What the person who uses it reads in the app (redeem_promo's line for a code that isn't a club's or a partner's). */
export function appLinePreview(label: string, bonus: number): string {
  return `${(label.trim() || LABEL_DEFAULT).toLowerCase()}'s code is on: ${bonus} extra memories.`;
}
