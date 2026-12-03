"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { LogOut, Menu, Monitor, Moon, Sun } from "lucide-react";
import { NAV, currentNav } from "./nav";
import { Drawer } from "./Drawer";
import { cx } from "./cx";

// The admin frame: grouped sidebar on desktop, top bar + slide-in nav on
// phones. Pages render their own <Page>/<PageHeader> (title + range control)
// inside it. Auth is NOT handled here: the admin layout only renders the shell
// for a valid admin cookie, and every page still runs its own check.

export const THEME_KEY = "xyra-admin-theme";
type Theme = "system" | "light" | "dark";

function Wordmark() {
  return (
    <Link href="/admin/analytics" className="flex items-baseline gap-2 rounded-md">
      <span className="font-serif text-[19px] font-semibold leading-none text-ui-fg">xyra</span>
      <span className="text-[12px] font-medium text-ui-muted">admin</span>
    </Link>
  );
}

function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  const current = currentNav(pathname);
  return (
    <nav aria-label="Admin sections" className="flex flex-col gap-5">
      {NAV.map((group) => (
        <div key={group.label}>
          <p className="px-2.5 pb-1 text-[12px] font-medium text-ui-muted">{group.label}</p>
          <ul className="flex flex-col gap-px">
            {group.items.map((item) => {
              const active = current?.key === item.key;
              return (
                <li key={item.key}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "block rounded-md px-2.5 py-[5px] text-[14px] leading-5 transition-colors",
                      active ? "bg-ui-fg font-medium text-ui-surface" : "text-ui-fg-2 hover:bg-ui-sunken hover:text-ui-fg",
                    )}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    try {
      const t = localStorage.getItem(THEME_KEY);
      if (t === "light" || t === "dark") setTheme(t);
    } catch {
      /* storage blocked: stay on system */
    }
  }, []);
  const cycle = useCallback(() => {
    setTheme((t) => {
      const next: Theme = t === "system" ? "light" : t === "light" ? "dark" : "system";
      const root = document.querySelector<HTMLElement>(".ui-root");
      if (root) {
        if (next === "system") delete root.dataset.theme;
        else root.dataset.theme = next;
      }
      try {
        if (next === "system") localStorage.removeItem(THEME_KEY);
        else localStorage.setItem(THEME_KEY, next);
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);
  return [theme, cycle];
}

function FooterControls({ compact = false }: { compact?: boolean }) {
  const [theme, cycle] = useTheme();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const Icon = theme === "light" ? Sun : theme === "dark" ? Moon : Monitor;
  const themeLabel = theme === "system" ? "Theme: system" : theme === "light" ? "Theme: light" : "Theme: dark";

  async function logout() {
    setBusy(true);
    try {
      await fetch("/api/admin/logout", { method: "POST" });
    } catch {
      /* fall through to refresh either way */
    }
    router.refresh();
  }

  const btn = "flex items-center gap-2 rounded-md px-2.5 py-[5px] text-[13px] text-ui-fg-2 hover:bg-ui-sunken hover:text-ui-fg disabled:opacity-50";
  return (
    <div className={cx("flex", compact ? "flex-row gap-1" : "flex-col gap-px")}>
      <button type="button" onClick={cycle} className={btn} aria-label={`${themeLabel}. Change theme`}>
        <Icon size={15} aria-hidden="true" />
        {!compact && <span>{themeLabel.replace("Theme: ", "").replace(/^./, (c) => c.toUpperCase())} theme</span>}
      </button>
      <button type="button" onClick={logout} disabled={busy} className={btn}>
        <LogOut size={15} aria-hidden="true" />
        {!compact && <span>{busy ? "Logging out…" : "Log out"}</span>}
        {compact && <span className="sr-only">Log out</span>}
      </button>
    </div>
  );
}

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "";
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const current = currentNav(pathname);
  useEffect(() => setMenuOpen(false), [pathname]);

  return (
    <div className="min-h-screen">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-ui-surface focus:px-3 focus:py-2 focus:text-[13px]"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[208px] flex-col border-r border-ui-line bg-ui-canvas px-3 pb-3 pt-5 lg:flex" data-lenis-prevent>
        <div className="px-2.5 pb-6">
          <Wordmark />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <NavLinks pathname={pathname} />
        </div>
        <div className="border-t border-ui-line pt-3">
          <FooterControls />
        </div>
      </aside>

      {/* Phone / tablet top bar */}
      <div className="sticky top-0 z-30 flex h-12 items-center gap-3 border-b border-ui-line bg-ui-canvas/95 px-4 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className="-ml-1.5 rounded-md p-1.5 text-ui-fg-2 hover:bg-ui-sunken"
          aria-label="Open menu"
          aria-expanded={menuOpen}
        >
          <Menu size={18} aria-hidden="true" />
        </button>
        <Wordmark />
        {current && <span className="truncate text-[14px] font-medium text-ui-fg-2">/ {current.label}</span>}
      </div>
      <Drawer open={menuOpen} onClose={closeMenu} title={<Wordmark />} side="left" width={280} footer={<FooterControls />}>
        <NavLinks pathname={pathname} onNavigate={closeMenu} />
      </Drawer>

      <div className="lg:pl-[208px]">{children}</div>
    </div>
  );
}
