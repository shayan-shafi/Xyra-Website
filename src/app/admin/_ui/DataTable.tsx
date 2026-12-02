"use client";

import { useCallback, useMemo, useState, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronRight } from "lucide-react";
import { Drawer } from "./Drawer";
import { cx } from "./cx";

// Compact, sortable table. Cells arrive pre-rendered (ReactNode) with a plain
// sort value beside them, so a SERVER page can build rows and hand them over
// (no functions cross the server/client line). A row with `detail` opens a
// drawer on click/Enter.
//
//   <DataTable
//     columns={[{ key: "who", header: "Customer" }, { key: "mrr", header: "MRR", numeric: true, sortable: true }]}
//     rows={subs.map(s => ({ id: s.id, cells: { who: s.email, mrr: fmtMoney(s.monthly) }, sort: { mrr: s.monthly }, detail: <…/> }))}
//     defaultSort={{ key: "mrr", dir: "desc" }}
//     limit={10}
//   />

export type Column = {
  key: string;
  header: string;
  numeric?: boolean;
  sortable?: boolean;
  /** Hide on narrow screens. */
  hideBelow?: "sm" | "md" | "lg";
  /** Tailwind width/min-width, e.g. "w-[40%]". */
  className?: string;
};

export type Row = {
  id: string;
  cells: Record<string, ReactNode>;
  sort?: Record<string, string | number | null | undefined>;
  detail?: ReactNode;
  detailTitle?: ReactNode;
  detailSubtitle?: ReactNode;
  /** Greyed (ended, internal, test). */
  muted?: boolean;
};

const HIDE = { sm: "hidden sm:table-cell", md: "hidden md:table-cell", lg: "hidden lg:table-cell" } as const;

export function DataTable({
  columns,
  rows,
  defaultSort,
  limit,
  empty = "Nothing here yet",
  maxHeight = "min(70vh, 640px)",
  caption,
}: {
  columns: Column[];
  rows: Row[];
  defaultSort?: { key: string; dir: "asc" | "desc" };
  /** Show the first N with a "Show all" button. */
  limit?: number;
  empty?: string;
  /** The scroll box the header sticks within. */
  maxHeight?: string;
  /** Screen-reader caption. */
  caption?: string;
}) {
  const [sort, setSort] = useState(defaultSort ?? null);
  const [all, setAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = a.sort?.[sort.key];
      const y = b.sort?.[sort.key];
      if (x == null && y == null) return 0;
      if (x == null) return 1; // missing always last
      if (y == null) return -1;
      if (typeof x === "number" && typeof y === "number") return (x - y) * dir;
      return String(x).localeCompare(String(y), "en", { numeric: true, sensitivity: "base" }) * dir;
    });
  }, [rows, sort]);

  const visible = limit && !all ? sorted.slice(0, limit) : sorted;
  const close = useCallback(() => setOpenId(null), []);
  const openRow = openId ? rows.find((r) => r.id === openId) ?? null : null;

  function toggle(col: Column) {
    setSort((s) => {
      if (!s || s.key !== col.key) return { key: col.key, dir: col.numeric ? "desc" : "asc" };
      return { key: col.key, dir: s.dir === "asc" ? "desc" : "asc" };
    });
  }

  function onRowKey(e: KeyboardEvent, r: Row) {
    if (r.detail && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      setOpenId(r.id);
    }
  }

  if (rows.length === 0) return <p className="px-4 py-6 text-center text-[13px] text-ui-muted sm:px-5">{empty}</p>;

  const hasDetail = rows.some((r) => r.detail);

  return (
    <>
      <div className="overflow-auto" style={{ maxHeight }} data-lenis-prevent>
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr>
              {columns.map((c, i) => {
                const active = sort?.key === c.key;
                const ariaSort = active ? (sort!.dir === "asc" ? "ascending" : "descending") : c.sortable ? "none" : undefined;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={ariaSort}
                    className={cx(
                      "sticky top-0 z-10 whitespace-nowrap border-b border-ui-line bg-ui-surface py-2 text-[12px] font-medium text-ui-muted",
                      c.numeric ? "text-right" : "text-left",
                      i === 0 ? "pl-4 sm:pl-5" : "pl-3",
                      i === columns.length - 1 && !hasDetail ? "pr-4 sm:pr-5" : "pr-0",
                      c.hideBelow && HIDE[c.hideBelow],
                      c.className,
                    )}
                  >
                    {c.sortable ? (
                      <button
                        type="button"
                        onClick={() => toggle(c)}
                        className={cx("inline-flex items-center gap-0.5 rounded hover:text-ui-fg", active && "text-ui-fg", c.numeric && "flex-row-reverse")}
                      >
                        {c.header}
                        <span className={cx("inline-flex w-3.5", !active && "opacity-0")} aria-hidden="true">
                          {active && sort!.dir === "asc" ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
                        </span>
                      </button>
                    ) : (
                      c.header
                    )}
                  </th>
                );
              })}
              {hasDetail && (
                <th className="sticky top-0 z-10 w-8 border-b border-ui-line bg-ui-surface pr-3">
                  <span className="sr-only">Open</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {visible.map((r) => (
              <tr
                key={r.id}
                tabIndex={r.detail ? 0 : undefined}
                onClick={r.detail ? () => setOpenId(r.id) : undefined}
                onKeyDown={r.detail ? (e) => onRowKey(e, r) : undefined}
                aria-haspopup={r.detail ? "dialog" : undefined}
                className={cx("group", !!r.detail && "cursor-pointer", "hover:bg-ui-sunken/70 focus-visible:bg-ui-sunken", r.muted && "opacity-55")}
              >
                {columns.map((c, i) => (
                  <td
                    key={c.key}
                    className={cx(
                      "h-9 border-b border-ui-line py-1.5 align-middle text-ui-fg",
                      c.numeric && "ui-num whitespace-nowrap text-right",
                      i === 0 ? "pl-4 sm:pl-5" : "pl-3",
                      i === columns.length - 1 && !hasDetail ? "pr-4 sm:pr-5" : "pr-0",
                      c.hideBelow && HIDE[c.hideBelow],
                    )}
                  >
                    {r.cells[c.key] ?? <span className="text-ui-muted">—</span>}
                  </td>
                ))}
                {hasDetail && (
                  <td className="w-8 border-b border-ui-line pr-3 text-right align-middle">
                    {r.detail && <ChevronRight size={15} className="inline text-ui-muted group-hover:text-ui-fg" aria-hidden="true" />}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {limit && rows.length > limit && (
        <div className="px-4 py-2 sm:px-5">
          <button type="button" onClick={() => setAll((v) => !v)} className="text-[13px] font-medium text-ui-accent-text hover:underline">
            {all ? "Show fewer" : `Show all ${rows.length}`}
          </button>
        </div>
      )}
      <Drawer
        open={!!openRow}
        onClose={close}
        title={openRow?.detailTitle ?? ""}
        subtitle={openRow?.detailSubtitle}
      >
        {openRow?.detail}
      </Drawer>
    </>
  );
}

/** Two-line cell: primary + muted secondary (e.g. name over email). */
export function CellStack({ primary, secondary }: { primary: ReactNode; secondary?: ReactNode }) {
  return (
    <div className="min-w-0 leading-[18px]">
      <div className="truncate text-ui-fg">{primary}</div>
      {secondary && <div className="truncate text-[12px] text-ui-muted">{secondary}</div>}
    </div>
  );
}
