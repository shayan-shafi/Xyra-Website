import { publishedDocsFull } from "@/lib/docs";
import { readingOrder } from "@/lib/docsModel";

// docs.xyra.dev/llms-full.txt: every page's markdown in reading order, one file.
export const dynamic = "force-dynamic";

export async function GET() {
  const pages = readingOrder(await publishedDocsFull());
  const body = pages.map((p) => `# ${p.title}\n\n${p.summary ? `${p.summary}\n\n` : ""}${p.body_md.trim()}\n`).join("\n---\n\n");
  return new Response(body || "# xyra docs\n", {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" },
  });
}
