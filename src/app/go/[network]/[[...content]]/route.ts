import { NextResponse, type NextRequest } from "next/server";

// Short tagged links for organic posts (docs/tracking-links.md):
//   /go/ig              → /?utm_source=instagram&utm_medium=social&utm_campaign=organic&utm_content=bio
//   /go/ig/<content>    → same, utm_content=<content>
//   /go/x               → /?utm_source=x&utm_medium=social&utm_campaign=organic&utm_content=profile
//   /go/x/<content>     → same, utm_content=<content>
// 307, server-side. Any other query params on the short link are kept, and an
// explicit utm_* on it wins over the default (e.g. /go/ig/bio?utm_campaign=launch).
//
// Why /go/… and not /ig and /x/…: /x is the X ad landing page, and
// src/middleware.ts rewrites "/?utm_source=x" to it. One scheme for both
// networks keeps the recipes uniform. These links use utm_campaign=organic,
// which the middleware leaves on the normal home page.

const NETWORKS: Record<string, { source: string; defaultContent: string }> = {
  ig: { source: "instagram", defaultContent: "bio" },
  instagram: { source: "instagram", defaultContent: "bio" },
  x: { source: "x", defaultContent: "profile" },
  twitter: { source: "x", defaultContent: "profile" },
};

const CONTENT_RE = /^[a-z0-9][a-z0-9_.-]{0,63}$/;

export function GET(req: NextRequest, { params }: { params: { network: string; content?: string[] } }) {
  const net = NETWORKS[params.network.toLowerCase()];
  const home = new URL("/", req.nextUrl.origin);
  if (!net) return NextResponse.redirect(home, 307);

  const raw = (params.content ?? []).join("-").toLowerCase();
  const content = CONTENT_RE.test(raw) ? raw : net.defaultContent;

  const target = new URL("/", req.nextUrl.origin);
  target.searchParams.set("utm_source", net.source);
  target.searchParams.set("utm_medium", "social");
  target.searchParams.set("utm_campaign", "organic");
  target.searchParams.set("utm_content", content);
  req.nextUrl.searchParams.forEach((v, k) => {
    if (v) target.searchParams.set(k, v.slice(0, 256));
  });
  return NextResponse.redirect(target, 307);
}
