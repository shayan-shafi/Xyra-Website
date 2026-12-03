import type { ReactNode } from "react";

// One line under a section title: what the numbers say, then what to do.
// Never more than a sentence each.

export default function Takeaway({ what, todo }: { what: ReactNode; todo?: ReactNode }) {
  return (
    <p className="mb-3 text-[13px] leading-5 text-ui-fg-2">
      {what}
      {todo && <span className="font-medium text-ui-fg"> → {todo}</span>}
    </p>
  );
}
