export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import { Card, Details, EmptyState, Page, PageHeader, RangeControl, fmtAgo, fmtInt } from "../_ui";
import { fetchUsersData, type UsersData } from "./data";
import { USER_RANGES, type UserRangeKey } from "./signups";
import { sampleUsers } from "./sample";
import UsersView from "./UsersView";

export const metadata: Metadata = { title: "Users" };

const RANGE_OPTIONS = USER_RANGES.map((r) => ({ key: r.key, label: r.label, title: `Signups in the last ${r.days} days` }));

export default async function UsersPage({ searchParams }: { searchParams: { range?: string; demo?: string } }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) {
    return <LoginForm />;
  }

  const range = (USER_RANGES.find((r) => r.key === searchParams.range)?.key ?? "7") as UserRangeKey;
  // ?demo=1 renders synthetic people (no database read) to check the layout.
  const demo = searchParams.demo === "1";
  let data: UsersData | null = null;
  let error: string | null = null;
  try {
    data = demo ? sampleUsers() : await fetchUsersData();
  } catch (e) {
    console.error("admin/users:", e);
    error = e instanceof Error ? e.message : String(e);
  }

  return (
    <Page>
      <PageHeader
        title="Users"
        meta={
          data
            ? `${demo ? "Sample data · " : ""}${fmtInt(data.overview.accounts)} accounts · team & test excluded · ${fmtAgo(data.generatedAt)}`
            : "Xyra app database"
        }
        actions={<RangeControl options={RANGE_OPTIONS} value={range} label="Signup period" />}
      />
      {error ? (
        <Card>
          <EmptyState title="Couldn't load users" hint={<code className="font-mono text-[12px]">{error}</code>} />
        </Card>
      ) : !data ? (
        <Card>
          <EmptyState title="The app database isn't connected" hint="Add the app project's service-role key in Vercel and redeploy." />
          <Details label="How to fix" bare>
            <p className="text-[13px] text-ui-fg-2">
              This tab reads accounts and activity from the xyra <strong>app</strong> Supabase project. Set{" "}
              <code className="font-mono text-[12px]">APP_SUPABASE_SERVICE_ROLE_KEY</code> (and <code className="font-mono text-[12px]">APP_SUPABASE_URL</code> if it
              differs) in <code className="font-mono text-[12px]">.env.local</code> and Vercel → Production. Server-only: never expose it to the browser.
            </p>
          </Details>
        </Card>
      ) : (
        <UsersView data={data} range={range} />
      )}
    </Page>
  );
}
