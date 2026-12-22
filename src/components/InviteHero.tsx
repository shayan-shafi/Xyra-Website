"use client";

// ─── InviteHero ──────────────────────────────────────────────────────────────
// xyra.dev/invite/<code> (2026-12-17, Cole): the one link you send someone. It
// was a line of text and a code in a box, so people landed on it without knowing
// what xyra is and needed the website link too. Now it's the homepage's brain
// filling from the apps they already use (hero/HeroBrain), who invited them, and
// the center of the brain is the way in. Under it, a link to the whole site.
//
//   laptop → google straight away (?go=google) with the code on it, or email
//   phone  → the "send it to my laptop" sheet, the code riding on the emailed link
// Events, read on /admin/referrals (Invite page funnel):
//   invite_view        once per session per code; qr = came from a flyer QR (?s=qr)
//   invite_join_click  a laptop start; via = center | button | email
//   handoff_*          the phone form, cta_location invite_<CODE>
// With no working code it's the same page and an ordinary sign-up.

import { useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { AnimatePresence } from "framer-motion";
import { GoogleMark } from "@/components/BrainHero";
import { HandoffSheet, isPhone, phoneStartsHere, signUpHref } from "@/components/StartButton";
import { track, trackOncePerSession } from "@/lib/analytics";
import { SIGN_IN_URL, signUpUrl } from "@/lib/site";
import { isWebGLAvailable } from "@/lib/webgl";

const HeroBrain = dynamic(() => import("./hero/HeroBrain"), { ssr: false });

const SANS = "font-[family-name:var(--font-schibsted)]";
const MUTED = "text-[#5f5e5b]";
const PILL = "pointer-events-auto inline-flex h-[52px] items-center justify-center gap-3 rounded-full bg-[#111] px-7 text-[16px] font-medium text-white transition-colors hover:bg-black/80";

type Via = "center" | "button" | "email";

export default function InviteHero({ code, title, line, note, qr = false, phoneAtFirst }: {
  /** Null: no working code, so it's a plain sign-up. */
  code: string | null;
  title: ReactNode;
  line: ReactNode;
  /** Small print by the website link. */
  note?: ReactNode;
  qr?: boolean;
  /** The server's read of the user agent, so a phone never flashes the laptop button. */
  phoneAtFirst: boolean;
}) {
  const [phone, setPhone] = useState(phoneAtFirst);
  const [sheet, setSheet] = useState(false);
  const [mounted, setMounted] = useState(false); // the sheet's portal needs <body>
  const [noBrain, setNoBrain] = useState(false);
  useEffect(() => { setMounted(true); setNoBrain(!isWebGLAvailable()); }, []);
  useEffect(() => setPhone(phoneAtFirst || isPhone()), [phoneAtFirst]);
  useEffect(() => {
    if (code) trackOncePerSession(`invite_view:${code}`, "invite_view", { code, qr });
  }, [code, qr]);

  const from = code ? (qr ? "invite_qr" : "invite") : "invite_fallback";
  const location = code ? `invite_${code}` : "invite_fallback";
  const withCode = (url: string) => (code ? `${url}&invite=${encodeURIComponent(code)}` : url);

  const start = (via: Via) => {
    const here = phone && phoneStartsHere();
    if (phone && !here) {
      track("handoff_open", { cta_location: location });
      setSheet(true);
      return;
    }
    const google = via !== "email" && !phone;
    if (here) track("cta_click", { cta_location: location, button_label: "start my brain", destination: "phone_signup", via });
    else if (code) track("invite_join_click", { code, qr, via });
    else track("cta_click", { cta_location: location, button_label: "start your brain", destination: "app_signup", via });
    window.location.href = withCode(signUpHref(from, google, here));
  };

  return (
    <div className={`${SANS} xyra-canvas flex min-h-[100svh] flex-col text-[#111]`}>
      <section className="invite-hero relative min-h-[560px] w-full flex-1 overflow-hidden">
        <HeroBrain
          where="invite_brain"
          start={{
            label: phone ? "start my brain" : "start my brain with google",
            onStart: () => start("center"),
            children: (
              <span className="absolute inset-0 flex flex-col items-center justify-center font-medium leading-[1.1] tracking-[-0.01em]">
                <span className="text-[0.15em]">start my</span>
                <span className="text-[0.15em]">brain</span>
              </span>
            ),
          }}
        />

        <div className="relative z-[70] flex h-16 w-full items-center justify-between px-5 sm:px-10">
          <a href="/" onClick={() => track("cta_click", { cta_location: "invite_nav", button_label: "logo" })} className="font-[family-name:var(--font-playfair)] text-[30px] font-medium leading-none tracking-tight">xyra</a>
          {/* a phone can't sign in here; up top its website link is clear of the cookie notice */}
          {phone
            ? <a href="/" onClick={() => track("cta_click", { cta_location: "invite_nav", button_label: "website" })} className={`py-2.5 text-[15px] underline decoration-black/25 underline-offset-4 ${MUTED}`}>see the website</a>
            : <a href={SIGN_IN_URL} onClick={() => track("cta_click", { cta_location: "invite_nav", button_label: "sign in" })} className={`py-2.5 text-[15px] ${MUTED} transition-colors hover:text-[#141414]`}>sign in</a>}
        </div>

        <div className="hero-brain-words pointer-events-none relative z-10 flex flex-col items-center px-5 text-center">
          <h1 className="max-w-[18ch] text-balance text-[40px] font-medium leading-[0.98] max-[359px]:text-[34px] tracking-[-0.045em] md:max-w-none md:text-[clamp(44px,5vw,76px)]">{title}</h1>
          <p className={`mt-3 max-w-[34ch] text-balance text-[16px] leading-snug md:max-w-none md:text-[18px] ${MUTED}`}>{line}</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 md:mt-5">
            {phone ? (
              // the center is the one button on a phone; this is for one that can't draw it
              noBrain && <button type="button" onClick={() => start("button")} className={PILL}>start my brain</button>
            ) : (
              // Real links, so a press before the page's code has loaded still goes there.
              <>
                <a href={withCode(`${signUpUrl(from)}&go=google`)} onClick={(e) => { e.preventDefault(); start("button"); }} className={PILL}>
                  <span className="-ml-3.5 flex h-8 w-8 items-center justify-center rounded-full bg-white"><GoogleMark /></span>
                  continue with google
                </a>
                <a href={withCode(signUpUrl(from))} onClick={(e) => { e.preventDefault(); start("email"); }} className={`pointer-events-auto py-2 text-[15px] underline decoration-black/25 underline-offset-4 ${MUTED} transition-colors hover:text-[#141414]`}>or use your email</a>
              </>
            )}
          </div>
        </div>
      </section>

      <footer className="relative z-10 flex flex-col items-center px-5 pb-4 pt-2 text-center text-[14px]">
        <a href="/" onClick={() => track("cta_click", { cta_location: "invite_footer", button_label: "website" })} className="py-1 underline decoration-black/25 underline-offset-4 transition-colors hover:decoration-black">want to see more? check out the website</a>
        {note && !phone && <span className={`text-[12px] ${MUTED}`}>{note}</span>}
      </footer>

      {mounted && createPortal(
        <AnimatePresence>
          {sheet && <HandoffSheet
            from={code ? location.toLowerCase() : from}
            location={location}
            invite={code ?? undefined}
            onClose={() => setSheet(false)}
            sans
            submitLabel="email me the link"
            intro={
              <>
                <p className="text-[28px] font-medium leading-[1.1] tracking-[-0.03em]">xyra starts on your laptop.</p>
                <p className={`mt-3 text-[16px] leading-snug ${MUTED}`}>leave your email and we&apos;ll send you the link{code ? ", with your invite on it" : ""}. the phone app comes after.</p>
              </>
            }
          />}
        </AnimatePresence>, document.body)}
    </div>
  );
}
