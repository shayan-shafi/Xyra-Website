"use client";

// ─── Pricing ─────────────────────────────────────────────────────────────────
// Free up to 100 memories, $10 a month for unlimited: what the app bills and
// enforces today (a memory = a fact, a board row, or 280 characters of a note;
// at 100 everything stays readable, editable and deletable, nothing new can be
// added). Built in the how-it-works kit: one sans, big numbers with grey
// units, dithered art. Each side draws the xyra brain forming its nodes: free
// forms ten (100 memories) and stops; unlimited forms the
// same ten in step, then keeps forming blue nodes, pulling back to fit. The small print matches the
// terms page. (The old right-hand CoffeeScene stays on disk.)
//
// Refer a friend (+200 memories each) is NOT built yet: it shows only on the
// local dev server until REFER_LIVE is flipped. Until then production keeps
// today's line, where a friend's invite makes the free brain 150.

import { useEffect, useMemo, useRef, useState } from "react";
import { useInView } from "framer-motion";
import StartButton from "@/components/StartButton";
import { useSectionView } from "@/lib/useSectionView";
import Dither, { type Field } from "./how/Dither";
import { ACCENT, Big, CARD, Legend, fmt, seg, still, useClock } from "./how/HowItWorks";

const SANS = "font-[family-name:var(--font-schibsted)]";
const INK = "#141414";
const CELL = 2;
const FREE = 100;
const FILL = [300, 3800]; // ms: the first 100 land, a node every 0.35 sec
const PACE = 30; // memories a second after that, on unlimited: three blue nodes a second

const REFER_LIVE = false; // flip once refer-a-friend ships in the app
const SHOW_REFER = REFER_LIVE || process.env.NODE_ENV === "development";

// ── the brain, filling ──────────────────────────────────────────────────────
// The xyra brain as the app draws it, in the section's dither: a shaded core
// with its nodes (shelves) around it. Memories form the nodes one at a time,
// ten memories a node, each one swelling in as it fills. Free forms ten and
// caps out at 100; unlimited forms the same ten in step, then keeps forming
// nodes in blue on outer orbits, each hanging off the nearest node inside it,
// and the view pulls back to fit. Units: 1 = half the drawing.
const PER_NODE = 10;
const FIRST = FREE / PER_NODE; // the ten nodes free holds
const ORBIT = 0.55;
const RING = 0.28; // gap between orbits
const ringSize = (ring: number) => FIRST + 4 * ring;
const CLOSE = 1.35; // the ten-node brain, framed close
// four outer rings of blue nodes (14+18+22+26 = 80) and the drawing stops growing
const DRAW_MAX = FREE + 80 * PER_NODE;

type Moon = { x: number; y: number; r: number; blue: boolean; ring: number; px: number; py: number }; // px,py: what it hangs off

function brain(m: number, spin: number) {
  const moons: Moon[] = [];
  let reach = ORBIT + 0.12;
  for (let i = 0, ring = 0, slot = 0; i * PER_NODE < m; i++, slot++) {
    if (slot >= ringSize(ring)) { ring++; slot = 0; }
    const fill = Math.min(1, (m - i * PER_NODE) / PER_NODE);
    const orbit = ORBIT + RING * ring;
    // ring 0 forms clockwise from the top; outer rings sit offset between it
    const a = -Math.PI / 2 + (slot / ringSize(ring)) * Math.PI * 2 + ring * 0.37 + spin * (0.14 / (1 + ring * 0.6));
    const x = Math.cos(a) * orbit, y = Math.sin(a) * orbit * 0.86;
    let parent = { x: 0, y: 0 };
    if (ring > 0) {
      let best = Infinity;
      for (const p of moons) if (p.ring === ring - 1) { const d = Math.hypot(p.x - x, p.y - y); if (d < best) { best = d; parent = p; } }
    }
    const full = ring === 0 ? 0.075 : 0.055;
    // pops in small, then swells to its size as its ten memories land
    const r = full * (0.45 + 0.55 * Math.sqrt(fill)) * Math.min(1, fill * 4);
    moons.push({ x, y, r, blue: i >= FIRST, ring, px: parent.x, py: parent.y });
    reach = Math.max(reach, orbit - RING + RING * Math.min(1, ring === 0 ? 1 : fill * 2) + 0.1);
  }
  const extra = Math.max(0, m - FREE);
  const core = 0.17 + 0.05 * Math.min(1, m / FREE) + 0.03 * Math.log1p(extra / FREE);
  return { moons, core, reach };
}

/**
 * One layer of the brain. `part` "ink" draws the core, the first ten nodes
 * and their links; "blue" draws only the nodes past 100 and their links.
 * `zoom` shrinks the world to fit.
 */
const brainField = (o: { m: number; spin: number; zoom: number; part: "ink" | "blue" }): Field => {
  const b = brain(o.m, o.spin);
  const blue = o.part === "blue";
  // Painted once into a buffer the first time the canvas asks (it knows its
  // size then), back to front: links, core, nodes. Each shape only touches
  // its own cells, so a bigger brain costs what it draws, not nodes × pixels.
  let buf: Float32Array | null = null;
  let W = 0;
  const paint = (cols: number, rows: number) => {
    W = cols;
    const out = new Float32Array(cols * rows);
    const k = (Math.min(cols, rows) / 2) * o.zoom; // world units → cells
    const cx = cols / 2, cy = rows / 2, cell = 1 / k;
    const disc = (x0: number, y0: number, r: number, shade: (dx: number, dy: number, d: number) => number) => {
      const lo = Math.max(0, Math.floor(cx + (x0 - r) * k)), hi = Math.min(cols - 1, Math.ceil(cx + (x0 + r) * k));
      const top = Math.max(0, Math.floor(cy + (y0 - r) * k)), bot = Math.min(rows - 1, Math.ceil(cy + (y0 + r) * k));
      for (let y = top; y <= bot; y++) for (let x = lo; x <= hi; x++) {
        const dx = (x + 0.5 - cx) / k - x0, dy = (y + 0.5 - cy) / k - y0, d = Math.hypot(dx, dy);
        if (d <= r) out[y * cols + x] = shade(dx, dy, d);
      }
    };
    const ball = (r: number) => (dx: number, dy: number, d: number) =>
      d > r - cell * 1.1 ? 0.97 : 0.18 + 0.7 * (1 - Math.max(0, -0.5 * dx / r - 0.55 * dy / r + 0.66 * Math.sqrt(1 - (d / r) ** 2)));
    // links, each node to what it hangs off: walk the line a half cell at a time
    for (const mo of b.moons) {
      if (mo.blue !== blue) continue;
      const steps = Math.ceil(Math.hypot(mo.x - mo.px, mo.y - mo.py) * k * 2);
      for (let s = 1; s < steps; s++) {
        const x = Math.floor(cx + (mo.px + (mo.x - mo.px) * (s / steps)) * k), y = Math.floor(cy + (mo.py + (mo.y - mo.py) * (s / steps)) * k);
        if (x >= 0 && y >= 0 && x < cols && y < rows) out[y * cols + x] = 0.5;
      }
    }
    // the core: a wire globe, shaded (on the blue layer it only hides links behind it)
    disc(0, 0, b.core, blue ? () => 0 : (dx, dy, d) => {
      if (d > b.core - cell * 1.1) return 0.97;
      const nx = dx / b.core, ny = dy / b.core, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const lon = Math.atan2(nx, nz) + o.spin * 0.25, lat = Math.asin(Math.max(-1, Math.min(1, ny)));
      const band = (a: number) => Math.abs(((a * 4) / Math.PI % 1 + 1) % 1 - 0.5) > 0.44;
      const lit = Math.max(0, -0.45 * nx - 0.55 * ny + 0.7 * nz);
      return (band(lon) || band(lat)) && nz > 0.2 ? 0.85 : 0.04 + 0.32 * (1 - lit);
    });
    // nodes, in front; the blue layer blanks under the black ones
    for (const mo of b.moons) {
      if (mo.r <= 0) continue;
      if (mo.blue === blue) disc(mo.x, mo.y, mo.r, ball(mo.r));
      else if (blue) disc(mo.x, mo.y, mo.r, () => 0);
    }
    return out;
  };
  return (u, v, cols, rows) => {
    if (!buf || W !== cols || buf.length !== cols * rows) buf = paint(cols, rows);
    return buf[Math.floor(v * rows) * cols + Math.floor(u * cols)];
  };
};

/** Milliseconds on screen: runs while `on`, pauses while off, never ends. */
function useTicker(on: boolean): number {
  const [t, setT] = useState(0);
  const acc = useRef(0);
  useEffect(() => {
    if (!on) return;
    let raf = 0, last = performance.now();
    let shown = -Infinity;
    const tick = (now: number) => {
      acc.current += now - last;
      last = now;
      // ~30 frames a second is plenty for a slow spin and halves the drawing
      if (acc.current - shown >= 33) { shown = acc.current; setT(acc.current); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on]);
  return t;
}

const ART = "relative mx-auto aspect-square w-full max-w-[260px]";
const TAG = "text-center text-[13px] tabular-nums text-[#6b6a68]";

// free: ten nodes form, 100 memories, and it stops
function FreeSide({ on, live, reduced }: { on: boolean; live: boolean; reduced: boolean }) {
  const t = useClock(on, FILL[1]);
  const spin = useTicker(live && !reduced) / 1000; // turns only while on screen
  const m = FREE * seg(t, FILL[0], FILL[1]);
  const field = useMemo(() => brainField({ m, spin, zoom: CLOSE, part: "ink" }), [m, spin]);
  return (
    <div className="flex h-full flex-col gap-4 p-6 sm:p-8">
      <Legend color="#9a9893">free</Legend>
      <Big small n="100" unit="memories" />
      <p className="max-w-xs text-[15px] leading-relaxed text-[#6b6a68] md:min-h-[3.3em]">every board, every connector, every ai. no card.</p>
      <div className="my-2 flex flex-col gap-3">
        <div className={ART}>
          <Dither field={field} frame={`${m}|${spin}`} cell={CELL} color={INK} label="a brain forming ten nodes, 100 memories, then full" />
        </div>
        <p className={TAG}>{m >= FREE ? "100 of 100 \u00b7 full" : `${fmt(m)} of 100`}</p>
      </div>
      <div className={`${CARD} mt-auto`}>
        at 100, everything stays yours to read, edit and delete. adding more takes unlimited{SHOW_REFER ? ", or a friend" : ""}.
      </div>
    </div>
  );
}

// unlimited: the same ten form in step, then blue nodes keep forming
function UnlimitedSide({ on, reduced }: { on: boolean; reduced: boolean }) {
  const t = useTicker(on && !reduced);
  const m = reduced ? FREE + 8 * PER_NODE : FREE * seg(t, FILL[0], FILL[1]) + Math.max(0, t - FILL[1]) / 1000 * PACE;
  const spin = t / 1000;
  // pull back smoothly as the brain outgrows the frame
  const zoomRef = useRef(CLOSE);
  const drawn = Math.min(m, DRAW_MAX); // the count keeps climbing; the drawing stops at four outer rings
  const goal = Math.min(CLOSE, 0.94 / brain(drawn, spin).reach);
  zoomRef.current = reduced ? goal : zoomRef.current + (goal - zoomRef.current) * 0.06;
  const zoom = zoomRef.current;
  const ink = useMemo(() => brainField({ m: drawn, spin, zoom, part: "ink" }), [drawn, spin, zoom]);
  const blue = useMemo(() => brainField({ m: drawn, spin, zoom, part: "blue" }), [drawn, spin, zoom]);
  return (
    <div className="flex h-full flex-col gap-4 p-6 sm:p-8">
      <Legend color={ACCENT}>unlimited</Legend>
      <Big small n="$10" unit="a month" />
      <p className="max-w-xs text-[15px] leading-relaxed text-[#6b6a68] md:min-h-[3.3em]">no cap. your tools keep syncing and your brain keeps growing.</p>
      <div className="my-2 flex flex-col gap-3">
        <div className={ART}>
          <div className="absolute inset-0"><Dither field={ink} frame={`${m}|${spin}|${zoom}`} cell={CELL} color={INK} /></div>
          <div className="absolute inset-0">
            <Dither field={blue} frame={`${m}|${spin}|${zoom}`} cell={CELL} color={ACCENT} label="the same ten nodes, then new blue nodes past 100 memories" />
          </div>
        </div>
        <p className={TAG}>{m > FREE ? <><span style={{ color: ACCENT }}>{fmt(m).split(",").map((d, i) => <span key={i}>{i > 0 && <span style={{ fontVariantNumeric: "proportional-nums" }}>,</span>}{d}</span>)}</span> and counting</> : `${fmt(m)} of 100`}</p>
      </div>
      <div className={`${CARD} mt-auto`}>
        billed monthly through stripe. cancel any time in settings: unlimited runs to the end of the month you paid for, then your brain stays free and all of it stays yours.
      </div>
    </div>
  );
}

export default function Pricing() {
  const sectionRef = useSectionView<HTMLElement>("pricing");
  const panelRef = useRef<HTMLDivElement>(null);
  const seen = useInView(panelRef, { once: true, margin: "-80px" });
  const inView = useInView(panelRef, { margin: "-10% 0px -10% 0px" });
  const [reduced, setReduced] = useState(false);
  useEffect(() => setReduced(still()), []);

  return (
    <section id="pricing" ref={sectionRef} className={`${SANS} scroll-mt-16 px-6 py-24 sm:px-12 md:py-32 lg:px-20`}>
      <div className="mx-auto max-w-6xl">
        <h2 className="max-w-3xl text-[38px] font-medium leading-[1.02] tracking-[-0.035em] text-[#141414] sm:text-[56px] lg:text-[68px]" style={{ textWrap: "balance" }}>
          free to start.
        </h2>
        <p className="mt-5 max-w-xl text-[18px] leading-relaxed text-[#6b6a68] sm:text-[20px]">
          your first 100 memories are free, for good. a memory is a fact, a board row, or 280 characters of a note.
        </p>

        <div ref={panelRef} className="mt-12 overflow-hidden rounded-[28px] border border-black/[0.08] bg-white md:mt-16" style={{ boxShadow: "0 1px 2px rgba(0,0,0,0.04), 0 24px 48px -24px rgba(0,0,0,0.12)" }}>
          <div className="grid md:grid-cols-2">
            <div className="border-b border-black/[0.07] md:border-b-0 md:border-r"><FreeSide on={seen} live={seen && inView} reduced={reduced} /></div>
            <UnlimitedSide on={seen && inView} reduced={reduced} />
          </div>
          {SHOW_REFER && (
            <div className="flex flex-col gap-3 border-t border-black/[0.07] p-6 sm:flex-row sm:items-end sm:justify-between sm:gap-10 sm:p-8">
              <div className="flex flex-col gap-3">
                <Legend live>or refer a friend</Legend>
                <Big small n="+200" unit="memories each" />
              </div>
              <p className="max-w-sm text-[15px] leading-relaxed text-[#6b6a68]">out of room? send a friend your link. when they join, you both get 200 more.</p>
            </div>
          )}
        </div>

        <div className="mt-10 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
          <StartButton
            from="pricing"
            location="pricing"
            className="inline-flex items-center rounded-full bg-[#141414] px-7 py-3.5 text-[16px] font-medium text-white transition-colors hover:bg-black/80"
          />
          <span className="text-[15px] text-[#6b6a68]">
            {SHOW_REFER ? "free for your first 100 memories. no card." : "free for your first 100. got an invite from a friend? your free brain holds 150."}
          </span>
        </div>
      </div>
    </section>
  );
}
