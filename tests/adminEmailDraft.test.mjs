// "Draft email" from Do this: playbooks (_ui/emailDraft.ts) and the rules that
// carry them (users/signups.ts, retention/metrics.ts, funnel/steps.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PLAYBOOKS,
  ROSTER_PLAYBOOK,
  TRACKER_PLAYBOOK,
  DRAFT_TEMPLATE,
  RECIPIENTS_KEY,
  draftCampaignKey,
  draftHref,
  draftRecipients,
  draftValues,
  emailDraft,
  isPlaybookKey,
  playbook,
} from "../src/app/admin/_ui/emailDraft.ts";
import { SEGMENTS, usersRules, usersDraft } from "../src/app/admin/users/signups.ts";
import { retentionRules, retentionDraft, headline, predictors } from "../src/app/admin/retention/metrics.ts";
import { funnelActions, funnelDraft } from "../src/app/admin/funnel/steps.ts";

const H = 3_600_000;
const D = 24 * H;
const NOW = Date.UTC(2026, 11, 2, 18);

test("every playbook: key matches, short subject, plain body in Cole's voice", () => {
  for (const [key, p] of Object.entries(PLAYBOOKS)) {
    assert.equal(p.key, key);
    assert.ok(p.subject.trim() && p.subject.length <= 60, `${key} subject`);
    assert.ok(p.label.trim(), `${key} label`);
    assert.ok(p.ai.trim(), `${key} ai prompt`);
    const paras = p.body.split(/\n\s*\n/);
    assert.ok(paras.length >= 2 && paras.length <= 3, `${key}: 2–3 short paragraphs`);
    assert.ok(p.body.length <= 450, `${key}: short body`);
    // No dashes as connectors, no tokens the body can't fill, no greeting or sign-off (the template adds both).
    assert.doesNotMatch(p.subject + p.body, /[—–]/, `${key}: no em/en dashes`);
    assert.doesNotMatch(p.subject + p.body, /\{\{|\}\}|\[|\]/, `${key}: no tokens or [brackets]`);
    assert.doesNotMatch(p.body, /^(hi|hey|hello)\b/i, `${key}: no greeting`);
    assert.doesNotMatch(p.body, /\bcole\b/i, `${key}: no sign-off`);
    assert.doesNotMatch(p.subject + p.body, /Xyra|XYRA/, `${key}: "xyra" lowercase`);
    // One clear ask: a question or a "reply".
    assert.match(p.body, /\?|reply/, `${key}: asks for a reply`);
  }
});

test("playbook lookup is strict", () => {
  assert.equal(playbook("canceling")?.subject, "can i ask why?");
  assert.equal(playbook("nope"), null);
  assert.equal(playbook(null), null);
  assert.equal(playbook("__proto__"), null);
  assert.ok(isPlaybookKey("paying-quiet"));
  assert.ok(!isPlaybookKey("toString"));
});

test("roster and tracker chips map to real segments and real playbooks", () => {
  const segKeys = new Set(SEGMENTS.map((s) => s.key));
  for (const [seg, key] of Object.entries(ROSTER_PLAYBOOK)) {
    assert.ok(segKeys.has(seg), `roster segment ${seg} exists`);
    assert.ok(isPlaybookKey(key), `${seg} → ${key}`);
  }
  // The roster chips behind each users-tab Do-this rule all have a playbook.
  for (const seg of ["paying-quiet", "canceling", "trial", "checkout-unfinished", "new-skipped", "new-stuck", "new-no-ai"]) assert.ok(ROSTER_PLAYBOOK[seg], seg);
  for (const key of Object.values(TRACKER_PLAYBOOK)) assert.ok(isPlaybookKey(key));
  assert.equal(TRACKER_PLAYBOOK.quiet, "new-not-back");
});

test("draftRecipients: drops team/test/hidden, bad and duplicate addresses", () => {
  const r = draftRecipients([
    { name: "Sam Lee", email: "sam@mail.com" },
    { name: null, email: "SAM@mail.com" },
    { name: "Team", email: "me@xyraconsult.com", internal: true },
    { name: "Nobody", email: null },
    { name: "Bad", email: "not-an-email" },
    { name: "  ", email: " maya@mail.com " },
  ]);
  assert.deepEqual(r, [
    { name: "Sam Lee", email: "sam@mail.com" },
    { name: null, email: "maya@mail.com" },
  ]);
  assert.equal(emailDraft("canceling", [{ email: "me@xyraconsult.com", internal: true }]), undefined);
  assert.deepEqual(emailDraft("canceling", [{ email: "a@b.co" }]), { playbook: "canceling", recipients: [{ name: null, email: "a@b.co" }] });
});

test("hand-off: Plain Message values, campaign key, href; storage key shared with Roster", () => {
  assert.equal(DRAFT_TEMPLATE, "plain-message");
  assert.equal(RECIPIENTS_KEY, "xyra_growth_recipients");
  const v = draftValues(PLAYBOOKS["thank-subscriber"]);
  assert.equal(v.message_body, PLAYBOOKS["thank-subscriber"].body);
  assert.equal(v.from_address, "cole@xyra.dev"); // on the server's plain-message whitelist
  assert.equal(v.signoff_name, "cole");
  assert.equal(v.cta_link, "");
  assert.equal(v.postscript, "");
  assert.ok(!("first_name" in v), "per-recipient fields stay server-side");
  assert.equal(draftCampaignKey("checkout", new Date(2026, 11, 3, 12)), "checkout-2026-12-03");
  assert.equal(draftHref("new-no-ai"), "/admin/growth/email?playbook=new-no-ai#write");
});

// ── rules carry the right people ─────────────────────────────────────────────

let n = 0;
function user(over = {}) {
  const age = over.age ?? 3;
  const id = `u${++n}`;
  const { age: _a, act, ...rest } = over;
  return {
    key: id, email: `${id}@mail.com`, name: null, status: "active", hasAccount: true, activated: false,
    signedUpAt: new Date(NOW - age * D).toISOString(), daysSinceActive: 0, activeDays30: 1, aiDays30: 0, mode30: "app",
    plan: "free", subscription: null, internal: false, hidden: false, feedback: 0, pushEnabled: true, source: "reddit",
    act: act === null ? null : { tour: null, firstKind: null, firstSecs: null, aiApp: null, activated: false, backD1: age >= 2 ? false : null, backD7: null, derived: [], ...act },
    ...rest,
  };
}

test("users rules: each people rule drafts to exactly its people, team excluded", () => {
  const quietPayer = user({ age: 60, plan: "paying", daysSinceActive: 12, name: "Ana Diaz" });
  const teamPayer = user({ age: 60, plan: "paying", daysSinceActive: 12, internal: true });
  const checkout = user({ age: 30, subscription: "incomplete", daysSinceActive: 1 });
  const stuck = user({ age: 3 });
  const trial = user({ age: 5, plan: "trial", activated: true, daysSinceActive: 0 });
  const users = [quietPayer, teamPayer, checkout, stuck, trial];
  const rules = usersRules(users, { paying: 1, trial: 1 }, NOW).filter(Boolean);
  const by = Object.fromEntries(rules.map((r) => [r.id, r]));

  assert.deepEqual(by["paying-quiet"].draft, { playbook: "paying-quiet", recipients: [{ name: "Ana Diaz", email: quietPayer.email }] });
  assert.equal(by["paying-quiet"].href, "#roster-paying-quiet", "the roster link still works");
  assert.deepEqual(by.checkout.draft.recipients.map((r) => r.email), [checkout.email]);
  assert.equal(by.checkout.draft.playbook, "checkout");
  assert.equal(by["new-stuck"].draft.playbook, "new-stuck");
  assert.ok(by["new-stuck"].draft.recipients.some((r) => r.email === stuck.email));
  assert.deepEqual(by.trial.draft, { playbook: "trial", recipients: [{ name: null, email: trial.email }] });
  for (const r of rules) for (const p of r.draft?.recipients ?? []) assert.notEqual(p.email, teamPayer.email);

  assert.equal(usersDraft("canceling", [teamPayer]), undefined);
  assert.equal(usersDraft("canceling", [user({ hidden: true })]), undefined);
});

test("users rules: people emailed through Email Ops in the last 7 days leave the nudge", () => {
  const emailed = user({ age: 60, plan: "paying", daysSinceActive: 12, lastEmailed: { subject: "hey", at: new Date(NOW - 1 * D).toISOString() } });
  const oldEmail = user({ age: 60, plan: "paying", daysSinceActive: 12, lastEmailed: { subject: "hey", at: new Date(NOW - 20 * D).toISOString() } });
  const never = user({ age: 60, plan: "paying", daysSinceActive: 12 });
  let by = Object.fromEntries(usersRules([emailed, oldEmail, never], { paying: 3, trial: 0 }, NOW).filter(Boolean).map((r) => [r.id, r]));
  assert.deepEqual(by["paying-quiet"].draft.recipients.map((r) => r.email).sort(), [oldEmail.email, never.email].sort());
  assert.match(by["paying-quiet"].metric, /^2 of 3/);
  by = Object.fromEntries(usersRules([emailed], { paying: 1, trial: 0 }, NOW).filter(Boolean).map((r) => [r.id, r]));
  assert.equal(by["paying-quiet"], undefined, "all emailed: the row goes away");
});

function ru({ age = 30, days = [0], act = {}, ...rest } = {}) {
  const id = `r${++n}`;
  return {
    id, email: `${id}@mail.com`, name: null, internal: false,
    signedUpAt: new Date(NOW - age * D).toISOString(), ageHours: age * 24,
    hours72: days.filter((d) => d < 3).map((d) => d * 24 + 1), activeDays: days, lastActiveAt: null, firstDumpMin: null,
    ms: { dump: null, secondSession: null, secondBoard: null, reminder: null, reminder2: null, nudgeReply: null, facts3: null },
    counts: { dashboards: 0, items: 0, messages: 0, reminders: 0, nudgesSent: 0, nudgesAnswered: 0, facts: 0, memoryMessages: 0 },
    factDays: [], pushEnabled: false, week1: { selfAdds: 0, aiAdds: 0, ais: 0, areas: [] },
    act: { tracked: false, tour: null, firstKind: null, firstSecs: null, aiApp: null, aiAt: null, activated: days.length > 0, backD1: null, backD7: null, derived: [], ...act },
    ...rest,
  };
}

test("retention: the 72h nudge drafts to the quiet people, picks the playbook by whether they made anything", () => {
  const idle = ru({ age: 1.5, days: [0], act: { activated: false }, name: "Sam Lee" });
  const team = ru({ age: 1.5, days: [0], act: { activated: false }, internal: true });
  const r1 = retentionRules({ users: [idle, team], head: headline([idle]), prevHead: null, grid: [], pred: predictors([]), vs: null }).filter(Boolean);
  const nudge = r1.find((r) => r.id === "quiet");
  assert.equal(nudge.draft.playbook, "new-stuck");
  assert.deepEqual(nudge.draft.recipients, [{ name: "Sam Lee", email: idle.email }]);

  const made = ru({ age: 1.5, days: [0], act: { activated: true } });
  const r2 = retentionRules({ users: [made], head: headline([made]), prevHead: null, grid: [], pred: predictors([]), vs: null }).filter(Boolean);
  assert.equal(r2.find((r) => r.id === "quiet").draft.playbook, "new-not-back");
  assert.equal(retentionDraft("left-early", [team]), undefined);
});

test("funnel: the no-AI nudge drafts to accounts with an email, internal left out", () => {
  const acct = (over) => ({ createdAt: new Date(NOW - 3 * D).toISOString(), tourDone: true, tourSkipped: false, tourTimedOut: false, firstAction: true, ai: false, paying: false, paywall: false, checkout: false, backD1: null, backD7: null, ...over });
  const cohort = [acct({ email: "a@mail.com", name: "Al" }), acct({ email: "b@mail.com" }), acct({ email: "t@xyraconsult.com", internal: true }), acct({})];
  const a = funnelActions({ paths: [], cohort, creatives: [], appConnected: true, nowMs: NOW });
  const noAi = a.find((x) => x.id === "no-ai");
  assert.deepEqual(noAi.draft, { playbook: "new-no-ai", recipients: [{ name: "Al", email: "a@mail.com" }, { name: null, email: "b@mail.com" }] });
  assert.equal(funnelDraft([acct({})]), undefined);
});
