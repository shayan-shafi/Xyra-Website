"use client";

import { useState } from "react";
import { Button, Drawer, Fields, Segmented, Tooltip } from "../_ui";

// The interactive bits of the kit page (need client state).

export function SegmentedDemo() {
  const [v, setV] = useState<"accounts" | "waitlist">("accounts");
  const [g, setG] = useState<"week" | "month">("week");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Segmented
        label="Roster view"
        value={v}
        onChange={setV}
        options={[
          { value: "accounts", label: "Accounts", count: 44 },
          { value: "waitlist", label: "Waitlist", count: 312 },
        ]}
      />
      <Segmented label="Cohort grain" size="md" value={g} onChange={setG} options={[{ value: "week", label: "Week" }, { value: "month", label: "Month" }]} />
    </div>
  );
}

export function DrawerDemo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setOpen(true)}>Open drawer</Button>
        <Tooltip content="Tooltips hold the definition, so the page never needs a paragraph.">
          <span tabIndex={0} className="rounded text-[13px] text-ui-fg-2 underline decoration-dotted underline-offset-4">
            Hover or focus me
          </span>
        </Tooltip>
      </div>
      <Drawer open={open} onClose={() => setOpen(false)} title="maya@example.com" subtitle="Signed up Nov 28 · via X">
        <Fields
          items={[
            { label: "Plan", value: "Pro · $8/mo" },
            { label: "First AI connected", value: "Claude · 12m after signup" },
            { label: "Memories", value: "214" },
            { label: "Last active", value: "2h ago" },
            { label: "User ID", value: "usr_8f2a91c0", mono: true },
          ]}
        />
      </Drawer>
    </>
  );
}
