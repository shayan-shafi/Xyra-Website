"use client";

// ─── /x · the X ad landing ───────────────────────────────────────────────────
// Says the ad's line back, shows it working, and asks for one thing. Built in
// the how-it-works kit (one sans, big numbers with grey units, the dither as
// the one texture, white cards on the canvas) so it reads as the same product
// as the home page.
//
//   hero   — the line + the ask (phone: the "email me the link" form inline,
//            laptop: one button to app sign-up), and beside/under it one live
//            card: the same question asked to claude, chatgpt and gemini, each
//            reading the same xyra brain and giving the same answer.
//   proof  — the home page's measured stats (how/HowItWorks STATS), never new
//            numbers.
//   steps  — three steps, then the price and the ask again.
//
// Every event uses cta_location "x_landing" so the funnel can tell this page
// from the home page. The demo is the hero's made-up UT junior, labelled
// "example brain", never a real user's data.

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useInView } from "framer-motion";
import { HandoffForm, isPhone, signUpHref } from "@/components/StartButton";
import { openPrivacySettings } from "@/components/AnalyticsProvider";
import Dither from "@/components/how/Dither";
import { ACCENT, Big, STATS, Stat, seg, still, useClock } from "@/components/how/HowItWorks";
import { AgentMark, type AgentName } from "@/components/hero/stickers";
import { track } from "@/lib/analytics";
import { signUpUrl } from "@/lib/site";
import { useSectionView } from "@/lib/useSectionView";

const SANS = "font-[family-name:var(--font-schibsted)]";
const FROM = "x";
const WHERE = "x_landing";
const MUTED = "text-[#6b6a68]";
const CARD_SHADOW = { boxShadow: "0 1px 2px rgba(0,0,0,0.04), 0 24px 48px -24px rgba(0,0,0,0.12)" };

// ── the live card: one question, three ais, one brain ───────────────────────

const QUESTION = "what should i focus on this week?";
const READ_PATH = "/work/side-project.md";
const ASKS: { ai: AgentName; name: string; answer: string }[] = [
  { ai: "claude", name: "claude", answer: "receipt scanning for your budgeting app. it ships before demo day. and your econ 341 problem set is due friday." },
  { ai: "chatgpt", name: "chatgpt", answer: "two things: finish receipt scanning before demo day, then the econ 341 problem set due friday." },
  { ai: "gemini", name: "gemini", answer: "receipt scanning, since demo day is close. econ 341's problem set is due friday, and coffee with sam from stripe is thursday at 3." },
];
const TURN_MS = 6200;
const T_TYPE = [150, 1250], T_READ = [1450, 2350], T_ANSWER = 2450;

/** A filling bar in dither: solid behind the edge, a soft falloff ahead of it. */
const barField = (p: number) => (u: number, v: number) => {
  const body = 0.98 - 0.42 * v;
  if (u <= p - 0.06) return body;
  if (u <= p) return body * (0.55 + 0.45 * ((p - u) / 0.06));
  const d = (u - p) / 0.1;
  return d < 1 ? 0.3 * (1 - d) : 0.05;
};

function Turn({ ask, on }: { ask: (typeof ASKS)[number]; on: boolean }) {
  const t = useClock(on, TURN_MS);
  const typed = Math.round(QUESTION.length * Math.min(1, Math.max(0, (t - T_TYPE[0]) / (T_TYPE[1] - T_TYPE[0]))));
  const read = seg(t, T_READ[0], T_READ[1]);
  const field = useMemo(() => barField(read), [read]);
  const answered = t >= T_ANSWER;

  return (
    <div className="flex h-full flex-col justify-end gap-4">
      {/* you */}
      <div className="max-w-[88%] self-end rounded-[22px] rounded-br-md bg-[#141414] px-5 py-3.5 text-[16px] leading-snug text-white sm:text-[18px]">
        <span className="relative inline-block">
          <span className="invisible">{QUESTION}</span>
          <span className="absolute inset-0" aria-hidden>{QUESTION.slice(0, typed)}</span>
          <span className="sr-only">{QUESTION}</span>
        </span>
      </div>

      {/* the ai reads xyra */}
      <div className={`flex flex-col gap-2 transition-opacity duration-300 ${t >= T_READ[0] ? "opacity-100" : "opacity-0"}`}>
        <div className="flex items-center gap-2.5 text-[14px] text-[#141414]">
          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: read >= 1 ? ACCENT : "#c4c2bd" }} />
          reads xyra
          <span className="ml-auto truncate text-[13px] text-[#8e8c88]" style={{ fontFamily: "ui-monospace, 'SF Mono', Menlo, monospace" }}>{READ_PATH}</span>
        </div>
        <div className="h-[8px] w-full">
          <Dither field={field} frame={read} cell={2} color={ACCENT} />
        </div>
      </div>

      {/* the answer */}
      <div
        className={`max-w-[92%] self-start rounded-[22px] rounded-bl-md border border-black/[0.08] bg-[#f6f5f2] px-5 py-3.5 text-[16px] leading-snug text-[#141414] transition-all duration-500 sm:text-[18px] ${
          answered ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"
        }`}
      >
        <span className="mb-1.5 flex items-center gap-2 text-[13px] text-[#6b6a68]"><AgentMark name={ask.ai} size={14} />{ask.name}</span>
        {ask.answer}
      </div>
    </div>
  );
}

function SameBrainCard() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { margin: "-10% 0px -10% 0px" });
  const [i, setI] = useState(0);
  const [round, setRound] = useState(0);
  const [reduced, setReduced] = useState(false);
  useEffect(() => setReduced(still()), []);

  // hand the question to the next ai while the card is on screen
  useEffect(() => {
    if (!seen || reduced) return;
    const t = window.setTimeout(() => {
      setI((k) => (k + 1) % ASKS.length);
      setRound((r) => r + 1);
    }, TURN_MS);
    return () => window.clearTimeout(t);
  }, [i, round, seen, reduced]);

  const pick = (k: number) => {
    setI(k);
    setRound((r) => r + 1);
    track("x_landing_ai", { ai: ASKS[k].ai });
  };

  return (
    <div ref={ref} className="relative flex h-[540px] flex-col overflow-hidden rounded-[28px] border border-black/[0.08] bg-white p-6 sm:h-[480px] sm:p-8" style={CARD_SHADOW}>
      <div className="flex items-center gap-2">
        {ASKS.map((a, k) => {
          const on = k === i;
          return (
            <button
              key={a.ai}
              type="button"
              onClick={() => pick(k)}
              aria-pressed={on}
              className={`relative inline-flex h-9 items-center gap-2 overflow-hidden rounded-full px-3.5 text-[14px] transition-colors duration-300 ${
                on ? "bg-[#141414] text-white" : "border border-black/10 text-[#6b6a68] hover:text-[#141414]"
              }`}
            >
              <span className={`flex ${on ? "rounded-full bg-white p-[2px]" : ""}`}><AgentMark name={a.ai} size={on ? 12 : 14} /></span>
              {a.name}
              {/* how long until the next ai takes the question */}
              {on && !reduced && seen && (
                <span
                  key={round}
                  aria-hidden
                  className="absolute bottom-0 left-0 h-[2px] bg-white/50"
                  style={{ animation: `x-turn ${TURN_MS}ms linear forwards` }}
                />
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-[15px] text-[#6b6a68]">same question, any ai. one brain.</p>

      <div className="mt-2 min-h-0 flex-1 pb-6">
        {/* after the first hand-off a turn plays out even off screen, so the card is never caught empty */}
        <Turn key={`${i}-${round}`} ask={ASKS[i]} on={seen || round > 0} />
      </div>
      <span className="absolute bottom-4 right-6 text-[13px] text-[#8e8c88]">example brain</span>
      <style>{`@keyframes x-turn { from { width: 0% } to { width: 100% } }`}</style>
    </div>
  );
}

// ── the ask ─────────────────────────────────────────────────────────────────

function StartLink({ label = "start your brain", where }: { label?: string; where: string }) {
  return (
    <a
      href={signUpUrl(FROM)}
      onClick={(e) => {
        track("cta_click", { cta_location: WHERE, button_label: label, destination: "app_signup", spot: where });
        e.currentTarget.href = signUpHref(FROM);
      }}
      className="inline-flex items-center justify-center rounded-full bg-[#141414] px-8 py-4 text-[16px] font-medium text-white transition-colors hover:bg-black/80"
    >
      {label}
    </a>
  );
}

const READS: AgentName[] = ["claude", "chatgpt", "gemini", "perplexity", "grok"];

const STEPS = [
  { title: "connect your ai", body: "one click in settings. claude, chatgpt and gemini connect the same way." },
  { title: "say one line", body: "tell it to send everything it knows about you to xyra. that's the whole import." },
  { title: "every ai knows you", body: "any ai you connect reads the same brain. switch whenever you want." },
];

export default function XLanding() {
  // Most X clicks are phones, so the phone form renders first; laptops swap to the button on mount.
  const [phone, setPhone] = useState(true);
  // ?phone previews the phone version on a laptop
  useEffect(() => setPhone(isPhone() || new URLSearchParams(window.location.search).has("phone")), []);
  const heroRef = useSectionView<HTMLElement>(WHERE);
  const proofRef = useRef<HTMLDivElement>(null);
  const proofSeen = useInView(proofRef, { once: true, margin: "-80px" });

  return (
    <div className={`xyra-canvas ${SANS} flex min-h-[100dvh] flex-col text-[#141414]`}>
      <header className="mx-auto flex w-full max-w-6xl items-center gap-2 px-6 pt-6 sm:px-10">
        <Image src="/assets/xyra-logo-square.png" alt="" width={32} height={32} className="h-6 w-6" priority />
        <span className="font-[family-name:var(--font-playfair)] text-xl font-semibold">xyra</span>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 sm:px-10">
        {/* the line, the ask, the card */}
        <section ref={heroRef} className="grid items-center gap-10 pt-10 pb-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 lg:pt-20 lg:pb-24">
          <div>
            <p className={`text-[15px] ${MUTED}`}>for anyone who uses two or more ais</p>
            <h1 className="mt-3 text-[44px] font-medium leading-[1.0] tracking-[-0.04em] sm:text-[60px] lg:text-[72px]" style={{ textWrap: "balance" }}>
              one memory every ai you use can read.
            </h1>
            <p className={`mt-5 max-w-md text-[18px] leading-relaxed sm:text-[20px] ${MUTED}`}>
              tell chatgpt once. claude, gemini and whatever comes out next already know you.
            </p>

            <div id="start" className="mt-8 max-w-md scroll-mt-8">
              {phone ? (
                <>
                  <p className={`mb-3 text-[16px] leading-snug ${MUTED}`}>xyra lives on your laptop. leave your email and we&apos;ll send you the link.</p>
                  <HandoffForm sans from={FROM} location={WHERE} intro={null} submitLabel="email me the link" />
                </>
              ) : (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                  <StartLink where="hero" />
                  <span className={`text-[15px] ${MUTED}`}>free up to 100 memories. no card.</span>
                </div>
              )}
            </div>

            <div className={`mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] ${MUTED}`}>
              <span className="text-[#8e8c88]">read by</span>
              {READS.map((r) => (
                <span key={r} className="flex items-center gap-1.5 text-[#141414]"><AgentMark name={r} size={14} />{r}</span>
              ))}
              <span className="text-[#8e8c88]">+ any mcp agent</span>
            </div>
          </div>

          <SameBrainCard />
        </section>

        {/* why it's better: the home page's measured numbers */}
        <section ref={proofRef} className="overflow-hidden rounded-[28px] border border-black/[0.08] bg-white">
          <h2 className="max-w-3xl px-7 pt-8 text-[28px] font-medium leading-[1.1] tracking-[-0.025em] sm:px-10 sm:pt-10 sm:text-[38px]" style={{ textWrap: "balance" }}>
            your ai reads one shelf, not your whole life.
          </h2>
          <div className="mt-6 grid border-t border-black/[0.07] sm:grid-cols-3">
            {STATS.map((st, i) => (
              <div key={st.key} className={`border-black/[0.07] ${i > 0 ? "border-t sm:border-l sm:border-t-0" : ""}`}>
                <Stat stat={st} on={proofSeen} />
              </div>
            ))}
          </div>
          <p className="border-t border-black/[0.07] px-7 py-4 text-[13px] text-[#8e8c88] sm:px-10">based on internal evaluations. token counts are estimates.</p>
        </section>

        {/* how it starts */}
        <section className="py-20 lg:py-28">
          <h2 className="max-w-3xl text-[38px] font-medium leading-[1.02] tracking-[-0.035em] sm:text-[56px]" style={{ textWrap: "balance" }}>
            say it once. <br />every ai knows you.
          </h2>
          <ol className="mt-10 grid gap-8 sm:grid-cols-3 sm:gap-10">
            {STEPS.map((s, i) => (
              <li key={s.title} className="border-t border-black/[0.1] pt-5">
                <span className="text-[44px] font-medium leading-none tracking-[-0.045em] text-[#c4c2bd] tabular-nums">{i + 1}</span>
                <p className="mt-4 text-[22px] font-medium tracking-[-0.02em]">{s.title}</p>
                <p className={`mt-2 text-[16px] leading-relaxed ${MUTED}`}>{s.body}</p>
              </li>
            ))}
          </ol>

          {/* the price, then the ask again */}
          <div className="mt-16 flex flex-col gap-8 rounded-[28px] border border-black/[0.08] bg-white p-7 sm:p-10 lg:flex-row lg:items-end lg:justify-between" style={CARD_SHADOW}>
            <div className="flex flex-col gap-6 sm:flex-row sm:gap-14">
              <div>
                <Big small n="100" unit="memories" />
                <p className={`mt-2 text-[15px] ${MUTED}`}>free. no card to start.</p>
              </div>
              <div>
                <Big small n="$10" unit="a month" />
                <p className={`mt-2 text-[15px] ${MUTED}`}>for unlimited.</p>
              </div>
            </div>
            {phone ? (
              <a
                href="#start"
                onClick={() => track("cta_click", { cta_location: WHERE, button_label: "email me the link", destination: "form", spot: "end" })}
                className="inline-flex items-center justify-center rounded-full bg-[#141414] px-8 py-4 text-[16px] font-medium text-white"
              >
                email me the link
              </a>
            ) : (
              <StartLink where="end" />
            )}
          </div>
        </section>
      </main>

      <footer className={`mx-auto flex w-full max-w-6xl items-center gap-5 px-6 pb-[max(24px,env(safe-area-inset-bottom))] text-[13px] text-[#8e8c88] sm:px-10`}>
        <Link href="/privacy" className="hover:text-[#141414]">privacy</Link>
        <Link href="/terms" className="hover:text-[#141414]">terms</Link>
        <button onClick={openPrivacySettings} className="underline underline-offset-4 decoration-black/20 hover:text-[#141414]">
          privacy settings
        </button>
      </footer>
    </div>
  );
}
