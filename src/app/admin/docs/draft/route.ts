import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/adminApiAuth";
import { DOCS_FACTS } from "@/content/docs/facts";
import { PERSONAS } from "@/lib/docsModel";

// Admin-only: draft a docs page (usually a use case) from a one-line idea.
// Grounded in src/content/docs/facts.ts: the model may only describe what's
// there. Returns a draft for the editor; it never saves or publishes.

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const MODEL = "claude-opus-5-5";

function extractJson(text: string): Record<string, unknown> | null {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a === -1 || b <= a) return null;
  try {
    return JSON.parse(text.slice(a, b + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  if (!isAdminRequest()) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return NextResponse.json({ error: "Set ANTHROPIC_API_KEY to draft with AI. You can still write pages by hand." }, { status: 501 });

  const { idea, persona } = (await request.json().catch(() => ({}))) as { idea?: unknown; persona?: unknown };
  const what = typeof idea === "string" ? idea.trim() : "";
  if (!what) return NextResponse.json({ error: "Describe the use case in a line." }, { status: 400 });
  const who = PERSONAS.find((p) => p.key === persona);

  const system = [
    "You write docs pages for xyra (docs.xyra.dev): short, concrete, step-by-step use cases for real people.",
    "Voice: plain, warm, lowercase headings are fine but sentences are normal case. Second person. No hype, no em dashes, no 'seamless', 'unlock', 'leverage'.",
    "HARD RULE: describe only what the FACTS below say xyra does. If the idea needs something the facts don't cover, write around it or say what xyra does instead. Never invent features, numbers, buttons or integrations.",
    "Shape: one short intro paragraph (who this is for, what you'll end up with), then '## what you need', '## set it up' (numbered steps), '## how it looks day to day' (2–4 example prompts in a code block or quotes), '## tips'. 250–450 words.",
    "Link other docs pages as markdown links to these paths when relevant: /quickstart, /connect/claude, /connect/chatgpt, /connect/claude-code, /brain/folders-shelves-pages, /brain/boards, /plans.",
    'Reply with JSON only: {"title": string, "slug": "use-cases/<words>", "summary": string (one sentence), "personas": string[] (from student, working, building, everyone), "body_md": string}.',
    "",
    "FACTS:",
    DOCS_FACTS,
  ].join("\n");

  const res = await fetch(ANTHROPIC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 3000,
      system,
      messages: [{ role: "user", content: `Use case idea: ${what}${who ? `\nWritten for: ${who.label} (${who.line})` : ""}` }],
    }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    console.error("docs draft:", res.status, t.slice(0, 300));
    return NextResponse.json({ error: `The AI draft failed (${res.status}).` }, { status: 502 });
  }
  const j = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = (j.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
  const draft = extractJson(text);
  if (!draft) return NextResponse.json({ error: "The AI reply wasn't readable. Try again." }, { status: 502 });
  return NextResponse.json({ draft });
}
