import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isMissingTableError } from "@/lib/hiddenPeople";

// Server-only: which video each code was made for. SITE table
// admin_promo_code_notes (supabase/migrations/2026-12-03-admin-promo-code-notes.sql).
// The app's promo_codes.label can't hold it: the label is shown to the person
// who uses the code. Until the migration runs, reads come back empty
// (ready: false) and saving a note is skipped with a warning; codes are still made.

export const NOTES_TABLE = "admin_promo_code_notes";
export const NOTES_SETUP = "run supabase/migrations/2026-12-03-admin-promo-code-notes.sql in the site Supabase project";

export type CodeNote = { slug: string | null; title: string | null };

export async function loadCodeNotes(): Promise<{ notes: Map<string, CodeNote>; ready: boolean }> {
  const notes = new Map<string, CodeNote>();
  if (!supabaseAdmin) return { notes, ready: false };
  try {
    const { data, error } = await supabaseAdmin.from(NOTES_TABLE).select("code, video_slug, title").range(0, 9999);
    if (error) {
      console.warn(isMissingTableError(error) ? `admin: ${NOTES_TABLE} doesn't exist yet (${NOTES_SETUP})` : `admin/${NOTES_TABLE}: ${error.message}`);
      return { notes, ready: false };
    }
    for (const r of data ?? []) notes.set(String(r.code), { slug: (r.video_slug as string | null) ?? null, title: (r.title as string | null) ?? null });
    return { notes, ready: true };
  } catch (e) {
    console.warn(`admin/${NOTES_TABLE}:`, e);
    return { notes, ready: false };
  }
}

/** null = saved; otherwise one line on why not. */
export async function saveCodeNote(code: string, note: CodeNote): Promise<string | null> {
  if (!note.slug && !note.title) return null;
  if (!supabaseAdmin) return "The video note wasn't saved: the site database isn't connected.";
  const { error } = await supabaseAdmin.from(NOTES_TABLE).upsert({ code, video_slug: note.slug, title: note.title }, { onConflict: "code" });
  if (!error) return null;
  return isMissingTableError(error) ? `The video note wasn't saved: ${NOTES_SETUP}.` : `The video note wasn't saved: ${error.message}`;
}
