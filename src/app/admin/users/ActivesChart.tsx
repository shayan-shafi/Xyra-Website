"use client";

import { useMemo, useState } from "react";
import { Input, Section, Segmented, TrendChart } from "../_ui";
import { MODE_LABEL } from "./ui";
import { activeBuckets, autoGrain, dayIso, dayNum, type ActivityDays, type Grain } from "./actives";

// Active accounts over a picked range: presets or custom dates, by day, week
// or month. Each person counts once per bar, by how they used xyra in it.

const PRESETS = [
  { value: "7", label: "7d", days: 7 },
  { value: "30", label: "30d", days: 30 },
  { value: "60", label: "60d", days: 60 },
  { value: "90", label: "90d", days: 90 },
  { value: "182", label: "6mo", days: 182 },
  { value: "365", label: "1y", days: 365 },
  { value: "all", label: "All", days: null },
  { value: "custom", label: "Custom", days: null },
] as const;
type Preset = (typeof PRESETS)[number]["value"];

const GRAIN_TITLE: Record<Grain, string> = { day: "Daily actives", week: "Weekly actives", month: "Monthly actives" };

export default function ActivesChart({ activity, active30 }: { activity: ActivityDays; active30: number }) {
  const first = useMemo(() => {
    let m = activity.today;
    for (const u of activity.users) for (const d of [...u.a, ...u.i, ...(u.s === null ? [] : [u.s])]) if (d >= 0 && d < m) m = d;
    return m;
  }, [activity]);
  const [preset, setPreset] = useState<Preset>("60");
  const [start, setStart] = useState(dayIso(activity.start, activity.today - 59));
  const [end, setEnd] = useState(dayIso(activity.start, activity.today));
  const [grainPick, setGrainPick] = useState<Grain | "auto">("auto");

  const p = PRESETS.find((x) => x.value === preset)!;
  let from: number, to: number;
  if (preset === "custom") {
    from = Math.max(0, dayNum(activity.start, start || dayIso(activity.start, first)));
    to = Math.min(activity.today, dayNum(activity.start, end || dayIso(activity.start, activity.today)));
  } else {
    to = activity.today;
    from = p.days === null ? first : Math.max(0, to - p.days + 1);
  }
  const span = to - from + 1;
  const grain: Grain = grainPick === "auto" ? autoGrain(span) : grainPick;
  const data = useMemo(() => activeBuckets(activity, from, to, grain).map((b) => ({ x: b.label, app: b.app, both: b.both, ai: b.ai, signups: b.signups })), [activity, from, to, grain]);
  const tooMany = data.length > 400;

  return (
    <Section
      title={GRAIN_TITLE[grain]}
      info="Each person counts once per bar, by how they used xyra in it: by hand in xyra, only their AI, or both. AI reads only stamp a connection's latest call, so older bars undercount AI-only use. Real accounts only."
      aside={<span className="ui-num">{active30} in 30d</span>}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented
          label="Range"
          value={preset}
          onChange={(v) => {
            if (v === "custom" && preset !== "custom") {
              setStart(dayIso(activity.start, from));
              setEnd(dayIso(activity.start, to));
            }
            setPreset(v);
          }}
          options={PRESETS.map((x) => ({ value: x.value, label: x.label }))}
        />
        <Segmented
          label="Count by"
          value={grainPick}
          onChange={setGrainPick}
          options={[
            { value: "auto", label: "Auto" },
            { value: "day", label: "Day" },
            { value: "week", label: "Week" },
            { value: "month", label: "Month" },
          ]}
        />
        {preset === "custom" && (
          <span className="flex basis-full flex-wrap items-center gap-1.5 text-[12px] text-ui-fg-2">
            <Input
              type="date"
              size="sm"
              aria-label="From"
              value={start}
              min={dayIso(activity.start, first)}
              max={end || undefined}
              onChange={(e) => setStart(e.target.value)}
            />
            to
            <Input
              type="date"
              size="sm"
              aria-label="To"
              value={end}
              min={start || undefined}
              max={dayIso(activity.start, activity.today)}
              onChange={(e) => setEnd(e.target.value)}
            />
          </span>
        )}
      </div>
      {tooMany ? (
        <p className="text-[13px] text-ui-muted">Too many bars for this range by day. Pick Week or Month.</p>
      ) : (
        <TrendChart
          data={data}
          x="label"
          height={200}
          series={[
            { key: "app", label: MODE_LABEL.app, kind: "bar", color: 1 },
            { key: "both", label: MODE_LABEL.both, kind: "bar", color: 6 },
            { key: "ai", label: MODE_LABEL.ai, kind: "bar", color: 3 },
            { key: "signups", label: "New accounts", kind: "line", color: "other" },
          ]}
          label={`${GRAIN_TITLE[grain]} by how they used xyra, ${dayIso(activity.start, from)} to ${dayIso(activity.start, to)}`}
        />
      )}
    </Section>
  );
}
