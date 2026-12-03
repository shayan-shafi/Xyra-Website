import { supabaseAppAdmin } from "@/lib/supabaseAppAdmin";
import { fetchAll } from "@/lib/fetchAll";
import { isMissingRelation, type ActivationRow } from "./metrics";

// Post-signup activation, shared by Analytics and Funnel.
//
// 1. user_activation_v1: a service-role view in the APP Supabase project, one
//    row per account (tour outcome, first action, first AI connected, came back
//    D1/D7…). Its migration may not be applied yet: fetchActivationView()
//    returns null when the view (or a column) doesn't exist, and every caller
//    degrades to the older signals below. Never throws.
// 2. agent_tokens: the older "AI connected" signal (first MCP token that isn't
//    the phone widget). Used when the view isn't live, and for any account the
//    view doesn't list.

export type { ActivationRow } from "./metrics";

const VIEW = "user_activation_v1";
const COLUMNS = [
  "user_id",
  "signup_at",
  "first_action_at",
  "first_ai_connected_at",
  "last_seen_at",
  "signup_method",
  "platform",
  "via_handoff",
  "tour_outcome",
  "tour_last_step",
  "first_action_kind",
  "first_action_source",
  "first_ai_connected_app",
  "activated",
  "returned_d1",
  "returned_d7",
  "invited_by",
  "time_to_first_action_s",
  "boards_7d",
  "memories_7d",
  "active_days_7d",
].join(",");

const PAGE = 1000;

/** Every row of user_activation_v1, by user id. Null when the app isn't connected or the view isn't live yet. */
export async function fetchActivationView(): Promise<Map<string, ActivationRow> | null> {
  const app = supabaseAppAdmin;
  if (!app) return null;
  const out = new Map<string, ActivationRow>();
  for (let from = 0; ; from += PAGE) {
    let res: { data: unknown[] | null; error: { message: string; code?: string } | null };
    try {
      res = (await app.from(VIEW).select(COLUMNS).order("user_id", { ascending: true }).range(from, from + PAGE - 1)) as typeof res;
    } catch (e) {
      console.error(`admin/${VIEW}:`, e instanceof Error ? e.message : String(e));
      return null;
    }
    if (res.error) {
      // Not applied yet (or a renamed column): quietly fall back. Anything else is logged.
      if (!isMissingRelation(res.error)) console.error(`admin/${VIEW}:`, res.error.message);
      return null;
    }
    const rows = (res.data ?? []) as ActivationRow[];
    for (const r of rows) if (r && typeof r.user_id === "string") out.set(r.user_id, r);
    if (rows.length < PAGE) break;
  }
  return out;
}

// Agent tokens that aren't an AI (the phone widget uses the same table).
const NOT_AN_AI = new Set(["iphone widget"]);

/** First AI connection per user from agent_tokens (the pre-view signal). Empty when the app isn't connected. */
export async function fetchAiConnectedFromTokens(): Promise<Map<string, string>> {
  const app = supabaseAppAdmin;
  const m = new Map<string, string>();
  if (!app) return m;
  const tokens = await fetchAll<{ user_id: string; name: string | null; created_at: string }>(
    (from, to) => app.from("agent_tokens").select("user_id, name, created_at").order("created_at", { ascending: true }).order("user_id", { ascending: true }).range(from, to),
    "activation/agent_tokens",
  );
  for (const t of tokens) {
    if (NOT_AN_AI.has((t.name ?? "").trim().toLowerCase())) continue;
    const prev = m.get(t.user_id);
    if (!prev || t.created_at < prev) m.set(t.user_id, t.created_at);
  }
  return m;
}

export type Activation = {
  /** The view's rows, or null while it isn't live. */
  view: Map<string, ActivationRow> | null;
  /** First AI connection per user: the view's first_ai_connected_at, else agent_tokens. */
  aiAt: Map<string, string>;
};

/** Both signals in one call (tokens are always read: the view may not list every account). */
export async function fetchActivation(): Promise<Activation> {
  const [view, tokens] = await Promise.all([fetchActivationView(), fetchAiConnectedFromTokens()]);
  const aiAt = new Map(tokens);
  if (view) {
    // The view is the app's own definition: it wins for every account it lists.
    view.forEach((r, id) => {
      if (r.first_ai_connected_at) aiAt.set(id, r.first_ai_connected_at);
      else aiAt.delete(id);
    });
  }
  return { view, aiAt };
}
