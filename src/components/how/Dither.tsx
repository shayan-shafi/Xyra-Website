"use client";

// ─── Dither ──────────────────────────────────────────────────────────────────
// The site's one signature texture: a field of values (0 = empty, 1 = full ink)
// drawn through a 4×4 Bayer ordered dither, one canvas pixel per cell, scaled
// up with `image-rendering: pixelated` so every dot stays crisp. The parent
// owns the animation: pass a new `field` (or bump `frame`) and it redraws.

import { useEffect, useRef } from "react";

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** u, v run 0..1 across the canvas (cols × rows cells, for fields that draw in
 *  cell units); return how much ink that spot gets. */
export type Field = (u: number, v: number, cols: number, rows: number) => number;

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export default function Dither({
  field,
  frame = 0,
  cell = 3,
  color = "#141414",
  className = "",
  label,
}: {
  field: Field;
  /** Anything that changes when the field should redraw (a progress value, a phase). */
  frame?: number | string;
  /** Dot size in CSS pixels. */
  cell?: number;
  color?: string;
  className?: string;
  /** What the picture shows, for screen readers; omit for pure decoration. */
  label?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const fieldRef = useRef(field);
  fieldRef.current = field;

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const draw = () => {
      const cols = Math.max(1, Math.floor(c.clientWidth / cell));
      const rows = Math.max(1, Math.floor(c.clientHeight / cell));
      if (c.width !== cols) c.width = cols;
      if (c.height !== rows) c.height = rows;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      const img = ctx.createImageData(cols, rows);
      const [r, g, b] = rgb(color);
      const f = fieldRef.current;
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const ink = f((x + 0.5) / cols, (y + 0.5) / rows, cols, rows);
          if (ink > BAYER[(y % 4) * 4 + (x % 4)]) {
            const i = (y * cols + x) * 4;
            img.data[i] = r;
            img.data[i + 1] = g;
            img.data[i + 2] = b;
            img.data[i + 3] = 255;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [frame, cell, color]);

  return (
    <canvas
      ref={ref}
      className={`block h-full w-full ${className}`}
      style={{ imageRendering: "pixelated" }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}
