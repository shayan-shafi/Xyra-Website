import { publishedDocs } from "@/lib/docs";
import { DOCS_URL } from "@/lib/site";

// docs.xyra.dev/sitemap.xml (the main host's sitemap is src/app/sitemap.ts).
export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export async function GET() {
  const pages = await publishedDocs();
  const urls = [
    `<url><loc>${DOCS_URL}</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
    ...pages.map((p) => `<url><loc>${esc(`${DOCS_URL}/${p.slug}`)}</loc><lastmod>${p.updated_at}</lastmod><priority>${p.kind === "persona" ? "0.9" : "0.7"}</priority></url>`),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, s-maxage=3600" } });
}
