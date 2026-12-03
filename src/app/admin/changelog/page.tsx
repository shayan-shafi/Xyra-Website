export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import { Card, Details, EmptyState, Page, PageHeader } from "../_ui";
import { fetchChangelogData } from "./data";
import ChangelogDashboard from "./ChangelogDashboard";

export const metadata: Metadata = { title: "Changelog" };

export default async function ChangelogPage() {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) {
    return <LoginForm />;
  }

  let data: Awaited<ReturnType<typeof fetchChangelogData>> | null = null;
  let error: string | null = null;
  try {
    data = await fetchChangelogData();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  if (data && !data.tableMissing) {
    return (
      <Page>
        <ChangelogDashboard data={data} now={Date.now()} />
      </Page>
    );
  }

  return (
    <Page>
      <PageHeader title="Changelog" meta="Releases from ship_events" />
      <Card>
        {error ? (
          <EmptyState title="Couldn't load releases" hint={<code className="font-mono text-[12px]">{error}</code>} />
        ) : (
          <>
            <EmptyState title="Changelog table isn't set up yet" hint="Run the ship_events migration, then set the ingest secret." />
            <Details label="How to fix" bare>
              <p className="text-[13px] text-ui-fg-2">
                Run <code className="font-mono text-[12px]">supabase/2026-11-14-ship-events.sql</code> once in the website project&apos;s
                SQL editor, then set <code className="font-mono text-[12px]">CHANGELOG_INGEST_SECRET</code> in Vercel and in{" "}
                <code className="font-mono text-[12px]">~/.xyra-changelog-secret</code>.
              </p>
            </Details>
          </>
        )}
      </Card>
    </Page>
  );
}
