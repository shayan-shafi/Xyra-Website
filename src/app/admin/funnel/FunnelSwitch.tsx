"use client";

import { useState } from "react";
import { Section } from "../_ui/Card";
import { Segmented } from "../_ui/Segmented";
import { FunnelSteps } from "./FunnelSteps";
import { biggestDrop, type PathFunnel, type PathKey } from "./steps";

// The one funnel, with an All · Phone · Laptop switch in the section header.
// All three paths arrive precomputed from the server, so switching is instant
// and needs no request.

const OPTIONS: { value: PathKey; label: string }[] = [
  { value: "all", label: "All" },
  { value: "phone", label: "Phone" },
  { value: "laptop", label: "Laptop" },
];

export function FunnelSwitch({ paths, info }: { paths: Record<PathKey, PathFunnel>; info: string }) {
  const [path, setPath] = useState<PathKey>("all");
  const p = paths[path];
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
      <FunnelSteps steps={p.steps} side={p.side} drop={biggestDrop(p.steps)} />
    </Section>
  );
}
