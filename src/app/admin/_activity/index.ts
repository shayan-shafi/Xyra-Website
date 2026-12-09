// The growth activity log, for any admin page (/admin/activity, the Snapshot).
//   <ActivityLog from to initial? />           client: quick-add, rows, totals
//   <ActivitySummary totals setupNeeded? />    server-friendly totals + lines
// Data: loadGrowthActivity({ fromIso, toIso }) in @/lib/growthActivity.
export { ActivityLog, type ActivityData } from "./ActivityLog";
export { ActivitySummary, SetupNotice } from "./ActivitySummary";
