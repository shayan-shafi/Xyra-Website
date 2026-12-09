import type { EmailActivity } from "@/lib/investorEmail";
import { activitySummaryLines, loadGrowthActivity } from "@/lib/growthActivity";

// "What we did" for a window: the growth-activity log (src/lib/growthActivity.ts:
// posts, DMs, replies… logged on /admin/activity or by the daily review),
// as short lines like "38 Instagram DMs sent (Shayan), 9 replies". The page
// (ActivitySlot.tsx), the preview and the send routes all read it here, so the
// investor email's "what we did" section always matches the page.
// Empty when nothing was logged or the table isn't set up yet; the email then
// leaves the section out.

export async function snapshotActivity(window: { fromIso: string; toIso: string }): Promise<EmailActivity[]> {
  try {
    const a = await loadGrowthActivity({ fromIso: window.fromIso, toIso: window.toIso });
    if (a.setupNeeded || a.error) return [];
    return activitySummaryLines(a.totals).map((text) => ({ text }));
  } catch (e) {
    console.error("snapshot/activity:", e);
    return [];
  }
}
