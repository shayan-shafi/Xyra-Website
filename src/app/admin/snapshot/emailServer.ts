import { TREND_METRICS, type TrendMetric } from "@/lib/kpiDefs";
import { buildInvestorEmailHtml, buildInvestorEmailText, INVESTOR_FROM, INVESTOR_FROM_NAME } from "@/lib/investorEmail";
import { investorEmailInput, type ComposerFields } from "./emailInput";
import { loadSnapshot, type SnapshotPayload } from "./load";

// Server side of the investor email (send + test-send routes): read the
// composer fields from the request, re-read the numbers for the same range,
// and build the email with the same builder the page previews with. HTML from
// the browser is never used.

export const INVESTOR_SENDER = `${INVESTOR_FROM_NAME} <${INVESTOR_FROM}>`;

export type BuiltEmail = { subject: string; html: string; text: string; payload: SnapshotPayload };

const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export function readFields(body: Record<string, unknown>): ComposerFields {
  const metric = TREND_METRICS.find((t) => t.key === body.chartMetric)?.key ?? ("accounts" as TrendMetric);
  const ids = Array.isArray(body.shippedIds) ? body.shippedIds.filter((x): x is number => typeof x === "number" && Number.isFinite(x)) : null;
  return {
    subject: str(body.subject, 200).trim(),
    intro: str(body.intro, 5000),
    signoff: str(body.signoff, 500),
    chartMetric: metric,
    shippedIds: ids,
  };
}

export async function buildEmailFromBody(body: Record<string, unknown>): Promise<BuiltEmail | { error: string }> {
  const fields = readFields(body);
  if (!fields.subject) return { error: "Subject is required." };
  const payload = await loadSnapshot({
    range: typeof body.range === "string" ? body.range : null,
    start: typeof body.start === "string" ? body.start : null,
    end: typeof body.end === "string" ? body.end : null,
  });
  if (payload.range.error) return { error: payload.range.error };
  const input = investorEmailInput({ snapshot: payload.snapshot, weekly: payload.weekly, shipped: payload.shipped, activity: payload.activity, fields });
  return { subject: fields.subject, html: buildInvestorEmailHtml(input), text: buildInvestorEmailText(input), payload };
}
