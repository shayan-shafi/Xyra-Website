// agent_tokens (app database) holds outside-AI connections AND the iPhone
// home-screen widget's own key (mobile/src/lib/widgetToken.ts on the app's
// feat/board-widgets: name "iPhone widget", prefix xyra_wgt_, used by
// app.xyra.dev/api/widget to refresh boards and tick to-dos). The widget is the
// person's own phone, not an AI, and it refreshes on its own, so its rows are
// never an "AI connected", never "their AI" activity, and its last_used_at is
// not a sign the person did anything. Every admin read of agent_tokens filters
// through this.

const NOT_AN_AI = new Set(["iphone widget"]);

export function isWidgetToken(name: string | null | undefined): boolean {
  return NOT_AN_AI.has((name ?? "").trim().toLowerCase());
}

/** Drop the widget's key from agent_tokens rows. */
export function aiTokensOnly<T extends { name?: string | null }>(rows: T[]): T[] {
  return rows.filter((r) => !isWidgetToken(r.name));
}
