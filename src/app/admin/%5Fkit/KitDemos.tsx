"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import {
  Button,
  CellStack,
  Chip,
  ConfirmButton,
  DataTable,
  Drawer,
  Field,
  Fields,
  Input,
  Popover,
  Segmented,
  Select,
  StatusLine,
  Tooltip,
  type Row,
  type Status,
} from "../_ui";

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

/** ConfirmButton: the two-step confirm and the type-to-confirm send. Nothing is sent. */
export function ConfirmDemo() {
  const [status, setStatus] = useState<Status | null>(null);
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <ConfirmButton question="Delete this draft for good?" confirmLabel="Delete" onConfirm={() => setStatus({ tone: "good", text: "Deleted (demo, nothing happened)" })}>
          Delete
        </ConfirmButton>
        <ConfirmButton
          variant="ghost"
          confirmVariant="primary"
          question="Make it live now?"
          confirmLabel="Publish"
          onConfirm={() => setStatus({ tone: "info", text: "Published (demo)" })}
        >
          Publish
        </ConfirmButton>
      </div>
      <ConfirmButton
        block
        size="md"
        variant="danger"
        phrase="SEND UPDATE"
        question="Email 31 people now? It can't be undone."
        confirmLabel="Send to 31 people"
        onConfirm={(typed) => setStatus({ tone: "good", text: `Typed “${typed}” (demo, nothing sent)` })}
      >
        Send to 31 people…
      </ConfirmButton>
      <StatusLine status={status} />
    </div>
  );
}

/** Popover + Chip: the filter toolbar pattern (Growth, Users). */
export function FilterDemo() {
  const [on, setOn] = useState<Record<string, boolean>>({ active: true });
  const [src, setSrc] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {[
        ["active", "Active", 19],
        ["cooling", "Cooling", 6],
        ["dormant", "Dormant", 4],
      ].map(([k, label, n]) => (
        <Chip key={k} on={!!on[k as string]} onClick={() => setOn((o) => ({ ...o, [k as string]: !o[k as string] }))}>
          {label} <span className="ui-num opacity-70">{n}</span>
        </Chip>
      ))}
      <Popover
        label="More filters"
        button={
          <>
            <SlidersHorizontal size={14} aria-hidden="true" /> More filters
          </>
        }
      >
        <div className="grid gap-2.5">
          <Field label="Source">
            <Select value={src} onChange={(e) => setSrc(e.target.value)}>
              <option value="">All sources</option>
              <option value="x">X</option>
              <option value="reddit">Reddit</option>
            </Select>
          </Field>
          <Field label="Joined from">
            <Input type="date" />
          </Field>
        </div>
      </Popover>
    </div>
  );
}

const PICK = [
  { id: "maya", name: "Maya Chen", email: "maya@example.com", refs: 6 },
  { id: "jordan", name: "Jordan Patel", email: "jordan@example.com", refs: 3 },
  { id: "sam", name: "Sam Rivera", email: "sam@example.com", refs: 0 },
];

/** DataTable with selection (checkbox never clicks the row) and onRowClick. */
export function SelectionDemo() {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [opened, setOpened] = useState<string | null>(null);
  const rows: Row[] = PICK.map((p) => ({
    id: p.id,
    selectLabel: `Select ${p.email}`,
    cells: { who: <CellStack primary={p.name} secondary={p.email} />, refs: p.refs },
    sort: { who: p.name, refs: p.refs },
  }));
  return (
    <div>
      <DataTable
        columns={[
          { key: "who", header: "Person", sortable: true },
          { key: "refs", header: "Refs", numeric: true, sortable: true },
        ]}
        rows={rows}
        caption="Selection demo"
        selection={{ selected, onChange: setSelected }}
        onRowClick={(r) => setOpened(r.id)}
      />
      <p className="px-4 py-2 text-[12px] text-ui-muted sm:px-5">
        {selected.size} selected{opened ? ` · last opened ${opened}` : ""}
      </p>
    </div>
  );
}
