"use client";

// ─── BrainHero ───────────────────────────────────────────────────────────────
// The top of the page (2026-12-16, Cole): start for free, with google right
// there, beside a brain that fills from the apps you already use
// (hero/HeroBrain). On a phone the brain drops under the buttons.
//
// The words are plain HTML with no entrance animation, on purpose: the old hero
// started them see-through and waited for the page's code, so on a phone the
// headline took seconds to show. The brain loads after them.
//
// On a laptop "continue with google" goes to the app's sign-up with ?go=google,
// which opens google by itself (an app that doesn't know ?go yet just shows its
// sign-up page). On a phone every Start button still opens StartButton's "send
// it to my laptop" sheet, so there it says what it does.

import dynamic from "next/dynamic";
import { track } from "@/lib/analytics";
import { SIGN_IN_URL } from "@/lib/site";
import StartButton from "@/components/StartButton";
import { useSectionView } from "@/lib/useSectionView";

// Same height as the brain's stage and panel, so nothing jumps when it arrives.
const HeroBrain = dynamic(() => import("./hero/HeroBrain"), {
  ssr: false,
  loading: () => <div className="h-[552px] w-full sm:h-[682px] lg:h-[calc(100vh-108px)] lg:max-h-[782px] lg:min-h-[602px]" aria-hidden />,
});

const SANS = "font-[family-name:var(--font-schibsted)]";
const MUTED = "text-[#5f5e5b]";
const PILL = "inline-flex h-[54px] w-full items-center justify-center gap-3 rounded-full px-8 text-[17px] font-medium transition-colors sm:w-auto";

const NAV = [
  { label: "what's new", href: "/whats-new", button: "whats_new", phone: false },
  { label: "docs", href: "/docs", button: "docs", phone: false },
  { label: "pricing", href: "#pricing", button: "pricing", phone: true },
  { label: "sign in", href: SIGN_IN_URL, button: "sign in", phone: true },
];

function Nav() {
  return (
    <div className="relative z-[70] mx-auto flex h-16 w-full max-w-[1400px] items-center justify-between px-6 sm:px-10">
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
    <section ref={sectionRef} id="waitlist" className={`${SANS} relative w-full overflow-x-clip text-[#141414]`}>
      <Nav />

      <div className="mx-auto grid w-full max-w-[1400px] items-center gap-6 px-6 pb-10 pt-4 sm:px-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-8 lg:pb-4 lg:pt-0">
        <div className="lg:pb-12">
          <h1 className="[text-wrap:balance] text-[45px] font-medium leading-[0.98] tracking-[-0.045em] sm:text-[68px] lg:text-[60px] xl:text-[84px]">start your brain for free.</h1>
          <p className={`[text-wrap:balance] mt-4 max-w-[29rem] text-[18px] leading-[1.45] sm:mt-6 sm:text-[20px] ${MUTED}`}>
            one memory that chatgpt, claude and gemini can all read.
          </p>

          {/* laptop: google, right here */}
          <div className="phone:hidden mt-8 flex flex-wrap items-center gap-x-6 gap-y-2">
            <StartButton from="hero" location="brain_hero" google className={`${PILL} bg-[#141414] text-white hover:bg-black/80`}>
              <span className="-ml-3 flex h-8 w-8 items-center justify-center rounded-full bg-white"><GoogleMark /></span>
              continue with google
            </StartButton>
            <StartButton from="hero_email" location="brain_hero" className="py-2.5 text-[16px] underline decoration-black/30 underline-offset-4 hover:decoration-black">
              use email
            </StartButton>
          </div>
          {/* phone: the sheet that sends it to their laptop */}
          <div className="mt-6 hidden phone:block">
            <StartButton from="hero" location="brain_hero" className={`${PILL} bg-[#141414] text-white`}>start for free</StartButton>
          </div>

          <p className={`mt-4 text-[15px] leading-relaxed ${MUTED}`}>
            your first 100 memories are free. no card.
            <span className="block text-[13px] text-[#777572] phone:hidden">
              by continuing you agree to the <a href="/terms" className="underline underline-offset-2">terms</a> and <a href="/privacy" className="underline underline-offset-2">privacy policy</a>.
            </span>
          </p>
        </div>

        <HeroBrain />
      </div>
    </section>
  );
}
