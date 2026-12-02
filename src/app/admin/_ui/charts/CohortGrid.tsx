import { fmtInt, fmtPct, SMALL_N } from "../format";
import { cx } from "../cx";

// Cohort retention heatmap. Rows = signup cohort (week/month), first column =
// cohort size, then one cell per period after signup. One hue (the accent),
// darker = more retained. Rules from Mixpanel/PostHog:
//   • null cell = period not reached yet → blank
//   • incomplete cell (period still running) → value with * and lighter
//   • the average row is weighted by cohort size and uses complete cells only
//   • cohorts under SMALL_N show counts ("2/4") so one person doesn't look like 50%

export type CohortCell = { kept: number; of: number; incomplete?: boolean } | null;
export type CohortRow = { key: string; label: string; size: number; cells: CohortCell[] };

function cellStyle(r: number) {
  const a = 0.08 + Math.min(1, Math.max(0, r)) * 0.82;
  return { background: `rgb(var(--ui-accent) / ${a.toFixed(3)})`, color: a > 0.5 ? "#fff" : "rgb(var(--ui-fg))" };
}

export function CohortGrid({ rows, periods, sizeLabel = "People", average = true }: { rows: CohortRow[]; periods: string[]; sizeLabel?: string; average?: boolean }) {
  const avg = periods.map((_, j) => {
    let kept = 0, of = 0;
    for (const r of rows) {
      const c = r.cells[j];
      if (c && !c.incomplete) {
        kept += c.kept;
        of += c.of;
      }
    }
    return of > 0 ? { kept, of } : null;
  });

  const cell = (c: CohortCell, key: string, small: boolean, label: string) => {
    if (!c) return <td key={key} className="h-8 border-b border-ui-surface px-0.5" aria-label={`${label}: not reached yet`} />;
    const r = c.of > 0 ? c.kept / c.of : 0;
    const text = small ? `${c.kept}/${c.of}` : fmtPct(r, 0);
    return (
      <td key={key} className="h-8 border-b border-ui-surface px-0.5">
        <div
          className={cx("ui-num flex h-7 min-w-[44px] items-center justify-center rounded-[3px] text-[12px] font-medium", c.incomplete && "opacity-60")}
          style={cellStyle(r)}
          title={`${label}: ${c.kept} of ${c.of} (${fmtPct(r)})${c.incomplete ? ", still running" : ""}`}
        >
          {text}
          {c.incomplete && <span aria-hidden="true">*</span>}
        </div>
      </td>
    );
  };

  return (
    <div className="overflow-x-auto" data-lenis-prevent>
      <table className="w-full border-separate border-spacing-0 text-[13px]">
        <thead>
          <tr className="text-[12px] font-medium text-ui-muted">
            <th scope="col" className="pb-1.5 pr-3 text-left font-medium">Cohort</th>
            <th scope="col" className="pb-1.5 pr-3 text-right font-medium">{sizeLabel}</th>
            {periods.map((p) => (
              <th key={p} scope="col" className="px-0.5 pb-1.5 text-center font-medium">{p}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {average && rows.length > 1 && (
            <tr>
              <th scope="row" className="h-8 border-b border-ui-line pr-3 text-left font-medium text-ui-fg">Average</th>
              <td className="ui-num border-b border-ui-line pr-3 text-right text-ui-fg-2">{fmtInt(rows.reduce((n, r) => n + r.size, 0))}</td>
              {avg.map((c, j) => cell(c, `avg-${j}`, !!c && c.of < SMALL_N, `Average, ${periods[j]}`))}
            </tr>
          )}
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" className="h-8 whitespace-nowrap border-b border-ui-surface pr-3 text-left font-normal text-ui-fg-2">{r.label}</th>
              <td className="ui-num border-b border-ui-surface pr-3 text-right text-ui-fg-2">{fmtInt(r.size)}</td>
              {r.cells.map((c, j) => cell(c, `${r.key}-${j}`, r.size < SMALL_N, `${r.label}, ${periods[j]}`))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
