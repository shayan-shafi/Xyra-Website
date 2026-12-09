export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import { addDays, chicagoDay, isYmd, loadGrowthActivity } from "@/lib/growthActivity";
import LoginForm from "../analytics/LoginForm";
import { Notice, Page, PageHeader, RangeControl, fmtDayKey } from "../_ui";
import { ActivityLog } from "../_activity/ActivityLog";

// /admin/activity: the founders' manual growth work (posts, DMs sent, DM
// replies, comments...), logged by hand here or by the daily review
// (docs/activity-review.md → POST /api/activity-log). The Snapshot shows the
// same log through its ActivitySlot.

export const metadata: Metadata = { title: "Activity" };

const RANGES = [
  { key: "today", label: "Today", days: 1, title: "Today (Chicago)" },
  { key: "7d", label: "7d", days: 7, title: "Last 7 days, today included" },
  { key: "30d", label: "30d", days: 30, title: "Last 30 days, today included" },
  { key: "90d", label: "90d", days: 90, title: "Last 90 days, today included" },
] as const;

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function ActivityPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) return <LoginForm />;

  const today = chicagoDay();
  const start = one(searchParams.start);
  const end = one(searchParams.end);
  const custom = isYmd(start) && isYmd(end) && end > start;
  const preset = RANGES.find((r) => r.key === one(searchParams.range)) ?? RANGES[1];
  const from = custom ? start : addDays(today, 1 - preset.days);
  const to = custom ? end : addDays(today, 1);
  const badCustom = (start || end) && !custom;

  const data = await loadGrowthActivity({ fromIso: from, toIso: to });
  const span = from === addDays(to, -1) ? fmtDayKey(from) : `${fmtDayKey(from)} – ${fmtDayKey(addDays(to, -1))}`;

  return (
    <Page>
      <PageHeader
        title="Activity"
        meta={`Posts, DMs and comments we did by hand · ${span}`}
        actions={
          <RangeControl
            options={RANGES.map((r) => ({ key: r.key, label: r.label, title: r.title }))}
            value={custom ? "custom" : preset.key}
            custom={{ start: custom ? start : null, end: custom ? end : null }}
          />
        }
      />
      {badCustom && <Notice tone="warn">That custom range didn&apos;t parse (pick a start and an end after it); showing the last 7 days.</Notice>}
      {data.error && <Notice tone="bad">Couldn&apos;t load the activity log: {data.error}</Notice>}
      <ActivityLog key={`${from}:${to}`} from={from} to={to} initial={data} />
    </Page>
  );
}
