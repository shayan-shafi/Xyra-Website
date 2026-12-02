import type { ReactNode } from "react";
import { cx } from "./cx";

// Empty is information, not an apology: one line saying what's true, one line
// (optional) saying what would change it, and at most one action.

export function EmptyState({
  title,
  hint,
  action,
  icon,
  compact = false,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cx("flex flex-col items-center justify-center text-center", compact ? "py-6" : "py-12")}>
      {icon && <div className="mb-2 text-ui-muted">{icon}</div>}
      <p className="text-[14px] font-medium text-ui-fg-2">{title}</p>
      {hint && <p className="mt-0.5 max-w-[42ch] text-[13px] text-ui-muted">{hint}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
