import {
  CHANNELS,
  CHANNEL_LABEL,
  GROWTH_ACTIVITY_SQL,
  KINDS,
  KIND_LABEL,
  activitySummaryLines,
  personName,
  type ActivityTotals,
} from "@/lib/growthActivityShared";
import { Notice } from "../_ui/Notice";
import { cx } from "../_ui/cx";

// Totals of the growth activity log for a window: one small tile per channel
// (its total and the kinds under it), then the summary lines ("38 Instagram
// DMs sent (Shayan), 9 replies") ready for an update. No hooks, so it renders
// on the server (Snapshot) or inside the client ActivityLog.
//
//   const a = await loadGrowthActivity({ fromIso, toIso });
//   <ActivitySummary totals={a.totals} setupNeeded={a.setupNeeded} />

export function SetupNotice() {
  return (
    <Notice tone="warn">
      The activity log needs a one-time setup: run <code className="font-mono text-[12px]">{GROWTH_ACTIVITY_SQL}</code> in the site Supabase project.
    </Notice>
  );
}

export function ActivitySummary({
  totals,
  setupNeeded = false,
  lines = true,
  className,
}: {
  totals: ActivityTotals;
  setupNeeded?: boolean;
  /** Show the written summary lines under the tiles. */
  lines?: boolean;
  className?: string;
}) {
  if (setupNeeded) return <SetupNotice />;
  const channels = CHANNELS.filter((c) => (totals.byChannel[c] ?? 0) > 0).sort((a, b) => (totals.byChannel[b] ?? 0) - (totals.byChannel[a] ?? 0));
  if (channels.length === 0) return <p className={cx("text-[13px] text-ui-muted", className)}>Nothing logged in this period yet.</p>;
  const people = Object.entries(totals.byPerson).sort((a, b) => b[1] - a[1]);
  const text = activitySummaryLines(totals);
  return (
    <div className={cx("flex flex-col gap-3", className)}>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {channels.map((c) => {
          const kinds = totals.detail[c] ?? {};
          const parts = KINDS.map((k) => [k, Object.values(kinds[k] ?? {}).reduce((a, b) => a + b, 0)] as const).filter(([, n]) => n > 0);
          return (
            <div key={c} className="min-w-0 rounded-md border border-ui-line bg-ui-sunken/40 px-3 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-[13px] font-medium text-ui-fg-2">{CHANNEL_LABEL[c]}</span>
                <span className="ui-num text-[18px] font-semibold text-ui-fg">{(totals.byChannel[c] ?? 0).toLocaleString("en-US")}</span>
              </div>
              <ul className="mt-1 flex flex-col text-[12px] text-ui-muted">
                {parts.map(([k, n]) => (
                  <li key={k} className="flex justify-between gap-2">
                    <span className="truncate">{KIND_LABEL[k]}</span>
                    <span className="ui-num">{n.toLocaleString("en-US")}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
      {people.length > 1 && (
        <p className="text-[12px] text-ui-muted">
          {people.map(([p, n]) => `${personName(p)} ${n.toLocaleString("en-US")}`).join(" · ")} · {totals.days} {totals.days === 1 ? "day" : "days"} logged
        </p>
      )}
      {lines && text.length > 0 && (
        <ul className="flex list-disc flex-col gap-0.5 pl-5 text-[13px] text-ui-fg">
          {text.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
