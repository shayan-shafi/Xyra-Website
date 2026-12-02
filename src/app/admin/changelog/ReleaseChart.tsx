"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Swatch, fmtDayKey, fmtInt } from "../_ui";
import { niceTicks } from "../_ui/charts/scale";

// Active people per day (area) with release markers: a thin tick on every day
// something shipped, one per kind, coloured by the kind's fixed series slot.
// Local variant of the kit's TrendChart (same marks, axes, crosshair, keyboard
// and tooltip) plus `markers`; proposed upstream as TrendChart `markers`.

export type ReleaseMarker = { key: string; color: string; label: string; items: string[] };
export type ReleasePoint = { day: string; active: number; signups: number; messages: number };

export function ReleaseChart({
  data,
  markers,
  height = 240,
  label,
}: {
  data: ReleasePoint[];
  /** day (YYYY-MM-DD) → one entry per kind that shipped that day. */
  markers: Record<string, ReleaseMarker[]>;
  height?: number;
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

  const { top, ticks } = useMemo(() => niceTicks(Math.max(0, ...data.map((p) => p.active))), [data]);
  const n = data.length;
  if (n === 0) return <div style={{ height }} className="flex items-center justify-center text-[13px] text-ui-muted">No data yet</div>;

  const tickLabels = ticks.map((t) => fmtInt(t));
  const L = Math.max(...tickLabels.map((t) => t.length)) * 6.6 + 10;
  const R = 8, T = 10, B = 24;
  const W = Math.max(0, width);
  const plotW = Math.max(1, W - L - R);
  const plotH = height - T - B;
  const cx = (i: number) => (n === 1 ? L + plotW / 2 : L + (i / (n - 1)) * plotW);
  const sy = (v: number) => T + (1 - v / top) * plotH;
  const stride = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 64))));
  const slot = plotW / Math.max(1, n - 1);

  // Solid up to the last finished day; today (last point) is dotted.
  let solid = "";
  for (let i = 0; i < n - 1 || (n === 1 && i === 0); i++) solid += `${i ? "L" : "M"}${cx(i)},${sy(data[i].active)}`;
  const full = data.map((p, i) => `${i ? "L" : "M"}${cx(i)},${sy(p.active)}`).join("");
  const tail = n > 1 ? `M${cx(n - 2)},${sy(data[n - 2].active)}L${cx(n - 1)},${sy(data[n - 1].active)}` : "";

  function onMove(e: PointerEvent<SVGRectElement>) {
    const rect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
    const i = Math.round(((e.clientX - rect.left - L) / plotW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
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

  const hp = hover != null ? data[hover] : null;
  const hm = hp ? markers[hp.day] ?? [] : [];
  const tipLeft = hover != null ? cx(hover) : 0;
  const flip = tipLeft > W * 0.55;
  const releaseDays = Object.keys(markers).filter((d) => markers[d].length > 0).length;

  return (
    <div className="min-w-0">
      <div ref={box} className="relative" style={{ height }}>
        {W > 0 && (
          <svg
            width={W}
            height={height}
            role="img"
            aria-label={`${label}. ${releaseDays} release days marked. Use left and right arrows to read each day.`}
            tabIndex={0}
            onKeyDown={onKey}
            onBlur={() => setHover(null)}
            aria-describedby={hp ? tipId : undefined}
            className="block overflow-visible rounded-sm"
          >
            {ticks.map((t, i) => (
              <g key={t}>
                <line x1={L} x2={W - R} y1={sy(t)} y2={sy(t)} style={{ stroke: i === 0 ? "rgb(var(--ui-line-strong))" : "rgb(var(--ui-grid))" }} strokeWidth={1} shapeRendering="crispEdges" />
                <text x={L - 8} y={sy(t) + 4} textAnchor="end" className="ui-num" style={{ fill: "rgb(var(--ui-muted))", fontSize: 11 }}>
                  {tickLabels[i]}
                </text>
              </g>
            ))}

            {/* release markers: thin ticks, one per kind, side by side in the day's slot */}
            {data.map((p, i) => {
              const ms = markers[p.day] ?? [];
              return ms.map((m, j) => {
                const off = (j - (ms.length - 1) / 2) * Math.min(3, slot / Math.max(1, ms.length));
                const x = cx(i) + off;
                return (
                  <g key={`${p.day}-${m.key}`} pointerEvents="none">
                    <line x1={x} x2={x} y1={T} y2={T + plotH} style={{ stroke: m.color }} strokeWidth={1.5} strokeOpacity={hover === i ? 0.95 : 0.5} />
                    <circle cx={x} cy={T} r={2.5} style={{ fill: m.color }} />
                  </g>
                );
              });
            })}

            <path d={`${full}V${sy(0)}H${cx(0)}Z`} style={{ fill: "rgb(var(--ui-series-1))", opacity: 0.1 }} />
            <path d={solid} fill="none" style={{ stroke: "rgb(var(--ui-series-1))" }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
            {tail && <path d={tail} fill="none" style={{ stroke: "rgb(var(--ui-series-1))" }} strokeWidth={2} strokeDasharray="2 4" strokeLinecap="round" />}

            {data.map((p, i) =>
              i % stride === 0 || i === n - 1 ? (
                i === n - 1 && i % stride !== 0 && (n - 1) % stride < stride * 0.6 ? null : (
                  <text key={p.day} x={cx(i)} y={height - 6} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} style={{ fill: "rgb(var(--ui-muted))", fontSize: 11 }}>
                    {fmtDayKey(p.day)}
                  </text>
                )
              ) : null,
            )}

            {hp && hover != null && (
              <g pointerEvents="none">
                <line x1={cx(hover)} x2={cx(hover)} y1={T} y2={T + plotH} style={{ stroke: "rgb(var(--ui-line-strong))" }} strokeWidth={1} />
                <circle cx={cx(hover)} cy={sy(hp.active)} r={4} style={{ fill: "rgb(var(--ui-series-1))", stroke: "rgb(var(--ui-surface))" }} strokeWidth={2} />
              </g>
            )}

            <rect x={L} y={T} width={plotW} height={plotH} fill="transparent" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)} />
          </svg>
        )}

        {hp && hover != null && (
          <div
            id={tipId}
            role="status"
            className="pointer-events-none absolute top-1 z-20 w-max min-w-[160px] max-w-[min(280px,calc(100%-16px))] rounded-md bg-ui-surface px-2.5 py-2 text-[12px]"
            style={{ boxShadow: "var(--ui-shadow-pop)", left: flip ? undefined : tipLeft + 10, right: flip ? W - tipLeft + 10 : undefined }}
          >
            <div className="mb-1 font-medium text-ui-fg">
              {fmtDayKey(hp.day)}
              {hover === n - 1 && <span className="font-normal text-ui-muted"> · so far</span>}
            </div>
            {(
              [
                ["Active people", hp.active],
                ["Signups", hp.signups],
                ["Messages", hp.messages],
              ] as const
            ).map(([k, v], i) => (
              <div key={k} className="flex items-center gap-2 leading-5">
                {i === 0 ? <Swatch color="rgb(var(--ui-series-1))" shape="line" /> : <span className="w-[14px]" aria-hidden="true" />}
                <span className="flex-1 text-ui-fg-2">{k}</span>
                <span className="ui-num font-medium text-ui-fg">{fmtInt(v)}</span>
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
                    {m.items.slice(0, 3).map((t, i) => (
                      <span key={i} className="block truncate pl-3.5 text-ui-fg-2">
                        {t}
                      </span>
                    ))}
                    {m.items.length > 3 && <span className="block pl-3.5 text-ui-muted">+{m.items.length - 3} more</span>}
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
