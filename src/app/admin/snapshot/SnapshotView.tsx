"use client";

import { useMemo, useState } from "react";
import {
  Button,
  ConfirmButton,
  EmptyState,
  Field,

  Input,
  KpiRow,
  KpiTile,
  Notice,
  Pill,
  Section,
  Stack,
  StatusLine,
  Textarea,
  TrendChart,
  count,
  fmtDate,
  type Status,
  type TrendSeries,
} from "../_ui";
import { KPI_DEF, TREND_METRICS, fmtKpi, fmtKpiPct, kpiDelta, type KpiKey, type TrendMetric } from "@/lib/kpiDefs";
import { CHANNELS, CHANNEL_LABEL, type OutreachCounts, type OutreachTotals } from "@/lib/growthActivityShared";
import {
  DEFAULT_SIGNOFF,
  INVESTOR_FROM,
  INVESTOR_MAX_RECIPIENTS,
  buildInvestorEmailHtml,
  buildInvestorEmailText,
  defaultIntro,
  defaultSubject,
  parseRecipientList,
} from "@/lib/investorEmail";
import { isValidEmail } from "@/lib/emailValidation";
import { defaultShippedIds } from "@/lib/shippedList";
import { investorEmailInput, type ShippedEntry } from "./emailInput";
import type { SnapshotPayload } from "./load";
import ActivitySlot from "./ActivitySlot";

// Client side of /admin/snapshot: KPI tiles, the 12-week trend, what we
// shipped, the "what we did" slot, and the investor update composer. The
// email preview and both copy buttons use the same builder the send routes
// use (src/lib/investorEmail.ts), fed the numbers on this page.

const ROWS: { title: string; sub?: string; keys: KpiKey[] }[] = [
  { title: "Growth", keys: ["visitors", "startPressed", "accounts", "conversion"] },
  { title: "Active", sub: "read-only: opened xyra or their AI read the brain, but added nothing", keys: ["dailyReadOnly", "weeklyReadOnly", "monthlyReadOnly"] },
  { title: "Action", sub: "added something: a board row, chat, memory or note, or an AI write. Active + Action = everyone", keys: ["dailyActions", "weeklyActions", "monthlyActions"] },
  { title: "Sign-up", sub: "of new people who pressed Start (sign-ins left out)", keys: ["startToAccount", "startToAccountPhone", "startToAccountLaptop"] },
  { title: "Activation", sub: "of new accounts (made since Dec 16)", keys: ["aiConnected", "aiHasMemory", "aiImported", "aiAutomatic"] },
  { title: "Outreach", sub: "cold = didn't know us · warm = knew us or asked", keys: ["coldReplyRate", "warmReplyRate", "coldSignupRate", "warmSignupRate"] },
  { title: "Product", keys: ["activated", "codeSignups"] },
  { title: "Money", keys: ["mrr", "paying", "newSubs", "canceledSubs"] },
];

const SPARK: Partial<Record<KpiKey, TrendMetric>> = { visitors: "visitors", accounts: "accounts", activated: "activated", weeklyActives: "weeklyActives", mrr: "mrr" };

// Shorter tile names on this page only (the emails keep KPI_DEF's labels);
// the row heading says which kind. The chart names both kinds in full.
const TILE_LABEL: Partial<Record<KpiKey, string>> = { dailyReadOnly: "DAU", weeklyReadOnly: "WAU", monthlyReadOnly: "MAU", dailyActions: "DAU", weeklyActions: "WAU", monthlyActions: "MAU" };
const CHART_LABEL: Partial<Record<KpiKey, string>> = { weeklyActives: "Weekly actives, all (Active + Action)" };

const SOURCE_OF: Record<KpiKey, "site" | "app" | "stripe"> = {
  visitors: "site",
  startPressed: "site",
  accounts: "app",
  conversion: "app",
  activated: "app",
  weeklyActives: "app",
  dailyReadOnly: "app",
  weeklyReadOnly: "app",
  monthlyReadOnly: "app",
  dailyActions: "app",
  weeklyActions: "app",
  monthlyActions: "app",
  codeSignups: "app",
  startToAccount: "app",
  startToAccountPhone: "app",
  startToAccountLaptop: "app",
  aiConnected: "app",
  aiHasMemory: "app",
  aiImported: "app",
  aiAutomatic: "app",
  outreachSent: "site",
  coldReplyRate: "site",
  warmReplyRate: "site",
  coldSignupRate: "site",
  warmSignupRate: "site",
  mrr: "stripe",
  paying: "stripe",
  newSubs: "stripe",
  canceledSubs: "stripe",
};
const NOT_CONNECTED = { site: "Site analytics not connected", app: "App database not connected", stripe: "Stripe not connected" } as const;

async function copyRich(html: string, text: string): Promise<"rich" | "plain"> {
  const w = window as Window & { ClipboardItem?: typeof ClipboardItem };
  if (w.ClipboardItem && navigator.clipboard?.write) {
    await navigator.clipboard.write([
      new w.ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      }),
    ]);
    return "rich";
  }
  await navigator.clipboard.writeText(text);
  return "plain";
}

/** Outreach this period per channel: sent → replied → signed up, cold and warm. */
function OutreachByChannel({ t }: { t: OutreachTotals | null }) {
  if (!t) return <p className="mt-2 text-[12px] text-ui-muted">Outreach log not set up yet (run the outreach SQL), or it didn&apos;t load.</p>;
  const rows = CHANNELS.map((c) => ({ c, v: t.byChannel[c] })).filter((r) => r.v && (r.v.cold.sent || r.v.warm.sent || r.v.unknown.sent || r.v.cold.signups || r.v.warm.signups));
  if (rows.length === 0) return <p className="mt-2 text-[12px] text-ui-muted">No outreach logged this period.</p>;
  const cell = (x: OutreachCounts) =>
    x.sent || x.signups ? `${x.sent} → ${x.replies} replied (${x.sent ? fmtKpiPct(x.replies / x.sent) : "—"}) → ${x.signups} signed up` : "—";
  return (
    <div className="mt-2 overflow-x-auto rounded-[8px] border border-ui-line">
      <table className="w-full text-[13px]">
        <thead className="text-left text-[12px] text-ui-muted">
          <tr>
            <th className="px-3 py-1.5 font-medium">Channel</th>
            <th className="px-3 py-1.5 font-medium">Cold: sent → replied → signed up</th>
            <th className="px-3 py-1.5 font-medium">Warm: sent → replied → signed up</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ c, v }) => (
            <tr key={c} className="border-t border-ui-line">
              <td className="px-3 py-1.5 font-medium text-ui-fg">{CHANNEL_LABEL[c]}</td>
              <td className="ui-num px-3 py-1.5 text-ui-fg-2">{cell(v!.cold)}</td>
              <td className="ui-num px-3 py-1.5 text-ui-fg-2">{cell(v!.warm)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function SnapshotView({ data, sendsEnabled, testRecipients }: { data: SnapshotPayload; sendsEnabled: boolean; testRecipients: string[] }) {
  const { snapshot: s, weekly, range, baseline } = data;
  const vs = `vs ${range.prev.label}`;
  // Accounts by default; the first metric that has data when its source is down.
  const [metric, setMetric] = useState<TrendMetric>(() =>
    weekly.some((p) => p.accounts != null) ? "accounts" : TREND_METRICS.find((t) => weekly.some((p) => p[t.key] != null))?.key ?? "accounts",
  );
  // Ticked by default: product releases (app, phone, backend), one per feature
  // (src/lib/shippedList.ts defaultShippedIds). Marketing-site / admin releases
  // ("website"), untitled ones and same-day near-duplicates start unticked.
  const [shippedIds, setShippedIds] = useState<number[] | null>(() => (data.shipped ? defaultShippedIds(data.shipped) : null));
  const [subject, setSubject] = useState(() => defaultSubject(range.label));
  const [intro, setIntro] = useState(() => defaultIntro(range.label));
  const [signoff, setSignoff] = useState(DEFAULT_SIGNOFF);
  const [recipientsText, setRecipientsText] = useState("");
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState<null | "test" | "send">(null);
  const [status, setStatus] = useState<Status | null>(null);

  const fields = { subject, intro, signoff, chartMetric: metric, shippedIds };
  const email = useMemo(() => {
    const input = investorEmailInput({ snapshot: s, weekly, shipped: data.shipped, activity: data.activity, fields: { subject, intro, signoff, chartMetric: metric, shippedIds } });
    return { html: buildInvestorEmailHtml(input), text: buildInvestorEmailText(input) };
  }, [s, weekly, data.shipped, data.activity, subject, intro, signoff, metric, shippedIds]);
  const recipients = useMemo(() => parseRecipientList(recipientsText, isValidEmail), [recipientsText]);

  const m = TREND_METRICS.find((t) => t.key === metric) ?? TREND_METRICS[0];
  const trendKnown = weekly.some((p) => p[metric] != null);
  const trendSeries: TrendSeries[] = [{ key: "v", label: m.label, kind: "bar", color: 1 }];
  const trendData = weekly.map((p) => ({ x: p.label, v: p[metric] }));

  const rangeBody = range.key === "custom" ? { start: range.fromDay, end: range.toDay } : { range: range.key };
  const canSend = !data.demo && sendsEnabled;
  const tooMany = recipients.valid.length > INVESTOR_MAX_RECIPIENTS;

  async function post(path: string, body: Record<string, unknown>) {
    const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
    return j;
  }

  async function sendTest() {
    setBusy("test");
    setStatus(null);
    try {
      const j = await post("/admin/snapshot/test-send", { ...rangeBody, ...fields });
      setStatus({ tone: "good", text: `Test sent to ${(j.recipients as string[]).join(", ")}.` });
    } catch (e) {
      setStatus({ tone: "bad", text: `Test send failed: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(null);
    }
  }

  async function sendReal(typed: string) {
    setBusy("send");
    setStatus(null);
    try {
      const j = await post("/admin/snapshot/send", { ...rangeBody, ...fields, recipients: recipients.valid, confirm: typed });
      const c = j.counts as { sent: number; failed: number; skippedDuplicate: number };
      setStatus({
        tone: c.failed ? "bad" : "good",
        text: `Sent to ${count(c.sent, "person", "people")}.${c.skippedDuplicate ? ` ${c.skippedDuplicate} already had this period's update.` : ""}${c.failed ? ` ${c.failed} failed.` : ""}`,
      });
    } catch (e) {
      setStatus({ tone: "bad", text: `Send failed: ${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(null);
    }
  }

  async function copy(kind: "html" | "text") {
    try {
      const how = kind === "html" ? await copyRich(email.html, email.text) : (await navigator.clipboard.writeText(email.text), "plain");
      setStatus({ tone: "good", text: kind === "html" ? (how === "rich" ? "Email copied. Paste it into a Gmail draft." : "This browser can only copy plain text: copied that.") : "Plain text copied." });
    } catch (e) {
      setStatus({ tone: "bad", text: `Couldn't copy: ${e instanceof Error ? e.message : String(e)}` });
    }
  }

  const shippedOn = (id: number) => shippedIds === null || shippedIds.includes(id);
  const toggleShipped = (id: number) => {
    const all = (data.shipped ?? []).map((x) => x.id);
    const cur = shippedIds ?? all;
    setShippedIds(cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]);
  };

  return (
    <>
      {range.error && <Notice tone="warn">{range.error} Showing last week.</Notice>}
      {s.notes.length > 0 && (
        <Notice tone="warn" more={s.notes.length > 1 ? <ul className="list-disc pl-4">{s.notes.slice(1).map((n) => <li key={n}>{n}</li>)}</ul> : undefined}>
          {s.notes[0]}
        </Notice>
      )}

      <Stack>
        {ROWS.map((row) => (
          <div key={row.title} className="min-w-0">
            <h2 className="mb-1.5 text-[12px] text-ui-muted">
              <span className="font-semibold uppercase tracking-[0.04em]">{row.title}</span>
              {row.sub && <span className="ml-2">{row.sub}</span>}
            </h2>
            <KpiRow cols={row.keys.length === 2 ? 2 : row.keys.length === 3 ? 3 : 4}>
              {row.keys.map((key) => {
                const def = KPI_DEF[key];
                const v = s.kpis[key];
                const known = v.value != null;
                const spark = SPARK[key];
                const sparkVals = spark ? weekly.map((p) => p[spark]) : [];
                const delta =
                  known && v.prev != null
                    ? {
                        value: kpiDelta(key, v, s.currency).abs,
                        format: def.format === "money" ? ("money" as const) : def.format === "ratio" ? ("pts" as const) : ("int" as const),
                        good: def.good,
                        base: def.format === "int" ? v.value! + v.prev : def.format === "ratio" ? s.kpis.visitors.value ?? 0 : undefined,
                        vs,
                      }
                    : undefined;
                return (
                  <KpiTile
                    key={key}
                    label={TILE_LABEL[key] ?? def.label}
                    info={def.info}
                    href={def.href}
                    value={fmtKpi(key, v.value, s.currency)}
                    delta={delta}
                    spark={spark && sparkVals.every((x) => x != null) ? { values: sparkVals as number[], partialLast: true, label: `${def.label}, last ${weekly.length} weeks` } : undefined}
                    onSelect={() => {
                      setMetric(key);
                      document.getElementById("snapshot-trend")?.scrollIntoView({ behavior: "smooth", block: "center" });
                    }}
                    selected={metric === key}
                    foot={
                      !known
                        ? row.title === "Outreach" && data.outreach
                          ? data.outreach.cold.sent + data.outreach.warm.sent === 0
                            ? "nothing logged yet"
                            : "no messages of this kind yet"
                          : NOT_CONNECTED[SOURCE_OF[key]]
                        : baseline && baseline.kpis[key] !== undefined
                          ? `baseline ${fmtKpi(key, baseline.kpis[key], s.currency)}${baseline.frozen ? "" : "*"}`
                          : delta
                            ? undefined
                            : `${fmtKpi(key, v.prev, s.currency)} before`
                    }
                  />
                );
              })}
            </KpiRow>
            {row.title === "Outreach" && <OutreachByChannel t={data.outreach} />}
          </div>
        ))}
        {baseline && (
          <p className="-mt-2 text-[12px] text-ui-muted">
            Baseline = {baseline.label}, the starting point these numbers are measured against.
            {baseline.frozen ? "" : " * Not frozen yet: it saves for good once that week is over."}
          </p>
        )}

        <Section
          id="snapshot-trend"
          title={`${CHART_LABEL[m.key] ?? m.label}, week by week`}
          info="Click any tile above to chart it here. Chicago weeks, Monday to Sunday; the last bar is this week so far. Each bar reads that tile's number with the week as the period (visitors and Start presses unique per week, accounts by sign-up week, DAU the week's daily average, MAU the 30 days to the week's end, MRR and paying at the week's end). The metric shown here is also the chart in the email."
          aside={
            <select
              aria-label="Metric"
              className="h-8 rounded-md border border-ui-line bg-ui-surface px-2 text-[13px] text-ui-fg"
              value={metric}
              onChange={(e) => setMetric(e.target.value as TrendMetric)}
            >
              {TREND_METRICS.map((t) => (
                <option key={t.key} value={t.key}>
                  {CHART_LABEL[t.key] ?? t.label}
                </option>
              ))}
            </select>
          }
        >
          {trendKnown ? (
            <TrendChart data={trendData} series={trendSeries} x="label" y={m.format === "money" ? "money" : m.format === "ratio" ? "pct" : "int"} partialLast label={`${m.label}, last ${weekly.length} weeks`} minBar={2} />
          ) : (
            <EmptyState compact title={`${m.label}: source not connected`} hint="This metric reads — until its database or Stripe key is set." />
          )}
        </Section>

        <>
          <Section
            title="What we shipped"
            info="Live releases in this period, worded as on the Changelog tab (its headline and New / Fixed lines). Ticked ones go in the email as titles only (same-day repeats collapsed, at most 8, then '+N more'); app, phone and backend releases start ticked, one per feature; marketing-site / admin releases don't."
            aside={data.shipped ? `${(data.shipped ?? []).filter((e) => shippedOn(e.id)).length} of ${count(data.shipped.length, "release")} in the email` : undefined}
          >
            {data.shipped === null ? (
              <EmptyState compact title="Changelog not readable" hint="ship_events isn't reachable from this environment." />
            ) : data.shipped.length === 0 ? (
              <EmptyState compact title="Nothing shipped in this period" />
            ) : (
              <ul className="flex flex-col gap-3">
                {data.shipped.map((e: ShippedEntry) => (
                  <li key={e.id} className="flex items-start gap-2.5">
                    <input
                      type="checkbox"
                      className="mt-1 h-4 w-4 shrink-0 accent-[rgb(var(--ui-accent))]"
                      checked={shippedOn(e.id)}
                      onChange={() => toggleShipped(e.id)}
                      aria-label={`Include "${e.headline}" in the email`}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-ui-muted">
                        <Pill>{e.kind}</Pill>
                        <span>{fmtDate(e.at)}</span>
                      </div>
                      <p className="mt-0.5 text-[14px] font-medium leading-5 text-ui-fg">{e.headline}</p>
                      {e.items.length > 0 && (
                        <ul className="mt-1 list-disc pl-4 text-[13px] leading-5 text-ui-fg-2">
                          {e.items.map((t, i) => (
                            <li key={i}>{t}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <ActivitySlot window={{ fromDay: range.fromDay, toDay: range.toDay, label: range.label }} items={data.activity} />
        </>

        <Section
          title="Investor update"
          info={`Edit the subject and note; the numbers, the ${m.label.toLowerCase()} chart and the shipped list fill in from this page. Copy it into Gmail, or send it from ${INVESTOR_FROM}, one email per person. Sending re-reads the numbers on the server.`}
          aside={data.demo ? <Pill tone="warn">sample data</Pill> : undefined}
        >
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-3">
              <Field label="Subject" htmlFor="inv-subject">
                <Input id="inv-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
              </Field>
              <Field label="Note" htmlFor="inv-intro" info="Paragraphs separated by a blank line. The numbers, chart and shipped list follow it.">
                <Textarea id="inv-intro" rows={6} value={intro} onChange={(e) => setIntro(e.target.value)} />
              </Field>
              <Field label="Sign-off" htmlFor="inv-signoff">
                <Textarea id="inv-signoff" rows={2} value={signoff} onChange={(e) => setSignoff(e.target.value)} />
              </Field>
              <Field
                label="Recipients"
                htmlFor="inv-to"
                info="Paste emails any way: one per line, commas, spaces, or Name <email>. Repeats are dropped."
                aside={
                  <>
                    {count(recipients.valid.length, "recipient")}
                    {recipients.duplicates > 0 && ` · ${recipients.duplicates} repeat${recipients.duplicates === 1 ? "" : "s"} dropped`}
                  </>
                }
              >
                <Textarea id="inv-to" rows={4} value={recipientsText} onChange={(e) => setRecipientsText(e.target.value)} placeholder="name@fund.com, Other Person <other@vc.com>" className="font-mono text-[13px]" />
              </Field>
              {recipients.invalid.length > 0 && (
                <p className="text-[13px] text-ui-bad">
                  Not valid, left out: <span className="font-mono">{recipients.invalid.join(", ")}</span>
                </p>
              )}
              {tooMany && <p className="text-[13px] text-ui-bad">The most per send is {INVESTOR_MAX_RECIPIENTS}.</p>}
            </div>

            <div className="flex min-w-0 flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="primary" size="sm" onClick={() => copy("html")}>
                  Copy email
                </Button>
                <Button size="sm" onClick={() => copy("text")}>
                  Copy plain text
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPreview((p) => !p)} aria-expanded={preview}>
                  {preview ? "Hide preview" : "Preview"}
                </Button>
              </div>
              {preview ? (
                <iframe title="Email preview" sandbox="" srcDoc={email.html} className="h-[720px] w-full rounded-md border border-ui-line bg-white" />
              ) : (
                <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-md border border-ui-line bg-ui-sunken p-3 font-mono text-[12px] leading-[18px] text-ui-fg-2">{email.text}</pre>
              )}

              <div className="mt-2 flex flex-col gap-2 border-t border-ui-line pt-3">
                {!canSend && (
                  <p className="text-[13px] text-ui-muted">
                    {data.demo ? "Sample data: sending is off. Copy still works." : "Real sends are off here (ENABLE_GROWTH_EMAIL_SENDS isn't true). Copy and test still work."}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    disabled={data.demo || busy !== null || testRecipients.length === 0 || !subject.trim()}
                    onClick={sendTest}
                    title={testRecipients.length ? `Sends to ${testRecipients.join(", ")} only` : "No test recipients configured (GROWTH_EMAIL_TEST_RECIPIENTS)"}
                  >
                    {busy === "test" ? "Sending test…" : "Send test"}
                  </Button>
                  <ConfirmButton
                    variant="danger"
                    disabled={!canSend || busy !== null || recipients.valid.length === 0 || tooMany || !subject.trim()}
                    question={`Email ${count(recipients.valid.length, "person", "people")} now from ${INVESTOR_FROM}? One email each; this can't be undone.`}
                    confirmLabel={`Send to ${recipients.valid.length}`}
                    phrase="send"
                    onConfirm={sendReal}
                  >
                    {busy === "send" ? "Sending…" : `Send to ${count(recipients.valid.length, "person", "people")}…`}
                  </ConfirmButton>
                </div>
                <p className="text-[12px] text-ui-muted">
                  Test goes to {testRecipients.length ? testRecipients.join(", ") : "nobody (no test recipients set)"} only, with [TEST] in the subject.
                </p>
                <StatusLine status={status} />
              </div>
            </div>
          </div>
        </Section>
      </Stack>
    </>
  );
}
