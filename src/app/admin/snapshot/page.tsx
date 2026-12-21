export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import { SNAPSHOT_RANGES } from "@/lib/kpiWindows";
import { internalTestRecipients } from "@/lib/emailTestRecipients";
import LoginForm from "../analytics/LoginForm";
import { LoadError, Page, PageHeader, RangeControl, fmtAgo } from "../_ui";
import { loadSnapshot, type SnapshotPayload } from "./load";
import SnapshotView from "./SnapshotView";
import Scorecard from "./Scorecard";
import { loadScorecard, type ScorecardData } from "./scorecardData";

// /admin/snapshot: the company KPIs at a glance for a period, how they moved
// against the period before, the 12-week trend, what we shipped, and the
// investor update email built from all of it. Numbers come from the other
// tabs' own loaders (src/lib/kpiSnapshot.ts says which).

export const metadata: Metadata = { title: "Snapshot" };

const RANGE_OPTIONS = SNAPSHOT_RANGES.map((r) => ({ key: r.key, label: r.label, title: r.title }));

type Search = { range?: string; start?: string; end?: string; demo?: string };

export default async function SnapshotPage({ searchParams }: { searchParams: Search }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) {
    return <LoginForm />;
  }

  const demo = searchParams.demo === "1";
  let data: SnapshotPayload | null = null;
  let error: string | null = null;
  // The goals scorecard has its own period and loads beside the snapshot: one failing never blanks the other.
  const scorecardP: Promise<ScorecardData | null> = demo
    ? Promise.resolve(null)
    : loadScorecard().catch((e) => {
        console.error("admin/snapshot/scorecard:", e);
        return null;
      });
  try {
    data = await loadSnapshot(searchParams, demo);
  } catch (e) {
    console.error("admin/snapshot:", e);
    error = e instanceof Error ? e.message : String(e);
  }
  const scorecard = await scorecardP;

  const range = data?.range;
  return (
    <Page>
      <PageHeader
        title="Snapshot"
        meta={
          data
            ? `${demo ? "Sample data · " : ""}${data.range.label}${data.range.partial ? " (so far)" : ""} vs ${data.range.prev.label} · Chicago time · ${fmtAgo(data.snapshot.generatedAt)}`
            : "Company KPIs"
        }
        actions={
          <>
            <span className="text-[12px] text-ui-muted" title="The founders' daily and weekly digest emails, as they'd go out now (nothing is sent)">
              Digest emails:{" "}
              <a className="text-ui-accent-text hover:underline" href={`/admin/snapshot/digest-preview?kind=daily${demo ? "&demo=1" : ""}`}>
                daily
              </a>
              {" · "}
              <a className="text-ui-accent-text hover:underline" href={`/admin/snapshot/digest-preview?kind=weekly${demo ? "&demo=1" : ""}`}>
                weekly
              </a>
            </span>
            <RangeControl
              options={RANGE_OPTIONS}
              value={range?.key ?? "lastweek"}
              custom={{ start: range?.key === "custom" ? range.fromDay : searchParams.start, end: range?.key === "custom" ? range.toDay : searchParams.end }}
            />
          </>
        }
      />
      {scorecard && (
        <div className="mb-5">
          <Scorecard data={scorecard} />
        </div>
      )}
      {error || !data ? (
        <LoadError what="the snapshot" error={error ?? "No data"} />
      ) : (
        <SnapshotView data={data} sendsEnabled={process.env.ENABLE_GROWTH_EMAIL_SENDS === "true"} testRecipients={internalTestRecipients()} />
      )}
    </Page>
  );
}
