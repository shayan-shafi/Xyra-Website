import {
  ActionList,
  BarList,
  CellStack,
  DataTable,
  DayStrip,
  Details,
  EmptyState,
  FunnelChart,
  Grid,
  InfoTip,
  KpiRow,
  KpiTile,
  Notice,
  Overview,
  Section,
  SMALL_N,
  SplitBar,
  Stack,
  TrendChart,
  count,
  doThis,
  fmtDate,
  fmtInt,
  fmtPct,
  sourceName,
  type Column,
  type Row,
  type SplitPart,
} from "../_ui";
import type { UseMode, UsersData } from "./data";
import { fmtWait, type ActionKind, type AiApp } from "./activation";
import { USER_RANGES, ageDays, signedUpBetween, signupSeries, signupStats, usersRules, type Ratio, type UserRangeKey } from "./signups";
import { AREA_COLOR, MODE_HINT, WRITER_COLOR, WRITER_HINT } from "./ui";
import { AREA_LABEL, WRITER_LABEL } from "./usage";
import { APP_LABEL } from "./apps";
import { AI_COLOR, AI_LABEL, MODE_LABEL, ActivationTimeline, AiCell, FirstActionCell, KIND_COLOR, KIND_LABEL, NONE_COLOR, Platform, Source, TOUR_META, TourCell } from "./ui";
import Roster, { type View as RosterView } from "./Roster";
import WriterSplit from "./WriterSplit";
import ActivesChart from "./ActivesChart";
import { didFromCounts } from "./recent";

// Users: who signed up, how their first days went, who's using xyra, and who
// needs a nudge. Server component; the kit's client pieces (table sorting,
// drawers, charts, tooltips) and the Roster hydrate themselves.
//
// Band order (SPEC §1): 4 tiles → Do this → roster (open: who's engaged,
// today / yesterday / this week) → new signups → weekly actives + funnel →
// Details.

const ratio = (r: Ratio) => (r.of > 0 ? r.kept / r.of : null);
/** "62%" on a big base, "3 of 7" under SMALL_N. */
const share = (r: Ratio) => (r.of === 0 ? "—" : r.of < SMALL_N ? `${r.kept} of ${r.of}` : fmtPct(r.kept / r.of));

const MODE_ORDER: UseMode[] = ["app", "both", "ai", "none"];
const MODE_COLOR: Record<UseMode, string> = {
  app: "rgb(var(--ui-series-1))",
  both: "rgb(var(--ui-series-6))",
  ai: "rgb(var(--ui-series-3))",
  none: NONE_COLOR,
};

export default function UsersView({ data, range, rosterView }: { data: UsersData; range: UserRangeKey; rosterView?: RosterView }) {
  const now = new Date(data.generatedAt).getTime();
  const o = data.overview;
  const r = USER_RANGES.find((x) => x.key === range)!;
  const vs = `vs prev ${r.label}`;

  // ── this period's signups vs the one before ─────────────────────────────
  const cur = signedUpBetween(data.users, now, r.days, 0);
  const prev = signedUpBetween(data.users, now, 2 * r.days, r.days);
  const s = signupStats(cur, now);
  const p = signupStats(prev, now);
  const actNow = ratio(s.activated), actPrev = ratio(p.activated);

  const wk = o.weekly[o.weekly.length - 1];
  const wkTotal = wk ? wk.app + wk.both + wk.ai : 0;
  const wkViaAi = wk ? wk.both + wk.ai : 0;

  const actions = doThis(...usersRules(data.users, o, now));

  // ── new signups table ───────────────────────────────────────────────────
  const cols: Column[] = [
    { key: "who", header: "Person", sortable: true },
    { key: "source", header: "Source", sortable: true, hideBelow: "sm" },
    { key: "platform", header: "Platform", sortable: true, hideBelow: "lg" },
    { key: "tour", header: "Tour", sortable: true },
    { key: "first", header: "First action", sortable: true },
    { key: "ai", header: "AI", sortable: true, hideBelow: "md" },
    { key: "week", header: "First 7 days", numeric: true, sortable: true, hideBelow: "sm" },
    { key: "signed", header: "Signed up", numeric: true, sortable: true, hideBelow: "md" },
  ];
  const TOUR_RANK = { completed: 0, skipped: 1, timed_out: 2 } as const;
  const rows: Row[] = cur.map((u) => {
    const a = u.act;
    const ageH = (ageDays(u, now) ?? 0) * 24;
    return {
      id: u.key,
      cells: {
        who: <CellStack primary={u.name ?? u.email.split("@")[0]} secondary={u.email} />,
        source: <Source source={u.source} />,
        platform: <Platform act={a} />,
        tour: <TourCell act={a} />,
        first: <FirstActionCell act={a} ageHours={ageH} did={didFromCounts(u)} />,
        ai: <AiCell act={a} />,
        week: a ? (
          <span className="inline-flex items-center gap-2">
            <DayStrip days={a.days7} />
            <span className="w-3 text-right">{a.activeDays7}</span>
          </span>
        ) : null,
        signed: <span className="text-ui-fg-2">{fmtDate(u.signedUpAt)}</span>,
      },
      sort: {
        who: u.name ?? u.email,
        source: u.source,
        platform: a?.platform,
        tour: a?.tour ? TOUR_RANK[a.tour] : null,
        first: a?.firstSecs ?? null,
        ai: a?.aiApp ?? null,
        week: a?.activeDays7 ?? 0,
        signed: u.signedUpAt ? new Date(u.signedUpAt).getTime() : null,
      },
      detail: a ? <ActivationTimeline act={a} source={u.source} now={now} /> : undefined,
      detailTitle: u.name ?? u.email,
      detailSubtitle: u.name ? u.email : undefined,
    };
  });

  const tourParts = (["completed", "skipped", "timed_out"] as const).map((k) => ({ key: k, label: TOUR_META[k].label, n: s.tour[k], color: TOUR_META[k].color }));
  const kindParts: SplitPart[] = (Object.keys(KIND_LABEL) as ActionKind[])
    .map((k): SplitPart => ({ key: k, label: KIND_LABEL[k], n: s.first[k], color: KIND_COLOR[k] }))
    .sort((a, b) => b.n - a.n)
    .concat([{ key: "none", label: "Nothing yet", n: s.first.none, color: NONE_COLOR }]);
  const aiParts: SplitPart[] = (Object.keys(AI_LABEL) as AiApp[])
    .map((k): SplitPart => ({ key: k, label: AI_LABEL[k], n: s.ai[k], color: AI_COLOR[k] }))
    .sort((a, b) => b.n - a.n)
    .concat([{ key: "none", label: "None yet", n: s.ai.none, color: NONE_COLOR }]);


  if (o.accounts === 0) {
    return (
      <Section title="Users">
        <EmptyState title="No accounts yet" hint="Team and test accounts are left out of every number here." />
      </Section>
    );
  }

  return (
    <>
      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="New accounts"
              value={fmtInt(s.n)}
              info={`Accounts created in the last ${r.days} days. Team and test accounts excluded.`}
              delta={{ value: s.n - p.n, base: Math.max(s.n, p.n), vs }}
              spark={{ values: signupSeries(data.users, now, r.days), label: `New accounts per ${r.days > 30 ? "week" : "day"}, last ${r.days} days` }}
              foot={s.topSource ? `most from ${sourceName(s.topSource.key)} (${s.topSource.n})` : undefined}
              href="#signups"
            />
            <KpiTile
              label="Activated"
              value={share(s.activated)}
              info="New accounts (a day old or more) that put anything in their brain: a board, item, chat, dump, memory or note, in the app or through an AI."
              delta={actNow !== null && actPrev !== null ? { value: actNow - actPrev, format: "pts", base: s.activated.of, vs } : { value: null, vs: s.activated.of ? undefined : "no day-old signups" }}
              foot={s.medianFirstSecs !== null ? `median ${fmtWait(s.medianFirstSecs)} to act` : undefined}
            />
            <KpiTile
              label="Active this week"
              value={fmtInt(o.active7)}
              info="Accounts that created something, opened the app, or had an outside AI use their brain in the last 7 days."
              delta={{ value: o.active7 - o.active7Prev, base: o.active7Prev, vs: "vs the week before" }}
              spark={{ values: o.weekly.map((w) => w.app + w.both + w.ai), label: "Weekly active accounts, last 8 weeks" }}
              foot={wkTotal ? `${wkViaAi} of ${wkTotal} via an AI` : undefined}
            />
            <KpiTile
              label="Paying"
              value={fmtInt(o.paying)}
              info={
                data.planSource === "stripe"
                  ? "Paying now in Stripe, the same count as Revenue (canceling included: they pay until the period ends). Quiet = nothing in 8+ days."
                  : "From the app's subscriptions table (no Stripe key here), which can drift from Stripe. Quiet = nothing in 8+ days."
              }
              foot={`${o.payingActive7} used it this week${o.payingQuiet ? ` · ${o.payingQuiet} quiet` : ""}${o.canceling ? ` · ${o.canceling} canceling` : ""}`}
              attention={o.payingQuiet > 0}
              href="#roster-paying"
            />
          </KpiRow>
        }
        actions={<ActionList items={actions} empty="Nothing needs you: no quiet payers, stuck signups or unfinished checkouts" />}
      />

      <Stack>
        {o.planMismatch.length > 0 && (
          <Notice tone="warn">
            The app gives paid features to {count(o.planMismatch.length, "person", "people")} Stripe isn&apos;t charging:{" "}
            {o.planMismatch.slice(0, 8).map((p) => p.name).join(", ")}
            {o.planMismatch.length > 8 && ` +${o.planMismatch.length - 8} more`}. The fix is in the app&apos;s subscriptions table.{" "}
            <a href="#roster-plan-mismatch" className="font-medium underline underline-offset-2">
              Show them
            </a>
          </Notice>
        )}
        <Roster users={data.users} now={now} initialView={rosterView} />

        <Section
          id="signups"
          title="New signups"
          info={
            data.activationLive
              ? "First-run tour, first action, AI connection and comeback come from the app's activation view. ≈ marks a value the app inferred."
              : "Activation tracking isn't live yet: first action, AI and comeback are inferred from activity (≈). Tour outcome shows only where the app recorded it."
          }
          aside={
            <span>
              {count(s.n, "person", "people")} in {r.days}d{!data.activationLive && " · inferred from activity"}
            </span>
          }
        >
          {s.n === 0 ? (
            <EmptyState compact title={`No new accounts in the last ${r.days} days`} hint="Try a longer period." />
          ) : (
            <>
              <div className="grid gap-4 pb-4 sm:grid-cols-3">
                <SplitBar title="First-run tour" parts={tourParts} empty="Starts when tour tracking goes live" />
                <SplitBar title="First action" parts={kindParts} />
                <SplitBar title="Connected an AI" parts={aiParts} />
              </div>
              <div className="-mx-4 -mb-4 border-t border-ui-line sm:-mx-5 sm:-mb-5">
                <DataTable columns={cols} rows={rows} defaultSort={{ key: "signed", dir: "desc" }} limit={10} caption="New signups" />
              </div>
            </>
          )}
        </Section>

        <Grid>
          <ActivesChart activity={o.activity} active30={o.active30} />
          <Section title="Accounts funnel" info="Share of every real account, all time. Paying is shown beside the funnel, not as a step." aside={`${o.newThisWeek} new this week`}>
            <FunnelChart
              steps={[
                { key: "acc", label: "Accounts", n: o.accounts },
                { key: "act", label: "Activated", n: o.activated, info: "Put anything in their brain" },
                { key: "a30", label: "Active, 30 days", n: o.active30 },
                { key: "a7", label: "Active, 7 days", n: o.active7 },
                { key: "pay", label: "Paying", n: o.paying, side: true },
              ]}
            />
          </Section>
        </Grid>

        <Section
          id="uses"
          title="What people use xyra for"
          info="Counts only, never what anyone wrote. Areas are the folders the app files memories and boards under."
          aside={<span className="ui-num">{count(o.accounts, "account")}</span>}
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="min-w-0">
              <p className="mb-1.5 text-[13px] font-medium text-ui-fg-2">People with something in each area</p>
              <BarList
                items={o.usage.areas.map((a) => ({
                  key: a.key,
                  label: <span title={`${fmtInt(a.memories)} memories · ${fmtInt(a.boards)} boards`}>{AREA_LABEL[a.key]}</span>,
                  value: a.users,
                  color: AREA_COLOR[a.key],
                }))}
                limit={8}
                empty="Nothing filed yet"
              />
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              <WriterSplit windows={o.writtenWindows} />
              <div>
                <SplitBar title="Who adds, last 30 days" parts={MODE_ORDER.map((m) => ({ key: m, label: MODE_LABEL[m], n: o.modes[m], color: MODE_COLOR[m] }))} />
                <p className="mt-1 text-[12px] text-ui-muted">
                  Accounts <InfoTip label="Who adds">{MODE_HINT}</InfoTip>
                </p>
              </div>
              <SplitBar title="Who adds, paying" parts={MODE_ORDER.map((m) => ({ key: m, label: MODE_LABEL[m], n: o.payingModes[m], color: MODE_COLOR[m] }))} empty="No one is paying yet" />
              <div>
                <p className="mb-1.5 text-[13px] font-medium text-ui-fg-2">
                  AIs connected <span className="ui-num font-normal text-ui-muted">{count(o.aiConnectedUsers, "person", "people")}</span>
                </p>
                {o.aiConnected.length === 0 ? (
                  <p className="text-[13px] text-ui-muted">No one has connected an AI yet</p>
                ) : (
                  <ul className="flex flex-wrap gap-1.5">
                    {o.aiConnected.map((a) => (
                      <li
                        key={a.app}
                        className="inline-flex items-center gap-1.5 rounded bg-ui-sunken px-2 text-[12px] leading-6 text-ui-fg"
                        title={a.app === "other" && o.aiOther.length ? `What they call themselves:\n${o.aiOther.map((n) => `${n.name} (${n.users})`).join("\n")}` : undefined}
                      >
                        {AI_LABEL[a.app]} <span className="ui-num text-ui-muted">{a.users}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {o.aiOther.length > 0 && (
                  <p className="mt-1.5 text-[12px] text-ui-muted">
                    Other AI = {o.aiOther.slice(0, 6).map((n) => `“${n.name}”${n.users > 1 ? ` ×${n.users}` : ""}`).join(", ")}
                    {o.aiOther.length > 6 && ` +${o.aiOther.length - 6} more`}
                  </p>
                )}
              </div>
              <div>
                <p className="mb-1.5 text-[13px] font-medium text-ui-fg-2">
                  Apps connected <span className="ui-num font-normal text-ui-muted">{count(o.appsConnectedUsers, "person", "people")}</span>
                </p>
                {o.appsConnected.length === 0 ? (
                  <p className="text-[13px] text-ui-muted">No one has connected an app yet</p>
                ) : (
                  <ul className="flex flex-wrap gap-1.5">
                    {o.appsConnected.map((a) => (
                      <li
                        key={a.app}
                        className="inline-flex items-center gap-1.5 rounded bg-ui-sunken px-2 text-[12px] leading-6 text-ui-fg"
                        title={a.needsReconnect ? `${a.needsReconnect} of them need to reconnect` : undefined}
                      >
                        {APP_LABEL[a.app]} <span className="ui-num text-ui-muted">{a.users}</span>
                        {a.needsReconnect > 0 && <span className="ui-num text-ui-warn">({a.needsReconnect} broken)</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
          <p className="mt-4 text-[12px] text-ui-muted">
            Plans{data.planSource === "stripe" ? " (Stripe)" : " (app table)"}: {o.paying} paying · {o.canceling} canceling · {o.trial} trial · {o.comped} comped · {o.lapsed} lapsed ·{" "}
            {o.checkoutUnfinished} unfinished checkout
          </p>
        </Section>

        <Details label="How these numbers are counted">
          <ul className="list-disc space-y-1 pl-4 text-[13px] text-ui-fg-2">
            <li>Team and test accounts (xyraconsult.com, test/seed addresses, RETENTION_INTERNAL_EMAILS) are left out of every number.</li>
            <li>Activity: a board, item, chat, dump, memory or note (connector syncs excluded), an app open, or an outside AI using the brain.</li>
            <li>Active ≤ 7 days · Cooling 8–30 · Dormant 30+ · Never used = an account that made nothing.</li>
            <li>Memories = the memory meter: 1 per fact, 1 per board row, 1 per 280 characters of a note, any source.</li>
            <li>
              AIs connected: live brain connections, named from what the AI&apos;s app said when it connected, its OAuth registration (name, where its sign-in returns), or the
              connection&apos;s own name. Anything unrecognised is &quot;Other AI&quot; with its raw name. Apps connected: the app&apos;s connectors (revoked ones left out) plus Apple
              Calendar and Apple Health synced from the phone.
            </li>
            <li>
              Plan: {data.planSource === "stripe" ? "from Stripe, matched by the app user id on the customer, else by email; the app's own table only flags drift (\"app says paid\")." : "from the app's subscriptions table; set STRIPE_ADMIN_KEY to read Stripe instead."}
            </li>
            <li>
              Back next day = active in hours 24–48 after signup; back in week 2 = active on days 7–13.
              <InfoTip label="Activation source">
                {data.activationLive ? "From the app view user_activation_v1; ≈ = the view inferred it." : "user_activation_v1 isn't live yet, so these are inferred from activity rows."}
              </InfoTip>
            </li>
          </ul>
        </Details>
      </Stack>
    </>
  );
}
