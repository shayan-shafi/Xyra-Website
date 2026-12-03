// Pure counting for /admin/codes (tests/adminCodes.test.mjs). data.ts reads,
// this counts, CodesView renders.

export const DAY = 86_400_000;
/** A code still on with no uses this long after it was made gets a "Do this" row. */
export const STALE_DAYS = 14;

export type Redemption = {
  at: string;
  userId: string;
  /** Team / test / hidden account: left out of every count here. */
  internal: boolean;
  /** The account was made after the code was (a signup the code can take credit for). */
  isNew: boolean;
};

export type CodeItem = {
  code: string;
  /** promo_codes.label: what the person who uses it reads ("a friend's code is on"). */
  label: string;
  bonus: number;
  maxUses: number | null;
  active: boolean;
  club: boolean;
  sponsor: boolean;
  createdAt: string | null;
  /** From the site table admin_promo_code_notes, when the code was made here. */
  video: { slug: string | null; title: string | null } | null;
  /** Every redemption, team included; hidden people are never in it (they're dropped in data.ts). */
  uses: number;
  /** Raw redemptions, hidden people included: what the app's max_uses counts. Only for the "full" check, never shown. */
  capUsed?: number;
  redemptions: Redemption[];
  lastUsedAt: string | null;
};

export type Window = { start: number; end: number };

const inWin = (iso: string | null, w: Window) => {
  if (!iso) return false;
  const t = Date.parse(iso);
  return t >= w.start && t < w.end;
};

/** Real (non-team) uses and new signups of one code inside a window. */
export function codeCounts(c: CodeItem, w: Window): { uses: number; signups: number } {
  let uses = 0;
  let signups = 0;
  for (const r of c.redemptions) {
    if (r.internal || !inWin(r.at, w)) continue;
    uses++;
    if (r.isNew) signups++;
  }
  return { uses, signups };
}

export type CodesSummary = {
  made: number;
  on: number;
  uses: number;
  signups: number;
  best: { code: string; uses: number; signups: number } | null;
};

export function summarize(codes: CodeItem[], w: Window): CodesSummary {
  let uses = 0;
  let signups = 0;
  let best: CodesSummary["best"] = null;
  for (const c of codes) {
    const n = codeCounts(c, w);
    uses += n.uses;
    signups += n.signups;
    if (n.uses > 0 && (!best || n.signups > best.signups || (n.signups === best.signups && n.uses > best.uses))) best = { code: c.code, ...n };
  }
  return {
    made: codes.filter((c) => inWin(c.createdAt, w)).length,
    on: codes.filter((c) => c.active).length,
    uses,
    signups,
    best,
  };
}

/** Codes still on, made at least STALE_DAYS ago, never used by a real account. Oldest first. */
export function staleCodes(codes: CodeItem[], now: number): CodeItem[] {
  return codes
    .filter((c) => c.active && c.createdAt && now - Date.parse(c.createdAt) >= STALE_DAYS * DAY && !c.redemptions.some((r) => !r.internal))
    .sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
}

/** Newest first; codes with no date (shouldn't happen) last, by code. */
export function newestFirst(codes: CodeItem[]): CodeItem[] {
  return [...codes].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "") || a.code.localeCompare(b.code));
}
