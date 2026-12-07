// CORS for the few site routes that app.xyra.dev calls from the browser
// (/api/handoff/claim after a sign-up, /api/handoff from a shared node's join
// page on a phone). Local dev ports are allowed so the app can be walked locally.

const ALLOWED_ORIGIN = /^(https:\/\/app\.xyra\.dev|http:\/\/localhost:\d+|http:\/\/127\.0\.0\.1:\d+)$/;

export function appCors(request: Request): Record<string, string> {
  const origin = request.headers.get("origin") ?? "";
  if (!ALLOWED_ORIGIN.test(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}
