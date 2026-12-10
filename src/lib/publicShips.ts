// What of a release note may go on a public page (xyra.dev/whats-new and
// shayanshafi.com's shipping log). Only app news belongs there: the phone app,
// the web app and the brain. Release notes are written for us, so some lines
// talk about things the public shouldn't read:
//   - promo, partner and club codes (who we partner with, what a code gives)
//   - tracking and growth plumbing (funnels, attribution, analytics, pixels)
//   - admin tabs, investor emails, billing and infrastructure internals
//   - real people, by @handle, and our own brains used as examples
//   - server-side jargon (snake_case names, "extractor", errors) and account
//     gating lines (what unpaid / locked accounts can't do)
// A headline that trips the rule drops the whole release; a bullet that trips
// it drops only that bullet.
//
// Pure module with NO imports (node:test loads it straight).

const PRIVATE: RegExp[] = [
  /\b(promo(tion)?s?|sponsors?|partners?|club'?s?|clubs|quwa|harvard|mib|flyers?|coupons?)\b/i,
  /\b(funnels?|tracks?|tracking|tracked|analytics|attribution|utm|pixels?|conversions?|came from|campaigns?)\b/i,
  /\b(admin|investors?|stripe|webhooks?|migrations?|cron|service role|supabase|vercel|digest|founders?)\b/i,
  /@[a-z0-9_.]+/i,
  /\b(fundrais\w*|unpaid)\b/i,
  /\b[a-z]+_[a-z_]+\b/i, // code names: memory_full, xyra_share
  /\b(extractor|errors?|endpoints?|router|schema)\b/i,
];

/** True when a line is fine to show the public. */
export function isPublicSafe(text: string | null | undefined): boolean {
  const t = (text ?? "").trim();
  return !!t && !PRIVATE.some((re) => re.test(t));
}

export type RawShip = { headline: string; items: string[] };

/** The release as the public may see it, or null when its headline isn't public. */
export function publicView<T extends RawShip>(ship: T, maxItems = 4): T | null {
  if (!isPublicSafe(ship.headline)) return null;
  return { ...ship, items: ship.items.filter(isPublicSafe).slice(0, maxItems) };
}
