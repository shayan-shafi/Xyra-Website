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
  Stack,
  TrendChart,
  BarList,
  doThis,
  fmtAgo,
  fmtDayKey,
  fmtMoney,
  fmtMoneyCompact,
  fmtPct,
  count,
  type Action,
  type BarListItem,
  type Column,
  type Row,
  type Tone,
  type TrendSeries,
} from "../_ui";
import { CATEGORIES, UNCATEGORIZED, suggestPattern, type Kind } from "@/lib/financeRules";
import { RANGES, fmtMonth, type FinanceData, type FinanceTxn } from "./data";
import { Recategorize, RemoveRule, SyncNow } from "./FinanceActions";

// Finance: Brex spend + cash next to Stripe revenue and active people. Same
// shape as Revenue (the reference tab): KPIs + do-this, charts, tables with
// row → drawer. The transaction log filters by ?cat= and ?vendor=.

const KIND_TONE: Record<Kind, Tone> = { cogs: "accent", opex: "neutral", transfer: "neutral", income: "good" };
const catTone = (t: { category: string; kind: Kind }): Tone => (t.category === UNCATEGORIZED ? "warn" : KIND_TONE[t.kind]);
const CHART_TOP = 4; // categories drawn as their own bar; the rest stack as "Other"

function money(cents: number, c: string) {
  return fmtMoney(cents, c, true);
}

function Amount({ t }: { t: FinanceTxn }) {
  if (t.kind === "transfer") return <span className="text-ui-muted">{money(t.spend, t.currency)}</span>;
  if (t.spend < 0) return <span className="text-ui-good">+{money(-t.spend, t.currency)}</span>;
  return <>{money(t.spend, t.currency)}</>;
}

function txnDetail(t: FinanceTxn) {
  return (
    <Stack>
      <div className="flex items-center gap-2">
        <Pill tone={catTone(t)}>{t.category}</Pill>
        <span className="ui-num text-[20px] font-semibold">
          <Amount t={t} />
        </span>
      </div>
      <Fields
        items={[
          { label: "Posted", value: fmtDayKey(t.day) },
          { label: "Vendor", value: t.vendor },
          { label: "Brex says", value: t.merchantRaw ?? t.description ?? "—" },
          ...(t.merchantRaw && t.description && t.description !== t.merchantRaw ? [{ label: "Description", value: t.description }] : []),
          { label: "From", value: t.source === "card" ? "Brex card" : "Brex cash account" },
          { label: "Brex type", value: t.brexType ?? "—" },
          ...(t.mcc ? [{ label: "MCC", value: t.mcc, mono: true }] : []),
          { label: "Category set by", value: t.locked ? "hand (syncs keep it)" : "vendor rules" },
          { label: "Brex ID", value: t.id, mono: true },
        ]}
      />
      <Recategorize id={t.id} vendor={t.vendor} category={t.category} locked={t.locked} pattern={suggestPattern(t.vendor)} />
    </Stack>
  );
}

function filterHref(range: string, f: { cat?: string; vendor?: string }, demo = false) {
  const q = new URLSearchParams({ range });
  if (demo) q.set("demo", "1");
  if (f.cat) q.set("cat", f.cat);
  if (f.vendor) q.set("vendor", f.vendor);
  return `/admin/finance?${q.toString()}#transactions`;
}

export default function FinanceView({ data, filter, demo = false }: { data: FinanceData; filter: { cat?: string; vendor?: string }; demo?: boolean }) {
  const href = (range: string, f: { cat?: string; vendor?: string }) => filterHref(range, f, demo);
  const c = "USD";
  const range = RANGES.find((r) => r.key === data.range)!;
  const period = range.key === "mtd" ? "this month" : range.key === "lastmonth" ? "last month" : range.key === "all" ? "all time" : `the last ${range.label.toLowerCase()}`;
  const w = data.window;
  const rw = data.runway;
  const cur = data.months[data.months.length - 1];

  // ── KPIs
  const runwayValue = rw.positive ? "∞" : rw.months === null ? "—" : rw.months >= 36 ? "36+ mo" : `${rw.months.toFixed(rw.months < 10 ? 1 : 0)} mo`;
  const runwayFoot = rw.positive
    ? "cash-flow positive"
    : rw.basis.length
      ? `at ${fmtMoney(rw.avgNet, c)}/mo net burn`
      : "needs one full month of Brex data";
  const cpa = data.costPerActive;
  const gm = data.grossMargin;

  // ── do this
  const lastMonthName = fmtMonth(data.changes.month);
  const { newVendors, risers } = data.changes;
  const actions: Action[] = doThis(
    rw.months !== null && rw.months < 6 && {
      id: "runway",
      tone: "bad",
      text: "Runway is under 6 months: plan the raise or the cuts now",
      metric: runwayValue,
      href: "#months",
    },
    data.uncategorized.count > 0 && {
      id: "uncategorized",
      tone: "warn",
      text: `Sort ${count(data.uncategorized.count, "uncategorized charge")} (they count as burn meanwhile)`,
      metric: fmtMoney(data.uncategorized.spend, c),
      href: href("all", { cat: UNCATEGORIZED }),
    },
    newVendors.length > 0 && {
      id: "new-vendors",
      tone: "warn",
      text: newVendors.length === 1 ? `New in ${lastMonthName}: ${newVendors[0].vendor}. Meant to keep it?` : `${newVendors.length} new vendors in ${lastMonthName}. Meant to keep them?`,
      metric: fmtMoney(newVendors.reduce((n, v) => n + v.spend, 0), c),
      href: "#changes",
    },
    risers.length > 0 && {
      id: "risers",
      tone: "warn",
      text: risers.length === 1 ? `${risers[0].vendor} went up in ${lastMonthName}` : `${risers.length} vendors went up 30%+ in ${lastMonthName}`,
      metric: `+${fmtMoney(risers.reduce((n, v) => n + v.spend - v.prev, 0), c)}`,
      href: "#changes",
    },
  );

  // ── charts
  const total12 = new Map<string, number>();
  for (const m of data.months) for (const [k, v] of Object.entries(m.byCategory)) total12.set(k, (total12.get(k) ?? 0) + v);
  const top = Array.from(total12.entries()).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, CHART_TOP).map(([k]) => k);
  const hasRevenue = data.months.some((m) => m.revenue !== null);
  const monthly = data.months.map((m) => {
    const p: Record<string, number | string | null> = { x: m.month };
    let other = 0;
    for (const [k, v] of Object.entries(m.byCategory)) {
      if (top.includes(k)) p[`c_${k}`] = Math.max(0, v);
      else other += v;
    }
    for (const k of top) p[`c_${k}`] ??= 0;
    p.other = Math.max(0, other);
    if (hasRevenue) p.revenue = m.revenue ?? 0;
    return p as { x: string } & Record<string, number | string | null>;
  });
  const monthSeries: TrendSeries[] = [
    ...top.map((k, i) => ({ key: `c_${k}`, label: k, kind: "bar" as const, color: (i + 1) as 1 | 2 | 3 | 4 })),
    { key: "other", label: "Everything else", kind: "bar", color: "other" },
    ...(hasRevenue ? [{ key: "revenue", label: "Stripe revenue (net)", kind: "line" as const, color: 5 as const }] : []),
  ];

  const catItems: BarListItem[] = w.byCategory.map((x) => {
    const kind = CATEGORIES.find((k) => k.name === x.category)?.kind ?? "opex";
    return {
      key: x.category,
      label: x.category,
      value: x.spend,
      display: fmtMoney(x.spend, c),
      secondary: w.spend > 0 ? fmtPct(x.spend / w.spend) : undefined,
      color: kind === "cogs" ? "rgb(var(--ui-series-1))" : undefined,
      href: href(data.range, { cat: x.category }),
    };
  });
  const vendorItems: BarListItem[] = data.vendors.map((v) => ({
    key: v.vendor,
    label: v.vendor,
    value: Math.max(0, v.spend),
    display: fmtMoney(v.spend, c),
    secondary: v.prev > 0 ? `${v.spend >= v.prev ? "+" : "−"}${fmtMoney(Math.abs(v.spend - v.prev), c)}` : data.prevLabel ? "new" : undefined,
    href: href(data.range, { vendor: v.vendor }),
  }));

  // ── what changed
  const changeCols: Column[] = [
    { key: "vendor", header: "Vendor", sortable: true },
    { key: "what", header: "What", sortable: true },
    { key: "now", header: fmtMonth(data.changes.month).split(" ")[0], numeric: true, sortable: true },
    { key: "before", header: fmtMonth(data.changes.prevMonth).split(" ")[0], numeric: true, sortable: true, hideBelow: "sm" },
  ];
  const changeRows: Row[] = [
    ...newVendors.map((v) => ({ v, what: "new" as const })),
    ...risers.map((v) => ({ v, what: "up" as const })),
  ].map(({ v, what }) => ({
    id: `${what}:${v.vendor}`,
    cells: {
      vendor: <CellStack primary={<a className="hover:underline" href={href("all", { vendor: v.vendor })}>{v.vendor}</a>} secondary={v.category} />,
      what: what === "new" ? <Pill tone="accent">new · since {fmtDayKey(v.firstDay)}</Pill> : <Pill tone="warn">up {fmtPct((v.spend - v.prev) / v.prev)}</Pill>,
      now: fmtMoney(v.spend, c, true),
      before: v.prev ? fmtMoney(v.prev, c, true) : "—",
    },
    sort: { vendor: v.vendor, what, now: v.spend, before: v.prev },
  }));

  // ── months (unit economics)
  const monthCols: Column[] = [
    { key: "month", header: "Month", sortable: true },
    { key: "gross", header: "Spend", numeric: true, sortable: true },
    { key: "cogs", header: "Infra + AI", numeric: true, sortable: true, hideBelow: "sm" },
    { key: "revenue", header: "Revenue", numeric: true, sortable: true, hideBelow: "sm" },
    { key: "net", header: "Net burn", numeric: true, sortable: true },
    { key: "active", header: "Active", numeric: true, sortable: true, hideBelow: "md" },
    { key: "per", header: "Infra + AI / active", numeric: true, sortable: true, hideBelow: "md" },
  ];
  const monthRows: Row[] = data.months
    .filter((m) => m.gross !== 0 || (m.revenue ?? 0) !== 0)
    .map((m) => {
      const per = m.active ? Math.round(m.cogs / m.active) : null;
      return {
        id: m.month,
        muted: m.partial,
        cells: {
          month: m.partial ? `${fmtMonth(m.month)} (so far)` : fmtMonth(m.month),
          gross: fmtMoney(m.gross, c),
          cogs: fmtMoney(m.cogs, c),
          revenue: m.revenue === null ? "—" : fmtMoney(m.revenue, c),
          net: m.net < 0 ? <span className="text-ui-good">+{fmtMoney(-m.net, c)}</span> : fmtMoney(m.net, c),
          active: m.active ?? "—",
          per: per === null ? "—" : fmtMoney(per, c, true),
        },
        sort: { month: m.month, gross: m.gross, cogs: m.cogs, revenue: m.revenue, net: m.net, active: m.active, per },
      };
    });

  // ── transaction log
  const txns = data.txns.filter((t) => (!filter.cat || t.category === filter.cat) && (!filter.vendor || t.vendor === filter.vendor));
  const txnCols: Column[] = [
    { key: "day", header: "Posted", sortable: true },
    { key: "vendor", header: "Vendor", sortable: true, className: "w-[34%]" },
    { key: "cat", header: "Category", sortable: true },
    { key: "amount", header: "Amount", numeric: true, sortable: true },
    { key: "src", header: "From", sortable: true, hideBelow: "md" },
  ];
  const txnRows: Row[] = txns.map((t) => ({
    id: t.id,
    muted: t.kind === "transfer",
    cells: {
      day: <span className="whitespace-nowrap text-ui-fg-2">{fmtDayKey(t.day)}</span>,
      vendor: <CellStack primary={t.vendor} secondary={t.merchantRaw ?? t.description} />,
      cat: <Pill tone={catTone(t)}>{t.category}</Pill>,
      amount: <Amount t={t} />,
      src: t.source === "card" ? "card" : "cash",
    },
    sort: { day: t.day, vendor: t.vendor, cat: t.category, amount: t.spend, src: t.source },
    detail: txnDetail(t),
    detailTitle: t.vendor,
    detailSubtitle: fmtDayKey(t.day),
  }));
  const shownSpend = txns.filter((t) => t.kind === "cogs" || t.kind === "opex").reduce((n, t) => n + t.spend, 0);
  const filterLabel = [filter.cat, filter.vendor].filter(Boolean).join(" · ");

  const run = data.lastRun;
  const syncLine = run
    ? `${run.ok === false ? "Last sync failed" : "Synced"} ${fmtAgo(run.finishedAt ?? run.startedAt)}${run.ok ? ` · ${count(run.fetched, "transaction")} read` : ""}`
    : "Never synced";

  return (
    <>
      {data.warnings.length > 0 && (
        <Notice tone="warn" more={data.warnings.slice(1).map((m) => <p key={m}>{m}</p>)}>
          {data.warnings[0]}
          {data.warnings.length > 1 && ` (+${data.warnings.length - 1} more)`}
        </Notice>
      )}
      {data.stripeNote && <Notice>{data.stripeNote}</Notice>}

      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="Cash in Brex"
              value={data.cash === null ? "—" : fmtMoneyCompact(data.cash, c)}
              info="Current balance of every Brex cash account at the last sync. The card balance is what we owe on the card; it's already counted as spend."
              spark={data.cashSeries.length > 2 ? { values: data.cashSeries.map((p) => p.cash), label: "Cash at each sync" } : undefined}
              foot={[data.cardOwed ? `card owes ${fmtMoney(data.cardOwed, c)}` : null, data.cashDay ? `as of ${fmtDayKey(data.cashDay)}` : null].filter(Boolean).join(" · ") || undefined}
            />
            <KpiTile
              label="Runway"
              value={runwayValue}
              info={`Cash in Brex ÷ the average net burn (spend minus Stripe revenue) of the last full months${rw.basis.length ? ` (${rw.basis.join(", ")})` : ""}. Transfers, like paying off the card, never count.`}
              foot={runwayFoot}
              attention={rw.months !== null && rw.months < 6}
            />
            <KpiTile
              label="Spend"
              value={fmtMoney(w.spend, c)}
              info={`Money out on the Brex card and cash account in ${period}, minus refunds. Transfers between our own accounts and money in are left out.`}
              delta={w.prevSpend !== null ? { value: w.spend - w.prevSpend, format: "money", currency: c, good: "down", base: 99, vs: data.prevLabel ?? undefined } : undefined}
              foot={w.prevSpend === null ? `${fmtMoney(w.cogs, c)} of it infra + AI` : undefined}
            />
            <KpiTile
              label="Infra + AI per active"
              value={cpa ? fmtMoney(cpa.value, c, true) : "—"}
              info="Infra + AI spend in a month (the costs that grow with users) ÷ people active that month, counted the Users tab's way (by hand or through their AI). Gross margin: MRR minus that month's Infra + AI, over MRR."
              foot={
                [cpa ? `${cpa.active} active in ${fmtMonth(cpa.month)}` : rw.basis.length ? "no active-user data" : "needs one full month of Brex data", gm ? `${fmtPct(gm.value)} gross margin` : null].filter(Boolean).join(" · ")
              }
            />
          </KpiRow>
        }
        actions={<ActionList items={actions} empty="Nothing needs you: no uncategorized charges, new vendors or jumps" />}
      />

      <Stack>
        <Grid>
          <Section
            title="Spend by month"
            info="Last 12 months, whatever the period above. Bars are Brex spend by category; the line is what Stripe kept after fees and refunds."
            aside={<span className="ui-num">{fmtMoney(cur.gross, c)} this month</span>}
          >
            <TrendChart data={monthly} x="month" y="money" currency="usd" partialLast series={monthSeries} label="Spend by month, last 12 months" />
          </Section>
          <Section title="Where it goes" info={`Spend by category in ${period}. Click one to filter the transactions.`} aside={<span className="ui-num">{fmtMoney(w.spend, c)}</span>}>
            <BarList items={catItems} limit={8} labelHeader="Category" valueHeader="Spend" empty={`No spend in ${period}`} />
          </Section>
        </Grid>

        <Grid>
          <Section title="Top vendors" info={`Spend per vendor in ${period}${data.prevLabel ? `, with the change ${data.prevLabel}` : ""}. Click one to see its charges.`}>
            <BarList items={vendorItems} limit={8} labelHeader="Vendor" valueHeader="Spend" empty={`No spend in ${period}`} />
          </Section>
          <Section
            id="changes"
            title="What changed"
            info={`${fmtMonth(data.changes.month)} vs ${fmtMonth(data.changes.prevMonth)}: vendors charging us for the first time, and vendors up 30% and $50 or more.`}
            flush
          >
            <DataTable columns={changeCols} rows={changeRows} defaultSort={{ key: "now", dir: "desc" }} limit={8} empty="No new vendors and nothing jumped" caption="What changed" />
          </Section>
        </Grid>

        <Section
          id="transactions"
          title={filterLabel ? `Transactions · ${filterLabel}` : "Transactions"}
          info="Every settled Brex card and cash transaction in the period. Click one to recategorize it, or to set a rule for every charge from that vendor."
          aside={
            <span className="inline-flex items-center gap-3">
              <span className="ui-num">
                {count(txns.length, "transaction")} · {fmtMoney(shownSpend, c)} spend
              </span>
              {filterLabel && (
                <a className="text-[13px] font-medium text-ui-accent-text hover:underline" href={`/admin/finance?range=${data.range}${demo ? "&demo=1" : ""}#transactions`}>
                  Clear filter
                </a>
              )}
            </span>
          }
          flush
        >
          <DataTable columns={txnCols} rows={txnRows} defaultSort={{ key: "day", dir: "desc" }} limit={25} empty={filterLabel ? `No ${filterLabel} transactions in ${period}` : `No transactions in ${period}`} caption="Transactions" />
        </Section>

        <Section id="months" title="Month by month" info="Burn and unit economics per calendar month. The current month is shown greyed until it ends." flush>
          <DataTable columns={monthCols} rows={monthRows} defaultSort={{ key: "month", dir: "desc" }} limit={12} empty="No months with data yet" caption="Month by month" />
        </Section>

        <Details label={`Vendor rules you've added (${data.rules.length})`}>
          {data.rules.length === 0 ? (
            <p className="text-[13px] text-ui-fg-2">None yet. Built-in rules already sort Supabase, Vercel, OpenAI, Anthropic, X Ads, Figma, Cursor and ~60 more. Open a charge to add your own.</p>
          ) : (
            <ul className="divide-y divide-ui-line text-[13px]">
              {data.rules.map((r) => (
                <li key={r.pattern} className="flex items-center justify-between gap-3 py-1.5">
                  <span>
                    <code className="font-mono text-[12px]">{r.pattern}</code> → {r.vendor} · {r.category}
                  </span>
                  <RemoveRule pattern={r.pattern} />
                </li>
              ))}
            </ul>
          )}
        </Details>

        <Details label="How these numbers are counted">
          <ul className="list-disc space-y-1 pl-4 text-[13px] text-ui-fg-2">
            <li>Spend is settled Brex card and cash transactions, minus refunds. Paying off the card from Brex cash is a transfer, so card spend never counts twice.</li>
            <li>Net burn is spend minus Stripe revenue (after fees and refunds). Runway is cash ÷ the average net burn of the last 3 full months.</li>
            <li>Infra + AI (Supabase, Vercel, OpenAI, Anthropic, ElevenLabs…) are the costs that grow with users: they drive cost per active and gross margin.</li>
            <li>Brex is read once a day (8:00 UTC) and on Sync now. Pending card charges show up once they settle.</li>
          </ul>
        </Details>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-ui-muted">
          <span>{syncLine}</span>
          <span className="inline-flex items-center gap-2">
            <SyncNow />
            <SyncNow label="Re-read all history" full />
          </span>
        </div>
      </Stack>
    </>
  );
}
