import { InfoTip } from "../_ui/Tooltip";
import { fmtInt, fmtPct, SMALL_N } from "../_ui/format";
import { cx } from "../_ui/cx";
import { PENDING_NOTE, type Drop, type PathStep, type SideStep } from "./steps";

// Local variant of the kit's FunnelChart (src/app/admin/_ui/charts/FunnelChart.tsx).
// Differences, proposed for the kit in the branch notes:
//   • the flagged drop is passed in (`drop`), so the chart and "Do this" agree
//     and the always-huge Visitors → Pressed Start drop isn't the one flagged;
//   • "from prev." skips pending steps (compares with the last tracked step);
//   • side rows carry their own base (`of`: accounts, or accounts old enough)
//     and draw as a share-of-base meter, instead of a share of the first step;
//   • pending rows say what they are waiting for ("not live yet").
// Same anatomy otherwise: name · ghost bar (previous step) + solid bar · people · conversion.

export function FunnelSteps({ steps, side = [], drop }: { steps: PathStep[]; side?: SideStep[]; drop: Drop | null }) {
  const first = steps.find((s) => s.n != null)?.n ?? 0;
  const pctOf = (n: number | null) => (n != null && first > 0 ? Math.min(100, (n / first) * 100) : 0);

  let lastN: number | null = null;
  const rows = steps.map((s, i) => {
    const prev = i === 0 ? null : lastN;
    if (!s.pending && s.n != null) lastN = s.n;
    return { s, i, prev };
  });

  return (
    <div>
      <div className="mb-1 hidden grid-cols-[180px_minmax(0,1fr)_88px_100px] gap-x-3 text-[12px] font-medium text-ui-muted sm:grid">
        <span>Step</span>
        <span />
        <span className="text-right">People</span>
        <span className="text-right">From prev.</span>
      </div>
      <ol>
        {rows.map(({ s, i, prev }) => {
          const conv = s.n != null && prev ? s.n / prev : null;
          const small = prev != null && prev < SMALL_N;
          const flagged = drop?.index === i;
          return (
            <li
              key={s.key}
              className="grid grid-cols-[minmax(92px,150px)_minmax(0,1fr)_auto] items-center gap-x-3 py-1.5 sm:grid-cols-[180px_minmax(0,1fr)_88px_100px]"
            >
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
                {s.pending ? (
                  <>
                    <span aria-hidden="true">{s.pendingLabel ?? "not live yet"}</span>
                    <span className="sr-only">{s.pendingLabel ? s.info : PENDING_NOTE}</span>
                  </>
                ) : i === 0 ? (
                  ""
                ) : conv == null ? (
                  "—"
                ) : small ? (
                  `${fmtInt(s.n)} of ${fmtInt(prev)}`
                ) : (
                  fmtPct(conv)
                )}
                {flagged && drop && <span className="sr-only"> (biggest drop, {drop.lost} people)</span>}
                {flagged && drop && <span aria-hidden="true"> ▼{drop.lost}</span>}
              </span>
            </li>
          );
        })}
      </ol>
      {side.length > 0 && (
        <>
          <div className="my-1.5 border-t border-dashed border-ui-line" />
          <ul aria-label="Side steps, as a share of accounts">
            {side.map((s) => (
              <li
                key={s.key}
                className="grid grid-cols-[minmax(92px,150px)_minmax(0,1fr)_auto] items-center gap-x-3 py-1 sm:grid-cols-[180px_minmax(0,1fr)_88px_100px]"
              >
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
                        style={{ width: `${s.of > 0 && s.n ? Math.max(1, (s.n / s.of) * 100) : 0}%`, background: "rgb(var(--ui-accent))" }}
                        aria-hidden="true"
                      />
                    </>
                  )}
                </div>
                <span className="ui-num text-right text-[13px] text-ui-fg">{s.pending ? "—" : fmtInt(s.n)}</span>
                <span className="ui-num col-start-3 text-right text-[12px] text-ui-muted sm:col-start-auto">
                  {s.pending ? (
                    <>
                      <span aria-hidden="true">{s.pendingLabel ?? "not live yet"}</span>
                      <span className="sr-only">{s.pendingLabel ? "needs the app database" : PENDING_NOTE}</span>
                    </>
                  ) : s.of <= 0 || s.n == null ? (
                    "—"
                  ) : s.of < SMALL_N ? (
                    `${fmtInt(s.n)} of ${fmtInt(s.of)}`
                  ) : (
                    `${fmtPct(s.n / s.of)} of ${fmtInt(s.of)}`
                  )}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
