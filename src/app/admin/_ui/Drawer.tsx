"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { cx } from "./cx";

// Side panel for detail ("row → drawer") and the mobile nav. Rendered in place
// (not portalled) so it inherits .ui-root tokens; position: fixed covers the
// viewport. Modal: Esc closes, focus moves in and is trapped, and returns to
// the opener on close. data-lenis-prevent stops the site's smooth scroller
// from eating wheel events inside the panel.

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Drawer({
  open,
  onClose,
  title,
  subtitle,
  side = "right",
  width = 480,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  subtitle?: ReactNode;
  side?: "right" | "left";
  width?: number;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const titleId = useId();
  // Keep the latest onClose without re-running the open/close effect when a
  // parent passes a new function each render.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const el = panel.current;
    (el?.querySelector<HTMLElement>("[data-autofocus]") ?? el)?.focus();

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !el) return;
      const nodes = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((n) => n.offsetParent !== null);
      if (nodes.length === 0) {
        e.preventDefault();
        return;
      }
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      if (opener.current instanceof HTMLElement) opener.current.focus();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50" data-lenis-prevent>
      <div className="absolute inset-0" style={{ background: "rgb(var(--ui-scrim))" }} onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx(
          "absolute top-0 bottom-0 flex w-full flex-col bg-ui-surface outline-none",
          side === "right" ? "right-0 border-l border-ui-line" : "left-0 border-r border-ui-line",
        )}
        style={{ maxWidth: width, boxShadow: "var(--ui-shadow-pop)" }}
      >
        <header className="flex items-start gap-3 border-b border-ui-line px-5 py-4">
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="truncate text-[15px] font-semibold leading-6 text-ui-fg">
              {title}
            </h2>
            {subtitle && <p className="truncate text-[13px] text-ui-muted">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-1.5 rounded-md p-1.5 text-ui-muted hover:bg-ui-sunken hover:text-ui-fg"
            aria-label="Close"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4" data-lenis-prevent>
          {children}
        </div>
        {footer && <footer className="border-t border-ui-line px-5 py-3">{footer}</footer>}
      </div>
    </div>
  );
}

/** Label/value pairs for drawer bodies. Values right-aligned, tabular. */
export function Fields({ items }: { items: { label: ReactNode; value: ReactNode; mono?: boolean }[] }) {
  return (
    <dl className="divide-y divide-ui-line">
      {items.map((f, i) => (
        <div key={i} className="flex items-baseline justify-between gap-4 py-2 text-[13px]">
          <dt className="shrink-0 text-ui-muted">{f.label}</dt>
          <dd className={cx("min-w-0 truncate text-right text-ui-fg ui-num", f.mono && "font-mono text-[12px]")}>{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}
