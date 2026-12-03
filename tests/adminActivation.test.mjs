// Activation record (users/activation.ts): view first, row fallback marked derived.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildActivation,
  normalizeAiApp,
  normalizeTour,
  normalizePlatform,
  fmtWait,
  earliest,
} from "../src/app/admin/users/activation.ts";

const H = 3_600_000;
const D = 24 * H;
const T0 = Date.UTC(2026, 10, 1, 12); // signup
const iso = (ms) => new Date(ms).toISOString();

const trail = (over = {}) => ({
  signupAt: iso(T0),
  firsts: {},
  activity: [],
  ...over,
});

test("no view, no activity: nothing derived, young flags null", () => {
  const a = buildActivation(null, trail(), T0 + 10 * H);
  assert.equal(a.tracked, false);
  assert.equal(a.firstKind, null);
  assert.equal(a.activated, false);
  assert.equal(a.backD1, null); // not 48h old
  assert.equal(a.backD7, null);
  assert.deepEqual(a.days7, [false, null, null, null, null, null, null]);
  assert.deepEqual(a.derived, ["activated", "active_days_7d", "boards_7d", "memories_7d"]);
});

test("fallback picks the earliest kind and marks it derived", () => {
  const a = buildActivation(
    null,
    trail({
      firsts: { chat: T0 + 30 * 60_000, board: T0 + 5 * 60_000, connect: T0 + 2 * D },
      activity: [T0 + 5 * 60_000, T0 + 30 * H, T0 + 8 * D],
      aiConnects: [{ name: "Claude Desktop", at: T0 + 2 * D }],
    }),
    T0 + 20 * D,
  );
  assert.equal(a.firstKind, "board");
  assert.equal(a.firstSecs, 300);
  assert.equal(a.aiApp, "claude");
  assert.equal(a.activated, true);
  assert.equal(a.backD1, true); // hour 30
  assert.equal(a.backD7, true); // day 8
  assert.deepEqual(a.days7, [true, true, false, false, false, false, false]);
  assert.equal(a.activeDays7, 2);
  for (const f of ["first_action_kind", "first_action_at", "time_to_first_action_s", "first_ai_connected_app", "returned_d1", "returned_d7"]) {
    assert.ok(a.derived.includes(f), f);
  }
});

test("view values win; only its derived_fields stay marked", () => {
  const a = buildActivation(
    {
      user_id: "u1",
      tour_outcome: "skipped",
      first_action_kind: "memory",
      first_action_at: iso(T0 + 60_000),
      time_to_first_action_s: 60,
      first_ai_connected_app: "chatgpt",
      first_ai_connected_at: iso(T0 + H),
      activated: true,
      returned_d1: false,
      returned_d7: true,
      platform: "ios",
      active_days_7d: 4,
      boards_7d: 1,
      memories_7d: 9,
      last_seen_at: iso(T0 + 9 * D),
      derived_fields: ["returned_d7"],
    },
    trail({ firsts: { board: T0 + 5 * 60_000 }, activity: [T0 + 30 * H] }),
    T0 + 20 * D,
  );
  assert.equal(a.tracked, true);
  assert.equal(a.tour, "skipped");
  assert.equal(a.firstKind, "memory");
  assert.equal(a.firstSecs, 60);
  assert.equal(a.aiApp, "chatgpt");
  assert.equal(a.backD1, false); // the view says no, rows say yes: view wins
  assert.equal(a.backD7, true);
  assert.equal(a.platform, "phone");
  assert.equal(a.activeDays7, 4);
  assert.deepEqual(a.derived, ["returned_d7"]);
});

test("a null view column falls back to rows (tracking started after signup)", () => {
  const a = buildActivation({ user_id: "u1", first_action_kind: null }, trail({ firsts: { note: T0 + H } }), T0 + 3 * D);
  assert.equal(a.firstKind, "note");
  assert.ok(a.derived.includes("first_action_kind"));
});

test("tour falls back to user_metadata.firstrun_outcome, not marked derived", () => {
  const a = buildActivation(null, trail({ meta: { firstrun_outcome: "completed" } }), T0 + H);
  assert.equal(a.tour, "completed");
  assert.ok(!a.derived.includes("tour_outcome"));
});

test("platform: signup metadata is recorded, app-open hint is derived", () => {
  const rec = buildActivation(null, trail({ meta: { signup_attribution: { platform: "android" } }, platformHint: "web" }), T0 + H);
  assert.equal(rec.platform, "phone");
  assert.ok(!rec.derived.includes("platform"));
  const hint = buildActivation(null, trail({ platformHint: "web" }), T0 + H);
  assert.equal(hint.platform, "web");
  assert.ok(hint.derived.includes("platform"));
});

test("normalizers", () => {
  assert.equal(normalizeTour("SKIPPED"), "skipped");
  assert.equal(normalizeTour("timed_out"), "timed_out");
  assert.equal(normalizeTour("finished"), "completed");
  assert.equal(normalizeTour(""), null);
  assert.equal(normalizeAiApp("agent:claude"), "claude");
  assert.equal(normalizeAiApp("OpenAI ChatGPT"), "chatgpt");
  assert.equal(normalizeAiApp("Gemini"), "gemini");
  assert.equal(normalizeAiApp("Cursor IDE"), "cursor");
  assert.equal(normalizeAiApp("Raycast"), "raycast");
  assert.equal(normalizeAiApp("my laptop"), "other");
  assert.equal(normalizeAiApp(null), null);
  assert.equal(normalizePlatform("iPhone"), "phone");
  assert.equal(normalizePlatform("desktop web"), "web");
  assert.equal(fmtWait(42), "42s");
  assert.equal(fmtWait(600), "10m");
  assert.equal(fmtWait(5 * 3600), "5h");
  assert.equal(fmtWait(3 * 86400), "3d");
  assert.equal(fmtWait(null), "—");
  assert.equal(earliest([5, 3], undefined, [4]), 3);
  assert.equal(earliest(), null);
});
