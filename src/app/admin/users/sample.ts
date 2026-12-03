import type { AlphaUser, Overview, Plan, UseMode, UserStatus, UsersData } from "./data";
import { buildActivation, classifyAi, normalizeAiApp, type ActionKind, type AiSignals } from "./activation";
import { aiOverview, appsOverview, normalizeAppProvider, type AiConnection, type AppConnection } from "./apps";
import { isPaying } from "./plans";
import { AREAS, UsageTally, emptyUsage, usageOverview } from "./usage";
import { chicagoDay, recentDays } from "./recent";

// Synthetic UsersData (fake people) for /admin/users?demo=1, so the populated
// layout can be checked without the app database. Never used by the real tab.
// Deterministic: same people every load.

const DAY = 86_400_000;
const NAMES = ["Maya Chen", "Devon Park", "Priya Shah", "Lee Novak", "Noor Haddad", "Sam Ortiz", "Ava Brooks", "Jonah Reid", "Iris Kim", "Theo Grant", "Lena Ruiz", "Omar Aziz", "Zoe Hart", "Kai Moreno", "Ruth Adler", "Ben Ito", "Cleo Diaz", "Eli Ward", "Mina Sato", "Raf Costa", "Tess Byrne", "Ugo Lane", "Vera Holt", "Wes Ngata", "Yara Bell", "Abe Stone", "Bea Lowe", "Cal Frey", "Dot Yuen", "Eve Marsh", "Finn Odell", "Gia Ponti", "Hal Weiss", "Ida Kerr", "Jay Amos", "Kit Rowe"];
const SOURCES = ["reddit", "x", "x · t.co", "search · google", "instagram", "referral · code", "unknown · phone app", "direct", "unknown · invite code", "reddit"];
const KINDS: (ActionKind | null)[] = ["board", "memory", "chat", "board", "connect", null, "memory", "note", "reminder", null, "board"];
const TOURS = ["completed", "skipped", "completed", "timed_out", "completed", null, "skipped"] as const;
const AIS = ["Claude Desktop", null, "ChatGPT", null, "Claude", "Cursor", null, "Gemini"];
// Demo connections: what the app stores per token (name, OAuth client, MCP clientInfo), run through the real classifier.
const DEMO_SIGNALS: (AiSignals & { oauth?: boolean })[] = [
  { name: "Claude", clientName: "Claude", redirectUris: ["https://claude.ai/api/mcp/auth_callback"], mcpClient: "claude-ai", oauth: true },
  { name: "ChatGPT", clientName: "ChatGPT", redirectUris: ["https://chatgpt.com/connector_platform_oauth_redirect"], oauth: true },
  { name: "claude code", mcpClient: "claude-code" },
  { name: "laptop", mcpClient: "cursor-vscode", userAgent: "Cursor/1.7" },
  { name: "connected app", clientName: "connected app", redirectUris: ["https://www.perplexity.ai/rest/connections/oauth_callback"], oauth: true },
  { name: "Dots", clientName: "Dots", redirectUris: ["https://dots.example/oauth/callback"], oauth: true },
  { name: "my agent", mcpClient: "mcp-remote", userAgent: "node" },
  { name: "Gemini", clientName: "Gemini", redirectUris: ["https://gemini.google.com/oauth/callback"], oauth: true },
];
const DEMO_APPS: [string, string | null][][] = [
  [["google_calendar", "active"], ["gmail", "active"], ["granola", "active"]],
  [],
  [["apple_calendar", null], ["apple_health", null]],
  [["notion", "needs_reconnect"]],
  [["canvas", "active"], ["google_calendar", "active"]],
  [["wispr", "active"]],
  [],
  [["outlook", "active"], ["google_drive", "active"], ["plaid", "active"], ["apple_health", null]],
];
function demoConnections(i: number, t0: number, now: number): { ais: AiConnection[]; apps: AppConnection[] } {
  const at = (d: number) => new Date(Math.min(now, t0 + d * DAY)).toISOString();
  const ais: AiConnection[] = [];
  if (i % 3 !== 1) {
    for (const k of i % 5 === 0 ? [i % 8, (i + 3) % 8] : [i % 8]) {
      const s = DEMO_SIGNALS[k];
      const id = classifyAi(s);
      ais.push({ app: id.app, name: s.name ?? "", via: id.via, evidence: id.evidence, host: id.host, oauth: !!s.oauth, writes: k % 2 === 0, connectedAt: at(0.6 + k * 0.2), lastUsedAt: at(1 + k), mcpClient: s.mcpClient ?? null, userAgent: s.userAgent ?? null });
    }
  }
  const apps: AppConnection[] = DEMO_APPS[i % DEMO_APPS.length].map(([p, st], k) => ({
    app: normalizeAppProvider(p),
    provider: p,
    connectedAt: at(0.3 + k * 0.5),
    lastSyncAt: at(2 + k),
    status: st === "needs_reconnect" ? "needs_reconnect" : "active",
  }));
  return { ais, apps };
}

export function sampleUsers(): UsersData {
  const now = Date.now();
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const users: AlphaUser[] = [];

  NAMES.forEach((name, i) => {
    const ageDays = i < 14 ? i * 0.55 + 0.3 : 4 + i * 2.1;
    const t0 = now - ageDays * DAY;
    const kind = KINDS[i % KINDS.length];
    const tour = TOURS[i % TOURS.length];
    const idle = kind === null;
    const firstAt = idle ? null : t0 + (2 + rnd() * 40) * 60_000 * (i % 4 === 0 ? 20 : 1);
    const activeDays = idle ? [] : [0, ...Array.from({ length: 12 }, (_, d) => d + 1).filter(() => rnd() < 0.45)];
    const activity = activeDays.map((d) => t0 + d * DAY + 3_600_000).filter((t) => t < now);
    const ai = AIS[i % AIS.length];
    const aiAt = ai && !idle ? t0 + (0.5 + rnd() * 3) * DAY : null;
    const last = activity.length ? Math.max(...activity) : null;
    const since = last ? Math.floor((now - last) / DAY) : null;
    const plan: Plan = i === 20 || i === 27 ? "paying" : i === 24 ? "canceling" : i === 31 ? "trial" : i === 9 ? "lapsed" : "free";
    // Areas + who wrote: a couple of favourite areas per person, some AI and connector writes.
    const tally = new UsageTally();
    if (!idle) {
      const fav = [AREAS[i % 7], AREAS[(i * 3 + 1) % 7]];
      const nMem = 5 + Math.round(rnd() * 40);
      for (let m = 0; m < nMem; m++) {
        const r = rnd();
        tally.memory(r < 0.6 ? fav[0] : r < 0.85 ? fav[1] : AREAS[m % 8], ai && r < 0.3 ? "agent:claude" : r > 0.92 ? "connector:granola" : "chat");
      }
      for (let b = 0; b < 1 + (i % 3); b++) tally.board({ type: ["todo", "workout", "budget", "homework", "journal"][(i + b) % 5] });
    }
    const status: UserStatus = idle ? "idle" : since !== null && since <= 7 ? "active" : since !== null && since <= 30 ? "cooling" : "dormant";
    const mode: UseMode = idle ? "none" : ai ? (i % 3 === 0 ? "ai" : "both") : "app";
    const email = `${name.split(" ")[0].toLowerCase()}@example.org`;
    const conns = idle ? { ais: [], apps: [] } : demoConnections(i, t0, now);
    users.push({
      key: `demo-${i}`,
      email,
      name,
      status,
      hasAccount: true,
      activated: !idle && kind !== "connect",
      signedUpAt: new Date(t0).toISOString(),
      lastSignInAt: null,
      lastActiveAt: last ? new Date(last).toISOString() : null,
      daysSinceActive: plan === "paying" && i === 27 ? 11 : since,
      activeDays30: activeDays.length,
      recent7: recentDays(new Set(activity.map(chicagoDay)), now),
      webOpens30: Math.round(rnd() * 12),
      phoneOpens30: Math.round(rnd() * 20),
      memories: Math.round(rnd() * 80),
      notes: Math.round(rnd() * 6),
      stored: idle ? 0 : Math.round(20 + rnd() * 300),
      storedFacts: Math.round(rnd() * 120),
      storedRows: Math.round(rnd() * 80),
      storedNoteMemories: Math.round(rnd() * 10),
      agentActions30: ai ? Math.round(rnd() * 40) : 0,
      agentLastUsedAt: aiAt ? new Date(aiAt).toISOString() : null,
      agentNames: ai ? [ai] : [],
      dashboards: idle ? 0 : 1 + Math.round(rnd() * 4),
      items: Math.round(rnd() * 30),
      chats: Math.round(rnd() * 40),
      dumps: Math.round(rnd() * 8),
      feedback: i % 9 === 0 ? 1 : 0,
      pushEnabled: i % 3 !== 0,
      subscription: isPaying(plan) ? "active" : plan === "trial" ? "trialing" : plan === "lapsed" ? "canceled" : i === 12 ? "incomplete" : null,
      plan,
      // i 5 and 16: the app says active, Stripe has nothing (the drift Cole saw).
      appSubscription: isPaying(plan) || i === 5 || i === 16 ? "active" : null,
      planMismatch: i === 5 || i === 16,
      usage: idle ? emptyUsage() : tally.done(),
      aisConnected: conns.ais.length ? [...new Set(conns.ais.map((c) => c.app))] : ai && !idle ? [normalizeAiApp(ai) ?? "other"] : [],
      aiConnections: conns.ais,
      apps: conns.apps,
      internal: false,
      hidden: false,
      hiddenReason: null,
      lastEmailed: null,
      mode30: mode,
      appDays30: mode === "ai" ? 0 : activeDays.length,
      aiDays30: ai ? Math.max(1, Math.round(activeDays.length / 2)) : 0,
      provider: i % 3 === 0 ? "apple" : "email",
      onWaitlist: i > 20,
      waitlistedAt: i > 20 ? new Date(t0 - 30 * DAY).toISOString() : null,
      alphaStatus: i > 20 ? "invited" : null,
      alphaInvitedAt: null,
      source: SOURCES[i % SOURCES.length],
      adminNotes: null,
      act: buildActivation(
        i % 5 === 0 ? { user_id: `demo-${i}`, tour_outcome: tour, tour_last_step: tour === "skipped" ? "connect-ai" : null } : null,
        {
          signupAt: new Date(t0).toISOString(),
          firsts: kind && firstAt ? { [kind]: firstAt } : {},
          activity,
          aiConnects: conns.ais.length
            ? conns.ais.map((c) => ({ name: c.name, at: new Date(c.connectedAt!).getTime(), app: c.app }))
            : aiAt ? [{ name: ai, at: aiAt }] : [],
          boards: kind === "board" && firstAt ? [firstAt] : [],
          memories: firstAt ? [firstAt] : [],
          meta: tour ? { firstrun_outcome: tour } : {},
          provider: i % 3 === 0 ? "apple" : "email",
          platformHint: i % 2 ? "phone" : "web",
        },
        now,
      ),
    });
  });
  for (let w = 0; w < 6; w++)
    users.push({
      ...users[0],
      key: `wl:${w}`,
      email: `waiting${w}@example.org`,
      name: null,
      status: w < 2 ? "invited" : "waitlist",
      hasAccount: false,
      activated: false,
      signedUpAt: null,
      lastActiveAt: null,
      daysSinceActive: null,
      recent7: Array(7).fill(false),
      plan: "free",
      subscription: null,
      appSubscription: null,
      planMismatch: false,
      usage: emptyUsage(),
      aisConnected: [],
      aiConnections: [],
      apps: [],
      act: null,
      onWaitlist: true,
      waitlistedAt: new Date(now - (10 + w * 7) * DAY).toISOString(),
      alphaStatus: w < 2 ? "invited" : null,
      source: SOURCES[(w + 3) % SOURCES.length],
    });

  const real = users.filter((u) => u.hasAccount);
  const paying = real.filter((u) => isPaying(u.plan));
  const ais = aiOverview(real);
  const modes = (list: AlphaUser[]) => {
    const m: Record<UseMode, number> = { app: 0, ai: 0, both: 0, none: 0 };
    for (const u of list) m[u.mode30] += 1;
    return m;
  };
  const weekly: Overview["weekly"] = [9, 11, 10, 14, 13, 17, 16, 19].map((t, w) => ({
    label: w === 7 ? "This wk" : new Date(now - (8 - w) * 7 * DAY).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }),
    app: Math.round(t * 0.45),
    both: Math.round(t * 0.35),
    ai: t - Math.round(t * 0.45) - Math.round(t * 0.35),
    signups: [2, 3, 2, 4, 3, 5, 6, 7][w],
  }));
  const active7 = real.filter((u) => u.daysSinceActive !== null && u.daysSinceActive <= 7).length;
  const overview: Overview = {
    accounts: real.length,
    paying: paying.length,
    canceling: real.filter((u) => u.plan === "canceling").length,
    trial: real.filter((u) => u.plan === "trial").length,
    comped: 0,
    lapsed: real.filter((u) => u.plan === "lapsed").length,
    checkoutUnfinished: real.filter((u) => u.subscription === "incomplete").length,
    payingActive7: paying.filter((u) => u.daysSinceActive !== null && u.daysSinceActive <= 7).length,
    payingQuiet: paying.filter((u) => u.daysSinceActive === null || u.daysSinceActive > 7).length,
    activated: real.filter((u) => u.activated).length,
    active7,
    active7Prev: active7 - 3,
    active30: real.filter((u) => u.daysSinceActive !== null && u.daysSinceActive <= 30).length,
    newThisWeek: real.filter((u) => u.signedUpAt && now - new Date(u.signedUpAt).getTime() < 7 * DAY).length,
    newStuck: real.filter((u) => u.signedUpAt && now - new Date(u.signedUpAt).getTime() < 14 * DAY && !u.activated).length,
    modes: modes(real),
    payingModes: modes(paying),
    agents: [
      { name: "claude", users: 9 },
      { name: "chatgpt", users: 5 },
      { name: "cursor", users: 2 },
    ],
    aiConnected: ais.apps,
    aiConnectedUsers: real.filter((u) => u.aisConnected.length > 0).length,
    aiOther: ais.otherNames,
    appsConnected: appsOverview(real),
    appsConnectedUsers: real.filter((u) => u.apps.length > 0).length,
    usage: usageOverview(real),
    // Demo: recent windows as shrinking shares of all time, AI-heavier lately.
    writtenWindows: (() => {
      const all = usageOverview(real).written;
      const part = (f: number, ai: number) => ({ hand: Math.round(all.hand * f), ai: Math.round(all.ai * f * ai), connector: Math.round(all.connector * f) });
      return { "7": part(0.1, 1.6), "30": part(0.35, 1.3), "60": part(0.6, 1.1), "90": part(0.8, 1), all };
    })(),
    planMismatch: real.filter((u) => u.planMismatch).map((u) => ({ key: u.key, name: u.name ?? u.email })),
    weekly,
    // Demo: made-up active days over the last ~200 days for each sample account.
    activity: (() => {
      const today = 729;
      let seed = 7;
      const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
      const users = real.map(() => {
        const s = today - Math.floor(rnd() * 200);
        const a: number[] = [], i: number[] = [];
        for (let d = s; d <= today; d++) {
          if (rnd() < 0.18) a.push(d);
          if (rnd() < 0.12) i.push(d);
        }
        return { a, i, s };
      });
      return { start: new Date(now - 729 * DAY).toISOString().slice(0, 10), today, users };
    })(),
  };
  const byStatus: Record<UserStatus, number> = { active: 0, cooling: 0, dormant: 0, idle: 0, invited: 0, waitlist: 0 };
  for (const u of users) byStatus[u.status] += 1;
  return {
    users,
    funnel: { waitlist: 6, invited: 2, accounts: real.length, activated: overview.activated, active7, active30: overview.active30 },
    byStatus,
    overview,
    activationLive: false,
    hiddenReady: false,
    planSource: "stripe",
    generatedAt: new Date(now).toISOString(),
  };
}
