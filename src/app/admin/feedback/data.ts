import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { dropHidden } from "@/lib/teamAccounts";
import { loadHiddenPeople } from "@/lib/hiddenPeople";

// Data layer for the admin Feedback dashboard. Reads from the XYRA APP Supabase
// project (service role) — in-app feedback tickets + the connector/reminder
// wishlists we collect while those features are pre-launch. Read-only.

export type TicketStatus = "open" | "triaged" | "in_progress" | "resolved" | "wontfix" | "duplicate";

/** Statuses that mean "done with": not counted as open, never "waiting on us". */
export const CLOSED_STATUSES: ReadonlySet<string> = new Set(["resolved", "wontfix", "duplicate"]);

export interface ThreadMessage {
  sender: "user" | "team";
  body: string;
  at: string;
}

export interface FeedbackTicket {
  id: string;
  type: "bug" | "idea" | "other";
  status: TicketStatus;
  message: string;
  dashboardTitle: string | null;
  dashboardType: string | null;
  appVersion: string | null;
  email: string | null;
  createdAt: string;
  replyCount: number;
  lastSender: "user" | "team" | null;
  /** Thread after the original message, oldest first. */
  messages: ThreadMessage[];
  /** Last time anyone wrote on the ticket (the ticket itself counts). */
  lastActivityAt: string;
  /**
   * When the tester started waiting on us: the first tester message after the
   * team's last reply, or the ticket itself when the team never replied.
   * null = the team spoke last (or the ticket is closed).
   */
  waitingSince: string | null;
}

export interface DemandRow {
  label: string;
  wants: number;
}

export interface CustomRequestRow {
  label: string;
  reason: string | null;
  email: string | null;
  createdAt: string;
}

export interface IdeaRow {
  label: string;
  email: string | null;
  createdAt: string;
}

export interface FeedbackData {
  counts: {
    openTickets: number;
    totalTickets: number;
    connectorHearts: number;
    reminderVotes: number;
    ideas: number;
  };
  tickets: FeedbackTicket[];
  connectorDemand: DemandRow[];
  connectorRequests: CustomRequestRow[];
  reminderDemand: DemandRow[];
  reminderIdeas: IdeaRow[];
  /** Queries that failed (shown as a one-line notice; the rest still renders). */
  errors: string[];
}

// Map of reminder capability key → friendly label (mirrors the app's Reminders
// page). Falls back to the raw key for anything we don't recognize.
const REMINDER_TYPE_LABELS: Record<string, string> = {
  voice_remind: 'Say "remind me to…"',
  auto_dated: "Auto-remind dated items",
  daily_nudge: "Daily nudges",
  conversational: "Conversational pokes",
};

/** Best-effort user_id → email map via the auth admin API (small user base: one page). */
async function buildEmailMap(): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!supabaseAppAdmin) return map;
  try {
    const { data } = await supabaseAppAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    for (const u of data?.users ?? []) {
      if (u.email) map.set(u.id, u.email);
    }
  } catch {
    // Non-fatal — the dashboard just shows truncated ids instead of emails.
  }
  return map;
}

type MessageRow = { feedback_id: string; sender: "user" | "team"; body: string | null; created_at: string };

/**
 * Every thread message, oldest first. Paged: PostgREST caps a response at the
 * project's max-rows (usually 1000), and an ascending capped read would drop
 * the NEWEST replies, which is exactly what "waiting on us" depends on.
 */
async function fetchMessages(
  db: NonNullable<typeof supabaseAppAdmin>,
): Promise<{ data: MessageRow[]; error: { message: string } | null }> {
  const PAGE = 1000;
  const all: MessageRow[] = [];
  for (let from = 0; from < 20_000; from += PAGE) {
    const { data, error } = await db
      .from("feedback_messages")
      .select("feedback_id, sender, body, created_at")
      .order("created_at", { ascending: true })
      .range(from, from + PAGE - 1);
    if (error) return { data: all, error };
    all.push(...((data ?? []) as MessageRow[]));
    if ((data ?? []).length < PAGE) break;
  }
  return { data: all, error: null };
}

export async function fetchFeedbackData(): Promise<FeedbackData | null> {
  if (!supabaseAppAdmin) return null;
  const db = supabaseAppAdmin;

  const [
    emailMap,
    hidden,
    { data: allFeedbackRows, error: feedbackErr },
    { data: messageRows, error: messageErr },
    { data: allConnectorRows, error: connectorErr },
    { data: allReminderRows, error: reminderErr },
  ] = await Promise.all([
    buildEmailMap(),
    loadHiddenPeople(),
    db
      .from("feedback")
      .select("id, user_id, type, status, message, dashboard_title, dashboard_type, app_version, created_at")
      .order("created_at", { ascending: false })
      .limit(2000),
    fetchMessages(db),
    db
      .from("connector_wishlist")
      .select("user_id, connector, is_custom, reason, created_at")
      .order("created_at", { ascending: false })
      .limit(5000),
    db
      .from("reminder_wishlist")
      .select("user_id, kind, label, created_at")
      .order("created_at", { ascending: false })
      .limit(5000),
  ]);

  const emailOf = (userId: string): string | null =>
    emailMap.get(userId) ?? (userId ? `${userId.slice(0, 8)}…` : null);

  // Hidden people's tickets and wishlist votes are in no count or list here
  // (matched by user id, or by their account's email).
  const notHidden = <T extends { user_id: string }>(rows: T[] | null): T[] =>
    dropHidden(rows ?? [], hidden, (r) => ({ userId: r.user_id, email: emailMap.get(r.user_id) ?? null }));
  const feedbackRows = notHidden(allFeedbackRows);
  const connectorRows = notHidden(allConnectorRows);
  const reminderRows = notHidden(allReminderRows);

  // Threads per ticket (rows arrive oldest first).
  const threads = new Map<string, ThreadMessage[]>();
  for (const m of messageRows ?? []) {
    const list = threads.get(m.feedback_id) ?? [];
    list.push({ sender: m.sender, body: m.body ?? "", at: m.created_at });
    threads.set(m.feedback_id, list);
  }

  const tickets: FeedbackTicket[] = (feedbackRows ?? []).map((f) => {
    const messages = threads.get(f.id) ?? [];
    const last = messages[messages.length - 1];
    // Waiting = the tester has the last word. Walk back to the team's last
    // reply; the tester's first message after it is when the wait began.
    let waitingSince: string | null = null;
    if (!CLOSED_STATUSES.has(f.status) && (!last || last.sender === "user")) {
      waitingSince = f.created_at;
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].sender === "team") break;
        waitingSince = messages[i].at;
      }
    }
    return {
      id: f.id,
      type: f.type,
      status: f.status,
      message: f.message,
      dashboardTitle: f.dashboard_title,
      dashboardType: f.dashboard_type,
      appVersion: f.app_version,
      email: emailOf(f.user_id),
      createdAt: f.created_at,
      replyCount: messages.length,
      lastSender: last?.sender ?? null,
      messages,
      lastActivityAt: last?.at ?? f.created_at,
      waitingSince,
    };
  });

  // Connector demand (hearts on listed connectors) + custom requests.
  const connectorWants = new Map<string, number>();
  const connectorRequests: CustomRequestRow[] = [];
  let connectorHearts = 0;
  for (const r of connectorRows ?? []) {
    if (r.is_custom) {
      connectorRequests.push({
        label: r.connector,
        reason: r.reason,
        email: emailOf(r.user_id),
        createdAt: r.created_at,
      });
    } else {
      connectorHearts += 1;
      connectorWants.set(r.connector, (connectorWants.get(r.connector) ?? 0) + 1);
    }
  }

  // Reminder demand (type hearts) + free-text ideas.
  const reminderWants = new Map<string, number>();
  const reminderIdeas: IdeaRow[] = [];
  let reminderVotes = 0;
  for (const r of reminderRows ?? []) {
    if (r.kind === "idea") {
      reminderIdeas.push({ label: r.label, email: emailOf(r.user_id), createdAt: r.created_at });
    } else {
      reminderVotes += 1;
      const label = REMINDER_TYPE_LABELS[r.label] ?? r.label;
      reminderWants.set(label, (reminderWants.get(label) ?? 0) + 1);
    }
  }

  const toDemand = (m: Map<string, number>): DemandRow[] =>
    Array.from(m.entries())
      .map(([label, wants]) => ({ label, wants }))
      .sort((a, b) => b.wants - a.wants);

  return {
    counts: {
      openTickets: tickets.filter((t) => !CLOSED_STATUSES.has(t.status)).length,
      totalTickets: tickets.length,
      connectorHearts,
      reminderVotes,
      ideas: reminderIdeas.length + connectorRequests.length,
    },
    tickets,
    connectorDemand: toDemand(connectorWants),
    connectorRequests,
    reminderDemand: toDemand(reminderWants),
    reminderIdeas,
    errors: [
      feedbackErr && `Tickets: ${feedbackErr.message}`,
      messageErr && `Replies: ${messageErr.message}`,
      connectorErr && `Connector wishlist: ${connectorErr.message}`,
      reminderErr && `Reminder wishlist: ${reminderErr.message}`,
    ].filter((e): e is string => !!e),
  };
}
