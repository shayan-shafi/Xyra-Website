import { cx } from "../cx";

// A person's activity at a glance, small enough for a table cell.
//   DayStrip   one cell per day (first 7 days): filled = active, empty = not,
//              dashed = still to come. `titles` names each cell (default
//              "Day 1"…), e.g. "Today" for a last-7-days strip.
//   HourStrip  72 hour-of-life cells in three day groups: filled = active that
//              hour, outlined = still to come.

export function DayStrip({ days, label, titles }: { days: (boolean | null)[]; label?: string; titles?: string[] }) {
  const active = days.filter(Boolean).length;
  const future = days.filter((d) => d === null).length;
  return (
    <span
      role="img"
      aria-label={label ?? `Active on ${active} of their first ${days.length} days${future ? `, ${future} still to come` : ""}`}
      className="inline-flex items-center gap-[3px] align-middle"
    >
      {days.map((d, i) => (
        <span
          key={i}
          title={`${titles?.[i] ?? `Day ${i + 1}`}: ${d === null ? "not yet" : d ? "active" : "not active"}`}
          className={cx(
            "h-3.5 w-2 rounded-[2px]",
            d === true && "bg-ui-accent",
            d === false && "bg-ui-sunken ring-1 ring-inset ring-ui-line",
            d === null && "border border-dashed border-ui-line-strong",
          )}
        />
      ))}
    </span>
  );
}

export function HourStrip({ hours, ageHours }: { hours: number[]; ageHours: number }) {
  const active = new Set(hours);
  const CELL = 4, GAP = 1, DAY_GAP = 5, H = 14;
  const x = (h: number) => h * (CELL + GAP) + Math.floor(h / 24) * DAY_GAP;
  return (
    <svg
      viewBox={`0 0 ${x(71) + CELL} ${H}`}
      preserveAspectRatio="none"
      role="img"
      aria-label={`Active in ${hours.length} of the first 72 hours`}
      className="block w-full"
      style={{ maxWidth: x(71) + CELL, minWidth: 180, height: H }}
    >
      {Array.from({ length: 72 }, (_, h) => {
        const future = h > ageHours;
        return (
          <rect
            key={h}
            x={x(h)}
            y={0}
            width={CELL}
            height={H}
            rx={1}
            style={{
              fill: active.has(h) ? "rgb(var(--ui-accent))" : future ? "transparent" : "rgb(var(--ui-sunken))",
              stroke: future ? "rgb(var(--ui-line-strong))" : "none",
            }}
            strokeWidth={future ? 0.5 : 0}
          />
        );
      })}
    </svg>
  );
}
