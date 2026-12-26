'use strict';

// Pins name the platform an assignment is on, so two platforms can use one number; and the addon tools say what the app
// says: which AI tool names are fine, and what api.electron holds.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createTodoStore } = require('../../src/services/todoStore');

const ROOT = path.resolve(__dirname, '../..');
const lib = (name) => require(path.join(ROOT, 'ai-skill/skills/polykit-addon/scripts/lib', name));

function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m139-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('the same number on two platforms is two pins', (t) => {
  const store = createTodoStore({ dataDir: folder(t) });
  assert.deepEqual(store.togglePin('moodle:12').pinnedAssignmentIds, ['moodle:12']);
  assert.deepEqual(store.togglePin('canvas:12').pinnedAssignmentIds, ['canvas:12', 'moodle:12']);
  const off = store.togglePin('moodle:12');
  assert.equal(off.pinned, false);
  assert.deepEqual(off.pinnedAssignmentIds, ['canvas:12']);
  for (const bad of ['', 'moodle:', 'Moodle:1', 'x y:1', 0, -4, 1.5, null, {}]) assert.throws(() => store.togglePin(bad), /Invalid assignment/, String(bad));
});

test('a pin an older version saved is kept, and settles when it is pinned again', (t) => {
  const dataDir = folder(t);
  createTodoStore({ dataDir }).togglePin(12);
  const store = createTodoStore({ dataDir });
  assert.deepEqual(store.getPinnedIds(), [12]);
  assert.deepEqual(store.togglePin('canvas:12').pinnedAssignmentIds, ['canvas:12'], 'the bare number does not stay beside it');
  // An addon from before 4.2 still sends the number.
  assert.deepEqual(store.togglePin(12), { pinned: false, pinnedAssignmentIds: [] });
  store.togglePin('canvas:12');
  store.togglePin('moodle:12');
  assert.equal(store.togglePin(12).pinned, true, 'a number two platforms share is no pin of theirs');
});

test('Today reads an old pin as the one platform that has the assignment', (t) => {
  const { factory } = require(path.join(ROOT, 'src/renderer/features/today/index.js'));
  t.after(() => delete globalThis.PolyKitAddonSlots);
  let assignments = [{ id: '12', key: 'moodle:12', title: 'Essay', courseCode: 'ENG1', dueAt: 0 }];
  globalThis.PolyKitAddonSlots = { courseworkData: () => assignments };
  const state = { pinnedIds: [12, 'canvas:7'] };
  const today = factory({ api: new Proxy({ state, VIEW_REGISTRY: { registerView() {} }, TODAY_WIDGETS: { get: () => null } }, { get: (o, k) => (k in o ? o[k] : () => undefined) }), features: {} });
  assert.equal(today.pinKey(12), 'moodle:12');
  assert.equal(today.isPinned('moodle:12'), true);
  assert.equal(today.isPinned('canvas:12'), false);
  assert.equal(today.findAssignmentById(today.pinKey(12)).name, 'Essay');
  assignments = [...assignments, { id: '12', key: 'canvas:12', title: 'Lab', courseCode: 'BIO1', dueAt: 0 }];
  assert.equal(today.pinKey(12), null, 'with two platforms it belongs to neither until the person pins again');
  assert.equal(today.isPinned('canvas:7'), true);
});

test('the checker accepts both ways to name an AI tool, and no third', (t) => {
  const dir = folder(t);
  const tool = (name) => `registerTool(server, { name: '${name}', description: 'Reads.', actions: {}, shape: {}, run: () => ({}) });`;
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'my-uni', name: 'My Uni', version: '1.0.0', polykit: '>=4.1.0', mcp: 'mcp.js' }));
  fs.writeFileSync(path.join(dir, 'mcp.js'), `exports.register = ({ server, registerTool }) => {\n${['my_uni_grades', 'polykit_my_uni_grades', 'grades', 'polykit_grades'].map(tool).join('\n')}\n};\n`);
  const found = lib('check').check(dir).issues.filter((i) => i.code === 'PK060');
  assert.deepEqual(found.map((i) => /"([^"]+)"/.exec(i.message)[1]), ['grades', 'polykit_grades'], JSON.stringify(found));
});

test('the test harness offers what the app offers through api.electron, and says so for the rest', async (t) => {
  const dir = folder(t);
  fs.mkdirSync(path.join(dir, 'main'));
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'my-uni', name: 'My Uni', version: '1.0.0', polykit: '>=4.1.0', main: 'main/index.js' }));
  fs.writeFileSync(path.join(dir, 'main/index.js'), 'exports.activate = (api) => { exports.electron = api.electron; };\n');
  const h = await lib('harness').loadAddon(dir);
  const { electron } = h.main.api;
  const given = /electron: \{ ([^}]+) \}/.exec(fs.readFileSync(path.join(ROOT, 'src/main/main.js'), 'utf8'))[1].split(', ').sort();
  assert.deepEqual(Object.keys(electron).sort(), given);
  assert.throws(() => electron.clipboard, /no "clipboard".*navigator\.clipboard/);
  assert.throws(() => electron.net, /no "net".*fetch/);
  assert.throws(() => electron.safeStorage, /only app, BrowserWindow/);
});
