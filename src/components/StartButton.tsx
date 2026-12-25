"use client";

// ─── StartButton ─────────────────────────────────────────────────────────────
// Every "start your brain" on the site. On a laptop it's a plain link to app
// sign-up (the href, so it works before JS too). On a phone it opens the
// link too (2026-12-22, src/lib/phoneSignup.ts), except in another app's browser
// or from an X ad: those open the "send it to my laptop" sheet, one email
// field, and we email the link (src/lib/handoff.ts).
//
// `from` names the button (site_<from> on the app side, cta_location here).

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  fireXConversion,
  fireXPurchase,
  getCurrentTouch,
  getFirstTouch,
  getSessionReferrer,
  getVisitorId,
  getXAttribution,
  isOptedOut,
  track,
} from "@/lib/analytics";
import { signupAttributionParams } from "@/lib/classifySource";
import { phoneStartUrl, signUpUrl } from "@/lib/site";
import { phoneCanSignUp } from "@/lib/phoneSignup";

const MONO_FONT = "font-[family-name:var(--font-jetbrains)]";
const SERIF_FONT = "font-[family-name:var(--font-playfair)]";
const PROSE_FONT = "font-[family-name:var(--font-eb-garamond)]";
const SANS = "font-[family-name:var(--font-schibsted)]";

/** Phone = touch-first and narrow, or a phone user agent. iPads and laptops go straight to sign-up. */
export function isPhone(): boolean {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPod|Android.+Mobile|Windows Phone|Mobile.+Firefox/i.test(ua)) return true;
  return window.matchMedia("(pointer: coarse) and (max-width: 767px)").matches;
}

/** The switch itself, the same on the server and in the browser. */
export const PHONE_SIGNUP_ON = process.env.NEXT_PUBLIC_PHONE_SIGNUP === "on";

/** This phone can sign up here and now, instead of emailing itself the link (lib/phoneSignup). */
export function phoneStartsHere(): boolean {
  if (typeof window === "undefined") return false;
  return phoneCanSignUp({
    on: PHONE_SIGNUP_ON || new URLSearchParams(window.location.search).get("phone_signup") === "1",
    userAgent: navigator.userAgent,
    sources: [getCurrentTouch().utm_source, getFirstTouch().utm_source],
    xClick: !!getXAttribution().twclid,
  });
}

/** The visit's attribution: this page's ad tags if it has any (the ad they just
 *  clicked), otherwise the first visit's. Same shape as getFirstTouch(). */
function adTouch() {
  const ft = getFirstTouch();
  const cur = getCurrentTouch();
  if (!cur.utm_source) return ft;
  return {
    ...ft,
    utm_source: cur.utm_source,
    utm_medium: cur.utm_medium,
    utm_campaign: cur.utm_campaign,
    utm_content: cur.utm_content,
  };
}

// Common phone-keyboard slips in the big inboxes: offered as "did you mean …?", never forced.
const DOMAIN_FIXES: Record<string, string> = {
  "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gmal.com": "gmail.com", "gnail.com": "gmail.com",
  "gmail.co": "gmail.com", "gmail.cm": "gmail.com", "gmail.con": "gmail.com", "gamil.com": "gmail.com",
  "gmaill.com": "gmail.com", "gmali.com": "gmail.com", "hotmial.com": "hotmail.com", "hotmai.com": "hotmail.com",
  "hotmail.co": "hotmail.com", "yahooo.com": "yahoo.com", "yaho.com": "yahoo.com", "yahoo.co": "yahoo.com",
  "icloud.co": "icloud.com", "iclod.com": "icloud.com", "icoud.com": "icloud.com", "outlok.com": "outlook.com",
  "outlook.co": "outlook.com",
};

function suggestEmail(value: string): string | null {
  const at = value.lastIndexOf("@");
  if (at < 1) return null;
  const fix = DOMAIN_FIXES[value.slice(at + 1).toLowerCase()];
  return fix ? `${value.slice(0, at)}@${fix}` : null;
}

/**
 * The visit's attribution as sign-up link params (no personal data):
 * utm_* = last touch (unchanged), ft_* = first touch, ft_vid = this browser's
 * anonymous visitor id, lt_ref = this session's outside referrer host. The
 * contract with the app is documented in src/lib/classifySource.ts. Someone
 * who turned analytics off (or sends Do Not Track) gets the ad tags only, as before.
 */
export function signupAttribution(): [string, string][] {
  if (typeof window === "undefined") return [];
  const last = adTouch();
  if (isOptedOut()) return signupAttributionParams({ first: null, last });
  return signupAttributionParams({
    first: getFirstTouch(),
    last,
    visitorId: getVisitorId(),
    sessionReferrer: getSessionReferrer(),
  });
}

/** The app sign-up link for this button, carrying the visit's attribution. */
export function signUpHref(from: string, google = false, phone = false): string {
  const base = phone ? phoneStartUrl(from) : signUpUrl(from) + (google ? "&go=google" : "");
  const q = new URLSearchParams(signupAttribution()).toString();
  return q ? `${base}&${q}` : base;
}

export default function StartButton({
  from,
  location,
  label = "start your brain",
  className,
  children,
  google = false,
  phoneOnly = false,
}: {
  from: string;
  /** cta_location in the site's analytics; defaults to `from`. */
  location?: string;
  label?: string;
  className?: string;
  children?: ReactNode;
  /** The app's sign-up opens google by itself (?go=google). */
  google?: boolean;
  /** Only phones see this one, so a tap before the page has loaded opens the quiz too. */
  phoneOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false); // the portal needs <body>, so only after hydration
  useEffect(() => setMounted(true), []);
  const where = location ?? from;

  return (
    <>
      <a
        href={phoneOnly && PHONE_SIGNUP_ON ? phoneStartUrl(from) : signUpUrl(from) + (google ? "&go=google" : "")}
        onClick={(e) => {
          const phone = isPhone();
          const sheet = phone && !phoneStartsHere();
          track("cta_click", { cta_location: where, button_label: label, destination: sheet ? "handoff" : phone ? "phone_signup" : "app_signup", ...(google && !phone ? { method: "google" } : {}) });
          if (sheet) {
            e.preventDefault();
            track("handoff_open", { cta_location: where });
            setOpen(true);
          } else {
            e.currentTarget.href = signUpHref(from, google, phone);
          }
        }}
        className={className}
      >
        {children ?? label}
      </a>
      {/* Portaled to <body>: inside the hero's animated (transformed) wrapper its
          z-index was trapped, and the cookie notice covered the email field. */}
      {mounted &&
        createPortal(
          <AnimatePresence>{open && <HandoffSheet from={from} location={where} onClose={() => setOpen(false)} />}</AnimatePresence>,
          document.body,
        )}
    </>
  );
}

export function HandoffSheet({ from, location, onClose, ...form }: { from: string; location: string; onClose: () => void } & Pick<Parameters<typeof HandoffForm>[0], "invite" | "intro" | "submitLabel" | "sans">) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <motion.div
      // z-205: above the cookie notice (z-200), below its privacy-settings modal (z-210)
      className="fixed inset-0 z-[205] flex items-end justify-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-label="send it to my laptop"
    >
      <button aria-label="close" className="absolute inset-0 bg-black/40" onClick={onClose} />
      <motion.div
        className="relative w-full max-w-md rounded-t-[28px] bg-[#fbfaf8] px-6 pb-[max(28px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-10px_40px_rgba(0,0,0,0.18)]"
        initial={{ y: "100%" }}
        animate={{ y: 0 }}
        exit={{ y: "100%" }}
        transition={{ type: "spring", damping: 32, stiffness: 320 }}
      >
        <div className="mx-auto mb-5 h-1 w-10 rounded-full bg-black/15" />
        <HandoffForm from={from} location={location} onDone={onClose} autoFocus {...form} />
      </motion.div>
    </motion.div>
  );
}

/**
 * The "send it to my laptop" form on its own: email → /api/handoff → X sign-up
 * conversion → the sent state. The sheet wraps it; the X ad page (/x) shows it
 * inline. Without `intro`, it opens with the sheet's two lines.
 */
export function HandoffForm({
  from,
  location,
  onDone,
  autoFocus = false,
  intro,
  submitLabel = "send it to my laptop",
  invite,
  allowPhone = false,
  sans = false,
}: {
  from: string;
  location: string;
  /** Shows a "done" button on the sent state (the sheet closes on it). */
  onDone?: () => void;
  autoFocus?: boolean;
  /** Replaces the two opening lines; null = no intro (the page says it above). */
  intro?: ReactNode;
  submitLabel?: string;
  /** An invite page's code (xyra.dev/invite/QUWA): rides on the emailed link so the bonus lands. */
  invite?: string;
  /** true = show "start on this phone anyway". Off everywhere since 2026-12-07: phones go to the laptop, full stop. */
  allowPhone?: boolean;
  /** The new look (Schibsted, big rounded button), for pages built in the how-it-works kit (/x). */
  sans?: boolean;
}) {
  // the classic look: mono labels, serif headline, garamond prose; `sans` swaps all three for one sans
  const MONO = sans ? SANS : MONO_FONT;
  const SERIF = sans ? `${SANS} tracking-[-0.03em]` : SERIF_FONT;
  const PROSE = sans ? `${SANS} !text-[16px] !text-[#6b6a68]` : PROSE_FONT;
  const SMALL = sans ? "!text-[13px]" : ""; // the fine print reads too small in the sans at 10–11px
  const BUTTON = sans
    ? `${SANS} inline-flex w-full items-center justify-center rounded-full bg-[#141414] px-6 py-4 text-[16px] font-medium text-white transition-colors hover:bg-black/80`
    : `${MONO_FONT} inline-flex w-full items-center justify-center rounded-full bg-black px-6 py-3.5 text-xs tracking-wide text-white`;
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestion = state !== "sent" ? suggestEmail(email.trim()) : null;

  useEffect(() => {
    if (!autoFocus) return;
    const t = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(t);
  }, [autoFocus]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (state === "sending") return;
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      setProblem("that email doesn't look right");
      return;
    }
    setState("sending");
    setProblem(null);
    track("handoff_submit", { cta_location: location });
    const x = getXAttribution();
    try {
      const res = await fetch("/api/handoff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: value,
          visitor_id: getVisitorId(),
          first_touch: adTouch(),
          // carried onto the laptop's sign-up link by /l/<token>
          attribution: Object.fromEntries(signupAttribution()),
          x,
          ...(invite ? { invite } : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "something went wrong");
      track("handoff_success", { cta_location: location, resent: !!data.resent });
      if (res.status === 201) {
        fireXConversion("signup", x);
        // The live X campaign optimizes on the test "Purchase" event, which the
        // waitlist and /apply also fire. Kept here so moving ads to this flow
        // doesn't starve it; drop once the campaign optimizes on "Sign up".
        fireXPurchase(x);
      }
      setSentTo(value);
      setState("sent");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "something went wrong";
      track("handoff_error", { cta_location: location, message: msg.slice(0, 120) });
      setProblem(msg);
      setState("error");
    }
  };

  const skip = !allowPhone ? null : (
    <a
      href={signUpHref(from)}
      onClick={(e) => {
        track("handoff_skip", { cta_location: location, after: state === "sent" ? "sent" : "before" });
        // Set at click time: a server-rendered href (the /x page) has no attribution.
        e.currentTarget.href = signUpHref(from);
      }}
      className={`${MONO} ${SMALL} text-[11px] text-black/50 underline underline-offset-4 decoration-black/25`}
    >
      start on this phone anyway
    </a>
  );

  return (
    <>
    {state === "sent" ? (
      <div>
        <p className={`${SERIF} text-[28px] font-medium leading-[1.1] tracking-tight text-black`}>sent. open it on your laptop.</p>
        <p className={`${MONO} mt-4 break-all rounded-full border border-black/10 bg-white px-4 py-2.5 text-[13px] text-black`}>{sentTo}</p>
        <button
          type="button"
          onClick={() => {
            track("handoff_fix_email", { cta_location: location });
            setState("idle");
            setTimeout(() => {
              inputRef.current?.focus();
              inputRef.current?.select();
            }, 50);
          }}
          className={`${MONO} ${SMALL} mt-2 px-1 text-[11px] text-black/55 underline underline-offset-4 decoration-black/25`}
        >
          wrong email? fix it
        </button>
        <p className={`${PROSE} mt-3 text-[17px] leading-snug text-black/60`}>
          it&apos;s from shayan@xyra.dev. not there in a minute? check promotions or spam.
        </p>
        {onDone && (
          <button
            onClick={onDone}
            className={`${BUTTON} mt-7`}
          >
            done
          </button>
        )}
        {skip && <div className="mt-5 text-center">{skip}</div>}
      </div>
    ) : (
      <form onSubmit={send} noValidate>
        {intro !== undefined ? intro : (
          <>
            <p className={`${SERIF} text-[28px] font-medium leading-[1.1] tracking-tight text-black`}>xyra&apos;s built for your laptop.</p>
            <p className={`${PROSE} mt-3 text-[17px] leading-snug text-black/60`}>
              leave your email and we&apos;ll send the link there. no card until you&apos;ve seen it.
            </p>
            <p className={`${PROSE} mt-2 text-[17px] leading-snug text-black/60`}>
              don&apos;t worry, you can download the phone version after you sign in on your laptop.
            </p>
          </>
        )}
        <input
          ref={inputRef}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="your@email.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (problem) setProblem(null);
          }}
          className={`${MONO} ${intro === null ? "" : "mt-6"} w-full rounded-full border border-black/15 bg-white px-5 py-3.5 text-[16px] text-black outline-none placeholder:text-black/30 focus:border-black/50`}
        />
        {problem && <p className={`${MONO} ${SMALL} mt-2 px-2 text-[11px] text-red-600`}>{problem}</p>}
        {suggestion && (
          <button
            type="button"
            onClick={() => {
              track("handoff_typo_fix", { cta_location: location });
              setEmail(suggestion);
            }}
            className={`${MONO} ${SMALL} mt-2 px-2 text-left text-[11px] text-black/60`}
          >
            did you mean <span className="text-black underline underline-offset-4">{suggestion}</span>?
          </button>
        )}
        <button
          type="submit"
          disabled={state === "sending"}
          className={`${BUTTON} mt-3 disabled:opacity-60`}
        >
          {state === "sending" ? "sending…" : submitLabel}
        </button>
        <p className={`${MONO} ${SMALL} mt-4 text-center text-[10px] leading-relaxed text-black/40`}>
          the link plus two reminders at most. stop them anytime. <a href="/privacy" className="underline">privacy</a>
        </p>
        {skip && <div className="mt-4 text-center">{skip}</div>}
      </form>
    )}
    </>
  );
}
