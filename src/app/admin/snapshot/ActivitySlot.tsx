import type { DayWindow } from "@/lib/kpiWindows";

// ── "What we did" slot ───────────────────────────────────────────────────────
// PLACEHOLDER. Another agent is building a growth-activity log (Instagram
// posts, DMs, replies …) at src/lib/growthActivity.ts. When it lands:
//   1. read the window's activity on the server (snapshot/activity.ts
//      snapshotActivity, which the page and the send routes already call),
//   2. render it here (this component gets the window and the items),
//   3. the investor email already takes the same items as its optional
//      "what we did" section (src/lib/investorEmail.ts EmailActivity).
// Until then it renders nothing, and the email leaves the section out.

export type ActivitySlotProps = {
  window: DayWindow & { label: string };
  items: { text: string; detail?: string | null }[];
};

export default function ActivitySlot(props: ActivitySlotProps) {
  void props;
  return null;
}
