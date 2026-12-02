import type { ReactNode } from "react";
import { fmtPct } from "../format";

// One horizontal bar split into parts of a whole (how people use xyra, how
// the tour ended), with a legend that carries the words and the counts, so
// colour is never the only label. Shares from 10 people up, counts below.

export type SplitPart = { key: string; label: string; n: number; color: string };

/** Colour for the "none / not yet" part: the sunken surface, ringed in the legend. */
export const SPLIT_NONE = "rgb(var(--ui-sunken))";

export function SplitBar({ parts, title, empty }: { parts: SplitPart[]; title: string; empty?: ReactNode }) {
  const total = parts.reduce((s, p) => s + p.n, 0);
  return (
    <div className="min-w-0">
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <span className="text-[13px] font-medium text-ui-fg-2">{title}</span>
        {total > 0 && <span className="ui-num text-[12px] text-ui-muted">{total}</span>}
      </div>
      {total === 0 ? (
        <div className="flex h-2 items-center rounded-full border border-dashed border-ui-line-strong" aria-hidden="true" />
      ) : (
        <div
          className="flex h-2 w-full gap-px overflow-hidden rounded-full"
          role="img"
          aria-label={`${title}: ${parts.filter((p) => p.n).map((p) => `${p.label} ${p.n}`).join(", ")}`}
        >
          {parts.map((p) => (p.n > 0 ? <span key={p.key} className="h-full" style={{ width: `${(p.n / total) * 100}%`, background: p.color }} /> : null))}
        </div>
      )}
      {total === 0 ? (
        <p className="mt-1.5 text-[12px] text-ui-muted">{empty ?? "Nothing yet"}</p>
      ) : (
        <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px]">
          {parts
            .filter((p) => p.n > 0)
            .map((p) => (
              <li key={p.key} className="inline-flex items-center gap-1 text-ui-fg-2">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ background: p.color, boxShadow: p.color === SPLIT_NONE ? "inset 0 0 0 1px rgb(var(--ui-line-strong))" : undefined }}
                  aria-hidden="true"
                />
                {p.label}
                <span className="ui-num text-ui-muted">{total >= 10 ? fmtPct(p.n / total, 0) : p.n}</span>
              </li>
            ))}
        </ul>
      )}
    </div>
  );
}
