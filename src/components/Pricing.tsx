"use client";

// ─── Pricing ─────────────────────────────────────────────────────────────────
// Free up to 100 memories, $10 a month for unlimited: what the app bills and
// enforces today (a memory = a fact, a board row, or 280 characters of a note;
// at 100 everything stays readable, editable and deletable, nothing new can be
// added). Built in the how-it-works kit: one sans, big numbers with grey
// units, dithered art. Each side draws the same 10×10 grid of memories:
// free fills it and stops; unlimited fills it and keeps going, the new ones
// in blue, the grid scrolling up to make room. The small print matches the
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
const N = 10; // squares per row
const FILL = [300, 2700]; // ms: the first 100 land
const PACE = 6; // memories a second after that, on unlimited

const REFER_LIVE = false; // flip once refer-a-friend ships in the app
const SHOW_REFER = REFER_LIVE || process.env.NODE_ENV === "development";

/**
 * The grid of memories. `m` is how many have landed (fractional: the newest
 * square fades in); `scroll` moves the grid up in rows. `part` picks what this
 * layer draws: "base" = the first 100 (filled or empty) and the empty slots
 * after them, "more" = only filled squares past 100.
 */
const gridField = (o: { m: number; scroll: number; part: "base" | "more"; cap?: number }): Field =>
  (u, v, cols, rows) => {
    const x = u * cols, y = v * rows;
    const p = Math.min(cols, rows) / N;
    const gx = (x - (cols - N * p) / 2) / p;
    const gv = (y - (rows - N * p) / 2) / p;
    if (gx < 0 || gx >= N || gv < 0 || gv >= N) return 0;
    const gy = gv + o.scroll;
    const col = Math.floor(gx), row = Math.floor(gy);
    if (gx - col > 0.74 || gy - row > 0.74) return 0;
    const i = row * N + col;
    if (o.cap !== undefined && i >= o.cap) return 0;
    const fill = Math.min(1, Math.max(0, o.m - i));
    if (o.part === "more") return i >= FREE && fill > 0 ? 0.15 + 0.82 * fill : 0;
    if (i >= FREE) return fill > 0 ? 0 : 0.13;
    return fill > 0 ? 0.15 + 0.82 * fill : 0.13;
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

const ART = "relative mx-auto aspect-square w-full max-w-[220px]";
const TAG = "text-center text-[13px] tabular-nums text-[#6b6a68]";

// free: the grid fills to 100 and stops
function FreeSide({ on }: { on: boolean }) {
  const t = useClock(on, FILL[1]);
  const m = FREE * seg(t, FILL[0], FILL[1]);
  const field = useMemo(() => gridField({ m, scroll: 0, part: "base", cap: FREE }), [m]);
  return (
    <div className="flex h-full flex-col gap-4 p-6 sm:p-8">
      <Legend color="#9a9893">free</Legend>
      <Big small n="100" unit="memories" />
      <p className="max-w-xs text-[15px] leading-relaxed text-[#6b6a68] md:min-h-[3.3em]">every board, every connector, every ai. no card.</p>
      <div className="my-2 flex flex-col gap-3">
        <div className={ART}>
          <Dither field={field} frame={m} cell={CELL} color={INK} label="a grid of 100 memories, filled to the top" />
        </div>
        <p className={TAG}>{m >= FREE ? "100 of 100 \u00b7 full" : `${fmt(m)} of 100`}</p>
      </div>
      <div className={`${CARD} mt-auto`}>
        at 100, everything stays yours to read, edit and delete. adding more takes unlimited{SHOW_REFER ? ", or a friend" : ""}.
      </div>
    </div>
  );
}

// unlimited: the same grid fills, then keeps going in blue and scrolls up
function UnlimitedSide({ on, reduced }: { on: boolean; reduced: boolean }) {
  const t = useTicker(on && !reduced);
  const m = reduced ? FREE + 3 * N : FREE * seg(t, FILL[0], FILL[1]) + Math.max(0, t - FILL[1]) / 1000 * PACE;
  const scroll = Math.max(0, m / N - (N - 1));
  const base = useMemo(() => gridField({ m, scroll, part: "base" }), [m, scroll]);
  const more = useMemo(() => gridField({ m, scroll, part: "more" }), [m, scroll]);
  // once it scrolls, the top row fades out instead of being cut
  const mask = scroll > 0 ? "linear-gradient(to bottom, transparent, #000 16%)" : undefined;
  return (
    <div className="flex h-full flex-col gap-4 p-6 sm:p-8">
      <Legend color={ACCENT}>unlimited</Legend>
      <Big small n="$10" unit="a month" />
      <p className="max-w-xs text-[15px] leading-relaxed text-[#6b6a68] md:min-h-[3.3em]">no cap. your tools keep syncing and your brain keeps growing.</p>
      <div className="my-2 flex flex-col gap-3">
        <div className={ART} style={{ maskImage: mask, WebkitMaskImage: mask }}>
          <div className="absolute inset-0"><Dither field={base} frame={`${m}|${scroll}`} cell={CELL} color={INK} /></div>
          <div className="absolute inset-0">
            <Dither field={more} frame={`${m}|${scroll}`} cell={CELL} color={ACCENT} label="the same grid of memories, still filling past 100" />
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
            <div className="border-b border-black/[0.07] md:border-b-0 md:border-r"><FreeSide on={seen} /></div>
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
