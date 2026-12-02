import type { ReactNode } from "react";
import { channelLabel } from "@/lib/classifySource";
import { cx } from "./cx";

// Pill = a state word ("paying", "failed"). Tone is meaning, not decoration:
// good/bad/warn are reserved for states that are good/bad/need attention.
// SourceBadge = an acquisition channel: a coloured dot (identity) + the name
// in ink (text never wears the series colour).

export type Tone = "neutral" | "good" | "bad" | "warn" | "accent";

const PILL: Record<Tone, string> = {
  neutral: "bg-ui-sunken text-ui-fg-2",
  good: "bg-ui-good-bg text-ui-good",
  bad: "bg-ui-bad-bg text-ui-bad",
  warn: "bg-ui-warn-bg text-ui-warn",
  accent: "bg-ui-accent/10 text-ui-accent-text",
};

export function Pill({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex items-center whitespace-nowrap rounded px-1.5 text-[12px] font-medium leading-5", PILL[tone], className)}>
      {children}
    </span>
  );
}

// Channel to categorical slot. Keys are the channels of the shared source
// model (src/lib/classifySource.ts on cole/attribution-v2). Fixed, so a channel
// is the same colour on every tab and chart; families share a slot and the
// label tells them apart. Unmapped channels are "other" (solid grey).
// "direct" is a real visitor who typed xyra.dev: grey, labelled Direct.
// "unknown" is an ACCOUNT with no site visit at all (phone app, invite link,
// typed app.xyra.dev): hollow grey, on purpose, since it is the absence of a
// source, not a source.
export const SOURCE_SLOT: Record<string, number> = {
  x: 1,
  twitter: 1,
  reddit: 2,
  search: 3,
  google: 3,
  ai_search: 3,
  email: 4,
  newsletter: 4,
  sms: 4,
  instagram: 5,
  facebook: 5,
  threads: 5,
  meta: 5,
  referral: 6,
  invite: 6,
  friend: 6,
};
export const UNKNOWN_SOURCES = new Set(["unknown", "(none)", "none", ""]);
const NAMES: Record<string, string> = {
  x: "X",
  twitter: "X",
  ai_search: "AI search",
  sms: "SMS",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  direct: "Direct",
};

// Accepts a channel ("reddit") or a full source key ("search · google",
// "unknown · invite code"): colour and identity come from the channel part.
const keyOf = (s: string | null | undefined) => (s ?? "").split(" · ")[0].toLowerCase().trim();

export function sourceColor(source: string | null | undefined): string {
  const key = keyOf(source);
  if (UNKNOWN_SOURCES.has(key)) return "rgb(var(--ui-series-other) / 0.45)";
  const slot = SOURCE_SLOT[key];
  return slot ? `rgb(var(--ui-series-${slot}))` : "rgb(var(--ui-series-other))";
}

/** Short channel name: "X", "Search", "Unknown". */
export function sourceName(source: string | null | undefined): string {
  const key = keyOf(source);
  if (UNKNOWN_SOURCES.has(key)) return "Unknown";
  return NAMES[key] ?? key.charAt(0).toUpperCase() + key.slice(1);
}

/** Full label for a source key: "Search · google"; the unknown bucket is "Unknown". */
export function sourceLabel(source: string | null | undefined): string {
  const key = keyOf(source);
  if (UNKNOWN_SOURCES.has(key)) return "Unknown";
  return channelLabel((source ?? "").trim());
}

/** Long label for the unknown ACCOUNT bucket in source lists. */
export const UNKNOWN_LABEL = "Unknown · app, invite, typed URL";

/**
 * Channel dot + label. `source` may be a channel or a full source key; the
 * default label is sourceLabel(). `long` names the unknown bucket in full
 * (UNKNOWN_LABEL) for source lists; in a roster cell "Unknown" is enough and
 * the long form is the tooltip.
 */
export function SourceBadge({
  source,
  label,
  long = false,
  className,
}: {
  source: string | null | undefined;
  label?: ReactNode;
  long?: boolean;
  className?: string;
}) {
  const unknown = UNKNOWN_SOURCES.has(keyOf(source));
  return (
    <span
      title={unknown && !long ? UNKNOWN_LABEL : undefined}
      className={cx("inline-flex items-center gap-1.5 whitespace-nowrap text-[13px]", unknown ? "text-ui-muted" : "text-ui-fg", className)}
    >
      <span
        className={cx("h-2 w-2 shrink-0 rounded-full", unknown && "ring-1 ring-inset ring-ui-line-strong")}
        style={{ background: sourceColor(source) }}
        aria-hidden="true"
      />
      {label ?? (unknown && long ? UNKNOWN_LABEL : sourceLabel(source))}
    </span>
  );
}

/**
 * A category name with its colour dot: a release kind, a join kind, an AI app.
 * The words carry the meaning; the dot matches the chart series.
 */
export function DotLabel({ color, children, hollow = false, className }: { color: string; children: ReactNode; hollow?: boolean; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap", className)}>
      <Swatch color={color} hollow={hollow} />
      {children}
    </span>
  );
}

/** Small swatch for legends. */
export function Swatch({ color, shape = "dot", hollow = false }: { color: string; shape?: "dot" | "line" | "dash"; hollow?: boolean }) {
  if (shape === "line" || shape === "dash")
    return (
      <svg width="14" height="8" aria-hidden="true" className="shrink-0">
        <line
          x1="1"
          x2="13"
          y1="4"
          y2="4"
          style={{ stroke: color }}
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray={shape === "dash" ? "2 3" : undefined}
        />
      </svg>
    );
  return <span className={cx("h-2 w-2 shrink-0 rounded-full", hollow && "ring-1 ring-inset ring-ui-line-strong")} style={{ background: color }} aria-hidden="true" />;
}
