import { HrefLink } from "../HrefLink";
import type { ReactNode } from "react";
import { fmtInt } from "../format";
import { cx } from "../cx";

// Ranked list with in-row bars (Plausible's "Top sources"). The label sits ON
// the bar so long names never fight an axis; value right-aligned, tabular.
// Shows `limit` rows; the rest go behind a native "Show all" disclosure.
// Server-safe (no client JS).

export type BarListItem = {
  key: string;
  label: ReactNode;
  value: number;
  /** Pre-formatted value; defaults to 1,234. */
  display?: string;
  /** Muted text after the value, e.g. "12%" or "3 of 7". */
  secondary?: string;
  /** Bar colour (CSS colour). Defaults to the accent wash. */
  color?: string;
  href?: string;
};

function Rows({ items, max }: { items: BarListItem[]; max: number }) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map((it) => {
        const pct = max > 0 ? Math.max(0.5, (it.value / max) * 100) : 0;
        const inner = (
          <>
            <div className="relative flex h-7 min-w-0 flex-1 items-center overflow-hidden rounded-[4px]">
              <div
                className="absolute inset-y-0 left-0 rounded-[4px]"
                style={{ width: `${pct}%`, background: it.color ?? "rgb(var(--ui-accent) / 0.14)", opacity: it.color ? 0.22 : 1 }}
                aria-hidden="true"
              />
              {it.color && <div className="absolute inset-y-0 left-0 w-[3px] rounded-l-[4px]" style={{ background: it.color }} aria-hidden="true" />}
              <span className="relative truncate px-2.5 text-[13px] text-ui-fg">{it.label}</span>
            </div>
            <span className="ui-num w-14 shrink-0 text-right text-[13px] font-medium text-ui-fg">{it.display ?? fmtInt(it.value)}</span>
            {it.secondary !== undefined && <span className="ui-num w-14 shrink-0 text-right text-[12px] text-ui-muted">{it.secondary}</span>}
          </>
        );
        return (
          <li key={it.key}>
            {it.href ? (
              <HrefLink href={it.href} className="flex items-center gap-3 rounded-[4px] hover:bg-ui-sunken">
                {inner}
              </HrefLink>
            ) : (
              <div className="flex items-center gap-3">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function BarList({
  items,
  limit = 6,
  labelHeader,
  valueHeader,
  secondaryHeader,
  empty = "Nothing yet",
}: {
  items: BarListItem[];
  limit?: number;
  labelHeader?: string;
  valueHeader?: string;
  secondaryHeader?: string;
  empty?: string;
}) {
  if (items.length === 0) return <p className="py-4 text-center text-[13px] text-ui-muted">{empty}</p>;
  const max = Math.max(...items.map((i) => i.value));
  const head = items.slice(0, limit);
  const rest = items.slice(limit);
  const hasSecondary = items.some((i) => i.secondary !== undefined);
  return (
    <div>
      {(labelHeader || valueHeader) && (
        <div className="mb-1 flex items-center gap-3 text-[12px] font-medium text-ui-muted">
          <span className="flex-1 px-2.5">{labelHeader}</span>
          <span className="w-14 text-right">{valueHeader}</span>
          {hasSecondary && <span className="w-14 text-right">{secondaryHeader}</span>}
        </div>
      )}
      <Rows items={head} max={max} />
      {rest.length > 0 && (
        <details className="group mt-1">
          <summary className={cx("cursor-pointer py-1 text-[13px] font-medium text-ui-accent-text hover:underline", "group-open:hidden")}>
            Show all {items.length}
          </summary>
          <Rows items={rest} max={max} />
        </details>
      )}
    </div>
  );
}
