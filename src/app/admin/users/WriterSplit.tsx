"use client";

import { useState } from "react";
import { InfoTip, Segmented, SplitBar } from "../_ui";
import { WRITER_LABEL, WRITER_WINDOWS, type Writer, type WriterWindow } from "./usage";
import { WRITER_COLOR, WRITER_HINT } from "./ui";

// "Who writes the memories", switchable between the last 7 / 30 / 60 / 90 days
// and all time. Counts memories (facts + notes) still in people's brains.
export default function WriterSplit({ windows }: { windows: Record<WriterWindow, Record<Writer, number>> }) {
  const [win, setWin] = useState<WriterWindow>("30");
  const w = windows[win];
  const label = WRITER_WINDOWS.find((x) => x.key === win)!.label;
  return (
    <div className="flex flex-col gap-1.5">
      <Segmented
        label="Time window"
        value={win}
        onChange={setWin}
        options={WRITER_WINDOWS.map((x) => ({ value: x.key, label: x.key === "all" ? "All" : `${x.key}d` }))}
      />
      <SplitBar
        title={win === "all" ? "Who writes the memories, all time" : `Who wrote the memories saved in the last ${label}`}
        parts={(["hand", "ai", "connector"] as const).map((k) => ({ key: k, label: WRITER_LABEL[k], n: w[k], color: WRITER_COLOR[k] }))}
        empty={`No memories saved in the last ${label}`}
      />
      <p className="text-[12px] text-ui-muted">
        All real accounts <InfoTip label="Who writes the memories">{WRITER_HINT}</InfoTip>
      </p>
    </div>
  );
}
