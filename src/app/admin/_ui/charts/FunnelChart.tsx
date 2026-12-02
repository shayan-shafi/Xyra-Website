import type { ReactNode } from "react";
import { InfoTip } from "../Tooltip";
import { fmtInt, fmtPct, SMALL_N } from "../format";
import { cx } from "../cx";

// Horizontal funnel. Each step: name · solid bar (people who got here) over a
// faint ghost bar (people the previous step had) · count · step conversion.
// The biggest drop by ABSOLUTE people lost is flagged, since at Xyra's size
// "−9 people" matters more than "−60%". Small bases show "3 of 7", not a %.
// Steps marked `pending` render as a placeholder row (data coming).

export type FunnelStep = {
  key: string;
  label: string;
  n: number | null;
  info?: ReactNode;
  pending?: boolean;
  /** Side metric that isn't a strict step (rendered after the funnel, dashed). */
  side?: boolean;
};

export function FunnelChart({ steps, flagDrop = true }: { steps: FunnelStep[]; flagDrop?: boolean }) {
  const main = steps.filter((s) => !s.side);
  const side = steps.filter((s) => s.side);
  const first = main.find((s) => s.n != null)?.n ?? 0;

  // biggest absolute drop between consecutive real steps
  let dropAt = -1;
  let dropN = 0;
  for (let i = 1; i < main.length; i++) {
    const a = main[i - 1].n, b = main[i].n;
    if (a == null || b == null || main[i].pending) continue;
    if (a - b > dropN) {
      dropN = a - b;
      dropAt = i;
    }
  }

  const row = (s: FunnelStep, i: number, list: FunnelStep[], isSide: boolean) => {
    const prev = isSide ? first : i > 0 ? list[i - 1].n : null;
    const pct = s.n != null && first > 0 ? (s.n / first) * 100 : 0;
    const prevPct = prev != null && first > 0 ? (prev / first) * 100 : 0;
    const conv = s.n != null && prev ? s.n / prev : null;
    const small = prev != null && prev < SMALL_N;
    const flagged = flagDrop && !isSide && i === dropAt && dropN > 0;
    return (
      <li key={s.key} className="grid grid-cols-[minmax(92px,180px)_minmax(0,1fr)_auto] items-center gap-x-3 py-1.5 sm:grid-cols-[180px_minmax(0,1fr)_88px_92px]">
        <span className={cx("flex items-center gap-1 truncate text-[13px]", s.pending ? "text-ui-muted" : "text-ui-fg")}>
          <span className="truncate">{s.label}</span>
          {s.info && <InfoTip label={s.label}>{s.info}</InfoTip>}
        </span>
        <div className="relative h-6 min-w-0">
          {!isSide && i > 0 && prev != null && (
            <div className="absolute inset-y-0 left-0 rounded-[4px] bg-ui-sunken" style={{ width: `${prevPct}%` }} aria-hidden="true" />
          )}
          {s.pending ? (
            <div className="absolute inset-0 rounded-[4px] border border-dashed border-ui-line-strong" aria-hidden="true" />
          ) : (
            <div
              className={cx("absolute inset-y-0 left-0 rounded-[4px]", isSide && "opacity-60")}
              style={{ width: `${Math.max(pct, s.n ? 0.8 : 0)}%`, background: "rgb(var(--ui-accent))" }}
              aria-hidden="true"
            />
          )}
        </div>
        <span className="ui-num text-right text-[13px] font-medium text-ui-fg">{s.pending ? "—" : fmtInt(s.n)}</span>
        <span className={cx("ui-num col-start-3 text-right text-[12px] sm:col-start-auto", flagged ? "font-medium text-ui-warn" : "text-ui-muted")}>
          {s.pending ? "soon" : i === 0 && !isSide ? "" : conv == null ? "—" : small ? `${fmtInt(s.n)} of ${fmtInt(prev)}` : fmtPct(conv)}
          {flagged && <span className="sr-only"> (biggest drop, {dropN} people)</span>}
          {flagged && <span aria-hidden="true"> ▼{dropN}</span>}
        </span>
      </li>
    );
  };

  return (
    <div>
      <div className="mb-1 hidden grid-cols-[180px_minmax(0,1fr)_88px_92px] gap-x-3 text-[12px] font-medium text-ui-muted sm:grid">
        <span>Step</span>
        <span />
        <span className="text-right">People</span>
        <span className="text-right">From prev.</span>
      </div>
      <ol>{main.map((s, i) => row(s, i, main, false))}</ol>
      {side.length > 0 && (
        <>
          <div className="my-1.5 border-t border-dashed border-ui-line" />
          <ul>{side.map((s, i) => row(s, i, side, true))}</ul>
        </>
      )}
    </div>
  );
}
