"use client";

import { useMemo, useState } from "react";
import DocMarkdown from "@/components/docs/DocMarkdown";
import { PERSONAS, SECTIONS, docsLint, headingsOf, type DocKind, type DocPage } from "@/lib/docsModel";
import { Button, Card, ConfirmButton, Field, Input, Notice, PageHeader, Pill, Segmented, Select, StatusLine, Textarea, type Status } from "../_ui";
import type { DocsAdminData } from "./data";

// The admin Docs tab: every docs.xyra.dev page (drafts too) on the left, the
// editor on the right. Save keeps the status; Publish / Unpublish flips it.
// "Draft with AI" writes a use case from a one-line idea, grounded in
// src/content/docs/facts.ts, and drops it in the editor as an unsaved draft.
// Published edits are live on docs.xyra.dev within 5 minutes.

type Draft = {
  id: number | null;
  slug: string;
  kind: DocKind;
  section: string;
  personas: string[];
  title: string;
  summary: string;
  body_md: string;
  position: number;
  status: "draft" | "published";
};

const EMPTY: Draft = { id: null, slug: "", kind: "use_case", section: "use cases", personas: [], title: "", summary: "", body_md: "", position: 100, status: "draft" };

const toDraft = (p: DocPage): Draft => ({ ...p, summary: p.summary ?? "", personas: p.personas ?? [] });

const KIND_LABEL: Record<DocKind, string> = { guide: "Guide", use_case: "Use case", persona: "Persona hub" };

const DOCS_ORIGIN = "https://docs.xyra.dev";

export default function DocsDashboard({ initialData }: { initialData: DocsAdminData }) {
  const [pages, setPages] = useState<DocPage[]>(initialData.pages);
  const [filter, setFilter] = useState<"all" | "draft" | "published">("all");
  const [d, setD] = useState<Draft>(EMPTY);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [idea, setIdea] = useState("");
  const [ideaFor, setIdeaFor] = useState("");

  const shown = useMemo(
    () => pages.filter((p) => filter === "all" || p.status === filter).sort((a, b) => a.section.localeCompare(b.section) || a.position - b.position || a.title.localeCompare(b.title)),
    [pages, filter],
  );
  const counts = { all: pages.length, draft: pages.filter((p) => p.status === "draft").length, published: pages.filter((p) => p.status === "published").length };
  const lint = useMemo(() => docsLint(`${d.title}\n${d.summary}\n${d.body_md}`), [d.title, d.summary, d.body_md]);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));

  async function save(nextStatus: Draft["status"]) {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/admin/docs/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...d, status: nextStatus }) });
      const j = (await res.json()) as { page?: DocPage; error?: string };
      if (!res.ok || !j.page) throw new Error(j.error ?? `Save failed (${res.status})`);
      const saved = j.page;
      setPages((ps) => [...ps.filter((p) => p.id !== saved.id), saved]);
      setD(toDraft(saved));
      setStatus({ tone: "good", text: nextStatus === "published" ? `Published. Live at docs.xyra.dev/${saved.slug} within 5 minutes.` : "Saved as a draft." });
    } catch (e) {
      setStatus({ tone: "bad", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!d.id) return;
    setBusy(true);
    const res = await fetch("/admin/docs/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: d.id }) });
    setBusy(false);
    if (!res.ok) return setStatus({ tone: "bad", text: "Delete failed." });
    setPages((ps) => ps.filter((p) => p.id !== d.id));
    setD(EMPTY);
    setStatus({ tone: "good", text: "Deleted." });
  }

  async function draftWithAi() {
    setBusy(true);
    setStatus({ tone: "info", text: "Drafting… (about 20 seconds)" });
    try {
      const res = await fetch("/admin/docs/draft", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idea, persona: ideaFor }) });
      const j = (await res.json()) as { draft?: Record<string, unknown>; error?: string };
      if (!res.ok || !j.draft) throw new Error(j.error ?? `Draft failed (${res.status})`);
      const g = j.draft;
      const str = (v: unknown) => (typeof v === "string" ? v : "");
      setD({
        ...EMPTY,
        title: str(g.title),
        slug: str(g.slug),
        summary: str(g.summary),
        body_md: str(g.body_md),
        personas: Array.isArray(g.personas) ? (g.personas as unknown[]).map(String).filter((p) => PERSONAS.some((x) => x.key === p)) : ideaFor ? [ideaFor] : [],
      });
      setTab("preview");
      setStatus({ tone: "good", text: "Draft ready. Read it against the app, then Save." });
    } catch (e) {
      setStatus({ tone: "bad", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  const sectionOptions = [...new Set([...SECTIONS, ...pages.map((p) => p.section), d.section].filter(Boolean))];

  return (
    <>
      <PageHeader
        title="Docs"
        meta={`${counts.published} live at docs.xyra.dev · ${counts.draft} ${counts.draft === 1 ? "draft" : "drafts"}`}
        actions={
          <Button variant="primary" onClick={() => (setD(EMPTY), setTab("write"), setStatus(null))}>
            New page
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="space-y-3">
          <Segmented
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All", count: counts.all },
              { value: "published", label: "Live", count: counts.published },
              { value: "draft", label: "Drafts", count: counts.draft },
            ]}
          />
          <Card pad={false}>
            <ul className="max-h-[70vh] divide-y divide-ui-line overflow-y-auto">
              {shown.length === 0 && <li className="px-4 py-6 text-[13px] text-ui-muted">No pages yet.</li>}
              {shown.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => (setD(toDraft(p)), setStatus(null))}
                    className={`block w-full px-4 py-2.5 text-left hover:bg-ui-sunken ${d.id === p.id ? "bg-ui-sunken" : ""}`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-[14px] text-ui-fg">{p.title}</span>
                      {p.status === "draft" ? <Pill tone="warn">draft</Pill> : <Pill tone="good">live</Pill>}
                    </span>
                    <span className="block truncate text-[12px] text-ui-muted">
                      {p.section} · /{p.slug}
                      {initialData.views[p.slug] ? ` · ${initialData.views[p.slug]} views / 30d` : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <p className="mb-2 text-[13px] font-medium text-ui-fg">Draft a use case with AI</p>
            <Textarea rows={3} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="e.g. a nurse who tracks shifts and sleep and asks Claude for a weekly plan" />
            <div className="mt-2 flex gap-2">
              <Select size="sm" value={ideaFor} onChange={(e) => setIdeaFor(e.target.value)} aria-label="for who">
                <option value="">for anyone</option>
                {PERSONAS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </Select>
              <Button size="sm" onClick={draftWithAi} disabled={busy || !idea.trim()}>
                Draft
              </Button>
            </div>
            <p className="mt-2 text-[12px] text-ui-muted">Only describes what src/content/docs/facts.ts says xyra does. Always a draft.</p>
          </Card>
        </div>

        <Card>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Title" required missing={!d.title} htmlFor="doc-title">
              <Input id="doc-title" value={d.title} onChange={(e) => set("title", e.target.value)} />
            </Field>
            <Field label="Path" htmlFor="doc-slug" aside={<span className="text-[12px] text-ui-muted">docs.xyra.dev/…</span>}>
              <Input id="doc-slug" value={d.slug} onChange={(e) => set("slug", e.target.value)} placeholder="from the title" />
            </Field>
            <Field label="Kind" htmlFor="doc-kind">
              <Select id="doc-kind" value={d.kind} onChange={(e) => set("kind", e.target.value as DocKind)}>
                {(Object.keys(KIND_LABEL) as DocKind[]).map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-[1fr_90px] gap-3">
              <Field label="Section" htmlFor="doc-section">
                <Select id="doc-section" value={d.section} onChange={(e) => set("section", e.target.value)}>
                  {sectionOptions.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Order" htmlFor="doc-pos">
                <Input id="doc-pos" type="number" value={d.position} onChange={(e) => set("position", Number(e.target.value))} />
              </Field>
            </div>
          </div>

          <Field label="Shows on these 'who are you?' hubs" className="mt-3">
            <div className="flex flex-wrap gap-1.5">
              {PERSONAS.map((p) => {
                const on = d.personas.includes(p.key);
                return (
                  <button
                    key={p.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => set("personas", on ? d.personas.filter((x) => x !== p.key) : [...d.personas, p.key])}
                    className={`rounded-full border px-2.5 py-0.5 text-[12px] ${on ? "border-ui-fg bg-ui-fg text-ui-surface" : "border-ui-line text-ui-fg-2 hover:border-ui-fg"}`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </Field>

          <Field label="Summary" htmlFor="doc-summary" className="mt-3" aside={<span className="text-[12px] text-ui-muted">{d.summary.length}/160</span>}>
            <Input id="doc-summary" value={d.summary} onChange={(e) => set("summary", e.target.value)} placeholder="One line: cards, search and Google" />
          </Field>

          <div className="mt-4 flex items-center justify-between">
            <Segmented
              label="Editor"
              value={tab}
              onChange={setTab}
              options={[
                { value: "write", label: "Write" },
                { value: "preview", label: "Preview" },
              ]}
            />
            <span className="text-[12px] text-ui-muted">
              {headingsOf(d.body_md).length} sections · link other pages as /connect/claude · callouts: &gt; **tip** …
            </span>
          </div>
          {tab === "write" ? (
            <Textarea rows={22} value={d.body_md} onChange={(e) => set("body_md", e.target.value)} className="mt-2 font-mono text-[13px]" placeholder="## what you need" />
          ) : (
            <div className="xyra-canvas mt-2 max-h-[70vh] overflow-y-auto rounded-[10px] border border-ui-line px-6 py-5 font-[family-name:var(--font-schibsted)]">
              <h1 className="font-[family-name:var(--font-playfair)] text-[36px] font-medium leading-tight text-[#141414]">{d.title || "Untitled"}</h1>
              {d.summary && <p className="mt-2 text-[17px] text-[#6b6a68]">{d.summary}</p>}
              <div className="mt-6">
                <DocMarkdown markdown={d.body_md} base="/docs" />
              </div>
            </div>
          )}

          {lint.length > 0 && (
            <div className="mt-3">
              <Notice tone="warn">
              Check before publishing. This page mentions {lint.join(", ")}. Public docs are for app and web app use only.
              </Notice>
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button variant="primary" onClick={() => save(d.status)} disabled={busy || !d.title.trim()}>
              {d.id ? "Save" : "Save draft"}
            </Button>
            {d.status === "draft" ? (
              <Button onClick={() => save("published")} disabled={busy || !d.title.trim()}>
                Publish
              </Button>
            ) : (
              <Button onClick={() => save("draft")} disabled={busy}>
                Unpublish
              </Button>
            )}
            {d.id && d.status === "published" && (
              <a href={`${DOCS_ORIGIN}/${d.slug}`} target="_blank" rel="noopener noreferrer" className="text-[13px] text-ui-fg-2 underline underline-offset-4">
                Open live
              </a>
            )}
            {d.id && (
              <ConfirmButton question={`Delete "${d.title}" for good?`} confirmLabel="Delete" onConfirm={remove}>
                Delete
              </ConfirmButton>
            )}
            <StatusLine status={status} className="ml-auto" />
          </div>
        </Card>
      </div>
    </>
  );
}
