"use client";

import { useState } from "react";
import { CohortGrid, EmptyState, Section, Segmented, type CohortRow } from "../_ui";

// Signup cohorts × weeks since signup, week or month cohorts. Both grids are
// computed on the server (metrics.cohortGrid); this only switches between them.

type Grid = { periods: string[]; rows: CohortRow[] };

export default function CohortSection({ week, month }: { week: Grid; month: Grid }) {
  const [grain, setGrain] = useState<"week" | "month">("week");
  const g = grain === "week" ? week : month;
  return (
    <Section
      id="cohorts"
      title="Who comes back, by signup cohort"
      info="Share of each cohort active in that week of their life (Wk 1 = days 7–13). App opens and outside-AI use count. * = some people haven't reached that week; blank = nobody has."
      aside={
        <Segmented
          label="Cohort size"
          value={grain}
          onChange={setGrain}
          options={[
            { value: "week", label: "Week" },
            { value: "month", label: "Month" },
          ]}
        />
      }
    >
      {g.rows.length === 0 ? (
        <EmptyState compact title="No signups in this period" />
      ) : (
        <CohortGrid rows={g.rows.slice(0, grain === "week" ? 12 : 8)} periods={g.periods} />
      )}
    </Section>
  );
}
