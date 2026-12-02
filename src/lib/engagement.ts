// On-site behaviour beyond pageviews (2026-12):
//   page_engaged   visible-tab time on one page, in ms. Sent in batches when the
//                  tab is hidden or the page unloads; a page can produce several
//                  (one per visible stretch) and the admin sums them per page.
//   outbound_click a click on a link to another site: its host and path only.
// Bounce is computed at read time (one pageview in the session and under 10 s
// engaged), so nothing extra is sent for it. No PII, no mouse tracking.

import { flushQueue, queueEvent, track } from "@/lib/analytics";

const MIN_MS = 500; // shorter stretches are noise (tab flicks)
const MAX_SEGMENT_MS = 30 * 60 * 1000; // a tab left open overnight is not 8 h of reading

let currentPath: string | null = null;
let visibleSince: number | null = null;
let pending = 0;
let started = false;

function isVisible(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "visible";
}

function settle(now: number): void {
  if (visibleSince !== null) {
    pending += Math.min(now - visibleSince, MAX_SEGMENT_MS);
    visibleSince = isVisible() ? now : null;
  }
}

/** Queue what has accumulated for the current page. */
function emit(): void {
  if (!currentPath) return;
  settle(Date.now());
  const ms = Math.round(pending);
  pending = 0;
  if (ms >= MIN_MS) queueEvent("page_engaged", { ms }, currentPath);
}

/** Call on every route change (and once on mount) with the new path. */
export function engagementPageChange(path: string): void {
  if (currentPath && currentPath !== path) emit();
  if (currentPath !== path) {
    currentPath = path;
    pending = 0;
    visibleSince = isVisible() ? Date.now() : null;
  }
}

function onVisibility(): void {
  if (isVisible()) {
    visibleSince = Date.now();
  } else {
    emit();
    flushQueue();
  }
}

function onPageHide(): void {
  emit();
  flushQueue();
}

function isOwnHost(host: string): boolean {
  return host === window.location.hostname || host === "xyra.dev" || host.endsWith(".xyra.dev");
}

function onClick(e: MouseEvent): void {
  const target = e.target as Element | null;
  const a = target?.closest?.("a[href]") as HTMLAnchorElement | null;
  if (!a) return;
  let url: URL;
  try {
    url = new URL(a.href, window.location.href);
  } catch {
    return;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return; // mailto:, tel: …
  if (isOwnHost(url.hostname)) return; // app.xyra.dev buttons are cta_click already
  track("outbound_click", { host: url.hostname.slice(0, 128), href_path: url.pathname.slice(0, 128) });
}

/** Wires the listeners once per page load. Returns a cleanup. */
export function startEngagementTracking(): () => void {
  if (typeof window === "undefined" || started) return () => undefined;
  started = true;
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", onPageHide);
  document.addEventListener("click", onClick, { capture: true });
  return () => {
    started = false;
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", onPageHide);
    document.removeEventListener("click", onClick, { capture: true });
  };
}
