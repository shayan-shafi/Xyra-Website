// Which site events mean "pressed Start". cta_click also fires for buttons
// that aren't Start (pricing, sign in, phone companion, social links, mute…).
// Start buttons carry metadata.destination ("handoff" = phone, "app_signup" =
// laptop) since 2026-11-15; before that, an untyped click counts unless it is
// a known non-start button. Sending yourself the laptop link (handoff_success)
// is also a start. Shared by the Funnel and Analytics tabs so they agree.

export const START_SPLIT = "2026-11-15";
const NOT_START = /^(pricing|sign in|phone companion|back|mute|unmute|watch demo|scroll demo|floater_|reel_|post_|ig_|x_|tiktok)/i;

type Ev = { event_name: string; created_at: string; metadata?: Record<string, unknown> | null };

export type StartKind = "phone" | "laptop" | "untyped" | null;

export function startKind(e: Ev): StartKind {
  if (e.event_name === "handoff_success") return "phone";
  if (e.event_name !== "cta_click") return null;
  const dest = e.metadata?.destination;
  if (dest === "handoff") return "phone";
  if (dest === "app_signup") return "laptop";
  if (e.created_at < START_SPLIT && !NOT_START.test(String(e.metadata?.button_label ?? ""))) return "untyped";
  return null;
}

// ── Pressed Start to sign back in (2026-12-21) ─────────────────────────────
// Someone who already has an account and presses Start (often the homepage
// brain, which opens Google straight away) isn't a lost sign-up. They're left
// out of every Pressed Start count. Signals, all on the same visitor id:
//   - the app's sign-up page said so: signup_existing (already signed in, or
//     came back from Google to an old account), signup_to_sign_in, a
//     signup_view from a browser that was signed in before, or an
//     already_registered error;
//   - their account (joined by ft_vid) is older than their first Start press.
// Shared by the Funnel and Analytics tabs so they agree.

type VEv = Ev & { visitor_id: string };

export function returningStarters(events: VEv[], accountAtByVisitor?: ReadonlyMap<string, string>): Set<string> {
  const out = new Set<string>();
  const firstPress = new Map<string, string>();
  for (const e of events) {
    const m = e.metadata ?? {};
    const n = e.event_name;
    if (n === "signup_existing" || n === "signup_to_sign_in") out.add(e.visitor_id);
    else if (n === "signup_view" && m.signed_in_before === true) out.add(e.visitor_id);
    else if (n === "signup_error" && m.code === "already_registered") out.add(e.visitor_id);
    if (accountAtByVisitor && startKind(e) !== null) {
      const p = firstPress.get(e.visitor_id);
      if (!p || e.created_at < p) firstPress.set(e.visitor_id, e.created_at);
    }
  }
  if (accountAtByVisitor) {
    firstPress.forEach((at, v) => {
      const acc = accountAtByVisitor.get(v.toLowerCase());
      if (acc && acc < at) out.add(v);
      // Account made after their first press: a new sign-up, even if the
      // sign-up page later saw them signed in (pressing Start to get back in).
      else if (acc) out.delete(v);
    });
  }
  return out;
}
