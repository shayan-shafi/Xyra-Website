"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button, type ButtonVariant } from "./Button";
import { inputCls } from "./Field";
import { cx } from "./cx";

// The one confirm in the admin. Anything that sends, publishes, deletes or
// overwrites asks first, inline, right where you pressed:
//
//   <ConfirmButton question="Delete this group for good?" confirmLabel="Delete" onConfirm={del}>Delete</ConfirmButton>
//
// First press swaps the button for a one-line question + [confirm] [Cancel].
// Focus lands on Cancel, so a double Enter never confirms; Esc cancels and
// focus goes back to the button.
//
// Type-to-confirm (real sends): pass `phrase`. The question then carries an
// input; the confirm button unlocks only when the phrase is typed exactly,
// and onConfirm gets the typed text (the server re-checks it). Focus starts in
// the input, because typing is the whole point.

export function ConfirmButton({
  children,
  question,
  confirmLabel,
  onConfirm,
  variant = "secondary",
  confirmVariant = "danger",
  cancelLabel = "Cancel",
  size = "sm",
  phrase,
  block = false,
  disabled,
  className,
}: {
  /** The opener's label. */
  children: ReactNode;
  /** One line that names the consequence: "Email 31 people now? This can't be undone." */
  question: ReactNode;
  confirmLabel: ReactNode;
  onConfirm: (typed: string) => void;
  variant?: ButtonVariant;
  confirmVariant?: "primary" | "secondary" | "danger";
  cancelLabel?: string;
  size?: "sm" | "md";
  /** Type-to-confirm: the exact text to type. */
  phrase?: string;
  /** Take the full row (inside forms and step cards). */
  block?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const openerRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const qid = useId();
  const inputId = useId();
  const ok = !phrase || typed === phrase;

  useEffect(() => {
    if (!asking) return;
    if (phrase) inputRef.current?.focus();
    else cancelRef.current?.focus();
  }, [asking, phrase]);

  function close(refocus = true) {
    setAsking(false);
    setTyped("");
    if (refocus) requestAnimationFrame(() => openerRef.current?.focus());
  }

  function confirm() {
    if (!ok) return;
    const t = typed;
    close(false);
    onConfirm(t);
  }

  if (!asking) {
    return (
      <Button ref={openerRef} variant={variant} size={size} disabled={disabled} className={cx(block && "w-full", className)} onClick={() => setAsking(true)}>
        {children}
      </Button>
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
      className={cx(
        "max-w-full flex-wrap items-center gap-2 rounded-md border border-ui-line-strong bg-ui-sunken px-2.5 py-1.5",
        block ? "flex w-full" : "inline-flex",
        className,
      )}
    >
      <span id={qid} className="min-w-0 flex-1 text-[13px] text-ui-fg">
        {question}
      </span>
      {phrase && (
        <span className="flex w-full flex-col gap-1">
          <label htmlFor={inputId} className="text-[12px] text-ui-fg-2">
            Type <code className="font-mono font-medium text-ui-fg">{phrase}</code> to confirm
          </label>
          <input
            ref={inputRef}
            id={inputId}
            className={cx(inputCls, "font-mono")}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                confirm();
              }
            }}
            placeholder={phrase}
            autoComplete="off"
            spellCheck={false}
          />
        </span>
      )}
      <span className={cx("flex shrink-0 items-center gap-1.5", phrase && "w-full")}>
        <Button variant={confirmVariant} size="sm" disabled={!ok} className={cx(phrase && "flex-1")} onClick={confirm}>
          {confirmLabel}
        </Button>
        <Button ref={cancelRef} variant="ghost" size="sm" onClick={() => close()}>
          {cancelLabel}
        </Button>
      </span>
    </div>
  );
}
