"use client";

import { useState } from "react";
import { CohortGrid, EmptyState, Section, Segmented, type CohortRow } from "../_ui";
import StillUsing from "./StillUsing";
import Takeaway from "./Takeaway";
import type { CurvePoint } from "./metrics";

// "Still using xyra after signing up": the simple curve up top, the full
// signup-cohort grid tucked under Details. Both are computed on the server
// (metrics.stillUsing / cohortGrid); this only switches week/month grids.

type Grid = { periods: string[]; rows: CohortRow[] };

export default function CohortSection({
  points,
  what,
  todo,
  week,
  month,
}: {
  points: CurvePoint[];
  what: string;
  todo?: string;
  week: Grid;
  month: Grid;
}) {
  const [grain, setGrain] = useState<"week" | "month">("week");
  const g = grain === "week" ? week : month;
  return (
    <Section
      id="cohorts"
      title="Still using xyra after signing up"
      info="Share of people who used xyra (in the app, or through a connected AI) that long after signing up. Each bar only counts people who signed up long enough ago."
      detailsLabel="By signup week"
      details={
        <>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <p className="flex-1 text-[13px] text-ui-muted">Row = people who signed up that {grain}; box = share who used xyra that many weeks later. 2/4 = small group, * = still running.</p>
            <Segmented
              label="Group by"
              value={grain}
              onChange={setGrain}
              options={[
                { value: "week", label: "Week" },
                { value: "month", label: "Month" },
              ]}
            />
          </div>
          {g.rows.length === 0 ? (
            <EmptyState compact title="No signups in this period" />
          ) : (
            <CohortGrid rows={g.rows.slice(0, grain === "week" ? 12 : 8)} periods={g.periods.map((p) => p.replace("Wk ", "") + " wk")} />
          )}
        </>
      }
    >
      <Takeaway what={what} todo={todo} />
      <StillUsing points={points} />
    </Section>
  );
}
