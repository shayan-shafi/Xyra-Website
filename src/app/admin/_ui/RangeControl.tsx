"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "./Button";
import { Field, Input } from "./Field";
import { Popover } from "./Popover";
import { cx } from "./cx";

// Period picker for the page header. A segmented row of short presets that
// writes ?<param>=<key> (other params are kept), plus an optional custom
// start/end popover (writes ?start=&end=, Chicago dates, end exclusive — the
// convention analytics/data.ts resolveWindow() already reads).
//
// Server pages pass plain data (no functions), so this works from any page:
//   <RangeControl options={[{ key: "30", label: "30d" }, …]} value={range} />

export type RangeOption = { key: string; label: string; title?: string };

export function RangeControl({
  options,
  value,
  param = "range",
  custom,
  label = "Period",
}: {
  options: RangeOption[];
  /** Current key, or "custom" when a start/end range is active. */
  value: string;
  param?: string;
  /** Enable the custom range popover; pass the active start/end (YYYY-MM-DD). */
  custom?: { start?: string | null; end?: string | null };
  label?: string;
}) {
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(custom?.start ?? "");
  const [end, setEnd] = useState(custom?.end ?? "");

  function hrefFor(key: string) {
    const next = new URLSearchParams(params?.toString() ?? "");
    next.set(param, key);
    next.delete("start");
    next.delete("end");
    return `${pathname}?${next.toString()}`;
  }

  function applyCustom() {
    if (!start || !end) return;
    const next = new URLSearchParams(params?.toString() ?? "");
    next.delete(param);
    next.set("start", start);
    next.set("end", end);
    setOpen(false);
    router.push(`${pathname}?${next.toString()}`);
  }

  const seg = "relative px-2.5 py-1 text-[13px] leading-5 font-medium rounded-[5px] transition-colors whitespace-nowrap";
  const on = "bg-ui-surface text-ui-fg shadow-[0_0_0_1px_rgb(var(--ui-line-strong))]";
  const off = "text-ui-fg-2 hover:text-ui-fg";

  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full items-center gap-0.5 rounded-md bg-ui-sunken p-0.5">
      {options.map((o) => (
        <Link
          key={o.key}
          href={hrefFor(o.key)}
          scroll={false}
          title={o.title}
          aria-current={value === o.key ? "true" : undefined}
          className={cx(seg, value === o.key ? on : off)}
        >
          {o.label}
        </Link>
      ))}
      {custom && (
        <Popover
          label="Custom range"
          open={open}
          onOpenChange={setOpen}
          width={320}
          buttonClassName={cx(seg, value === "custom" ? on : off)}
          button={value === "custom" && custom.start && custom.end ? `${custom.start.slice(5)} → ${custom.end.slice(5)}` : "Custom"}
        >
          <div className="grid grid-cols-2 gap-2">
            <Field label="From">
              <Input type="date" size="sm" value={start} max={end || undefined} onChange={(e) => setStart(e.target.value)} />
            </Field>
            <Field label="To (not incl.)">
              <Input type="date" size="sm" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-[12px] text-ui-muted">Chicago time</span>
            <Button variant="primary" size="sm" onClick={applyCustom} disabled={!start || !end}>
              Apply
            </Button>
          </div>
        </Popover>
      )}
    </div>
  );
}
