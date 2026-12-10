import { HrefLink } from "./HrefLink";
import type { ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { Delta, type DeltaProps } from "./Delta";
import { InfoTip } from "./Tooltip";
import { Sparkline } from "./charts/Sparkline";
import { cx } from "./cx";

// KPI tile. Anatomy, top to bottom:
//   label ⓘ                      (sentence case, ≤ 3 words; ⓘ = one-line definition)
//   VALUE            ╱╲_╱ spark   (short format; sparkline of the same metric)
//   ↑ +12 vs prev 30d             (Delta: coloured only if base ≥ SMALL_N)
//   foot                          (optional, ONE line of muted context)
// A tile with `href` is a link to where you act on it. A value too long for
// the tile (a connector name) truncates with an ellipsis; the full text is in
// its title.
//
// With `onSelect` the tile itself is a button (e.g. Snapshot: show this
// metric's chart) and only the ↗ arrow links to `href`; `selected` outlines it.
//
// `pending` marks a slot whose data is coming (e.g. engaged time, D7): shows
// "—" and "Not live yet" (the same words as a pending funnel step) so per-tab builders can wire it later without layout shifts.

export type KpiTileProps = {
  label: string;
  value: ReactNode;
  info?: ReactNode;
  delta?: DeltaProps;
  spark?: { values: number[]; prev?: number[]; partialLast?: boolean; label?: string };
  foot?: ReactNode;
  href?: string;
  pending?: boolean;
  /** Use for the one number that most needs attention right now. */
  attention?: boolean;
  onSelect?: () => void;
  selected?: boolean;
};

export function KpiTile({ label, value, info, delta, spark, foot, href, pending, attention, onSelect, selected }: KpiTileProps) {
  const body = (
    <>
      <div className="flex items-center gap-1.5">
        <span className="truncate text-[13px] font-medium text-ui-fg-2">{label}</span>
        {info && <InfoTip label={label}>{info}</InfoTip>}
        {href && onSelect ? (
          <HrefLink href={href} className="-m-1 ml-auto shrink-0 rounded p-1 text-ui-muted hover:text-ui-fg" aria-label={`Open ${label} in its tab`} title="Open its tab">
            <ArrowUpRight size={14} aria-hidden="true" />
          </HrefLink>
        ) : (
          href && <ArrowUpRight size={14} className="ml-auto shrink-0 text-ui-muted group-hover:text-ui-fg" aria-hidden="true" />
        )}
      </div>
      <div className="mt-1.5 flex items-end justify-between gap-3">
        <div
          className={cx("ui-figure min-w-0 truncate whitespace-nowrap text-[28px] font-semibold leading-[34px]", pending ? "text-ui-muted" : "text-ui-fg")}
          title={!pending && (typeof value === "string" || typeof value === "number") ? String(value) : undefined}
        >
          {pending ? "—" : value}
        </div>
        {spark && !pending && spark.values.length > 1 && (
          <div className="mb-1.5 hidden min-w-[48px] max-w-[120px] flex-1 sm:block">
            <Sparkline values={spark.values} prev={spark.prev} partialLast={spark.partialLast} label={spark.label} height={28} fluid />
          </div>
        )}
      </div>
      <div className="mt-1 flex min-h-4 items-baseline gap-2 overflow-hidden whitespace-nowrap text-[12px] leading-4">
        {pending ? (
          <span className="text-ui-muted" title="Starts when tracking goes live">Not live yet</span>
        ) : (
          <>
            {delta && <Delta {...delta} />}
            {foot && <span className="truncate text-ui-muted">{foot}</span>}
          </>
        )}
      </div>
    </>
  );

  const cls = cx(
    "group block min-w-0 rounded-[10px] border bg-ui-surface px-4 py-3.5",
    selected ? "border-ui-accent ring-1 ring-ui-accent" : attention ? "border-ui-warn/50" : "border-ui-line",
    (href || onSelect) && "transition-colors hover:border-ui-line-strong",
    onSelect && "cursor-pointer text-left",
  );
  if (onSelect) {
    // A div, not a <button>: the tile holds the ⓘ button and the ↗ link.
    // Clicks on those do their own thing and don't select.
    const pick = (e: { target: EventTarget }) => {
      if (!(e.target as HTMLElement).closest("a, button")) onSelect();
    };
    return (
      <div
        role="button"
        tabIndex={0}
        aria-pressed={!!selected}
        className={cls}
        onClick={pick}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
            e.preventDefault();
            onSelect();
          }
        }}
      >
        {body}
      </div>
    );
  }
  return href ? (
    <HrefLink href={href} className={cls}>
      {body}
    </HrefLink>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/** ≤ 4 tiles. 2 columns on phones, 4 on desktop. */
export function KpiRow({ children, cols = 4 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  return (
    <div className={cx("grid grid-cols-2 gap-3", cols === 3 && "lg:grid-cols-3", cols === 4 && "lg:grid-cols-4")}>
      {children}
    </div>
  );
}
