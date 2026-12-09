import type { EmailActivity } from "@/lib/investorEmail";

// "What we did" for a window: server-only hook for the growth-activity log
// (src/lib/growthActivity.ts, being built separately). Returns nothing until
// that log exists; the Snapshot page (ActivitySlot.tsx) and the investor email
// both skip an empty list. Plug the log in HERE so the page, the preview and
// the send routes all pick it up at once.

export async function snapshotActivity(window: { fromIso: string; toIso: string }): Promise<EmailActivity[]> {
  void window;
  return [];
}
