import { BarList, DataTable, Details, Fields, Grid, SMALL_N, Section, SplitBar, fmtInt, fmtPct, type Column, type Row } from "../_ui";
import {
  AHA_MIN_N,
  ahaBuckets,
  ahaTakeaway,
  cohorts30,
  memoryPace,
  paceTakeaway,
  surfaceSplit,
  surfaceTakeaway,
  type Share,
} from "./aha";
import type { RetentionUser } from "./metrics";
import Takeaway from "./Takeaway";

// Memories and staying (Alex's questions, 2026-12-14): the aha number, how
// fast brains fill, 30-day retention per signup week, and which surface people
// use. Server component; all the math is in aha.ts.

const share = (r: Share) => (r.of === 0 ? "—" : r.of < SMALL_N ? `${r.kept} of ${r.of}` : fmtPct(r.kept / r.of, 0));
const num = (n: number | null, unit = "") => (n === null ? "—" : `${n >= 10 || Number.isInteger(n) ? fmtInt(Math.round(n)) : n.toFixed(1)}${unit}`);

export default function MemorySection({ users }: { users: RetentionUser[] }) {
  const aha = ahaBuckets(users);
  const pace = memoryPace(users);
  const coh = cohorts30(users);
  const surf = surfaceSplit(users);
  const ahaLine = ahaTakeaway(aha);
  const paceLine = paceTakeaway(pace);
  const surfLine = surfaceTakeaway(surf);

  const cohortCols: Column[] = [
    { key: "week", header: "Signed up week of" },
    { key: "size", header: "People", numeric: true },
    { key: "stayed", header: "Still using, days 8–30", numeric: true },
    { key: "wk1", header: "Memories in week 1 (median)", numeric: true, hideBelow: "sm" },
    { key: "hit", header: "Reached 100", numeric: true, hideBelow: "sm" },
  ];
  const cohortRows: Row[] = coh.rows.map((r) => ({
    id: r.key,
    muted: r.stayed.of === 0,
    cells: {
      week: r.label,
      size: fmtInt(r.size),
      stayed: r.stayed.of === 0 ? <span className="text-ui-muted">too new</span> : `${share(r.stayed)}${r.filling ? "*" : ""}`,
      wk1: num(r.firstWeek),
      hit: fmtInt(r.hit100),
    },
  }));

  return (
    <>
      <Section
        id="aha"
        title="The aha number: memories in week one vs staying"
        info="Everyone who signed up 2+ weeks ago, grouped by how many memories they saved in their first 7 days. Stayed = used xyra at any point on days 8–30 after signing up (made something, opened the app, or their AI used their brain). Correlation, not proof: keen people save more AND stay."
        aside={aha.eligible ? `${fmtInt(aha.eligible)} people 2+ weeks old · ${share({ kept: aha.kept, of: aha.eligible })} stayed` : undefined}
      >
        <Takeaway what={ahaLine.what} todo={ahaLine.todo} />
        <BarList
          labelHeader="Memories in first 7 days"
          valueHeader="Stayed"
          secondaryHeader="People"
          limit={6}
          items={aha.rows.map((r) => ({
            key: r.key,
            label: (
              <span className={r.small ? "text-ui-muted" : undefined}>
                {r.label}
                {aha.aha && aha.aha.min === r.min ? <span className="ml-1.5 font-semibold text-ui-fg">← aha</span> : null}
              </span>
            ),
            value: r.rate === null ? 0 : Math.round(r.rate * 100),
            display: r.rate === null ? "—" : r.small ? `${r.kept} of ${r.n}` : fmtPct(r.rate, 0),
            secondary: fmtInt(r.n),
          }))}
        />
        <p className="mt-3 text-[12px] text-ui-muted">
          How to use it: once a group has {AHA_MIN_N}+ people, find where &ldquo;Stayed&rdquo; jumps. That count is the goal for every new person&apos;s first week; build onboarding (the import, prompts to save) to get them past it.
          {aha.partial > 0 ? ` ${aha.partial} of these people are under 30 days old, so they haven't had every day of 8–30 yet: their groups read a little low.` : ""}
        </p>
      </Section>

      <Grid>
        <Section
          id="memories"
          title="How fast brains fill"
          info="Memories counted the way the free plan counts them: 1 per fact, 1 per board row, 1 per 280 characters of a note, from any source (typed, their AI, a connected app). Counts what was written, so things deleted later still count here."
        >
          <Takeaway what={paceLine.what} todo={paceLine.todo} />
          <Fields
            items={[
              { label: "Saved any memory", value: share(pace.saved) },
              { label: "First day they saved (median, usually the import)", value: num(pace.firstSitting) },
              { label: "Per day after that (median, next 28 days)", value: pace.perDayN ? `${num(pace.perDayAfter)} · ${fmtInt(pace.perDayN)} people` : "—" },
              { label: "In their first 7 days (median)", value: num(pace.firstWeek) },
              { label: "Reached 100 (the free limit)", value: share(pace.hit100) },
              { label: "Days from signup to 100 (median)", value: pace.hit100.kept ? num(pace.daysTo100, pace.daysTo100 === 1 ? " day" : " days") : "—" },
            ]}
          />
          <p className="mt-3 text-[12px] text-ui-muted">
            How to use it: nobody pays before 100. A bigger first import or a faster daily pace brings the paywall closer; if few reach 100, that, not pricing, caps revenue.
          </p>
        </Section>

        <Section
          id="surfaces"
          title="Where people use xyra, last 30 days"
          info="People in this signup period who used xyra in the last 30 days. Their AI = Claude, ChatGPT… wrote to or read their brain. Phone / web = opened the xyra app (tracked since Oct 27). Typed in xyra = a chat, brain dump, reminder, memory or note they made themselves, device unknown."
          aside={surf.active ? `${fmtInt(surf.active)} active` : undefined}
        >
          <Takeaway what={surfLine.what} todo={surfLine.todo} />
          {surf.active > 0 && (
            <>
              <SplitBar
                title="How each person used it"
                parts={[
                  { key: "ai", label: "Only their AI", n: surf.aiOnly, color: "rgb(var(--ui-series-4))" },
                  { key: "both", label: "AI and the app", n: surf.both, color: "rgb(var(--ui-accent))" },
                  { key: "app", label: "Only the app", n: surf.appOnly, color: "rgb(var(--ui-series-1))" },
                ]}
              />
              <div className="mt-4">
                <Fields
                  items={[
                    { label: "Their AI", value: `${fmtInt(surf.people.ai)} people · ${fmtInt(surf.days.ai)} days` },
                    { label: "Phone app", value: `${fmtInt(surf.people.phone)} people · ${fmtInt(surf.days.phone)} days` },
                    { label: "Web app", value: `${fmtInt(surf.people.web)} people · ${fmtInt(surf.days.web)} days` },
                    { label: "Typed in xyra (any device)", value: `${fmtInt(surf.people.hand)} people · ${fmtInt(surf.days.hand)} days` },
                  ]}
                />
              </div>
            </>
          )}
          <p className="mt-3 text-[12px] text-ui-muted">
            How to use it: &ldquo;Only their AI&rdquo; people are connected but haven&apos;t engaged with xyra itself. They still count as active in WAU today. If that share is big, give them a reason to open the app.
          </p>
        </Section>
      </Grid>

      <Section
        id="cohort30"
        title="30-day retention by signup week"
        info="For each week of signups: the share still using xyra at any point on days 8–30 after signing up. Only people 30+ days old are counted, so a week marked * still has people too new to judge."
        aside={coh.all.of ? `all weeks: ${share(coh.all)}` : undefined}
        flush
      >
        <div className="px-4 sm:px-5">
          <Takeaway
            what={
              coh.all.of
                ? `Across every week old enough, ${share(coh.all)} of people were still using xyra a month in.`
                : "No one is 30 days old yet in this period. Pick a longer range above."
            }
            todo={coh.all.of >= SMALL_N ? "compare the newest weeks to the average: a drop after a launch or a change shows up here first" : undefined}
          />
        </div>
        <DataTable columns={cohortCols} rows={cohortRows} limit={12} empty="No signups" caption="30-day retention by signup week" />
      </Section>

      <Details label="How the memory numbers are counted">
        <ul className="list-disc space-y-1 pl-4 text-[13px] text-ui-fg-2">
          <li>A memory = 1 fact, 1 board row, or 280 characters of a note, from any source. Suggested facts nobody kept and old versions a newer fact replaced are left out.</li>
          <li>Day 1 = the first 24 hours after that person signed up. &ldquo;Days 8–30&rdquo; = the rest of their first month.</li>
          <li>A group under {AHA_MIN_N} people shows counts and is greyed: too few to trust.</li>
          <li>Surfaces: an AI&apos;s reads only record a connection&apos;s latest call, so AI days undercount a little.</li>
          <li>Team, test and hidden accounts are left out unless &ldquo;Include team&rdquo; is on.</li>
        </ul>
      </Details>
    </>
  );
}
