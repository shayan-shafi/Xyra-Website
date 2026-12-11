import { publishedDoc } from "@/lib/docs";

// docs.xyra.dev/<slug>.md: the page as plain markdown, for AIs and copy-paste.
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: { slug: string[] } }) {
  const page = await publishedDoc(params.slug.join("/"));
  if (!page) return new Response("not found\n", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const body = `# ${page.title}\n\n${page.summary ? `${page.summary}\n\n` : ""}${page.body_md.trim()}\n`;
  return new Response(body, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" } });
}
