// Which AI a brain connection is (users/activation.ts classifyAi) and which
// apps someone connected (users/apps.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { AI_APPS, aiFromUri, buildActivation, classifyAi, normalizeAiApp } from "../src/app/admin/users/activation.ts";
import { aiForName, aiOverview, appsOverview, buildAppConnections, normalizeAppProvider, spans } from "../src/app/admin/users/apps.ts";

test("normalizeAiApp: names AIs by what they call themselves", () => {
  const cases = {
    "Claude": "claude",
    "claude code": "claude",
    "claude-ai": "claude",
    "Anthropic/ClaudeAI": "claude",
    "ChatGPT": "chatgpt",
    "openai-mcp": "chatgpt",
    "Custom GPT": "chatgpt",
    "codex-mcp-client": "codex",
    "OpenAI Codex": "codex",
    "cursor-vscode": "cursor",
    "Cursor": "cursor",
    "Visual Studio Code": "copilot",
    "GitHub Copilot": "copilot",
    "Windsurf": "windsurf",
    "Gemini": "gemini",
    "gemini-cli-mcp-client": "gemini",
    "Google": "gemini",
    "Perplexity": "perplexity",
    "Grok": "grok",
    "Grok Bot": "grok",
    "Le Chat": "mistral",
    "Mistral AI": "mistral",
    "Raycast": "raycast",
    "Zed": "zed",
    "Roo Code": "cline",
    "Cline": "cline",
    "goose": "goose",
    "Hermes": "hermes",
    "n8n": "n8n",
    "Zapier": "zapier",
    "Make": "make",
    "Poke": "poke",
    "Manus": "manus",
    "Muse": "muse",
    "Instinct": "instinct",
    "mcp-inspector": "inspector",
    "MCP Inspector": "inspector",
  };
  for (const [name, app] of Object.entries(cases)) assert.equal(normalizeAiApp(name), app, name);
  for (const name of ["my laptop", "connected app", "mcp-remote", "Dots", "remake notes", "zedd", "pokemon"]) assert.equal(normalizeAiApp(name), "other", name);
  assert.equal(normalizeAiApp("  "), null);
  assert.equal(normalizeAiApp(undefined), null);
});

test("aiFromUri: redirect hosts, app schemes, localhost", () => {
  assert.deepEqual(aiFromUri("https://claude.ai/api/mcp/auth_callback"), { app: "claude", host: "claude.ai" });
  assert.deepEqual(aiFromUri("https://chatgpt.com/connector_platform_oauth_redirect"), { app: "chatgpt", host: "chatgpt.com" });
  assert.deepEqual(aiFromUri("https://www.perplexity.ai/x"), { app: "perplexity", host: "www.perplexity.ai" });
  assert.deepEqual(aiFromUri("cursor://anysphere.cursor-retrieval/oauth/callback"), { app: "cursor", host: "cursor://" });
  assert.deepEqual(aiFromUri("vscode://vscode.github-authentication/did-authenticate"), { app: "copilot", host: "vscode://" });
  assert.deepEqual(aiFromUri("http://localhost:6274/oauth/callback"), { app: "inspector", host: "localhost:6274" });
  assert.deepEqual(aiFromUri("http://127.0.0.1:33418/"), { app: null, host: "127.0.0.1:33418" });
  assert.deepEqual(aiFromUri("https://acme.app.n8n.cloud/rest/oauth2-credential/callback"), { app: "n8n", host: "acme.app.n8n.cloud" });
  assert.deepEqual(aiFromUri("https://my-n8n.example.com/rest/oauth2-credential/callback"), { app: "n8n", host: "my-n8n.example.com" });
  // Lookalikes don't count: only the host or its subdomains.
  assert.deepEqual(aiFromUri("https://notclaude.ai/cb"), { app: null, host: "notclaude.ai" });
  assert.deepEqual(aiFromUri("not a url"), { app: null, host: null });
});

test("classifyAi: most telling signal first, raw value kept for Other", () => {
  // A typed token name loses to what the client said at initialize.
  assert.deepEqual(classifyAi({ name: "claude code", mcpClient: "cursor-vscode" }), { app: "cursor", via: "mcp client", evidence: "cursor-vscode", host: null });
  // OAuth: the registered name, then the redirect host.
  const viaName = classifyAi({ name: "ChatGPT", clientName: "ChatGPT", redirectUris: ["https://chatgpt.com/cb"] });
  assert.equal(viaName.app, "chatgpt");
  assert.equal(viaName.via, "oauth app");
  assert.equal(viaName.host, "chatgpt.com");
  const viaHost = classifyAi({ name: "connected app", clientName: "MCP Client", redirectUris: ["https://claude.ai/api/mcp/auth_callback"] });
  assert.deepEqual(viaHost, { app: "claude", via: "redirect", evidence: "claude.ai", host: "claude.ai" });
  // Grok Bot signs in through Cursor's backend: the name wins over cursor.com.
  assert.equal(classifyAi({ name: "Grok Bot", clientName: "Grok Bot", redirectUris: ["https://cursor.com/agents/oauth"] }).app, "grok");
  // client_uri counts when the redirect doesn't say.
  assert.equal(classifyAi({ name: "x", clientName: "x", redirectUris: ["http://localhost:9000/cb"], clientUri: "https://zed.dev" }).app, "zed");
  // The User-Agent is the last resort.
  assert.deepEqual(classifyAi({ name: "laptop", userAgent: "openai-mcp/1.0.0" }), { app: "chatgpt", via: "user agent", evidence: "openai-mcp/1.0.0", host: null });
  // Nothing matches: other, with the raw name to show.
  assert.deepEqual(classifyAi({ name: "Dots", clientName: "Dots", redirectUris: ["https://dots.example/cb"] }), { app: "other", via: null, evidence: "Dots", host: "dots.example" });
  assert.deepEqual(classifyAi({ name: null, mcpClient: "mcp-remote" }), { app: "other", via: null, evidence: "mcp-remote", host: null });
  assert.equal(classifyAi({}).evidence, null);
});

test("buildActivation uses the classified app, keeps the raw name", () => {
  const T0 = Date.UTC(2026, 10, 1);
  const a = buildActivation(null, { signupAt: new Date(T0).toISOString(), firsts: {}, activity: [], aiConnects: [{ name: "laptop", at: T0 + 1000, app: "cursor" }] }, T0 + 3_600_000);
  assert.equal(a.aiApp, "cursor");
  assert.equal(a.aiName, "laptop");
  const b = buildActivation(null, { signupAt: new Date(T0).toISOString(), firsts: {}, activity: [], aiConnects: [{ name: "Dots", at: T0 + 1000 }] }, T0 + 3_600_000);
  assert.equal(b.aiApp, "other");
  assert.equal(b.aiName, "Dots");
});

test("AI_APPS has one entry per classifier result and ends in other", () => {
  assert.equal(AI_APPS[AI_APPS.length - 1], "other");
  assert.equal(new Set(AI_APPS).size, AI_APPS.length);
});

const conn = (app, name, extra = {}) => ({ app, name, via: null, evidence: null, host: null, oauth: false, writes: false, connectedAt: null, lastUsedAt: null, mcpClient: null, userAgent: null, ...extra });

test("aiOverview: people per AI, and the raw names behind Other", () => {
  const o = aiOverview([
    { aiConnections: [conn("claude", "Claude"), conn("claude", "claude code"), conn("other", "Dots")] },
    { aiConnections: [conn("other", "dots"), conn("other", "laptop", { mcpClient: "mcp-remote 0.1" })] },
    { aiConnections: [] },
  ]);
  assert.deepEqual(o.apps, [{ app: "other", users: 2 }, { app: "claude", users: 1 }]);
  assert.deepEqual(o.otherNames, [{ name: "Dots", users: 2 }, { name: "laptop", users: 1 }]);
  assert.deepEqual(aiOverview([{ aiConnections: [conn("other", "", { mcpClient: "mcp-remote 0.1" })] }]).otherNames, [{ name: "mcp-remote 0.1", users: 1 }]);
  assert.equal(aiForName("Claude Code", [conn("cursor", "claude code")]), "cursor");
  assert.equal(aiForName("x", []), null);
});

test("connected apps: providers, revoked left out, phone syncs, people per app", () => {
  assert.equal(normalizeAppProvider("google"), "google_calendar");
  assert.equal(normalizeAppProvider("gmail"), "gmail");
  assert.equal(normalizeAppProvider("Wispr Flow"), "wispr");
  assert.equal(normalizeAppProvider("strava"), "other");
  const m = buildAppConnections(
    [
      { user_id: "a", provider: "gmail", status: "active", created_at: "2026-11-01T00:00:00Z", last_sync_at: "2026-12-01T00:00:00Z" },
      { user_id: "a", provider: "google", status: "needs_reconnect", created_at: "2026-10-01T00:00:00Z", last_sync_at: null },
      { user_id: "a", provider: "google_calendar", status: "active", created_at: "2026-11-15T00:00:00Z", last_sync_at: "2026-12-02T00:00:00Z" },
      { user_id: "a", provider: "notion", status: "revoked", created_at: "2026-11-20T00:00:00Z" },
      { user_id: "b", provider: "strava", created_at: "2026-11-03T00:00:00Z" },
      { user_id: "b", provider: "granola", status: "needs_reconnect", created_at: "2026-11-04T00:00:00Z" },
    ],
    spans([{ user_id: "b", synced_at: "2026-11-10T00:00:00Z" }, { user_id: "b", synced_at: "2026-11-05T00:00:00Z" }], (r) => r.synced_at),
    new Map([["c", { first: "2026-11-01T00:00:00Z", last: "2026-12-01T00:00:00Z" }]]),
  );
  const a = m.get("a");
  assert.deepEqual(a.map((c) => c.app), ["gmail", "google_calendar"]);
  const gcal = a.find((c) => c.app === "google_calendar");
  // "google" + "google_calendar" fold into one: earliest connect, latest sync, healthier status.
  assert.equal(gcal.connectedAt, "2026-10-01T00:00:00Z");
  assert.equal(gcal.lastSyncAt, "2026-12-02T00:00:00Z");
  assert.equal(gcal.status, "active");
  const b = m.get("b");
  assert.deepEqual(b.map((c) => [c.app, c.provider]), [["apple_calendar", "apple_calendar"], ["granola", "granola"], ["other", "strava"]]);
  assert.equal(b[0].connectedAt, "2026-11-05T00:00:00Z");
  assert.equal(b[0].lastSyncAt, "2026-11-10T00:00:00Z");
  assert.deepEqual(m.get("c").map((c) => c.app), ["apple_health"]);
  const o = appsOverview([{ apps: a }, { apps: b }, { apps: m.get("c") }]);
  assert.deepEqual(o.find((x) => x.app === "granola"), { app: "granola", users: 1, needsReconnect: 1 });
  assert.deepEqual(o.find((x) => x.app === "google_calendar"), { app: "google_calendar", users: 1, needsReconnect: 0 });
  assert.equal(o.length, 6);
});
