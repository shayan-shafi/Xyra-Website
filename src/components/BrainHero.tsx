"use client";

// ─── BrainHero ───────────────────────────────────────────────────────────────
// The top of the page, in the how-it-works look (one sans, big type, grey
// prose; 2026-12-03, from the X ad page's layout Shayan liked): the line and
// the ways in on the left (start your brain on the web app, the phone
// companion, the price), who reads the brain under them, and on the right the
// laptop running the web app's scripted loop (hero/LaptopShowcase `bare`: the
// animation only, no step captions). On a phone the laptop drops under the text.
// (The old centred wordmark + laptop-with-captions layout is in git history;
// hero/BrainWorld3D and BrainFile stay on disk.)

import { useRef } from "react";
import { motion, useInView } from "framer-motion";
import { track } from "@/lib/analytics";
import { SIGN_IN_URL } from "@/lib/site";
import StartButton from "@/components/StartButton";
import { useSectionView } from "@/lib/useSectionView";
import LaptopShowcase from "./hero/LaptopShowcase";
import { READERS, AgentMark } from "./hero/stickers";

const SANS = "font-[family-name:var(--font-schibsted)]";
const MUTED = "text-[#6b6a68]";
const EASE = [0.22, 1, 0.36, 1] as const;

function Nav() {
  return (
    // no wordmark here: the big one heads the left column
    <div className="relative z-[70] mx-auto flex h-16 w-full max-w-[1400px] items-center justify-end px-6 sm:px-10">
      <div className="flex items-center gap-6 text-[15px]">
        <a
          href="/whats-new"
          onClick={() => track("cta_click", { cta_location: "hero_nav", button_label: "whats_new" })}
          className={`hidden sm:inline ${MUTED} transition-colors hover:text-[#141414]`}
        >
          what&apos;s new
        </a>
        <a
          href="/docs"
          onClick={() => track("cta_click", { cta_location: "hero_nav", button_label: "docs" })}
          className={`hidden sm:inline ${MUTED} transition-colors hover:text-[#141414]`}
        >
          docs
        </a>
        <a
          href="#pricing"
          onClick={() => track("cta_click", { cta_location: "hero_nav", button_label: "pricing" })}
          className={`${MUTED} transition-colors hover:text-[#141414]`}
        >
          pricing
        </a>
        <a
          href={SIGN_IN_URL}
          onClick={() => track("cta_click", { cta_location: "hero_nav", button_label: "sign in" })}
          className={`hidden sm:inline ${MUTED} transition-colors hover:text-[#141414]`}
        >
          sign in
        </a>
        <StartButton
          from="nav"
          location="hero_nav"
          className="text-[#141414] underline decoration-black/30 underline-offset-4 transition-all hover:decoration-black"
        />
      </div>
    </div>
  );
}

const rise = (delay: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.7, delay, ease: EASE },
});

export default function BrainHero() {
  const sectionRef = useSectionView<HTMLElement>("brain_hero");
  const laptopRef = useRef<HTMLDivElement>(null);
  const near = useInView(laptopRef, { margin: "200px" });

  return (
    <section ref={sectionRef} id="waitlist" className={`${SANS} relative w-full overflow-x-clip text-[#141414]`}>
      <Nav />

      <div className="mx-auto grid w-full max-w-[1400px] items-center gap-12 px-6 pt-2 pb-16 sm:px-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14 lg:pt-2 lg:pb-16">
        {/* the line, the ways in */}
        <div>
          {/* who backs it */}
          <motion.a
            {...rise(0)}
            href="https://notyet.vc"
            target="_blank"
            rel="noopener noreferrer"
            className="mb-4 inline-flex items-center gap-2 rounded-full border border-black/10 bg-white/70 py-1.5 pl-3 pr-3.5 text-[14px] transition-colors hover:border-black/30"
          >
            <span className="text-[#8e8c88]">backed by</span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/logos/not-yet-ventures.png" alt="" width={18} height={18} className="h-[18px] w-[18px]" />
            not yet ventures
          </motion.a>
          {/* the wordmark, big like the original hero */}
          <motion.div
            {...rise(0)}
            className="font-[family-name:var(--font-playfair)] text-[64px] font-medium leading-none tracking-tight text-[#141414] sm:text-[84px] lg:text-[96px]"
          >
            xyra
          </motion.div>
          <motion.div {...rise(0.04)} className="mt-6 flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-[#141414] px-2.5 py-1 text-[12px] font-medium uppercase tracking-[0.12em] text-white">open beta</span>
            <span className={`text-[15px] ${MUTED}`}>shared icloud storage, but for ai</span>
          </motion.div>
          <motion.h1
            {...rise(0.08)}
            className="mt-4 text-[44px] font-medium leading-[1.0] tracking-[-0.04em] sm:text-[60px] lg:text-[68px] xl:text-[76px]"
            style={{ textWrap: "balance" }}
          >
            one memory every ai you use can read.
          </motion.h1>
          <motion.p {...rise(0.16)} className={`mt-5 max-w-md text-[18px] leading-relaxed sm:text-[20px] ${MUTED}`}>
            tell chatgpt once. claude, gemini and whatever comes out next already know you.
          </motion.p>

          <motion.div {...rise(0.24)} className="mt-8 flex flex-wrap items-center gap-2.5 sm:gap-3">
            <StartButton
              from="hero"
              location="brain_hero"
              className="inline-flex items-center justify-center rounded-full bg-[#141414] px-[18px] py-3.5 text-[15px] sm:px-8 sm:py-4 sm:text-[16px] font-medium text-white transition-colors hover:bg-black/80"
            />
            <a
              href="#phone"
              onClick={() => track("cta_click", { cta_location: "brain_hero", button_label: "phone companion" })}
              className="inline-flex items-center justify-center rounded-full border border-black/15 bg-white/70 px-[18px] py-3.5 text-[15px] sm:px-7 sm:py-4 sm:text-[16px] font-medium text-[#141414] transition-colors hover:border-black/40"
            >
              phone companion
            </a>
          </motion.div>
          <motion.p {...rise(0.28)} className={`mt-4 text-[15px] ${MUTED}`}>free up to 100 memories. no card.</motion.p>

          {/* who reads the brain */}
          <motion.div {...rise(0.32)} className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px]">
            <span className="text-[#8e8c88]">read by</span>
            {READERS.map((r) => (
              <span key={r.name} className="flex items-center gap-1.5">{r.mark && <AgentMark name={r.mark} />}{r.name}</span>
            ))}
            {/* any other mcp agent connects with a token (Settings → agents → connect an agent) */}
            <span className="text-[#8e8c88]">+ more</span>
          </motion.div>
        </div>

        {/* the laptop, the animation on its own */}
        <motion.div
          ref={laptopRef}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.9, delay: 0.3, ease: EASE }}
          className="relative mx-auto w-full max-w-[900px] px-[4%] lg:px-0 lg:pl-[3%]"
        >
          <LaptopShowcase active={near} bare />
        </motion.div>
      </div>
    </section>
  );
}
