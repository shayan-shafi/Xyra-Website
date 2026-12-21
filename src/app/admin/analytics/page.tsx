export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import {
  LoadError,
  NotConnected,
  Page,
  PageHeader,
  RangeControl,
  fmtAgo,
} from "../_ui";
import { fetchDashboardData, resolveWindow, type DashboardData } from "./data";
import LoginForm from "./LoginForm";
import AnalyticsView from "./AnalyticsView";
import { goalInputsFrom, loadRangeInputs, loadScorecardBundle } from "../snapshot/scorecardData";
import { fetchExperiments } from "../experiments/data";
import { goalsWithExperiment } from "@/lib/experiments";
import type { GoalInputs } from "@/lib/goalActions";
import { buildHomeJourney } from "./homepage";
import { buildSite, siteActions, siteHeadline } from "./site";
import { SiteView } from "./SiteView";
import { sampleSiteEvents } from "./sampleSite";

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
  searchParams: { range?: string | string[]; start?: string | string[]; end?: string | string[]; demo?: string | string[] };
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

  // ?demo=1 renders the "Site: what's working" area from synthetic events (no database read) to check the layout.
  if (first(searchParams.demo) === "1") {
    const events = sampleSiteEvents(30, 7);
    const site = buildSite(events);
    const j = buildHomeJourney(events);
    return (
      <Page>
        <PageHeader title="Analytics" meta="Sample data · not real visits · Site area only" />
        <SiteView site={site} prev={siteHeadline(sampleSiteEvents(30, 3, Date.UTC(2026, 10, 14)))} j={j} actions={siteActions(site, j)} vs="vs prev 30d" />
      </Page>
    );
  }

  let data: DashboardData | null = null;
  let error: string | null = null;
  // "Do this, by goal" reads the scorecard's own period beside the page's range; if it fails, the old list shows instead.
  const goalsP: Promise<Omit<GoalInputs, "siteActions"> | null> = Promise.all([loadScorecardBundle(), fetchExperiments().catch(() => ({ rows: [] })), loadRangeInputs(window)])
    .then(([b, x, range]) => goalInputsFrom(b, goalsWithExperiment(x.rows), range))
    .catch((e) => {
      console.error("admin/analytics/goals:", e);
      return null;
    });
  try {
    data = await fetchDashboardData(window);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const goals = await goalsP;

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
        <LoadError what="analytics" error={error} />
      ) : !data ? (
        <NotConnected source="site">
          Analytics reads xyra.dev&apos;s own Supabase (analytics_events) with the service-role key, and accounts from the app project with
          APP_SUPABASE_SERVICE_ROLE_KEY. Both are server-only.
        </NotConnected>
      ) : (
        <AnalyticsView data={data} goals={goals} />
      )}
    </Page>
  );
}
