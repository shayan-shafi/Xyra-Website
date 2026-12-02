export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import { ButtonLink, Card, EmptyState, Page, PageHeader, fmtAgo, fmtInt } from "../_ui";
import { fetchGrowthData } from "./data";
import GrowthView from "./GrowthView";

// /admin/growth: the site waitlist as an alpha candidate list (who to invite
// next). Email Ops lives at /admin/growth/email and reads the recipients this
// page stages.

export const metadata: Metadata = { title: "Growth" };

export default async function GrowthPage({ searchParams }: { searchParams: { view?: string } }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) {
    return <LoginForm />;
  }

  let data: Awaited<ReturnType<typeof fetchGrowthData>> = null;
  let error: string | null = null;
  try {
    data = await fetchGrowthData();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  return (
    <Page>
      <PageHeader
        title="Growth"
        meta={data ? `Waitlist · ${fmtInt(data.total)} people · ${fmtAgo(data.generatedAt)}` : "Waitlist"}
        actions={
          <ButtonLink href="/admin/growth/email" size="sm">
            Email Ops →
          </ButtonLink>
        }
      />
      {error ? (
        <Card>
          <EmptyState title="Couldn't read the waitlist" hint={<code className="font-mono text-[12px]">{error}</code>} />
        </Card>
      ) : !data ? (
        <Card>
          <EmptyState title="The site database isn't connected" hint="Add SUPABASE_SERVICE_ROLE_KEY in Vercel and redeploy." />
        </Card>
      ) : (
        <GrowthView data={data} view={searchParams.view} />
      )}
    </Page>
  );
}
