export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import { Card, EmptyState, Page, PageHeader, RangeControl, fmtAgo } from "../_ui";
import { fetchReferralsData, RANGES, type RangeKey } from "./data";
import ReferralsView from "./ReferralsView";

// /admin/referrals: friends' invite links, club/shared promo codes and trial
// codes, and who joined with each. All from the app's database (see data.ts).

export const metadata: Metadata = { title: "Referrals" };

const RANGE_OPTIONS = RANGES.map((r) => ({ key: r.key, label: r.days ? `${r.days}d` : "All", title: r.label }));

export default async function ReferralsPage({ searchParams }: { searchParams: { range?: string } }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) return <LoginForm />;

  const range = (RANGES.find((r) => r.key === searchParams.range)?.key ?? "30") as RangeKey;
  let data: Awaited<ReturnType<typeof fetchReferralsData>> = null;
  let error: string | null = null;
  try {
    data = await fetchReferralsData();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  return (
    <Page>
      <PageHeader
        title="Referrals"
        meta={data ? `App database · ${fmtAgo(data.generatedAt)}` : "App database"}
        actions={<RangeControl options={RANGE_OPTIONS} value={range} />}
      />
      {error ? (
        <Card>
          <EmptyState title="Couldn't read the app database" hint={<code className="font-mono text-[12px]">{error}</code>} />
        </Card>
      ) : !data ? (
        <Card>
          <EmptyState title="The app database isn't connected" hint="Add APP_SUPABASE_SERVICE_ROLE_KEY in Vercel and redeploy." />
        </Card>
      ) : (
        <ReferralsView data={data} range={range} />
      )}
    </Page>
  );
}
