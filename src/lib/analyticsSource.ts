// Source display helpers for the admin dashboards and the email digests.
// The classification itself lives in src/lib/classifySource.ts (the one
// source model, unit-tested by `npm test`); this file only adapts it to the
// older normalizeSource(utm, referrer) call shape and owns the colour map.
//
// SINGLE SOURCE OF TRUTH: do not re-declare source aliases or hard-code
// source colours anywhere else.

import { channelLabel, classifySource, sourceKey, type SourceSignals } from "@/lib/classifySource";

/**
 * Display source for a touch: the channel, or "search · google" /
 * "ai_search · chatgpt" / "referral · news.ycombinator.com" where the detail
 * matters. "direct" only when there is no tag, no outside referrer, no click
 * id and no in-app browser hint. `referrer` may be a URL or a bare host.
 */
export function normalizeSource(
  utmSource: string | null,
  referrer: string | null = null,
  extra: Pick<SourceSignals, "clickIds" | "inApp" | "utmMedium"> = {},
): string {
  return sourceKey(classifySource({ utmSource, referrer, ...extra }));
}

// ── Source colors ─────────────────────────────────────────────────────────────
// Loosely brand-matched so a founder can read a chart at a glance. Keys are
// CHANNELS (the part before " · "), lower-case.
export const SOURCE_COLORS: Record<string, string> = {
  instagram: "#E1306C",
  facebook: "#1877F2",
  linkedin: "#0A66C2",
  x: "#111827",
  twitter: "#111827",
  tiktok: "#EE1D52",
  reddit: "#FF4500",
  youtube: "#FF0000",
  threads: "#000000",
  snapchat: "#FACC15",
  search: "#4285F4",
  google: "#4285F4",
  ai_search: "#10A37F",
  chatgpt: "#10A37F",
  email: "#16A34A",
  sms: "#22C55E",
  event: "#8B5CF6",
  referral: "#F59E0B",
  invite: "#F59E0B",
  // Imports — backfilled contacts, not an acquisition channel. Muted gray.
  survey_import: "#D1D5DB",
  notion_import: "#D1D5DB",
  import: "#D1D5DB",
  // Fallback buckets.
  unknown: "#CBD5E1",
  direct: "#9CA3AF",
  other: "#6B7280",
};

const DEFAULT_SOURCE_COLOR = "#6B7280";

export function getSourceColor(source: string | null | undefined): string {
  if (!source) return SOURCE_COLORS.direct;
  const key = source.toLowerCase().trim().split(" · ")[0];
  return SOURCE_COLORS[key] ?? DEFAULT_SOURCE_COLOR;
}

export function sourceLabel(source: string): string {
  if (source === "survey_import" || source === "notion_import" || source === "import") return "Imported contacts";
  return channelLabel(source);
}
