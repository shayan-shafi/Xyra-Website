"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { docHref } from "@/lib/docsModel";

// Docs search: ⌘K or "/" opens it, typing filters titles, summaries and
// sections (every word must match), ↑ ↓ pick, ↵ opens. No index, no library:
// the docs are small enough to filter in the browser.

type Item = { slug: string; title: string; summary: string | null; section: string };

export function matchDocs(items: Item[], q: string): Item[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return items.slice(0, 8);
  const scored = items
    .map((it) => {
      const title = it.title.toLowerCase();
      const hay = `${title} ${(it.summary ?? "").toLowerCase()} ${it.section.toLowerCase()}`;
      if (!words.every((w) => hay.includes(w))) return null;
      const score = words.reduce((s, w) => s + (title.includes(w) ? 2 : 1), 0);
      return { it, score };
    })
    .filter((x): x is { it: Item; score: number } => x !== null)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, 12).map((x) => x.it);
}

export default function Search({ items, base }: { items: Item[]; base: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const hits = useMemo(() => matchDocs(items, q), [items, q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement | null)?.closest("input, textarea, [contenteditable=true]");
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (open) {
      setSel(0);
      setTimeout(() => input.current?.focus(), 0);
    }
  }, [open]);

  const go = (it: Item | undefined) => {
    if (it) window.location.href = docHref(base, `/${it.slug}`);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full max-w-[440px] items-center gap-2.5 rounded-full border border-doc-ink/[0.12] bg-doc-card/80 px-4 py-2 text-left text-[14px] text-doc-faint transition-colors hover:border-doc-ink/30"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <span className="flex-1">search</span>
        <kbd className="hidden rounded-md border border-doc-ink/[0.12] px-1.5 text-[11px] text-doc-muted sm:inline">/</kbd>
      </button>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/50 px-4 pt-[12vh] backdrop-blur-[2px]" onClick={() => setOpen(false)}>
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-doc-ink/10 bg-doc-canvas shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <input
              ref={input}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setSel(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setSel((s) => Math.min(s + 1, hits.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setSel((s) => Math.max(s - 1, 0));
                } else if (e.key === "Enter") go(hits[sel]);
              }}
              placeholder="search: claude, memories, canvas…"
              aria-label="search docs"
              className="w-full border-b border-doc-ink/10 bg-transparent px-5 py-4 text-[16px] text-doc-ink outline-none placeholder:text-doc-faint"
            />
            <ul className="max-h-[50vh] overflow-y-auto py-2">
              {hits.length === 0 ? (
                <li className="px-5 py-3 text-[14px] text-doc-muted">nothing matches. try fewer words.</li>
              ) : (
                hits.map((it, i) => (
                  <li key={it.slug}>
                    <button
                      type="button"
                      onMouseEnter={() => setSel(i)}
                      onClick={() => go(it)}
                      className={`block w-full px-5 py-2.5 text-left ${i === sel ? "bg-doc-ink/[0.04]" : ""}`}
                    >
                      <span className="block text-[15px] text-doc-ink">{it.title}</span>
                      <span className="block truncate text-[13px] text-doc-muted">
                        {it.section}
                        {it.summary ? ` · ${it.summary}` : ""}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
