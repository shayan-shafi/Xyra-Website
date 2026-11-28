"use client";

// ─── Pricing ─────────────────────────────────────────────────────────────────
// One plan: $10 a seat, a month. A seat is one person and their brain. The
// card is the price on the left and, on the right, what $10 is: xyra drinking
// its two coffees a month (CoffeeScene); the small print matches the terms page
// (billed monthly through Stripe, cancel any time, access to the end of the
// paid period). Sits between the reels and the last ask.

import { motion, useInView } from "framer-motion";
import { useRef } from "react";
import { track } from "@/lib/analytics";
import StartButton from "@/components/StartButton";
import { useSectionView } from "@/lib/useSectionView";
import CoffeeScene from "./CoffeeScene";

const MONO = "font-[family-name:var(--font-jetbrains)]";
const SERIF = "font-[family-name:var(--font-playfair)]";
const PROSE = "font-[family-name:var(--font-eb-garamond)]";

export default function Pricing() {
  const sectionRef = useSectionView<HTMLElement>("pricing");
  const cardRef = useRef<HTMLDivElement>(null);
  const seen = useInView(cardRef, { once: true, margin: "-80px" });

  return (
    <section id="pricing" ref={sectionRef} className="scroll-mt-16 px-6 sm:px-12 lg:px-20 py-24 md:py-32">
      <div className="mx-auto max-w-5xl">
        <h2 className={`${SERIF} text-5xl sm:text-6xl lg:text-7xl font-medium text-black tracking-tight leading-[1.05]`}>free to start.</h2>
        <p className={`${PROSE} mt-4 text-lg sm:text-xl text-black/60 max-w-md`}>your first 100 memories are free, for good. a memory is a fact, a board row, or 280 characters of a note.</p>

        <motion.div
          ref={cardRef}
          initial={{ opacity: 0, y: 30 }}
          animate={seen ? { opacity: 1, y: 0 } : { opacity: 0, y: 30 }}
          transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          className="mt-10 md:mt-14 grid overflow-hidden rounded-2xl border border-black/10 bg-white md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
          style={{ boxShadow: "0 24px 60px rgba(0,0,0,0.08)" }}
        >
          {/* the price */}
          <div className="flex flex-col justify-between gap-10 bg-black p-8 text-white sm:p-10">
            <div>
              <div className={`${MONO} text-[10px] uppercase tracking-[0.2em] text-white/50`}>xyra</div>
              <div className="mt-6 flex items-end gap-3">
                <span className={`${SERIF} text-[88px] sm:text-[104px] font-medium leading-[0.85] tracking-tight`}>$10</span>
                <span className={`${MONO} pb-2 text-xs leading-relaxed text-white/60`}>
                  unlimited
                  <br />a month
                </span>
              </div>
              <p className={`${PROSE} mt-6 text-lg leading-snug text-white/70`}>for when 100 isn&apos;t enough. free has every board, every connector and every ai; unlimited just keeps adding.</p>
            </div>
            <div>
              <StartButton
                from="pricing"
                location="pricing"
                className={`${MONO} inline-flex w-full items-center justify-center rounded-full bg-white px-6 py-3.5 text-xs tracking-wide text-black transition-colors hover:bg-white/85`}
              />
              <p className={`${MONO} mt-4 text-[10px] leading-relaxed text-white/45`}>
                billed monthly through stripe. cancel any time in settings: unlimited runs to the end of the month you paid for, then your brain stays free and all of it stays yours.
              </p>
            </div>
          </div>

          {/* what the $10 is: xyra and its two coffees */}
          <CoffeeScene />
        </motion.div>

        <p className={`${MONO} mt-5 text-[11px] text-black/40`}>
          got an invite from a friend? your free brain holds 150 memories instead of 100.
        </p>
      </div>
    </section>
  );
}
