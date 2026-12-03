"use client";

import { useEffect, useMemo, useState } from "react";
import { InfoTip, Skeleton, Swatch, TrendChart, fmtDayKey, type TrendMarker, type TrendPoint, type TrendSeries } from "../_ui";
import { BUCKETS, BUCKET_LABEL, summarize, type ActivitySeries, type Bucket } from "./activitySeries";

// The drawer's "when they used xyra" chart: one stacked bar per Chicago day,
// split by how (web, phone, their AI…), a tick for every email we sent them
// and for the signup day. Read from /admin/users/activity when the drawer
// opens, so the roster page doesn't carry 90 days per person.

const COLOR: Record<Bucket, TrendSeries["color"]> = { ai: 3, web: 1, phone: 6, app: 2, apps: "other" };
const EMAIL_COLOR = "rgb(var(--ui-fg-2))";
const SIGNUP_COLOR = "rgb(var(--ui-warn-mark))";

const HELP = (
  <span className="block max-w-[300px] text-left">
    Each bar is one day (Chicago time): how many things they did, by how.
    <br />
    <b>In xyra, web / phone</b>: opening the app or a board, editing a board. The app records which device.
    <br />
    <b>In xyra, web or phone</b>: chats, brain dumps, boards, rows, memories and reminders they made in xyra. Those rows don&apos;t say which
    device, so they&apos;re kept together.
    <br />
    <b>Their AI</b>: an outside AI (Claude, ChatGPT…) writing to or reading their brain. Reads only show the latest one per AI.
    <br />
    <b>Connected apps</b>: Granola, Canvas, Apple Health and other syncs that run on their own. Not counted as a day used.
    <br />
    Lines: every email we sent them (hover for the subject) and the day they signed up. Small days are drawn a bit taller so they show.
  </span>
);

type State = { status: "loading" } | { status: "error"; error: string } | { status: "ok"; series: ActivitySeries };

export function ActivityChart({ userId }: { userId: string }) {
  const [state, setState] = useState<State>({ status: "loading" });

  useEffect(() => {
    let live = true;
    setState({ status: "loading" });
    fetch(`/admin/users/activity?id=${encodeURIComponent(userId)}`, { cache: "no-store" })
      .then(async (r) => {
        const json = await r.json().catch(() => ({}));
        if (!live) return;
        if (!r.ok || !json.series) setState({ status: "error", error: json.error ?? `Couldn't load (${r.status})` });
        else setState({ status: "ok", series: json.series as ActivitySeries });
      })
      .catch((e) => live && setState({ status: "error", error: String(e) }));
    return () => {
      live = false;
    };
  }, [userId]);

  const view = useMemo(() => {
    if (state.status !== "ok") return null;
    const s = state.series;
    const shown = BUCKETS.filter((b) => s.days.some((d) => d[b] > 0));
    const series: TrendSeries[] = (shown.length ? shown : (["web"] as Bucket[])).map((b) => ({ key: b, label: BUCKET_LABEL[b], kind: "bar", color: COLOR[b] }));
    const data: TrendPoint[] = s.days.map((d) => ({ x: d.day, ...Object.fromEntries(BUCKETS.map((b) => [b, d[b]])) }));
    const markers: Record<string, TrendMarker[]> = {};
    const mark = (day: string, m: TrendMarker) => (markers[day] ??= []).push(m);
    if (s.signupDay && s.days.some((d) => d.day === s.signupDay)) mark(s.signupDay, { key: "signup", color: SIGNUP_COLOR, label: "Signed up" });
    const byDay = new Map<string, string[]>();
    for (const e of s.emails) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e.subject || "(no subject)"]);
    for (const [day, subjects] of byDay) mark(day, { key: "email", color: EMAIL_COLOR, label: subjects.length > 1 ? `${subjects.length} emails sent` : "Email sent", items: subjects });
    return { series, data, markers, summary: summarize(s) };
  }, [state]);

  return (
    <section className="flex flex-col gap-2 rounded-md bg-ui-sunken px-3 py-2.5" aria-label="When they used xyra">
      <div className="flex items-center gap-1.5">
        <span className="text-[13px] font-medium text-ui-fg-2">When they used xyra</span>
        <InfoTip label="this chart">{HELP}</InfoTip>
      </div>
      {state.status === "loading" ? (
        <>
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-[150px] w-full" />
        </>
      ) : state.status === "error" ? (
        <p className="text-[12px] text-ui-muted">Couldn&apos;t load their days: {state.error}</p>
      ) : (
        view && (
          <>
            <p className="text-[13px] text-ui-fg">{view.summary.text}</p>
            <TrendChart data={view.data} series={view.series} markers={view.markers} height={150} minBar={3} label={`Things done per day, ${view.summary.text}`} />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ui-fg-2">
              <span className="inline-flex items-center gap-1.5">
                <Swatch color={EMAIL_COLOR} shape="line" />
                Email we sent ({state.status === "ok" ? state.series.emails.length : 0})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Swatch color={SIGNUP_COLOR} shape="line" />
                Signed up
              </span>
            </div>
            {state.status === "ok" && state.series.emails.length > 0 && (
              <details className="text-[12px] text-ui-fg-2">
                <summary className="cursor-pointer select-none text-ui-muted hover:text-ui-fg">Emails in this chart</summary>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {[...state.series.emails].reverse().map((e, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="ui-num w-12 shrink-0 text-ui-muted">{fmtDayKey(e.day)}</span>
                      <span className="min-w-0 truncate">{e.subject || "(no subject)"}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )
      )}
    </section>
  );
}
