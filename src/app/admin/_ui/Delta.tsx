import { fmtSigned, SMALL_N } from "./format";
import { cx } from "./cx";

// Change vs the previous period. Colour = direction × whether up is good, and
// only when the base is big enough to mean something (≥ SMALL_N); otherwise
// grey. Zero is grey. The arrow is a glyph, the sign is in the text, and a
// screen-reader phrase says it in words, so colour never carries it alone.

export type DeltaFormat = "int" | "pct" | "pts" | "money";
export type DeltaProps = {
  value: number | null | undefined;
  format?: DeltaFormat;
  /** Which direction is good. "neutral" never colours. */
  good?: "up" | "down" | "neutral";
  /** The size of the thing being compared. Under SMALL_N the delta goes grey. */
  base?: number;
  currency?: string;
  /** "vs prev 30d" — shown after the number in muted text. */
  vs?: string;
  className?: string;
};

export function deltaTone(value: number | null | undefined, good: DeltaProps["good"] = "up", base?: number) {
  if (value == null || !Number.isFinite(value) || value === 0 || good === "neutral") return "neutral" as const;
  if (base != null && base < SMALL_N) return "neutral" as const;
  const up = value > 0;
  return (good === "up") === up ? ("good" as const) : ("bad" as const);
}

export function Delta({ value, format = "int", good = "up", base, currency, vs, className }: DeltaProps) {
  if (value == null || !Number.isFinite(value)) {
    return vs ? <span className={cx("text-[12px] text-ui-muted", className)}>{vs}</span> : null;
  }
  const tone = deltaTone(value, good, base);
  const arrow = value > 0 ? "↑" : value < 0 ? "↓" : "";
  const words = value > 0 ? "up" : value < 0 ? "down" : "no change";
  return (
    <span className={cx("inline-flex items-baseline gap-1 text-[12px] leading-4", className)}>
      <span
        className={cx(
          "ui-num font-medium",
          tone === "good" && "text-ui-good",
          tone === "bad" && "text-ui-bad",
          tone === "neutral" && "text-ui-fg-2",
        )}
      >
        <span aria-hidden="true">{arrow}</span>
        <span className="sr-only">{words} </span>
        {fmtSigned(value, format, currency).replace(/^[+−±]/, value === 0 ? "±" : "")}
      </span>
      {vs && <span className="text-ui-muted">{vs}</span>}
    </span>
  );
}
