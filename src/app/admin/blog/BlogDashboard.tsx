"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, PenLine, Plus, Sparkles } from "lucide-react";
import PostBody from "@/components/blog/PostBody";
import {
  ActionList,
  BarList,
  Button,
  CellStack,
  DataTable,
  Details,
  Drawer,
  KpiRow,
  KpiTile,
  Notice,
  Overview,
  PageHeader,
  Pill,
  Section,
  Segmented,
  count,
  cx,
  doThis,
  fmtCompact,
  fmtDate,
  fmtInt,
  type Action,
  type Column,
  type Row,
} from "../_ui";
import type { AdminBlogPost, BlogAdminData } from "./data";

// Blog: keep publishing, see what gets read. SPEC §9.11. A tool, so it's a
// client component: the posts table, the "New post" chooser, the AI drafting
// queue and the editor all share state. Mutations hit the unchanged
// /admin/blog/* routes, then router.refresh() re-pulls server data.
//
// Safety: anything that changes what's live asks first (Publish, Unpublish,
// "Unpublish to draft" in the editor), Delete and the AI queue's Discard (a
// hard delete) ask first, and closing the editor with unsaved changes asks
// before throwing them away.

const DAY = 86_400_000;

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/['"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

// ── editor model ────────────────────────────────────────────────────────────
interface EditorState {
  id: number | null;
  title: string;
  slug: string;
  slugTouched: boolean;
  excerpt: string;
  tags: string;
  cover_image: string;
  author: string;
  status: "draft" | "published";
  seo_title: string;
  seo_description: string;
  body_md: string;
}

function emptyEditor(): EditorState {
  return {
    id: null, title: "", slug: "", slugTouched: false, excerpt: "", tags: "",
    cover_image: "", author: "Xyra", status: "draft", seo_title: "", seo_description: "", body_md: "",
  };
}

type PostLike = Pick<
  AdminBlogPost,
  "id" | "title" | "slug" | "excerpt" | "tags" | "cover_image" | "author" | "status" | "seo_title" | "seo_description" | "body_md"
>;

function editorFromPost(p: PostLike): EditorState {
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    slugTouched: true,
    excerpt: p.excerpt ?? "",
    tags: (p.tags ?? []).join(", "),
    cover_image: p.cover_image ?? "",
    author: p.author ?? "Xyra",
    status: p.status,
    seo_title: p.seo_title ?? "",
    seo_description: p.seo_description ?? "",
    body_md: p.body_md ?? "",
  };
}

// A draft produced by the AI flow, tracked per topic for this session.
interface GenDraft {
  key: string;
  topic: string;
  state: "pending" | "done" | "error";
  error?: string;
  post?: PostLike;
}

async function postJson(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, data };
  } catch (e) {
    return { ok: false, data: { error: `Network error: ${String(e)}` } };
  }
}

// ── small local pieces ──────────────────────────────────────────────────────

const inputCls =
  "w-full rounded-md border border-ui-line-strong bg-ui-surface px-2.5 py-1.5 text-[14px] text-ui-fg placeholder:text-ui-muted focus:border-ui-accent focus:outline-none";

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 flex items-baseline justify-between gap-2 text-[12px]">
        <span className="font-medium text-ui-fg-2">{label}</span>
        {hint && <span className="ui-num text-ui-muted">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

/**
 * Two-step button: the first click asks, the second does it. Esc or Cancel
 * backs out. Local until the kit grows a ConfirmButton (see report).
 */
function Confirm({
  label,
  prompt,
  confirmLabel,
  onConfirm,
  danger = false,
  variant = "ghost",
  disabled,
}: {
  label: ReactNode;
  prompt: string;
  confirmLabel: string;
  onConfirm: () => void;
  danger?: boolean;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  disabled?: boolean;
}) {
  const [ask, setAsk] = useState(false);
  if (!ask)
    return (
      <Button size="sm" variant={variant} disabled={disabled} onClick={() => setAsk(true)}>
        {label}
      </Button>
    );
  return (
    <span
      role="group"
      aria-label={prompt}
      className="inline-flex flex-wrap items-center gap-1.5 rounded-md bg-ui-sunken py-0.5 pl-2 pr-0.5"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          setAsk(false);
        }
      }}
    >
      <span className="whitespace-nowrap text-[12px] text-ui-fg">{prompt}</span>
      <Button
        size="sm"
        variant={danger ? "danger" : "primary"}
        autoFocus
        disabled={disabled}
        onClick={() => {
          setAsk(false);
          onConfirm();
        }}
      >
        {confirmLabel}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setAsk(false)}>
        Cancel
      </Button>
    </span>
  );
}

function StatusPill({ status }: { status: "draft" | "published" }) {
  return <Pill tone={status === "published" ? "good" : "neutral"}>{status === "published" ? "live" : "draft"}</Pill>;
}

// ── main ────────────────────────────────────────────────────────────────────

export default function BlogDashboard({ initialData, openNew = false }: { initialData: BlogAdminData; openNew?: boolean }) {
  const router = useRouter();
  const { counts, posts } = initialData;
  const now = initialData.generatedAt;

  const [modal, setModal] = useState<"choose" | "ai" | "write" | null>(null);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [pristine, setPristine] = useState<string>("");
  const [askClose, setAskClose] = useState(false);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // AI drafting
  const [topicsText, setTopicsText] = useState("");
  const [angle, setAngle] = useState("");
  const [aiBusy, setAiBusy] = useState(false);
  const [suggestBusy, setSuggestBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [genDrafts, setGenDrafts] = useState<GenDraft[]>([]);
  const [previewKey, setPreviewKey] = useState<string | null>(null);

  // "Do this → Publish something" links to ?new=1: open the chooser once.
  useEffect(() => {
    if (!openNew) return;
    setModal("choose");
    router.replace("/admin/blog", { scroll: false });
  }, [openNew, router]);

  const dirty = !!editor && JSON.stringify(editor) !== pristine;

  function openEditor(next: EditorState) {
    setEditor(next);
    setPristine(JSON.stringify(next));
    setAskClose(false);
    setTab("write");
    setError(null);
    setModal("write");
  }

  function closeModal() {
    setModal(null);
    setEditor(null);
    setAskClose(false);
    setError(null);
  }

  function requestCloseEditor() {
    if (dirty) setAskClose(true);
    else closeModal();
  }

  const set = <K extends keyof EditorState>(key: K, value: EditorState[K]) => setEditor((e) => (e ? { ...e, [key]: value } : e));

  // ── mutations (routes unchanged) ─────────────────────────────────────────
  async function save(status: "draft" | "published") {
    if (!editor) return;
    setError(null);
    if (!editor.title.trim()) {
      setError("Title is required.");
      return;
    }
    setBusy(true);
    const { ok, data } = await postJson("/admin/blog/save", {
      id: editor.id,
      title: editor.title,
      slug: editor.slug || slugify(editor.title),
      excerpt: editor.excerpt,
      tags: editor.tags.split(",").map((t) => t.trim()).filter(Boolean),
      cover_image: editor.cover_image,
      author: editor.author,
      status,
      seo_title: editor.seo_title,
      seo_description: editor.seo_description,
      body_md: editor.body_md,
    });
    setBusy(false);
    if (!ok) {
      setError((data.error as string) ?? "Save failed.");
      return;
    }
    closeModal();
    router.refresh();
  }

  async function setPublished(id: number, publish: boolean) {
    setBusy(true);
    setError(null);
    const { ok, data } = await postJson("/admin/blog/publish", { id, publish });
    setBusy(false);
    if (!ok) {
      setError((data.error as string) ?? "Failed.");
      return false;
    }
    router.refresh();
    return true;
  }

  async function doDelete(id: number) {
    setBusy(true);
    setError(null);
    const { ok, data } = await postJson("/admin/blog/delete", { id });
    setBusy(false);
    if (!ok) {
      setError((data.error as string) ?? "Delete failed.");
      return false;
    }
    router.refresh();
    return true;
  }

  // ── AI drafting (same flow as before) ────────────────────────────────────
  const topicLines = topicsText.split("\n").map((l) => l.trim()).filter(Boolean);

  async function suggestTopics() {
    setAiError(null);
    setSuggestBusy(true);
    const { ok, data } = await postJson("/admin/blog/suggest-topics", { angle, count: 6 });
    setSuggestBusy(false);
    if (!ok) {
      setAiError((data.error as string) ?? "Couldn't suggest topics.");
      return;
    }
    const topics = Array.isArray(data.topics) ? (data.topics as string[]) : [];
    setTopicsText((prev) => [prev.trim(), ...topics].filter(Boolean).join("\n"));
  }

  async function generateDrafts() {
    if (topicLines.length === 0) {
      setAiError("Add at least one topic (one per line).");
      return;
    }
    setAiError(null);
    setAiBusy(true);
    const queued: GenDraft[] = topicLines.map((topic, i) => ({ key: `g${Date.now()}_${i}`, topic, state: "pending" }));
    setGenDrafts((prev) => [...queued, ...prev]);

    for (const item of queued) {
      const gen = await postJson("/admin/blog/generate-draft", { prompt: item.topic });
      if (!gen.ok) {
        setGenDrafts((prev) => prev.map((d) => (d.key === item.key ? { ...d, state: "error", error: (gen.data.error as string) ?? "Draft failed." } : d)));
        continue;
      }
      const draft = (gen.data.draft ?? {}) as Record<string, unknown>;
      const saved = await postJson("/admin/blog/save", {
        id: null,
        title: (draft.title as string) || item.topic,
        slug: (draft.slug as string) || slugify(item.topic),
        excerpt: (draft.excerpt as string) ?? "",
        tags: Array.isArray(draft.tags) ? (draft.tags as string[]) : [],
        cover_image: "",
        author: "Xyra",
        status: "draft",
        seo_title: (draft.seo_title as string) ?? "",
        seo_description: (draft.seo_description as string) ?? "",
        body_md: (draft.body_md as string) ?? "",
      });
      if (!saved.ok) {
        setGenDrafts((prev) => prev.map((d) => (d.key === item.key ? { ...d, state: "error", error: (saved.data.error as string) ?? "Save failed." } : d)));
        continue;
      }
      const post = saved.data.post as PostLike;
      setGenDrafts((prev) => prev.map((d) => (d.key === item.key ? { ...d, state: "done", post } : d)));
    }

    setAiBusy(false);
    setTopicsText("");
    router.refresh();
  }

  async function publishGenerated(d: GenDraft) {
    if (!d.post) return;
    const ok = await setPublished(d.post.id, true);
    if (!ok) {
      setAiError("Publish failed.");
      return;
    }
    setGenDrafts((prev) => prev.map((x) => (x.key === d.key && x.post ? { ...x, post: { ...x.post, status: "published" } } : x)));
  }

  async function discardGenerated(d: GenDraft) {
    if (d.post) {
      const ok = await doDelete(d.post.id);
      if (!ok) {
        setAiError("Couldn't delete that draft.");
        return;
      }
    }
    setGenDrafts((prev) => prev.filter((x) => x.key !== d.key));
  }

  // ── derived: tiles + Do this ─────────────────────────────────────────────
  const published = posts.filter((p) => p.status === "published");
  const drafts = posts.filter((p) => p.status === "draft");
  const pubTimes = published.map((p) => Date.parse(p.published_at ?? p.created_at)).filter(Number.isFinite);
  const lastPubAt = pubTimes.length ? Math.max(...pubTimes) : null;
  const lastPost = lastPubAt ? published.find((p) => Date.parse(p.published_at ?? p.created_at) === lastPubAt) ?? null : null;
  const lastPostDays = lastPubAt ? Math.floor((now - lastPubAt) / DAY) : null;
  const published30 = pubTimes.filter((t) => now - t < 30 * DAY).length;
  const oldestDraftDays = drafts.length ? Math.floor((now - Math.min(...drafts.map((p) => Date.parse(p.created_at)))) / DAY) : 0;
  const stale = drafts.filter((p) => now - Date.parse(p.updated_at) > 7 * DAY);
  const staleOldest = stale.length ? Math.floor((now - Math.min(...stale.map((p) => Date.parse(p.updated_at)))) / DAY) : 0;
  const quiet = published
    .filter((p) => p.published_at && now - Date.parse(p.published_at) >= 14 * DAY && p.views < 10)
    .sort((a, b) => a.views - b.views)[0];

  const actions: Action[] = doThis(
    (lastPostDays == null || lastPostDays > 30) && {
      id: "publish",
      tone: "warn",
      text: lastPostDays == null ? "Publish your first post" : `Publish something: last post ${lastPostDays} days ago`,
      metric: lastPostDays == null ? "0 live" : `${lastPostDays}d`,
      href: "/admin/blog?new=1",
    },
    stale.length > 0 && {
      id: "stale",
      tone: "warn",
      text: stale.length === 1 ? `Publish or discard "${clip(stale[0].title, 32)}"` : `Publish or discard ${stale.length} stale drafts`,
      metric: `oldest ${staleOldest}d`,
      href: "#posts",
    },
    !!quiet && {
      id: "promote",
      tone: "info",
      text: `Promote "${clip(quiet.title, 30)}": ${count(quiet.views, "view")} in ${Math.floor((now - Date.parse(quiet.published_at!)) / (7 * DAY))} weeks`,
      metric: `${quiet.views} views`,
      href: "#posts",
    },
  );

  // ── posts table ──────────────────────────────────────────────────────────
  const columns: Column[] = [
    { key: "post", header: "Post", sortable: true, className: "w-[46%]" },
    { key: "status", header: "Status", sortable: true },
    { key: "views", header: "Views", numeric: true, sortable: true },
    { key: "v30", header: "30d", numeric: true, sortable: true, hideBelow: "md" },
    { key: "updated", header: "Updated", numeric: true, sortable: true, hideBelow: "sm" },
    { key: "act", header: "", hideBelow: "md" },
  ];
  const rows: Row[] = posts.map((p) => ({
    id: String(p.id),
    cells: {
      post: (
        <button
          type="button"
          onClick={() => openEditor(editorFromPost(p))}
          className="block w-full min-w-0 rounded text-left hover:underline"
          aria-label={`Edit ${p.title}`}
        >
          <CellStack primary={<span className="font-medium">{p.title}</span>} secondary={<span className="font-mono">/blog/{p.slug}</span>} />
        </button>
      ),
      status: <StatusPill status={p.status} />,
      views: fmtInt(p.views),
      v30: fmtInt(p.views30),
      updated: <span className="whitespace-nowrap text-ui-fg-2">{fmtDate(p.updated_at)}</span>,
      act: (
        <span className="flex items-center justify-end gap-0.5 pr-3">
          {p.status === "published" && (
            <a
              href={`/blog/${p.slug}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[13px] font-medium text-ui-fg-2 hover:bg-ui-sunken hover:text-ui-fg"
            >
              View <ExternalLink size={12} aria-hidden="true" />
            </a>
          )}
          {p.status === "published" ? (
            <Confirm label="Unpublish" prompt="Take it offline?" confirmLabel="Unpublish" disabled={busy} onConfirm={() => setPublished(p.id, false)} />
          ) : (
            <Confirm label="Publish" prompt="Make it live now?" confirmLabel="Publish" disabled={busy} onConfirm={() => setPublished(p.id, true)} />
          )}
          <Confirm label="Delete" prompt="Delete for good?" confirmLabel="Delete" danger disabled={busy} onConfirm={() => doDelete(p.id)} />
        </span>
      ),
    },
    sort: {
      post: p.title,
      status: p.status === "published" ? 1 : 0,
      views: p.views,
      v30: p.views30,
      updated: Date.parse(p.updated_at),
    },
  }));

  const top = useMemo(
    () =>
      posts
        .filter((p) => p.status === "published" && p.views > 0)
        .sort((a, b) => b.views - a.views)
        .map((p) => ({ key: String(p.id), label: p.title, value: p.views, secondary: fmtInt(p.views30) })),
    [posts],
  );

  // ── AI queue (shared by the AI drawer and the page's Details) ────────────
  const queue = (
    <ul className="flex flex-col gap-2">
      {genDrafts.map((d) => (
        <li key={d.key} className="rounded-[10px] border border-ui-line bg-ui-surface">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-3.5 py-3">
            <div className="min-w-0 flex-1">
              {d.state === "pending" && (
                <p className="flex items-center gap-2 text-[13px] text-ui-fg-2" role="status">
                  <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-ui-line-strong border-t-ui-accent motion-reduce:animate-none" aria-hidden="true" />
                  Drafting &ldquo;{d.topic}&rdquo;…
                </p>
              )}
              {d.state === "error" && (
                <p className="text-[13px] text-ui-bad" role="alert">
                  Failed: {d.topic} <span className="text-ui-muted">· {d.error}</span>
                </p>
              )}
              {d.state === "done" && d.post && (
                <>
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate text-[14px] font-medium text-ui-fg">{d.post.title}</span>
                    <StatusPill status={d.post.status} />
                  </div>
                  {d.post.excerpt && <p className="mt-0.5 line-clamp-2 text-[13px] text-ui-fg-2">{d.post.excerpt}</p>}
                  <p className="mt-0.5 font-mono text-[12px] text-ui-muted">/blog/{d.post.slug}</p>
                </>
              )}
            </div>
            {d.state === "done" && d.post && (
              <div className="flex shrink-0 flex-wrap items-center gap-0.5">
                <Button size="sm" variant="ghost" aria-expanded={previewKey === d.key} onClick={() => setPreviewKey(previewKey === d.key ? null : d.key)}>
                  {previewKey === d.key ? "Hide" : "Preview"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => d.post && openEditor(editorFromPost(d.post))}>
                  Edit
                </Button>
                {d.post.status !== "published" && (
                  <Confirm label="Publish" variant="secondary" prompt="Make it live now?" confirmLabel="Publish" disabled={busy} onConfirm={() => publishGenerated(d)} />
                )}
                <Confirm label="Discard" prompt="Delete this draft?" confirmLabel="Delete" danger disabled={busy} onConfirm={() => discardGenerated(d)} />
              </div>
            )}
            {d.state === "error" && (
              <Button size="sm" variant="ghost" onClick={() => setGenDrafts((prev) => prev.filter((x) => x.key !== d.key))}>
                Dismiss
              </Button>
            )}
          </div>
          {previewKey === d.key && d.post && (
            <div className="max-h-[420px] overflow-y-auto rounded-b-[10px] border-t border-ui-line bg-warm-white p-5 sm:p-6" data-lenis-prevent>
              <PostBody markdown={d.post.body_md} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );

  const tagList = editor ? editor.tags.split(",").map((t) => t.trim()).filter(Boolean) : [];

  return (
    <>
      <PageHeader
        title="Blog"
        meta={
          <>
            {count(counts.total, "post")} ·{" "}
            <a href="/blog" target="_blank" rel="noreferrer" className="text-ui-accent-text hover:underline">
              xyra.dev/blog ↗
            </a>
          </>
        }
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setError(null);
              setModal("choose");
            }}
          >
            <Plus size={15} aria-hidden="true" />
            New post
          </Button>
        }
      />

      {initialData.error && <Notice tone="bad">Couldn&apos;t load posts: {initialData.error}</Notice>}
      {error && !modal && (
        <Notice tone="bad">
          <span role="alert">{error}</span>
        </Notice>
      )}

      <Overview
        kpis={
          <KpiRow>
            <KpiTile
              label="Published"
              value={counts.published}
              info="Posts live on xyra.dev/blog right now."
              delta={published30 > 0 ? { value: published30, base: counts.published, vs: "in 30d" } : undefined}
              foot={`of ${count(counts.total, "post")}`}
            />
            <KpiTile
              label="Drafts"
              value={counts.drafts}
              info="Saved but not live. Stale = untouched for 7+ days."
              foot={counts.drafts ? `oldest ${oldestDraftDays}d${stale.length ? ` · ${stale.length} stale` : ""}` : "none waiting"}
            />
            <KpiTile
              label="Views"
              value={fmtCompact(counts.totalViews)}
              info="Lifetime pageviews of /blog/<slug> from site analytics. The change compares the last 30 days with the 30 before."
              delta={{ value: counts.views30 - counts.viewsPrev30, base: counts.viewsPrev30, vs: "30d vs prev" }}
              foot={`${fmtInt(counts.views30)} in 30d`}
            />
            <KpiTile
              label="Last post"
              value={lastPostDays == null ? "—" : lastPostDays === 0 ? "today" : `${lastPostDays}d`}
              info="Days since the most recent post went live."
              foot={lastPost ? clip(lastPost.title, 40) : "nothing live yet"}
              attention={lastPostDays == null || lastPostDays > 30}
            />
          </KpiRow>
        }
        actions={actions.length > 0 ? <ActionList items={actions} /> : undefined}
      />

      <div className="flex flex-col gap-3">
        <div className="grid gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <Section
            id="posts"
            title="Posts"
            info="Click a title to edit. Publish, Unpublish and Delete ask first."
            aside={`${counts.published} live · ${counts.drafts} drafts`}
            flush
          >
            <DataTable
              columns={columns}
              rows={rows}
              defaultSort={{ key: "updated", dir: "desc" }}
              limit={15}
              empty="No posts yet: press New post"
              caption="Blog posts"
            />
          </Section>
          <Section title="Top posts" info="Lifetime views; the right column is the last 30 days." aside="views · 30d">
            <BarList items={top} limit={6} empty="No views yet" />
          </Section>
        </div>

        {genDrafts.length > 0 && (
          <Details label="AI drafts this session" hint={count(genDrafts.length, "draft")}>
            {queue}
          </Details>
        )}
      </div>

      {/* ── New post: choose a path ─────────────────────────────────────── */}
      <Drawer open={modal === "choose"} onClose={closeModal} title="New post" width={480}>
        <div className="flex flex-col gap-2">
          <button
            type="button"
            data-autofocus
            onClick={() => {
              setAiError(null);
              setModal("ai");
            }}
            className="flex items-start gap-3 rounded-[10px] border border-ui-line bg-ui-surface p-4 text-left hover:border-ui-line-strong hover:bg-ui-sunken"
          >
            <Sparkles size={18} className="mt-0.5 shrink-0 text-ui-accent-text" aria-hidden="true" />
            <span>
              <span className="block text-[14px] font-semibold text-ui-fg">Draft with AI</span>
              <span className="block text-[13px] text-ui-fg-2">Give it topics; each becomes a saved draft to review.</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => openEditor(emptyEditor())}
            className="flex items-start gap-3 rounded-[10px] border border-ui-line bg-ui-surface p-4 text-left hover:border-ui-line-strong hover:bg-ui-sunken"
          >
            <PenLine size={18} className="mt-0.5 shrink-0 text-ui-fg-2" aria-hidden="true" />
            <span>
              <span className="block text-[14px] font-semibold text-ui-fg">Write it myself</span>
              <span className="block text-[13px] text-ui-fg-2">Markdown editor with preview and every field.</span>
            </span>
          </button>
        </div>
      </Drawer>

      {/* ── AI drafting ─────────────────────────────────────────────────── */}
      <Drawer
        open={modal === "ai"}
        onClose={closeModal}
        title="Draft with AI"
        subtitle="Saved as drafts. Nothing goes live until you publish."
        width={880}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button variant="ghost" onClick={() => openEditor(emptyEditor())}>
              Write it myself instead
            </Button>
            <Button variant="primary" disabled={aiBusy || topicLines.length === 0} onClick={generateDrafts}>
              {aiBusy ? "Drafting…" : topicLines.length ? `Generate ${count(topicLines.length, "draft")}` : "Generate drafts"}
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          {aiError && <Notice tone="bad">{aiError}</Notice>}
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <label htmlFor="ai-topics" className="text-[12px] font-medium text-ui-fg-2">
                Topics <span className="font-normal text-ui-muted">· one per line</span>
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  value={angle}
                  onChange={(e) => setAngle(e.target.value)}
                  placeholder="Angle (optional)"
                  aria-label="Angle for suggested topics (optional)"
                  className={cx(inputCls, "h-7 w-40 py-0 text-[13px]")}
                />
                <Button size="sm" disabled={suggestBusy} onClick={suggestTopics}>
                  {suggestBusy ? "Thinking…" : "Suggest topics"}
                </Button>
              </div>
            </div>
            <textarea
              id="ai-topics"
              data-autofocus
              value={topicsText}
              onChange={(e) => setTopicsText(e.target.value)}
              rows={5}
              placeholder={"Why voice-first beats app-switching for daily planning\nHow a personal knowledge graph ends the productivity-app graveyard"}
              className={cx(inputCls, "resize-y font-mono text-[13px] leading-relaxed")}
            />
          </div>
          {genDrafts.length === 0 ? <p className="py-6 text-center text-[13px] text-ui-muted">Drafts you generate show up here</p> : queue}
        </div>
      </Drawer>

      {/* ── Editor ──────────────────────────────────────────────────────── */}
      <Drawer
        open={modal === "write" && !!editor}
        onClose={requestCloseEditor}
        title={editor?.id ? "Edit post" : "New post"}
        subtitle={editor ? `${editor.status === "published" ? "Live" : "Draft"} · /blog/${editor.slug || slugify(editor.title) || "…"}` : undefined}
        width={1100}
        footer={
          editor && (
            <div className="flex flex-col gap-2">
              {error && (
                <p role="alert" className="text-[13px] text-ui-bad">
                  {error}
                </p>
              )}
              {askClose ? (
                <div className="flex flex-wrap items-center justify-end gap-2" role="group" aria-label="Unsaved changes">
                  <span className="mr-auto text-[13px] text-ui-fg">You have unsaved changes</span>
                  <Button variant="danger" onClick={closeModal}>
                    Discard changes
                  </Button>
                  <Button variant="primary" autoFocus onClick={() => setAskClose(false)}>
                    Keep editing
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {editor.id != null && (
                    <span className="mr-auto">
                      <Confirm
                        label="Delete post"
                        prompt="Delete for good?"
                        confirmLabel="Delete"
                        danger
                        disabled={busy}
                        onConfirm={async () => {
                          if (await doDelete(editor.id!)) closeModal();
                        }}
                      />
                    </span>
                  )}
                  <Button variant="ghost" onClick={requestCloseEditor}>
                    Cancel
                  </Button>
                  {editor.status === "published" ? (
                    <>
                      <Confirm
                        variant="secondary"
                        label="Unpublish to draft"
                        prompt="Take it offline?"
                        confirmLabel="Unpublish"
                        disabled={busy}
                        onConfirm={() => save("draft")}
                      />
                      <Button variant="primary" disabled={busy} onClick={() => save("published")}>
                        {busy ? "Saving…" : "Update live post"}
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button disabled={busy} onClick={() => save("draft")}>
                        {busy ? "Saving…" : "Save as draft"}
                      </Button>
                      <Confirm variant="primary" label="Publish" prompt="Make it live now?" confirmLabel="Publish" disabled={busy} onConfirm={() => save("published")} />
                    </>
                  )}
                </div>
              )}
            </div>
          )
        }
      >
        {editor && (
          <div className="flex flex-col gap-4">
            <Segmented
              label="Editor view"
              size="md"
              options={[
                { value: "write", label: "Write" },
                { value: "preview", label: "Preview" },
              ]}
              value={tab}
              onChange={setTab}
            />
            {tab === "write" ? (
              <div className="grid gap-5 lg:grid-cols-3">
                <div className="flex min-w-0 flex-col gap-3 lg:col-span-2">
                  <input
                    data-autofocus
                    value={editor.title}
                    onChange={(e) => setEditor((s) => s && { ...s, title: e.target.value, slug: s.slugTouched ? s.slug : slugify(e.target.value) })}
                    aria-label="Post title"
                    placeholder="Post title"
                    className="w-full rounded-md border border-transparent bg-transparent px-1 text-[22px] font-semibold leading-8 text-ui-fg placeholder:text-ui-muted hover:border-ui-line focus:border-ui-accent focus:outline-none"
                  />
                  <textarea
                    value={editor.body_md}
                    onChange={(e) => set("body_md", e.target.value)}
                    rows={24}
                    aria-label="Post body (Markdown)"
                    className={cx(inputCls, "min-h-[360px] resize-y px-3 py-2.5 font-mono text-[13px] leading-relaxed")}
                    placeholder={"Start writing in Markdown…\n\n## A heading\n\nA paragraph with **bold**, a [link](https://xyra.dev), and a list:\n\n- point one\n- point two"}
                  />
                </div>
                <div className="flex min-w-0 flex-col gap-3">
                  <div className="flex flex-col gap-3 rounded-[10px] border border-ui-line p-3.5">
                    <Field label="Slug" hint="url">
                      <input
                        value={editor.slug}
                        onChange={(e) => setEditor((s) => s && { ...s, slug: slugify(e.target.value), slugTouched: true })}
                        className={cx(inputCls, "font-mono text-[12px]")}
                        placeholder="url-segment"
                      />
                    </Field>
                    <Field label="Excerpt" hint="index + meta fallback">
                      <textarea value={editor.excerpt} onChange={(e) => set("excerpt", e.target.value)} rows={3} className={cx(inputCls, "resize-y text-[13px]")} placeholder="One or two sentences." />
                    </Field>
                    <Field label="Tags" hint="comma-separated">
                      <input value={editor.tags} onChange={(e) => set("tags", e.target.value)} className={inputCls} placeholder="productivity, ai, voice" />
                    </Field>
                    <Field label="Cover image URL">
                      <input value={editor.cover_image} onChange={(e) => set("cover_image", e.target.value)} className={cx(inputCls, "text-[12px]")} placeholder="https://…" />
                    </Field>
                    <Field label="Author">
                      <input value={editor.author} onChange={(e) => set("author", e.target.value)} className={inputCls} />
                    </Field>
                  </div>
                  <div className="flex flex-col gap-3 rounded-[10px] border border-ui-line p-3.5">
                    <h3 className="text-[13px] font-semibold text-ui-fg">SEO</h3>
                    <Field label="SEO title" hint={`${editor.seo_title.length}/60`}>
                      <input value={editor.seo_title} onChange={(e) => set("seo_title", e.target.value)} className={inputCls} placeholder="Defaults to the title" />
                    </Field>
                    <Field label="Meta description" hint={`${editor.seo_description.length}/155`}>
                      <textarea
                        value={editor.seo_description}
                        onChange={(e) => set("seo_description", e.target.value)}
                        rows={3}
                        className={cx(inputCls, "resize-y text-[13px]")}
                        placeholder="Defaults to the excerpt"
                      />
                    </Field>
                  </div>
                </div>
              </div>
            ) : (
              // The preview is the public post, so it keeps the site's paper + type (not admin tokens).
              <div className="mx-auto w-full max-w-3xl rounded-[10px] border border-ui-line bg-warm-white p-6 sm:p-8">
                {tagList.length > 0 && (
                  <div className="mb-4 flex flex-wrap gap-2">
                    {tagList.map((t) => (
                      <span key={t} className="font-[family-name:var(--font-jetbrains)] text-[10px] uppercase tracking-[0.14em] text-accent-dark">
                        {t}
                      </span>
                    ))}
                  </div>
                )}
                <h1 className="font-[family-name:var(--font-playfair)] text-4xl leading-[1.06] text-ink">{editor.title || "Untitled"}</h1>
                {editor.excerpt && <p className="mt-4 font-[family-name:var(--font-eb-garamond)] text-xl leading-relaxed text-ink-light">{editor.excerpt}</p>}
                <div className="mt-8">
                  {editor.body_md.trim() ? <PostBody markdown={editor.body_md} /> : <p className="italic text-ink-light">Nothing to preview yet.</p>}
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </>
  );
}

