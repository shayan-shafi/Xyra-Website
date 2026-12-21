import test from "node:test";
import assert from "node:assert/strict";
import { aiSetupOf } from "../src/app/admin/funnel/aiSetup.ts";

const w = (created_at, agent_name = "Claude", import_id = null) => ({ created_at, agent_name, import_id });

test("nothing kept, nothing claimed", () => {
  assert.deepEqual(aiSetupOf(undefined, []), { broughtOver: false, importPressed: false, importRan: false, imported: 0, openedRule: false, saidSaved: false, savedSince: false, apps: [] });
});
test("an import that landed counts without the button", () => {
  assert.equal(aiSetupOf({}, [w("2026-12-16T10:00:00Z", "Claude", "i1")]).broughtOver, true);
});
test("opened is not saved", () => {
  const s = aiSetupOf({ ai_setup_claude: { opened: "2026-12-16T10:00:00Z" } }, [w("2026-12-17T10:00:00Z")]);
  assert.equal(s.openedRule, true);
  assert.equal(s.saidSaved, false);
  assert.equal(s.savedSince, false);
});
test("saved since: that AI, after they said so, not an import", () => {
  const meta = { ai_setup_claude: { done: "2026-12-16T10:00:00.000Z", already: true } };
  assert.equal(aiSetupOf(meta, [w("2026-12-16T09:00:00+00:00")]).savedSince, false);
  assert.equal(aiSetupOf(meta, [w("2026-12-17T09:00:00+00:00", "ChatGPT")]).savedSince, false);
  assert.equal(aiSetupOf(meta, [w("2026-12-17T09:00:00+00:00", "Claude", "i1")]).savedSince, false);
  const s = aiSetupOf(meta, [w("2026-12-17T09:00:00+00:00")]);
  assert.equal(s.savedSince, true);
  assert.equal(s.openedRule, true);
  assert.deepEqual(s.apps, ["claude"]);
});

test("import: pressing the button vs the import actually running", () => {
  const pressed = aiSetupOf({ ai_setup_claude: { import: "2026-12-18T10:00:00Z" } }, []);
  assert.equal(pressed.importPressed, true);
  assert.equal(pressed.importRan, false);
  const ran = aiSetupOf({}, [
    { created_at: "2026-12-18T10:05:00Z", agent_name: "Claude", import_id: "imp1" },
    { created_at: "2026-12-18T10:05:01Z", agent_name: "Claude", import_id: "imp1" },
    { created_at: "2026-12-18T11:00:00Z", agent_name: "Claude", import_id: null },
  ]);
  assert.equal(ran.importRan, true);
  assert.equal(ran.imported, 2);
});
