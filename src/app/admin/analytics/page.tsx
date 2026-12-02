export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import { Card, Details, EmptyState, Page, PageHeader, RangeControl, fmtAgo } from "../_ui";
import { fetchDashboardData, resolveWindow, type DashboardData } from "./data";
import LoginForm from "./LoginForm";
import AnalyticsView from "./AnalyticsView";

export const metadata: Metadata = { title: "Analytics" };

const RANGE_OPTIONS = [
  { key: "7d", label: "7d", title: "Last 7 days" },
  { key: "30d", label: "30d", title: "Last 30 days" },
  { key: "90d", label: "90d", title: "Last 90 days" },
  { key: "all", label: "All", title: "All time" },
];

function first(v: string | string[] | undefined): string | null {
  if (Array.isArray(v)) return v[0] ?? null;
  return v ?? null;
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: { range?: string | string[]; start?: string | string[]; end?: string | string[] };
}) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) {
    return <LoginForm />;
  }

  const window = resolveWindow({
    range: first(searchParams.range),
    start: first(searchParams.start),
    end: first(searchParams.end),
  });

  let data: DashboardData | null = null;
  let error: string | null = null;
  try {
    data = await fetchDashboardData(window);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  return (
    <Page>
      <PageHeader
        title="Analytics"
        meta={data ? `xyra.dev, first-party · ${window.label} · ${fmtAgo(data.generatedAt)}` : "xyra.dev, first-party"}
        actions={
          <RangeControl
            options={RANGE_OPTIONS}
            value={window.preset}
            custom={{ start: window.startDateCT, end: window.endDateCT }}
          />
        }
      />

      {error ? (
        <Card>
          <EmptyState title="Couldn't load analytics" hint={<code className="font-mono text-[12px]">{error}</code>} />
        </Card>
      ) : !data ? (
        <Card>
          <EmptyState title="Site database isn't connected" hint="Set SUPABASE_SERVICE_ROLE_KEY for this environment." />
          <Details label="How to fix" bare>
            <p className="text-[13px] text-ui-fg-2">
              Analytics reads xyra.dev&apos;s own Supabase (analytics_events) with the service-role key, and accounts from the app project with
              APP_SUPABASE_SERVICE_ROLE_KEY. Both are server-only.
            </p>
          </Details>
        </Card>
      ) : (
        <AnalyticsView data={data} />
      )}
    </Page>
  );
}
