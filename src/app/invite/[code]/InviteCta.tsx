"use client";

// The invite page's one action (2026-12-02), and what it counts.
//   laptop → "Join xyra" straight to app sign-up with the code
//   phone  → the "send it to my laptop" email form, the code riding on the
//            emailed link; no "start on this phone anyway" (xyra is set up on
//            a laptop, the phone app comes after)
// Events (first-party, /api/analytics; device is added by the server):
//   invite_view        once per session per code; qr = came from a flyer QR (?s=qr)
//   invite_join_click  the laptop button
//   handoff_*          the phone form, cta_location invite_<CODE>
// Read back on /admin/referrals (Invite page funnel).

import { useEffect, useState } from "react";
import { HandoffForm, isPhone } from "@/components/StartButton";
import { track, trackOncePerSession } from "@/lib/analytics";

const MONO = "font-[family-name:var(--font-jetbrains)]";
const PROSE = "font-[family-name:var(--font-eb-garamond)]";

export default function InviteCta({
  code,
  href,
  label,
  qr,
  phoneAtFirst,
  phoneForm,
  cap,
}: {
  code: string;
  href: string;
  label: string;
  qr: boolean;
  /** The server's read of the user agent, so a phone never flashes the laptop button. */
  phoneAtFirst: boolean;
  /** Phones get the email form (org codes); false = one button everywhere (a friend's invite). */
  phoneForm: boolean;
  /** Free memories with this code (200 for QUWA). */
  cap: number;
}) {
  const [phone, setPhone] = useState(phoneAtFirst);
  useEffect(() => setPhone(phoneForm && (phoneAtFirst || isPhone())), [phoneAtFirst, phoneForm]);
  useEffect(() => {
    trackOncePerSession(`invite_view:${code}`, "invite_view", { code, qr });
  }, [code, qr]);

  if (phone) {
    return (
      <div className="mt-8 text-left">
        <p className={`${PROSE} mb-3 text-[17px] leading-snug text-black/70 text-center`}>
          xyra is set up on a laptop. leave your email and we&apos;ll send you the link, with your {cap} memories on it.
        </p>
        <HandoffForm
          from={`invite_${code.toLowerCase()}`}
          location={`invite_${code}`}
          intro={null}
          submitLabel="email me the link"
          invite={code}
          allowPhone={false}
        />
      </div>
    );
  }

  return (
    <div>
      <a
        href={href}
        onClick={() => track("invite_join_click", { code, qr })}
        className={`inline-block mt-8 w-full px-7 py-4 bg-black text-white ${MONO} text-sm tracking-widest uppercase hover:bg-black/85 transition-all duration-300`}
      >
        {label}
      </a>
    </div>
  );
}
