import { SMALL_N, fmtPct } from "../_ui";
import type { CurvePoint } from "./metrics";

// "Still using xyra after signing up": one bar per checkpoint, drawn on a
// fixed 0–100% track (unlike BarList, which scales to the biggest row), so
// 17% looks like 17%. Under SMALL_N people the value is "3 of 7", not a %.

export default function StillUsing({ points }: { points: CurvePoint[] }) {
  return (
    <ul className="flex flex-col gap-1.5" aria-label="Share of people still using xyra after signing up">
      {points.map((p) => {
        const r = p.of ? p.kept / p.of : null;
        const small = p.of > 0 && p.of < SMALL_N;
        return (
          <li key={p.key} className="flex items-center gap-3">
            <span className="w-[104px] shrink-0 text-[13px] text-ui-fg-2">{p.label}</span>
            <div className="relative h-7 min-w-0 flex-1 overflow-hidden rounded-[4px] bg-ui-sunken" aria-hidden="true">
              {r !== null && <div className="absolute inset-y-0 left-0 rounded-[4px] bg-ui-accent" style={{ width: `${Math.max(1, r * 100)}%`, opacity: small ? 0.45 : 0.85 }} />}
            </div>
            <span className="ui-num w-14 shrink-0 text-right text-[13px] font-medium text-ui-fg">
              {r === null ? "—" : small ? `${p.kept} of ${p.of}` : fmtPct(r, 0)}
            </span>
            <span className="ui-num hidden w-24 shrink-0 text-right text-[12px] text-ui-muted sm:block">
              {p.of === 0 ? "too new" : small ? "few people" : `${p.kept} of ${p.of}`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
