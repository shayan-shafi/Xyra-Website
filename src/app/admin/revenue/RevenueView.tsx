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
  doThis,
  emailDraft,
  fmtDate,
  fmtDateTime,
  fmtDayKey,
  fmtMoney,
  fmtSigned,
  count,
  type Action,
  type Column,
  type Row,
  type Tone,
} from "../_ui";
import { RANGES, dayKey, type RevenueData, type RevenueSub, type RevenueTxn, type TxnStatus } from "./data";
import { isTeamOrTest } from "@/lib/teamAccounts";

// Revenue: the REFERENCE tab for the admin design system. Copy this shape:
//   1. derive everything the top band needs (KPIs, deltas, actions) up top
//   2. Overview = ≤ 4 KpiTiles + ActionList (≤ 3 rules, each with its number)
//   3. 1–2 charts
//   4. tables with row → drawer; long tail behind <Details>
// Server component: no client JS of its own; the kit's client pieces
// (charts, table sorting, drawers, tooltips) hydrate themselves.

const DAY = 86_400_000;

const TXN_TONE: Record<TxnStatus, Tone> = {
  paid: "good",
  refunded: "neutral",
  partial: "warn",
  failed: "bad",
  disputed: "bad",
  pending: "accent",
};

function subState(s: RevenueSub): { label: string; tone: Tone; rank: number } {
  if (s.status === "past_due" || s.status === "unpaid") return { label: s.status.replace("_", " "), tone: "bad", rank: 0 };
  if (s.status === "active" && s.cancelAtPeriodEnd) return { label: "canceling", tone: "warn", rank: 1 };
  if (s.status === "trialing") return { label: "trial", tone: "accent", rank: 2 };
  if (s.status === "active" && s.monthly === 0) return { label: "free (coupon)", tone: "neutral", rank: 4 };
  if (s.status === "active") return { label: "paying", tone: "good", rank: 3 };
  return { label: s.status === "canceled" ? "ended" : s.status, tone: "neutral", rank: 5 };
}

/** Evenly sample a long series down to ~n points for a sparkline (keeps the last). */
function sample<T>(xs: T[], n = 40): T[] {
  if (xs.length <= n) return xs;
  const step = (xs.length - 1) / (n - 1);
  return Array.from({ length: n }, (_, i) => xs[Math.round(i * step)]);
}

function subDetail(s: RevenueSub, c: string) {
  const st = subState(s);
  return (
    <Stack>
      <div className="flex items-center gap-2">
        <Pill tone={st.tone}>{st.label}</Pill>
        <span className="ui-num text-[20px] font-semibold">{fmtMoney(s.monthly, c, true)}</span>
        <span className="text-[13px] text-ui-muted">/ month</span>
      </div>
      <Fields
        items={[
          { label: "List price", value: `${fmtMoney(s.listMonthly, c, true)} / mo` },
          { label: "Coupon", value: s.coupon ?? "—" },
          { label: "Started", value: fmtDate(s.started) },
          { label: "Trial ends", value: s.trialEnd ? fmtDate(s.trialEnd) : "—" },
          { label: s.endedAt ? "Ended" : s.cancelAtPeriodEnd ? "Ends" : "Renews", value: fmtDate(s.endedAt ?? s.renewsAt) },
          { label: "Stripe ID", value: s.id, mono: true },
        ]}
      />
      <a href={s.url} target="_blank" rel="noreferrer" className="text-[13px] font-medium text-ui-accent-text hover:underline">
        Open in Stripe ↗
      </a>
    </Stack>
  );
}

function txnDetail(t: RevenueTxn) {
  return (
    <Stack>
      <div className="flex items-center gap-2">
        <Pill tone={TXN_TONE[t.status]}>{t.status}</Pill>
        <span className="ui-num text-[20px] font-semibold">{fmtMoney(t.amount, t.currency, true)}</span>
      </div>
      <Fields
        items={[
          { label: "When", value: fmtDateTime(t.created) },
          { label: "Customer", value: t.email ?? "—" },
          { label: "Stripe fee", value: t.fee ? fmtMoney(t.fee, t.currency, true) : "—" },
          { label: "Refunded", value: t.refunded ? fmtMoney(t.refunded, t.currency, true) : "—" },
          { label: "Net kept", value: fmtMoney(t.net, t.currency, true) },
          { label: "Description", value: t.description ?? "—" },
          ...(t.failure ? [{ label: "Why it failed", value: t.failure }] : []),
          { label: "Charge ID", value: t.id, mono: true },
        ]}
      />
      <a href={t.url} target="_blank" rel="noreferrer" className="text-[13px] font-medium text-ui-accent-text hover:underline">
        Open in Stripe ↗
      </a>
    </Stack>
  );
}

export default function RevenueView({ data }: { data: RevenueData }) {
  const c = data.currency;
  const w = data.window;
  const range = RANGES.find((r) => r.key === data.range)!;
  const month = range.key === "mtd" ? "this month" : range.key === "lastmonth" ? "last month" : null;
  const period = month ?? (range.days ? `${range.days >= 365 ? "12 months" : `${range.days} days`}` : "all time");
  const vs =
    range.key === "mtd" ? "vs same days last month" : range.key === "lastmonth" ? "vs the month before" : range.days ? `vs prev ${range.days >= 365 ? "12m" : `${range.days}d`}` : undefined;
  const now = data.generatedAt;
  // "Last month" shows MRR as it stood on the month's last day (Stripe's month-end number), not today's.
  const mrrShown = range.key === "lastmonth" ? data.mrrSeries[data.mrrSeries.length - 1]?.mrr ?? data.mrr : data.mrr;

  // ── KPI inputs ────────────────────────────────────────────────────────────
  const mrrStart = data.mrrSeries[0]?.mrr ?? data.mrr;
  const mrrSpark = sample(data.mrrSeries.map((p) => p.mrr));
  const netNew = w.newMrr - w.churnedMrr;

  // cumulative net revenue across the window, for the revenue tile sparkline
  const byDay = new Map<string, number>();
  for (const t of data.txns) if (t.currency === c) byDay.set(dayKey(t.created), (byDay.get(dayKey(t.created)) ?? 0) + t.net);
  let run = 0;
  const cumNet = data.mrrSeries.map((p) => (run += byDay.get(p.date) ?? 0));

  const counts = data.counts;
  const payingFoot = [
    counts.trialing ? `${counts.trialing} trialing` : null,
    counts.free ? `${counts.free} free` : null,
  ].filter(Boolean).join(" · ");

  // ── Do this ───────────────────────────────────────────────────────────────
  const live = data.subs.filter((s) => s.status !== "canceled");
  const pastDue = live.filter((s) => s.status === "past_due" || s.status === "unpaid");
  const canceling = live.filter((s) => s.status === "active" && s.cancelAtPeriodEnd);
  const cancelingMrr = canceling.reduce((n, s) => n + s.monthly, 0);
  const trialsSoon = live.filter((s) => s.status === "trialing" && s.trialEnd && s.trialEnd - now < 7 * DAY && s.trialEnd > now);
  const failed = data.txns.filter((t) => t.status === "failed");
  const recentChurn = data.subs.filter((s) => s.endedAt && s.endedAt >= data.windowStart && s.monthly > 0);
  const firstName = (e: string | null) => (e ? e.split("@")[0] : "them");
  // "Draft email" recipients: Stripe customers by email; team and test inboxes left out (hidden ones are already dropped).
  const to = (subs: RevenueSub[]) => subs.map((s) => ({ name: null, email: s.email, internal: !s.email || isTeamOrTest(s.email) }));
  const payingFrom = (s: RevenueSub) => Math.max(s.started, s.trialEnd ?? 0);
  const newSubs = data.subs.filter((s) => s.monthly > 0 && payingFrom(s) >= data.windowStart && payingFrom(s) <= now && (s.endedAt === null || s.endedAt > payingFrom(s)));

  const actions: Action[] = doThis(
    pastDue.length > 0 && {
      id: "past-due",
      tone: "bad",
      text: pastDue.length === 1 ? `Fix ${firstName(pastDue[0].email)}'s card before Stripe gives up` : `Fix ${pastDue.length} past-due cards before Stripe gives up`,
      metric: fmtMoney(pastDue.reduce((n, s) => n + s.monthly, 0), c) + "/mo",
      href: "#subscriptions",
      draft: emailDraft("card-failed", to(pastDue)),
    },
    failed.length > 0 && pastDue.length === 0 && {
      id: "failed",
      tone: "bad",
      text: `Check ${count(failed.length, "failed payment")}`,
      metric: `${failed.length} failed`,
      href: "#payments",
    },
    canceling.length > 0 && {
      id: "canceling",
      tone: "warn",
      text: canceling.length === 1 ? `Ask ${firstName(canceling[0].email)} why they're canceling` : `Ask the ${canceling.length} canceling subscribers why`,
      metric: `−${fmtMoney(cancelingMrr, c)}/mo`,
      href: "#subscriptions",
      draft: emailDraft("canceling", to(canceling)),
    },
    trialsSoon.length > 0 && {
      id: "trials",
      tone: "warn",
      text: `Nudge ${count(trialsSoon.length, "trial")} ending this week`,
      metric: `ends ${fmtDate(Math.min(...trialsSoon.map((s) => s.trialEnd!)))}`,
      href: "#subscriptions",
      draft: emailDraft("trial-ending", to(trialsSoon)),
    },
    recentChurn.length > 0 && canceling.length === 0 && {
      id: "churned",
      tone: "warn",
      text: recentChurn.length === 1 ? `Ask ${firstName(recentChurn[0].email)} why they left` : `Ask the ${recentChurn.length} who left why`,
      metric: `−${fmtMoney(w.churnedMrr, c)}`,
      href: "#subscriptions",
      draft: emailDraft("churned", to(recentChurn)),
    },
    w.newSubs > 0 && {
      id: "new",
      tone: "good",
      text: `Thank ${w.newSubs === 1 ? "your new subscriber" : `the ${w.newSubs} new subscribers`}`,
      metric: `+${fmtMoney(w.newMrr, c)}`,
      href: "#subscriptions",
      draft: emailDraft("thank-subscriber", to(newSubs)),
    },
  );

  // ── tables ────────────────────────────────────────────────────────────────
  const subCols: Column[] = [
    { key: "who", header: "Customer", sortable: true },
    { key: "state", header: "State", sortable: true },
    { key: "mrr", header: "MRR", numeric: true, sortable: true },
    { key: "started", header: "Started", numeric: true, sortable: true, hideBelow: "sm" },
    { key: "next", header: "Renews / ends", numeric: true, sortable: true, hideBelow: "md" },
  ];
  const subRows: Row[] = data.subs.map((s) => {
    const st = subState(s);
    const next = s.endedAt ?? (s.status === "trialing" ? s.trialEnd : s.renewsAt);
    return {
      id: s.id,
      muted: s.status === "canceled",
      cells: {
        who: <CellStack primary={s.email ?? s.id} secondary={s.coupon ?? undefined} />,
        state: <Pill tone={st.tone}>{st.label}</Pill>,
        mrr: fmtMoney(s.monthly, c, true),
        started: fmtDate(s.started),
        next: s.endedAt ? `ended ${fmtDate(s.endedAt)}` : fmtDate(next),
      },
      sort: { who: s.email ?? s.id, state: st.rank, mrr: s.monthly, started: s.started, next: next ?? null },
      detail: subDetail(s, c),
      detailTitle: s.email ?? s.id,
      detailSubtitle: "Subscription",
    };
  });

  const txnCols: Column[] = [
    { key: "when", header: "When", sortable: true },
    { key: "who", header: "Customer", sortable: true, hideBelow: "sm" },
    { key: "status", header: "Status", sortable: true },
    { key: "amount", header: "Amount", numeric: true, sortable: true },
    { key: "net", header: "Net", numeric: true, sortable: true, hideBelow: "md" },
  ];
  const txnRows: Row[] = data.txns.map((t) => ({
    id: t.id,
    cells: {
      when: <span className="whitespace-nowrap text-ui-fg-2">{fmtDateTime(t.created)}</span>,
      who: t.email ?? "—",
      status: <Pill tone={TXN_TONE[t.status]}>{t.status}</Pill>,
      amount: fmtMoney(t.amount, t.currency, true),
      net: fmtMoney(t.net, t.currency, true),
    },
    sort: { when: t.created, who: t.email, status: t.status, amount: t.amount, net: t.net },
    detail: txnDetail(t),
    detailTitle: t.email ?? "Payment",
    detailSubtitle: fmtDateTime(t.created),
  }));

  const monthly = data.monthly.map((m) => ({ x: m.month, net: Math.max(0, m.net), lost: Math.max(0, m.gross - Math.max(0, m.net)) }));
  const mrrData = data.mrrSeries.map((p) => ({ x: p.date, mrr: p.mrr }));
  const at = data.allTime;

  return (
    <>
      {data.warnings.length > 0 && (
        <Notice tone="warn" more={data.warnings.slice(1).map((m) => <p key={m}>{m}</p>)}>
          {data.warnings[0]}
          {data.warnings.length > 1 && ` (+${data.warnings.length - 1} more)`}
        </Notice>
      )}

      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label={range.key === "lastmonth" ? "MRR at month end" : "MRR"}
              value={fmtMoney(mrrShown, c)}
              info="Monthly recurring revenue: every active or past-due subscription at its monthly price, after coupons. Trials count once they convert. For Last month, the MRR on its last day."
              delta={{ value: mrrShown - mrrStart, format: "money", currency: c, base: counts.paying, vs: `since ${fmtDayKey(data.mrrSeries[0]?.date ?? dayKey(now))}` }}
              spark={{ values: mrrSpark, label: `MRR over ${period}` }}
              foot={range.key === "lastmonth" ? `${fmtMoney(data.mrr, c)} now` : `${fmtMoney(data.arr, c)} ARR`}
            />
            <KpiTile
              label="Paying"
              value={counts.paying}
              info="Subscriptions paying more than $0 right now. Free-coupon and trial subscriptions are counted separately."
              delta={{ value: w.newSubs - w.churned, base: counts.paying, vs: `net in ${period}` }}
              foot={payingFoot || undefined}
            />
            <KpiTile
              label="Revenue"
              value={fmtMoney(w.net, c)}
              info={`Money kept ${month ? `in ${period}` : `in the last ${period}`}: successful charges minus refunds and Stripe fees.`}
              delta={data.prevWindow ? { value: w.net - data.prevWindow.net, format: "money", currency: c, base: w.paidCount + data.prevWindow.paidCount, vs } : undefined}
              spark={cumNet.some((v) => v > 0) ? { values: sample(cumNet), label: `Revenue collected over ${period}` } : undefined}
              foot={range.days || month ? undefined : `${fmtMoney(w.gross, c)} gross`}
            />
            <KpiTile
              label="Net new MRR"
              value={fmtSigned(netNew, "money", c).replace("±", "")}
              info="MRR added by new paying subscriptions minus MRR lost to ones that ended, in this period."
              foot={`+${fmtMoney(w.newMrr, c)} new · −${fmtMoney(w.churnedMrr, c)} lost`}
              attention={netNew < 0}
            />
          </KpiRow>
        }
        actions={<ActionList items={actions} empty="Nothing needs you: no failed, canceling or ending subscriptions" />}
      />

      <Stack>
        <Grid>
          <Section
            title="MRR"
            info="Rebuilt from each subscription's start, trial-end and end dates at today's price and coupon. Stripe keeps no MRR history, so a past price change shows as if it always applied."
            aside={<span className="ui-num">{fmtMoney(data.mrr, c)}</span>}
          >
            <TrendChart data={mrrData} series={[{ key: "mrr", label: "MRR", kind: "step", color: 1 }]} y="money" currency={c} label={`MRR over ${period}`} />
          </Section>
          <Section
            title="Revenue by month"
            info="Last 12 months, whatever the period above. Net is what you kept; the grey cap is Stripe fees and refunds."
            aside={<span className="ui-num">{fmtMoney(data.monthly.reduce((n, m) => n + m.net, 0), c)} net</span>}
          >
            <TrendChart
              data={monthly}
              x="month"
              y="money"
              currency={c}
              partialLast
              series={[
                { key: "net", label: "Net", kind: "bar", color: 1 },
                { key: "lost", label: "Fees & refunds", kind: "bar", color: "other" },
              ]}
              label="Revenue by month, last 12 months"
            />
          </Section>
        </Grid>

        <Section
          id="subscriptions"
          title="Subscriptions"
          aside={`${live.length} open · ${data.subs.length - live.length} ended`}
          flush
        >
          <DataTable
            columns={subCols}
            rows={subRows}
            defaultSort={{ key: "state", dir: "asc" }}
            limit={12}
            empty="No subscriptions yet"
            caption="Subscriptions"
          />
        </Section>

        <Section
          id="payments"
          title="Payments"
          info="Every charge in the period. $0 coupon invoices make no charge, so they don't appear."
          aside={`${w.paidCount} paid · ${w.failedCount} failed`}
          flush
          detailsLabel="All-time totals"
          details={
            <Fields
              items={[
                { label: "Gross", value: fmtMoney(at.gross, c, true) },
                { label: "Refunded", value: fmtMoney(at.refunds, c, true) },
                { label: "Stripe fees", value: fmtMoney(at.fees, c, true) },
                { label: "Net kept", value: fmtMoney(at.net, c, true) },
                { label: "Payments", value: `${at.paidCount} paid · ${at.failedCount} failed` },
                { label: "Average payer (ARPU)", value: `${fmtMoney(data.arpu, c, true)} / mo` },
              ]}
            />
          }
        >
          <DataTable columns={txnCols} rows={txnRows} defaultSort={{ key: "when", dir: "desc" }} limit={10} empty={`No payments ${month ? `in ${period}` : `in the last ${period}`}`} caption="Payments" />
        </Section>

        <Details label="How these numbers are counted">
          <ul className="list-disc space-y-1 pl-4 text-[13px] text-ui-fg-2">
            <li>MRR counts active and past-due subscriptions after coupons; XYRAFRIEND (100% off) counts as $0.</li>
            <li>Revenue is succeeded charges minus refunds and fees, in {c.toUpperCase()} only.</li>
            <li>A subscription is new when it starts paying (after any trial) and lost when it ends.</li>
          </ul>
        </Details>
      </Stack>
    </>
  );
}
