export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import { Card, Details, EmptyState, Page, PageHeader, RangeControl, cx, fmtAgo } from "../_ui";
import { fetchRetentionData } from "./data";
import { resolveWindow, signedUpIn, type RetentionData } from "./metrics";
import { sampleRetention } from "./sample";
import RetentionView from "./RetentionView";

export const metadata: Metadata = { title: "Retention" };

const RANGE_OPTIONS = [
  { key: "30", label: "30d", title: "Signed up in the last 30 days" },
  { key: "60", label: "60d", title: "Signed up in the last 60 days" },
  { key: "90", label: "90d", title: "Signed up in the last 90 days" },
  { key: "all", label: "All", title: "Everyone" },
];

type Search = { range?: string; start?: string; end?: string; team?: string; demo?: string };

export default async function RetentionPage({ searchParams }: { searchParams: Search }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) {
    return <LoginForm />;
  }

  // ?demo=1 renders synthetic people (no database read) to check the layout.
  const demo = searchParams.demo === "1";
  const team = searchParams.team === "1";
  let data: RetentionData | null = null;
  let error: string | null = null;
  try {
    data = demo ? sampleRetention() : await fetchRetentionData();
  } catch (e) {
    console.error("admin/retention:", e);
    error = e instanceof Error ? e.message : String(e);
  }

  const now = data ? new Date(data.generatedAt).getTime() : Date.now();
  const w = resolveWindow(searchParams.range, searchParams.start, searchParams.end, now);
  const custom = !!(searchParams.start && searchParams.end && w.label.includes("–"));
  const rangeValue = custom ? "custom" : (RANGE_OPTIONS.find((o) => o.key === searchParams.range)?.key ?? "90");
  const pool = data ? data.users.filter((u) => team || !u.internal) : [];
  const users = pool.filter((u) => signedUpIn(u, w.from, w.to));
  const prevUsers = w.prev ? pool.filter((u) => signedUpIn(u, w.prev!.from, w.prev!.to)) : null;
  const teamN = data ? data.users.filter((u) => u.internal).length : 0;

  // Team toggle keeps every other param.
  const toggled = new URLSearchParams(Object.entries(searchParams).filter(([k, v]) => k !== "team" && typeof v === "string") as [string, string][]);
  if (!team) toggled.set("team", "1");
  const teamHref = `/admin/retention${toggled.toString() ? `?${toggled}` : ""}`;

  return (
    <Page>
      <PageHeader
        title="Retention"
        meta={data ? `${demo ? "Sample data · " : ""}${users.length} signups in ${w.label}${team ? " · team included" : ""} · ${fmtAgo(data.generatedAt)}` : "Xyra app database"}
        actions={
          <>
            <RangeControl options={RANGE_OPTIONS} value={rangeValue} label="Signed up in" custom={{ start: searchParams.start, end: searchParams.end }} />
            {data && teamN > 0 && (
              <Link
                href={teamHref}
                scroll={false}
                className={cx("rounded-md px-2 py-1 text-[13px] font-medium", team ? "bg-ui-sunken text-ui-fg" : "text-ui-fg-2 hover:text-ui-fg")}
                title="Team and test accounts are left out unless this is on"
              >
                {team ? `Hide team (${teamN})` : `Include team (${teamN})`}
              </Link>
            )}
          </>
        }
      />
      {error ? (
        <Card>
          <EmptyState title="Couldn't load retention" hint={<code className="font-mono text-[12px]">{error}</code>} />
        </Card>
      ) : !data ? (
        <Card>
          <EmptyState title="The app database isn't connected" hint="Add the app project's service-role key in Vercel and redeploy." />
          <Details label="How to fix" bare>
            <p className="text-[13px] text-ui-fg-2">
              Retention reads accounts and activity from the xyra <strong>app</strong> Supabase project. Set{" "}
              <code className="font-mono text-[12px]">APP_SUPABASE_SERVICE_ROLE_KEY</code> (the same key the Users tab uses) in{" "}
              <code className="font-mono text-[12px]">.env.local</code> and Vercel → Production, then redeploy.
            </p>
          </Details>
        </Card>
      ) : (
        <RetentionView users={users} prevUsers={prevUsers} window={w} now={now} activationLive={data.activationLive} />
      )}
    </Page>
  );
}
