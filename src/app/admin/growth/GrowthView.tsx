import {
  ActionList,
  BarList,
  DataTable,
  Grid,
  KpiRow,
  KpiTile,
  Notice,
  Overview,
  Section,
  SourceBadge,
  Stack,
  count,
  doThis,
  fmtInt,
  fmtPct,
  fmtOf,
  sourceColor,
  SMALL_N,
  type Action,
  type BarListItem,
  type Column,
  type Row,
} from "../_ui";
import { channelLabel } from "@/lib/classifySource";
import type { GrowthData } from "./data";
import { TOP_REFERRER_MIN, WAIT_DAYS, candidateStatus, channelOf, isInvited } from "./model";
import Candidates from "./Candidates";

// Growth: who on the old waitlist should we invite next?
// Server component (tiles, Do this, source + referrer lists); the candidates
// table is the one client island because it filters and selects.

const DAY = 86_400_000;

/** Monday-start weekly counts for the last `weeks` weeks (UTC is fine at this grain). */
function weekly(times: number[], now: number, weeks = 12): number[] {
  const out = new Array<number>(weeks).fill(0);
  for (const t of times) {
    const i = weeks - 1 - Math.floor((now - t) / (7 * DAY));
    if (i >= 0 && i < weeks) out[i]++;
  }
  return out;
}

export default function GrowthView({ data, view }: { data: GrowthData; view: string | undefined }) {
  const now = data.generatedAt;
  const users = data.users.map((u) => ({ u, s: candidateStatus(u) }));
  const total = data.total;
  const ts = (iso: string | null) => (iso ? Date.parse(iso) : NaN);
  const in30 = (iso: string | null) => now - ts(iso) < 30 * DAY;

  const applied = users.filter(({ u }) => u.alphaAppliedAt);
  const invited = users.filter(({ s }) => isInvited(s));
  const withAccount = users.filter(({ s }) => s === "in");
  const waiting = users.filter(({ s }) => s === "waiting");
  const waitingOld = waiting.filter(({ u }) => now - ts(u.alphaAppliedAt) > WAIT_DAYS * DAY);
  const oldestDays = waiting.length ? Math.floor(Math.max(...waiting.map(({ u }) => now - ts(u.alphaAppliedAt))) / DAY) : 0;
  const topReferrers = users.filter(({ u, s }) => u.referralCount >= TOP_REFERRER_MIN && !isInvited(s) && s !== "declined");
  const drift = data.leaderboard.filter((r) => r.referralCount !== r.rewardReferrals);

  const joined30 = users.filter(({ u }) => in30(u.createdAt)).length;
  const applied30 = applied.filter(({ u }) => in30(u.alphaAppliedAt)).length;
  const invited30 = users.filter(({ u }) => in30(u.alphaInvitedAt)).length;

  // ── Do this ────────────────────────────────────────────────────────────────
  const actions: Action[] = doThis(
    waitingOld.length > 0 && {
      id: "waiting",
      tone: "warn",
      text: `Invite ${count(waitingOld.length, "applicant")} waiting 7d+`,
      metric: `oldest ${oldestDays}d`,
      href: "?view=waiting#candidates",
    },
    waitingOld.length === 0 && waiting.length > 0 && {
      id: "new-applicants",
      tone: "info",
      text: `Review ${count(waiting.length, "new applicant")}`,
      metric: `${waiting.length} waiting`,
      href: "?view=waiting#candidates",
    },
    topReferrers.length > 0 && {
      id: "referrers",
      tone: "good",
      text: `Invite ${topReferrers.length === 1 ? "your top referrer" : `${topReferrers.length} top referrers`}`,
      metric: `${TOP_REFERRER_MIN}+ refs, not invited`,
      href: "?view=referrers#candidates",
    },
    drift.length > 0 && {
      id: "drift",
      tone: "info",
      text: `Check ${count(drift.length, "referral count")} that drifted`,
      metric: `${drift.length} differ`,
      href: "#leaderboard",
    },
  );

  // ── where the waitlist came from ───────────────────────────────────────────
  const bySource = new Map<string, { n: number; applied: number }>();
  for (const { u } of users) {
    const ch = channelOf(u.source);
    const b = bySource.get(ch) ?? { n: 0, applied: 0 };
    b.n++;
    if (u.alphaAppliedAt) b.applied++;
    bySource.set(ch, b);
  }
  const sourceItems: BarListItem[] = Array.from(bySource.entries())
    .sort((a, b) => b[1].n - a[1].n)
    .map(([ch, b]) => ({
      key: ch,
      label: <SourceBadge source={ch} label={channelLabel(ch)} />,
      value: b.n,
      secondary: `${b.applied} applied`,
      color: sourceColor(ch),
    }));

  // ── referral leaderboard ───────────────────────────────────────────────────
  const refItems: BarListItem[] = data.leaderboard.map((r) => ({
    key: r.email,
    label: r.name || r.email,
    value: r.referralCount,
    color: sourceColor("referral"),
  }));
  const lbCols: Column[] = [
    { key: "rank", header: "#", numeric: true },
    { key: "who", header: "Name", sortable: true },
    { key: "code", header: "Ref code", hideBelow: "sm" },
    { key: "count", header: "Reward count", numeric: true, sortable: true },
    { key: "re", header: "Recomputed", numeric: true, sortable: true },
  ];
  const lbRows: Row[] = data.leaderboard.map((r, i) => ({
    id: r.email,
    cells: {
      rank: <span className="text-ui-muted">{i + 1}</span>,
      who: (
        <div className="min-w-0 leading-[18px]">
          <div className="truncate">{r.name ?? "—"}</div>
          <div className="truncate text-[12px] text-ui-muted">{r.email}</div>
        </div>
      ),
      code: r.refCode ? <span className="font-mono text-[12px] text-ui-fg-2">{r.refCode}</span> : null,
      count: fmtInt(r.referralCount),
      re: r.rewardReferrals !== r.referralCount ? <span className="font-medium text-ui-warn">{fmtInt(r.rewardReferrals)} ≠</span> : <span className="text-ui-muted">{fmtInt(r.rewardReferrals)}</span>,
    },
    sort: { who: r.name ?? r.email, count: r.referralCount, re: r.rewardReferrals },
  }));

  const appliedFoot = applied.length < SMALL_N ? `${fmtOf(applied.length, total)} on the list` : `${fmtPct(applied.length / Math.max(1, total))} of the list`;

  return (
    <>
      {!data.alphaFieldsAvailable && (
        <Notice tone="warn" more={<p>Apply section 7 of supabase/setup.sql (alpha_status, alpha_invited_at, admin_notes). Everything else works without it.</p>}>
          Alpha status columns are missing, so invites and notes can&apos;t show.
        </Notice>
      )}
      {!data.applicationFieldsAvailable && (
        <Notice tone="warn" more={<p>Apply section 14 of supabase/setup.sql (alpha_applied_at, alpha_whats_up, alpha_why, alpha_pay_ok). Until then /apply can&apos;t save.</p>}>
          Application columns are missing, so applicants can&apos;t show.
        </Notice>
      )}
      {!data.accountsChecked && (
        <Notice more={<p>Add APP_SUPABASE_SERVICE_ROLE_KEY so waitlist people who already have an app account show as &quot;in xyra&quot;.</p>}>
          App accounts not checked: someone already in may show as waiting.
        </Notice>
      )}

      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="Waitlist"
              value={fmtInt(total)}
              info="Everyone on the site's waitlist table, including people who applied through /apply."
              delta={{ value: joined30, base: total, vs: "in 30d" }}
              spark={{ values: weekly(users.map(({ u }) => ts(u.createdAt)), now), partialLast: true, label: "Waitlist joins per week, last 12 weeks" }}
            />
            <KpiTile
              label="Applied"
              value={fmtInt(applied.length)}
              info="Filled in the /apply form (what they're up to, why xyra, $10 to test)."
              delta={{ value: applied30, base: applied.length, vs: "in 30d" }}
              foot={appliedFoot}
              href="?view=applied#candidates"
            />
            <KpiTile
              label="Invited"
              value={fmtInt(invited.length)}
              info="alpha_status invited or selected, an invite sent, or they already have an app account."
              delta={{ value: invited30, base: invited.length, vs: "in 30d" }}
              foot={data.accountsChecked ? `${withAccount.length} have an account` : undefined}
              href="?view=invited#candidates"
            />
            <KpiTile
              label="Waiting"
              value={fmtInt(waiting.length)}
              info="Applied, not invited, no app account yet."
              foot={waiting.length ? `${waitingOld.length} over a week · oldest ${oldestDays}d` : "queue is empty"}
              attention={waiting.length > 0}
              href="?view=waiting#candidates"
            />
          </KpiRow>
        }
        actions={<ActionList items={actions} empty="Nothing waiting: every applicant has been invited" />}
      />

      <Stack>
        <Grid>
          <Section title="Where the waitlist came from" info="First touch on the waitlist row, from the shared source model. 'Applied' = filled in /apply." aside={count(sourceItems.length, "channel")}>
            <BarList items={sourceItems} limit={6} labelHeader="Source" valueHeader="People" secondaryHeader="Applied" empty="Nobody on the waitlist yet" />
          </Section>
          <Section
            id="leaderboard"
            title="Top referrers"
            info="Waitlist reward credit (referral_count, first referral wins), not marketing attribution. App invite links live on Referrals."
            aside={count(data.leaderboard.length, "referrer")}
            detailsLabel="Leaderboard"
            details={<DataTable columns={lbCols} rows={lbRows} defaultSort={{ key: "count", dir: "desc" }} caption="Referral leaderboard" maxHeight="420px" />}
          >
            <BarList items={refItems} limit={6} labelHeader="Referrer" valueHeader="Refs" empty="No waitlist referrals yet" />
          </Section>
        </Grid>

        <Candidates
          key={view ?? "all"}
          users={data.users}
          now={now}
          initialView={view}
          alphaFieldsAvailable={data.alphaFieldsAvailable}
          applicationFieldsAvailable={data.applicationFieldsAvailable}
          sources={data.sources}
          campaigns={data.campaigns}
        />
      </Stack>
    </>
  );
}
