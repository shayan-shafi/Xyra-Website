import {
  ActionList,
  Approx,
  BarList,
  DataTable,
  Details,
  EmptyState,
  Fields,
  Grid,
  KpiRow,
  KpiTile,
  Notice,
  Overview,
  Section,
  SMALL_N,
  SplitBar,
  Stack,
  TrendChart,
  doThis,
  fmtInt,
  fmtPct,
  type Column,
  type Row,
} from "../_ui";
import { fmtWait } from "../users/activation";
import { KIND_COLOR, KIND_LONG, TOUR_META } from "../users/ui";
import {
  cohortGrid,
  first72,
  firstActions,
  headline,
  ladder,
  predictors,
  rate,
  retentionRules,
  tourSplit,
  weeklyRates,
  type Ratio,
  type RetentionUser,
  type SignupWindow,
} from "./metrics";
import CohortSection from "./CohortSection";
import Tracker from "./Tracker";

// Retention: do new people come back, and what predicts it? Server component;
// cohort grain and the tracker are the only client islands.
// Band order (SPEC §1): 4 tiles → Do this → cohort grid → first action + tour
// → 72-hour tracker → Details (checkpoints, predictors, value ladder).

const share = (r: Ratio) => (r.of === 0 ? "—" : r.of < SMALL_N ? `${r.kept} of ${r.of}` : fmtPct(r.kept / r.of));
const ptsDelta = (cur: Ratio, prev: Ratio | null, vs: string | null) => {
  const a = rate(cur), b = prev ? rate(prev) : null;
  return a !== null && b !== null && vs ? { value: a - b, format: "pts" as const, base: Math.min(cur.of, prev!.of), vs } : undefined;
};

export default function RetentionView({
  users,
  prevUsers,
  window: w,
  now,
  activationLive,
}: {
  users: RetentionUser[];
  prevUsers: RetentionUser[] | null;
  window: SignupWindow;
  now: number;
  activationLive: boolean;
}) {
  if (users.length === 0) {
    return (
      <Section title="Retention">
        <EmptyState title={`No signups in ${w.label}`} hint="Pick a longer period." />
      </Section>
    );
  }

  const head = headline(users);
  const prevHead = prevUsers ? headline(prevUsers) : null;
  const week = cohortGrid(users, "week");
  const month = cohortGrid(users, "month");
  const pred = predictors(users);
  const f72 = first72(users);
  const lad = ladder(users);
  const firsts = firstActions(users);
  const tour = tourSplit(users);
  const actions = doThis(...retentionRules({ users, head, prevHead, grid: week.rows, pred, vs: w.vs }));

  const d1Spark = weeklyRates(users, (u) => u.act.backD1, now);
  const d7Spark = weeklyRates(users, (u) => u.act.backD7, now);

  // tour outcome → came back next day
  const byTour = (["completed", "skipped", "timed_out"] as const).map((k) => {
    const el = users.filter((u) => u.act.tour === k && u.act.backD1 !== null);
    return { k, d1: { kept: el.filter((u) => u.act.backD1).length, of: el.length } };
  });

  // predictors table
  const predCols: Column[] = [
    { key: "what", header: "In their first 72h they…", sortable: true },
    { key: "did", header: "Did it → stayed", numeric: true, sortable: true },
    { key: "not", header: "Didn't → stayed", numeric: true, sortable: true, hideBelow: "sm" },
    { key: "lift", header: "Lift", numeric: true, sortable: true },
  ];
  const predRows: Row[] = pred.rows.map((r) => {
    const a = r.didN ? r.didRetained / r.didN : null;
    const b = r.notN ? r.notRetained / r.notN : null;
    const small = r.didN < 5 || r.notN < 5;
    return {
      id: r.key,
      muted: small,
      cells: {
        what: (
          <span>
            {r.label}
            {small && <span className="ml-1.5 text-[12px] text-ui-muted">small sample</span>}
          </span>
        ),
        did: share({ kept: r.didRetained, of: r.didN }),
        not: share({ kept: r.notRetained, of: r.notN }),
        lift: a !== null && b !== null ? `${a - b >= 0 ? "+" : "−"}${Math.abs(Math.round((a - b) * 100))} pts` : "—",
      },
      sort: { what: r.label, did: a, not: b, lift: a !== null && b !== null && !small ? a - b : null },
    };
  });

  const tenure = lad.l3.tenure.filter((t) => t.reachedN > 0);

  return (
    <>
      {!activationLive && <Notice>Activation tracking isn&apos;t live yet: first action, AI and comebacks are inferred from activity.</Notice>}
      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="Back next day"
              value={<Approx on={head.derived.d1}>{share(head.d1)}</Approx>}
              info="Signups at least 48h old who were active again in hours 24–48 (app, AI or app open)."
              delta={ptsDelta(head.d1, prevHead?.d1 ?? null, w.vs)}
              spark={{ values: d1Spark, label: "Back next day, by signup week" }}
              foot={head.d1.of >= SMALL_N ? `${head.d1.kept} of ${head.d1.of}` : head.d1.of ? undefined : "no one 2 days old yet"}
            />
            <KpiTile
              label="Back in week 2"
              value={<Approx on={head.derived.d7}>{share(head.d7)}</Approx>}
              info="Signups at least 14 days old who were active on days 7–13."
              delta={ptsDelta(head.d7, prevHead?.d7 ?? null, w.vs)}
              spark={{ values: d7Spark, label: "Back in week 2, by signup week" }}
              foot={head.d7.of >= SMALL_N ? `${head.d7.kept} of ${head.d7.of}` : head.d7.of ? undefined : "no one 14 days old yet"}
            />
            <KpiTile
              label="Activated"
              value={share(head.activation)}
              info="Signups at least a day old that put anything in their brain, in the app or through an AI."
              delta={ptsDelta(head.activation, prevHead?.activation ?? null, w.vs)}
              foot={`${head.activation.of - head.activation.kept} never made anything`}
            />
            <KpiTile
              label="Time to first action"
              value={<Approx on={head.derived.first}>{fmtWait(head.medianFirstSecs)}</Approx>}
              info="Median time from signup to the first thing they made or connected."
              foot={prevHead?.medianFirstSecs != null ? `prev ${fmtWait(prevHead.medianFirstSecs)}` : "median"}
            />
          </KpiRow>
        }
        actions={<ActionList items={actions} empty="Nothing needs you: no one waiting in their first 72h, no cohort slipping" />}
      />

      <Stack>
        <CohortSection week={week} month={month} />

        <Grid>
          <Section
            id="first"
            title="What new people do first"
            info="Their first board, memory, note, chat, reminder or AI connection. Stayed = back in week 2, among people 14+ days old."
            aside={`${fmtInt(firsts.rows.reduce((n, r) => n + r.n, 0))} acted${firsts.none ? ` · ${firsts.none} didn't` : ""}${firsts.derived ? " · ≈" : ""}`}
          >
            <BarList
              labelHeader="First action"
              valueHeader="People"
              secondaryHeader="Stayed"
              items={firsts.rows.map((r) => ({
                key: r.kind,
                label: KIND_LONG[r.kind],
                value: r.n,
                color: KIND_COLOR[r.kind],
                secondary: r.d7.of ? share(r.d7) : "—",
              }))}
              empty="No first actions yet"
            />
          </Section>
          <Section id="tour" title="First-run tour" info="How the first-run tour ended, and how many of each group came back the next day." aside={tour.tracked ? `${tour.tracked} recorded` : undefined}>
            <SplitBar
              title="Outcome"
              parts={(["completed", "skipped", "timed_out"] as const).map((k) => ({ key: k, label: TOUR_META[k].label, n: tour[k], color: TOUR_META[k].color }))}
              empty={activationLive ? "No tour outcomes recorded in this period" : "Starts when tour tracking goes live"}
            />
            {tour.tracked > 0 && (
              <div className="mt-4">
                <Fields items={byTour.map((t) => ({ label: `${TOUR_META[t.k].label} → back next day`, value: t.d1.of ? share(t.d1) : "—" }))} />
              </div>
            )}
          </Section>
        </Grid>

        <Tracker users={users} now={now} />

        <div id="details" className="flex scroll-mt-16 flex-col gap-3">
          <Details label="First 72 hours" hint={`${f72.maturedN} people past 72h`}>
            <Grid>
              <div>
                <p className="mb-2 text-[13px] font-medium text-ui-fg-2">Checkpoints (independent, same base)</p>
                <BarList
                  items={f72.checkpoints.map((c) => ({ key: c.key, label: c.label, value: c.n, secondary: f72.maturedN ? share({ kept: c.n, of: f72.maturedN }) : "—" }))}
                  empty="No one has finished their first 72h"
                />
              </div>
              <div>
                <p className="mb-2 text-[13px] font-medium text-ui-fg-2">Active per 6 hours of life</p>
                <TrendChart
                  data={f72.buckets.map((b) => ({ x: `${b.from}h`, n: b.n }))}
                  x="label"
                  height={160}
                  series={[{ key: "n", label: "People active", kind: "bar", color: 1 }]}
                  label="People active in each 6-hour slice of their first 72 hours"
                />
              </div>
            </Grid>
          </Details>

          <Details label="What predicts staying" hint={pred.eligibleN ? `${pred.eligibleN} people 14+ days old` : "needs people 14+ days old"}>
            <p className="mb-2 text-[13px] text-ui-muted">Stayed = active on days 7–13. Correlation, not proof.</p>
            <div className="-mx-4 sm:-mx-5">
              <DataTable columns={predCols} rows={predRows} defaultSort={{ key: "lift", dir: "desc" }} empty="Needs people at least 14 days old" caption="Predictors of staying" />
            </div>
          </Details>

          <Details label="Value ladder">
            <div className="grid gap-5 lg:grid-cols-3">
              <div>
                <p className="mb-1 text-[13px] font-medium text-ui-fg">1 · Brain dump → organized action</p>
                <Fields
                  items={[
                    { label: "Dumped in first 72h", value: share({ kept: lad.l1.dumped72, of: lad.maturedN }) },
                    { label: "Signup → first dump", value: lad.l1.medianFirstDumpMin === null ? "—" : fmtWait(lad.l1.medianFirstDumpMin * 60) },
                    { label: "2nd session in 72h", value: share({ kept: lad.l1.second72, of: lad.maturedN }) },
                  ]}
                />
              </div>
              <div>
                <p className="mb-1 text-[13px] font-medium text-ui-fg">2 · Nudges and reminders</p>
                <Fields
                  items={[
                    { label: "Reminder in 72h", value: share({ kept: lad.l2.reminder72, of: lad.maturedN }) },
                    { label: "2nd reminder (their own)", value: share({ kept: lad.l2.reminderAgain72, of: lad.maturedN }) },
                    { label: "Nudges answered in 3h", value: share({ kept: lad.l2.nudgesAnswered, of: lad.l2.nudgesSent }) },
                    { label: "Push on", value: share({ kept: lad.l2.pushOn, of: lad.l2.accountsN }) },
                  ]}
                />
              </div>
              <div>
                <p className="mb-1 text-[13px] font-medium text-ui-fg">3 · Compounding memory</p>
                <Fields
                  items={[
                    { label: "Xyra knows something", value: share({ kept: lad.l3.usersWithFacts, of: lad.l3.accountsN }) },
                    { label: "Facts per known person", value: lad.l3.medianFacts === null ? "—" : `${Math.round(lad.l3.medianFacts)} median` },
                    { label: "10+ facts", value: fmtInt(lad.l3.deepMemoryN) },
                  ]}
                />
              </div>
            </div>
            <div className="mt-5">
              <p className="mb-2 text-[13px] font-medium text-ui-fg-2">Days used per week of life, among people still using it (memory compounding = bars hold or climb)</p>
              {tenure.length === 0 ? (
                <p className="text-[13px] text-ui-muted">Needs people at least a week old</p>
              ) : (
                <TrendChart
                  data={tenure.map((t) => ({ x: `Wk ${t.week}`, days: t.avgActiveDays === null ? null : Math.round(t.avgActiveDays * 10) / 10, facts: t.avgFacts === null ? null : Math.round(t.avgFacts) }))}
                  x="label"
                  height={170}
                  series={[{ key: "days", label: "Days used", kind: "bar", color: 1 }]}
                  label="Average days used per week of life, among people active that week"
                />
              )}
            </div>
          </Details>

          <Details label="How these numbers are counted">
            <ul className="list-disc space-y-1 pl-4 text-[13px] text-ui-fg-2">
              <li>Active = made something, opened the app, or had an outside AI use their brain (same as Users).</li>
              <li>Every clock starts at that person&apos;s signup; day 2 = hours 24–48, week 2 = days 7–13.</li>
              <li>A rate only counts people old enough to have had the chance.</li>
              <li>{activationLive ? "Tour, first action and AI come from the app's activation view; ≈ = inferred." : "Activation tracking isn't live yet: first action, AI and comebacks are inferred from activity (≈)."}</li>
              <li>Team and test accounts are excluded unless “Include team” is on.</li>
            </ul>
          </Details>
        </div>
      </Stack>
    </>
  );
}
