"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { docHref } from "@/lib/docsModel";

// The docs sidebar: sections in reading order, the current page in ink.
// On a phone it folds into a "menu" button above the page.

type Group = { section: string; pages: { slug: string; title: string }[] };

export default function Sidebar({ groups, base }: { groups: Group[]; base: string }) {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const current = pathname.replace(/^\/docs(?=\/|$)/, "").replace(/^\/+/, "");

  const list = (
    <nav aria-label="docs" className="space-y-7 text-[14px]">
      <a href={docHref(base, "/")} className={`block ${current === "" ? "text-[#141414] font-medium" : "text-[#6b6a68] hover:text-[#141414]"}`}>
        who are you?
      </a>
      {groups.map((g) => (
        <div key={g.section}>
          <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-[#9b9a97]">{g.section}</p>
          <ul className="space-y-1.5">
            {g.pages.map((p) => {
              const on = current === p.slug;
              return (
                <li key={p.slug}>
                  <a
                    href={docHref(base, `/${p.slug}`)}
                    aria-current={on ? "page" : undefined}
                    className={`block leading-snug transition-colors ${on ? "font-medium text-[#141414]" : "text-[#6b6a68] hover:text-[#141414]"}`}
                  >
                    {p.title}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  return (
    <>
      <div className="lg:hidden">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          className="mb-6 rounded-full border border-black/15 bg-white/70 px-3.5 py-1.5 text-[13px] text-[#141414]"
        >
          {open ? "close menu" : "menu"}
        </button>
        {open && <div className="mb-10 rounded-2xl border border-black/10 bg-white/80 p-5">{list}</div>}
      </div>
      <aside className="hidden lg:block lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:pb-10 lg:pr-4">{list}</aside>
    </>
  );
}
