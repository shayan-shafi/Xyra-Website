// Reads a friend's invite code from the XYRA APP's database (a different
// Supabase project from this site's): whose code it is, first name only, and
// whether it still has room. Calls the app's public invite_lookup() RPC with
// the app's anon key, which is public by design (it ships in the app too).

const APP_URL = process.env.APP_SUPABASE_URL || "https://naklqxesofjyhnehgizl.supabase.co";
const APP_ANON_KEY = process.env.APP_SUPABASE_ANON_KEY ||
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5ha2xxeGVzb2ZqeWhuZWhnaXpsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY1NDc5MDEsImV4cCI6MjA4MjEyMzkwMX0.RIiWqE4H3e7zNgdpMSjZi--CoFgjai9yccrHI-rPAOA";

export const APP_ORIGIN = "https://app.xyra.dev";

export interface InviteInfo {
  firstName: string;
  open: boolean;
  /** Free days; personal invites are always 7. */
  days?: number;
  /** An org's promo code (ACM SIGCHI, ...): firstName is its label, as written. */
  org?: boolean;
  /** A club's code (ACM SIGCHI, Agentic AI UIUC, ...): the page welcomes its members. */
  club?: boolean;
  /** A partner's handout (QUWA from QUWA Labs, 2026-12-02): the page thanks the partner, never welcomes its "members". */
  sponsor?: boolean;
  /** Extra free memories the code gives (friend invites and org codes). */
  bonus?: number;
}

export function cleanInviteCode(raw: string): string | null {
  const c = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  return /^[A-Z0-9]{4,16}$/.test(c) ? c : null;
}

/** null when no such code (or the app database can't be reached). */
export async function lookupInvite(code: string): Promise<InviteInfo | null> {
  try {
    const res = await fetch(`${APP_URL}/rest/v1/rpc/invite_lookup`, {
      method: "POST",
      headers: { apikey: APP_ANON_KEY, Authorization: `Bearer ${APP_ANON_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ p_code: code }),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const v = (await res.json()) as { first_name?: string; open?: boolean; org?: boolean; club?: boolean; sponsor?: boolean; bonus?: number } | null;
    if (!v || typeof v !== "object") return null;
    const name = String(v.first_name ?? "").trim();
    return v.org
      ? { firstName: name, open: v.open !== false, org: true, club: v.club === true, sponsor: v.sponsor === true, bonus: Number(v.bonus) || 50 }
      // A friend's link: invite_lookup says bonus 100 since refer a friend (2026-12-03); an older db said nothing (50).
      : { firstName: name.toLowerCase(), open: v.open !== false, bonus: Number(v.bonus) || 50 };
  } catch {
    return null;
  }
}
