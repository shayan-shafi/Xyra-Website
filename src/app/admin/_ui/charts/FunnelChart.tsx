import type { ReactNode } from "react";
import { InfoTip } from "../Tooltip";
import { fmtInt, fmtPct, SMALL_N } from "../format";
import { cx } from "../cx";

// Horizontal funnel. Each step: name · solid bar (people who got here) over a
// faint ghost bar (people the previous step had) · count · step conversion.
// The biggest drop by ABSOLUTE people lost is flagged, since at Xyra's size
// "−9 people" matters more than "−60%". Small bases show "3 of 7", not a %.
//
// Options:
//   drop        which drop to flag. Omit = the biggest absolute drop from
//               step `flagFrom` on (so a tab can skip the always-huge
//               Visitors → Pressed Start drop and agree with its Do this);
//               pass an explicit { index, lost } or null for none.
//   pending     a step whose tracking isn't live: dashed row, "—", and
//               `pendingLabel` (default "not live yet"). "From prev." skips
//               pending steps and compares with the last tracked one.
//   side        rows that aren't strict steps (Saw the paywall, Paying):
//               drawn after a dashed rule as a meter against `of` (default
//               the first step), e.g. "12% of 44".

export const PENDING_LABEL = "not live yet";
export const PENDING_NOTE = "starts when tracking goes live";

export type FunnelStep = {
  key: string;
  label: string;
  n: number | null;
  info?: ReactNode;
  pending?: boolean;
  /** Short text for a pending row; defaults to "not live yet". */
  pendingLabel?: string;
  /** Side metric that isn't a strict step (rendered after the funnel, dashed rule). */
  side?: boolean;
  /** Side rows: the base it's a share of. Defaults to the first step. */
  of?: number;
};

export type FunnelDrop = { index: number; lost: number };

/** Biggest absolute drop between tracked steps, scanning from step `from`. */
export function funnelDrop(steps: FunnelStep[], from = 1): FunnelDrop | null {
  let best: FunnelDrop | null = null;
  let prev: number | null = null;
  for (let i = 0; i < steps.length; i++) {
    const n = steps[i].n;
    if (steps[i].pending || n == null) continue;
    if (prev != null && i >= from && prev - n > (best?.lost ?? 0)) best = { index: i, lost: prev - n };
    prev = n;
  }
  return best;
}

const GRID = "grid grid-cols-[minmax(92px,150px)_minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[180px_minmax(0,1fr)_88px_100px]";

function PendingText({ s }: { s: FunnelStep }) {
  if (s.pendingLabel) return <>{s.pendingLabel}</>;
  return (
    <>
      <span aria-hidden="true">{PENDING_LABEL}</span>
      <span className="sr-only">{PENDING_NOTE}</span>
    </>
  );
}

export function FunnelChart({
  steps,
  flagDrop = true,
  drop,
  flagFrom = 1,
}: {
  steps: FunnelStep[];
  flagDrop?: boolean;
  drop?: FunnelDrop | null;
  /** First step index whose drop may be flagged (when `drop` isn't given). */
  flagFrom?: number;
}) {
  const main = steps.filter((s) => !s.side);
  const side = steps.filter((s) => s.side);
  const first = main.find((s) => s.n != null)?.n ?? 0;
  const pctOf = (n: number | null) => (n != null && first > 0 ? Math.min(100, (n / first) * 100) : 0);
  const flag = !flagDrop ? null : drop !== undefined ? drop : funnelDrop(main, flagFrom);

  let lastN: number | null = null;
  const rows = main.map((s, i) => {
    const prev = i === 0 ? null : lastN;
    if (!s.pending && s.n != null) lastN = s.n;
    return { s, i, prev };
  });

  return (
    <div>
      <div className={cx(GRID, "mb-1 hidden text-[12px] font-medium text-ui-muted sm:grid")}>
        <span>Step</span>
        <span />
        <span className="text-right">People</span>
        <span className="text-right">From prev.</span>
      </div>
      <ol>
        {rows.map(({ s, i, prev }) => {
          const conv = s.n != null && prev ? s.n / prev : null;
          const small = prev != null && prev < SMALL_N;
          const flagged = !!flag && flag.index === i && flag.lost > 0;
          return (
            <li key={s.key} className={cx(GRID, "py-1.5")}>
              <span className={cx("flex min-w-0 items-center gap-1 text-[13px]", s.pending ? "text-ui-muted" : "text-ui-fg")}>
                <span className="truncate">{s.label}</span>
                {s.info && <InfoTip label={s.label}>{s.info}</InfoTip>}
              </span>
              <div className="relative h-6 min-w-0">
                {i > 0 && prev != null && (
                  <div className="absolute inset-y-0 left-0 rounded-[4px] bg-ui-sunken" style={{ width: `${pctOf(prev)}%` }} aria-hidden="true" />
                )}
                {s.pending ? (
                  <div className="absolute inset-0 rounded-[4px] border border-dashed border-ui-line-strong" aria-hidden="true" />
                ) : (
                  <div
                    className="absolute inset-y-0 left-0 rounded-[4px]"
                    style={{ width: `${Math.max(pctOf(s.n), s.n ? 0.8 : 0)}%`, background: "rgb(var(--ui-accent))" }}
                    aria-hidden="true"
                  />
                )}
              </div>
              <span className="ui-num text-right text-[13px] font-medium text-ui-fg">{s.pending ? "—" : fmtInt(s.n)}</span>
              <span className={cx("ui-num col-start-3 text-right text-[12px] sm:col-start-auto", flagged ? "font-medium text-ui-warn" : "text-ui-muted")}>
                {s.pending ? <PendingText s={s} /> : i === 0 ? "" : conv == null ? "—" : small ? `${fmtInt(s.n)} of ${fmtInt(prev)}` : fmtPct(conv)}
                {flagged && <span className="sr-only"> (biggest drop, {flag!.lost} people)</span>}
                {flagged && <span aria-hidden="true"> ▼{flag!.lost}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {side.length > 0 && (
        <>
          <div className="my-1.5 border-t border-dashed border-ui-line" />
          <ul aria-label="Side steps">
            {side.map((s) => {
              const of = s.of ?? first;
              return (
                <li key={s.key} className={cx(GRID, "py-1")}>
                  <span className={cx("flex min-w-0 items-center gap-1 text-[13px]", s.pending ? "text-ui-muted" : "text-ui-fg-2")}>
                    <span className="truncate">{s.label}</span>
                    {s.info && <InfoTip label={s.label}>{s.info}</InfoTip>}
                  </span>
                  <div className="relative h-4 min-w-0">
                    {s.pending ? (
                      <div className="absolute inset-0 rounded-[4px] border border-dashed border-ui-line-strong" aria-hidden="true" />
                    ) : (
                      <>
                        <div className="absolute inset-0 rounded-[4px] bg-ui-sunken" aria-hidden="true" />
                        <div
                          className="absolute inset-y-0 left-0 rounded-[4px] opacity-60"
                          style={{ width: `${of > 0 && s.n ? Math.max(1, Math.min(100, (s.n / of) * 100)) : 0}%`, background: "rgb(var(--ui-accent))" }}
                          aria-hidden="true"
                        />
                      </>
                    )}
                  </div>
                  <span className="ui-num text-right text-[13px] text-ui-fg">{s.pending ? "—" : fmtInt(s.n)}</span>
                  <span className="ui-num col-start-3 text-right text-[12px] text-ui-muted sm:col-start-auto">
                    {s.pending ? (
                      <PendingText s={s} />
                    ) : of <= 0 || s.n == null ? (
                      "—"
                    ) : of < SMALL_N ? (
                      `${fmtInt(s.n)} of ${fmtInt(of)}`
                    ) : (
                      `${fmtPct(s.n / of)} of ${fmtInt(of)}`
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
