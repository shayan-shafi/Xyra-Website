import type { ReactNode } from "react";
import { cx } from "./cx";

// A filter toggle (aria-pressed): status chips over a roster, the "Include"
// sections of an email. Ink when on, like the selected nav item. Client
// components only, since it takes an onClick.

export function Chip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={onClick}
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-[12px] font-medium leading-5 transition-colors",
        on ? "border-ui-fg bg-ui-fg text-ui-surface" : "border-ui-line bg-ui-surface text-ui-fg-2 hover:border-ui-line-strong hover:text-ui-fg",
      )}
    >
      {children}
    </button>
  );
}
