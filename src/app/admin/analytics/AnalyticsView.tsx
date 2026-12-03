import type { ReactNode } from "react";
import { channelLabel } from "@/lib/classifySource";
import {
  ActionList,
  BarList,
  CellStack,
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
  SOURCE_SLOT,
  SourceBadge,
  Stack,
  TrendChart,
  UNKNOWN_LABEL,
  count,
  doThis,
  fmtCompact,
  fmtDate,
  fmtDuration,
  fmtInt,
  fmtOf,
  fmtPct,
  sourceColor,
  sourceLabel,
  type Column,
  type Row,
  type TrendSeries,
} from "../_ui";
import type { DashboardData, MarketingRow, MarketingRowDebug, TrafficSource } from "./data";
import { ratio, relChange, rollingRatio, sample, stackAccountsBySource } from "./metrics";
import { analyticsActions, RULES } from "./rules";
import { DIRECT_INFO, UNKNOWN_INFO } from "./sources";

// /admin/analytics: where do visitors and accounts come from, and which
// source turns into users? Server component; the kit's client pieces
// (charts, table sorting, drawers, tooltips) hydrate themselves.
//   1. tiles + Do this   2. Sources table (one source model, one table)
//   3. visitors / accounts per day   4. engagement   5. the long tail in Details

const ENGAGEMENT_MIN_SESSIONS = 30;

/** Ratio as % on a big base, "n of m" on a small one, "—" with no base. */
function rate(n: number, of: number): string {
  if (of <= 0) return "—";
  return of < SMALL_N ? fmtOf(n, of) : fmtPct(n / of);
}

/** Source lists name the unknown bucket in full. */
const longLabel = (source: string) => (source === "unknown" ? UNKNOWN_LABEL : sourceLabel(source));

/** Source label on a faint bar sized by its share of visitors (BarList look, inside a table cell). */
function SourceCell({ source, share, secondary }: { source: string; share: number; secondary?: ReactNode }) {
  const color = sourceColor(source);
  return (
    <div className="relative min-w-[150px] py-0.5">
      {share > 0 && (
        <div
          className="absolute inset-y-0 left-0 rounded-[4px]"
          style={{ width: `${Math.max(1.5, share * 100)}%`, background: color, opacity: 0.16 }}
          aria-hidden="true"
        />
      )}
      <div className="relative px-1.5">
        <CellStack primary={<SourceBadge source={source} long />} secondary={secondary} />
      </div>
    </div>
  );
}

function MiniStat({ label, value, foot, muted }: { label: string; value: ReactNode; foot?: ReactNode; muted?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="truncate text-[12px] text-ui-muted">{label}</div>
      <div className={`ui-figure text-[20px] font-semibold leading-7 ${muted ? "text-ui-muted" : "text-ui-fg"}`}>{value}</div>
      {foot && <div className="truncate text-[12px] text-ui-muted">{foot}</div>}
    </div>
  );
}

function periodWords(d: DashboardData): { vs?: string; prevLabel: string } {
  const w = d.window;
  if (!d.prev) return { prevLabel: "" };
  const days = Math.round((Date.parse(d.prev.endIso) - Date.parse(d.prev.startIso)) / 86_400_000);
  const short = w.preset === "custom" ? `${days}d` : w.preset;
  return { vs: `vs prev ${short}`, prevLabel: `Previous ${short}` };
}

// ── Sources table ──────────────────────────────────────────────────────────

function sourceDetail(r: TrafficSource, d: DashboardData): ReactNode {
  const app = d.appConnected;
  if (r.source === "unknown") {
    return (
      <Stack>
        <p className="text-[13px] text-ui-fg-2">{UNKNOWN_INFO}</p>
        <Fields
          items={[
            { label: "Accounts", value: fmtInt(r.signups) },
            { label: "AI connected", value: r.activated == null ? "—" : rate(r.activated, r.signups) },
            ...d.summary.untrackedBreakdown.map((b) => ({ label: b.reason, value: fmtInt(b.count) })),
          ]}
        />
        <p className="text-[12px] text-ui-muted">Reasons are a best guess from what the app stored at sign-up.</p>
      </Stack>
    );
  }
  const links = d.marketing
    .filter((m) => m.source === r.source && (m.visitors > 0 || m.signups > 0))
    .sort((a, b) => b.signups - a.signups || b.visitors - a.visitors)
    .slice(0, 8);
  return (
    <Stack>
      {r.source === "direct" && <p className="text-[13px] text-ui-fg-2">{DIRECT_INFO}</p>}
      <Fields
        items={[
          { label: "Visitors", value: fmtInt(r.visitors) },
          { label: "Visitors from ads", value: r.paidVisitors ? `${fmtInt(r.paidVisitors)} (${fmtPct(r.paidVisitors / Math.max(1, r.visitors))})` : "—" },
          { label: "Accounts", value: app ? fmtInt(r.signups) : "—" },
          { label: "Accounts from ads", value: app && r.paidSignups ? fmtInt(r.paidSignups) : "—" },
          { label: "Visit → account", value: app ? rate(r.signups, r.visitors) : "—" },
          { label: "AI connected", value: r.activated == null ? "—" : rate(r.activated, r.signups) },
          { label: "Raw tags seen", value: r.rawSources.slice(0, 6).join(", ") || "—" },
        ]}
      />
      {links.length > 0 && (
        <div>
          <h3 className="mb-1 text-[13px] font-semibold text-ui-fg">Links and campaigns</h3>
          <BarList
            items={links.map((m, i) => ({
              key: `${i}`,
              label: [m.campaign, m.content, m.refCode && `ref ${m.refCode}`].filter(Boolean).join(" · ") || m.medium || "untagged",
              value: m.visitors,
              secondary: app ? `${fmtInt(m.signups)} acct` : "—",
              color: sourceColor(r.source),
            }))}
            labelHeader="Campaign · content"
            valueHeader="Visitors"
            secondaryHeader="Accounts"
            limit={8}
          />
        </div>
      )}
    </Stack>
  );
}

function sourceRows(d: DashboardData): Row[] {
  const app = d.appConnected;
  const maxVisitors = Math.max(1, ...d.trafficSources.map((r) => r.visitors));
  return d.trafficSources.map((r) => {
    const unknown = r.source === "unknown";
    const adsShare = r.visitors > 0 ? r.paidVisitors / r.visitors : 0;
    const secondary = unknown
      ? d.summary.untrackedBreakdown.slice(0, 3).map((b) => `${b.reason} ${b.count}`).join(" · ")
      : adsShare >= 0.5
        ? `${fmtPct(adsShare)} from ads`
        : r.paidVisitors > 0
          ? `${fmtInt(r.paidVisitors)} from ads`
          : undefined;
    return {
      id: r.source,
      cells: {
        source: <SourceCell source={r.source} share={unknown ? 0 : r.visitors / maxVisitors} secondary={secondary} />,
        visitors: unknown ? <span className="text-ui-muted">no visit</span> : fmtInt(r.visitors),
        accounts: app ? fmtInt(r.signups) : "—",
        conv: unknown || !app ? "—" : rate(r.signups, r.visitors),
        activated: r.activated == null || r.signups === 0 ? "—" : rate(r.activated, r.signups),
      },
      // Unknown has no sort values on purpose: missing sorts last in both directions.
      sort: unknown
        ? {}
        : {
            source: longLabel(r.source),
            visitors: r.visitors,
            accounts: r.signups,
            conv: r.visitors > 0 ? r.signups / r.visitors : null,
            activated: r.activated,
          },
      detail: sourceDetail(r, d),
      detailTitle: <SourceBadge source={r.source} long />,
      detailSubtitle: unknown ? "Accounts with no xyra.dev visit" : "Source",
    };
  });
}

const SOURCE_COLS: Column[] = [
  { key: "source", header: "Source", sortable: true, className: "w-[44%]" },
  { key: "visitors", header: "Visitors", numeric: true, sortable: true },
  { key: "accounts", header: "Accounts", numeric: true, sortable: true },
  { key: "conv", header: "Visit → acct", numeric: true, sortable: true, hideBelow: "sm" },
  { key: "activated", header: "AI connected", numeric: true, sortable: true, hideBelow: "sm" },
];

// ── Details tables ─────────────────────────────────────────────────────────

const linkLabel = (m: { medium: string | null; campaign: string | null; content: string | null; refCode: string | null }) =>
  [m.medium, m.campaign, m.content, m.refCode && `ref ${m.refCode}`].filter(Boolean).join(" · ") || "no tags";

function marketingRows(rows: MarketingRow[], debug: MarketingRowDebug[]): Row[] {
  const key = (m: { source: string; medium: string | null; campaign: string | null; content: string | null; refCode: string | null }) =>
    [m.source, m.medium, m.campaign, m.content, m.refCode].join("|");
  const dbg = new Map(debug.map((x) => [key(x), x]));
  return rows.map((m, i) => {
    const x = dbg.get(key(m));
    return {
      id: `${i}`,
      cells: {
        source: <SourceBadge source={m.source} long />,
        link: <span className="font-mono text-[12px]">{linkLabel(m)}</span>,
        visitors: fmtInt(m.visitors),
        accounts: m.approxSignups ? `${fmtInt(m.signups)}*` : fmtInt(m.signups),
        conv: rate(m.signups, m.visitors),
      },
      sort: { source: m.source, link: linkLabel(m), visitors: m.visitors, accounts: m.signups, conv: m.visitors ? m.signups / m.visitors : null },
      detail: x ? (
        <Fields
          items={[
            { label: "Sessions", value: fmtInt(x.sessions) },
            { label: "Accounts (approx.)", value: `${fmtInt(x.signups)} (${fmtInt(x.approxSignups)})` },
            { label: "Traffic", value: `${fmtDate(x.firstSeen)} → ${fmtDate(x.lastSeen)}` },
            { label: "Accounts made", value: x.firstSignupAt ? `${fmtDate(x.firstSignupAt)} → ${fmtDate(x.lastSignupAt)}` : "—" },
            { label: "Raw utm_source", value: x.rawSources.join(", ") || "—", mono: true },
            { label: "Sample landing", value: x.sampleLandingPath ?? "—", mono: true },
            { label: "Sample referrer", value: x.sampleReferrerDomain ?? "—", mono: true },
          ]}
        />
      ) : undefined,
      detailTitle: linkLabel(m),
      detailSubtitle: longLabel(m.source),
    };
  });
}

// ── The view ───────────────────────────────────────────────────────────────

export default function AnalyticsView({ data: d }: { data: DashboardData }) {
  const s = d.summary;
  const prev = d.prev;
  const { vs, prevLabel } = periodWords(d);
  const open = !d.window.endIso; // the last day is today: unfinished
  const days = d.signupsOverTime;
  const app = d.appConnected;

  // ── tiles ─────────────────────────────────────────────────────────────
  const conv = ratio(s.successfulSignups, s.uniqueVisitors);
  const prevConv = prev ? ratio(prev.successfulSignups, prev.uniqueVisitors) : null;
  const visitorsChange = prev ? relChange(s.uniqueVisitors, prev.uniqueVisitors) : null;
  const visitorsSpark = sample(days.map((p) => p.visitors));
  const prevSpark = prev ? sample(prev.visitorsByDay) : undefined;
  const convSpark = sample(rollingRatio(days.map((p) => p.siteSignups), days.map((p) => p.visitors)));

  // ── Do this ───────────────────────────────────────────────────────────
  const half = d.scrollDepth.find((r) => r.threshold === 50);
  const halfway = half?.sessions ?? 0;
  const homeSessions = half?.of ?? 0;
  const actions = doThis(
    ...analyticsActions({
      accountsKnown: app,
      visitors: s.uniqueVisitors,
      prevVisitors: prev?.uniqueVisitors ?? null,
      siteAccounts: s.successfulSignups,
      accounts: s.realSignups,
      unknownAccounts: s.unknownAccounts,
      ctaClickers: s.ctaClickers,
      sources: d.trafficSources.map((r) => ({
        source: r.source,
        label: channelLabel(r.source),
        visitors: r.visitors,
        accounts: r.signups,
        paidVisitors: r.paidVisitors,
        paidAccounts: r.paidSignups,
      })),
      timedSessions: d.engagement.sessionsWithTiming,
      bounceRate: d.engagement.sessionsWithTiming ? d.engagement.bounces / d.engagement.sessionsWithTiming : 0,
      sessions: homeSessions,
      halfwayRate: homeSessions ? halfway / homeSessions : 0,
    }),
  );

  // ── charts ────────────────────────────────────────────────────────────
  const visitorsData = days.map((p, i) => ({ x: p.date, visitors: p.visitors, prev: prev ? prev.visitorsByDay[i] ?? null : null }));
  const visitorsSeries: TrendSeries[] = [
    { key: "visitors", label: "Visitors", kind: "area", color: 1 },
    ...(prev ? [{ key: "prev", label: prevLabel, kind: "line" as const, color: "prev" as const }] : []),
  ];
  const stack = stackAccountsBySource(
    days.map((p) => p.date),
    d.accountDays,
    (ch) => SOURCE_SLOT[ch] ?? null,
    (ch) => channelLabel(ch),
  );
  const accountSeries: TrendSeries[] = stack.series.map((x) => ({
    key: x.key,
    label: x.label,
    kind: "bar",
    color: x.slot,
  }));

  // ── engagement ────────────────────────────────────────────────────────
  const e = d.engagement;
  const thin = e.sessionsWithTiming < ENGAGEMENT_MIN_SESSIONS;
  // Sections from pages that no longer exist (/apply, the waitlist, old homepage blocks).
  const oldSections = d.sectionEngagement.filter((r) => r.retired && r.uniqueSessions > 0);
  const outboundClicks = e.outbound.reduce((n, o) => n + o.clicks, 0);

  const totalAccounts = d.trafficSources.reduce((n, r) => n + r.signups, 0);
  const vsDelta = (value: number | null, base: number, format: "int" | "pct" | "pts" = "int") =>
    prev && value != null ? { value, base, format, vs } : undefined;

  return (
    <>
      {d.window.error && <Notice tone="warn">{d.window.error} Showing the last 30 days.</Notice>}
      {!app && (
        <Notice tone="warn" more={<p>Set APP_SUPABASE_SERVICE_ROLE_KEY (the app project&apos;s service-role key) in this environment.</p>}>
          App database not connected: accounts and activation read 0.
        </Notice>
      )}

      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="Visitors"
              value={<span title={fmtInt(s.uniqueVisitors)}>{fmtCompact(s.uniqueVisitors)}</span>}
              info="Unique people on xyra.dev in this period (first-party, team visits to /admin left out)."
              delta={
                visitorsChange != null
                  ? vsDelta(visitorsChange, (prev?.uniqueVisitors ?? 0) + s.uniqueVisitors, "pct")
                  : vsDelta(prev ? s.uniqueVisitors - prev.uniqueVisitors : null, s.uniqueVisitors)
              }
              spark={{ values: visitorsSpark, prev: prevSpark, partialLast: open, label: "Visitors per day" }}
              foot={`${count(s.totalSessions, "session")}`}
            />
            <KpiTile
              label="Accounts"
              value={app ? fmtInt(s.realSignups) : "—"}
              info="Every account made on app.xyra.dev in this period, any source (team and test accounts left out). Accounts made through a xyra.dev button count toward conversion."
              delta={app ? vsDelta(prev ? s.realSignups - prev.realSignups : null, s.realSignups + (prev?.realSignups ?? 0)) : undefined}
              spark={app ? { values: sample(days.map((p) => p.signups)), partialLast: open, label: "Accounts per day" } : undefined}
              foot={app ? `${fmtInt(s.successfulSignups)} via xyra.dev · ${fmtInt(s.unknownAccounts)} unknown` : "App database not connected"}
            />
            <KpiTile
              label="Visit → account"
              value={conv == null || !app ? "—" : s.uniqueVisitors < SMALL_N ? fmtOf(s.successfulSignups, s.uniqueVisitors) : fmtPct(conv)}
              info="Accounts made through a xyra.dev button ÷ visitors. Accounts with no site visit (phone app, invite, typed URL) aren't in it. Sparkline: trailing 7 days."
              delta={app && conv != null && prevConv != null ? vsDelta(conv - prevConv, s.successfulSignups + (prev?.successfulSignups ?? 0), "pts") : undefined}
              spark={app && conv != null ? { values: convSpark, partialLast: open, label: "Visit to account, trailing 7 days" } : undefined}
              foot={app ? `${fmtInt(s.successfulSignups)} of ${fmtInt(s.uniqueVisitors)} visitors` : "App database not connected"}
            />
            <KpiTile
              label="Activated"
              value={s.activated == null ? "—" : fmtInt(s.activated)}
              info={`Accounts made in this period that have connected an AI (Claude, ChatGPT…) by now. Source: ${d.activationLive ? "the app's activation view" : "the first MCP token (the activation view isn't live yet)"}.`}
              href="/admin/funnel"
              delta={s.activated != null ? vsDelta(prev?.activated != null ? s.activated - prev.activated : null, s.activated + (prev?.activated ?? 0)) : undefined}
              spark={s.activated != null ? { values: sample(days.map((p) => p.activated)), partialLast: open, label: "Activated accounts by sign-up day" } : undefined}
              foot={s.activated == null ? "App database not connected" : `${rate(s.activated, s.realSignups)} of accounts`}
            />
          </KpiRow>
        }
        actions={<ActionList items={actions} empty="Nothing needs you: no source is wasting visits and traffic is holding" />}
      />

      <Stack>
        <Section
          id="sources"
          title="Sources"
          info={`Each visitor counts once, under their first-ever touch: tag, referrer, ad click id or in-app browser. ${DIRECT_INFO} ${UNKNOWN_INFO}`}
          aside={app ? `${count(d.trafficSources.length, "source")} · ${count(totalAccounts, "account")}` : count(d.trafficSources.length, "source")}
          flush
        >
          <DataTable
            columns={SOURCE_COLS}
            rows={sourceRows(d)}
            defaultSort={{ key: app ? "accounts" : "visitors", dir: "desc" }}
            limit={10}
            empty="No visits or accounts in this period"
            caption="Visitors, accounts and AI connections by source"
          />
        </Section>

        <Grid>
          <Section
            id="visitors"
            title="Visitors per day"
            info="Unique visitors per Chicago day. The dashed line is the previous period, day for day."
            aside={<span className="ui-num">{fmtInt(s.uniqueVisitors)}</span>}
          >
            {days.length > 1 ? (
              <TrendChart data={visitorsData} series={visitorsSeries} partialLast={open} label="Visitors per day" />
            ) : (
              <EmptyState compact title="Not enough days to draw" />
            )}
          </Section>
          <Section
            title="Accounts per day"
            info="Accounts made per Chicago day, stacked by source. Grey Unknown = no xyra.dev visit (phone app, invite, typed URL)."
            aside={<span className="ui-num">{app ? fmtInt(s.realSignups) : "—"}</span>}
          >
            {!app ? (
              <EmptyState compact title="App database not connected" hint="Accounts are read from the app's Supabase project." />
            ) : d.accountDays.length === 0 ? (
              <EmptyState compact title="No accounts in this period" />
            ) : (
              <TrendChart data={stack.data} series={accountSeries} partialLast={open} label="Accounts per day by source" />
            )}
          </Section>
        </Grid>

        <Section
          id="engagement"
          title="Engagement"
          info="Visible-tab time per session, tracked since Dec 2026; only sessions that sent it count. Bounce = one page and under 10 s."
          aside={
            e.sessionsWithTiming === 0
              ? "engaged time starts when timing goes live"
              : thin
                ? `n = ${fmtInt(e.sessionsWithTiming)}, too few to trust`
                : `${fmtInt(e.sessionsWithTiming)} timed sessions`
          }
          details={
            <Stack>
              <Grid>
                <div>
                  <h3 className="mb-1 text-[13px] font-semibold text-ui-fg">Sections seen</h3>
                  <p className="mb-2 text-[12px] text-ui-muted">Scrolled into view, not clicked. Share = of the visits to that page.</p>
                  <BarList
                    items={d.sectionEngagement
                      .filter((r) => r.uniqueSessions > 0 && !r.retired)
                      .map((r) => ({ key: r.section, label: `${r.section.replace(/_/g, " ")}${r.page === "/" ? "" : ` · ${r.page}`}`, value: r.uniqueSessions, secondary: fmtPct(r.pctOfSessions / 100) }))}
                    labelHeader="Section"
                    valueHeader="Sessions"
                    secondaryHeader="Share"
                    limit={9}
                    empty="No section views in this period"
                  />
                  {oldSections.length > 0 && (
                    <p className="mt-2 text-[12px] text-ui-muted">
                      Old pages: {oldSections.map((r) => `${r.section.replace(/_/g, " ")} ${fmtInt(r.uniqueSessions)}`).join(" · ")}
                    </p>
                  )}
                </div>
                <div>
                  <h3 className="mb-1 text-[13px] font-semibold text-ui-fg">Homepage scroll depth</h3>
                  <p className="mb-2 text-[12px] text-ui-muted">Of the visits to xyra.dev/, how far down they got.</p>
                  <BarList
                    items={d.scrollDepth.map((r) => ({ key: `${r.threshold}`, label: `${r.threshold}% of the page`, value: r.sessions, secondary: fmtPct(r.pctOfSessions / 100) }))}
                    labelHeader="Reached"
                    valueHeader="Sessions"
                    secondaryHeader="Share"
                  />
                </div>
              </Grid>
              <Grid>
                <div className="-mx-4 sm:-mx-5">
                  <DataTable
                    columns={[
                      { key: "path", header: "Page", sortable: true },
                      { key: "views", header: "Views", numeric: true, sortable: true },
                      { key: "time", header: "Avg engaged", numeric: true, sortable: true },
                    ]}
                    rows={e.pages.map((p) => ({
                      id: p.path,
                      cells: { path: <span className="font-mono text-[12px]">{p.path}</span>, views: fmtInt(p.views), time: fmtDuration(p.avgEngagedSec) },
                      sort: { path: p.path, views: p.views, time: p.avgEngagedSec },
                    }))}
                    defaultSort={{ key: "views", dir: "desc" }}
                    limit={8}
                    empty="No timed page views yet"
                    caption="Top pages by engaged time"
                  />
                </div>
                <div className="-mx-4 sm:-mx-5">
                  <DataTable
                    columns={[
                      { key: "host", header: "Outbound to", sortable: true },
                      { key: "clicks", header: "Clicks", numeric: true, sortable: true },
                      { key: "people", header: "People", numeric: true, sortable: true },
                    ]}
                    rows={e.outbound.map((o) => ({
                      id: o.host,
                      cells: { host: <span className="font-mono text-[12px]">{o.host}</span>, clicks: fmtInt(o.clicks), people: fmtInt(o.uniqueClickers) },
                      sort: { host: o.host, clicks: o.clicks, people: o.uniqueClickers },
                    }))}
                    defaultSort={{ key: "clicks", dir: "desc" }}
                    limit={8}
                    empty="No outbound clicks yet"
                    caption="Outbound clicks"
                  />
                </div>
              </Grid>
            </Stack>
          }
          detailsLabel="Pages, sections, scroll, outbound links"
        >
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
            <MiniStat label="Median engaged time" value={e.sessionsWithTiming ? fmtDuration(e.medianEngagedSec) : "—"} foot={e.sessionsWithTiming ? `avg ${fmtDuration(e.avgEngagedSec)}` : "no timed sessions yet"} muted={thin} />
            <MiniStat
              label="Bounce"
              value={e.sessionsWithTiming ? rate(e.bounces, e.sessionsWithTiming) : "—"}
              foot={e.sessionsWithTiming ? `${fmtInt(e.bounces)} of ${fmtInt(e.sessionsWithTiming)} sessions` : "no timed sessions yet"}
              muted={thin}
            />
            <MiniStat label="Read half the homepage" value={rate(halfway, homeSessions)} foot={`${fmtInt(halfway)} of ${fmtInt(homeSessions)} homepage visits`} />
            <MiniStat label="Pressed Start" value={fmtInt(s.ctaClickers)} foot={`${rate(s.ctaClickers, s.uniqueVisitors)} of visitors`} />
          </div>
          {outboundClicks > 0 && <p className="mt-3 text-[12px] text-ui-muted">{count(outboundClicks, "outbound click")} to other sites</p>}
        </Section>

        <Details label="Campaigns and creatives" hint={`${count(d.campaignPerformance.length, "campaign")} · ${count(d.contentPerformance.length, "creative")}`}>
          <Stack>
            <div className="-mx-4 sm:-mx-5">
              <DataTable
                columns={[
                  { key: "campaign", header: "Campaign (utm_campaign)", sortable: true },
                  { key: "source", header: "Source", sortable: true, hideBelow: "sm" },
                  { key: "visitors", header: "Visitors", numeric: true, sortable: true },
                  { key: "accounts", header: "Accounts", numeric: true, sortable: true },
                  { key: "conv", header: "Visit → acct", numeric: true, sortable: true, hideBelow: "sm" },
                ]}
                rows={d.campaignPerformance.map((c) => ({
                  id: `${c.source}|${c.campaign}`,
                  cells: { campaign: <span className="font-mono text-[12px]">{c.campaign}</span>, source: <SourceBadge source={c.source} long />, visitors: fmtInt(c.visitors), accounts: fmtInt(c.signups), conv: rate(c.signups, c.visitors) },
                  sort: { campaign: c.campaign, source: c.source, visitors: c.visitors, accounts: c.signups, conv: c.visitors ? c.signups / c.visitors : null },
                }))}
                defaultSort={{ key: "accounts", dir: "desc" }}
                limit={8}
                empty="No tagged campaigns in this period"
                caption="Campaigns"
              />
            </div>
            <div className="-mx-4 sm:-mx-5">
              <DataTable
                columns={[
                  { key: "content", header: "Creative (utm_content)", sortable: true },
                  { key: "source", header: "Source", sortable: true, hideBelow: "sm" },
                  { key: "visitors", header: "Visitors", numeric: true, sortable: true },
                  { key: "accounts", header: "Accounts", numeric: true, sortable: true },
                  { key: "conv", header: "Visit → acct", numeric: true, sortable: true, hideBelow: "sm" },
                ]}
                rows={d.contentPerformance.map((c) => ({
                  id: `${c.source}|${c.content}`,
                  cells: {
                    content: <CellStack primary={<span className="font-mono text-[12px]">{c.content}</span>} secondary={c.campaign ?? undefined} />,
                    source: <SourceBadge source={c.source} long />,
                    visitors: fmtInt(c.visitors),
                    accounts: fmtInt(c.signups),
                    conv: rate(c.signups, c.visitors),
                  },
                  sort: { content: c.content, source: c.source, visitors: c.visitors, accounts: c.signups, conv: c.visitors ? c.signups / c.visitors : null },
                }))}
                defaultSort={{ key: "visitors", dir: "desc" }}
                limit={10}
                empty="No tagged creatives in this period"
                caption="Creatives"
              />
            </div>
            <p className="text-[12px] text-ui-muted">Accounts are credited to the tags the visit had when Start was pressed. Per-ad funnel: the Funnel tab.</p>
          </Stack>
        </Details>

        <Details label="Start buttons" hint={`${count(d.ctaPerformance.length, "button")} · ${count(s.ctaClickers, "person", "people")} pressed`}>
          <div className="-mx-4 sm:-mx-5">
            <DataTable
              columns={[
                { key: "where", header: "Where", sortable: true },
                { key: "label", header: "Label", sortable: true, hideBelow: "sm" },
                { key: "clicks", header: "Clicks", numeric: true, sortable: true },
                { key: "people", header: "People", numeric: true, sortable: true },
              ]}
              rows={d.ctaPerformance.map((c) => ({
                id: `${c.location}|${c.label}`,
                cells: { where: c.location.replace(/_/g, " "), label: c.label, clicks: fmtInt(c.clicks), people: fmtInt(c.uniqueClickers) },
                sort: { where: c.location, label: c.label, clicks: c.clicks, people: c.uniqueClickers },
              }))}
              defaultSort={{ key: "clicks", dir: "desc" }}
              empty="No button presses in this period"
              caption="Start buttons"
            />
          </div>
        </Details>

        {d.referrals.length > 0 && (
          <Details label="Referral codes" hint={count(d.referrals.length, "code")}>
            <div className="-mx-4 sm:-mx-5">
              <DataTable
                columns={[
                  { key: "code", header: "Code", sortable: true },
                  { key: "visitors", header: "Visitors", numeric: true, sortable: true },
                  { key: "accounts", header: "Accounts", numeric: true, sortable: true },
                  { key: "conv", header: "Visit → acct", numeric: true, sortable: true, hideBelow: "sm" },
                  { key: "last", header: "Last visit", numeric: true, sortable: true, hideBelow: "md" },
                ]}
                rows={d.referrals.map((r) => ({
                  id: r.refCode,
                  cells: {
                    code: <span className="font-mono text-[12px]">{r.refCode}</span>,
                    visitors: fmtInt(r.visitors),
                    accounts: r.attributedSignups > r.matchedSignups ? `${fmtInt(r.attributedSignups)}*` : fmtInt(r.attributedSignups),
                    conv: r.conversionLabel,
                    last: fmtDate(r.lastVisit),
                  },
                  sort: { code: r.refCode, visitors: r.visitors, accounts: r.attributedSignups, conv: r.conversionRate, last: r.lastVisit },
                }))}
                defaultSort={{ key: "accounts", dir: "desc" }}
                caption="Referral codes"
              />
            </div>
            <p className="mt-2 text-[12px] text-ui-muted">Marketing attribution, not the reward ledger (that is on Referrals). * some accounts had no tracked press.</p>
          </Details>
        )}

        <Details label="Every link (debug)" hint={`${count(d.marketing.length, "link")} · ${count(d.unmatchedSignups.reduce((n, r) => n + r.signups, 0), "unmatched account")}`}>
          <Stack>
            <div className="-mx-4 sm:-mx-5">
              <DataTable
                columns={[
                  { key: "source", header: "Source", sortable: true },
                  { key: "link", header: "Medium · campaign · content · ref", sortable: true, hideBelow: "sm" },
                  { key: "visitors", header: "Visitors", numeric: true, sortable: true },
                  { key: "accounts", header: "Accounts", numeric: true, sortable: true },
                  { key: "conv", header: "Visit → acct", numeric: true, sortable: true, hideBelow: "md" },
                ]}
                rows={marketingRows(d.marketing, d.marketingDebug)}
                defaultSort={{ key: "visitors", dir: "desc" }}
                limit={12}
                empty="No links in this period"
                caption="Every link, by marketing identity"
              />
            </div>
            {d.unmatchedSignups.length > 0 && (
              <div>
                <h3 className="mb-1 text-[13px] font-semibold text-ui-fg">Accounts whose visit wasn&apos;t tracked</h3>
                <Fields items={d.unmatchedSignups.map((u) => ({ label: `${longLabel(u.source)} · ${linkLabel(u)}`, value: fmtInt(u.signups) }))} />
              </div>
            )}
            <div className="-mx-4 sm:-mx-5">
              <DataTable
                columns={[
                  { key: "src", header: "utm_source", sortable: true },
                  { key: "rest", header: "medium · campaign · content", sortable: true, hideBelow: "sm" },
                  { key: "ref", header: "Referrer · landing", sortable: true, hideBelow: "md" },
                  { key: "sessions", header: "Sessions", numeric: true, sortable: true },
                  { key: "accounts", header: "Accounts", numeric: true, sortable: true },
                ]}
                rows={d.campaigns.map((c, i) => ({
                  id: `${i}`,
                  cells: {
                    src: <span className="font-mono text-[12px]">{c.utmSource ?? "—"}</span>,
                    rest: <span className="font-mono text-[12px]">{[c.utmMedium, c.utmCampaign, c.utmContent].filter(Boolean).join(" · ") || "—"}</span>,
                    ref: <span className="font-mono text-[12px]">{[c.referrerDomain, c.landingPath].filter(Boolean).join(" · ") || "—"}</span>,
                    sessions: fmtInt(c.sessions),
                    accounts: c.approxSignups ? `${fmtInt(c.signups)}*` : fmtInt(c.signups),
                  },
                  sort: { src: c.utmSource, rest: c.utmCampaign, ref: c.referrerDomain, sessions: c.sessions, accounts: c.signups },
                }))}
                defaultSort={{ key: "sessions", dir: "desc" }}
                limit={10}
                empty="No sessions in this period"
                caption="Raw sessions by exact link"
              />
            </div>
            <p className="text-[12px] text-ui-muted">Session-level: a visitor who came twice through different links appears twice, so totals differ from Sources. * includes accounts whose press wasn&apos;t tracked.</p>
          </Stack>
        </Details>

        <Details label="How these numbers are counted">
          <Stack>
            <Fields
              items={[
                { label: "Sessions", value: fmtInt(s.totalSessions) },
                { label: "Pressed Start (people)", value: fmtInt(s.ctaClickers) },
                { label: "Start → account", value: rate(s.successfulSignups, s.ctaClickers) },
                { label: "Phone → laptop emails", value: fmtInt(s.handoffEmails) },
                { label: "Accounts with an invite code", value: fmtInt(s.inviteAccounts) },
                { label: "Site accounts joined to their visits", value: fmtOf(s.accountsJoinedToVisits, s.successfulSignups) },
                ...(s.legacySignups > s.unknownAccounts ? [{ label: "Accounts before tracking started", value: fmtInt(s.legacySignups - s.unknownAccounts) }] : []),
                ...(s.importSignups ? [{ label: "Imported contacts (left out)", value: fmtInt(s.importSignups) }] : []),
                { label: "Tracking since", value: d.trackingStartDate ? fmtDate(d.trackingStartDate) : "first event" },
                { label: "Activation source", value: d.activationLive ? "user_activation_v1" : "agent_tokens (view not live)" },
              ]}
            />
            <ul className="list-disc space-y-1 pl-4 text-[13px] text-ui-fg-2">
              <li>A visitor&apos;s source is their first-ever touch, so it never changes with the period picked.</li>
              <li>An account&apos;s source is its visitor&apos;s first touch when ft_vid joins them, else its own first-touch tags.</li>
              <li>Direct: visited xyra.dev with no tag, referrer, ad click id or in-app browser. Unknown: an account with no visit at all.</li>
              <li>Ads = a paid utm_medium (cpc, paid…) or an ad click id; fbclid alone isn&apos;t paid.</li>
              <li>
                Do this fires on: ≥ {RULES.zeroAccountsMinVisits} visits and 0 accounts · unknown over {fmtPct(RULES.unknownShare)} of ≥ {RULES.unknownMinAccounts} accounts · traffic
                down {fmtPct(-RULES.trafficDrop)} on ≥ {RULES.trafficDropMinPrev} · presses ≥ {RULES.ctaGapMultiple}× accounts · bounce ≥ {fmtPct(RULES.bounceHigh)} · a source at ≥{" "}
                {RULES.doubleDownMultiple}× average conversion.
              </li>
              <li>Tag links with xyra.dev/go/ig/… and /go/x/… (docs/tracking-links.md).</li>
            </ul>
          </Stack>
        </Details>
      </Stack>
    </>
  );
}

