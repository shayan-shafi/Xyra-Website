import { cx } from "./cx";

// The one-line result of the last thing you did ("Saved", "Couldn't load:
// …"), announced to screen readers. Always mounted (empty = visually hidden)
// so the live region is in place before the first message.

export type Status = { tone: "good" | "bad" | "info"; text: string };

export function StatusLine({ status, className }: { status: Status | null; className?: string }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={cx(
        "text-[13px]",
        !status && "sr-only",
        status?.tone === "good" && "text-ui-good",
        status?.tone === "bad" && "text-ui-bad",
        status?.tone === "info" && "text-ui-fg-2",
        // layout classes only apply when visible (w-full on an sr-only box would overflow the page)
        status && className,
      )}
    >
      {status?.text ?? ""}
    </p>
  );
}
