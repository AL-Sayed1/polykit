'use strict';
// B0–B3: revision-checked storage, migrations, Kip's state migration and the bento grid model.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const revisioned = require('../../src/services/storage/revisionedFile');
const { runMigrations } = require('../../src/services/storage/migrations');
const { CompanionStore } = require('../../src/services/companionStore');
const { DashboardLayoutStore } = require('../../src/services/dashboardLayoutStore');
const { DashboardNoteStore, MAX_BYTES } = require('../../src/services/dashboardNoteStore');
const companionStorage = require('../../src/renderer/core/companionStorage');
const grid = require('../../src/shared/bentoGrid');
const { readSourceGroup, REPO_ROOT } = require('../shared/sourceTree');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m34-'));
const dir = () => fs.mkdtempSync(path.join(TMP, 'd-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

test('revisioned files refuse a stale write and keep the other writer’s data', () => {
  const file = path.join(dir(), 'a.json');
  assert.deepEqual(revisioned.read(file), { data: null, revision: null });
  const first = revisioned.write(file, { n: 1 }, { expectedRevision: null });
  assert.throws(() => revisioned.write(file, { n: 9 }, { expectedRevision: null }), revisioned.ConflictError);
  const second = revisioned.write(file, { n: 2 }, { expectedRevision: first.revision });
  assert.throws(() => revisioned.write(file, { n: 3 }, { expectedRevision: first.revision }), { code: 'REVISION_CONFLICT' });
  assert.deepEqual(revisioned.read(file), { data: { n: 2 }, revision: second.revision });
  assert.equal(fs.existsSync(`${file}.lock`), false);
});

test('migrations are idempotent and refuse files from a newer version', () => {
  const steps = { 0: (d) => ({ ...d, added: true }) };
  const once = runMigrations({ name: 't', data: { a: 1 }, currentVersion: 1, steps });
  assert.deepEqual(once, { data: { a: 1, added: true, version: 1 }, changed: true });
  assert.deepEqual(runMigrations({ name: 't', data: once.data, currentVersion: 1, steps }), { data: once.data, changed: false });
  assert.throws(() => runMigrations({ name: 't', data: { version: 2 }, currentVersion: 1, steps }), /newer/);
});

test('companion store imports legacy state once and never recovers a corrupt file to empty', () => {
  const root = dir();
  const store = new CompanionStore({ dataDir: root });
  assert.equal(store.get().exists, false);
  store.save({ custom: { phosphor: 'amber' }, level: 4, nonsense: 1 }, { migrate: true });
  store.save({ level: 1 }, { migrate: true });
  assert.equal(store.get().state.level, 4);
  assert.equal(store.get().state.nonsense, undefined);
  fs.writeFileSync(path.join(root, 'companion.json'), '{ broken');
  assert.throws(() => store.get(), { name: 'StoreReadError' });
  assert.ok(fs.readdirSync(root).some((f) => f.startsWith('companion.json.bak')), 'a backup copy is kept');
});

test('renderer companion storage migrates localStorage once and keeps the legacy keys', async () => {
  const legacy = new Map([[companionStorage.LEGACY_KEYS.celebratedLevel, '3'], [companionStorage.LEGACY_KEYS.custom, '{"hat":"cap"}']]);
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => legacy.get(k) ?? null };
  const store = new CompanionStore({ dataDir: dir() });
  const bridge = {
    get: async () => ({ success: true, ...store.get() }),
    save: async (patch, opts) => ({ success: true, ...store.save(patch, opts) }),
  };
  try {
    companionStorage.reset();
    assert.equal(await companionStorage.hydrate(bridge), true);
    assert.equal(companionStorage.get('celebratedLevel'), 3);
    assert.deepEqual(companionStorage.get('custom'), { hat: 'cap' });
    companionStorage.set('celebratedLevel', 5);
    await companionStorage.flush();
    assert.equal(store.get().state.celebratedLevel, 5);
    assert.equal(legacy.size, 2);
  } finally {
    companionStorage.reset();
    globalThis.localStorage = previous;
  }
});

test('Kip’s deadline memory moves into companion.json, also for users migrated before it did', async () => {
  const key = companionStorage.LEGACY_KEYS.deadlines;
  const legacy = new Map([[key, JSON.stringify({ 'task:1': { n: 2, turn: 't' } })]]);
  const previous = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => legacy.get(k) ?? null };
  const store = new CompanionStore({ dataDir: dir() });
  store.save({ level: 3 }); // a companion.json written before deadlines lived here
  const bridge = {
    get: async () => ({ success: true, ...store.get() }),
    save: async (patch, opts) => ({ success: true, ...store.save(patch, opts) }),
  };
  try {
    companionStorage.reset();
    await companionStorage.hydrate(bridge);
    assert.equal(store.get().state.deadlines['task:1'].n, 2);
    const memory = require('../../src/renderer/kip/deadlineMemory');
    memory.saveDeadlineMemory(memory.markDeadlinesHeard(['task:2'], memory.loadDeadlineMemory(), 'u'));
    await companionStorage.flush();
    assert.deepEqual(Object.keys(store.get().state.deadlines), ['task:1', 'task:2']);
    assert.equal(store.get().state.level, 3);
  } finally {
    companionStorage.reset();
    globalThis.localStorage = previous;
  }
});

test('no renderer code writes the migrated keys to localStorage any more', () => {
  const source = readSourceGroup('renderer');
  for (const key of Object.values(companionStorage.LEGACY_KEYS)) {
    assert.equal(new RegExp(`setItem\\(\\s*['"\`]${key}`).test(source), false, key);
  }
  const deadlineMemory = fs.readFileSync(path.join(REPO_ROOT, 'src/renderer/kip/deadlineMemory.js'), 'utf8');
  assert.equal(/localStorage/.test(deadlineMemory), false);
});

test('layout store: default, revision conflict, reset, and backups for unusable files', () => {
  const root = dir();
  const store = new DashboardLayoutStore({ dataDir: root });
  const initial = store.get();
  assert.equal(initial.isDefault, true);
  const saved = store.save(initial.layout, { expectedRevision: initial.revision });
  assert.throws(() => store.save(initial.layout, { expectedRevision: 'stale' }), { code: 'REVISION_CONFLICT' });
  assert.equal(store.get().revision, saved.revision);
  assert.equal(store.reset().isDefault, true);

  fs.writeFileSync(store.file, JSON.stringify({ version: 1, breakpoints: { lg: 'nope' } }));
  assert.equal(store.get().isDefault, true);
  assert.ok(fs.readdirSync(path.dirname(store.file)).some((f) => f.startsWith('layout.corrupt-')));
  fs.writeFileSync(store.file, '{ broken');
  assert.throws(() => store.get(), { name: 'StoreReadError' });
});

test('note store caps size and rejects ids that are not plain instance ids', () => {
  const store = new DashboardNoteStore({ dataDir: dir() });
  const first = store.write('sticky-note', 'hello', { expectedRevision: null });
  assert.equal(store.read('sticky-note').text, 'hello');
  assert.throws(() => store.write('sticky-note', 'x', { expectedRevision: null }), { code: 'REVISION_CONFLICT' });
  assert.throws(() => store.write('sticky-note', 'x'.repeat(MAX_BYTES + 1), { expectedRevision: first.revision }), /too long/);
  for (const id of ['../up', 'a/b', 'A', '']) assert.throws(() => store.read(id), /Invalid note id/);
});

// Widgets that start on the shelf instead of the board. Stat Cards waits there until someone adds it.
const SHELF_ONLY = ['stat-cards'];

test('default layout plus the fixed widgets covers every built-in Today widget', () => {
  const widgets = path.join(REPO_ROOT, 'src', 'renderer', 'features', 'today', 'widgets');
  const singletons = fs.readdirSync(widgets).filter((f) => f.endsWith('.js'))
    .map((f) => fs.readFileSync(path.join(widgets, f), 'utf8'))
    .filter((src) => !src.includes('multiple: true'))
    .map((src) => src.match(/registerWidget\(\{\s+id: '([a-z-]+)'/)[1]);
  const onBoard = grid.defaultLayout().breakpoints.lg.map((it) => it.widget);
  for (const id of SHELF_ONLY) assert.ok(!onBoard.includes(id), `${id} starts on the shelf, not the board`);
  const covered = [...onBoard, ...grid.FIXED_WIDGETS, ...SHELF_ONLY];
  assert.deepEqual(covered.sort(), singletons.sort());
});

const overlaps = (items) => items.some((a) => items.some((b) => grid.collides(a, b)));

test('grid engine: moving and resizing never overlap or leave the columns', () => {
  const lg = grid.defaultLayout().breakpoints.lg;
  assert.equal(overlaps(lg), false);
  const moved = grid.moveItem(lg, 'announcements', { x: 99, y: 0 }, 12);
  const ann = moved.find((it) => it.i === 'announcements');
  assert.deepEqual([ann.x, ann.y], [12 - ann.w, 0], 'pushed against the right edge, not past it');
  assert.equal(overlaps(moved), false);
  const resized = grid.resizeItem(lg, 'quick-tasks', { w: 1, h: 1 }, 12, { w: 3, h: 3 });
  const att = resized.find((it) => it.i === 'quick-tasks');
  assert.deepEqual([att.w, att.h], [3, 3]);
  assert.equal(overlaps(resized), false);
});

test('grid breakpoints derive from the wide layout and added widgets fill the first gap', () => {
  assert.deepEqual([1200, 700, 400].map(grid.breakpointForWidth), ['lg', 'md', 'sm']);
  const layout = grid.defaultLayout();
  for (const bp of ['md', 'sm']) {
    const items = grid.layoutForBreakpoint(layout, bp);
    assert.equal(items.length, layout.breakpoints.lg.length);
    assert.ok(items.every((it) => it.x >= 0 && it.x + it.w <= grid.COLS[bp]));
    assert.equal(overlaps(items), false);
  }
  let next = grid.addItem({ ...layout, breakpoints: { lg: [] } }, { i: 'a', widget: 'starred', w: 4, h: 4 });
  next = grid.addItem(next, { i: 'b', widget: 'sticky-note', w: 3, h: 4 });
  assert.deepEqual(next.breakpoints.lg.map((it) => [it.x, it.y]), [[0, 0], [4, 0]]);
  assert.equal(grid.removeItem(next, 'a').breakpoints.lg.length, 1);
  assert.notEqual(grid.nextInstanceId(next, 'a'), 'a');
});

test('layout validation rejects bad input', () => {
  const item = { i: 'a', widget: 'starred', x: 0, y: 0, w: 2, h: 2 };
  const layout = (items) => ({ breakpoints: { lg: items } });
  assert.equal(grid.validateLayout(layout([item])).ok, true);
  for (const bad of [null, {}, layout([item, item]), layout([{ ...item, i: '../x' }]), layout([{ ...item, x: 'a' }]),
    layout([{ ...item, config: 'text' }]), { breakpoints: { xl: [] } }]) {
    assert.equal(grid.validateLayout(bad).ok, false);
  }
});

test('a saved card that changed id keeps its place under the new one', () => {
  const root = dir();
  const file = path.join(root, 'dashboard', 'layout.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const card = (widget, x) => ({ i: widget, widget, x, y: 0, w: 6, h: 10 });
  const read = (items, extra = {}) => {
    fs.writeFileSync(file, JSON.stringify({ version: grid.VERSION, breakpoints: { lg: items }, customWidgets: [], ...extra }));
    return new DashboardLayoutStore({ dataDir: root }).get().layout.breakpoints.lg;
  };

  assert.deepEqual(read([card('moodle-updates', 0), card('deadlines', 6)]), [card('coursework-updates', 0), card('deadlines', 6)]);
  assert.deepEqual(read([card('coursework-updates', 0), card('moodle-updates', 6)]), [card('coursework-updates', 0)]);

  // A layout from before fixed rows also gets the card's minimum height under its new id.
  const [old] = read([{ ...card('moodle-updates', 0), h: 1 }], { version: 0 });
  assert.equal(old.widget, 'coursework-updates');
  assert.ok(old.h > 1);
});

test('a card takes the space of a hidden one beside it, and the saved layout is not touched', () => {
  const lg = grid.defaultLayout().breakpoints.lg;
  const saved = JSON.stringify(lg);
  const coursework = new Set(['coursework-updates', 'deadlines', 'announcements']);
  const drawn = grid.withoutHidden(lg, (it) => coursework.has(it.widget));
  const kip = drawn.find((it) => it.widget === 'kip-companion');
  assert.deepEqual([kip.x, kip.w], [0, 12]);
  assert.equal(drawn.some((it) => coursework.has(it.widget)), false);
  const table = drawn.find((it) => it.widget === 'timetable');
  assert.deepEqual([table.x, table.w], [0, 8], 'cards next to a shown card keep their size');
  assert.equal(JSON.stringify(lg), saved);
  assert.deepEqual(grid.withoutHidden(lg, () => false), lg);
});

test('a row with an empty card gets shorter as one, unless a card beside it fills its height', () => {
  const row = [{ i: 'a', x: 0, y: 0, w: 8, h: 13 }, { i: 'b', x: 8, y: 0, w: 4, h: 13 }, { i: 'c', x: 0, y: 13, w: 12, h: 9 }];
  const heights = (needs) => grid.shrinkEmpty(row, (it) => needs[it.i] || null).map((it) => it.h);
  assert.deepEqual(heights({ a: { rows: 4, empty: true }, b: { rows: 6, empty: false } }), [6, 6, 9]);
  assert.deepEqual(heights({ a: { rows: 4, empty: true } }), [13, 13, 9], 'b fills whatever it is given');
  assert.deepEqual(heights({ a: { rows: 4, empty: false }, b: { rows: 6, empty: false } }), [13, 13, 9], 'nothing is empty');
  const stacked = [{ i: 'a', x: 0, y: 0, w: 8, h: 7 }, { i: 'b', x: 8, y: 0, w: 4, h: 4 }, { i: 'c', x: 8, y: 4, w: 4, h: 3 }];
  assert.deepEqual(grid.shrinkEmpty(stacked, () => ({ rows: 4, empty: true })).map((it) => it.h), [7, 4, 3], 'stacked cards beside it: a gap would open');
});
