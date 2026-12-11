import { DOCS_URL } from "@/lib/site";

// docs.xyra.dev/robots.txt: everything is public; point crawlers at the sitemap.
export function GET() {
  return new Response(`User-agent: *\nAllow: /\n\nSitemap: ${DOCS_URL}/sitemap.xml\n`, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
