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
  doThis,
  fmtInt,
  fmtPct,
  type Column,
  type Row,
} from "../_ui";
import { fmtWait, type ActionKind } from "../users/activation";
import { KIND_COLOR, KIND_LONG, TOUR_META } from "../users/ui";
import {
  cohortGrid,
  firstActions,
  headline,
  predictors,
  rate,
  retentionRules,
  stayersVsLeavers,
  stillUsing,
  tourSplit,
  weeklyRates,
  type CurvePoint,
  type Ratio,
  type RetentionUser,
  type SignupWindow,
} from "./metrics";
import CohortSection from "./CohortSection";
import MemorySection from "./MemorySection";
import Takeaway from "./Takeaway";
import Tracker from "./Tracker";

// Retention: do new people come back, what do the ones who stay do, and who
// to message today. Server component; the cohort toggle and the tracker are
// the only client islands.
// Order: 4 tiles → Do this → still using (curve; cohort grid under Details)
// → aha number, brain fill pace, surfaces, 30-day cohorts (MemorySection)
// → stayers vs leavers → first action + tour → 72-hour tracker → method.

const share = (r: Ratio) => (r.of === 0 ? "—" : r.of < SMALL_N ? `${r.kept} of ${r.of}` : fmtPct(r.kept / r.of, 0));
const pctTxt = (r: Ratio) => fmtPct(r.of ? r.kept / r.of : 0, 0);
const ptsDelta = (cur: Ratio, prev: Ratio | null, vs: string | null) => {
  const a = rate(cur), b = prev ? rate(prev) : null;
  return a !== null && b !== null && vs ? { value: a - b, format: "pts" as const, base: Math.min(cur.of, prev!.of), vs } : undefined;
};
const START: Record<ActionKind, string> = {
  board: "a board", memory: "a memory", note: "a note", chat: "a chat with Xyra", connect: "connecting an AI", reminder: "a reminder",
};

/** One sentence + one action for the curve. */
function curveTakeaway(points: CurvePoint[]): { what: string; todo?: string } {
  const d1 = points.find((p) => p.key === "d1")!;
  const w1 = points.find((p) => p.key === "w1")!;
  if (w1.of === 0) {
    return d1.of
      ? { what: `${d1.kept} of ${d1.of} people came back the day after signing up. No one is 2 weeks old yet.` }
      : { what: "Everyone here signed up in the last 2 days: too early to tell." };
  }
  const what = `Of ${w1.of} people who signed up 2+ weeks ago, ${w1.kept} (${pctTxt(w1)}) still used it a week later.`;
  const rd1 = rate(d1), rw1 = rate(w1)!;
  const todo =
    w1.of < SMALL_N ? undefined
      : rw1 >= 0.5 ? "holding up: keep the first week as it is"
        : rd1 !== null && rd1 < 0.4 ? "most never come back after day one: fix the first session"
          : "they try it, then drift off in week one: give them a reason to return";
  return { what, todo };
}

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
  const curve = stillUsing(users);
  const svl = stayersVsLeavers(users);
  const firsts = firstActions(users);
  const tour = tourSplit(users);
  const actions = doThis(...retentionRules({ users, head, prevHead, grid: week.rows, pred, vs: w.vs }));

  const d1Spark = weeklyRates(users, (u) => u.act.backD1, now);
  const d7Spark = weeklyRates(users, (u) => u.act.backD7, now);
  const curveLine = curveTakeaway(curve);

  // ── Stayers vs leavers ──
  const gap = (r: { stay: Ratio; left: Ratio }) => (r.stay.of && r.left.of ? r.stay.kept / r.stay.of - r.left.kept / r.left.of : null);
  const habitCols: Column[] = [
    { key: "what", header: "In their first week, they…" },
    { key: "stay", header: `Stayed (${fmtInt(svl.stayN)})`, numeric: true, sortable: true },
    { key: "left", header: `Left (${fmtInt(svl.leftN)})`, numeric: true, sortable: true },
  ];
  const habitRows: Row[] = svl.rows
    .filter((r) => r.stay.kept + r.left.kept > 0)
    .map((r) => {
      const small = r.stay.of < 5 || r.left.of < 5;
      const g = gap(r);
      return {
        id: r.key,
        muted: small,
        cells: {
          what: r.label,
          stay: <span className={g !== null && g >= 0.1 && !small ? "font-semibold text-ui-fg" : undefined}>{share(r.stay)}</span>,
          left: share(r.left),
        },
        sort: { stay: rate(r.stay), left: rate(r.left), gap: small ? -1 : g },
      };
    })
    .sort((a, b) => ((b.sort!.gap as number | null) ?? -1) - ((a.sort!.gap as number | null) ?? -1));
  const svlLine =
    svl.stayN + svl.leftN === 0
      ? { what: "Needs people at least 2 weeks old." }
      : svl.top
        ? {
            what: `${pctTxt(svl.top.stay)} of people who stayed ${svl.top.did}, vs ${pctTxt(svl.top.left)} of those who left.`,
            todo: `get new people to ${svl.top.action} early`,
          }
        : { what: svl.stayN < 5 ? `Only ${svl.stayN} ${svl.stayN === 1 ? "person has" : "people have"} stayed so far: too few to compare.` : "No clear difference yet between who stays and who leaves." };

  // ── First action ──
  const firstBest = firsts.rows.filter((r) => r.d7.of >= 5).sort((a, b) => b.d7.kept / b.d7.of - a.d7.kept / a.d7.of)[0];
  const firstTop = firsts.rows[0];
  const firstLine = firstBest
    ? {
        what: `People who start with ${START[firstBest.kind]} stay most (${pctTxt(firstBest.d7)}).`,
        todo: firstTop && firstTop.kind === firstBest.kind ? "that's already the most common start: keep it front and center" : "point new people there first",
      }
    : firstTop
      ? { what: `Most start with ${START[firstTop.kind]}${firsts.none ? `; ${firsts.none} did nothing at all` : ""}.` }
      : { what: "No first actions yet." };

  // ── Tour ──
  const byTour = (["completed", "skipped", "timed_out"] as const).map((k) => {
    const el = users.filter((u) => u.act.tour === k && u.act.backD1 !== null);
    return { k, d1: { kept: el.filter((u) => u.act.backD1).length, of: el.length } };
  });
  const quitters = tour.skipped + tour.timed_out;
  const done = byTour[0].d1, quit = { kept: byTour[1].d1.kept + byTour[2].d1.kept, of: byTour[1].d1.of + byTour[2].d1.of };
  const tourLine =
    tour.tracked === 0
      ? { what: activationLive ? "No tour outcomes recorded in this period." : "Starts when tour tracking goes live." }
      : {
          what: `${quitters} of ${tour.tracked} skip or drop the tour.`,
          todo:
            done.of >= 5 && quit.of >= 5 && rate(done)! - rate(quit)! >= 0.1
              ? `finishers come back more (${pctTxt(done)} vs ${pctTxt(quit)}): get more people through it`
              : quitters / tour.tracked >= 0.5
                ? "most don't finish: shorten it"
                : undefined,
        };

  return (
    <>
      {!activationLive && <Notice>Activation tracking isn&apos;t live yet: first action, AI and comebacks are inferred from activity.</Notice>}
      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="Back next day"
              value={<Approx on={head.derived.d1}>{share(head.d1)}</Approx>}
              info="Signups at least 2 days old who used xyra again the next day (hours 24–48)."
              delta={ptsDelta(head.d1, prevHead?.d1 ?? null, w.vs)}
              spark={{ values: d1Spark, label: "Back next day, by signup week" }}
              foot={head.d1.of >= SMALL_N ? `${head.d1.kept} of ${head.d1.of}` : head.d1.of ? undefined : "no one 2 days old yet"}
            />
            <KpiTile
              label="Back a week later"
              value={<Approx on={head.derived.d7}>{share(head.d7)}</Approx>}
              info="Signups at least 2 weeks old who used xyra on days 7–13 after signing up."
              delta={ptsDelta(head.d7, prevHead?.d7 ?? null, w.vs)}
              spark={{ values: d7Spark, label: "Back a week later, by signup week" }}
              foot={head.d7.of >= SMALL_N ? `${head.d7.kept} of ${head.d7.of}` : head.d7.of ? undefined : "no one 2 weeks old yet"}
            />
            <KpiTile
              label="Made something"
              value={share(head.activation)}
              info="Signups at least a day old who put anything in their brain, in the app or through an AI."
              delta={ptsDelta(head.activation, prevHead?.activation ?? null, w.vs)}
              foot={`${head.activation.of - head.activation.kept} never did`}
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
        <CohortSection points={curve} what={curveLine.what} todo={curveLine.todo} week={week} month={month} />

        <MemorySection users={users} />

        <Section
          id="stayers"
          title="What the people who stay do"
          info="Stayed = used xyra 7–13 days after signing up. Everyone here is 2+ weeks old, and both groups are compared on their first week only. Correlation, not proof."
          aside={svl.stayN + svl.leftN ? `${svl.stayN} stayed · ${svl.leftN} left` : undefined}
          flush
        >
          <div className="px-4 sm:px-5">
            <Takeaway what={svlLine.what} todo={svlLine.todo} />
          </div>
          {svl.stayN + svl.leftN > 0 && (
            <DataTable columns={habitCols} rows={habitRows} limit={6} empty="Nothing to compare yet" caption="Stayers vs leavers, first week" />
          )}
        </Section>

        <Grid>
          <Section
            id="first"
            title="What new people do first"
            info="Their first board, memory, note, chat, reminder or AI connection. Stayed = back a week later, among people 2+ weeks old."
            aside={`${fmtInt(firsts.rows.reduce((n, r) => n + r.n, 0))} acted${firsts.none ? ` · ${firsts.none} didn't` : ""}${firsts.derived ? " · ≈" : ""}`}
          >
            <Takeaway what={firstLine.what} todo={firstLine.todo} />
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
            <Takeaway what={tourLine.what} todo={tourLine.todo} />
            {tour.tracked > 0 && (
              <>
                <SplitBar
                  title="Outcome"
                  parts={(["completed", "skipped", "timed_out"] as const).map((k) => ({ key: k, label: TOUR_META[k].label, n: tour[k], color: TOUR_META[k].color }))}
                />
                <div className="mt-4">
                  <Fields items={byTour.map((t) => ({ label: `${TOUR_META[t.k].label} → back next day`, value: t.d1.of ? share(t.d1) : "—" }))} />
                </div>
              </>
            )}
          </Section>
        </Grid>

        <Tracker users={users} now={now} />

        <Details label="How these numbers are counted">
          <ul className="list-disc space-y-1 pl-4 text-[13px] text-ui-fg-2">
            <li>Used xyra = made something, opened the app, or had a connected AI use their brain (same as Users).</li>
            <li>Every clock starts at that person&apos;s signup: next day = hours 24–48, a week later = days 7–13.</li>
            <li>A rate only counts people old enough to have had the chance. Under 10 people we show counts, not %.</li>
            <li>&ldquo;Added things themselves&rdquo; = boards, rows, chats, dumps, reminders, memories and notes made in the app; rows a connected AI added are taken off (≈).</li>
            <li>Life areas come from the shelf each memory sits on (work, learning = school, health, personal, finance = money, social = people, goals).</li>
            <li>{activationLive ? "Tour, first action and AI come from the app's activation view; ≈ = inferred." : "Activation tracking isn't live yet: first action, AI and comebacks are inferred from activity (≈)."}</li>
            <li>Team, test and hidden accounts are left out unless &ldquo;Include team&rdquo; is on.</li>
          </ul>
        </Details>
      </Stack>
    </>
  );
}
