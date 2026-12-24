import { supabase } from "@/lib/supabase";
import { NextResponse } from "next/server";
import { isPhoneUserAgent } from "@/lib/handoff";
import { inAppFromUserAgent } from "@/lib/classifySource";
import { appCors } from "@/lib/appCors";

// Always return 204 on success/expected failure so sendBeacon doesn't retry
// and the browser never sees a noisy response. Only real server errors return 5xx.

const ALLOWED_EVENTS = new Set([
  "pageview",
  "cta_click",
  "section_view",
  "scroll_depth",
  // engaged time + outbound links (src/lib/engagement.ts, 2026-12)
  "page_engaged",
  "outbound_click",
  "waitlist_view",
  "waitlist_email_submit",
  "waitlist_email_success",
  "waitlist_email_duplicate",
  "waitlist_survey_submit",
  "waitlist_survey_skip",
  "waitlist_done_view",
  "ref_link_visit",
  // /apply (were sent but dropped until 2026-11-14)
  "alpha_apply_start",
  "alpha_apply_step",
  "alpha_apply_submit",
  "alpha_apply_success",
  "alpha_apply_error",
  "alpha_apply_invalid_email",
  // the bouncer
  "bouncer_view",
  "bouncer_open",
  "bouncer_message_sent",
  "bouncer_granted",
  // "send it to my laptop" (handoff_link_open is written by the server, /l/<token>)
  "handoff_open",
  "handoff_submit",
  "handoff_success",
  "handoff_error",
  "handoff_skip",
  "handoff_fix_email",
  "handoff_typo_fix",
  // xyra.dev/invite/<CODE> (2026-12-02): a visit (metadata.code, qr = came from a flyer QR) and the laptop's Join tap
  "invite_view",
  "invite_join_click",
  // app.xyra.dev/create-account (2026-12-13; the app's lib/signupEvents.ts):
  // the page opened · an already-signed-in visitor sent on to their brain ·
  // first typing · google/github/email pressed · refused (metadata.code) ·
  // account made · pressed "sign in" instead
  "signup_view",
  "signup_existing",
  "signup_start",
  "signup_method",
  "signup_error",
  "signup_success",
  "signup_to_sign_in",
  // app.xyra.dev/start, a new account on a phone (2026-12-22), each with { ai }
  "quiz_step",
  "phone_call_open",
  "phone_brain_send",
  "phone_ai_pick",
  "phone_ai_open",
  "phone_ai_connected",
  "phone_import_open",
  "phone_memories_landed",
  "phone_email_sent",
]);

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const MAX_PATH = 512;
const MAX_REFERRER = 512;
const MAX_UTM = 128;
const MAX_EVENT = 64;
const MAX_METADATA_KEYS = 16;
const MAX_METADATA_VALUE = 256;
const MAX_BODY_BYTES = 16 * 1024; // a batch of up to MAX_BATCH small events
const MAX_BATCH = 20;
const MAX_ENGAGED_MS = 30 * 60 * 1000;

function clipString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function sanitizeMetadata(raw: unknown): Record<string, string | number | boolean | null> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, string | number | boolean | null> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (count >= MAX_METADATA_KEYS) break;
    if (typeof k !== "string" || k.length === 0 || k.length > 64) continue;
    if (v === null) {
      out[k] = null;
    } else if (typeof v === "boolean" || typeof v === "number") {
      out[k] = v;
    } else if (typeof v === "string") {
      out[k] = v.slice(0, MAX_METADATA_VALUE);
    } else {
      continue;
    }
    count += 1;
  }
  return Object.keys(out).length > 0 ? out : null;
}

function toRow(item: unknown, device: string, inapp: string | null) {
  if (!item || typeof item !== "object") return null;
  const b = item as Record<string, unknown>;

  const visitor_id = typeof b.visitor_id === "string" ? b.visitor_id : "";
  const session_id = typeof b.session_id === "string" ? b.session_id : "";
  const event_name = clipString(b.event_name, MAX_EVENT);

  if (!UUID_RE.test(visitor_id) || !UUID_RE.test(session_id)) return null;
  if (!event_name || !ALLOWED_EVENTS.has(event_name)) return null;

  const metadata: Record<string, string | number | boolean | null> = {
    ...(sanitizeMetadata(b.metadata) ?? {}),
    // phone | desktop from the request's user agent (sendBeacon carries it), so
    // the funnel can split the phone path from the laptop path (2026-11-15).
    device,
  };
  if (inapp) metadata.inapp = inapp;
  if (event_name === "page_engaged") {
    const ms = typeof metadata.ms === "number" && Number.isFinite(metadata.ms) ? Math.round(metadata.ms) : -1;
    if (ms <= 0 || ms > MAX_ENGAGED_MS) return null;
    metadata.ms = ms;
  }

  return {
    visitor_id,
    session_id,
    event_name,
    path: clipString(b.path, MAX_PATH),
    referrer: clipString(b.referrer, MAX_REFERRER),
    utm_source: clipString(b.utm_source, MAX_UTM),
    utm_medium: clipString(b.utm_medium, MAX_UTM),
    utm_campaign: clipString(b.utm_campaign, MAX_UTM),
    utm_content: clipString(b.utm_content, MAX_UTM),
    metadata,
  };
}

// The app's sign-up page posts here cross-origin (app.xyra.dev): answer its
// preflight and let it read the 204.
export async function OPTIONS(request: Request) {
  return new NextResponse(null, { status: 204, headers: appCors(request) });
}

export async function POST(request: Request) {
  const res = await collect(request);
  for (const [k, v] of Object.entries(appCors(request))) res.headers.set(k, v);
  return res;
}

async function collect(request: Request): Promise<NextResponse> {
  try {
    if (!supabase) {
      // Service not configured — silently accept so the client doesn't spam logs.
      return new NextResponse(null, { status: 204 });
    }

    const contentLength = request.headers.get("content-length");
    if (contentLength && parseInt(contentLength, 10) > MAX_BODY_BYTES) {
      return new NextResponse(null, { status: 204 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return new NextResponse(null, { status: 204 });
    }

    if (!body || typeof body !== "object") {
      return new NextResponse(null, { status: 204 });
    }

    // One event, or { batch: [event, …] } from the engaged-time queue.
    const raw = body as Record<string, unknown>;
    const items = Array.isArray(raw.batch) ? (raw.batch as unknown[]).slice(0, MAX_BATCH) : [raw];
    const ua = request.headers.get("user-agent");
    const device = isPhoneUserAgent(ua) ? "phone" : "desktop";
    // In-app browser (Instagram, TikTok, X…): the fallback source signal when
    // those apps send no referrer. Only the app's name is kept, never the UA.
    const inapp = inAppFromUserAgent(ua);
    const rows = items.map((item) => toRow(item, device, inapp)).filter((r): r is NonNullable<typeof r> => r !== null);
    if (rows.length === 0) return new NextResponse(null, { status: 204 });

    const { error } = await supabase.from("analytics_events").insert(rows);

    if (error) {
      // Log but don't surface to the client — keeps sendBeacon clean.
      console.error("analytics insert error:", error.message);
    }

    return new NextResponse(null, { status: 204 });
  } catch (err) {
    console.error("analytics route error:", err);
    return new NextResponse(null, { status: 204 });
  }
}
