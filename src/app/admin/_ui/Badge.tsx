import type { ReactNode } from "react";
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

// Channel to categorical slot. Fixed, so a channel is the same colour on every
// tab and chart. Unmapped channels are "other" (neutral). The unknown bucket
// (direct, app, typed URL, untagged invite) is neutral too, on purpose: it is
// the absence of a source, not a source.
export const SOURCE_SLOT: Record<string, number> = {
  x: 1,
  twitter: 1,
  reddit: 2,
  google: 3,
  search: 3,
  organic: 3,
  email: 4,
  newsletter: 4,
  instagram: 5,
  facebook: 5,
  meta: 5,
  tiktok: 5,
  referral: 6,
  invite: 6,
  friend: 6,
};
export const UNKNOWN_SOURCES = new Set(["direct", "unknown", "(none)", "none", "app", "typed", ""]);

const keyOf = (s: string | null | undefined) => (s ?? "").toLowerCase().trim();

export function sourceColor(source: string | null | undefined): string {
  const key = keyOf(source);
  if (UNKNOWN_SOURCES.has(key)) return "rgb(var(--ui-series-other) / 0.55)";
  const slot = SOURCE_SLOT[key];
  return slot ? `rgb(var(--ui-series-${slot}))` : "rgb(var(--ui-series-other))";
}

export function sourceName(source: string | null | undefined): string {
  const key = keyOf(source);
  if (UNKNOWN_SOURCES.has(key)) return "Unknown";
  if (key === "x" || key === "twitter") return "X";
  return key.charAt(0).toUpperCase() + key.slice(1);
}

export function SourceBadge({ source, label, className }: { source: string | null | undefined; label?: ReactNode; className?: string }) {
  const unknown = UNKNOWN_SOURCES.has(keyOf(source));
  return (
    <span className={cx("inline-flex items-center gap-1.5 whitespace-nowrap text-[13px]", unknown ? "text-ui-muted" : "text-ui-fg", className)}>
      <span
        className={cx("h-2 w-2 shrink-0 rounded-full", unknown && "ring-1 ring-inset ring-ui-line-strong")}
        style={{ background: sourceColor(source) }}
        aria-hidden="true"
      />
      {label ?? sourceName(source)}
    </span>
  );
}

/** Small swatch for legends. */
export function Swatch({ color, shape = "dot" }: { color: string; shape?: "dot" | "line" | "dash" }) {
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
  return <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden="true" />;
}
