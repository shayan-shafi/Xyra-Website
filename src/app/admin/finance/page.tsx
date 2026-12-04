export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import { Card, EmptyState, LoadError, NotConnected, Page, PageHeader, RangeControl, fmtAgo } from "../_ui";
import { fetchFinanceData, RANGES, type RangeKey } from "./data";
import FinanceView from "./FinanceView";
import { sampleFinance } from "./sample";
import { SyncNow } from "./FinanceActions";

export const metadata: Metadata = { title: "Finance" };

const RANGE_OPTIONS = RANGES.map((r) => ({
  key: r.key,
  label: r.key === "all" ? "All" : r.key === "365" ? "12m" : r.key === "mtd" ? "This month" : r.key === "lastmonth" ? "Last month" : `${r.key}d`,
  title: r.label,
}));

export default async function FinancePage({ searchParams }: { searchParams: { range?: string; cat?: string; vendor?: string; demo?: string } }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) {
    return <LoginForm />;
  }

  const range = (RANGES.find((r) => r.key === searchParams.range)?.key ?? "mtd") as RangeKey;
  const filter = { cat: searchParams.cat?.slice(0, 40) || undefined, vendor: searchParams.vendor?.slice(0, 80) || undefined };
  let load: Awaited<ReturnType<typeof fetchFinanceData>> | null = null;
  let error: string | null = null;
  // ?demo=1 renders synthetic Brex history (no Brex or database read) to check the layout.
  const demo = searchParams.demo === "1";
  try {
    load = demo ? { state: "ok", data: sampleFinance(range) } : await fetchFinanceData(range);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const data = load?.state === "ok" ? load.data : null;

  return (
    <Page>
      <PageHeader
        title="Finance"
        meta={demo ? "Sample data · not your Brex" : data?.lastRun ? `Brex · synced ${fmtAgo(data.lastRun.finishedAt ?? data.lastRun.startedAt)}` : "Brex"}
        actions={<RangeControl options={RANGE_OPTIONS} value={range} />}
      />

      {error ? (
        <LoadError what="finance" error={error} />
      ) : load?.state === "not-connected" ? (
        <NotConnected source="brex">
          <ol className="list-decimal space-y-1 pl-4">
            <li>
              Brex → Developer → <strong>Create token</strong>. Give it only <code className="font-mono text-[12px]">accounts.cash.readonly</code>,{" "}
              <code className="font-mono text-[12px]">accounts.card.readonly</code>, <code className="font-mono text-[12px]">transactions.cash.readonly</code> and{" "}
              <code className="font-mono text-[12px]">transactions.card.readonly</code>. Nothing that can move money.
            </li>
            <li>
              Save it as <code className="font-mono text-[12px]">BREX_API_TOKEN</code> in Vercel (xyra-website → Production) and redeploy.
            </li>
            <li>Come back here and press Sync now. The daily cron keeps the token alive (Brex retires tokens after 90 days unused).</li>
          </ol>
        </NotConnected>
      ) : load?.state === "setup" ? (
        <Card>
          <EmptyState
            title="Finance tables aren't set up yet"
            hint={
              <>
                Run <code className="font-mono text-[12px]">supabase/migrations/2026-12-04-admin-finance.sql</code> in the site Supabase project (SQL editor), then reload.
              </>
            }
          />
        </Card>
      ) : data && !data.hasData ? (
        <Card>
          <EmptyState title="Brex is connected, nothing synced yet" hint="The first sync reads every settled card and cash transaction. Takes a few seconds." action={<SyncNow label="Sync Brex now" />} />
        </Card>
      ) : data ? (
        <FinanceView data={data} filter={filter} demo={demo} />
      ) : null}
    </Page>
  );
}
