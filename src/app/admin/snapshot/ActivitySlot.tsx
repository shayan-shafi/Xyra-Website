"use client";

import { useState } from "react";
import { Section } from "../_ui";
import { ActivityLog } from "../_activity/ActivityLog";
import type { DayWindow } from "@/lib/kpiWindows";

// ── "What we did" ────────────────────────────────────────────────────────────
// The growth-activity log for this window (posts, DMs, replies…: /admin/activity,
// src/lib/growthActivity.ts). `items` are the same lines the investor email's
// "what we did" section uses (snapshot/activity.ts), read on the server; the
// log below lets you add to it without leaving the page (reload to see new
// numbers in the lines and the email).

export type ActivitySlotProps = {
  window: DayWindow & { label: string };
  items: { text: string; detail?: string | null }[];
};

export default function ActivitySlot({ window, items }: ActivitySlotProps) {
  const [open, setOpen] = useState(false);
  return (
    <Section
      title="What we did"
      info="Growth work logged on the Activity tab or by the daily review: posts, DMs sent, replies, comments. These lines go into the investor update."
      aside={
        <button type="button" onClick={() => setOpen((o) => !o)} className="text-xs font-medium text-ui-muted underline-offset-2 hover:text-ui-fg hover:underline">
          {open ? "Hide log" : "Log activity"}
        </button>
      }
    >
      {items.length ? (
        <ul className="space-y-1.5 text-sm text-ui-fg">
          {items.map((it, i) => (
            <li key={i} className="flex gap-2">
              <span aria-hidden className="text-ui-muted">·</span>
              <span>
                {it.text}
                {it.detail ? <span className="text-ui-muted"> — {it.detail}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ui-muted">Nothing logged for {window.label}. Log posts, DMs and replies here or on the Activity tab; they show up in the update.</p>
      )}
      {open ? (
        <div className="mt-4 border-t border-ui-line pt-4">
          <ActivityLog from={window.fromDay} to={window.toDay} />
        </div>
      ) : null}
    </Section>
  );
}
