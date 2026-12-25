import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { fetchAll } from "@/lib/fetchAll";

// Server-only: who must not get marketing email (site table email_optouts,
// supabase/migrations/2026-12-25-email-safety.sql).

export type OptOutReason = "unsubscribed" | "complained" | "bounced" | "manual";
export type OptOut = { email: string; reason: OptOutReason; at: string };

/** Everyone opted out, newest first. null = couldn't read: callers must NOT send. */
export async function loadOptOuts(): Promise<OptOut[] | null> {
  if (!supabaseAdmin) return null;
  const db = supabaseAdmin;
  let failed = false;
  const rows = await fetchAll<{ email: string; reason: OptOutReason; created_at: string }>(async (from, to) => {
    const r = await db.from("email_optouts").select("email, reason, created_at").order("created_at", { ascending: false }).order("email").range(from, to);
    if (r.error) failed = true;
    return r;
  }, "email_optouts");
  return failed ? null : rows.map((r) => ({ email: r.email, reason: r.reason, at: r.created_at }));
}

/** Opt an address out. The first reason stays, except that a spam report replaces it. */
export async function optOut(email: string, reason: OptOutReason): Promise<boolean> {
  if (!supabaseAdmin) return false;
  const { error } = await supabaseAdmin
    .from("email_optouts")
    .upsert({ email: email.trim().toLowerCase(), reason }, { onConflict: "email", ignoreDuplicates: reason !== "complained" });
  if (error) console.error("email opt-out failed:", error.message);
  return !error;
}

/** Undo, only for someone who unsubscribed themselves. */
export async function undoUnsubscribe(email: string): Promise<boolean> {
  if (!supabaseAdmin) return false;
  const { error } = await supabaseAdmin.from("email_optouts").delete().eq("email", email).eq("reason", "unsubscribed");
  if (error) console.error("email opt-out undo failed:", error.message);
  return !error;
}
