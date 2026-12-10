import { publishedDocs } from "@/lib/docs";
import { llmsTxt } from "@/lib/docsModel";
import { DOCS_URL } from "@/lib/site";

// docs.xyra.dev/llms.txt: the docs index for AIs (llmstxt.org), each page's .md.
export const dynamic = "force-dynamic";

export async function GET() {
  return new Response(llmsTxt(await publishedDocs(), DOCS_URL), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600" },
  });
}
