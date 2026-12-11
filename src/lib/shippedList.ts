// "What we shipped" as an email shows it: one line per thing, not per deploy.
//
// One feature often ships as several releases on the same day (the web app,
// the database migration and the functions for the same thing), each with a
// Changelog headline that says nearly the same. Listing them all, with every
// release-note bullet, made the investor email and the digest far too long.
// So, for the emails:
//   - untitled releases ("Release", no headline) are dropped
//   - near-duplicates collapse: same Chicago day + overlapping title words
//     (or release notes that mostly say the same thing);
//     the clearest one stays (web / phone over functions / database, then the
//     one with the fuller release note)
//   - titles only, capped (EMAIL_SHIPPED_MAX), "+N more" after
// The Snapshot page still lists every release with its bullets; it uses
// defaultShippedIds() so only the de-duplicated product releases start ticked.
//
// Pure module with NO imports (node:test loads it straight).

export type ShipLike = { id: number; kind: string; at: string; headline: string; items?: string[]; docs?: string | null };

export const EMAIL_SHIPPED_MAX = 8;

/** "Release" (the Changelog's fallback) or empty: nothing to say about it. */
export function isUntitled(headline: string | null | undefined): boolean {
  const h = (headline ?? "").trim();
  return !h || /^release$/i.test(h);
}

/** Lower = clearer for a reader. Marketing-site / admin releases last. */
const KIND_RANK: Record<string, number> = { web: 0, phone: 0, app: 0, functions: 2, database: 3, website: 4 };
const rank = (kind: string) => KIND_RANK[kind] ?? 1;

const DAY_FMT = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" });
const dayOf = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? DAY_FMT.format(new Date(t)) : iso.slice(0, 10);
};

const STOP = new Set(
  "the and for with you your our its into from that this now can get gets got are was were has have had not but all any new more less than via out off on in of to a an at by is it be as or so up fix fixed fixes add added adds".split(" "),
);

/** A rough stem, so "pages" / "page" and "reorganized" / "reorganize" meet. */
function stem(w: string): string {
  for (const suf of ["ing", "ed", "es", "s", "e"]) if (w.length - suf.length >= 4 && w.endsWith(suf) && !w.endsWith("ss")) return w.slice(0, -suf.length);
  return w;
}

/** Content words of a text, stemmed ("Brain gets pages" → brain, pag). */
export function titleWords(title: string): Set<string> {
  const out = new Set<string>();
  for (const raw of title.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 3 || STOP.has(raw)) continue;
    out.add(stem(raw));
  }
  return out;
}

function overlap(A: Set<string>, B: Set<string>): { common: number; small: number } {
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return { common, small: Math.min(A.size, B.size) };
}

/** Two titles say the same thing: share ≥ 2 content words covering half the shorter one, or one's words are all in the other. */
export function similarTitles(a: string, b: string): boolean {
  const A = titleWords(a);
  const B = titleWords(b);
  if (A.size === 0 || B.size === 0) return a.trim().toLowerCase() === b.trim().toLowerCase();
  const { common, small } = overlap(A, B);
  if (common === small) return true; // subset (incl. identical)
  return common >= 2 && common / small >= 0.5;
}

/**
 * Two release notes describe the same change: their New / Fixed lines share
 * most of their words (the web, database and functions notes for one feature
 * repeat the same sentences even when the headlines differ). Needs a real
 * note on both sides (≥ 8 content words).
 */
export function similarNotes(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const A = titleWords((a ?? []).join(" "));
  const B = titleWords((b ?? []).join(" "));
  const { common, small } = overlap(A, B);
  return small >= 8 && common / small >= 0.5;
}

/**
 * Near-duplicate releases collapsed, untitled ones dropped. Keeps the input
 * order (newest first, as the Changelog lists them), with each group shown
 * where its kept release sits.
 */
export function dedupeShipped<T extends ShipLike>(entries: readonly T[]): T[] {
  const list = entries.filter((e) => !isUntitled(e.headline));
  const parent = list.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const days = list.map((e) => dayOf(e.at));
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      if (days[i] !== days[j]) continue;
      if (similarTitles(list[i].headline, list[j].headline) || similarNotes(list[i].items, list[j].items)) parent[find(j)] = find(i);
    }
  const best = new Map<number, number>();
  list.forEach((e, i) => {
    const g = find(i);
    const cur = best.get(g);
    if (cur === undefined) return void best.set(g, i);
    const c = list[cur];
    const better = rank(e.kind) < rank(c.kind) || (rank(e.kind) === rank(c.kind) && (e.items?.length ?? 0) > (c.items?.length ?? 0));
    if (better) best.set(g, i);
  });
  // A docs link set on any release of a group rides the one that's kept (the
  // link is often set on the web release while the server one wins, or back).
  const docsOf = new Map<number, string>();
  list.forEach((e, i) => {
    const g = find(i);
    if (e.docs && !docsOf.has(g)) docsOf.set(g, e.docs);
  });
  const keep = new Set(best.values());
  return list.flatMap((e, i) => {
    if (!keep.has(i)) return [];
    const docs = docsOf.get(find(i));
    return [docs && !e.docs ? { ...e, docs } : e];
  });
}

/**
 * What the Snapshot page ticks by default, and what the weekly digest lists:
 * product releases (app, phone, backend; not "website" = marketing site /
 * admin), titled, de-duplicated.
 */
export function defaultShippedIds(entries: readonly ShipLike[] | null | undefined): number[] {
  return dedupeShipped((entries ?? []).filter((e) => e.kind !== "website")).map((e) => e.id);
}

/** The email's list: titles of the chosen releases, de-duplicated, capped; `more` = how many didn't fit. */
export function shippedTitles(entries: readonly ShipLike[] | null | undefined, max = EMAIL_SHIPPED_MAX): { titles: string[]; more: number } {
  const all = dedupeShipped(entries ?? []).map((e) => e.headline.trim());
  const n = Math.max(0, Math.floor(max));
  return { titles: all.slice(0, n), more: Math.max(0, all.length - n) };
}

/** "+3 more" (null when nothing was cut). */
export const moreLine = (more: number) => (more > 0 ? `+${more} more` : null);
