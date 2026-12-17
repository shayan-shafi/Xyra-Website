// How far someone got setting an AI up after connecting it. The app keeps dates
// on the account (user_metadata.ai_setup_<app>, xyrav2 web/src/lib/autoSave.ts,
// from 2026-12-16): pressed "bring over what it knows", opened the rule's page,
// said the rule is saved. No site can see another's settings, so agent_events
// says what really came in. Pure: tests/adminAiSetup.test.mjs.

export const AI_SETUP_SINCE = "2026-12-16";

export type AgentWrite = { created_at: string; agent_name: string | null; import_id: string | null };
export type AiSetup = {
  /** An import landed (agent_events), or they pressed the button. */
  broughtOver: boolean;
  openedRule: boolean;
  saidSaved: boolean;
  /** The AI they set up saved something, outside an import, after they said so. */
  savedSince: boolean;
  apps: string[];
};

const KEY = /^ai_setup_(claude|chatgpt|gemini|perplexity|grok|muse)$/;

export function aiSetupOf(meta: Record<string, unknown> | null | undefined, writes: AgentWrite[]): AiSetup {
  const out: AiSetup = { broughtOver: writes.some((w) => !!w.import_id), openedRule: false, saidSaved: false, savedSince: false, apps: [] };
  for (const [k, raw] of Object.entries(meta ?? {})) {
    const app = KEY.exec(k)?.[1];
    if (!app || !raw || typeof raw !== "object") continue;
    const v = raw as Record<string, unknown>;
    if (typeof v.import === "string") out.broughtOver = true;
    const done = typeof v.done === "string" ? Date.parse(v.done) : NaN;
    if (typeof v.opened === "string" || !Number.isNaN(done)) out.openedRule = true;
    if (Number.isNaN(done)) continue;
    out.saidSaved = true;
    out.apps.push(app);
    if (writes.some((w) => !w.import_id && (w.agent_name ?? "").toLowerCase().includes(app) && Date.parse(w.created_at) > done)) out.savedSince = true;
  }
  return out;
}
