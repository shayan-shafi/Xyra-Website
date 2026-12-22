// Can this phone visitor sign up right here? (2026-12-22; it replaces the
// Dec 7 rule that phones never do.) app.xyra.dev/start takes a new phone
// account through connecting one AI, then emails it to open on a computer.
//
// Still the "email me the link" form for:
//   - a browser inside another app (Instagram, X…): Google can refuse to sign
//     in there, and the AI's own sign-in isn't in it either
//   - anyone from an X ad: that form is what reports conversions to X
// The switch is NEXT_PUBLIC_PHONE_SIGNUP=on. ?phone_signup=1 turns it on for
// one visit, to try it live while the switch is off.
// Pure, so tests can load it.

import { inAppFromUserAgent } from "./classifySource.ts";

export type PhoneVisit = {
  on: boolean;
  userAgent: string;
  /** This page's and the first visit's utm_source, whichever exist. */
  sources: (string | null | undefined)[];
  /** An X ad click id is kept in this browser. */
  xClick: boolean;
};

export function phoneCanSignUp(v: PhoneVisit): boolean {
  if (!v.on || v.xClick || inAppFromUserAgent(v.userAgent)) return false;
  return !v.sources.some((s) => /^(x|twitter|x[_-]ads?)$/i.test((s ?? "").trim()));
}
