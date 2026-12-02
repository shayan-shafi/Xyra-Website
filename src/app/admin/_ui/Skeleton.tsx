import { cx } from "./cx";

// Loading placeholders shaped like the real thing, so nothing jumps when data
// lands. Used by src/app/admin/loading.tsx while a tab's server data loads.

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx("ui-skeleton rounded-md", className)} aria-hidden="true" />;
}

export function KpiSkeleton() {
  return (
    <div className="rounded-[10px] border border-ui-line bg-ui-surface px-4 py-3.5">
      <Skeleton className="h-4 w-20" />
      <Skeleton className="mt-3 h-7 w-24" />
      <Skeleton className="mt-2 h-3 w-28" />
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="rounded-[10px] border border-ui-line bg-ui-surface p-4">
      <Skeleton className="mb-4 h-4 w-32" />
      <div className="flex flex-col gap-3">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-4" />
        ))}
      </div>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-16 pt-5 sm:px-6 lg:pt-7" role="status" aria-label="Loading">
      <Skeleton className="mb-6 h-7 w-40" />
      <div className="mb-6 grid gap-3 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiSkeleton />
          <KpiSkeleton />
          <KpiSkeleton />
          <KpiSkeleton />
        </div>
        <div className="rounded-[10px] border border-ui-line bg-ui-surface p-4">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="mt-3 h-4" />
          <Skeleton className="mt-3 h-4 w-4/5" />
        </div>
      </div>
      <div className="mb-3 rounded-[10px] border border-ui-line bg-ui-surface p-5">
        <Skeleton className="h-[200px]" />
      </div>
      <TableSkeleton />
    </div>
  );
}
