// Roster drawer chart: which row lands in which bucket, the day series, and
// the "came back after an email" rule (users/activitySeries.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bucketOfClient,
  bucketOfItem,
  bucketOfMemorySource,
  buildSeries,
  findComeback,
  summarize,
  sampleActivity,
} from "../src/app/admin/users/activitySeries.ts";

const D = 86_400_000;
const H = 3_600_000;
// Dec 3 2026, 10:00 Chicago (CST = UTC-6).
const NOW = Date.UTC(2026, 11, 3, 16);
// Noon Chicago, `n` days before NOW's day.
const day = (n, hour = 12) => Date.UTC(2026, 11, 3 - n, hour + 6);

test("product events: web, phone, else device not recorded", () => {
  assert.equal(bucketOfClient("web"), "web");
  assert.equal(bucketOfClient("mobile"), "phone");
  assert.equal(bucketOfClient("unknown"), "app");
  assert.equal(bucketOfClient(undefined), "app");
});

test("memories: connector syncs, their AI, else typed in xyra", () => {
  assert.equal(bucketOfMemorySource("connector:granola"), "apps");
  assert.equal(bucketOfMemorySource("connector"), "apps");
  assert.equal(bucketOfMemorySource("agent:claude"), "ai");
  assert.equal(bucketOfMemorySource("chat"), "app");
  assert.equal(bucketOfMemorySource(null), "app");
});

test("board rows: AI rows skipped (counted from agent_events), connectors, web Brain fill", () => {
  assert.equal(bucketOfItem(null, true), null);
  assert.equal(bucketOfItem("canvas", false), "apps");
  assert.equal(bucketOfItem("granola", false), "apps");
  assert.equal(bucketOfItem("brain", false), "web");
  assert.equal(bucketOfItem(null, false), "app");
});

test("series: 90 Chicago days, today last, buckets counted", () => {
  const s = buildSeries({
    now: NOW,
    signupAt: NOW - 400 * D,
    events: [
      { at: day(0, 8), bucket: "web" },
      { at: day(0, 8), bucket: "web" },
      { at: day(1), bucket: "phone" },
      // 03:00 UTC Dec 3 is still Dec 2 in Chicago.
      { at: Date.UTC(2026, 11, 3, 3), bucket: "app" },
      { at: day(200), bucket: "web" }, // outside the window
    ],
    emails: [],
  });
  assert.equal(s.days.length, 90);
  assert.equal(s.sinceSignup, false);
  assert.equal(s.days.at(-1).day, "2026-12-03");
  assert.equal(s.days.at(-1).web, 2);
  assert.equal(s.days.at(-2).phone, 1);
  assert.equal(s.days.at(-2).app, 1);
  assert.equal(s.days.reduce((n, d) => n + d.web + d.phone + d.app, 0), 4);
});

test("series: starts at signup, or at an email sent before it", () => {
  const a = buildSeries({ now: NOW, signupAt: day(10), events: [], emails: [] });
  assert.equal(a.days.length, 11);
  assert.equal(a.sinceSignup, true);
  const b = buildSeries({ now: NOW, signupAt: day(10), events: [], emails: [{ at: day(14), subject: "You're in" }] });
  assert.equal(b.days.length, 15);
  assert.equal(b.emails[0].day, "2026-11-19");
});

test("their AI: writes and the memories they made are not double counted; a read alone is 1", () => {
  const s = buildSeries({
    now: NOW,
    signupAt: day(300),
    events: [
      { at: day(1), bucket: "ai", ai: "write" },
      { at: day(1), bucket: "ai", ai: "write" },
      { at: day(1), bucket: "ai", ai: "fact" },
      { at: day(1), bucket: "ai", ai: "fact" },
      { at: day(1), bucket: "ai", ai: "read" },
      { at: day(2), bucket: "ai", ai: "read" },
    ],
    emails: [],
  });
  assert.equal(s.days.at(-2).ai, 2);
  assert.equal(s.days.at(-3).ai, 1);
});

test("connected apps don't make a day 'used'", () => {
  const s = buildSeries({ now: NOW, signupAt: day(300), events: [{ at: day(1), bucket: "apps" }], emails: [] });
  assert.equal(summarize(s).active, 0);
});

// Active, then quiet for a month, then an email, then active again.
function comebackSeries({ quiet = 30, after = 1, sameDayBefore = false, afterHour = 12 } = {}) {
  const email = day(5, 9); // 9am Chicago
  const events = [{ at: day(5 + quiet + 1), bucket: "web" }];
  if (sameDayBefore) events.push({ at: day(5, 7), bucket: "phone" });
  if (after != null) events.push({ at: day(5 - after, afterHour), bucket: "phone" });
  return buildSeries({ now: NOW, signupAt: day(200), events, emails: [{ at: email, subject: "What's new in xyra" }] });
}

test("came back: ≥14 quiet days, then use within 3 days of the email", () => {
  const c = findComeback(comebackSeries({ quiet: 30, after: 1 }));
  assert.ok(c);
  assert.equal(c.after, 1);
  assert.equal(c.quiet, 30);
  assert.equal(c.first, false);
  assert.equal(c.subject, "What's new in xyra");
  assert.match(summarize(comebackSeries({ quiet: 30, after: 1 })).text, /came back 1 day after the Nov 28 email \(quiet 30 days before\)/);
});

test("came back: same day counts only after the send", () => {
  assert.equal(findComeback(comebackSeries({ after: 0, afterHour: 15 }))?.after, 0);
  assert.equal(findComeback(comebackSeries({ after: 0, afterHour: 7 })), null);
});

test("came back: not when quiet < 14 days, used too late, or already on that day", () => {
  assert.equal(findComeback(comebackSeries({ quiet: 13 })), null);
  assert.ok(findComeback(comebackSeries({ quiet: 14 })));
  assert.equal(findComeback(comebackSeries({ after: 4 })), null);
  assert.ok(findComeback(comebackSeries({ after: 3 })));
  assert.equal(findComeback(comebackSeries({ after: null })), null);
  assert.equal(findComeback(comebackSeries({ sameDayBefore: true })), null);
});

test("never used since signup, then used after an email: a start, not a return", () => {
  const s = buildSeries({
    now: NOW,
    signupAt: day(40),
    events: [{ at: day(9), bucket: "web" }],
    emails: [{ at: day(10, 9), subject: "Still there?" }],
  });
  const c = findComeback(s);
  assert.ok(c);
  assert.equal(c.first, true);
  assert.match(summarize(s).text, /started using it 1 day after/);
  // Signed up 10 days before the email: too soon to call it quiet.
  const fresh = buildSeries({ now: NOW, signupAt: day(10), events: [{ at: day(4), bucket: "web" }], emails: [{ at: day(5, 9), subject: "x" }] });
  assert.equal(findComeback(fresh), null);
});

test("summary wording: active days and how", () => {
  const ai = buildSeries({ now: NOW, signupAt: day(300), events: [1, 2, 3].map((n) => ({ at: day(n), bucket: "ai" })).concat({ at: day(4), bucket: "web" }), emails: [] });
  assert.equal(summarize(ai).text, "Active 4 of the last 90 days · mostly their AI");
  const phone = buildSeries({ now: NOW, signupAt: day(9), events: [1, 2, 3].map((n) => ({ at: day(n), bucket: "phone" })), emails: [] });
  assert.equal(summarize(phone).text, "Active 3 of 10 days since signing up · only in xyra, on the phone");
  const none = buildSeries({ now: NOW, signupAt: day(300), events: [], emails: [] });
  assert.equal(summarize(none).text, "Active 0 of the last 90 days");
});

test("demo data is deterministic and has a comeback for some people", () => {
  const a = sampleActivity("demo-30", NOW, NOW - 80 * D);
  const b = sampleActivity("demo-30", NOW, NOW - 80 * D);
  assert.deepEqual(a, b);
  const backs = Array.from({ length: 12 }, (_, i) => `demo-${24 + i}`).filter((k) => {
    const { events, emails } = sampleActivity(k, NOW, NOW - 80 * D);
    return findComeback(buildSeries({ now: NOW, signupAt: NOW - 80 * D, events, emails }));
  });
  assert.ok(backs.length > 0);
});
