export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import { LoadError, NotConnected, Page, PageHeader, RangeControl, fmtAgo } from "../_ui";
import { RANGES, type RangeKey } from "../referrals/data";
import { fetchCodesData } from "./data";
import CodesView from "./CodesView";

// /admin/codes: make promo codes (one per video: "use code X for 50 extra
// memories") and see which ones bring signups. Reads and writes the APP's
// promo_codes; the video note lives in the site db (notes.ts).
// The content factory links here prefilled: /admin/codes?video=<slug>&label=<title>&bonus=100

export const metadata: Metadata = { title: "Codes" };

const RANGE_OPTIONS = RANGES.map((r) => ({ key: r.key, label: r.days ? `${r.days}d` : "All", title: r.label }));
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function CodesPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) return <LoginForm />;

  const range = (RANGES.find((r) => r.key === one(searchParams.range))?.key ?? "30") as RangeKey;
  const initial = { video: one(searchParams.video), title: one(searchParams.label), bonus: one(searchParams.bonus) };
  let data: Awaited<ReturnType<typeof fetchCodesData>> = null;
  let error: string | null = null;
  try {
    data = await fetchCodesData();
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  return (
    <Page>
      <PageHeader
        title="Codes"
        meta={data ? `App database · ${fmtAgo(data.generatedAt)}` : "App database"}
        actions={<RangeControl options={RANGE_OPTIONS} value={range} />}
      />
      {error ? (
        <LoadError what="the app database" error={error} />
      ) : !data ? (
        <NotConnected source="app" />
      ) : (
        <CodesView data={data} range={range} initial={initial} />
      )}
    </Page>
  );
}
