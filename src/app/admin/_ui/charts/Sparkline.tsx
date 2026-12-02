// Tiny trend line for KPI tiles. Pure SVG, no axes, no interaction (the tile's
// main chart carries detail). Current period in the accent, optional previous
// period as a muted line behind it. Last point gets a dot. `partialLast`
// draws the final segment dotted (today isn't over yet).

export function Sparkline({
  values,
  prev,
  width = 112,
  height = 32,
  partialLast = false,
  label,
}: {
  values: number[];
  prev?: number[];
  width?: number;
  height?: number;
  partialLast?: boolean;
  /** Accessible summary, e.g. "MRR over the last 30 days, $380 to $412". */
  label?: string;
}) {
  if (values.length < 2) return null;
  const all = prev ? values.concat(prev) : values;
  const max = Math.max(...all);
  const min = Math.min(0, ...all);
  const span = max - min || 1;
  const pad = 3;
  const x = (i: number, n: number) => pad + (i / (n - 1)) * (width - pad * 2);
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - pad * 2);
  const path = (vs: number[]) => vs.map((v, i) => `${i ? "L" : "M"}${x(i, vs.length).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const flat = max === min;
  const n = values.length;
  const solid = partialLast ? values.slice(0, n - 1) : values;
  const lastX = x(n - 1, n);
  const lastY = y(values[n - 1]);

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className="block overflow-visible"
    >
      {prev && prev.length > 1 && (
        <path d={path(prev)} fill="none" style={{ stroke: "rgb(var(--ui-series-prev))" }} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      )}
      {!flat && (
        <path
          d={`${path(values)}L${lastX},${height - pad}L${x(0, n)},${height - pad}Z`}
          style={{ fill: "rgb(var(--ui-accent) / 0.10)" }}
        />
      )}
      <path
        d={path(solid)}
        fill="none"
        style={{ stroke: flat ? "rgb(var(--ui-muted))" : "rgb(var(--ui-accent))" }}
        strokeWidth={1.75}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {partialLast && (
        <path
          d={`M${x(n - 2, n)},${y(values[n - 2])}L${lastX},${lastY}`}
          fill="none"
          style={{ stroke: "rgb(var(--ui-accent))" }}
          strokeWidth={1.75}
          strokeDasharray="2 3"
          strokeLinecap="round"
        />
      )}
      <circle cx={lastX} cy={lastY} r={2.75} style={{ fill: flat ? "rgb(var(--ui-muted))" : "rgb(var(--ui-accent))", stroke: "rgb(var(--ui-surface))" }} strokeWidth={1.5} />
    </svg>
  );
}
