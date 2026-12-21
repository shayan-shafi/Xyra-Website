export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import { Card, EmptyState, LoadError, NotConnected, Page, PageHeader, dayKey } from "../_ui";
import { fetchExperiments } from "./data";
import ExperimentsLog from "./ExperimentsLog";

export const metadata: Metadata = { title: "Experiments" };

export default async function ExperimentsPage({ searchParams }: { searchParams: { goal?: string } }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) return <LoginForm />;

  let data: Awaited<ReturnType<typeof fetchExperiments>> | null = null;
  let error: string | null = null;
  try {
    data = await fetchExperiments();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  const header = <PageHeader title="Experiments" meta="Change X → expect step Y from A% to B%, written before it ships" />;
  if (error || !data) return <Page>{header}<LoadError what="experiments" error={error ?? "unknown"} /></Page>;
  if (data.notConnected) return <Page>{header}<NotConnected source="site" /></Page>;
  if (data.tableMissing) {
    return (
      <Page>
        {header}
        <Card>
          <EmptyState
            title="The experiments table isn't set up yet"
            hint={<>Run <code className="font-mono text-[12px]">supabase/migrations/2026-12-21-admin-experiments.sql</code> once in the website project.</>}
          />
        </Card>
      </Page>
    );
  }
  return (
    <Page>
      {header}
      <ExperimentsLog rows={data.rows} today={dayKey(Date.now())} goal={searchParams.goal ?? null} />
    </Page>
  );
}
