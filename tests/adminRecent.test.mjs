// Roster "last 7 days" strip and "Last active" wording (users/recent.ts), Chicago days.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chicagoDay, lastDayKeys, recentDays, fmtLastActive, didFromCounts } from "../src/app/admin/users/recent.ts";

const H = 3_600_000;
// Dec 3 2026, 10:00 Chicago (CST = UTC-6) → 16:00 UTC.
const NOW = Date.UTC(2026, 11, 3, 16);

test("chicagoDay uses Chicago, not UTC", () => {
  // 03:00 UTC Dec 3 is still Dec 2 in Chicago.
  assert.equal(chicagoDay(Date.UTC(2026, 11, 3, 3)), "2026-12-02");
  assert.equal(chicagoDay(NOW), "2026-12-03");
});

test("lastDayKeys: 7 days, today last", () => {
  assert.deepEqual(lastDayKeys(NOW), ["2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"]);
});

test("recentDays marks the active days", () => {
  assert.deepEqual(recentDays(new Set(["2026-12-03", "2026-12-01", "2026-11-01"]), NOW), [false, false, false, false, true, false, true]);
});

test("fmtLastActive reads like a person", () => {
  const iso = (ms) => new Date(ms).toISOString();
  assert.equal(fmtLastActive(null, NOW), "never");
  assert.equal(fmtLastActive(iso(NOW - 3 * H), NOW), "today · 3h ago");
  assert.equal(fmtLastActive(iso(NOW - 10 * 60_000), NOW), "today · 10m ago");
  // 11pm Chicago Dec 2 → yesterday, though under 24h ago.
  assert.equal(fmtLastActive(iso(Date.UTC(2026, 11, 3, 5)), NOW), "yesterday");
  assert.equal(fmtLastActive(iso(NOW - 2 * 24 * H), NOW), "2d ago");
  assert.equal(fmtLastActive(iso(Date.UTC(2026, 10, 1, 18)), NOW), "Nov 1");
});

test("didFromCounts names what the counts show", () => {
  const z = { dashboards: 0, items: 0, chats: 0, dumps: 0, stored: 0, memories: 0, notes: 0 };
  assert.equal(didFromCounts(z), null);
  assert.equal(didFromCounts({ ...z, dashboards: 2 }), "made a board");
  assert.equal(didFromCounts({ ...z, dumps: 1 }), "chatted");
  assert.equal(didFromCounts({ ...z, stored: 4 }), "saved memories");
});
