import type { ReactNode } from "react";
import { normalizeSource } from "@/lib/analyticsSource";
import {
  ActionList,
  CellStack,
  DataTable,
  Details,
  Fields,
  Grid,
  KpiRow,
  KpiTile,
  Notice,
  Overview,
  Pill,
  Section,
  SMALL_N,
  SourceBadge,
  Stack,
  UNKNOWN_LABEL,
  count,
  doThis,
  fmtCompact,
  fmtDate,
  fmtDateTime,
  fmtDuration,
  fmtInt,
  fmtOf,
  fmtPct,
  sourceLabel,
  type Column,
  type Row,
  type Tone,
} from "../_ui";
import { relChange } from "../analytics/metrics";
import { DIRECT_INFO, UNKNOWN_INFO } from "../analytics/sources";
import type { AutoSave, AutoSaveStage, CreativeRow, ImportStage, DropoffStopKey, FunnelData, RecentAccount, Source, StartDropoff, Step } from "./data";
import { FunnelSwitch } from "./FunnelSwitch";
import { FUNNEL_RULES, PENDING_NOTE, funnelActions, siteOnly, type PathFunnel, type PathKey } from "./steps";

// /admin/funnel: where do people fall out between the ad and paying?
// Server component; FunnelSwitch (All · Phone · Laptop) is the only client
// piece of its own.

const NO_TAGS = "(no ad tags)";

const ORIGIN: Record<Source, string> = {
  site: "Site button",
  handoff: "Phone → laptop link",
  invite: "Invite code",
  unknown: "Unknown",
};

const REACHED_TONE: Record<string, Tone> = {
  paying: "good",
  trial: "accent",
  checkout: "warn",
  paywall: "warn",
  "AI connected": "accent",
};

function rate(n: number, of: number): string {
  if (of <= 0) return "—";
  return of < SMALL_N ? fmtOf(n, of) : fmtPct(n / of);
}

/** Source lists name the unknown bucket in full. */
const longLabel = (key: string) => (key === "unknown" ? UNKNOWN_LABEL : sourceLabel(key));

/** A creative row's source key: the untagged key carries it; tagged rows normalise their raw utm_source. */
function creativeSource(r: CreativeRow): string {
  if (r.key.startsWith(NO_TAGS)) return r.key.slice(NO_TAGS.length).replace(/^ · /, "") || "direct";
  return normalizeSource(r.source);
}

function Steps({ steps }: { steps: Step[] }) {
  return (
    <Fields
      items={steps.map((s, i) => {
        const base = i === 0 ? null : s.ofFirst ? steps[0].n : steps[i - 1].n;
        return {
          label: s.note ? (
            <span>
              {s.label} <span className="text-ui-muted">· {s.note}</span>
            </span>
          ) : (
            s.label
          ),
          value: base == null ? fmtInt(s.n) : `${fmtInt(s.n)} · ${rate(s.n, base)}`,
        };
      })}
    />
  );
}

function timeline(a: RecentAccount): ReactNode {
  const v = a.activation;
  if (!v) {
    return <p className="text-[13px] text-ui-muted">Activation timeline {PENDING_NOTE}.</p>;
  }
  return (
    <Fields
      items={[
        { label: "Tour", value: v.tour_outcome ? `${v.tour_outcome.replace("_", " ")}${v.tour_last_step ? ` (last step ${v.tour_last_step})` : ""}` : "not started" },
        {
          label: "First action",
          value: v.first_action_at
            ? `${v.first_action_kind ?? "action"} · ${v.time_to_first_action_s != null ? `${fmtDuration(v.time_to_first_action_s)} after sign-up` : fmtDateTime(v.first_action_at)}`
            : "—",
        },
        { label: "AI connected", value: v.first_ai_connected_at ? `${v.first_ai_connected_app ?? "AI"} · ${fmtDate(v.first_ai_connected_at)}` : "—" },
        { label: "Active days, first week", value: v.active_days_7d != null ? fmtInt(v.active_days_7d) : "—" },
        { label: "Boards · memories, first week", value: `${fmtInt(v.boards_7d)} · ${fmtInt(v.memories_7d)}` },
        { label: "Last seen", value: fmtDateTime(v.last_seen_at) },
        { label: "Signed up with", value: [v.signup_method, v.platform].filter(Boolean).join(" · ") || "—" },
      ]}
    />
  );
}

function accountDetail(a: RecentAccount): ReactNode {
  return (
    <Stack>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={REACHED_TONE[a.reached] ?? "neutral"}>{a.reached}</Pill>
        {a.internal && <Pill>team</Pill>}
      </div>
      <Fields
        items={[
          { label: "Made", value: fmtDateTime(a.createdAt) },
          { label: "Came in through", value: ORIGIN[a.source] },
          { label: "Source", value: <SourceBadge source={a.sourceKey} long /> },
          ...(a.unknownReason ? [{ label: "Best guess", value: a.unknownReason }] : []),
          { label: "Creative", value: a.creative ?? "—", mono: !!a.creative },
          { label: "Finished the tour", value: a.flags.tourDone ? "yes" : "no" },
          { label: "AI connected", value: a.flags.ai ? "yes" : "no" },
          ...(a.flags.ai
            ? [
                { label: "Brought over what it knows", value: a.setup.broughtOver ? "yes" : "no" },
                { label: "Saves on its own", value: a.setup.saidSaved ? `said yes: ${a.setup.apps.join(", ")}${a.setup.savedSince ? " · it has saved since" : " · nothing saved since"}` : a.setup.openedRule ? "opened the step, didn't confirm" : "not set up" },
              ]
            : []),
        ]}
      />
      <div>
        <h3 className="mb-1 text-[13px] font-semibold text-ui-fg">Activation</h3>
        {timeline(a)}
      </div>
    </Stack>
  );
}

// ── Pressed Start, no account ──────────────────────────────────────────────
// Its own section, always open: the number to watch is how many new people
// press Start and then never make an account, and where they stop.

const STOP_SHORT: Record<DropoffStopKey, string> = {
  phone_no_send: "Closed the email box (phone)",
  phone_link_unused: "Never opened the laptop link",
  laptop_never_arrived: "Never reached sign-up page",
  page_idle: "Left sign-up page untouched",
  typed_no_press: "Typed, didn't press",
  pressed_no_finish: "Pressed Google/Create, didn't finish",
  error: "Got an error",
  before_tracking: "Before Dec 16 (not recorded)",
};

/** Pressed Start always matches the funnel; say why Made an account may not. */
function VsFunnel({ sd }: { sd: StartDropoff }) {
  const f = sd.vsFunnel;
  if (f.accounts === sd.madeAccount) return null;
  const why: string[] = [];
  if (f.accountsNotFollowed > 0) why.push(`${fmtInt(f.accountsNotFollowed)} of its accounts belong to people who pressed Start before this period, or whose sign-up isn't linked to their visit`);
  if (f.accountsElsewhere > 0) why.push(`${fmtInt(f.accountsElsewhere)} ${f.accountsElsewhere === 1 ? "person" : "people"} here pressed Start but signed up through an invite or code link, which the funnel counts under By origin`);
  return (
    <p className="text-[13px] text-ui-muted">
      Pressed Start is the same {fmtInt(f.pressed)} people as the funnel above. Its Account step says {fmtInt(f.accounts)}, not {fmtInt(sd.madeAccount)}, because it counts every account made in the period
      {why.length ? `: ${why.join("; ")}.` : "."}
    </p>
  );
}

function StartDropoffSection({ sd }: { sd: StartDropoff }) {
  const since = fmtDate(sd.since);
  const stopCols: Column[] = [
    { key: "stop", header: "Where they stopped", sortable: false },
    { key: "n", header: "People", numeric: true, sortable: true },
    { key: "share", header: "Of those who left", numeric: true, sortable: true, hideBelow: "sm" },
    { key: "phone", header: "Phone", numeric: true, sortable: true, hideBelow: "md" },
    { key: "laptop", header: "Laptop", numeric: true, sortable: true, hideBelow: "md" },
  ];
  const stopRows: Row[] = sd.stops.map((s, i) => ({
    id: s.key,
    muted: s.n === 0,
    cells: {
      stop: <CellStack primary={s.label} secondary={s.hint} />,
      n: fmtInt(s.n),
      share: rate(s.n, sd.noAccount),
      phone: s.phone ? fmtInt(s.phone) : "—",
      laptop: s.laptop ? fmtInt(s.laptop) : "—",
    },
    sort: { stop: i, n: s.n, share: s.n, phone: s.phone, laptop: s.laptop },
  }));
  const recentCols: Column[] = [
    { key: "when", header: "Pressed Start", sortable: true },
    { key: "device", header: "On", sortable: true, hideBelow: "sm" },
    { key: "source", header: "Came from", sortable: true, hideBelow: "sm" },
    { key: "stop", header: "Stopped at", sortable: true },
  ];
  const recentRows: Row[] = sd.recent.map((r) => ({
    id: `${r.visitor}`,
    cells: {
      when: <span className="whitespace-nowrap text-ui-fg-2">{fmtDateTime(r.at)}</span>,
      device: r.device,
      source: <SourceBadge source={r.source} long />,
      stop: r.error ? `${STOP_SHORT[r.stop]} (${r.error.replace(/_/g, " ")})` : STOP_SHORT[r.stop],
    },
    sort: { when: r.at, device: r.device, source: r.source, stop: STOP_SHORT[r.stop] },
  }));
  const biggest = sd.stops.reduce((a, b) => (b.n > a.n ? b : a), sd.stops[0]);

  return (
    <Section
      id="start-no-account"
      title="Pressed Start, didn't make an account"
      info={`New people only: anyone who turned out to already have an account is left out (${fmtInt(sd.existing)} this period). The same people as the funnel's Pressed Start. Each is followed from their first Start press to an account by their visitor id, across the phone→laptop email too. The sign-up page started recording on ${since}, so earlier presses are in their own row: we only know they made no account.`}
    >
      <Stack>
        <KpiRow>
          <KpiTile label="Pressed Start" value={fmtInt(sd.pressed)} foot="new people, phone or laptop" />
          <KpiTile label="Made an account" value={fmtInt(sd.madeAccount)} foot={`${rate(sd.madeAccount, sd.pressed)} of those who pressed`} />
          <KpiTile label="Left without an account" value={fmtInt(sd.noAccount)} foot={`${rate(sd.noAccount, sd.pressed)} of those who pressed`} attention={sd.noAccount > 0} />
        </KpiRow>
        <VsFunnel sd={sd} />
        {sd.pressed === 0 ? (
          <p className="text-[13px] text-ui-muted">Nobody new pressed Start in this period.</p>
        ) : (
          <>
            <p className="text-[14px] text-ui-fg-2">
              {fmtInt(sd.pressed)} new {sd.pressed === 1 ? "person" : "people"} pressed Start. {fmtInt(sd.madeAccount)} made an account;{" "}
              <b className="text-ui-fg">{fmtInt(sd.noAccount)} left without one</b>
              {sd.noAccount > 0 && biggest.n > 0 ? `. The most common place they stopped: ${biggest.label.toLowerCase()} (${fmtInt(biggest.n)}).` : "."}
            </p>
            <div className="-mx-4 sm:-mx-5">
              <DataTable columns={stopCols} rows={stopRows} caption="Where people who pressed Start stopped" empty="Nobody left without an account" />
            </div>
            {sd.recent.length > 0 && (
              <div>
                <h3 className="mb-1 text-[13px] font-semibold text-ui-fg">Latest who left</h3>
                <div className="-mx-4 sm:-mx-5">
                  <DataTable columns={recentCols} rows={recentRows} defaultSort={{ key: "when", dir: "desc" }} limit={8} caption="Latest people who pressed Start and left" />
                </div>
                <p className="mt-1 text-[12px] text-ui-muted">Anonymous: they never gave an email, so there&apos;s no one to contact. Times are Chicago.</p>
              </div>
            )}
          </>
        )}
      </Stack>
    </Section>
  );
}

// ── Connected an AI → made it automatic ───────────────────────────────────
// Always open: a connected AI only saves when asked until its rule is pasted
// into its own settings, so this is the step that makes xyra work on its own.

const AUTO_STAGE: Record<AutoSaveStage, { label: string; hint: string; short: string; tone: Tone }> = {
  not_opened: { label: "Never opened the step", hint: "Connected an AI, never opened \"make it automatic\". Their AI only saves when asked.", short: "never opened it", tone: "warn" },
  opened: { label: "Opened it, didn't finish", hint: "Copied the rule and opened their AI's settings, never said it's saved.", short: "opened, didn't finish", tone: "warn" },
  said: { label: "Said it's done, nothing saved yet", hint: "Said the rule is saved; their AI hasn't saved anything on its own since. xyra can't see the AI's settings.", short: "said done, no save yet", tone: "accent" },
  working: { label: "Working: their AI has saved on its own", hint: "Their AI saved something outside an import after they said it's set up.", short: "working", tone: "good" },
};
const AUTO_ORDER: AutoSaveStage[] = ["not_opened", "opened", "said", "working"];
const IMPORT_STAGE: Record<ImportStage, { label: string; hint: string; short: string; tone: Tone }> = {
  not_pressed: { label: "Never pressed \"bring over what it knows\"", hint: "Connected an AI, never started the import. Their brain starts empty.", short: "not started", tone: "warn" },
  pressed: { label: "Pressed it, the import never ran", hint: "The app copied the import message; nothing came in, so they never pasted it into their AI or it didn't send.", short: "pressed, nothing came in", tone: "warn" },
  ran: { label: "Import ran: their memories came in", hint: "Their AI sent memories marked as an import.", short: "ran", tone: "good" },
};
const IMPORT_ORDER: ImportStage[] = ["not_pressed", "pressed", "ran"];
const APP_NAME: Record<string, string> = { claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini", perplexity: "Perplexity", grok: "Grok", muse: "Muse" };

function AutoSaveSection({ a }: { a: AutoSave }) {
  const since = fmtDate(a.since);
  const byStage = (k: AutoSaveStage) => a.people.filter((p) => p.stage === k).length;
  const stageCols: Column[] = [
    { key: "stage", header: "Making it automatic", sortable: false },
    { key: "n", header: "People", numeric: true, sortable: true },
    { key: "share", header: "Of those who connected", numeric: true, sortable: true, hideBelow: "sm" },
  ];
  const importCols: Column[] = stageCols.map((c) => (c.key === "stage" ? { ...c, header: "Bringing over what it knows" } : c));
  const byImport = (k: ImportStage) => a.people.filter((p) => p.importStage === k).length;
  const importRows: Row[] = IMPORT_ORDER.map((k, i) => ({
    id: `import-${k}`,
    muted: byImport(k) === 0,
    cells: { stage: <CellStack primary={IMPORT_STAGE[k].label} secondary={IMPORT_STAGE[k].hint} />, n: fmtInt(byImport(k)), share: rate(byImport(k), a.connected) },
    sort: { stage: i, n: byImport(k), share: byImport(k) },
  }));
  const stageRows: Row[] = AUTO_ORDER.map((k, i) => ({
    id: k,
    muted: byStage(k) === 0,
    cells: { stage: <CellStack primary={AUTO_STAGE[k].label} secondary={AUTO_STAGE[k].hint} />, n: fmtInt(byStage(k)), share: rate(byStage(k), a.connected) },
    sort: { stage: i, n: byStage(k), share: byStage(k) },
  }));
  const peopleCols: Column[] = [
    { key: "when", header: "Connected", sortable: true },
    { key: "who", header: "Account", sortable: true },
    { key: "ai", header: "AI", sortable: true, hideBelow: "sm" },
    { key: "import", header: "Import", sortable: true },
    { key: "stage", header: "Made it automatic?", sortable: true },
  ];
  const peopleRows: Row[] = a.people.map((p) => ({
    id: p.id,
    muted: p.internal,
    cells: {
      when: <span className="whitespace-nowrap text-ui-fg-2">{fmtDateTime(p.connectedAt)}</span>,
      who: <CellStack primary={p.email || p.id.slice(0, 8)} secondary={p.name ?? undefined} />,
      ai: p.apps.length ? p.apps.map((x) => APP_NAME[x] ?? x).join(", ") : "—",
      import: <Pill tone={IMPORT_STAGE[p.importStage].tone}>{p.importStage === "ran" ? `ran · ${fmtInt(p.imported)} ${p.imported === 1 ? "memory" : "memories"}` : IMPORT_STAGE[p.importStage].short}</Pill>,
      stage: <Pill tone={AUTO_STAGE[p.stage].tone}>{AUTO_STAGE[p.stage].short}</Pill>,
    },
    sort: { when: p.connectedAt, who: p.email, ai: p.apps.join(","), import: IMPORT_ORDER.indexOf(p.importStage) * 1e6 + p.imported, stage: AUTO_ORDER.indexOf(p.stage) },
  }));
  const notYet = a.connected - a.said;

  return (
    <Section
      id="auto-save"
      title="Connected an AI → ran the import → made it automatic"
      aside={`AIs connected since ${since}`}
      info={`Accounts from this period whose first AI connection is on or after ${since}, when the app started recording the "make it automatic" step. "Made it automatic" is their word (xyra can't see an AI's settings); "Working" is proof: that AI saved something on its own afterwards.`}
    >
      <Stack>
        <KpiRow>
          <KpiTile label="Connected an AI" value={fmtInt(a.connected)} foot={`since ${since}`} />
          <KpiTile label="Ran the import" value={fmtInt(a.importRan)} foot={`${rate(a.importRan, a.connected)} · ${fmtInt(a.importPressed)} pressed it`} attention={a.importRan < a.connected} />
          <KpiTile label="Made it automatic" value={fmtInt(a.said)} foot={`${rate(a.said, a.connected)} of those who connected`} attention={notYet > 0 && a.importRan === a.connected} />
          <KpiTile label="Working on its own" value={fmtInt(a.working)} foot={`${rate(a.working, a.connected)} of those who connected`} />
        </KpiRow>
        {a.connected === 0 ? (
          <p className="text-[13px] text-ui-muted">Nobody in this period connected an AI since {since}.</p>
        ) : (
          <>
            <p className="text-[14px] text-ui-fg-2">
              {fmtInt(a.connected)} {a.connected === 1 ? "account" : "accounts"} connected an AI. {fmtInt(a.importRan)} ran the import ({fmtInt(a.importPressed)} pressed the button). {fmtInt(a.said)} made it automatic
              {a.said > 0 ? ` and ${fmtInt(a.working)} of those AIs have saved on their own since` : ""};{" "}
              <b className="text-ui-fg">{fmtInt(notYet)} still have an AI that only saves when asked</b>.
            </p>
            <div className="-mx-4 sm:-mx-5">
              <DataTable columns={importCols} rows={importRows} caption="Where people are on bringing over what their AI knows" />
            </div>
            <div className="-mx-4 sm:-mx-5">
              <DataTable columns={stageCols} rows={stageRows} caption="Where people are on making their AI automatic" />
            </div>
            <div>
              <h3 className="mb-1 text-[13px] font-semibold text-ui-fg">Who connected an AI</h3>
              <div className="-mx-4 sm:-mx-5">
                <DataTable columns={peopleCols} rows={peopleRows} defaultSort={{ key: "when", dir: "desc" }} limit={8} caption="Accounts that connected an AI, whether the import ran, and whether they made it automatic" />
              </div>
            </div>
          </>
        )}
      </Stack>
    </Section>
  );
}

export default function FunnelView({ data: d }: { data: FunnelData }) {
  const app = d.appConnected;
  const t = d.totals;
  const visitors = d.site.visitors;
  const siteAccounts = d.unattributed.siteAccounts;
  const prev = d.prev;
  const days = prev ? Math.round((Date.parse(d.window.endIso ?? new Date(d.generatedAt).toISOString()) - Date.parse(d.window.startIso!)) / 86_400_000) : 0;
  const vs = prev ? `vs prev ${d.window.preset === "custom" ? `${days}d` : d.window.preset}` : undefined;

  // Without the app database the account steps are unknown, not zero.
  const paths: Record<PathKey, PathFunnel> = app
    ? d.paths
    : { all: siteOnly(d.paths.all), phone: siteOnly(d.paths.phone), laptop: siteOnly(d.paths.laptop) };

  // ── Do this ───────────────────────────────────────────────────────────
  const actions = doThis(
    ...funnelActions({
      paths: [d.paths.all, d.paths.phone, d.paths.laptop],
      cohort: d.cohort,
      creatives: d.creatives.map((c) => ({ key: c.key, visitors: c.visitors, accounts: c.accounts, untagged: c.key.startsWith(NO_TAGS) })),
      appConnected: app,
      nowMs: d.generatedAt,
    }),
  );

  // ── tables ────────────────────────────────────────────────────────────
  const originCols: Column[] = [
    { key: "origin", header: "Came in through", sortable: true },
    { key: "accounts", header: "Accounts", numeric: true, sortable: true },
    { key: "tour", header: "Tour done", numeric: true, sortable: true, hideBelow: "sm" },
    { key: "ai", header: "AI connected", numeric: true, sortable: true },
    { key: "paying", header: "Paying", numeric: true, sortable: true, hideBelow: "sm" },
  ];
  const originRows: Row[] = d.byOrigin
    .filter((o) => app && (o.accounts > 0 || o.origin === "site"))
    .map((o) => ({
      id: o.origin,
      cells: {
        origin: (
          <CellStack
            primary={o.origin === "unknown" ? <SourceBadge source="unknown" label={UNKNOWN_LABEL} /> : ORIGIN[o.origin]}
            secondary={o.origin === "unknown" ? d.unknownBreakdown.slice(0, 3).map((b) => `${b.reason} ${b.count}`).join(" · ") : undefined}
          />
        ),
        accounts: fmtInt(o.accounts),
        tour: rate(o.tour, o.accounts),
        ai: rate(o.ai, o.accounts),
        paying: rate(o.paying, o.accounts),
      },
      sort: { origin: ORIGIN[o.origin], accounts: o.accounts, tour: o.tour, ai: o.ai, paying: o.paying },
      ...(o.origin === "unknown" && d.unknownBreakdown.length
        ? {
            detail: (
              <Stack>
                <p className="text-[13px] text-ui-fg-2">{UNKNOWN_INFO}</p>
                <Fields items={d.unknownBreakdown.map((b) => ({ label: b.reason, value: fmtInt(b.count) }))} />
              </Stack>
            ),
            detailTitle: UNKNOWN_LABEL,
            detailSubtitle: "Best guess from what the app stored",
          }
        : {}),
    }));

  const latestCols: Column[] = [
    { key: "when", header: "Made", sortable: true },
    { key: "who", header: "Account", sortable: true },
    { key: "source", header: "Source", sortable: true, hideBelow: "sm" },
    { key: "reached", header: "Got to", sortable: true },
  ];
  const latestRows: Row[] = d.recent.map((a) => ({
    id: a.id,
    muted: a.internal,
    cells: {
      when: <span className="whitespace-nowrap text-ui-fg-2">{fmtDateTime(a.createdAt)}</span>,
      who: <CellStack primary={a.email || a.id.slice(0, 8)} secondary={a.creative ?? undefined} />,
      source: <SourceBadge source={a.sourceKey} long />,
      reached: <Pill tone={REACHED_TONE[a.reached] ?? "neutral"}>{a.reached}</Pill>,
    },
    sort: { when: a.createdAt, who: a.email, source: a.sourceKey, reached: a.reached },
    detail: accountDetail(a),
    detailTitle: a.email || "Account",
    detailSubtitle: fmtDateTime(a.createdAt),
  }));

  const creativeCols: Column[] = [
    { key: "creative", header: "Creative (utm_content)", sortable: true },
    { key: "visitors", header: "Visitors", numeric: true, sortable: true },
    { key: "starts", header: "Pressed Start", numeric: true, sortable: true, hideBelow: "sm" },
    { key: "emails", header: "Emails", numeric: true, sortable: true, hideBelow: "md" },
    { key: "accounts", header: "Accounts", numeric: true, sortable: true },
    { key: "conv", header: "Visit → acct", numeric: true, sortable: true, hideBelow: "sm" },
    { key: "ai", header: "AI connected", numeric: true, sortable: true, hideBelow: "md" },
    { key: "paid", header: "Paid", numeric: true, sortable: true, hideBelow: "md" },
  ];
  const creativeRows: Row[] = d.creatives.map((r) => {
    const untagged = r.key.startsWith(NO_TAGS);
    const src = creativeSource(r);
    return {
      id: r.key,
      muted: untagged,
      cells: {
        creative: untagged ? (
          <CellStack primary={<span className="text-ui-fg-2">No ad tags</span>} secondary={longLabel(src)} />
        ) : (
          <CellStack primary={<span className="font-mono text-[12px]">{r.key}</span>} secondary={[longLabel(src), r.campaign].filter(Boolean).join(" · ")} />
        ),
        visitors: fmtInt(r.visitors),
        starts: fmtInt(r.ctaClicks),
        emails: fmtInt(r.emails),
        accounts: fmtInt(r.accounts),
        conv: rate(r.accounts, r.visitors),
        ai: fmtInt(r.activated),
        paid: fmtInt(r.paid),
      },
      sort: {
        creative: untagged ? `~${r.key}` : r.key,
        visitors: r.visitors,
        starts: r.ctaClicks,
        emails: r.emails,
        accounts: r.accounts,
        conv: r.visitors ? r.accounts / r.visitors : null,
        ai: r.activated,
        paid: r.paid,
      },
    };
  });
  const tagged = d.creatives.filter((c) => !c.key.startsWith(NO_TAGS)).length;

  const visitorsChange = prev ? relChange(visitors.total, prev.visitors) : null;
  const ct = (iso: string | null) => (iso ? fmtDateTime(iso) : "the next deploy");

  return (
    <>
      {d.window.error && <Notice tone="warn">{d.window.error} Showing the last 30 days.</Notice>}
      {!app && (
        <Notice tone="warn" more={<p>Set APP_SUPABASE_SERVICE_ROLE_KEY (the app project&apos;s service-role key) in this environment.</p>}>
          App database not connected: account, activation and paying steps read 0.
        </Notice>
      )}

      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="Visitors"
              value={<span title={fmtInt(visitors.total)}>{fmtCompact(visitors.total)}</span>}
              info="Unique people with a pageview on xyra.dev in this period."
              delta={
                prev
                  ? visitorsChange != null
                    ? { value: visitorsChange, format: "pct", base: visitors.total + prev.visitors, vs }
                    : { value: visitors.total - prev.visitors, base: visitors.total, vs }
                  : undefined
              }
              foot={`${fmtInt(visitors.phone)} phone · ${fmtInt(visitors.desktop)} laptop`}
            />
            <KpiTile
              label="Accounts"
              value={app ? fmtInt(t.accounts) : "—"}
              info="Every account made in this period, any origin. The funnel's Account step counts only the ones made through xyra.dev."
              delta={app && prev ? { value: t.accounts - prev.accounts, base: t.accounts + prev.accounts, vs } : undefined}
              foot={app ? `${rate(siteAccounts, visitors.total)} visit → account` : "App database not connected"}
            />
            <KpiTile
              label="Activated"
              value={app ? fmtInt(t.activated) : "—"}
              info={`Accounts from this period with an AI connected by now. Source: ${d.activationLive ? "the app's activation view" : "the first MCP token (activation view not live yet)"}.`}
              delta={app && prev ? { value: t.activated - prev.activated, base: t.activated + prev.activated, vs } : undefined}
              foot={app ? `${fmtOf(t.activated, t.accounts)} accounts` : "App database not connected"}
            />
            <KpiTile
              label="Paying"
              value={app ? fmtInt(t.paying) : "—"}
              info="Accounts from this period with an active paid subscription now."
              foot={app ? `${rate(t.paying, t.accounts)} of accounts` : "App database not connected"}
            />
          </KpiRow>
        }
        actions={<ActionList items={actions} empty="Nothing needs you: no step is losing people and every creative is converting" />}
      />

      <Stack>
        <FunnelSwitch
          paths={paths}
          info={`Site steps count this period; later steps follow the accounts made in it, to wherever they are now. ▼ marks the biggest loss after Pressed Start (people, not %). Steps marked "not live yet" ${PENDING_NOTE}.`}
        />
        {(() => {
          // The funnel's Account step only has people who came through a Start
          // button or a phone→laptop link on xyra.dev. Say where the rest of the
          // Accounts tile went, on the page rather than in a tooltip.
          const inv = d.byOrigin.find((o) => o.origin === "invite")?.accounts ?? 0;
          const unk = d.byOrigin.find((o) => o.origin === "unknown")?.accounts ?? 0;
          const other = inv + unk;
          if (!app || other === 0) return null;
          const parts = [inv && `${inv} from an invite or code link`, unk && `${unk} straight to the app (typed app.xyra.dev or the phone app)`].filter(Boolean).join(", ");
          return (
            <p className="-mt-2 px-1 text-[13px] text-ui-fg-2">
              The funnel follows people from the site&apos;s Start button: {fmtInt(t.accounts - other)} of the {fmtInt(t.accounts)} new accounts.
              The other {fmtInt(other)} came in another way: {parts}. See By origin below.
            </p>
          );
        })()}

        <StartDropoffSection sd={d.startDropoff} />

        {app && <AutoSaveSection a={d.autoSave} />}

        <Grid>
          <Section
            title="By origin"
            info={`All accounts from this period, including the ones the funnel can't see. ${UNKNOWN_INFO}`}
            aside={count(t.accounts, "account")}
            flush
          >
            <DataTable columns={originCols} rows={originRows} empty={app ? "No accounts in this period" : "App database not connected"} caption="Accounts by origin" />
          </Section>
          <Section id="latest" title="Latest accounts" aside={d.recent.length ? `newest ${d.recent.length}` : undefined} flush>
            <DataTable
              columns={latestCols}
              rows={latestRows}
              defaultSort={{ key: "when", dir: "desc" }}
              limit={8}
              empty={app ? "No accounts in this period" : "App database not connected"}
              caption="Latest accounts"
            />
          </Section>
        </Grid>

        <div id="creatives" className="scroll-mt-16">
          <Details label="By creative" hint={`${count(tagged, "creative")} · ${fmtOf(d.unattributed.withoutAdTags, d.unattributed.siteAccounts)} site accounts without ad tags`}>
            <div className="-mx-4 sm:-mx-5">
              <DataTable
                columns={creativeCols}
                rows={creativeRows}
                defaultSort={{ key: "accounts", dir: "desc" }}
                limit={12}
                empty="No traffic in this period"
                caption="Funnel by creative"
              />
            </div>
            <p className="mt-2 text-[12px] text-ui-muted">
              A visitor counts under the first ad tag seen in this period; untagged rows use the shared source model, so they match Analytics. Paid traffic should be
              under 20% untagged. Rule: ≥ {FUNNEL_RULES.creativeMinVisits} visits and 0 accounts flags a creative.
            </p>
          </Details>
        </div>

        <Details label="Phone → laptop, step by step" hint={`${fmtInt(d.site.visitors.phone)} phone visitors`}>
          <Steps steps={d.site.phone} />
        </Details>

        <Details label="Sign-up page, step by step" hint={d.site.signup[0].n ? `${fmtInt(d.site.signup[0].n)} opened it · ${fmtInt(d.site.existingUsers)} already had an account` : "no sign-up events yet"}>
          {d.site.signup[0].n ? (
            <Steps steps={d.site.signup} />
          ) : (
            <p className="text-[13px] text-ui-muted">The app starts sending these once its sign-up tracking ships (xyrav2 cole/signup-events).</p>
          )}
        </Details>

        <Details label="In the app, every account" hint={app ? count(t.accounts, "account") : "not connected"}>
          {app ? <Steps steps={d.app} /> : <p className="text-[13px] text-ui-muted">App database not connected.</p>}
        </Details>

        <Details
          label="After connecting an AI, every step"
          hint={app ? `${fmtOf(d.aiSetup.find((s) => s.label === "Said it's saved")?.n ?? 0, d.aiSetup[0]?.n ?? 0)} set it to save on its own` : "not connected"}
        >
          {app ? <Steps steps={d.aiSetup} /> : <p className="text-[13px] text-ui-muted">App database not connected.</p>}
        </Details>

        <Details label="How these numbers are counted">
          <ul className="list-disc space-y-1 pl-4 text-[13px] text-ui-fg-2">
            <li>Site steps count events inside the period; app steps follow the accounts made in it.</li>
            <li>Each step counts everyone who reached it, so a step can be bigger than the one before (skipping the tour doesn&apos;t block connecting an AI).</li>
            <li>{DIRECT_INFO}</li>
            <li>{UNKNOWN_INFO}</li>
            <li>
              Phone/laptop tags on site events start {ct(d.deviceTaggedSince)}; {fmtInt(visitors.untagged)} earlier visitors are only in All.
              {d.site.ctaUntyped > 0 && ` ${fmtInt(d.site.ctaUntyped)} presses predate the phone/laptop split.`}
            </li>
            <li>
              Tour finished, first action, skipped, came back: {d.activationLive ? "the app's user_activation_v1 view" : `firstrun_done for the tour; the rest ${PENDING_NOTE} (user_activation_v1)`}.
              AI connected: {d.activationLive ? "the view" : "the first MCP token that isn't the phone widget"}.
            </li>
            <li>Paywall and checkout are web events from 2026-11-15. Team and test accounts are {d.includeInternal ? "included" : "left out"}.</li>
          </ul>
        </Details>
      </Stack>
    </>
  );
}
