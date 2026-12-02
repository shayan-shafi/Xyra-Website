// Admin design system. Import from "@/app/admin/_ui".
// Spec: docs/admin-design/SPEC.md · Live preview: /admin/_kit
export { AdminShell } from "./AdminShell";
export { Page, PageHeader, Overview } from "./Page";
export { RangeControl, type RangeOption } from "./RangeControl";
export { KpiTile, KpiRow, type KpiTileProps } from "./KpiTile";
export { Delta, deltaTone, type DeltaProps, type DeltaFormat } from "./Delta";
export { ActionList, doThis, type Action } from "./ActionList";
export { Card, Section, Details, Grid, Stack } from "./Card";
export { DataTable, CellStack, type Column, type Row } from "./DataTable";
export { Drawer, Fields } from "./Drawer";
export { Tooltip, InfoTip } from "./Tooltip";
export { Pill, SourceBadge, Swatch, sourceColor, sourceName, SOURCE_SLOT, UNKNOWN_SOURCES, UNKNOWN_LABEL, type Tone } from "./Badge";
export { EmptyState } from "./EmptyState";
export { Skeleton, KpiSkeleton, TableSkeleton, PageSkeleton } from "./Skeleton";
export { Button, ButtonLink, buttonClass } from "./Button";
export { Notice } from "./Notice";
export { Segmented } from "./Segmented";
export { Sparkline } from "./charts/Sparkline";
export { TrendChart, type TrendSeries, type TrendPoint } from "./charts/TrendChart";
export { BarList, type BarListItem } from "./charts/BarList";
export { FunnelChart, type FunnelStep } from "./charts/FunnelChart";
export { CohortGrid, type CohortRow, type CohortCell } from "./charts/CohortGrid";
export * from "./format";
export { cx } from "./cx";
