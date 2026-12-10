import { NextResponse, type NextRequest } from "next/server";
import { docsRewritePath } from "@/lib/docsModel";

// Two jobs, by host.
//
// 1. docs.xyra.dev (and docs.localhost in dev) is this same app: every path
//    is rewritten into /docs (docs.xyra.dev/connect/claude → /docs/connect/claude).
//    /<slug>.md serves that page's raw markdown, /llms.txt the index for AIs,
//    /sitemap.xml and /robots.txt the docs host's own. On the main host,
//    xyra.dev/docs/* moves to docs.xyra.dev (one home for every page).
//
// 2. X ads link to "/?utm_source=x&…". Those visits get the X landing page (/x)
//    in place of the home page. A rewrite, not a redirect: the URL and its ad
//    tags stay as clicked, so attribution and X's click id are untouched, and
//    live ads need no edit. Every other visit to "/" is the normal home page.
//    Organic X posts (/go/x/<post> → utm_campaign=organic, docs/tracking-links.md)
//    are followers, not ad clicks: they get the normal home page.

const MAIN_HOSTS = new Set(["xyra.dev", "www.xyra.dev"]);
const DOCS_ORIGIN = "https://docs.xyra.dev";

export function middleware(req: NextRequest) {
  const host = (req.headers.get("host") || "").toLowerCase().split(":")[0];
  const { pathname } = req.nextUrl;

  if (host.startsWith("docs.")) {
    const to = docsRewritePath(pathname);
    if (!to) return NextResponse.next();
    const url = req.nextUrl.clone();
    url.pathname = to;
    return NextResponse.rewrite(url);
  }

  if (MAIN_HOSTS.has(host) && (pathname === "/docs" || pathname.startsWith("/docs/"))) {
    const rest = pathname.slice("/docs".length) || "/";
    return NextResponse.redirect(`${DOCS_ORIGIN}${rest}${req.nextUrl.search}`, 308);
  }

  if (pathname === "/") {
    const q = req.nextUrl.searchParams;
    if ((q.get("utm_source") || "").toLowerCase() === "x" && (q.get("utm_campaign") || "").toLowerCase() !== "organic") {
      const url = req.nextUrl.clone();
      url.pathname = "/x";
      return NextResponse.rewrite(url);
    }
  }
  return NextResponse.next();
}

// Every page path; Next's own files and the API stay out of the middleware.
export const config = { matcher: ["/((?!_next/static|_next/image|api/|favicon.ico).*)"] };
