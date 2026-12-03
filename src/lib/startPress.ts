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
