// Canonical, absolute base URL for the marketing site. Used for SEO metadata
// (canonical links, OpenGraph, JSON-LD), the sitemap, and the RSS feed — all of
// which require absolute URLs. Override with NEXT_PUBLIC_SITE_URL in any
// environment that isn't production (e.g. a preview deploy) if you want
// absolute links to point at that origin instead.
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://xyra.dev"
).replace(/\/$/, "");

/** Build an absolute URL for a site-relative path. */
export function absoluteUrl(path: string): string {
  return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

/** The web app. "start your brain" lands on its create-account page (google, github or email);
 *  from there: the brain, a short tour, a first connection, then the $10 a seat ask. */
export const APP_ORIGIN = "https://app.xyra.dev";
/** Where a "start your brain" button on the site lands. `from` names the button, so the app's logs can tell them apart. */
export const signUpUrl = (from: string) => `${APP_ORIGIN}/create-account?src=${encodeURIComponent(`site_${from}`)}`;
/** Where a phone starts: five questions that begin its brain, then sign-up (the app's pages/Quiz, 2026-12-22). */
export const phoneStartUrl = (from: string) => signUpUrl(from).replace("/create-account?", "/begin?");
export const SIGN_IN_URL = `${APP_ORIGIN}/sign-in`;

// docs.xyra.dev, served by this same app (src/middleware.ts rewrites the docs
// host into /docs). Set NEXT_PUBLIC_DOCS_URL to point a preview elsewhere.
export const DOCS_URL = (process.env.NEXT_PUBLIC_DOCS_URL || "https://docs.xyra.dev").replace(/\/+$/, "");
export const docsUrl = (path = "/") => `${DOCS_URL}${path.startsWith("/") ? path : `/${path}`}`.replace(/\/$/, "") || DOCS_URL;

// docs.xyra.dev's link cover (public/og/docs.png, rendered from the dev-only
// /og-card/docs page by scripts/og-card.sh). Bump ?v= when the picture changes:
// X and iMessage cache a card by its image URL.
export const DOCS_OG_IMAGE = {
  url: `${DOCS_URL}/og/docs.png?v=1`,
  width: 2400,
  height: 1260,
  alt: "xyra docs: who are you? student, working, building or curious, and the brain",
};

// xyra.dev's link cover (src/app/opengraph-image.png, the brain + AI tiles).
// The root layout gets it from the file; any page that sets its own openGraph
// block replaces the inherited image, so it must list this one (or its own).
// Without it iMessage shows no picture or a stale one. tests/linkPreviews
// checks every openGraph block names an image.
export const SITE_OG_IMAGE = {
  url: `${SITE_URL}/opengraph-image.png?v=1`,
  width: 2400,
  height: 1260,
  alt: "xyra — your brain, in every AI",
};
