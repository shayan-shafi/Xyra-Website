"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Swatch } from "../Badge";
import { fmtAxis, fmtValue, fmtX, niceTicks, seriesColor, type XFormat, type YFormat } from "./scale";

// One chart for everything over time: lines, areas, steps and (stacked) bars
// on ONE y-axis (never two). Hover/keyboard crosshair with a tooltip listing
// every series. Legend only when there are 2+ series. `partialLast` draws the
// current, unfinished period dotted/faded so nobody panics about "today".
//
// Marks follow the dataviz spec: 2px lines, ≤ 24px bars with a 4px rounded
// top, 2px surface gap between stacked segments, area wash at 10%.

export type TrendSeries = {
  key: string;
  label: string;
  kind?: "line" | "area" | "step" | "bar";
  /** 1–6 categorical slot, "prev" for the comparison period, "other" for neutral. */
  color?: number | "prev" | "other";
};

export type TrendPoint = { x: string } & Record<string, number | string | null>;

export function TrendChart({
  data,
  series,
  height = 220,
  y = "int",
  x = "day",
  currency = "usd",
  partialLast = false,
  label,
}: {
  data: TrendPoint[];
  series: TrendSeries[];
  height?: number;
  y?: YFormat;
  x?: XFormat;
  currency?: string;
  partialLast?: boolean;
  /** Accessible name, e.g. "MRR, last 90 days". */
  label: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const tipId = useId();

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const bars = series.filter((s) => s.kind === "bar");
  const lines = series.filter((s) => s.kind !== "bar");
  const val = (p: TrendPoint, k: string) => {
    const v = p[k];
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  };

  const { top, ticks } = useMemo(() => {
    let max = 0;
    for (const p of data) {
      const stack = bars.reduce((n, s) => n + (val(p, s.key) ?? 0), 0);
      max = Math.max(max, stack, ...lines.map((s) => val(p, s.key) ?? 0));
    }
    return niceTicks(max);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, series]);

  const n = data.length;
  const tickLabels = ticks.map((t) => fmtAxis(t, y, currency));
  const L = Math.max(...tickLabels.map((t) => t.length)) * 6.6 + 10;
  const R = 8, T = 10, B = 24;
  const W = Math.max(0, width);
  const plotW = Math.max(1, W - L - R);
  const plotH = height - T - B;
  const band = plotW / Math.max(1, n);
  const hasBars = bars.length > 0;
  const cx = (i: number) => (hasBars || n === 1 ? L + band * i + band / 2 : L + (i / (n - 1)) * plotW);
  const sy = (v: number) => T + (1 - v / top) * plotH;
  const barW = Math.min(24, Math.max(2, band * 0.62));
  const stride = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 64))));

  function linePath(key: string, kind: TrendSeries["kind"], upto = n) {
    let d = "";
    let prev: { x: number; y: number } | null = null;
    for (let i = 0; i < upto; i++) {
      const v = val(data[i], key);
      if (v == null) {
        prev = null;
        continue;
      }
      const px = cx(i), py = sy(v);
      if (!prev) d += `M${px},${py}`;
      else if (kind === "step") d += `H${px}V${py}`;
      else d += `L${px},${py}`;
      prev = { x: px, y: py };
    }
    return d;
  }

  function barPath(x0: number, y0: number, w: number, h: number, round: boolean) {
    if (h <= 0) return "";
    const r = round ? Math.min(4, w / 2, h) : 0;
    return `M${x0},${y0 + h}V${y0 + r}Q${x0},${y0} ${x0 + r},${y0}H${x0 + w - r}Q${x0 + w},${y0} ${x0 + w},${y0 + r}V${y0 + h}Z`;
  }

  function onMove(e: PointerEvent<SVGRectElement>) {
    const rect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const px = e.clientX - rect.left;
    let i = hasBars || n === 1 ? Math.floor((px - L) / band) : Math.round(((px - L) / plotW) * (n - 1));
    i = Math.max(0, Math.min(n - 1, i));
    setHover(i);
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      setHover((h) => {
        const cur = h ?? (e.key === "ArrowRight" ? -1 : n);
        return Math.max(0, Math.min(n - 1, cur + (e.key === "ArrowRight" ? 1 : -1)));
      });
    } else if (e.key === "Escape") setHover(null);
  }

  if (n === 0) return <div style={{ height }} className="flex items-center justify-center text-[13px] text-ui-muted">No data in this period</div>;

  const hp = hover != null ? data[hover] : null;
  const tipLeft = hover != null ? cx(hover) : 0;
  const flip = tipLeft > W * 0.62;

  return (
    <div className="min-w-0">
      {series.length > 1 && (
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ui-fg-2" aria-label="Legend">
          {series.map((s, i) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <Swatch color={seriesColor(s.color, i)} shape={s.kind === "bar" ? "dot" : s.color === "prev" ? "dash" : "line"} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div ref={box} className="relative" style={{ height }}>
        {W > 0 && (
          <svg
            width={W}
            height={height}
            role="img"
            aria-label={label}
            tabIndex={0}
            onKeyDown={onKey}
            onBlur={() => setHover(null)}
            aria-describedby={hp ? tipId : undefined}
            className="block overflow-visible rounded-sm"
          >
            {/* grid + y ticks */}
            {ticks.map((t, i) => (
              <g key={t}>
                <line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} style={{ stroke: i === 0 ? "rgb(var(--ui-line-strong))" : "rgb(var(--ui-grid))" }} strokeWidth={1} shapeRendering="crispEdges" />
                <text x={L - 8} y={sy(t) + 4} textAnchor="end" className="ui-num" style={{ fill: "rgb(var(--ui-muted))", fontSize: 11 }}>
                  {tickLabels[i]}
                </text>
              </g>
            ))}

            {/* hover band behind bars */}
            {hasBars && hover != null && (
              <rect x={cx(hover) - band / 2} y={T} width={band} height={plotH} rx={4} style={{ fill: "rgb(var(--ui-sunken))" }} pointerEvents="none" />
            )}

            {/* bars (stacked in series order) */}
            {hasBars &&
              data.map((p, i) => {
                let acc = 0;
                const last = bars.length - 1;
                const faded = partialLast && i === n - 1;
                return (
                  <g key={p.x} opacity={faded ? 0.45 : 1}>
                    {bars.map((s, j) => {
                      const v = val(p, s.key) ?? 0;
                      if (v <= 0) return null;
                      const y0 = sy(acc + v);
                      const h = sy(acc) - y0 - (j > 0 ? 2 : 0);
                      acc += v;
                      const topmost = bars.slice(j + 1).every((b) => (val(p, b.key) ?? 0) <= 0);
                      return <path key={s.key} d={barPath(cx(i) - barW / 2, y0, barW, h, topmost || j === last)} style={{ fill: seriesColor(s.color, series.indexOf(s)) }} />;
                    })}
                  </g>
                );
              })}

            {/* lines / areas / steps */}
            {lines.map((s) => {
              const color = seriesColor(s.color, series.indexOf(s));
              const solidUpto = partialLast && n > 1 ? n - 1 : n;
              const d = linePath(s.key, s.kind, solidUpto);
              const tail = partialLast && n > 1 ? (() => {
                const a = val(data[n - 2], s.key), b = val(data[n - 1], s.key);
                if (a == null || b == null) return "";
                return s.kind === "step" ? `M${cx(n - 2)},${sy(a)}H${cx(n - 1)}V${sy(b)}` : `M${cx(n - 2)},${sy(a)}L${cx(n - 1)},${sy(b)}`;
              })() : "";
              const full = linePath(s.key, s.kind);
              return (
                <g key={s.key}>
                  {s.kind === "area" || s.kind === "step" ? (
                    full && <path d={`${full}V${sy(0)}H${cx(0)}Z`} style={{ fill: color, opacity: 0.1 }} />
                  ) : null}
                  <path d={d} fill="none" style={{ stroke: color }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.color === "prev" ? "4 4" : undefined} />
                  {tail && <path d={tail} fill="none" style={{ stroke: color }} strokeWidth={2} strokeDasharray="2 4" strokeLinecap="round" />}
                </g>
              );
            })}

            {/* x labels */}
            {data.map((p, i) =>
              i % stride === 0 || i === n - 1 ? (
                (i === n - 1 && i % stride !== 0 && (n - 1) % stride < stride * 0.6) ? null : (
                  <text key={p.x} x={cx(i)} y={height - 6} textAnchor={i === 0 && !hasBars ? "start" : i === n - 1 && !hasBars ? "end" : "middle"} style={{ fill: "rgb(var(--ui-muted))", fontSize: 11 }}>
                    {fmtX(p.x, x)}
                  </text>
                )
              ) : null,
            )}

            {/* hover crosshair + dots */}
            {hp && hover != null && (
              <g pointerEvents="none">
                {!hasBars && <line x1={cx(hover)} x2={cx(hover)} y1={T} y2={T + plotH} style={{ stroke: "rgb(var(--ui-line-strong))" }} strokeWidth={1} />}
                {lines.map((s) => {
                  const v = val(hp, s.key);
                  return v == null ? null : (
                    <circle key={s.key} cx={cx(hover)} cy={sy(v)} r={4} style={{ fill: seriesColor(s.color, series.indexOf(s)), stroke: "rgb(var(--ui-surface))" }} strokeWidth={2} />
                  );
                })}
              </g>
            )}

            <rect
              x={L}
              y={T}
              width={plotW}
              height={plotH}
              fill="transparent"
              onPointerMove={onMove}
              onPointerDown={onMove}
              onPointerLeave={() => setHover(null)}
            />
          </svg>
        )}

        {hp && hover != null && (
          <div
            id={tipId}
            role="status"
            className="pointer-events-none absolute top-1 z-20 min-w-[140px] rounded-md bg-ui-surface px-2.5 py-2 text-[12px]"
            style={{ boxShadow: "var(--ui-shadow-pop)", left: flip ? undefined : tipLeft + 10, right: flip ? W - tipLeft + 10 : undefined }}
          >
            <div className="mb-1 font-medium text-ui-fg">
              {fmtX(hp.x, x)}
              {partialLast && hover === n - 1 && <span className="font-normal text-ui-muted"> · so far</span>}
            </div>
            {series.map((s, i) => (
              <div key={s.key} className="flex items-center gap-2 leading-5">
                <Swatch color={seriesColor(s.color, i)} shape={s.kind === "bar" ? "dot" : s.color === "prev" ? "dash" : "line"} />
                <span className="flex-1 text-ui-fg-2">{s.label}</span>
                <span className="ui-num font-medium text-ui-fg">{fmtValue(val(hp, s.key), y, currency)}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
