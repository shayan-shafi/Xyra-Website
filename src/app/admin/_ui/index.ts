// Admin design system. Import from "@/app/admin/_ui".
// Spec: docs/admin-design/SPEC.md · Live preview: /admin/_kit
export { AdminShell } from "./AdminShell";
export { Page, PageHeader, Overview } from "./Page";
export { RangeControl, type RangeOption } from "./RangeControl";
export { KpiTile, KpiRow, type KpiTileProps } from "./KpiTile";
export { Delta, deltaTone, type DeltaProps, type DeltaFormat } from "./Delta";
export { ActionList, ActionRow, doThis, type Action } from "./ActionList";
export { DraftEmailButton, stageDraft } from "./DraftEmailButton";
export {
  PLAYBOOKS,
  ROSTER_PLAYBOOK,
  TRACKER_PLAYBOOK,
  emailDraft,
  draftRecipients,
  playbook,
  type EmailDraft,
  type DraftRecipient,
  type PlaybookKey,
  type Playbook,
} from "./emailDraft";
export { Card, Section, Details, Grid, Stack, Step } from "./Card";
export { DataTable, CellStack, type Column, type Row, type Selection } from "./DataTable";
export { Drawer, Fields } from "./Drawer";
export { Tooltip, InfoTip } from "./Tooltip";
export { Pill, SourceBadge, Swatch, DotLabel, sourceColor, sourceName, sourceLabel, SOURCE_SLOT, UNKNOWN_SOURCES, UNKNOWN_LABEL, type Tone } from "./Badge";
export { EmptyState, NotConnected, LoadError } from "./EmptyState";
export { Skeleton, KpiSkeleton, TableSkeleton, PageSkeleton } from "./Skeleton";
export { Button, ButtonLink, buttonClass, type ButtonProps, type ButtonVariant } from "./Button";
export { ConfirmButton } from "./Confirm";
export { Field, Input, Select, Textarea, inputCls, selectCls } from "./Field";
export { Popover } from "./Popover";
export { StatusLine, type Status } from "./StatusLine";
export { Notice } from "./Notice";
export { Segmented } from "./Segmented";
export { Sparkline } from "./charts/Sparkline";
export { TrendChart, type TrendSeries, type TrendPoint, type TrendMarker } from "./charts/TrendChart";
export { BarList, type BarListItem } from "./charts/BarList";
export { FunnelChart, funnelDrop, PENDING_LABEL, PENDING_NOTE, type FunnelStep, type FunnelDrop } from "./charts/FunnelChart";
export { DayStrip, HourStrip } from "./charts/ActivityStrip";
export { SplitBar, SPLIT_NONE, type SplitPart } from "./charts/SplitBar";
export { Timeline, type TimelineStep } from "./Timeline";
export { Chip } from "./Chip";
export { Approx } from "./Approx";
export { CohortGrid, type CohortRow, type CohortCell } from "./charts/CohortGrid";
export * from "./format";
export { cx } from "./cx";
