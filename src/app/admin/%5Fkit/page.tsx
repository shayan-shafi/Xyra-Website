export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { ADMIN_COOKIE, isValidAdminToken } from "@/lib/adminAuth";
import LoginForm from "../analytics/LoginForm";
import {
  ActionList,
  Approx,
  BarList,
  Button,
  ButtonLink,
  Card,
  CellStack,
  CohortGrid,
  DataTable,
  DayStrip,
  Delta,
  Details,
  DotLabel,
  EmptyState,
  Field,
  Fields,
  FunnelChart,
  HourStrip,
  Input,
  Grid,
  KpiRow,
  KpiSkeleton,
  KpiTile,
  Notice,
  Overview,
  Page,
  PageHeader,
  Pill,
  RangeControl,
  Section,
  Select,
  SourceBadge,
  SplitBar,
  SPLIT_NONE,
  Stack,
  StatusLine,
  Step,
  Sparkline,
  TableSkeleton,
  Textarea,
  Timeline,
  TrendChart,
  doThis,
  fmtCompact,
  fmtMoney,
  fmtPct,
  sourceColor,
  sourceName,
  UNKNOWN_LABEL,
  type CohortRow,
  type Column,
  type Row,
  type TrendMarker,
} from "../_ui";
import { ConfirmDemo, DrawerDemo, FilterDemo, SegmentedDemo, SelectionDemo } from "./KitDemos";
import RevenueView from "../revenue/RevenueView";
import { sampleRevenue } from "./sampleRevenue";

// /admin/_kit — every design-system component with sample data, in the
// current theme and then forced light + dark side by side. Not linked from
// the nav. Same auth gate as every admin page. (Folder is %5Fkit because a
// plain _kit folder is private in the App Router and would not be routable.)

export const metadata: Metadata = { title: "Design kit" };

// deterministic sample data
function series(n: number, base: number, drift: number, noise: number, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  let v = base;
  return Array.from({ length: n }, () => (v = Math.max(0, v + drift + (rnd() - 0.5) * noise)));
}
const days = (n: number) =>
  Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(2026, 10, 3 + i));
    return d.toISOString().slice(0, 10);
  });

const D30 = days(30);
const visitors = series(30, 60, 1.2, 40, 3).map(Math.round);
const visitorsPrev = series(30, 50, 0.6, 35, 9).map(Math.round);
const accounts = series(30, 1, 0.02, 2.4, 5).map(Math.round);
const mrr = [0, 0, 8, 8, 8, 16, 16, 16, 24, 24, 24, 24, 32, 32, 40, 40, 40, 40, 48, 48, 56, 56, 56, 64, 64, 72, 72, 72, 80, 80].map((v) => v * 100);

const releases: Record<string, TrendMarker[]> = {
  [D30[6]]: [{ key: "web", color: "rgb(var(--ui-series-1))", label: "Web", items: ["Faster brain search", "Fix: reminders on Safari"] }],
  [D30[15]]: [
    { key: "web", color: "rgb(var(--ui-series-1))", label: "Web", items: ["New onboarding tour"] },
    { key: "phone", color: "rgb(var(--ui-series-5))", label: "Phone", items: ["Widget: quick capture", "Offline drafts", "Dark mode polish", "Crash on share sheet"] },
  ],
  [D30[24]]: [{ key: "functions", color: "rgb(var(--ui-series-3))", label: "Functions", items: ["Nightly digest"] }],
};

const sources = [
  { s: "x", n: 412, a: 19 },
  { s: "unknown", n: 233, a: 14 },
  { s: "reddit", n: 141, a: 5 },
  { s: "search", n: 88, a: 3 },
  { s: "invite", n: 41, a: 6 },
  { s: "instagram", n: 22, a: 1 },
  { s: "email", n: 13, a: 0 },
  { s: "linkedin", n: 6, a: 0 },
];

const cohorts: CohortRow[] = [
  { key: "w1", label: "Nov 3", size: 12, cells: [{ kept: 7, of: 12 }, { kept: 5, of: 12 }, { kept: 4, of: 12 }, { kept: 4, of: 12 }] },
  { key: "w2", label: "Nov 10", size: 9, cells: [{ kept: 6, of: 9 }, { kept: 3, of: 9 }, { kept: 3, of: 9 }, null] },
  { key: "w3", label: "Nov 17", size: 14, cells: [{ kept: 9, of: 14 }, { kept: 6, of: 14 }, { kept: 5, of: 14, incomplete: true }, null] },
  { key: "w4", label: "Nov 24", size: 11, cells: [{ kept: 5, of: 11 }, { kept: 4, of: 11, incomplete: true }, null, null] },
  { key: "w5", label: "Dec 1", size: 4, cells: [{ kept: 2, of: 4, incomplete: true }, null, null, null] },
];

const people = [
  { id: "1", name: "Maya Chen", email: "maya@example.com", src: "x", plan: "paying", mem: 214, last: 2 },
  { id: "2", name: "Jordan Patel", email: "jordan@example.com", src: "unknown", plan: "trial", mem: 38, last: 26 },
  { id: "3", name: "Sam Rivera", email: "sam@example.com", src: "reddit", plan: "free", mem: 4, last: 190 },
  { id: "4", name: "Priya Nair", email: "priya@example.com", src: "invite", plan: "paying", mem: 501, last: 1 },
  { id: "5", name: "Alex Kim", email: "alex@example.com", src: "google", plan: "free", mem: 0, last: 400 },
];

function Specimen({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="mb-2 text-[12px] font-medium text-ui-muted">{title}</p>
      {children}
    </div>
  );
}

function Swatches() {
  const tokens = [
    ["canvas", "--ui-canvas"], ["surface", "--ui-surface"], ["sunken", "--ui-sunken"], ["line", "--ui-line"],
    ["fg", "--ui-fg"], ["fg-2", "--ui-fg-2"], ["muted", "--ui-muted"], ["accent", "--ui-accent"],
    ["good", "--ui-good"], ["bad", "--ui-bad"], ["warn", "--ui-warn"], ["warn-mark", "--ui-warn-mark"],
  ];
  return (
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {tokens.map(([n, v]) => (
        <div key={n} className="overflow-hidden rounded-md border border-ui-line">
          <div className="h-8" style={{ background: `rgb(var(${v}))` }} />
          <p className="px-1.5 py-1 font-mono text-[11px] text-ui-fg-2">{n}</p>
        </div>
      ))}
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="overflow-hidden rounded-md border border-ui-line">
          <div className="h-8" style={{ background: `rgb(var(--ui-series-${i}))` }} />
          <p className="px-1.5 py-1 font-mono text-[11px] text-ui-fg-2">series-{i}</p>
        </div>
      ))}
    </div>
  );
}

function Kit() {
  const actions = doThis(
    { id: "a", tone: "bad", text: "Fix Sam's card before Stripe gives up", metric: "$8/mo", href: "#" },
    { id: "b", tone: "warn", text: "Nudge 3 people who signed up but never connected an AI", metric: "3 of 11", href: "#" },
    { id: "c", tone: "good", text: "Reply to the Reddit thread: it brought 5 accounts", metric: "+5", href: "#" },
    { id: "d", tone: "info", text: "This fourth rule is cut: max three", metric: "—" },
  );

  const cols: Column[] = [
    { key: "who", header: "Person", sortable: true },
    { key: "src", header: "Source", sortable: true, hideBelow: "sm" },
    { key: "plan", header: "Plan", sortable: true },
    { key: "mem", header: "Memories", numeric: true, sortable: true },
    { key: "last", header: "Last active", numeric: true, sortable: true, hideBelow: "md" },
  ];
  const rows: Row[] = people.map((p) => ({
    id: p.id,
    cells: {
      who: <CellStack primary={p.name} secondary={p.email} />,
      src: <SourceBadge source={p.src} />,
      plan: <Pill tone={p.plan === "paying" ? "good" : p.plan === "trial" ? "accent" : "neutral"}>{p.plan}</Pill>,
      mem: p.mem,
      last: p.last < 24 ? `${p.last}h ago` : `${Math.round(p.last / 24)}d ago`,
    },
    sort: { who: p.name, src: p.src, plan: p.plan, mem: p.mem, last: p.last },
    detailTitle: p.name,
    detailSubtitle: p.email,
    detail: (
      <Fields
        items={[
          { label: "Source", value: <SourceBadge source={p.src} /> },
          { label: "Plan", value: p.plan },
          { label: "Memories", value: p.mem },
          { label: "User ID", value: `usr_${p.id}a9f`, mono: true },
        ]}
      />
    ),
  }));

  return (
    <Stack className="gap-6">
      <Section title="Tokens" info="Light/dark values live in src/app/admin/_ui/tokens.css">
        <Swatches />
        <div className="mt-4 grid gap-1">
          <p className="text-[22px] font-semibold tracking-[-0.01em]">Page title 22 / semibold</p>
          <p className="text-[14px] font-semibold">Section title 14 / semibold</p>
          <p className="text-[14px]">Body 14 / regular. Instrument Sans, with JetBrains Mono for <code className="font-mono text-[12px]">codes_and_ids</code>.</p>
          <p className="text-[13px] text-ui-fg-2">Secondary 13 · <span className="text-ui-muted">muted 12–13</span></p>
          <p className="ui-figure text-[28px] font-semibold">$1,284 · 12.9k · 43%</p>
          <p className="ui-num text-[13px]">Tabular: 1,111 / 8,888 / 4,040</p>
        </div>
      </Section>

      <Specimen title="Page header + range control">
        <PageHeader
          title="Analytics"
          meta="Updated 2m ago · Chicago time"
          actions={<RangeControl options={[{ key: "7d", label: "7d" }, { key: "30d", label: "30d" }, { key: "all", label: "All" }]} value="30d" custom={{}} />}
        />
      </Specimen>

      <Specimen title="Overview: ≤ 4 KPI tiles + Do this">
        <Overview
          kpis={
            <KpiRow>
              <KpiTile label="Visitors" value={fmtCompact(1284)} info="Unique people on xyra.dev." delta={{ value: 0.18, format: "pct", base: 1284, vs: "vs prev 30d" }} spark={{ values: visitors, prev: visitorsPrev, partialLast: true }} />
              <KpiTile label="Accounts" value={44} info="New accounts on app.xyra.dev." delta={{ value: 6, base: 44, vs: "vs prev 30d" }} spark={{ values: accounts }} foot="3.4% of visitors" />
              <KpiTile label="MRR" value={fmtMoney(8000)} delta={{ value: -1600, format: "money", base: 10, vs: "vs Nov 2" }} spark={{ values: mrr }} foot="$960 ARR" href="/admin/revenue" />
              <KpiTile label="Back on day 7" value="—" pending info="Share of new accounts active 7 days after signup. Wiring to user_activation_v1." />
            </KpiRow>
          }
          actions={<ActionList items={actions} />}
        />
      </Specimen>

      <Grid>
        <Specimen title="KPI tile states">
          <KpiRow cols={2}>
            <KpiTile label="Churned" value={2} delta={{ value: 2, good: "down", base: 12, vs: "vs prev 30d" }} foot="−$16 MRR" attention />
            <KpiTile label="Trials" value={3} delta={{ value: 1, base: 3, vs: "small base, grey" }} />
          </KpiRow>
        </Specimen>
        <Specimen title="Do this: empty">
          <ActionList items={[]} />
        </Specimen>
      </Grid>

      <Specimen title="Delta">
        <div className="flex flex-wrap gap-4">
          <Delta value={12} base={40} vs="good up" />
          <Delta value={-0.08} format="pct" base={300} vs="bad down" />
          <Delta value={3} good="down" base={20} vs="up is bad (churn)" />
          <Delta value={0.04} format="pts" base={100} vs="points" />
          <Delta value={2} base={4} vs="small base → grey" />
          <Delta value={0} vs="no change" />
        </div>
      </Specimen>

      <Grid>
        <Section title="Visitors" info="TrendChart: area + previous period (dashed), today dotted." aside={<span className="ui-num">1,284</span>}>
          <TrendChart
            data={D30.map((x, i) => ({ x, now: visitors[i], prev: visitorsPrev[i] }))}
            series={[{ key: "now", label: "This period", kind: "area", color: 1 }, { key: "prev", label: "Previous period", kind: "line", color: "prev" }]}
            partialLast
            label="Visitors per day, 30 days"
          />
        </Section>
        <Section title="Accounts by source" info="TrendChart: stacked bars; the unknown bucket is hollow grey (color &quot;unknown&quot;); counts get whole-number ticks.">
          <TrendChart
            data={D30.slice(-14).map((x, i) => ({ x, x_: Math.max(0, accounts[i] - 1), unk: i % 3 === 0 ? 1 : 0, reddit: i % 5 === 0 ? 1 : 0 }))}
            series={[
              { key: "x_", label: "X", kind: "bar", color: 1 },
              { key: "reddit", label: "Reddit", kind: "bar", color: 2 },
              { key: "unk", label: "Unknown (app, invite, typed URL)", kind: "bar", color: "unknown" },
            ]}
            label="Accounts per day by source"
          />
        </Section>
      </Grid>

      <Grid>
        <Section title="Top sources" info="BarList: label on the bar, value + conversion right." aside="visitors · accounts">
          <BarList
            items={sources.map((s) => ({ key: s.s, label: <SourceBadge source={s.s} label={s.s === "unknown" ? UNKNOWN_LABEL : sourceName(s.s)} />, value: s.n, secondary: s.a < 10 ? `${s.a} acc.` : fmtPct(s.a / s.n), color: sourceColor(s.s) }))}
            limit={5}
            labelHeader="Source"
            valueHeader="Visitors"
            secondaryHeader="Accounts"
          />
        </Section>
        <Section title="Activation funnel" info="FunnelChart: ghost bar = previous step; biggest absolute drop flagged; dashed = data coming.">
          <FunnelChart
            steps={[
              { key: "acc", label: "Account created", n: 44 },
              { key: "tour", label: "Finished tour", n: 31, info: "Tour completed (skips counted separately)." },
              { key: "first", label: "First memory", n: 22 },
              { key: "ai", label: "Connected an AI", n: 9 },
              { key: "d7", label: "Back on day 7", n: null, pending: true },
              { key: "paid", label: "Paying", n: 3, side: true },
            ]}
          />
        </Section>
      </Grid>

      <Grid>
        <Section title="Active people per day" info="TrendChart markers: a tick per release (by kind), listed in the tooltip; Signups and Messages are tooltip-only series.">
          <TrendChart
            data={D30.map((x, i) => ({ x, active: 18 + Math.round(visitors[i] / 12), signups: accounts[i], messages: visitors[i] * 3 }))}
            series={[
              { key: "active", label: "Active people", kind: "area", color: 1 },
              { key: "signups", label: "Signups", kind: "tooltip" },
              { key: "messages", label: "Messages", kind: "tooltip" },
            ]}
            markers={releases}
            partialLast
            label="Active people per day with release markers"
          />
        </Section>
        <Section title="Funnel options" info="FunnelChart: drop flagged from step 2 on (flagFrom), a pending step with its own label, side rows measured against accounts (of).">
          <FunnelChart
            flagFrom={2}
            steps={[
              { key: "v", label: "Visitors", n: 840 },
              { key: "start", label: "Pressed Start", n: 120 },
              { key: "acc", label: "Account", n: 44 },
              { key: "tour", label: "Tour finished", n: 31 },
              { key: "first", label: "First action", n: null, pending: true },
              { key: "ai", label: "AI connected", n: 9 },
              { key: "pw", label: "Saw the paywall", n: 12, side: true, of: 44 },
              { key: "co", label: "Started checkout", n: 3, side: true, of: 44 },
              { key: "skip", label: "Skipped the tour", n: null, side: true, pending: true, pendingLabel: "needs the app" },
            ]}
          />
        </Section>
      </Grid>

      <Section title="Cohort retention" info="CohortGrid: % kept per week after signup; * still running; small cohorts show counts." aside={<SegmentedDemo />}>
        <CohortGrid rows={cohorts} periods={["Wk 1", "Wk 2", "Wk 3", "Wk 4"]} />
      </Section>

      <Section title="People" info="DataTable: sortable headers, sticky header, numbers right-aligned, row → drawer." aside="5 people" flush details={<p className="text-[13px] text-ui-fg-2">The long tail lives here, collapsed by default.</p>}>
        <DataTable columns={cols} rows={rows} defaultSort={{ key: "mem", dir: "desc" }} limit={4} caption="People" />
      </Section>

      <Section title="Pick people" info="DataTable selection: checkbox column + select-all; ticking never clicks the row. onRowClick makes the row a button (Blog opens its editor)." flush>
        <SelectionDemo />
      </Section>

      <Grid cols={3}>
        <Specimen title="Pills">
          <div className="flex flex-wrap gap-1.5">
            <Pill tone="good">paying</Pill>
            <Pill tone="accent">trial</Pill>
            <Pill tone="warn">canceling</Pill>
            <Pill tone="bad">past due</Pill>
            <Pill>free</Pill>
          </div>
        </Specimen>
        <Specimen title="Source badges">
          <div className="flex flex-wrap gap-3">
            {["x", "reddit", "search", "ai_search", "email", "instagram", "invite", "linkedin", "direct", "unknown"].map((s) => (
              <SourceBadge key={s} source={s} />
            ))}
          </div>
        </Specimen>
        <Specimen title="Sparkline">
          <div className="flex items-end gap-4">
            <Sparkline values={visitors} prev={visitorsPrev} />
            <Sparkline values={[3, 3, 3, 3]} />
          </div>
        </Specimen>
      </Grid>

      <Grid cols={3}>
        <Specimen title="Buttons">
          <div className="flex flex-wrap gap-2">
            <Button variant="primary">Primary</Button>
            <Button>Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger" disabled>
              Send (danger)
            </Button>
            <ButtonLink href="/admin/revenue" size="sm">
              Link
            </ButtonLink>
          </div>
        </Specimen>
        <Specimen title="Drawer + tooltip">
          <DrawerDemo />
        </Specimen>
        <Specimen title="Details">
          <Details label="Details" hint="12 more">
            <p className="text-[13px] text-ui-fg-2">Hidden until asked for.</p>
          </Details>
        </Specimen>
      </Grid>

      <Grid>
        <Specimen title="Confirm (two-step, type-to-confirm)">
          <ConfirmDemo />
        </Specimen>
        <Specimen title="Chips + Popover">
          <FilterDemo />
        </Specimen>
      </Grid>

      <Grid>
        <Specimen title="Form fields">
          <Card>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Group name" htmlFor="kit-name" required missing>
                <Input id="kit-name" placeholder="Weekly update list" />
              </Field>
              <Field label="Template" htmlFor="kit-tpl" info="Help goes in the ⓘ, never under the field.">
                <Select id="kit-tpl" defaultValue="update">
                  <option value="update">Product update</option>
                  <option value="invite">Alpha invite</option>
                </Select>
              </Field>
              <Field label="Meta description" htmlFor="kit-desc" aside="42/155" className="sm:col-span-2">
                <Textarea id="kit-desc" rows={2} defaultValue="Xyra remembers what you tell it, across every AI you use." />
              </Field>
              <Input size="sm" type="search" placeholder="Toolbar search (size sm)" aria-label="Toolbar search" />
            </div>
          </Card>
        </Specimen>
        <Specimen title="Step card + status line">
          <Step id="kit-step" n={2} title="Write" done info="A numbered step of a tool flow (Email Ops).">
            <p className="text-[13px] text-ui-fg-2">Subject, body and image are filled in.</p>
            <StatusLine status={{ tone: "good", text: "Draft saved" }} className="mt-2" />
          </Step>
        </Specimen>
      </Grid>

      <Grid>
        <Specimen title="Timeline">
          <Card>
            <Timeline
              steps={[
                { key: "s", label: "Signed up", state: "done", value: <SourceBadge source="reddit" />, when: "Nov 28, 3:14 PM" },
                { key: "t", label: "First-run tour", state: "missed", value: <Pill tone="warn">Skipped</Pill> },
                { key: "f", label: "First action", state: "done", value: <Approx on>Made a board</Approx>, when: "+12m" },
                { key: "d7", label: "Back in week 2", state: "pending", value: <span className="text-ui-muted">Too soon</span> },
              ]}
            >
              <p className="mt-3 flex items-center gap-2 text-[12px] text-ui-fg-2">
                First 7 days <DayStrip days={[true, true, false, true, null, null, null]} />
              </p>
            </Timeline>
          </Card>
        </Specimen>
        <Specimen title="Split bar, hour strip, dot labels">
          <Card>
            <div className="flex flex-col gap-4">
              <SplitBar
                title="How the tour ended"
                parts={[
                  { key: "done", label: "Finished", n: 31, color: "rgb(var(--ui-accent))" },
                  { key: "skip", label: "Skipped", n: 9, color: "rgb(var(--ui-series-4))" },
                  { key: "none", label: "Not recorded", n: 4, color: SPLIT_NONE },
                ]}
              />
              <HourStrip hours={[0, 1, 2, 9, 10, 26, 27, 50]} ageHours={58} />
              <div className="flex flex-wrap gap-3 text-[13px]">
                <DotLabel color="rgb(var(--ui-series-1))">Web</DotLabel>
                <DotLabel color="rgb(var(--ui-series-5))">Phone</DotLabel>
                <DotLabel color="rgb(var(--ui-series-2))">Claude</DotLabel>
              </div>
            </div>
          </Card>
        </Specimen>
      </Grid>

      <Grid>
        <Specimen title="KPI tile: long value truncates">
          <KpiRow cols={2}>
            <KpiTile label="Most wanted" value="Google Calendar and Gmail" foot="12 hearts" />
            <KpiTile label="Last send" value="3d ago" foot="31 people · Week 3: what we shipped" />
          </KpiRow>
        </Specimen>
        <Specimen title="Do this: one item spans the band">
          <ActionList items={[{ id: "one", tone: "warn", text: "Invite 6 applicants waiting over a week", metric: "6", href: "#" }]} />
        </Specimen>
      </Grid>

      <Grid>
        <Specimen title="Notices">
          <Notice tone="warn" more="Only the newest 3,000 are counted.">More than 3,000 charges in Stripe</Notice>
          <Notice tone="bad">Stripe refused the request: missing Read on Coupons</Notice>
          <Notice>Attribution before Nov 30 is approximate</Notice>
        </Specimen>
        <Specimen title="Empty state">
          <Card>
            <EmptyState title="No payments in the last 30 days" hint="They'll appear here as Stripe records them." compact />
          </Card>
        </Specimen>
      </Grid>

      <Grid>
        <Specimen title="Skeletons">
          <KpiRow cols={2}>
            <KpiSkeleton />
            <KpiSkeleton />
          </KpiRow>
        </Specimen>
        <Specimen title="Table skeleton">
          <TableSkeleton rows={3} />
        </Specimen>
      </Grid>
    </Stack>
  );
}

export default function KitPage({ searchParams }: { searchParams: { view?: string } }) {
  const token = cookies().get(ADMIN_COOKIE)?.value;
  if (!token || !isValidAdminToken(token)) return <LoginForm />;

  if (searchParams.view === "revenue") {
    return (
      <Page>
        <PageHeader
          title="Revenue"
          meta="Sample data · the reference tab, rendered without Stripe"
          actions={<RangeControl options={[{ key: "30", label: "30d" }, { key: "90", label: "90d" }, { key: "365", label: "12m" }, { key: "all", label: "All" }]} value="30" />}
        />
        <RevenueView data={sampleRevenue()} />
      </Page>
    );
  }

  return (
    <Page className="max-w-[1400px]">
      <PageHeader
        title="Design kit"
        meta="Every admin component with sample data · SPEC: docs/admin-design/SPEC.md"
        actions={<ButtonLink href="/admin/_kit?view=revenue" size="sm">Reference tab with sample data</ButtonLink>}
      />
      <Kit />
      <h2 className="mb-3 mt-12 text-[14px] font-semibold">Forced light and dark</h2>
      <div className="grid gap-4 xl:grid-cols-2">
        {(["light", "dark"] as const).map((t) => (
          <div key={t} className="ui-root min-h-0 min-w-0 rounded-[12px] border border-ui-line p-4" data-theme={t}>
            <p className="mb-3 text-[12px] font-medium text-ui-muted">{t}</p>
            <Overview
              kpis={
                <KpiRow cols={2}>
                  <KpiTile label="MRR" value={fmtMoney(8000)} delta={{ value: 1600, format: "money", base: 10, vs: "vs Nov 2" }} spark={{ values: mrr }} />
                  <KpiTile label="Churned" value={2} delta={{ value: 2, good: "down", base: 12, vs: "vs prev 30d" }} attention />
                </KpiRow>
              }
            />
            <Stack>
              <ActionList
                items={doThis(
                  { id: "a", tone: "bad", text: "Fix Sam's card", metric: "$8/mo", href: "#" },
                  { id: "b", tone: "warn", text: "Nudge 3 trials ending this week", metric: "ends Dec 5", href: "#" },
                  { id: "c", tone: "good", text: "Thank 2 new subscribers", metric: "+$16" },
                )}
              />
              <Section title="Visitors">
                <TrendChart
                  data={D30.map((x, i) => ({ x, now: visitors[i], prev: visitorsPrev[i] }))}
                  series={[{ key: "now", label: "This period", kind: "area", color: 1 }, { key: "prev", label: "Previous", kind: "line", color: "prev" }]}
                  height={160}
                  label="Visitors"
                />
              </Section>
              <Section title="Cohorts">
                <CohortGrid rows={cohorts} periods={["Wk 1", "Wk 2", "Wk 3", "Wk 4"]} />
              </Section>
              <div className="flex flex-wrap gap-1.5">
                <Pill tone="good">paying</Pill>
                <Pill tone="accent">trial</Pill>
                <Pill tone="warn">canceling</Pill>
                <Pill tone="bad">past due</Pill>
                {["x", "reddit", "google", "invite", "unknown"].map((s) => (
                  <SourceBadge key={s} source={s} />
                ))}
              </div>
            </Stack>
          </div>
        ))}
      </div>
    </Page>
  );
}
