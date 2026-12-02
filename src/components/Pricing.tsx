"use client";

// ─── Pricing ─────────────────────────────────────────────────────────────────
// Free up to 100 memories, $10 a month for unlimited: what the app bills and
// enforces today (a memory = a fact, a board row, or 280 characters of a note;
// at 100 everything stays readable, editable and deletable, nothing new can be
// added). Built in the how-it-works kit: one sans, big numbers with grey
// units, dithered art. Each side draws the xyra brain filling up: free fills
// its six shelves to 100 and stops at a dashed edge; unlimited fills them and
// keeps opening new shelves in blue, pulling back to fit. The small print matches the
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
const FILL = [300, 2700]; // ms: the first 100 land
const PACE = 6; // memories a second after that, on unlimited

const REFER_LIVE = false; // flip once refer-a-friend ships in the app
const SHOW_REFER = REFER_LIVE || process.env.NODE_ENV === "development";

// ── the brain, filling ──────────────────────────────────────────────────────
// The xyra brain as the app draws it, in the section's dither: a shaded core
// with its shelves (moons) around it. Memories file onto six shelves in turn
// and each moon swells with what it holds; at 100 the free brain is full.
// Past 100 (unlimited) new shelves open on outer orbits, in blue, and the view
// pulls back to fit them. Units: 1 = half the drawing.
const SHELVES = 6;
const PER_SHELF = FREE / SHELVES;
const PER_EXTRA = 20; // memories an extra (blue) shelf holds before the next opens
const RING = 0.3; // gap between orbits

type Moon = { x: number; y: number; r: number; blue: boolean; ring: number; px: number; py: number }; // px,py: what it hangs off

function brain(m: number, spin: number) {
  const moons: Moon[] = [];
  const first = Math.min(m, FREE);
  for (let i = 0; i < SHELVES; i++) {
    const held = Math.max(0, Math.min(PER_SHELF, (first - i) / SHELVES + 1));
    if (held <= 0 || first <= i) continue;
    const a = (i / SHELVES) * Math.PI * 2 + 0.3 + spin * 0.16;
    const r = (0.04 + 0.075 * Math.sqrt(held / PER_SHELF)) * Math.min(1, held);
    moons.push({ x: Math.cos(a) * 0.52, y: Math.sin(a) * 0.52 * 0.86, r, blue: false, ring: 0, px: 0, py: 0 });
  }
  const extra = Math.max(0, m - FREE);
  let reach = 0.52 + 0.12;
  for (let k = 0, ring = 1, slot = 0; k * PER_EXTRA < extra; k++, slot++) {
    const size = 6 + 4 * ring;
    if (slot >= size) { ring++; slot = 0; }
    const fill = Math.min(1, (extra - k * PER_EXTRA) / PER_EXTRA);
    const orbit = 0.52 + RING * ring;
    const a = (slot / (6 + 4 * ring)) * Math.PI * 2 + ring * 0.5 + spin * (0.16 / (1 + ring * 0.6));
    const x = Math.cos(a) * orbit, y = Math.sin(a) * orbit * 0.86;
    // a new shelf hangs off the nearest shelf one orbit in, the way a big shelf splits
    let parent = { x: 0, y: 0 }, best = Infinity;
    for (const p of moons) if (p.ring === ring - 1) { const d = Math.hypot(p.x - x, p.y - y); if (d < best) { best = d; parent = p; } }
    moons.push({ x, y, r: (0.03 + 0.05 * Math.sqrt(fill)) * Math.min(1, fill * 3), blue: true, ring, px: parent.x, py: parent.y });
    reach = Math.max(reach, 0.52 + RING * (ring - 1) + RING * Math.min(1, fill * 2) + 0.1);
  }
  const core = 0.19 + 0.05 * Math.min(1, m / FREE) + 0.03 * Math.log1p(extra / FREE);
  return { moons, core, reach };
}

/**
 * One layer of the brain. `part` "ink" draws the core, the first six shelves,
 * their links and (with `cap`) the dashed edge of the free brain; "blue" draws
 * only the shelves past 100 and their links. `zoom` shrinks the world to fit.
 */
const brainField = (o: { m: number; spin: number; zoom: number; part: "ink" | "blue"; cap?: boolean }): Field => {
  const b = brain(o.m, o.spin);
  return (u, v, cols, rows) => {
    const S = Math.min(cols, rows) / 2;
    const px = ((u * cols - cols / 2) / S) / o.zoom, py = ((v * rows - rows / 2) / S) / o.zoom;
    const cell = 1 / (S * o.zoom); // one dither cell in world units
    const blue = o.part === "blue";
    // moons, front of everything
    for (const mo of b.moons) {
      if (mo.blue !== blue) continue;
      const dx = px - mo.x, dy = py - mo.y, d = Math.hypot(dx, dy);
      if (d <= mo.r) return d > mo.r - cell * 1.1 ? 0.97 : 0.18 + 0.7 * (1 - Math.max(0, -0.5 * dx / mo.r - 0.55 * dy / mo.r + 0.66 * Math.sqrt(1 - (d / mo.r) ** 2)));
    }
    if (blue) {
      if (Math.hypot(px, py) <= b.core) return 0;
      for (const mo of b.moons) if (!mo.blue && Math.hypot(px - mo.x, py - mo.y) <= mo.r) return 0;
    }
    // the core: a wire globe, shaded
    if (!blue) {
      const d = Math.hypot(px, py);
      if (d <= b.core) {
        if (d > b.core - cell * 1.1) return 0.97;
        const nx = px / b.core, ny = py / b.core, nz = Math.sqrt(1 - nx * nx - ny * ny);
        const lon = Math.atan2(nx, nz) + o.spin * 0.25, lat = Math.asin(Math.max(-1, Math.min(1, ny)));
        const band = (k: number) => Math.abs(((k * 4) / Math.PI % 1 + 1) % 1 - 0.5) > 0.44;
        const wire = band(lon) || band(lat);
        const lit = Math.max(0, -0.45 * nx - 0.55 * ny + 0.7 * nz);
        return wire && nz > 0.2 ? 0.85 : 0.04 + 0.32 * (1 - lit);
      }
    }
    // links, each shelf to what it hangs off
    for (const mo of b.moons) {
      if (mo.blue !== blue) continue;
      const ex = mo.x - mo.px, ey = mo.y - mo.py, len = Math.hypot(ex, ey);
      const qx = px - mo.px, qy = py - mo.py, t = (qx * ex + qy * ey) / (len * len);
      if (t <= 0 || t >= 1) continue;
      if (Math.abs(qx * ey - qy * ex) / len < cell * 0.6) return 0.5;
    }
    // the free brain's edge
    if (o.cap && !blue) {
      const d = Math.hypot(px, py);
      if (Math.abs(d - 0.84) < cell * 0.75 && Math.floor(((Math.atan2(py, px) + Math.PI) / Math.PI) * 36) % 2 === 0) return o.m >= FREE ? 0.97 : 0.5;
    }
    return 0;
  };
};

/** Milliseconds on screen: runs while `on`, pauses while off, never ends. */
function useTicker(on: boolean): number {
  const [t, setT] = useState(0);
  const acc = useRef(0);
  useEffect(() => {
    if (!on) return;
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      acc.current += now - last;
      last = now;
      setT(acc.current);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on]);
  return t;
}

const ART = "relative mx-auto aspect-square w-full max-w-[260px]";
const TAG = "text-center text-[13px] tabular-nums text-[#6b6a68]";

// free: the brain fills to 100 and stops at its edge
function FreeSide({ on, live, reduced }: { on: boolean; live: boolean; reduced: boolean }) {
  const t = useClock(on, FILL[1]);
  const spin = useTicker(live && !reduced) / 1000; // turns only while on screen
  const m = FREE * seg(t, FILL[0], FILL[1]);
  const field = useMemo(() => brainField({ m, spin, zoom: 1, part: "ink", cap: true }), [m, spin]);
  return (
    <div className="flex h-full flex-col gap-4 p-6 sm:p-8">
      <Legend color="#9a9893">free</Legend>
      <Big small n="100" unit="memories" />
      <p className="max-w-xs text-[15px] leading-relaxed text-[#6b6a68] md:min-h-[3.3em]">every board, every connector, every ai. no card.</p>
      <div className="my-2 flex flex-col gap-3">
        <div className={ART}>
          <Dither field={field} frame={`${m}|${spin}`} cell={CELL} color={INK} label="a brain filling its shelves up to 100 memories, then full" />
        </div>
        <p className={TAG}>{m >= FREE ? "100 of 100 \u00b7 full" : `${fmt(m)} of 100`}</p>
      </div>
      <div className={`${CARD} mt-auto`}>
        at 100, everything stays yours to read, edit and delete. adding more takes unlimited{SHOW_REFER ? ", or a friend" : ""}.
      </div>
    </div>
  );
}

// unlimited: the same brain fills, then keeps opening shelves in blue
function UnlimitedSide({ on, reduced }: { on: boolean; reduced: boolean }) {
  const t = useTicker(on && !reduced);
  const m = reduced ? FREE + 4 * PER_EXTRA : FREE * seg(t, FILL[0], FILL[1]) + Math.max(0, t - FILL[1]) / 1000 * PACE;
  const spin = t / 1000;
  // pull back smoothly as the brain outgrows the frame
  const zoomRef = useRef(1);
  const goal = Math.min(1, 0.94 / brain(m, spin).reach);
  zoomRef.current = reduced ? goal : zoomRef.current + (goal - zoomRef.current) * 0.06;
  const zoom = zoomRef.current;
  const ink = useMemo(() => brainField({ m, spin, zoom, part: "ink" }), [m, spin, zoom]);
  const blue = useMemo(() => brainField({ m, spin, zoom, part: "blue" }), [m, spin, zoom]);
  return (
    <div className="flex h-full flex-col gap-4 p-6 sm:p-8">
      <Legend color={ACCENT}>unlimited</Legend>
      <Big small n="$10" unit="a month" />
      <p className="max-w-xs text-[15px] leading-relaxed text-[#6b6a68] md:min-h-[3.3em]">no cap. your tools keep syncing and your brain keeps growing.</p>
      <div className="my-2 flex flex-col gap-3">
        <div className={ART}>
          <div className="absolute inset-0"><Dither field={ink} frame={`${m}|${spin}|${zoom}`} cell={CELL} color={INK} /></div>
          <div className="absolute inset-0">
            <Dither field={blue} frame={`${m}|${spin}|${zoom}`} cell={CELL} color={ACCENT} label="the same brain, still opening new shelves past 100 memories" />
          </div>
        </div>
        <p className={TAG}>{m > FREE ? <><span style={{ color: ACCENT }}>{fmt(m)}</span> and counting</> : `${fmt(m)} of 100`}</p>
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
