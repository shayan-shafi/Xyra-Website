"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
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
//
// Client-only options (they take functions): `onRowClick` makes rows act like
// buttons without a drawer (e.g. open an editor); `selection` adds a checkbox
// column with select-all in the header. Clicking a control inside a row (a
// checkbox, a link, an inline confirm) never clicks the row.

export type Column = {
  key: string;
  /** Usually a word; a node is fine (an icon, a checkbox). */
  header: ReactNode;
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
  /** Screen-reader name for the row's checkbox ("Select maya@…"). Defaults to the id. */
  selectLabel?: string;
};

export type Selection = {
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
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
  onRowClick,
  selection,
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
  /** Client only: the row acts as a button (click / Enter / Space). Rows with `detail` still open their drawer. */
  onRowClick?: (row: Row) => void;
  /** Client only: checkbox column + select-all over `rows`. */
  selection?: Selection;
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

  const clickable = (r: Row) => !!r.detail || !!onRowClick;
  function activate(r: Row) {
    if (r.detail) setOpenId(r.id);
    else onRowClick?.(r);
  }
  function onRowKey(e: KeyboardEvent, r: Row) {
    if (e.target !== e.currentTarget) return; // a control inside the row has its own keys
    if (clickable(r) && (e.key === "Enter" || e.key === " ")) {
      e.preventDefault();
      activate(r);
    }
  }

  const picked = selection ? rows.filter((r) => selection.selected.has(r.id)).length : 0;
  function toggleRow(id: string) {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selection.onChange(next);
  }
  function toggleAll() {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (picked === rows.length) rows.forEach((r) => next.delete(r.id));
    else rows.forEach((r) => next.add(r.id));
    selection.onChange(next);
  }

  if (rows.length === 0) return <p className="px-4 py-6 text-center text-[13px] text-ui-muted sm:px-5">{empty}</p>;

  const hasDetail = rows.some((r) => r.detail) || !!onRowClick;
  const edge = selection ? "pl-3" : "pl-4 sm:pl-5";

  return (
    <>
      <div className="overflow-auto" style={{ maxHeight }} data-lenis-prevent>
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead>
            <tr>
              {selection && (
                <th scope="col" className="sticky top-0 z-10 w-8 border-b border-ui-line bg-ui-surface py-2 pl-4 pr-0 text-left sm:pl-5">
                  <SelectAll all={rows.length > 0 && picked === rows.length} some={picked > 0} onChange={toggleAll} disabled={rows.length === 0} />
                </th>
              )}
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
                      i === 0 ? edge : "pl-3",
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
                tabIndex={clickable(r) ? 0 : undefined}
                onClick={
                  clickable(r)
                    ? (e) => {
                        // A control inside the row (checkbox, link, inline confirm) keeps its own click.
                        const ctl = (e.target as HTMLElement).closest("a,button,input,select,textarea,label,[role=group]");
                        if (ctl && e.currentTarget.contains(ctl)) return;
                        activate(r);
                      }
                    : undefined
                }
                onKeyDown={clickable(r) ? (e) => onRowKey(e, r) : undefined}
                aria-haspopup={r.detail ? "dialog" : undefined}
                className={cx("group", clickable(r) && "cursor-pointer", "hover:bg-ui-sunken/70 focus-visible:bg-ui-sunken", r.muted && "opacity-55")}
              >
                {selection && (
                  <td className="h-9 w-8 border-b border-ui-line py-1.5 pl-4 pr-0 align-middle sm:pl-5" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      aria-label={r.selectLabel ?? `Select ${r.id}`}
                      checked={selection.selected.has(r.id)}
                      onChange={() => toggleRow(r.id)}
                      onKeyDown={(e) => e.stopPropagation()}
                      className={CHECK}
                    />
                  </td>
                )}
                {columns.map((c, i) => (
                  <td
                    key={c.key}
                    className={cx(
                      "h-9 border-b border-ui-line py-1.5 align-middle text-ui-fg",
                      c.numeric && "ui-num whitespace-nowrap text-right",
                      i === 0 ? edge : "pl-3",
                      i === columns.length - 1 && !hasDetail ? "pr-4 sm:pr-5" : "pr-0",
                      c.hideBelow && HIDE[c.hideBelow],
                    )}
                  >
                    {r.cells[c.key] ?? <span className="text-ui-muted">—</span>}
                  </td>
                ))}
                {hasDetail && (
                  <td className="w-8 border-b border-ui-line pr-3 text-right align-middle">
                    {clickable(r) && <ChevronRight size={15} className="inline text-ui-muted group-hover:text-ui-fg" aria-hidden="true" />}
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

const CHECK = "h-3.5 w-3.5 cursor-pointer align-middle accent-[rgb(var(--ui-fg))]";

function SelectAll({ all, some, onChange, disabled }: { all: boolean; some: boolean; onChange: () => void; disabled?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = some && !all;
  }, [some, all]);
  return <input ref={ref} type="checkbox" aria-label="Select all" checked={all} onChange={onChange} disabled={disabled} className={CHECK} />;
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
