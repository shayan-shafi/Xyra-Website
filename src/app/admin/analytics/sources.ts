import { normalizeSource } from "@/lib/analyticsSource";
import type { AccountAttribution } from "@/lib/classifySource";

// Source words shared by Analytics and Funnel, so "direct" and "unknown" mean
// the same thing on both tabs (the model itself is src/lib/classifySource.ts).

export const DIRECT_INFO =
  "Direct = visited xyra.dev with no tag, no outside referrer, no ad click id and no in-app browser (typed it, a bookmark, a stripped link).";
export const UNKNOWN_INFO =
  "Unknown = an account with no xyra.dev visit at all (phone app, invite link, typed app.xyra.dev).";

/**
 * An account's source key from its own first-touch tags: "unknown" when it
 * never came through xyra.dev. Analytics uses the joined visitor's first event
 * first (when ft_vid links them) and falls back to exactly this.
 */
export function accountSourceKey(a: AccountAttribution): string {
  if (!a.fromSite) return "unknown";
  return normalizeSource(a.first.utm_source, a.first.ref, { utmMedium: a.first.utm_medium });
}
