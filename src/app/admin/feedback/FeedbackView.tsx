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
  Pill,
  Section,
  Stack,
  count,
  doThis,
  emailDraft,
  fmtAgo,
  fmtDate,
  fmtDateTime,
  type Action,
  type Column,
  type Row,
  type Tone,
} from "../_ui";
import { CLOSED_STATUSES, type FeedbackData, type FeedbackTicket } from "./data";
import { isTeamOrTest } from "@/lib/teamAccounts";

// Feedback: who is waiting on us, and what do people want?
// SPEC §9.9. Server component; the kit's client pieces (table sort, drawers,
// tooltips) hydrate themselves. Read-only: replies happen in the app's
// feedback console, so nothing here writes.

const DAY = 86_400_000;

const TYPE_TONE: Record<FeedbackTicket["type"], Tone> = { bug: "bad", idea: "accent", other: "neutral" };
const STATUS_LABEL: Record<string, string> = {
  open: "open",
  triaged: "triaged",
  in_progress: "in progress",
  resolved: "resolved",
  wontfix: "won't fix",
  duplicate: "duplicate",
};
const STATUS_TONE: Record<string, Tone> = {
  open: "warn",
  triaged: "accent",
  in_progress: "accent",
  resolved: "good",
  wontfix: "neutral",
  duplicate: "neutral",
};

/** "maya@x.com" → "maya" (for one-line actions). */
const who = (email: string | null) => (email ? email.split("@")[0] : "a tester");
const days = (ms: number) => Math.max(0, Math.floor(ms / DAY));
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function ticketDetail(t: FeedbackTicket) {
  const context = [t.dashboardTitle, t.dashboardType].filter(Boolean).join(" · ");
  return (
    <Stack>
      <div className="flex flex-wrap items-center gap-2">
        <Pill tone={TYPE_TONE[t.type] ?? "neutral"}>{t.type}</Pill>
        <Pill tone={STATUS_TONE[t.status] ?? "neutral"}>{STATUS_LABEL[t.status] ?? t.status}</Pill>
        {t.waitingSince && <Pill tone="warn">waiting {fmtAgo(t.waitingSince).replace(" ago", "")}</Pill>}
      </div>
      <p className="whitespace-pre-wrap break-words text-[14px] leading-[21px] text-ui-fg">{t.message}</p>
      <Fields
        items={[
          { label: "From", value: t.email ?? "—" },
          { label: "Sent", value: fmtDateTime(t.createdAt) },
          { label: "Context", value: context || "—" },
          { label: "App version", value: t.appVersion ?? "—", mono: !!t.appVersion },
          { label: "Replies", value: t.replyCount },
          { label: "Ticket ID", value: t.id, mono: true },
        ]}
      />
      {t.messages.length > 0 && (
        <div>
          <h3 className="mb-2 text-[13px] font-medium text-ui-fg-2">Thread</h3>
          <ol className="flex flex-col gap-2">
            {t.messages.map((m, i) => (
              <li
                key={i}
                className={
                  m.sender === "team"
                    ? "ml-6 rounded-md border border-ui-line bg-ui-sunken px-3 py-2"
                    : "mr-6 rounded-md border border-ui-line bg-ui-surface px-3 py-2"
                }
              >
                <div className="mb-0.5 flex items-baseline justify-between gap-2 text-[12px] text-ui-muted">
                  <span className="font-medium text-ui-fg-2">{m.sender === "team" ? "Team" : "Tester"}</span>
                  <span className="ui-num">{fmtDateTime(m.at)}</span>
                </div>
                <p className="whitespace-pre-wrap break-words text-[13px] leading-5 text-ui-fg">{m.body || "—"}</p>
              </li>
            ))}
          </ol>
        </div>
      )}
      <p className="text-[12px] text-ui-muted">Reply and change status in the app&apos;s feedback console.</p>
    </Stack>
  );
}

/** Sort key: waiting (longest wait first) → open (newest first) → closed (newest first). */
function rank(t: FeedbackTicket): number {
  const created = Date.parse(t.createdAt);
  if (t.waitingSince) return Date.parse(t.waitingSince);
  if (!CLOSED_STATUSES.has(t.status)) return 1e13 + (1e13 - created);
  return 2e13 + (1e13 - created);
}

function ticketRows(tickets: FeedbackTicket[], now: number): Row[] {
  return tickets.map((t) => ({
    id: t.id,
    cells: {
      ticket: <CellStack primary={clip(t.message.replace(/\s+/g, " "), 110)} secondary={t.email ?? undefined} />,
      type: <Pill tone={TYPE_TONE[t.type] ?? "neutral"}>{t.type}</Pill>,
      state: t.waitingSince ? (
        <Pill tone="warn">waiting {days(now - Date.parse(t.waitingSince))}d</Pill>
      ) : (
        <Pill tone={STATUS_TONE[t.status] ?? "neutral"}>{STATUS_LABEL[t.status] ?? t.status}</Pill>
      ),
      replies: t.replyCount,
      last: <span className="whitespace-nowrap text-ui-fg-2">{fmtAgo(t.lastActivityAt, now)}</span>,
    },
    sort: {
      ticket: t.message,
      type: t.type,
      state: rank(t),
      replies: t.replyCount,
      last: Date.parse(t.lastActivityAt),
    },
    detail: ticketDetail(t),
    detailTitle: clip(t.message.replace(/\s+/g, " "), 60),
    detailSubtitle: `${t.email ?? "Unknown tester"} · ${fmtDate(t.createdAt)}`,
  }));
}

const TICKET_COLS: Column[] = [
  { key: "ticket", header: "Ticket", sortable: true, className: "w-[52%]" },
  { key: "type", header: "Type", sortable: true, hideBelow: "sm" },
  { key: "state", header: "State", sortable: true },
  { key: "replies", header: "Replies", numeric: true, sortable: true, hideBelow: "md" },
  { key: "last", header: "Last activity", numeric: true, sortable: true, hideBelow: "md" },
];

export default function FeedbackView({ data, now }: { data: FeedbackData; now: number }) {
  const { tickets } = data;
  const live = tickets.filter((t) => !CLOSED_STATUSES.has(t.status));
  const closed = tickets.filter((t) => CLOSED_STATUSES.has(t.status));
  const waiting = live
    .filter((t) => t.waitingSince)
    .sort((a, b) => Date.parse(a.waitingSince!) - Date.parse(b.waitingSince!));
  const neverAnswered = live.filter((t) => !t.messages.some((m) => m.sender === "team")).length;

  // New this week vs the week before (rolling 7 days, ticket created_at).
  const newThisWeek = tickets.filter((t) => now - Date.parse(t.createdAt) < 7 * DAY).length;
  const newPrevWeek = tickets.filter((t) => {
    const age = now - Date.parse(t.createdAt);
    return age >= 7 * DAY && age < 14 * DAY;
  }).length;
  const newBugs = tickets.filter((t) => t.type === "bug" && now - Date.parse(t.createdAt) < 7 * DAY).length;

  const staleBugs = live.filter((t) => t.type === "bug" && t.status === "open" && now - Date.parse(t.createdAt) > 7 * DAY);
  const topConnector = data.connectorDemand[0] ?? null;

  // ── Do this ────────────────────────────────────────────────────────────────
  const oldestWait = waiting[0] ? days(now - Date.parse(waiting[0].waitingSince!)) : 0;
  const actions: Action[] = doThis(
    waiting.length > 0 && {
      id: "waiting",
      tone: oldestWait >= 2 ? "bad" : "warn",
      text: waiting.length === 1 ? `Reply to ${who(waiting[0].email)}: waiting on you` : `Reply to ${waiting.length} testers waiting on you`,
      metric: oldestWait > 0 ? `oldest ${oldestWait}d` : `${waiting.length} waiting`,
      href: "#tickets",
      // Hidden people's tickets are already dropped; team and test inboxes are left out here.
      draft: emailDraft("feedback-reply", waiting.map((t) => ({ name: null, email: t.email, internal: !t.email || isTeamOrTest(t.email) }))),
    },
    staleBugs.length > 0 && {
      id: "stale-bugs",
      tone: "warn",
      text: `Triage or close ${count(staleBugs.length, "bug")} older than a week`,
      metric: `${staleBugs.length} open`,
      href: "#tickets",
    },
    !!topConnector && topConnector.wants >= 5 && {
      id: "connector",
      tone: "good",
      text: `${topConnector.label} is the most wanted connector`,
      metric: `${topConnector.wants} ♥`,
      href: "#wishlist",
    },
  );

  const connectorItems = data.connectorDemand.map((d) => ({ key: d.label, label: d.label, value: d.wants }));
  const reminderItems = data.reminderDemand.map((d) => ({ key: d.label, label: d.label, value: d.wants }));
  const weekBase = Math.max(newThisWeek, newPrevWeek);

  return (
    <>
      {data.errors.length > 0 && (
        <Notice tone="warn" more={data.errors.slice(1).map((m) => <p key={m}>{m}</p>)}>
          Couldn&apos;t read part of the app database: {data.errors[0]}
          {data.errors.length > 1 && ` (+${data.errors.length - 1} more)`}
        </Notice>
      )}

      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="Waiting on us"
              value={waiting.length}
              info="Open tickets where the tester has the last word: no team reply yet, or they wrote back after ours."
              foot={waiting.length ? `oldest ${oldestWait}d` : "everyone has an answer"}
              attention={waiting.length > 0}
              href={waiting.length ? "#tickets" : undefined}
            />
            <KpiTile
              label="Open tickets"
              value={live.length}
              info="Every ticket not resolved, won't-fix or duplicate (open, triaged and in progress)."
              foot={neverAnswered ? `${neverAnswered} never answered` : `${tickets.length} all time`}
            />
            <KpiTile
              label="New this week"
              value={newThisWeek}
              info="Tickets sent in the last 7 days, compared with the 7 days before."
              delta={{ value: newThisWeek - newPrevWeek, good: "neutral", base: weekBase, vs: "vs prev 7d" }}
              foot={newBugs ? `${count(newBugs, "bug")}` : undefined}
            />
            <KpiTile
              label="Most wanted"
              value={topConnector ? topConnector.label : "—"}
              info="The listed connector with the most hearts on the app's connector wishlist."
              foot={topConnector ? `${count(topConnector.wants, "heart")} · ${data.counts.connectorHearts} total` : "no hearts yet"}
              href={topConnector ? "#wishlist" : undefined}
            />
          </KpiRow>
        }
        actions={<ActionList items={actions} empty="Nothing needs you: no tester waiting, no old open bugs" />}
      />

      <Stack>
        <Section
          id="tickets"
          title="Tickets"
          info="Waiting first (longest wait on top), then open, newest first. Open a row for the full message and thread."
          aside={`${waiting.length} waiting · ${live.length} open`}
          flush
        >
          <DataTable
            columns={TICKET_COLS}
            rows={ticketRows(live, now)}
            defaultSort={{ key: "state", dir: "asc" }}
            limit={15}
            empty={tickets.length ? "No open tickets: everything is resolved" : "No feedback sent yet"}
            caption="Open feedback tickets"
          />
        </Section>

        <div id="wishlist" className="scroll-mt-16">
          <Grid>
            <Section
              title="Connector wishlist"
              info="Hearts on listed connectors in the app. Requests for unlisted ones are under Details."
              aside={count(data.counts.connectorHearts, "heart")}
            >
              <BarList items={connectorItems} limit={6} empty="No hearts yet" />
            </Section>
            <Section
              title="Reminder wishlist"
              info="Votes on reminder types in the app. Free-text ideas are under Details."
              aside={count(data.counts.reminderVotes, "vote")}
            >
              <BarList items={reminderItems} limit={6} empty="No votes yet" />
            </Section>
          </Grid>
        </div>

        <Details label="Details" hint={`${count(data.connectorRequests.length, "request")} · ${count(data.reminderIdeas.length, "idea")} · ${closed.length} closed`}>
          <Stack>
            <Grid>
              <div className="min-w-0">
                <h3 className="mb-2 text-[13px] font-medium text-ui-fg-2">Connectors asked for (not listed)</h3>
                {data.connectorRequests.length === 0 ? (
                  <EmptyState compact title="No requests yet" />
                ) : (
                  <ul className="divide-y divide-ui-line">
                    {data.connectorRequests.map((r, i) => (
                      <li key={`${r.label}-${i}`} className="py-2">
                        <div className="flex items-baseline justify-between gap-3 text-[13px]">
                          <span className="font-medium text-ui-fg">{r.label}</span>
                          <span className="ui-num shrink-0 text-[12px] text-ui-muted">{fmtDate(r.createdAt)}</span>
                        </div>
                        {r.reason && <p className="mt-0.5 text-[13px] text-ui-fg-2">{r.reason}</p>}
                        {r.email && <p className="truncate text-[12px] text-ui-muted">{r.email}</p>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="min-w-0">
                <h3 className="mb-2 text-[13px] font-medium text-ui-fg-2">How they want to be reminded</h3>
                {data.reminderIdeas.length === 0 ? (
                  <EmptyState compact title="No ideas yet" />
                ) : (
                  <ul className="divide-y divide-ui-line">
                    {data.reminderIdeas.map((r, i) => (
                      <li key={`${r.label}-${i}`} className="py-2">
                        <p className="text-[13px] text-ui-fg">{r.label}</p>
                        <div className="flex items-baseline justify-between gap-3 text-[12px] text-ui-muted">
                          <span className="truncate">{r.email ?? ""}</span>
                          <span className="ui-num shrink-0">{fmtDate(r.createdAt)}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Grid>
            <div className="-mx-4 min-w-0 sm:-mx-5">
              <h3 className="mb-1 px-4 text-[13px] font-medium text-ui-fg-2 sm:px-5">Closed tickets</h3>
              <DataTable
                columns={TICKET_COLS}
                rows={ticketRows(closed, now)}
                defaultSort={{ key: "last", dir: "desc" }}
                limit={10}
                empty="Nothing closed yet"
                caption="Closed feedback tickets"
              />
            </div>
          </Stack>
        </Details>
      </Stack>
    </>
  );
}
