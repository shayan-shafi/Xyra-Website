"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check } from "lucide-react";
import { Button, InfoTip, buttonClass, cx } from "../../_ui";

// Local building blocks for Email Ops (and its Groups page). Kept here, not in
// _ui, so this tab doesn't touch the shared kit; each is listed as a proposed
// kit addition in the redesign report: form fields, an inline confirm, a
// numbered step card, and a one-line status message.

export const inputCls =
  "w-full rounded-md border border-ui-line-strong bg-ui-surface px-2.5 py-1.5 text-[14px] leading-5 text-ui-fg placeholder:text-ui-muted disabled:opacity-50";
export const selectCls =
  "rounded-md border border-ui-line-strong bg-ui-surface px-2 py-1 text-[13px] leading-5 text-ui-fg disabled:opacity-50";

/** Label (+ optional ⓘ and required star) over a control. Help text goes in the ⓘ, never under the field. */
export function Field({
  label,
  info,
  required,
  missing,
  htmlFor,
  children,
  aside,
}: {
  label: string;
  info?: ReactNode;
  required?: boolean;
  /** Required and still empty: marks the label. */
  missing?: boolean;
  htmlFor?: string;
  children: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-center gap-1.5">
        <label htmlFor={htmlFor} className="text-[13px] font-medium text-ui-fg-2">
          {label}
          {required && (
            <span className={cx("ml-0.5", missing ? "text-ui-bad" : "text-ui-muted")} aria-hidden="true">
              *
            </span>
          )}
          {required && <span className="sr-only"> (required{missing ? ", empty" : ""})</span>}
        </label>
        {info && <InfoTip label={label}>{info}</InfoTip>}
        {aside && <div className="ml-auto text-[12px] text-ui-muted">{aside}</div>}
      </div>
      {children}
    </div>
  );
}

/**
 * A button that asks before it acts. First press shows a one-line question
 * with the consequence spelled out, and a confirm + cancel pair. Focus lands
 * on Cancel (so a double Enter never confirms); Esc cancels.
 */
export function ConfirmButton({
  children,
  question,
  confirmLabel,
  onConfirm,
  variant = "secondary",
  confirmVariant = "danger",
  size = "sm",
  disabled,
  className,
}: {
  children: ReactNode;
  question: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  confirmVariant?: "primary" | "danger";
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
}) {
  const [asking, setAsking] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<HTMLButtonElement>(null);
  const qid = useId();

  useEffect(() => {
    if (asking) cancelRef.current?.focus();
  }, [asking]);

  function close(refocus = true) {
    setAsking(false);
    if (refocus) requestAnimationFrame(() => openerRef.current?.focus());
  }

  if (!asking) {
    return (
      <button ref={openerRef} type="button" disabled={disabled} className={buttonClass(variant, size, className)} onClick={() => setAsking(true)}>
        {children}
      </button>
    );
  }
  return (
    <div
      role="group"
      aria-labelledby={qid}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
      className="flex w-full flex-wrap items-center gap-2 rounded-md border border-ui-line-strong bg-ui-sunken px-2.5 py-1.5"
    >
      <span id={qid} className="min-w-0 flex-1 text-[13px] text-ui-fg">
        {question}
      </span>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button
          variant={confirmVariant}
          size="sm"
          onClick={() => {
            close(false);
            onConfirm();
          }}
        >
          {confirmLabel}
        </Button>
        <button ref={cancelRef} type="button" className={buttonClass("ghost", "sm")} onClick={() => close()}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** One numbered step of the composer: number (✓ when done) · title · aside, then the body. */
export function Step({
  id,
  n,
  title,
  done,
  info,
  aside,
  children,
  className,
}: {
  id: string;
  n: number;
  title: string;
  done?: boolean;
  info?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const hid = useId();
  return (
    <section id={id} aria-labelledby={hid} className={cx("min-w-0 scroll-mt-16 rounded-[10px] border border-ui-line bg-ui-surface", className)}>
      <header className="flex min-h-[44px] flex-wrap items-center gap-x-2.5 gap-y-1 px-4 pt-3 sm:px-5">
        <span
          className={cx(
            "inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold",
            done ? "bg-ui-good-bg text-ui-good" : "bg-ui-sunken text-ui-fg-2",
          )}
          aria-hidden="true"
        >
          {done ? <Check size={13} strokeWidth={2.5} /> : n}
        </span>
        <h2 id={hid} className="flex items-center gap-1.5 text-[14px] font-semibold text-ui-fg">
          <span className="sr-only">Step {n}: </span>
          {title}
          {done && <span className="sr-only"> (done)</span>}
          {info && <InfoTip label={title}>{info}</InfoTip>}
        </h2>
        {aside && <div className="ml-auto flex items-center gap-2 text-[13px] text-ui-muted">{aside}</div>}
      </header>
      <div className="px-4 pb-4 pt-2 sm:px-5 sm:pb-5">{children}</div>
    </section>
  );
}

export type Flash = { tone: "good" | "bad" | "info"; text: string };

/** One-line result of the last action, announced to screen readers. */
export function FlashLine({ flash, className }: { flash: Flash | null; className?: string }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={cx(
        "text-[13px]",
        !flash && "sr-only",
        flash?.tone === "good" && "text-ui-good",
        flash?.tone === "bad" && "text-ui-bad",
        flash?.tone === "info" && "text-ui-fg-2",
        className,
      )}
    >
      {flash?.text ?? ""}
    </p>
  );
}
