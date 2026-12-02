import type { ReactNode } from "react";
import { cx } from "./cx";

// Page frame + header. Every tab opens the same way:
//   PageHeader (title · one-line status · range control)
//   KpiRow (≤ 4 tiles) + ActionList ("Do this", ≤ 3)
//   1–2 primary charts
//   Sections, with the long tail behind <Details>.

export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <main id="main" className={cx("mx-auto w-full max-w-[1180px] px-4 pb-16 pt-5 sm:px-6 lg:pt-7", className)}>
      {children}
    </main>
  );
}

export function PageHeader({
  title,
  meta,
  actions,
}: {
  title: string;
  /** One short line: freshness or scope. "Live from Stripe · 2m ago". Never a paragraph. */
  meta?: ReactNode;
  /** Right side: RangeControl and at most one button. */
  actions?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.01em] text-ui-fg">{title}</h1>
        {meta && <p className="mt-0.5 truncate text-[13px] text-ui-muted">{meta}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/** The top band: KPI tiles left, "Do this" right on desktop; stacked on phones. */
export function Overview({ kpis, actions }: { kpis: ReactNode; actions?: ReactNode }) {
  if (!actions) return <div className="mb-6">{kpis}</div>;
  return (
    <div className="mb-6 grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0">{kpis}</div>
      <div className="min-w-0">{actions}</div>
    </div>
  );
}
