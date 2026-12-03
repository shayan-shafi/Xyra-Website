"use client";

import { useState } from "react";
import {
  FunnelChart,
  Section,
  Segmented,
  count,
  type FunnelStep,
} from "../_ui";
import { biggestDrop, type PathFunnel, type PathKey } from "./steps";

// The one funnel, with an All · Phone · Laptop switch in the section header.
// All three paths arrive precomputed from the server, so switching is instant
// and needs no request. The flagged drop is the same one "Do this" names
// (biggestDrop skips the always-huge Visitors → Pressed Start drop).

const OPTIONS: { value: PathKey; label: string }[] = [
  { value: "all", label: "All" },
  { value: "phone", label: "Phone" },
  { value: "laptop", label: "Laptop" },
];

export function FunnelSwitch({ paths, info }: { paths: Record<PathKey, PathFunnel>; info: string }) {
  const [path, setPath] = useState<PathKey>("all");
  const p = paths[path];
  const drop = biggestDrop(p.steps);
  const steps: FunnelStep[] = [...p.steps, ...p.side.map((s) => ({ ...s, side: true }))];
  return (
    <Section
      id="funnel"
      title="Funnel"
      info={info}
      aside={
        <Segmented
          label="Path"
          value={path}
          onChange={setPath}
          options={OPTIONS.map((o) => ({ ...o, count: paths[o.value].steps[0]?.n ?? undefined }))}
        />
      }
    >
      <FunnelChart steps={steps} drop={drop && { index: drop.index, lost: drop.lost }} />
    </Section>
  );
}
