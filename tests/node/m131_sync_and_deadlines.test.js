// Sync All tells the truth about a failed addon and can run again; what is still due is one list, soonest first; and an
// addon's Calendar entries open the coursework they stand for.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');

function loaders({ sync, addons = [] }) {
  const toasts = [];
  const meta = { textContent: '' };
  const element = () => ({ textContent: '', innerHTML: '', className: '', style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener() {}, querySelectorAll: () => [], querySelector: () => null });
  const state = { todos: [], view: 'today' };
  const known = {
    polykit: { schedule: { get: async () => null }, settings: { get: async () => ({}) } },
    $: (id) => (id === 'sync-hover-meta' ? meta : element()),
    state,
    APP_TIMERS: { setInterval: () => 0, clearInterval: () => {} },
    toast: (text) => toasts.push(text),
    loadTasksState: async () => {},
    refreshHubStatsOnly: async () => {},
  };
  const api = new Proxy(known, { get: (t, k) => (k in t ? t[k] : () => undefined) });
  const { factory } = require(path.join(ROOT, 'src/renderer/features/dataLoaders.js'));
  globalThis.PolyKitAddons = { hasSyncHooks: () => true, runSync: sync, runHydrate: async () => {}, list: () => addons };
  const { tasksFeature } = require('../shared/taskModel');
  return { ...factory({ api, features: { shell: { themeUnchanged: () => () => true }, tasks: tasksFeature({ state }) } }), state, toasts, meta };
}

test('a sync that ended lets the next automatic one run', async (t) => {
  t.after(() => delete globalThis.PolyKitAddons);
  let runs = 0;
  const L = loaders({ sync: async () => { runs += 1; return []; } });
  await L.syncAllPortals(false, { reason: 'start' });
  await L.syncAllPortals(false, { reason: 'auto' });
  assert.equal(runs, 2, 'the hourly sync is not answered with the first one');
  await Promise.all([L.syncAllPortals(false), L.syncAllPortals(false)]);
  assert.equal(runs, 3, 'two at once are still one');
});

test('Sync All names the addon that could not sync, and why', async (t) => {
  t.after(() => delete globalThis.PolyKitAddons);
  const L = loaders({
    sync: async () => [{ addonId: 'my-lms', message: 'The site did not answer.' }],
    addons: [{ id: 'my-lms', name: 'My LMS' }],
  });
  await L.triggerManualSync();
  assert.equal(L.toasts.at(-1), 'Could not sync My LMS: The site did not answer.');
  assert.equal(L.meta.textContent, 'Could not sync My LMS');
  assert.equal(L.state.lastSyncedAt, undefined, 'and the last good sync keeps its time');

  const ok = loaders({ sync: async () => [] });
  await ok.triggerManualSync();
  assert.equal(ok.toasts.at(-1), 'Everything synced');
  assert.ok(ok.state.lastSyncedAt);
});

test('what is still due: assignments and quizzes together by time, without what is handed in', () => {
  require('../../src/shared/courseworkSchema.js');
  const S = require('../../src/renderer/core/addonSlots.js') && globalThis.PolyKitAddonSlots;
  const now = Date.UTC(2030, 0, 10);
  const at = (hours) => now / 1000 + hours * 3600;
  const opened = [];
  S.addCourseworkProvider({
    id: 'due-lms', addonId: 'due-lms', label: 'Due LMS', capabilities: [],
    getData: (kind) => ({
      assignments: [{ id: 1, title: 'Essay', dueAt: at(48) }, { id: 2, title: 'Handed in', dueAt: at(1), status: 'submitted' }, { id: 3, title: 'Past', dueAt: at(-1) }],
      assessments: [{ id: 9, title: 'Quiz', closeAt: at(5) }, { id: 10, title: 'Done quiz', closeAt: at(2), status: 'graded' }],
    })[kind] || [],
    openItem: (item) => opened.push(item),
  });
  assert.deepEqual(S.openDeadlines(now).filter((d) => d.item.providerId === 'due-lms').map((d) => d.item.title), ['Quiz', 'Essay']);
  assert.equal(S.nextDeadline(now).name, 'Quiz');

  const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  const layer = { addonId: 'due-lms', key: 'due-lms:due', label: 'Due', color: '', items: () => [
    { title: 'Essay', start: new Date(at(48) * 1000), coursework: { kind: 'assignments', id: 1 } },
    { title: 'Reading week', start: '2030-01-14', completed: true },
  ] };
  const [essay, week] = S.calendarItems(layer, new Date(now), new Date(now), dayKey);
  assert.deepEqual([essay.providerId, essay.itemKind, essay.itemId], ['due-lms', 'assignments', '1']);
  assert.equal(S.courseworkOpenItem({ providerId: essay.providerId, kind: essay.itemKind, id: essay.itemId }), true);
  assert.equal(opened.length, 1);
  assert.equal(week.dateKey, '2030-1-14', 'a bare day is that day in every time zone');
  assert.equal(week.itemId, undefined);
  assert.deepEqual([essay.completed, week.completed], [false, true]);
  S.removeByAddon('due-lms');
});
