export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import { StripeAdminError } from "@/lib/stripeAdmin";
import LoginForm from "../analytics/LoginForm";
import { Card, Details, EmptyState, Page, PageHeader, RangeControl, fmtAgo } from "../_ui";
import { fetchRevenueData, RANGES, type RangeKey } from "./data";
import RevenueView from "./RevenueView";

export const metadata: Metadata = { title: "Revenue" };

const RANGE_OPTIONS = RANGES.map((r) => ({
  key: r.key,
  label: r.key === "all" ? "All" : r.key === "365" ? "12m" : `${r.key}d`,
  title: r.label,
}));

export default async function RevenuePage({ searchParams }: { searchParams: { range?: string } }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) {
    return <LoginForm />;
  }

  const range = (RANGES.find((r) => r.key === searchParams.range)?.key ?? "30") as RangeKey;
  let data: Awaited<ReturnType<typeof fetchRevenueData>> = null;
  let error: string | null = null;
  try {
    data = await fetchRevenueData(range);
  } catch (e) {
    error = e instanceof StripeAdminError || e instanceof Error ? e.message : String(e);
  }

  return (
    <Page>
      <PageHeader
        title="Revenue"
        meta={data ? `Live from Stripe · ${fmtAgo(data.generatedAt)}` : "Stripe"}
        actions={<RangeControl options={RANGE_OPTIONS} value={range} />}
      />

      {error ? (
        <Card>
          <EmptyState
            title="Stripe refused the request"
            hint={<code className="font-mono text-[12px]">{error}</code>}
          />
          <Details label="How to fix" bare>
            <p className="text-[13px] text-ui-fg-2">
              The restricted key needs <strong>Read</strong> on Charges, Balance transactions, Customers, Subscriptions, Coupons and Invoices.
            </p>
          </Details>
        </Card>
      ) : !data ? (
        <Card>
          <EmptyState title="Stripe isn't connected" hint="Add a read-only STRIPE_ADMIN_KEY in Vercel and redeploy." />
          <Details label="How to fix" bare>
            <p className="text-[13px] text-ui-fg-2">
              Stripe → Developers → API keys → Create restricted key with <strong>Read</strong> on Charges, Balance transactions, Customers,
              Subscriptions, Coupons and Invoices, and nothing else. Save it as <code className="font-mono text-[12px]">STRIPE_ADMIN_KEY</code> in
              Vercel (xyra-website → Production).
            </p>
          </Details>
        </Card>
      ) : (
        <RevenueView data={data} />
      )}
    </Page>
  );
}
