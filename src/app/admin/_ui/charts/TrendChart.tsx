"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Swatch } from "../Badge";
import { fmtAxis, fmtValue, fmtX, niceTicks, seriesColor, type SeriesColor, type XFormat, type YFormat } from "./scale";

// One chart for everything over time: lines, areas, steps and (stacked) bars
// on ONE y-axis (never two). Hover/keyboard crosshair with a tooltip listing
// every series. Legend only when there are 2+ drawn series. `partialLast`
// draws the current, unfinished period dotted/faded so nobody panics about
// "today".
//
// Marks follow the dataviz spec: 2px lines, ≤ 24px bars with a 4px rounded
// top, 2px surface gap between stacked segments, area wash at 10%.
//
// Options:
//   markers          events on the time axis (releases): a thin tick per
//                    marker at that x, listed in the tooltip. Keyed by x.
//   kind "tooltip"   a value shown in the tooltip only (not drawn, no legend),
//                    e.g. "Signups" under an "Active people" line.
//   color "unknown"  the no-site-visit account bucket: grey at 45% + a ring.
//   minBar           least height (px) of a non-zero bar segment, so a 1 next
//                    to a 300 still shows (tooltip keeps the real numbers).
// The y-axis keeps whole-number ticks whenever every plotted value is an
// integer (no "0.5 accounts" on a quiet week).

export type TrendSeries = {
  key: string;
  label: string;
  kind?: "line" | "area" | "step" | "bar" | "tooltip";
  /** 1–6 categorical slot, "prev" for the comparison period, "other" for neutral, "unknown" for the unknown bucket. */
  color?: SeriesColor;
};

export type TrendPoint = { x: string } & Record<string, number | string | null>;

export type TrendMarker = {
  key: string;
  /** Any CSS colour; use a series slot, e.g. "rgb(var(--ui-series-2))". */
  color: string;
  label: string;
  /** Up to 3 are listed in the tooltip, then "+N more". */
  items?: string[];
};

export function TrendChart({
  data,
  series,
  height = 220,
  y = "int",
  x = "day",
  currency = "usd",
  partialLast = false,
  label,
  markers,
  minBar = 0,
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
  /** x → events on that x (e.g. the releases that day). */
  markers?: Record<string, TrendMarker[]>;
  /** Least height (px) of a non-zero bar segment. 0 = true to scale. */
  minBar?: number;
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
  const lines = series.filter((s) => s.kind !== "bar" && s.kind !== "tooltip");
  const drawn = series.filter((s) => s.kind !== "tooltip");
  const val = (p: TrendPoint, k: string) => {
    const v = p[k];
    return typeof v === "number" && Number.isFinite(v) ? v : null;
  };

  const { top, ticks } = useMemo(() => {
    let max = 0;
    let whole = y === "int";
    for (const p of data) {
      const stack = bars.reduce((n, s) => n + (val(p, s.key) ?? 0), 0);
      max = Math.max(max, stack, ...lines.map((s) => val(p, s.key) ?? 0));
      if (whole) for (const s of drawn) if (!Number.isInteger(val(p, s.key) ?? 0)) whole = false;
    }
    return niceTicks(max, 4, whole);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, series, y]);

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
  const slot = hasBars ? band : plotW / Math.max(1, n - 1);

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
  const hm = hp && markers ? markers[hp.x] ?? [] : [];
  const tipLeft = hover != null ? cx(hover) : 0;
  const flip = tipLeft > W * (markers ? 0.55 : 0.62);
  const markedXs = markers ? data.filter((p) => (markers[p.x] ?? []).length > 0).length : 0;
  const swatch = (s: TrendSeries, i: number) => (
    <Swatch color={seriesColor(s.color, i)} shape={s.kind === "bar" ? "dot" : s.color === "prev" ? "dash" : "line"} hollow={s.color === "unknown"} />
  );

  return (
    <div className="min-w-0">
      {drawn.length > 1 && (
        <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-ui-fg-2" aria-label="Legend">
          {drawn.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              {swatch(s, series.indexOf(s))}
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
            aria-label={markers ? `${label}. ${markedXs} marked. Use left and right arrows to read each point.` : label}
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

            {/* markers: thin ticks, side by side when several share an x */}
            {markers &&
              data.map((p, i) => {
                const ms = markers[p.x] ?? [];
                return ms.map((m, j) => {
                  const mx = cx(i) + (j - (ms.length - 1) / 2) * Math.min(3, slot / Math.max(1, ms.length));
                  return (
                    <g key={`${p.x}-${m.key}`} pointerEvents="none">
                      <line x1={mx} x2={mx} y1={T} y2={T + plotH} style={{ stroke: m.color }} strokeWidth={1.5} strokeOpacity={hover === i ? 0.95 : 0.5} />
                      <circle cx={mx} cy={T} r={2.5} style={{ fill: m.color }} />
                    </g>
                  );
                });
              })}

            {/* hover band behind bars */}
            {hasBars && hover != null && (
              <rect x={cx(hover) - band / 2} y={T} width={band} height={plotH} rx={4} style={{ fill: "rgb(var(--ui-sunken))" }} pointerEvents="none" />
            )}

            {/* bars (stacked in series order) */}
            {hasBars &&
              data.map((p, i) => {
                let acc = 0;
                let base = sy(0); // pixel top of the stack so far
                let below = false;
                const last = bars.length - 1;
                const faded = partialLast && i === n - 1;
                return (
                  <g key={p.x} opacity={faded ? 0.45 : 1}>
                    {bars.map((s, j) => {
                      const v = val(p, s.key) ?? 0;
                      if (v <= 0) return null;
                      const gap = (minBar > 0 ? below : j > 0) ? 2 : 0;
                      const seg = Math.max(sy(acc) - sy(acc + v), minBar > 0 ? minBar + gap : 0);
                      const y0 = base - seg;
                      const h = seg - gap;
                      acc += v;
                      base = y0;
                      below = true;
                      const topmost = bars.slice(j + 1).every((b) => (val(p, b.key) ?? 0) <= 0);
                      const unknown = s.color === "unknown";
                      return (
                        <path
                          key={s.key}
                          d={barPath(cx(i) - barW / 2, y0, barW, h, topmost || j === last)}
                          style={{ fill: seriesColor(s.color, series.indexOf(s)), stroke: unknown ? "rgb(var(--ui-line-strong))" : undefined }}
                          strokeWidth={unknown ? 1 : undefined}
                        />
                      );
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
            className="pointer-events-none absolute top-1 z-20 w-max min-w-[140px] max-w-[min(280px,calc(100%-16px))] rounded-md bg-ui-surface px-2.5 py-2 text-[12px]"
            style={{ boxShadow: "var(--ui-shadow-pop)", left: flip ? undefined : tipLeft + 10, right: flip ? W - tipLeft + 10 : undefined }}
          >
            <div className="mb-1 font-medium text-ui-fg">
              {fmtX(hp.x, x)}
              {partialLast && hover === n - 1 && <span className="font-normal text-ui-muted"> · so far</span>}
            </div>
            {series.map((s, i) => (
              <div key={s.key} className="flex items-center gap-2 leading-5">
                {s.kind === "tooltip" ? <span className="w-[14px] shrink-0" aria-hidden="true" /> : swatch(s, i)}
                <span className="flex-1 text-ui-fg-2">{s.label}</span>
                <span className="ui-num font-medium text-ui-fg">{fmtValue(val(hp, s.key), y, currency)}</span>
              </div>
            ))}
            {hm.length > 0 && (
              <ul className="mt-1.5 flex flex-col gap-1 border-t border-ui-line pt-1.5">
                {hm.map((m) => (
                  <li key={m.key} className="leading-4">
                    <span className="flex items-center gap-1.5 font-medium text-ui-fg">
                      <Swatch color={m.color} />
                      {m.label}
                    </span>
                    {(m.items ?? []).slice(0, 3).map((t, i) => (
                      <span key={i} className="block truncate pl-3.5 text-ui-fg-2">
                        {t}
                      </span>
                    ))}
                    {(m.items?.length ?? 0) > 3 && <span className="block pl-3.5 text-ui-muted">+{(m.items?.length ?? 0) - 3} more</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
