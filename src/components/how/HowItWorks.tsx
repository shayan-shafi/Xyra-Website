"use client";

// ─── HowItWorks ──────────────────────────────────────────────────────────────
// Under the logo rows: how xyra works, then why it's better. Four steps on the
// left drive one live stage on the right (connect an ai → say one line → the
// brain fills → another ai already knows you); it plays on its own while it's
// on screen and any step can be clicked. Under it, three proofs set as big
// numbers with dithered pictures. First section in the new look: one sans
// (Schibsted Grotesk), big numbers with grey units, the dither as the one
// texture. The brain shown is the hero's made-up UT junior, never real data.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useInView } from "framer-motion";
import { track } from "@/lib/analytics";
import StartButton from "@/components/StartButton";
import { useSectionView } from "@/lib/useSectionView";
import { AgentMark, AGENT_NAMES, type AgentName } from "../hero/stickers";
import { MEMORY_COUNT } from "../hero/heroWorld";
import Dither from "./Dither";

const SANS = "font-[family-name:var(--font-schibsted)]";
const INK = "#141414";
const EASE = [0.22, 1, 0.36, 1] as const;

const ASK = "send everything you know about me to xyra.";

type StepId = "connect" | "ask" | "fill" | "every";
const STEPS: { id: StepId; title: string; body: string; ms: number }[] = [
  { id: "connect", title: "connect your ai", body: "one click in settings. claude, chatgpt, gemini, perplexity, grok and muse all connect the same way.", ms: 3800 },
  { id: "ask", title: "say one line", body: "tell it to send everything it knows about you to xyra. that's the whole import.", ms: 5400 },
  { id: "fill", title: "watch your brain fill", body: "every memory lands on a shelf, tagged with the ai it came from. read, edit or delete any of it.", ms: 5600 },
  { id: "every", title: "every ai knows you", body: "open gemini, or any ai you connect, and it reads the same brain. no more intros.", ms: 6400 },
];

const NAMES: Record<AgentName, string> = {
  claude: "claude", chatgpt: "chatgpt", gemini: "gemini", perplexity: "perplexity", grok: "grok", muse: "muse",
};

// what the import drops in: the hero's demo brain, all of it from claude this time
const ARRIVALS: [text: string, shelf: string][] = [
  ["junior at UT, wants a product role after graduation", "career"],
  ["lifts at 6pm, push / pull / legs", "routines"],
  ["allergic to peanuts, carries an epipen", "allergies"],
  ["building a budgeting app on weekends", "side project"],
  ["prefers short, direct answers", "preferences"],
  ["recruiting season opens in january", "career"],
];

const still = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Counts 1..n through the given moments (ms after mount); everything at once when motion is reduced. */
function useBeats(times: number[]): number {
  const [n, setN] = useState(0);
  const key = times.join(",");
  useEffect(() => {
    if (still()) { setN(times.length); return; }
    const t = times.map((ms, i) => window.setTimeout(() => setN(i + 1), ms));
    return () => t.forEach(window.clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return n;
}

/** 0 → 1 over `ms` once `on`, eased out. */
function useProgress(on: boolean, ms: number, delay = 0): number {
  const [p, setP] = useState(0);
  useEffect(() => {
    if (!on) return;
    if (still()) { setP(1); return; }
    let raf = 0;
    const start = performance.now() + delay;
    const tick = (now: number) => {
      const k = Math.min(1, Math.max(0, (now - start) / ms));
      setP(1 - Math.pow(1 - k, 3));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [on, ms, delay]);
  return p;
}

function Typed({ text, on, speed = 28 }: { text: string; on: boolean; speed?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    if (still()) { setN(text.length); return; }
    const t = window.setInterval(() => setN((k) => { if (k >= text.length) { window.clearInterval(t); return k; } return k + 1; }), speed);
    return () => window.clearInterval(t);
  }, [on, text, speed]);
  return (
    <span className="relative inline-block">
      <span className="invisible">{text}</span>
      <span className="absolute inset-0" aria-hidden>{text.slice(0, n)}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

/** A filling bar in dither: solid behind the edge, a soft dithered falloff ahead of it. */
const barField = (p: number) => (u: number, v: number) => {
  const body = 0.98 - 0.42 * v;
  if (u <= p - 0.06) return body;
  if (u <= p) return body * (0.55 + 0.45 * ((p - u) / 0.06));
  const d = (u - p) / 0.1;
  return d < 1 ? 0.3 * (1 - d) : 0.05;
};

// ── the stage's four scenes ──────────────────────────────────────────────────

function ConnectScene() {
  const beat = useBeats([900]);
  return (
    <div className="flex h-full flex-col">
      <div className="text-[15px] text-[#6b6a68]">settings · connected ais</div>
      <ul className="mt-5 divide-y divide-black/[0.07] border-y border-black/[0.07]">
        {AGENT_NAMES.map((a) => {
          const on = a === "claude" && beat >= 1;
          return (
            <li key={a} className="flex h-[52px] items-center gap-3.5">
              <AgentMark name={a} size={20} />
              <span className="text-[17px] text-[#141414]">{NAMES[a]}</span>
              <span
                className={`ml-auto inline-flex h-8 items-center rounded-full px-3.5 text-[14px] transition-colors duration-500 ${
                  on ? "bg-[#141414] text-white" : "border border-black/12 text-[#6b6a68]"
                }`}
              >
                {on ? "connected" : "connect"}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function AskScene() {
  const beat = useBeats([200, 1900, 3400]);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 text-[15px] text-[#6b6a68]"><AgentMark name="claude" size={16} />claude</div>
      <div className="mt-auto flex flex-col gap-4 pb-2">
        <div className={`max-w-[85%] self-end rounded-[22px] rounded-br-md bg-[#141414] px-5 py-3.5 text-[19px] leading-snug text-white transition-opacity duration-300 ${beat >= 1 ? "opacity-100" : "opacity-0"}`}>
          <Typed text={ASK} on={beat >= 1} />
        </div>
        <div className={`flex items-center gap-2.5 text-[15px] text-[#6b6a68] transition-opacity duration-300 ${beat >= 2 ? "opacity-100" : "opacity-0"}`}>
          <span className={`h-2 w-2 rounded-full ${beat >= 3 ? "bg-[#141414]" : "animate-pulse bg-black/30"}`} />
          xyra · import memories
        </div>
        <div className={`max-w-[85%] self-start rounded-[22px] rounded-bl-md border border-black/[0.08] bg-[#f6f5f2] px-5 py-3.5 text-[19px] leading-snug text-[#141414] transition-opacity duration-500 ${beat >= 3 ? "opacity-100" : "opacity-0"}`}>
          done. {MEMORY_COUNT} memories are in your xyra brain.
        </div>
      </div>
    </div>
  );
}

function FillScene() {
  const p = useProgress(true, 3600, 150);
  const shown = useBeats(ARRIVALS.map((_, i) => 300 + i * 520));
  const field = useMemo(() => barField(p), [p]);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-baseline gap-3">
        <span className="text-[72px] font-medium leading-[0.9] tracking-[-0.045em] text-[#141414] tabular-nums sm:text-[88px]">
          {Math.round(MEMORY_COUNT * p)}
        </span>
        <span className="text-[28px] font-medium tracking-[-0.02em] text-[#8e8c88] sm:text-[34px]">memories</span>
      </div>
      <div className="mt-5 h-[30px] w-full">
        <Dither field={field} frame={p} cell={3} label={`${Math.round(MEMORY_COUNT * p)} of ${MEMORY_COUNT} memories imported`} />
      </div>
      <ul className="mt-6 flex flex-col">
        {ARRIVALS.map(([text, shelf], i) => (
          <li
            key={text}
            className={`flex items-center gap-3 border-b border-black/[0.07] py-2.5 transition-all duration-500 ${i < shown ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"}`}
          >
            <span className="min-w-0 flex-1 truncate text-[16px] text-[#141414]">{text}</span>
            <span className="hidden shrink-0 text-[14px] text-[#6b6a68] sm:inline">{shelf}</span>
            <span className="flex shrink-0 items-center gap-1.5 text-[14px] text-[#6b6a68]"><AgentMark name="claude" size={13} />via claude</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EveryScene() {
  const beat = useBeats([200, 1500, 3600]);
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 text-[15px] text-[#6b6a68]"><AgentMark name="gemini" size={16} />gemini · a different ai</div>
      <div className="mt-auto flex flex-col gap-4 pb-2">
        <div className={`self-end rounded-[22px] rounded-br-md bg-[#141414] px-5 py-3.5 text-[19px] leading-snug text-white transition-opacity duration-300 ${beat >= 1 ? "opacity-100" : "opacity-0"}`}>
          <Typed text="what do you know about me?" on={beat >= 1} />
        </div>
        <div className={`max-w-[92%] self-start rounded-[22px] rounded-bl-md border border-black/[0.08] bg-[#f6f5f2] px-5 py-4 text-[19px] leading-snug text-[#141414] transition-opacity duration-500 ${beat >= 2 ? "opacity-100" : "opacity-0"}`}>
          you&apos;re a junior at UT going for product roles. you lift push / pull / legs at 6pm, and you&apos;re allergic to peanuts, so i&apos;ll keep that in mind.
        </div>
        <div className={`flex flex-wrap items-center gap-2 transition-opacity duration-500 ${beat >= 3 ? "opacity-100" : "opacity-0"}`}>
          <span className="text-[14px] text-[#6b6a68]">read from your xyra brain:</span>
          {["career", "routines", "allergies"].map((s) => (
            <span key={s} className="rounded-full border border-black/10 bg-white px-2.5 py-1 text-[13px] text-[#141414]">{s}</span>
          ))}
        </div>
      </div>
    </div>
  );
}

const SCENES: Record<StepId, () => React.JSX.Element> = { connect: ConnectScene, ask: AskScene, fill: FillScene, every: EveryScene };

// ── the proofs under the stage ───────────────────────────────────────────────

function Big({ n, unit }: { n: string; unit: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-[64px] font-medium leading-[0.9] tracking-[-0.045em] text-[#141414] tabular-nums lg:text-[76px]">{n}</span>
      <span className="text-[26px] font-medium tracking-[-0.02em] text-[#8e8c88] lg:text-[30px]">{unit}</span>
    </div>
  );
}

/** One intro as a dithered column, rising from the bottom as `v` goes 0 → 1. */
const stackField = (v: number) => (_u: number, w: number) => (1 - w <= v ? 0.14 + 0.36 * w : 0.02);
const brainField = (v: number) => (_u: number, w: number) => (1 - w <= v ? 0.99 - 0.3 * w : 0);

/** Six intros (one per ai, dithered grey) against one brain (solid ink) that all six read. */
function IntrosPicture({ on }: { on: boolean }) {
  const grow = useProgress(on, 1600, 200);
  const one = useProgress(on, 900, 1500);
  return (
    <div className="grid grid-cols-[1fr_auto] items-end gap-6 sm:gap-10">
      <div>
        <div className="flex h-[120px] items-end gap-2 sm:gap-3">
          {AGENT_NAMES.map((a, i) => {
            const h = Math.max(0, Math.min(1, grow * 6 - i));
            return (
              <div key={a} className="flex h-full flex-1 flex-col justify-end">
                <div className="h-full w-full"><Dither field={stackField(h)} frame={h} cell={3} color={INK} /></div>
              </div>
            );
          })}
        </div>
        <div className="mt-2.5 flex gap-2 sm:gap-3">
          {AGENT_NAMES.map((a) => <div key={a} className="flex flex-1 justify-center"><AgentMark name={a} size={15} /></div>)}
        </div>
        <div className="mt-3 text-[14px] text-[#6b6a68]">without xyra: you introduce yourself six times</div>
      </div>
      <div className="w-[72px] sm:w-[92px]">
        <div className="flex h-[120px] items-end">
          <div className="h-full w-full"><Dither field={brainField(one)} frame={one} cell={3} /></div>
        </div>
        <div className="mt-2.5 text-center text-[15px] font-medium text-[#141414]">xyra</div>
        <div className="mt-3 text-[14px] leading-snug text-[#6b6a68] sm:whitespace-nowrap">with xyra: once</div>
      </div>
    </div>
  );
}

function ImportPicture({ on }: { on: boolean }) {
  const p = useProgress(on, 2200, 300);
  const field = useMemo(() => barField(p), [p]);
  return (
    <div>
      <div className="rounded-[18px] rounded-br-md bg-[#141414] px-4 py-3 text-[15px] leading-snug text-white">{ASK}</div>
      <div className="mt-5 h-[22px] w-full"><Dither field={field} frame={p} cell={2} /></div>
      <div className="mt-2.5 flex justify-between text-[14px] text-[#6b6a68]">
        <span>importing from claude</span>
        <span className="tabular-nums text-[#141414]">{Math.round(MEMORY_COUNT * p)}</span>
      </div>
    </div>
  );
}

/** The free brain as a 10 × 10 grid of memories, filling in. */
function FreePicture({ on }: { on: boolean }) {
  const p = useProgress(on, 2000, 500);
  const filled = Math.round(100 * p);
  const field = useCallback((u: number, v: number) => {
    const col = Math.min(9, Math.floor(u * 10)), row = Math.min(9, Math.floor(v * 10));
    const inCell = (u * 10) % 1 < 0.72 && (v * 10) % 1 < 0.72;
    if (!inCell) return 0;
    return row * 10 + col < filled ? 1 : 0.12;
  }, [filled]);
  return (
    <div className="aspect-square w-full max-w-[164px]">
      <Dither field={field} frame={filled} cell={2} label={`${filled} of 100 free memories`} />
    </div>
  );
}

function Proof({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`flex flex-col gap-6 p-7 sm:p-9 ${className}`}>{children}</div>;
}

// ── the section ──────────────────────────────────────────────────────────────

export default function HowItWorks() {
  const sectionRef = useSectionView<HTMLElement>("how");
  const stageRef = useRef<HTMLDivElement>(null);
  const proofRef = useRef<HTMLDivElement>(null);
  const stageSeen = useInView(stageRef, { margin: "-15% 0px -15% 0px" });
  const proofSeen = useInView(proofRef, { once: true, margin: "-80px" });
  const [active, setActive] = useState(0);
  const [round, setRound] = useState(0);
  const [reduced, setReduced] = useState(false);

  useEffect(() => setReduced(still()), []);

  // play through the steps while the stage is on screen
  useEffect(() => {
    if (!stageSeen || reduced) return;
    const t = window.setTimeout(() => {
      setActive((i) => (i + 1) % STEPS.length);
      setRound((r) => r + 1);
    }, STEPS[active].ms);
    return () => window.clearTimeout(t);
  }, [active, round, stageSeen, reduced]);

  const pick = (i: number) => {
    setActive(i);
    setRound((r) => r + 1);
    track("how_step", { step: STEPS[i].id });
  };

  const step = STEPS[active];
  const Scene = SCENES[step.id];

  return (
    <section id="how" ref={sectionRef} className={`${SANS} scroll-mt-16 px-6 py-24 sm:px-12 md:py-32 lg:px-20`}>
      <div className="mx-auto max-w-6xl">
        <h2 className="max-w-3xl text-[38px] font-medium leading-[1.02] tracking-[-0.035em] text-[#141414] sm:text-[56px] lg:text-[68px]" style={{ textWrap: "balance" }}>
          say it once. <br />every ai knows you.
        </h2>
        <p className="mt-5 max-w-xl text-[18px] leading-relaxed text-[#6b6a68] sm:text-[20px]">
          connect the ai you already use, say one line to it, and your brain fills. then every other ai reads the same brain.
        </p>

        {/* steps + live stage */}
        <div className="mt-12 grid gap-8 md:mt-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
          <ol className="order-2 flex flex-col lg:order-1">
            {STEPS.map((s, i) => {
              const on = i === active;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => pick(i)}
                    aria-current={on ? "step" : undefined}
                    className="group relative w-full py-5 pl-7 text-left"
                  >
                    <span className="absolute left-0 top-0 h-full w-[2px] bg-black/[0.08]" />
                    {on && (
                      <span
                        key={`${s.id}-${round}`}
                        className="absolute left-0 top-0 w-[2px] bg-[#141414]"
                        style={{ height: reduced ? "100%" : undefined, animation: reduced || !stageSeen ? undefined : `how-fill ${s.ms}ms linear forwards` }}
                      />
                    )}
                    <span className={`flex items-baseline gap-3 text-[22px] font-medium tracking-[-0.02em] transition-colors duration-300 sm:text-[24px] ${on ? "text-[#141414]" : "text-[#8e8c88] group-hover:text-[#141414]"}`}>
                      <span className="tabular-nums">{i + 1}</span>
                      {s.title}
                    </span>
                    <span
                      className={`grid transition-[grid-template-rows,opacity] duration-500 ${on ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}
                    >
                      <span className="overflow-hidden">
                        <span className="block pt-2 pl-[26px] text-[16px] leading-relaxed text-[#6b6a68] sm:text-[17px]">{s.body}</span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>

          <div ref={stageRef} className="order-1 lg:order-2">
            <div className="relative h-[460px] overflow-hidden rounded-[28px] border border-black/[0.08] bg-white p-7 sm:h-[520px] sm:p-10" style={{ boxShadow: "0 1px 2px rgba(0,0,0,0.04), 0 24px 48px -24px rgba(0,0,0,0.12)" }}>
              <AnimatePresence mode="wait">
                <motion.div
                  key={`${step.id}-${round}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.45, ease: EASE }}
                  className="h-full"
                >
                  <Scene />
                </motion.div>
              </AnimatePresence>
              <span className="absolute bottom-4 right-6 text-[13px] text-[#8e8c88]">example brain</span>
            </div>
          </div>
        </div>

        {/* why it's better */}
        <div
          ref={proofRef}
          className="mt-16 grid overflow-hidden rounded-[28px] border border-black/[0.08] bg-white md:mt-24 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,1fr)]"
        >
          <Proof className="border-b border-black/[0.07] lg:border-b-0 lg:border-r">
            <Big n="6×" unit="fewer intros" />
            <p className="max-w-md text-[17px] leading-relaxed text-[#6b6a68]">tell xyra once, and claude, chatgpt, gemini, perplexity, grok and muse all start from what you said.</p>
            <div className="mt-auto pt-2"><IntrosPicture on={proofSeen} /></div>
          </Proof>
          <Proof className="border-b border-black/[0.07] lg:border-b-0 lg:border-r">
            <Big n="1" unit="line" />
            <p className="text-[17px] leading-relaxed text-[#6b6a68]">is the whole import. everything your ai knows about you lands in your brain.</p>
            <div className="mt-auto pt-2"><ImportPicture on={proofSeen} /></div>
          </Proof>
          <Proof>
            <Big n="100" unit="free" />
            <p className="text-[17px] leading-relaxed text-[#6b6a68]">memories to start, no card. every one stays readable, editable and yours.</p>
            <div className="mt-auto pt-2"><FreePicture on={proofSeen} /></div>
          </Proof>
        </div>

        <div className="mt-10 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-5">
          <StartButton
            from="how"
            location="how_it_works"
            className="inline-flex items-center rounded-full bg-[#141414] px-7 py-3.5 text-[16px] font-medium text-white transition-colors hover:bg-black/80"
          />
          <span className="text-[15px] text-[#6b6a68]">free for your first 100 memories. no card.</span>
        </div>
      </div>

      <style>{`@keyframes how-fill { from { height: 0% } to { height: 100% } }`}</style>
    </section>
  );
}
