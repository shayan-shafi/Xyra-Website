import { fmtInt } from "../_ui/format";
import type { HomeInsight, HomeJourney } from "./homepage";

// The homepage, top to bottom, in plain words (homepage.ts builds the numbers).
// Each row: how many homepage visits saw that part, and how many of those
// pressed Start, so you can see where people stop and which part convinces.

const pct = (n: number) => `${Math.round(n)}%`;
const secs = (n: number) => (n >= 60 ? `${Math.floor(n / 60)}m ${n % 60}s` : `${n}s`);

const DOT: Record<HomeInsight["tone"], string> = { bad: "bg-ui-bad", good: "bg-ui-good", info: "bg-ui-muted" };

export function HomeJourneyView({ j, insights }: { j: HomeJourney; insights: HomeInsight[] }) {
  if (j.visits === 0) return <p className="py-4 text-center text-[13px] text-ui-muted">No homepage visits in this period</p>;
  const steps = j.steps.filter((s) => s.saw > 0);
  return (
    <div className="flex flex-col gap-5">
      <p className="text-[14px] leading-relaxed text-ui-fg">
        <b>{fmtInt(j.visits)}</b> visits to the homepage. <b>{fmtInt(j.pressedStart)}</b> of them pressed Start ({pct(j.startPct)}).
        {j.timed > 0 && (
          <>
            {" "}Half left within <b>{secs(j.medianSec)}</b>.
          </>
        )}
      </p>

      <div>
        <h3 className="mb-1 text-[13px] font-semibold text-ui-fg">How far down people get</h3>
        <p className="mb-2 text-[12px] text-ui-muted">
          Each part of the homepage, top to bottom. “Saw it” counts a visit once that part was on screen. “Pressed Start” is of the visits that saw it, so a high number there means that part helps.
        </p>
        <div className="mb-1 flex items-center gap-3 text-[12px] font-medium text-ui-muted">
          <span className="flex-1 px-2.5">Part of the page</span>
          <span className="w-24 text-right">Saw it</span>
          <span className="w-28 text-right">Then pressed Start</span>
        </div>
        <ul className="flex flex-col gap-1">
          {steps.map((s) => (
            <li key={s.section} className="flex items-center gap-3">
              <div className="relative flex h-8 min-w-0 flex-1 items-center overflow-hidden rounded-[4px]">
                <div className="absolute inset-y-0 left-0 rounded-[4px]" style={{ width: `${Math.max(0.5, s.pct)}%`, background: "rgb(var(--ui-accent) / 0.14)" }} aria-hidden="true" />
                <span className="relative truncate px-2.5 text-[13px] text-ui-fg">
                  {s.label}
                  {s.hint && <span className="text-ui-muted"> · {s.hint}</span>}
                </span>
              </div>
              <span className="ui-num w-24 shrink-0 text-right text-[13px] text-ui-fg">
                <b>{pct(s.pct)}</b> <span className="text-[12px] text-ui-muted">({fmtInt(s.saw)})</span>
              </span>
              <span className="ui-num w-28 shrink-0 text-right text-[13px] text-ui-fg">
                {s.saw >= 10 ? pct(s.startPct) : "—"} <span className="text-[12px] text-ui-muted">({fmtInt(s.pressedStart)})</span>
              </span>
            </li>
          ))}
        </ul>
        {j.topOnly > 0 && (
          <p className="mt-2 text-[12px] text-ui-muted">
            {fmtInt(j.topOnly)} visits ({pct((j.topOnly / j.visits) * 100)}) never scrolled past the top; {pct(j.startPctTopOnly)} of them pressed Start.
          </p>
        )}
      </div>

      {insights.length > 0 && (
        <div>
          <h3 className="mb-2 text-[13px] font-semibold text-ui-fg">What this tells you</h3>
          <ul className="flex flex-col gap-3">
            {insights.map((x, i) => (
              <li key={i} className="flex gap-2.5">
                <span className={`mt-[7px] h-2 w-2 shrink-0 rounded-full ${DOT[x.tone]}`} aria-hidden="true" />
                <div className="min-w-0 text-[13px] leading-relaxed">
                  <p className="text-ui-fg">{x.text}</p>
                  {x.tryThis && (
                    <p className="text-ui-fg-2">
                      <span className="font-semibold">Try:</span> {x.tryThis}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
