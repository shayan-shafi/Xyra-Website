export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import { resolveWindow } from "../analytics/data";
import { ButtonLink, Card, EmptyState, Page, PageHeader, RangeControl, fmtAgo } from "../_ui";
import { fetchFunnelData, type FunnelData } from "./data";
import FunnelView from "./FunnelView";

// /admin/funnel: ad → xyra.dev → account → activated → paid, in one funnel.
// Server-rendered; the range and the team-accounts toggle are query params.

export const metadata: Metadata = { title: "Funnel" };

const RANGE_OPTIONS = [
  { key: "7d", label: "7d", title: "Last 7 days" },
  { key: "30d", label: "30d", title: "Last 30 days" },
  { key: "90d", label: "90d", title: "Last 90 days" },
  { key: "all", label: "All", title: "All time" },
];

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

export default async function FunnelPage({
  searchParams,
}: {
  searchParams: { range?: string | string[]; start?: string | string[]; end?: string | string[]; internal?: string | string[] };
}) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) return <LoginForm />;

  const start = first(searchParams.start);
  const end = first(searchParams.end);
  const range = first(searchParams.range) ?? "7d";
  const includeInternal = first(searchParams.internal) === "1";
  const w = resolveWindow({ range, start, end });

  let data: FunnelData | null = null;
  let error: string | null = null;
  try {
    data = await fetchFunnelData(w, includeInternal);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  const team = new URLSearchParams();
  if (w.preset === "custom" && w.startDateCT && w.endDateCT) {
    team.set("start", w.startDateCT);
    team.set("end", w.endDateCT);
  } else team.set("range", w.preset);
  if (!includeInternal) team.set("internal", "1");

  return (
    <Page>
      <PageHeader
        title="Funnel"
        meta={data ? `${w.label} · team ${includeInternal ? "included" : "left out"} · ${fmtAgo(data.generatedAt)}` : w.label}
        actions={
          <>
            <RangeControl options={RANGE_OPTIONS} value={w.preset} custom={{ start: w.startDateCT, end: w.endDateCT }} />
            <ButtonLink href={`/admin/funnel?${team.toString()}`} variant="ghost" size="sm">
              {includeInternal ? "Hide team" : "Show team"}
            </ButtonLink>
          </>
        }
      />

      {error ? (
        <Card>
          <EmptyState title="Couldn't load the funnel" hint={<code className="font-mono text-[12px]">{error}</code>} />
        </Card>
      ) : !data ? (
        <Card>
          <EmptyState title="Site database isn't connected" hint="Set SUPABASE_SERVICE_ROLE_KEY for this environment." />
        </Card>
      ) : (
        <FunnelView data={data} />
      )}
    </Page>
  );
}
