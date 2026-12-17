"use client";

// ─── BrainHero ───────────────────────────────────────────────────────────────
// The top of the page (2026-12-16, Cole): the brain, edge to edge, filling from
// the apps you already use (hero/HeroBrain), three words and one button. No
// other copy on purpose.
//
// The words are plain HTML with no entrance animation: the old hero started
// them see-through and waited for the page's code, so on a phone the headline
// took seconds to show. The brain loads after them.
//
// On a laptop "continue with google" goes to the app's sign-up with ?go=google,
// which opens google by itself (an app that doesn't know ?go yet just shows its
// sign-up page). On a phone every Start button opens StartButton's "send it to
// my laptop" sheet.

import dynamic from "next/dynamic";
import { track } from "@/lib/analytics";
import { SIGN_IN_URL } from "@/lib/site";
import StartButton from "@/components/StartButton";
import { useSectionView } from "@/lib/useSectionView";

const HeroBrain = dynamic(() => import("./hero/HeroBrain"), { ssr: false });

const SANS = "font-[family-name:var(--font-schibsted)]";
const MUTED = "text-[#5f5e5b]";
const PILL = "pointer-events-auto inline-flex h-[54px] items-center justify-center gap-3 rounded-full bg-[#111] px-8 text-[17px] font-medium text-white transition-colors hover:bg-black/80";

const NAV = [
  { label: "what's new", href: "/whats-new", button: "whats_new", phone: false },
  { label: "docs", href: "/docs", button: "docs", phone: false },
  { label: "pricing", href: "#pricing", button: "pricing", phone: true },
  { label: "sign in", href: SIGN_IN_URL, button: "sign in", phone: true },
];

function Nav() {
  return (
    <div className="relative z-[70] flex h-16 w-full items-center justify-between px-5 sm:px-10">
      <span className="font-[family-name:var(--font-playfair)] text-[30px] font-medium leading-none tracking-tight">xyra</span>
      <nav className="flex items-center gap-6 text-[15px]">
        {NAV.map((l) => (
          <a
            key={l.label}
            href={l.href}
            onClick={() => track("cta_click", { cta_location: "hero_nav", button_label: l.button })}
            className={`py-2.5 ${l.phone ? "" : "hidden sm:inline"} ${MUTED} transition-colors hover:text-[#141414]`}
          >
            {l.label}
          </a>
        ))}
        <StartButton from="nav" location="hero_nav" className={`hidden py-2.5 sm:inline ${MUTED} transition-colors hover:text-[#141414]`}>sign up</StartButton>
      </nav>
    </div>
  );
}

const GoogleMark = () => (
  <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden>
    <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.57-5.15 3.57-8.81Z" />
    <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.94-2.91l-3.87-3c-1.07.72-2.45 1.15-4.07 1.15-3.13 0-5.78-2.11-6.73-4.95H1.27v3.1A12 12 0 0 0 12 24Z" />
    <path fill="#FBBC05" d="M5.27 14.29a7.21 7.21 0 0 1 0-4.58v-3.1H1.27a12 12 0 0 0 0 10.78l4-3.1Z" />
    <path fill="#EA4335" d="M12 4.77c1.76 0 3.34.61 4.59 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.27 6.61l4 3.1C6.22 6.88 8.87 4.77 12 4.77Z" />
  </svg>
);

export default function BrainHero() {
  const sectionRef = useSectionView<HTMLElement>("brain_hero");

  return (
    <section ref={sectionRef} id="waitlist" className={`${SANS} relative h-[100svh] max-h-[1100px] min-h-[600px] w-full overflow-hidden text-[#111]`}>
      <HeroBrain />
      <Nav />
      <div className="hero-brain-words pointer-events-none relative z-10 flex flex-col items-center px-5 pt-3 text-center md:pt-5">
        <h1 className="text-[54px] font-medium leading-[0.95] tracking-[-0.05em] md:text-[clamp(64px,7vw,112px)]">
          your brain, <span className="block md:inline">visualized.</span>
        </h1>
        <div className="mt-5 md:mt-7">
          <span className="phone:hidden">
            <StartButton from="hero" location="brain_hero" google className={PILL}>
              <span className="-ml-4 flex h-8 w-8 items-center justify-center rounded-full bg-white"><GoogleMark /></span>
              continue with google
            </StartButton>
          </span>
          <span className="hidden phone:inline">
            <StartButton from="hero" location="brain_hero" className={PILL}>sign up free</StartButton>
          </span>
        </div>
      </div>
    </section>
  );
}
