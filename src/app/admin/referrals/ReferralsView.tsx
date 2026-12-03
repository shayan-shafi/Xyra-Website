import {
  ActionList,
  BarList,
  CellStack,
  DataTable,
  Details,
  DotLabel,
  Fields,
  FunnelChart,
  Grid,
  KpiRow,
  KpiTile,
  Overview,
  Pill,
  Section,
  Stack,
  TrendChart,
  count,
  doThis,
  emailDraft,
  fmtDate,
  fmtDateTime,
  fmtInt,
  type Action,
  type BarListItem,
  type Column,
  type Row,
} from "../_ui";
import { bucketKeys, monthKey, weekKey, DAY } from "./buckets";
import { RANGES, countJoins, type CodeRow, type InviteFunnel, type InviterRow, type JoinKind, type JoinRow, type Person, type RangeKey, type ReferralsData, type UnclaimedRow } from "./data";

// Referrals: are people bringing friends, and is any code broken?
// Server component, built on the kit like revenue/RevenueView.tsx.

// Chart slots: friend = 6 (violet, the referral channel colour everywhere),
// promo = 1, trial = 4. KindBadge reuses them so table and chart agree.
const KIND: Record<JoinKind, { label: string; slot: number }> = {
  friend: { label: "Friend", slot: 6 },
  promo: { label: "Promo", slot: 1 },
  trial: { label: "Trial", slot: 4 },
};

function KindBadge({ kind }: { kind: JoinKind }) {
  return (
    <DotLabel color={`rgb(var(--ui-series-${KIND[kind].slot}))`} className="text-[13px] text-ui-fg">
      {KIND[kind].label}
    </DotLabel>
  );
}

function Who({ p }: { p: Person }) {
  return (
    <CellStack
      primary={
        <span className="inline-flex items-center gap-1.5">
          <span className="truncate">{p.name || p.email}</span>
          {p.internal && <Pill>team</Pill>}
        </span>
      }
      secondary={p.name ? p.email : undefined}
    />
  );
}

const Mono = ({ children }: { children: string }) => <span className="font-mono text-[12px] text-ui-fg-2">{children}</span>;

function joinDetail(j: JoinRow) {
  return (
    <Stack>
      <div className="flex items-center gap-2">
        <KindBadge kind={j.kind} />
        <span className="text-[13px] text-ui-muted">{j.gives}</span>
      </div>
      <Fields
        items={[
          { label: "Used the code", value: fmtDateTime(j.at) },
          { label: j.kind === "friend" ? "Invited by" : "Code for", value: j.via },
          { label: "Code", value: j.code, mono: true },
          { label: "Gave them", value: j.gives },
          { label: "Email", value: j.person.email },
          { label: "Account created", value: fmtDate(j.person.joinedAt) },
          ...(j.person.internal ? [{ label: "Team", value: "yes" }] : []),
        ]}
      />
    </Stack>
  );
}

function inviterDetail(r: InviterRow) {
  return (
    <Stack>
      <Fields
        items={[
          { label: "Friends joined", value: `${r.joined} of ${r.maxUses}` },
          { label: "Invites left", value: fmtInt(r.left) },
          { label: "Last friend joined", value: fmtDate(r.lastJoinAt) },
          { label: "Code", value: r.code, mono: true },
          { label: "Email", value: r.person.email },
        ]}
      />
      <div>
        <h3 className="mb-1 text-[13px] font-medium text-ui-fg-2">Friends</h3>
        <ul className="divide-y divide-ui-line">
          {r.friends.map((f) => (
            <li key={f.id || f.email} className="flex items-baseline justify-between gap-3 py-2 text-[13px]">
              <span className="min-w-0 truncate text-ui-fg">{f.name || f.email}</span>
              <span className="ui-num shrink-0 text-ui-muted">{fmtDate(f.joinedAt)}</span>
            </li>
          ))}
        </ul>
      </div>
    </Stack>
  );
}

function codeState(c: CodeRow): { label: string; tone: "neutral" | "good" | "warn"; rank: number } {
  if (!c.active) return { label: "off", tone: "neutral", rank: 3 };
  if (c.cap != null && c.uses >= c.cap) return { label: "full", tone: "warn", rank: 0 };
  return { label: "on", tone: "good", rank: 1 };
}

function unclaimedTable(rows: UnclaimedRow[]) {
  const cols: Column[] = [
    { key: "who", header: "Who", sortable: true },
    { key: "code", header: "Code", sortable: true, hideBelow: "sm" },
    { key: "why", header: "What the app said", sortable: true },
    { key: "joined", header: "Joined", numeric: true, sortable: true, hideBelow: "md" },
  ];
  const VERDICT = { fix: { label: "fix", tone: "bad" as const, rank: 0 }, pending: { label: "not tried", tone: "neutral" as const, rank: 1 }, expected: { label: "expected", tone: "neutral" as const, rank: 2 } };
  const data: Row[] = rows.map((u) => ({
    id: u.person.id,
    muted: u.verdict === "expected",
    cells: {
      who: <Who p={u.person} />,
      code: <Mono>{u.code}</Mono>,
      why: (
        <span className="flex items-center gap-2">
          <Pill tone={VERDICT[u.verdict].tone}>{VERDICT[u.verdict].label}</Pill>
          <span className="truncate text-ui-fg-2">{u.outcome}</span>
        </span>
      ),
      joined: fmtDate(u.person.joinedAt),
    },
    sort: { who: u.person.name || u.person.email, code: u.code, why: VERDICT[u.verdict].rank, joined: u.person.joinedAt ? Date.parse(u.person.joinedAt) : null },
  }));
  return <DataTable columns={cols} rows={data} defaultSort={{ key: "why", dir: "asc" }} limit={10} caption="Codes that didn't apply" />;
}

// Invite page funnel (xyra.dev/invite/<CODE>, e.g. the QUWA Labs flyer):
// scan → tap → account → connected an AI. All time, one card per code.
function inviteFunnelSection(f: InviteFunnel) {
  const tapped = f.joinClicks + f.emailsAsked;
  const cols: Column[] = [
    { key: "who", header: "Who", sortable: true },
    { key: "how", header: "How", sortable: true, hideBelow: "sm" },
    { key: "bonus", header: "Bonus", sortable: true, hideBelow: "md" },
    { key: "ais", header: "AIs connected", sortable: true },
    { key: "mem", header: "Memories", numeric: true, sortable: true },
    { key: "joined", header: "Joined", numeric: true, sortable: true, hideBelow: "md" },
  ];
  const rows: Row[] = f.people.map((p) => ({
    id: p.person.id,
    cells: {
      who: <Who p={p.person} />,
      how: p.path,
      bonus: <Pill tone={p.bonus ? "good" : "neutral"}>{p.bonus ? "applied" : "not yet"}</Pill>,
      ais: p.ais.length ? p.ais.join(", ") : <span className="text-ui-muted">none yet</span>,
      mem: fmtInt(p.memories),
      joined: fmtDate(p.person.joinedAt),
    },
    sort: { who: p.person.name || p.person.email, how: p.path, bonus: p.bonus ? 1 : 0, ais: p.ais.length, mem: p.memories, joined: p.person.joinedAt ? Date.parse(p.person.joinedAt) : null },
  }));
  return (
    <Section
      key={f.code}
      id={`invite-${f.code}`}
      title={`${f.label} invite page`}
      info={`xyra.dev/invite/${f.code} · unique visitors since ${fmtDate(f.firstSeen)}. Phones get "email me the link" and set up on a laptop; laptops get Join xyra. Visits miss people with analytics off, so accounts can outrun taps.`}
      aside={`${count(f.accounts, "account")} · ${f.connectedAi} connected an AI`}
      detailsLabel={`Who joined with ${f.code}`}
      details={<DataTable columns={cols} rows={rows} defaultSort={{ key: "joined", dir: "desc" }} empty={`No accounts with ${f.code} yet`} caption={`Accounts with ${f.code}`} />}
    >
      <FunnelChart
        steps={[
          { key: "view", label: "Opened the page", n: f.visitors, info: `${f.qrVisitors} by QR scan · ${f.phoneVisitors} phone · ${f.laptopVisitors} laptop` },
          { key: "tap", label: "Tapped to set up", n: tapped, info: `${f.joinClicks} Join on a laptop · ${f.emailsAsked} emailed the link` },
          { key: "account", label: "Made an account", n: f.accounts, info: `${f.bonusApplied} with the bonus applied` },
          { key: "ai", label: "Connected an AI", n: f.connectedAi },
          { key: "email", label: "Opened the email on a laptop", n: f.openedOnLaptop, side: true, of: f.emailsAsked },
        ]}
      />
    </Section>
  );
}

export default function ReferralsView({ data, range }: { data: ReferralsData; range: RangeKey }) {
  const now = data.generatedAt;
  const r = RANGES.find((x) => x.key === range)!;
  const days = r.days;
  const firstJoin = data.joins.length ? Math.min(...data.joins.map((j) => Date.parse(j.at))) : now;
  const start = days ? now - days * DAY : firstJoin;
  const cur = countJoins(data.joins, start, now + 1);
  const prev = days ? countJoins(data.joins, start - days * DAY, start) : null;
  const vs = days ? `vs prev ${days}d` : undefined;
  const period = days ? `the last ${days} days` : "all time";
  const inWindow = data.joins.filter((j) => Date.parse(j.at) >= start);

  // ── chart: joins per week (per month when "All" spans > 6 months) ──────────
  const unit: "week" | "month" = !days && now - start > 182 * DAY ? "month" : "week";
  const keyOf = unit === "week" ? weekKey : monthKey;
  const keys = bucketKeys(start, now, unit);
  const buckets = new Map(keys.map((k) => [k, { x: k, friend: 0, promo: 0, trial: 0 }]));
  for (const j of inWindow) {
    const b = buckets.get(keyOf(Date.parse(j.at)));
    if (b) b[j.kind]++;
  }
  const chart = Array.from(buckets.values());
  const friendSpark = chart.map((b) => b.friend);

  // ── unclaimed codes ────────────────────────────────────────────────────────
  const fix = data.unclaimed.filter((u) => u.verdict === "fix");
  const pending = data.unclaimed.filter((u) => u.verdict === "pending");

  // ── Do this ────────────────────────────────────────────────────────────────
  const nearlyOut = data.inviterRows.filter((i) => i.maxUses > 0 && i.left <= 2).sort((a, b) => a.left - b.left || b.joined - a.joined);
  const fullCodes = data.codes.filter((c) => c.active && c.kind === "promo" && c.cap != null && c.cap > 0 && c.uses >= c.cap * 0.9).sort((a, b) => b.uses / b.cap! - a.uses / a.cap!);
  const topNow = new Map<string, { name: string; n: number }>();
  for (const j of inWindow) if (j.kind === "friend" && j.inviterId) topNow.set(j.inviterId, { name: j.via, n: (topNow.get(j.inviterId)?.n ?? 0) + 1 });
  const starId = Array.from(topNow.entries()).sort((a, b) => b[1].n - a[1].n)[0]?.[0];
  const starPerson = starId ? data.inviterRows.find((i) => i.person.id === starId)?.person ?? data.joins.find((j) => j.person.id === starId)?.person : undefined;
  const star = Array.from(topNow.values()).sort((a, b) => b.n - a.n)[0];
  const name = (p: Person) => (p.name || p.email).split(/[\s@]/)[0];

  const actions: Action[] = doThis(
    fix.length > 0 && {
      id: "unclaimed",
      tone: "bad",
      text: fix.length === 1 ? `Fix ${name(fix[0].person)}'s invite code` : `Fix ${fix.length} invite codes that didn't apply`,
      metric: `${fix.length} to fix`,
      href: "#unclaimed",
    },
    nearlyOut.length > 0 && {
      id: "invites",
      tone: "warn",
      text: nearlyOut.length === 1 ? `Give ${name(nearlyOut[0].person)} more invites` : `Give ${nearlyOut.length} inviters more invites`,
      metric: nearlyOut.length === 1 ? `${nearlyOut[0].joined} of ${nearlyOut[0].maxUses} used` : `≤ 2 left each`,
      href: "#inviters",
    },
    fullCodes.length > 0 && {
      id: "cap",
      tone: "warn",
      text: fullCodes[0].uses >= fullCodes[0].cap! ? `Raise ${fullCodes[0].code}'s cap or retire it` : `Raise ${fullCodes[0].code}'s cap`,
      metric: `${fullCodes[0].uses}/${fullCodes[0].cap} ${fullCodes[0].uses >= fullCodes[0].cap! ? "full" : "used"}`,
      href: "#codes",
    },
    !!star && star.n >= 2 && {
      id: "thank",
      tone: "good",
      text: `Thank ${star.name.split(/[\s@]/)[0]} for bringing ${star.n} friends`,
      metric: `${star.n} in ${days ? `${days}d` : "total"}`,
      href: "#inviters",
      draft: starPerson ? emailDraft("thank-inviter", [starPerson]) : undefined,
    },
  );

  // ── tables ─────────────────────────────────────────────────────────────────
  const joinCols: Column[] = [
    { key: "when", header: "When", sortable: true, hideBelow: "sm" },
    { key: "who", header: "Who joined", sortable: true },
    { key: "kind", header: "How", sortable: true },
    { key: "via", header: "Via", sortable: true, hideBelow: "md" },
    { key: "code", header: "Code", sortable: true, hideBelow: "lg" },
    { key: "gives", header: "Gave them", hideBelow: "lg" },
  ];
  const joinRows: Row[] = inWindow.map((j, i) => ({
    id: `${j.kind}:${j.person.id}:${j.code}:${i}`,
    cells: {
      when: <span className="whitespace-nowrap text-ui-fg-2">{fmtDate(j.at)}</span>,
      who: <Who p={j.person} />,
      kind: <KindBadge kind={j.kind} />,
      via: <span className="text-ui-fg-2">{j.via}</span>,
      code: <Mono>{j.code}</Mono>,
      gives: <span className="whitespace-nowrap text-ui-fg-2">{j.gives}</span>,
    },
    sort: { when: Date.parse(j.at), who: j.person.name || j.person.email, kind: j.kind, via: j.via, code: j.code },
    detail: joinDetail(j),
    detailTitle: j.person.name || j.person.email,
    detailSubtitle: `Joined with a ${KIND[j.kind].label.toLowerCase()} code`,
  }));

  const inviterCols: Column[] = [
    { key: "who", header: "Inviter", sortable: true },
    { key: "joined", header: "Friends", numeric: true, sortable: true },
    { key: "left", header: "Left", numeric: true, sortable: true },
    { key: "last", header: "Last join", numeric: true, sortable: true, hideBelow: "sm" },
    { key: "code", header: "Code", hideBelow: "md" },
  ];
  const inviterRows: Row[] = data.inviterRows.map((i) => ({
    id: i.code,
    cells: {
      who: <Who p={i.person} />,
      joined: fmtInt(i.joined),
      left: i.left <= 2 ? <span className="font-medium text-ui-warn">{`${i.left} of ${i.maxUses}`}</span> : `${i.left} of ${i.maxUses}`,
      last: fmtDate(i.lastJoinAt),
      code: <Mono>{i.code}</Mono>,
    },
    sort: { who: i.person.name || i.person.email, joined: i.joined, left: i.left, last: i.lastJoinAt ? Date.parse(i.lastJoinAt) : null },
    detail: inviterDetail(i),
    detailTitle: i.person.name || i.person.email,
    detailSubtitle: `${count(i.joined, "friend")} joined`,
  }));
  const topInviters: BarListItem[] = data.inviterRows.map((i) => ({
    key: i.code,
    label: i.person.name || i.person.email,
    value: i.joined,
    secondary: `${i.left} left`,
    color: "rgb(var(--ui-series-6))",
  }));

  const codeCols: Column[] = [
    { key: "code", header: "Code", sortable: true },
    { key: "label", header: "For", sortable: true, hideBelow: "sm" },
    { key: "gives", header: "Gives", hideBelow: "md" },
    { key: "uses", header: "Uses", numeric: true, sortable: true },
    { key: "last", header: "Last used", numeric: true, sortable: true, hideBelow: "md" },
    { key: "state", header: "Status", sortable: true },
  ];
  const codeRows: Row[] = data.codes.map((c) => {
    const st = codeState(c);
    return {
      id: `${c.kind}:${c.code}`,
      muted: !c.active,
      cells: {
        code: <Mono>{c.code}</Mono>,
        label: <span className="text-ui-fg-2">{c.label}</span>,
        gives: <span className="whitespace-nowrap text-ui-fg-2">{c.gives}</span>,
        uses: c.cap != null ? `${fmtInt(c.uses)} / ${fmtInt(c.cap)}` : fmtInt(c.uses),
        last: fmtDate(c.lastUsedAt),
        state: <Pill tone={st.tone}>{st.label}</Pill>,
      },
      sort: { code: c.code, label: c.label, uses: c.uses, last: c.lastUsedAt ? Date.parse(c.lastUsedAt) : null, state: st.rank },
    };
  });
  const activeCodes = data.codes.filter((c) => c.active).length;

  const withCode = cur.promo + cur.trial;
  const prevWithCode = prev ? prev.promo + prev.trial : null;

  return (
    <>
      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="Friends joined"
              value={fmtInt(cur.friend)}
              info="People who signed up through someone's own invite link (+50 memories each)."
              delta={prev ? { value: cur.friend - prev.friend, base: cur.friend + prev.friend, vs } : undefined}
              spark={friendSpark.length > 1 ? { values: friendSpark, partialLast: true, label: `Friends joined per ${unit}` } : undefined}
              foot={days ? undefined : `${count(data.friendJoins, "friend")} all time`}
            />
            <KpiTile
              label="Inviters"
              value={fmtInt(cur.inviters)}
              info="People whose invite link brought at least one friend in this period."
              delta={prev ? { value: cur.inviters - prev.inviters, base: cur.inviters + prev.inviters, vs } : undefined}
              foot={`${fmtInt(data.linksMade)} links made`}
              href="#inviters"
            />
            <KpiTile
              label="Promo & trial"
              value={fmtInt(withCode)}
              info="Joined with a shared code: promo (club codes, FRIENDWEEK: bonus memories) or trial (days of unlimited)."
              delta={prev && prevWithCode != null ? { value: withCode - prevWithCode, base: withCode + prevWithCode, vs } : undefined}
              foot={`${cur.promo} promo · ${cur.trial} trial`}
              href="#codes"
            />
            <KpiTile
              label="Didn't apply"
              value={fmtInt(data.unclaimed.length)}
              info="Codes that didn't apply, all time: accounts that carried an invite code at sign-up but got no bonus. 'Fix' = the friend probably should have got it."
              foot={data.unclaimed.length ? `${fix.length} to fix · ${pending.length} not tried yet` : "all time"}
              attention={fix.length > 0}
              href="#unclaimed"
            />
          </KpiRow>
        }
        actions={<ActionList items={actions} empty="Nothing needs you: every code applied and nobody is out of invites" />}
      />

      <Stack>
        <Grid>
          <Section
            title={`Joins per ${unit}`}
            info="Every signup that used a code, by kind. The current period is still running."
            aside={<span className="ui-num">{fmtInt(inWindow.length)} in {days ? `${days}d` : "total"}</span>}
          >
            <TrendChart
              data={chart}
              x={unit === "week" ? "day" : "month"}
              partialLast
              series={(["friend", "promo", "trial"] as const).map((k) => ({ key: k, label: KIND[k].label, kind: "bar" as const, color: KIND[k].slot }))}
              label={`Joins with a code per ${unit}, ${period}`}
            />
          </Section>
          <Section
            id="inviters"
            title="Top inviters"
            info="All time. Each person's own link is good for 10 friends."
            aside={count(data.inviterRows.length, "inviter")}
            detailsLabel="All inviters"
            details={<DataTable columns={inviterCols} rows={inviterRows} defaultSort={{ key: "joined", dir: "desc" }} caption="All inviters" maxHeight="420px" />}
          >
            <BarList items={topInviters} limit={6} labelHeader="Inviter" valueHeader="Friends" secondaryHeader="Invites" empty="No friend has joined through an invite link yet" />
          </Section>
        </Grid>

        {data.funnels.map(inviteFunnelSection)}

        {fix.length > 0 && (
          <Section id="unclaimed" title="Codes that didn't apply" info="The account carried a code from an invite link, but no bonus was recorded. The reason is what the app was told." aside={`${fix.length} to fix · ${data.unclaimed.length} total`} flush>
            {unclaimedTable(data.unclaimed)}
          </Section>
        )}

        <Section id="joins" title="Everyone who joined with a code" aside={`${count(inWindow.length, "person", "people")} · ${period}`} flush>
          <DataTable columns={joinCols} rows={joinRows} defaultSort={{ key: "when", dir: "desc" }} limit={12} empty={`Nobody used a code in ${period}`} caption="Everyone who joined with a code" />
        </Section>

        <Section id="codes" title="Shared codes" info="Club and shared promo codes (extra free memories) and the older trial codes (days of unlimited through Stripe)." aside={`${activeCodes} on · ${data.codes.length - activeCodes} off`} flush>
          <DataTable columns={codeCols} rows={codeRows} defaultSort={{ key: "state", dir: "asc" }} limit={10} empty="No shared codes yet" caption="Shared codes" />
        </Section>

        {fix.length === 0 && (
          <div id="unclaimed" className="scroll-mt-16">
            <Details label="Codes that didn't apply" hint={data.unclaimed.length ? `${data.unclaimed.length} · none to fix` : "none"}>
              {data.unclaimed.length ? <div className="-mx-4 sm:-mx-5">{unclaimedTable(data.unclaimed)}</div> : <p className="text-[13px] text-ui-muted">Every code carried at sign-up turned into a bonus.</p>}
            </Details>
          </div>
        )}
      </Stack>
    </>
  );
}
