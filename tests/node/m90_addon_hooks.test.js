// Addon extension points: shortcuts that never share keys, manifest checks, Moodle data providers, addon question
// types, Help placement, and the places addons add to (Moodle Hub, Calendar, Tasks). See Help → Addons.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');

test('addon shortcuts join the registry, keep their own keys and never take keys another action has', () => {
  const S = require('../../src/shared/shortcuts.js');
  try {
    const problems = S.setAddonActions([
      {
        id: 'myuni',
        name: 'My Uni',
        shortcuts: [
          { name: 'grades', label: 'Open Grades', keys: 'Mod+Shift+G', view: 'myuni-grades' },
          { name: 'clash', label: 'Clash', keys: 'Mod+K' }, // Spotlight already has it
          { name: 'Bad Name', label: 'x', keys: 'Mod+Shift+Y' },
        ],
      },
      { id: 'other', name: 'Other', shortcuts: [{ name: 'grades2', label: 'Also grades', keys: 'Mod+Shift+G' }] },
    ]);
    assert.ok(S.CATEGORIES.some((c) => c.id === 'addon.myuni' && c.label === 'My Uni'));
    assert.equal(S.getAction('addon.myuni.grades').view, 'myuni-grades');
    assert.equal(S.getAction('addon.myuni.Bad Name'), null);
    assert.ok(problems.some((p) => p.addonId === 'myuni' && /Bad Name/.test(p.message)));

    const b = S.resolveBindings({}, 'win32');
    assert.equal(b['addon.myuni.grades'], 'Mod+Shift+G');
    assert.equal(b['addon.other.grades2'], '', 'a later addon never gets keys an earlier one has');
    assert.equal(b['addon.myuni.clash'], '', 'an addon never gets keys a built-in action has');
    assert.equal(b['view.moodle'], S.builtInDefaultFor(S.getAction('view.moodle'), 'win32'), 'built-in defaults are never moved by addons');
    assert.equal(S.defaultMovedBy('view.moodle'), '');
    const values = Object.values(b).filter(Boolean);
    assert.equal(new Set(values).size, values.length, 'no two actions share keys');

    const blocked = S.blockedDefault('addon.myuni.clash', {}, 'win32');
    assert.equal(blocked.accelerator, 'Mod+K');
    assert.ok(blocked.by && !blocked.by.addonId, 'names the built-in action that has the keys');

    // A person's own choice wins, and keys they chose for an addon that is off are kept but claim nothing.
    const mine = S.resolveBindings({ 'addon.myuni.clash': 'Mod+Shift+J' }, 'win32');
    assert.equal(mine['addon.myuni.clash'], 'Mod+Shift+J');
    S.setAddonActions([]);
    assert.equal(S.getAction('addon.myuni.grades'), null);
    assert.equal(S.resolveBindings({}, 'win32')['view.moodle'], S.builtInDefaultFor(S.getAction('view.moodle'), 'win32'));
    assert.ok('addon.myuni.clash' in S.sanitizeOverrides({ 'addon.myuni.clash': 'Mod+Shift+J' }, 'win32'));
  } finally {
    S.setAddonActions([]);
  }
});

test('the manifest checks shortcuts and window files', () => {
  const { normalizeManifest, ADDON_WINDOWS } = require('../../src/services/addonPackage');
  const base = { id: 'myuni', name: 'My Uni', version: '1.0.0' };
  const m = normalizeManifest({
    ...base,
    shortcuts: [{ name: 'grades', label: 'Grades', keys: { win: 'Ctrl+Alt+G', mac: 'Mod+Alt+G' } }],
    windows: { kipPet: { scripts: ['windows/kip.js'], styles: ['windows/kip.css'] } },
  });
  assert.equal(m.shortcuts[0].name, 'grades');
  assert.equal(m.shortcutDefaults, undefined);
  assert.deepEqual(m.windows.kipPet, { scripts: ['windows/kip.js'], styles: ['windows/kip.css'] });
  assert.deepEqual(ADDON_WINDOWS, ['kipPet', 'kipPanel']);
  assert.throws(() => normalizeManifest({ ...base, windows: { settings: { scripts: [] } } }), /not a PolyKit window/);
  assert.throws(() => normalizeManifest({ ...base, windows: { kipPet: { scripts: ['kip.css'] } } }), /\.js file/);
  assert.throws(() => normalizeManifest({ ...base, windows: { kipPanel: { styles: ['../x.css'] } } }));
  assert.deepEqual(normalizeManifest(base).windows, {});
});

test('a package must include every window file its manifest names', () => {
  const { buildPackage, parsePackage } = require('../../src/services/addonPackage');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-addon-win-'));
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'myuni', name: 'My Uni', version: '1.0.0', windows: { kipPet: { scripts: ['kip.js'] } } }));
  assert.throws(() => parsePackage(buildPackage(dir)), /kip\.js/);
  fs.writeFileSync(path.join(dir, 'kip.js'), 'PolyKitAddonWindow.register("myuni", () => {});');
  assert.deepEqual(parsePackage(buildPackage(dir)).manifest.windows.kipPet.scripts, ['kip.js']);
});

test('the addon host lists each window\'s files only for that window', () => {
  const { createAddonHost } = require('../../src/main/addonHost');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-addon-host-'));
  const dir = path.join(dataDir, 'addons', 'myuni');
  fs.mkdirSync(path.join(dir, 'w'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({
    id: 'myuni', name: 'My Uni', version: '1.0.0',
    renderer: { scripts: ['app.js'] },
    windows: { kipPet: { scripts: ['w/kip.js'], styles: ['w/kip.css'] } },
  }));
  for (const f of ['app.js', 'w/kip.js', 'w/kip.css']) fs.writeFileSync(path.join(dir, f), '');
  const host = createAddonHost({ store: { getUserDataDir: () => dataDir, loadConfig: () => ({}), saveConfig() {} }, appVersion: '3.0.0', env: {} });
  host.loadAll();
  const page = host.rendererAddons();
  assert.deepEqual(page[0].scripts, ['polykit-addon://myuni/app.js']);
  assert.deepEqual(host.rendererAddons('kipPet'), [{ id: 'myuni', name: 'My Uni', version: '1.0.0', scripts: ['polykit-addon://myuni/w/kip.js'], styles: ['polykit-addon://myuni/w/kip.css'] }]);
  assert.deepEqual(host.rendererAddons('kipPanel'), []);
});

test('Moodle data providers: one addon per name, with the built-in way as next()', async () => {
  const { createDataProviders } = require('../../src/services/moodle/dataProviders');
  const calls = [];
  const client = {
    async call(fn, params) {
      calls.push([fn, params]);
      return { from: 'moodle', fn, params };
    },
    async getCourses(limit) {
      return [{ id: 1 }, { id: 2, hidden: true }].slice(0, limit ?? 2);
    },
    async logout() {},
  };
  const p = createDataProviders(client);
  const giveBack = p.provide('myuni', 'core_files_get_files', async (params, next) => (params.old ? { from: 'portal' } : next({ ...params, extra: 1 })));
  assert.deepEqual(await client.call('core_files_get_files', { old: true }), { from: 'portal' });
  assert.deepEqual(await client.call('core_files_get_files', { a: 1 }), { from: 'moodle', fn: 'core_files_get_files', params: { a: 1, extra: 1 } });
  assert.deepEqual((await client.call('core_webservice_get_site_info', {})).from, 'moodle', 'other functions are untouched');

  p.provide('myuni', 'getCourses', async (next) => (await next()).filter((c) => !c.hidden));
  assert.deepEqual(await client.getCourses(), [{ id: 1 }]);
  assert.deepEqual(await client.getCourses(1), [{ id: 1 }], 'next() with no arguments keeps the caller\'s');

  assert.throws(() => p.provide('other', 'core_files_get_files', () => null), /Could not take over/);
  assert.throws(() => p.provide('other', 'logout', () => null));
  assert.throws(() => p.provide('other', 'noSuchMethod', () => null));
  assert.deepEqual(p.list().map((x) => [x.name, x.kind, x.addonId]).sort(), [['core_files_get_files', 'function', 'myuni'], ['getCourses', 'method', 'myuni']]);

  giveBack();
  assert.equal((await client.call('core_files_get_files', { old: true })).from, 'moodle');
  p.provide('other', 'core_files_get_files', async () => ({ from: 'other' }));
  assert.equal((await client.call('core_files_get_files', {})).from, 'other', 'a name given back can be taken by another addon');
});

test('addon question types keep their own data, from import to the deck store', () => {
  const { normalizeQuestionType, isAddonQuestionType } = require('../../src/services/study/questionTypes');
  const { cardFingerprint } = require('../../src/services/study/questionTypes/dedup');
  const { registerFirstQuestionParser, parseWithFirstParser } = require('../../src/services/moodle/questionParsers');
  const { StudyDeckStore } = require('../../src/services/studyDeckStore');

  assert.equal(isAddonQuestionType('myuni:map-pin'), true);
  assert.equal(normalizeQuestionType('myuni:map-pin'), 'myuni:map-pin');
  assert.notEqual(normalizeQuestionType('nope:'), 'nope:');
  const a = { type: 'myuni:map-pin', prompt: 'Where?', data: { place: 'A' } };
  assert.notEqual(cardFingerprint(a), cardFingerprint({ ...a, data: { place: 'B' } }));

  registerFirstQuestionParser('pmatchjme', (ctx) => (ctx.rightAnswerRaw ? { type: 'myuni:map-pin', prompt: ctx.basePrompt, data: { place: ctx.rightAnswerRaw } } : null));
  const card = parseWithFirstParser('PMATCHJME', { aid: 7, rawType: 'pmatchjme', basePrompt: 'Where?', rightAnswerRaw: 'North Hall' });
  assert.deepEqual(card.source, { kind: 'moodle_quiz', attemptId: 7, moodleType: 'pmatchjme' });
  assert.equal(parseWithFirstParser('pmatchjme', { aid: 7, rawType: 'pmatchjme' }), null, 'null hands the question back');

  const store = new StudyDeckStore({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pk-addon-deck-')) });
  const deck = store.createDeck({ title: 'Maps', cards: [{ type: 'myuni:map-pin', prompt: 'Where?', answerText: 'North Hall', data: { place: 'North Hall' } }] });
  const saved = store.getDeck(deck.id).cards[0];
  assert.equal(saved.type, 'myuni:map-pin');
  assert.deepEqual(saved.data, { place: 'North Hall' });
});

test('addon question types grade in Exam Mode, and a failing hook leaves the card ungraded', () => {
  const T = require('../../src/renderer/features/study/questionTypes/addonTypes.js');
  const labels = {};
  const handlers = new Map();
  T.register({
    type: 'myuni:map-pin',
    label: 'Map pin',
    render: () => true,
    isAnswered: (card, answer) => Boolean(answer),
    grade: (card, answer) => ({ kind: answer === card.data.place ? 'correct' : 'wrong' }),
    answerBox: true,
    print: (card) => ({ blocks: [{ kind: 'text', text: card.data.place }] }),
  }, { registerQuestionType: (t, fn) => handlers.set(t, fn), registerModalExtras() {}, labels });
  T.register({ type: 'myuni:broken', label: 'Broken', render: () => true, grade: () => { throw new Error('x'); } },
    { registerQuestionType() {}, registerModalExtras() {}, labels });
  const card = { type: 'myuni:map-pin', data: { place: 'North Hall' }, answerText: 'North Hall' };
  assert.equal(labels['myuni:map-pin'], 'Map pin');
  assert.ok(handlers.has('myuni:map-pin'));
  assert.equal(T.isAnswered(card, ''), false);
  assert.equal(T.grade(card, 'North Hall').kind, 'correct');
  assert.equal(T.grade(card, 'West Wing').kind, 'wrong');
  assert.equal(T.grade({ type: 'myuni:broken' }, 'a').kind, 'ungraded');
  assert.equal(T.grade({ type: 'flashcard' }, 'a'), null, 'built-in types are left to PolyKit');
  assert.equal(T.showsAnswerBox('myuni:map-pin'), true);
  assert.deepEqual(T.print(card), { label: 'Map pin', blocks: [{ kind: 'text', text: 'North Hall' }], answer: [] });
  assert.equal(T.print({ type: 'myuni:broken' }), null, 'without print the card prints as a flashcard');
  assert.equal(T.print({ type: 'myuni:map-pin' }), null, 'a print that throws does not stop the export');
});

test('Help: addon pages sit next to the page they name, and sections can be added to any page', () => {
  global.window = global;
  delete require.cache[require.resolve('../../src/shared/helpDocs.js')];
  const D = require('../../src/shared/helpDocs.js');
  for (const f of fs.readdirSync(path.join(ROOT, 'src/renderer/features/help/pages'))) require(path.join(ROOT, 'src/renderer/features/help/pages', f));
  const page = (id, extra = {}) => ({ id, group: 'addons', title: id, summary: 's', icon: 'puzzle', sections: [{ id: 'a', title: 'A', blocks: [] }], ...extra });
  D.addPages([page('myuni-grades', { after: 'quizzes-grades' }), page('myuni-first', { before: 'moodle-courses' }), page('myuni-next', { after: 'myuni-grades' })]);
  const order = D.ordered().map((p) => p.id);
  assert.equal(order[order.indexOf('quizzes-grades') + 1], 'myuni-grades');
  assert.equal(order[order.indexOf('myuni-grades') + 1], 'myuni-next');
  assert.equal(order[order.indexOf('moodle-courses') - 1], 'myuni-first');
  const course = D.nav().find((g) => g.pages.some((p) => p.id === 'quizzes-grades'));
  assert.ok(course.pages.some((p) => p.id === 'myuni-grades'), 'a placed page shows in its neighbour\'s group');

  D.addSections('tasks', [{ id: 'myuni-portal', title: 'Send to the portal', blocks: [['p', 'x']] }]);
  assert.equal(D.get('tasks').sections.at(-1).id, 'myuni-portal');
  assert.throws(() => D.addSections('tasks', [{ id: 'myuni-portal', title: 'again' }]), /already there/);
  assert.throws(() => D.addSections('no-page', [{ id: 'x' }]), /no page/);
  assert.deepEqual(D.validate(), []);
});

test('the developer guide documents every new hook', () => {
  const guide = ['addons.js', 'addonHooks.js'].map((f) => fs.readFileSync(path.join(ROOT, 'src/renderer/features/help/pages', f), 'utf8')).join('\n');
  for (const needle of [
    'api.shortcuts.on', 'api.settings.addRow', 'api.settings.onShow', 'api.themes.register', 'api.help.addShowMe',
    'api.help.addSections', 'api.study.registerQuestionType', 'api.study.registerMoodleParser', 'api.moodleHub.addTab',
    'api.calendar.addLayer', 'api.tasks.addAction', 'api.moodle.provide', 'api.moodle.upload', 'api.moodle.download',
    'core_files_get_files', 'core_user_add_user_private_files', 'PolyKitAddonWindow.register', 'api.kip.addLines',
    'api.widgets.addStat', 'api.widgets.addUpNextAction', 'api.widgets.registerScope', 'api.data.readJson', 'api.html.parse',
    'api.pomodoro.addAction', 'api.settings.reveal', 'print(card)', 'api.mcp.addToolCard', 'api.schedule.decorateCourse', '\"notifications\"', 'once:',
  ]) assert.ok(guide.includes(needle), `the guide does not mention ${needle}`);
});

test('addon slots: Moodle Hub tabs and Calendar layers keep their own ids, and bad calendar items are skipped', () => {
  global.window = global;
  require('../../src/renderer/core/addonSlots.js');
  const S = global.PolyKitAddonSlots;
  assert.throws(() => S.addMoodleTab({ id: 'courses' }), /already has a tab/);
  S.addMoodleTab({ id: 'myuni-files', addonId: 'myuni', label: 'Private files' });
  assert.throws(() => S.addMoodleTab({ id: 'myuni-files' }), /already has a tab/);
  assert.throws(() => S.addCalendarLayer({ key: 'tasks' }), /already has a layer/);
  const layer = S.addCalendarLayer({
    key: 'addon:myuni:exams', addonId: 'myuni', label: 'Exams', color: 'var(--accent)',
    items: () => [
      { title: 'Networks exam', start: new Date(2026, 11, 20, 9, 30), url: 'http://not-https.example', location: 'Room 1' },
      { title: 'Holiday', start: '2026-12-16' },
      { start: '2026-12-17' },
      { title: 'Bad date', start: 'soon' },
    ],
  });
  const key = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  const items = S.calendarItems(layer, new Date(2026, 11, 1), new Date(2026, 11, 31), key);
  assert.equal(items.length, 2);
  assert.equal(items[0].timeLabel, '09:30');
  assert.equal(items[0].url, undefined, 'only https links are kept');
  assert.equal(items[1].timeLabel, 'All Day');
  const throwing = S.addCalendarLayer({ key: 'addon:myuni:broken', addonId: 'myuni', label: 'x', items: () => { throw new Error('boom'); } });
  const errors = [];
  const orig = console.error;
  console.error = (...a) => errors.push(a);
  try {
    assert.deepEqual(S.calendarItems(throwing, new Date(), new Date(), key), []);
  } finally {
    console.error = orig;
  }
});

test('addon pages join the View menu after the page they name, with the keys of the addon shortcut that opens them', () => {
  const S = require('../../src/shared/shortcuts.js');
  const topbar = require('../../src/main/topbar.js');
  try {
    S.setAddonActions([
      {
        id: 'myuni',
        name: 'My Uni',
        shortcuts: [{ name: 'grades', label: 'Open Grades', keys: 'Mod+Alt+4', view: 'myuni-grades' }],
      },
    ]);
    const bindings = S.resolveBindings({}, 'linux');
    const items = [
      { addonId: 'myuni', label: 'Grades', view: 'myuni-grades', where: 'view', after: 'calendar' },
      { addonId: 'myuni', label: 'Planner', view: 'myuni-plan', where: 'both' },
    ];
    const menu = topbar.buildApplicationMenuTemplate({ addonMenuItems: () => items }, bindings);
    const viewMenu = menu.find((m) => m.label === 'View').submenu.filter((i) => i.label);
    assert.deepEqual(viewMenu.slice(0, 8).map((i) => i.label), ['Today', 'Tasks', 'Calendar', 'Grades', 'Moodle Hub', 'Study Hub', 'AI Integration & MCP', 'Planner']);
    const keyOf = (label) => viewMenu.find((i) => i.label === label).accelerator;
    assert.equal(keyOf('Grades'), 'CmdOrCtrl+Alt+4');
    assert.equal(keyOf('Moodle Hub'), undefined, 'Mod+1–9 follow the sidebar, so workspace pages have no fixed keys');
    assert.equal(keyOf('Today'), 'CmdOrCtrl+1', 'Today is pinned first in the sidebar');
    assert.equal(keyOf('Planner'), undefined);
  } finally {
    S.setAddonActions([]);
  }
});

test('a shortcut that opens an addon page sits with the built-in page shortcuts, after the one it names', () => {
  const S = require('../../src/shared/shortcuts.js');
  try {
    S.setAddonActions([
      {
        id: 'myuni',
        name: 'My Uni',
        shortcuts: [
          { name: 'grades', label: 'Open Grades', keys: 'Mod+Shift+1', view: 'myuni-grades', after: 'view.calendar' },
          { name: 'plan', label: 'Open Planner', keys: 'Mod+Shift+2', view: 'myuni-plan' },
        ],
      },
    ]);
    const nav = S.ACTIONS.filter((a) => a.category === 'navigation').map((a) => a.id);
    assert.equal(nav[nav.indexOf('view.calendar') + 1], 'addon.myuni.grades');
    assert.equal(nav[nav.indexOf('view.ide') + 1], 'addon.myuni.plan');
    assert.ok(!S.CATEGORIES.some((c) => c.id === 'addon.myuni'), 'no empty addon group');
  } finally {
    S.setAddonActions([]);
  }
});

test('an addon Today card can ask for a spot and take the top of another card\'s space', () => {
  const G = require('../../src/shared/bentoGrid.js');
  const lg = G.defaultLayout().breakpoints.lg;
  const row = (items, id) => { const it = items.find((x) => x.i === id); return [it.x, it.y, it.w, it.h]; };
  const qt = row(lg, 'quick-tasks');
  const shared = G.shareItem(lg, { i: 'att', widget: 'att', w: 4, h: 6 }, { x: 8, y: 7 }, 'quick-tasks', 12, 3);
  assert.deepEqual(row(shared, 'att'), [8, qt[1], 4, 6], 'takes the top of the host, wherever the host sits now');
  assert.deepEqual(row(shared, 'quick-tasks'), [8, qt[1] + 6, 4, qt[3] - 6]);
  assert.deepEqual(row(shared, 'moodle-updates'), row(lg, 'moodle-updates'), 'nothing else moves');
  // Too big to share: the others move down instead, and nothing overlaps.
  const pushed = G.shareItem(lg, { i: 'big', widget: 'big', w: 4, h: 12 }, { x: 8, y: 7 }, 'quick-tasks', 12, 3);
  assert.deepEqual(row(pushed, 'big'), [8, qt[1], 4, 12]);
  assert.ok(!pushed.some((a) => pushed.some((b) => G.collides(a, b))));
});

test('addon slots: Stat Cards figures and Up Next buttons keep their own keys, and every added figure is kept', () => {
  global.window = global;
  require('../../src/renderer/core/addonSlots.js');
  const S = global.PolyKitAddonSlots;
  const value = () => '3.80';
  S.addStatCard({ key: 'myuni-gpa', addonId: 'myuni', label: 'GPA', value });
  assert.throws(() => S.addStatCard({ key: 'myuni-gpa', addonId: 'myuni', label: 'GPA', value }), /already has a stat card/);
  S.addStatCard({ key: 'other-gpa', addonId: 'other', label: 'GPA', value });
  assert.deepEqual(S.statCards().map((c) => c.key), ['myuni-gpa', 'other-gpa']);
  S.addUpNextAction({ key: 'myuni:attendance', addonId: 'myuni', label: 'Attendance', view: 'academics' });
  assert.throws(() => S.addUpNextAction({ key: 'myuni:attendance', addonId: 'myuni', label: 'Again', view: 'x' }), /already has a button/);
  assert.equal(S.upNextActions()[0].view, 'academics');
});

test('Stat Cards starts on the shelf', () => {
  const G = require('../../src/shared/bentoGrid.js');
  const board = G.defaultLayout().breakpoints.lg.map((it) => it.widget);
  assert.ok(!board.includes('stat-cards'), 'Stat Cards is added from the shelf');
});

test('addon alert types: the manifest lists them, the user\'s switch decides, and once keys show a single time', () => {
  const { normalizeManifest } = require('../../src/services/addonPackage');
  const base = { id: 'myuni', name: 'My Uni', version: '1.0.0' };
  const m = normalizeManifest({ ...base, notifications: [
    { id: 'attendance', label: 'Attendance Warnings', description: 'At 15% and 25%' },
    { id: 'grades', label: 'New grades', default: false },
  ] });
  assert.deepEqual(m.notifications.map((n) => [n.id, n.default]), [['attendance', true], ['grades', false]]);
  assert.deepEqual(normalizeManifest(base).notifications, []);
  assert.throws(() => normalizeManifest({ ...base, notifications: [{ id: 'Bad Id', label: 'x' }] }));
  assert.throws(() => normalizeManifest({ ...base, notifications: [{ id: 'ok' }] }));

  const { normalizeAddonCategories } = require('../../src/services/addonNotifyCategories');
  assert.deepEqual(normalizeAddonCategories({ 'myuni:grades': true, 'myuni:x': 'yes', nope: false, 'Bad:id': true }), { 'myuni:grades': true });

  const { DeadlineNotifier } = require('../../src/services/notifier');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-addon-notify-'));
  const shown = [];
  const client = { config: { notifier: { enabled: true, addon_categories: { 'myuni:attendance': false } } } };
  const n = new DeadlineNotifier(client, { statePath: path.join(tmp, 'notified.json'), notifyFn: (t, b) => shown.push([t, b]) });
  assert.equal(n.sendFromAddon({ addonId: 'myuni', category: 'attendance', title: 'Off', body: '' }), false, 'switched off');
  assert.equal(n.sendFromAddon({ addonId: 'myuni', category: 'grades', defaultOn: false, title: 'Default off', body: '' }), false);
  assert.equal(n.sendFromAddon({ addonId: 'myuni', category: 'fees', title: 'Fee due', body: 'Tomorrow', once: 'fee:1' }), true);
  assert.equal(n.sendFromAddon({ addonId: 'myuni', category: 'fees', title: 'Fee due', body: 'Tomorrow', once: 'fee:1' }), false, 'once');
  assert.equal(n.sendFromAddon({ addonId: 'other', title: 'No category', body: '', once: 'fee:1' }), true, 'once keys are per addon');
  client.config.notifier.enabled = false;
  assert.equal(n.sendFromAddon({ addonId: 'myuni', category: 'fees', title: 'Alerts off', body: '' }), false);
  assert.equal(n.sendFromAddon({ addonId: 'myuni', title: 'Uncategorized off', body: '' }), false, 'master switch blocks uncategorized addon alerts too');
  assert.deepEqual(shown.map((s) => s[0]), ['Fee due', 'No category']);
  n.updateSettings({ addon_categories: { 'myuni:grades': true } });
  assert.deepEqual(client.config.notifier.addon_categories, { 'myuni:attendance': false, 'myuni:grades': true });
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('addon host hardening: api.data, api.html, moodle proxy guardrails, protocol hiding and activate rollback', async () => {
  const { createAddonHost } = require('../../src/main/addonHost');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-addon-hard-'));
  const goodDir = path.join(dataDir, 'addons', 'good-addon');
  const badDir = path.join(dataDir, 'addons', 'bad-addon');
  fs.mkdirSync(path.join(goodDir, 'main'), { recursive: true });
  fs.mkdirSync(path.join(goodDir, 'renderer'), { recursive: true });
  fs.mkdirSync(badDir, { recursive: true });

  fs.writeFileSync(path.join(goodDir, 'addon.json'), JSON.stringify({
    id: 'good-addon', name: 'Good', version: '1.0.0', main: 'main/index.js', renderer: { scripts: ['renderer/app.js'] },
  }));
  fs.writeFileSync(path.join(goodDir, 'main', 'secret-helper.js'), 'module.exports = 1;');
  fs.writeFileSync(path.join(goodDir, 'renderer', 'app.js'), '// renderer');
  fs.writeFileSync(path.join(goodDir, 'main', 'index.js'), `
    exports.activate = (api) => {
      api.data.writeJson('cache/state.json', { ok: 42 });
      const $ = api.html.parse('<div class="hi">Hello</div>');
      api.ipc.handle('probe', () => ({
        stored: api.data.readJson('cache/state.json'),
        parsed: $('.hi').text(),
        logoutHidden: api.moodle.logout === undefined,
        downloadFileHidden: api.moodle.downloadFile === undefined,
        privateHidden: api.moodle._internal === undefined,
      }));
    };
  `);

  fs.writeFileSync(path.join(badDir, 'addon.json'), JSON.stringify({ id: 'bad-addon', name: 'Bad', version: '1.0.0', main: 'main.js' }));
  fs.writeFileSync(path.join(badDir, 'main.js'), `
    exports.activate = (api) => {
      api.moodle.provide('core_user_get_users', async () => ({ from: 'bad' }));
      throw new Error('boom');
    };
  `);

  const moodleClient = {
    baseUrl: 'https://moodle.example',
    token: 'tok',
    _internal: 'secret',
    async call() { return { from: 'core' }; },
    logout() {},
    downloadFile() {},
  };
  let savedConfig = { addons: {} };
  const store = {
    getUserDataDir: () => dataDir,
    loadConfig: () => JSON.parse(JSON.stringify(savedConfig)),
    saveConfig: (patch) => { savedConfig = { ...savedConfig, ...patch }; },
  };

  const host = createAddonHost({ store, appVersion: '3.0.2', env: {}, moodleClient });
  host.loadAll();
  await host.activateAll();

  const res = await host.invoke('good-addon', 'probe', []);
  assert.deepEqual(res.stored, { ok: 42 });
  assert.equal(res.parsed, 'Hello');
  assert.equal(res.logoutHidden, true);
  assert.equal(res.downloadFileHidden, true);
  assert.equal(res.privateHidden, true);

  // Protocol serves renderer files, never addon.json or main/* helpers.
  assert.ok(host.resolveAddonUrl('polykit-addon://good-addon/renderer/app.js'));
  assert.equal(host.resolveAddonUrl('polykit-addon://good-addon/addon.json'), null);
  assert.equal(host.resolveAddonUrl('polykit-addon://good-addon/main/secret-helper.js'), null);

  // Failed activate rolls back moodle.provide().
  assert.deepEqual(await moodleClient.call('core_user_get_users', {}), { from: 'core' });
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('generic addon slots: Kip signals, course badges, account metadata, MCP tool cards and widget scopes', () => {
  global.window = global;
  require('../../src/renderer/core/addonSlots.js');
  const S = global.PolyKitAddonSlots;
  S.addKipSignal({
    key: 'demo:alert',
    addonId: 'demo',
    priority: 'alert',
    expression: 'addon_alert',
    label: 'Cap Alert',
    pillTone: 'pill-urgent',
    when: () => ({ lines: ['Watch your cap!'] }),
  });
  const sigs = S.evaluateKipSignals();
  assert.ok(sigs.some((s) => s.key === 'demo:alert' && s.expression === 'addon_alert' && s.lines[0] === 'Watch your cap!'));

  S.addCourseDecorator('demo', (c) => (c.id === '101' ? { label: '18%', tone: 'warning', title: 'Absence rate' } : null));
  assert.deepEqual(S.courseBadges({ id: '101' }), [{ addonId: 'demo', label: '18%', tone: 'warning', title: 'Absence rate' }]);
  assert.deepEqual(S.courseBadges({ id: '202' }), []);

  S.addMcpToolCard({ key: 'demo:demo_tool', addonId: 'demo', name: 'demo_tool', description: 'Demo data' });
  assert.ok(S.mcpToolCards().some((c) => c.name === 'demo_tool'));

  S.addWidgetScope({ name: 'demo:stats', addonId: 'demo', label: 'Demo Stats', personal: true, sensitive: false, read: () => ({ count: 3 }) });
  const WS = require('../../src/shared/widgetScopes.js');
  const WP = require('../../src/shared/widgetPackage.js');
  assert.deepEqual(WS.buildScope('demo:stats', {}), { count: 3 });
  assert.equal(WP.isPersonalScope('demo:stats'), true);
});

test('sharedData namespacing & ownership: addons must prefix sections and cannot clear another source schedule', async () => {
  const { createSharedData } = require('../../src/main/sharedData');
  const { createAddonHost } = require('../../src/main/addonHost');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-campus-ns-'));
  let savedConfig = { addons: {} };
  const store = {
    getUserDataDir: () => dataDir,
    loadConfig: () => JSON.parse(JSON.stringify(savedConfig)),
    saveConfig: (patch) => { savedConfig = { ...savedConfig, ...patch }; },
  };
  const sharedData = createSharedData({ store });
  sharedData.updateSection('schedule', { courses: [{ subject: 'CS', courseNumber: '101' }] }, { source: 'manual' });

  const myuniDir = path.join(dataDir, 'addons', 'myuni');
  fs.mkdirSync(myuniDir, { recursive: true });
  fs.writeFileSync(path.join(myuniDir, 'addon.json'), JSON.stringify({ id: 'myuni', name: 'My Uni', version: '1.0.0', main: 'main.js' }));
  fs.writeFileSync(path.join(myuniDir, 'main.js'), `
    exports.activate = (api) => {
      api.ipc.handle('bad-section', () => api.sharedData.update('attendance', { pct: 10 }));
      api.ipc.handle('good-section', () => api.sharedData.update('myuni:attendance', { courses: [] }));
      api.ipc.handle('clear-manual', () => api.sharedData.clear('schedule'));
      // A third argument cannot write the snapshot's metadata, another section or the timetable's source.
      api.ipc.handle('meta-bypass', () => api.sharedData.update('myuni:attendance', { courses: [] }, { schedule: null, scheduleSource: 'myuni', 'other:grades': { forged: true } }));
      api.ipc.handle('own-and-clear', () => {
        api.sharedData.update('schedule', { courses: [{ subject: 'CS', courseNumber: '202' }] });
        return api.sharedData.clear('schedule');
      });
    };
  `);

  const host = createAddonHost({ store, appVersion: '3.0.3', env: {}, sharedData });
  host.loadAll();
  await host.activateAll();
  try {
    await assert.rejects(() => host.invoke('myuni', 'bad-section', []), /start with "myuni:"/);
    assert.equal(await host.invoke('myuni', 'good-section', []), true);
    assert.ok(sharedData.readSnapshot()['myuni:attendance']);
    assert.equal(await host.invoke('myuni', 'meta-bypass', []), true);
    const snap = sharedData.readSnapshot();
    assert.deepEqual(snap.schedule, { courses: [{ subject: 'CS', courseNumber: '101' }] }, 'the manual timetable is untouched');
    assert.notEqual(snap.scheduleSource, 'myuni');
    assert.equal(snap['other:grades'], undefined, 'no other section can be written');
    assert.equal(snap['myuni:attendanceSource'], 'myuni');
    await assert.rejects(() => host.invoke('myuni', 'clear-manual', []), /scheduleSource|another source|manual/i);
    assert.equal(await host.invoke('myuni', 'own-and-clear', []), true);
    assert.deepEqual(sharedData.readSnapshot().schedule, { courses: [{ subject: 'CS', courseNumber: '101' }] }, 'clearing its own timetable brings the typed one back');
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('api.store legacy config: addons read keys PolyKit does not own and clear them through the config store', async () => {
  const { createConfigStore } = require('../../src/services/configStore');
  const { createAddonHost } = require('../../src/main/addonHost');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-legacy-cfg-'));
  const cfgPath = path.join(dataDir, 'config.json');
  fs.writeFileSync(cfgPath, JSON.stringify({ theme: 'dark', oldtool: { username: 'u1', password: 'plain' }, other: 1 }));
  const store = createConfigStore({ configPath: cfgPath, dataDir });
  assert.deepEqual(store.foreignConfigKeys().sort(), ['oldtool', 'other']);
  assert.throws(() => store.readForeignConfig('moodle'), /not a legacy config key/);
  // A settings save (before any addon is installed) keeps them for the addon that takes them over later.
  const saved = store.saveConfig({ theme: 'dark', brandnew: true });
  assert.equal('oldtool' in saved, false, 'a save never returns keys PolyKit does not use');
  assert.equal('brandnew' in saved, false);
  const onDisk = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  assert.deepEqual(onDisk.oldtool, { username: 'u1', password: 'plain' }, 'a save keeps keys an older build left');
  assert.equal(onDisk.other, 1);
  assert.equal('brandnew' in onDisk, false, 'a save never adds a key PolyKit does not use');

  const dir = path.join(dataDir, 'addons', 'myuni');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'myuni', name: 'My Uni', version: '1.0.0', main: 'main.js' }));
  fs.writeFileSync(path.join(dir, 'main.js'), `
    exports.activate = (api) => {
      api.ipc.handle('read', (key) => api.store.legacyConfig(key));
      api.ipc.handle('clear', (keys) => api.store.clearLegacyConfig(keys));
    };
  `);
  const host = createAddonHost({ store, appVersion: '3.0.3', env: {} });
  host.loadAll();
  await host.activateAll();
  try {
    assert.deepEqual(await host.invoke('myuni', 'read', ['oldtool']), { username: 'u1', password: 'plain' });
    assert.equal(await host.invoke('myuni', 'read', ['missing']), null);
    await assert.rejects(() => host.invoke('myuni', 'read', ['moodle']), /not a legacy config key/);
    await assert.rejects(() => host.invoke('myuni', 'clear', [['theme']]), /not a legacy config key/);
    assert.deepEqual(await host.invoke('myuni', 'clear', [['oldtool']]), ['oldtool']);
    const after = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    assert.equal(after.oldtool, undefined, 'the named key is removed');
    assert.equal(after.other, 1, 'keys the addon did not name stay');
    assert.equal(after.theme, 'dark', 'core settings kept');
    assert.deepEqual(await host.invoke('myuni', 'clear', [['oldtool']]), [], 'nothing left to drop');
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('uninstall cleanup removes addon-data and owned shared_data sections while preserving manual schedule', () => {
  const { createSharedData } = require('../../src/main/sharedData');
  const { createAddonHost } = require('../../src/main/addonHost');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-addon-clean-'));
  const addonsDir = path.join(dataDir, 'addons');
  const addonDir = path.join(addonsDir, 'myuni');
  const addonDataDir = path.join(dataDir, 'addon-data', 'myuni');
  fs.mkdirSync(addonDir, { recursive: true });
  fs.mkdirSync(addonDataDir, { recursive: true });
  fs.writeFileSync(path.join(addonDir, 'addon.json'), JSON.stringify({ id: 'myuni', name: 'My Uni', version: '1.0.0' }));
  fs.writeFileSync(path.join(addonDataDir, 'cache.json'), '{"x":1}');

  let savedConfig = { addons: { myuni: { flag: true } }, notifier: { addon_categories: { 'myuni:alerts': true, 'other:alerts': true } }, userShortcuts: { 'addon.myuni.sync': { keys: ['Mod+Shift+U'] }, 'addon.myuni-two.go': { keys: ['Mod+Shift+G'] }, 'core.sync': { keys: ['Mod+R'] } } };
  const store = {
    getUserDataDir: () => dataDir,
    loadConfig: () => JSON.parse(JSON.stringify(savedConfig)),
    saveConfig: (patch) => { savedConfig = { ...savedConfig, ...patch }; },
  };
  const sharedData = createSharedData({ store });
  sharedData.updateSection('schedule', { courses: [{ subject: 'CS', courseNumber: '101' }] }, { source: 'manual' });
  sharedData.updateSection('myuni:attendance', { courses: [] }, { source: 'myuni' });
  sharedData.updateSection('other:grades', { gpa: 3.9 }, { source: 'other' });

  const host = createAddonHost({ store, appVersion: '3.0.3', env: {}, sharedData });
  host.loadAll();
  host.markRemove('myuni');
  const res = host.applyPending();
  assert.ok(res.some((r) => r.id === 'myuni' && r.action === 'removed'));
  assert.equal(fs.existsSync(addonDataDir), false, 'addon-data/<id> is removed on uninstall');
  const snap = sharedData.readSnapshot();
  assert.equal(snap['myuni:attendance'], undefined, 'addon campus sections removed');
  assert.ok(snap['other:grades'], 'other addon section preserved');
  assert.ok(snap.schedule, 'manual schedule preserved');
  assert.equal(savedConfig.notifier.addon_categories['myuni:alerts'], undefined);
  assert.equal(savedConfig.notifier.addon_categories['other:alerts'], true);
  assert.deepEqual(Object.keys(savedConfig.userShortcuts).sort(), ['addon.myuni-two.go', 'core.sync'], 'only this addon\'s shortcut keys are removed');

  // Owned schedule IS removed when scheduleSource === addonId.
  const addonDir2 = path.join(addonsDir, 'myuni2');
  const addonDataDir2 = path.join(dataDir, 'addon-data', 'myuni2');
  fs.mkdirSync(addonDir2, { recursive: true });
  fs.mkdirSync(addonDataDir2, { recursive: true });
  fs.writeFileSync(path.join(addonDir2, 'addon.json'), JSON.stringify({ id: 'myuni2', name: 'My Uni 2', version: '1.0.0' }));
  sharedData.updateSection('schedule', { courses: [{ subject: 'MATH', courseNumber: '101' }] }, { scheduleSource: 'myuni2' });
  const host2 = createAddonHost({ store, appVersion: '3.0.3', env: {}, sharedData });
  host2.loadAll();
  host2.markRemove('myuni2');
  host2.applyPending();
  const afterRemove = sharedData.readSnapshot();
  assert.equal(afterRemove.schedule.courses[0].subject, 'CS', "removing the addon that owned the timetable brings back the one typed before it");
  assert.equal(afterRemove.scheduleSource, 'manual');
  assert.equal(afterRemove.manualSchedule, undefined);

  // With nothing typed before, the addon's timetable simply goes.
  sharedData.updateSection('schedule', null, { scheduleSource: 'manual' });
  const addonDir3 = path.join(addonsDir, 'myuni3');
  fs.mkdirSync(addonDir3, { recursive: true });
  fs.writeFileSync(path.join(addonDir3, 'addon.json'), JSON.stringify({ id: 'myuni3', name: 'My Uni 3', version: '1.0.0' }));
  sharedData.updateSection('schedule', { courses: [{ subject: 'PHYS', courseNumber: '101' }] }, { scheduleSource: 'myuni3' });
  const host3 = createAddonHost({ store, appVersion: '3.0.3', env: {}, sharedData });
  host3.loadAll();
  host3.markRemove('myuni3');
  host3.applyPending();
  assert.equal(sharedData.readSnapshot().schedule, undefined, 'addon-owned schedule is removed on uninstall');
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('api.storage keeps JSON per addon and removal wipes it at the next start', () => {
  const Store = require('../../src/shared/addonStorage.js');
  const m = new Map();
  const ls = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; } };
  const a = Store.create('myuni', ls);
  const b = Store.create('myuni-two', ls);
  assert.equal(a.get('courses', []).length, 0, 'fallback when nothing is saved');
  assert.equal(a.set('courses', [{ code: 'CS101' }]), true);
  b.set('courses', ['other']);
  assert.deepEqual(a.get('courses'), [{ code: 'CS101' }]);
  assert.deepEqual(b.get('courses'), ['other'], 'one addon never sees another\'s keys, even with a similar id');
  assert.deepEqual(a.keys(), ['courses']);
  assert.throws(() => a.set('x', () => 1), /must be JSON/);
  assert.throws(() => a.set('', 1), /keys are 1 to/);
  assert.throws(() => a.set('big', 'x'.repeat(Store.MAX_VALUE + 1)), /one value can be/);
  a.set('gone', 1);
  a.set('gone', null);
  assert.equal(a.get('gone', 'none'), 'none', 'null removes a key');
  m.set('pk-addon:myuni:broken', '{');
  assert.equal(a.get('broken', 'fb'), 'fb', 'an unreadable value gives the fallback');
  assert.equal(Store.forget(['myuni', 'Bad Id'], ls) > 0, true);
  assert.deepEqual(a.keys(), [], 'forget wipes the removed addon');
  assert.deepEqual(b.keys(), ['courses'], 'and leaves the others');

  // The host tells the app window which addons were removed, once.
  const { createAddonHost } = require('../../src/main/addonHost');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-addon-storage-'));
  try {
    const dir = path.join(dataDir, 'addons', 'myuni');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'myuni', name: 'My Uni', version: '1.0.0' }));
    const store = { getUserDataDir: () => dataDir, loadConfig: () => ({}), saveConfig() {} };
    const host = createAddonHost({ store, appVersion: '3.0.3', env: {} });
    host.loadAll();
    host.markRemove('myuni');
    host.applyPending();
    const handlers = new Map();
    host.registerIpc({ handle: (name, fn) => handlers.set(name, fn) });
    const renderer = handlers.get('addons:renderer');
    assert.deepEqual(renderer({}, 'kipPet').forgetStorage, undefined, 'only the app window forgets');
    assert.deepEqual(renderer({}, '').forgetStorage, ['myuni']);
    assert.deepEqual(renderer({}, '').forgetStorage, [], 'asked once per start');
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }

  const html = fs.readFileSync(path.join(ROOT, 'src/renderer/index.html'), 'utf8');
  assert.ok(html.indexOf('shared/addonStorage.js') < html.indexOf('core/addons.js'), 'storage loads before the addon loader');
  for (const page of ['kipPet.html', 'kipPanel.html']) {
    const w = fs.readFileSync(path.join(ROOT, 'src/renderer', page), 'utf8');
    assert.ok(w.indexOf('shared/addonStorage.js') > 0 && w.indexOf('shared/addonStorage.js') < w.indexOf('boot/addonWindow.js'), `${page} loads storage before addon scripts`);
  }
});

test('Moodle question-parser clash detection: first addon wins and second gets a notice', async () => {
  const { createAddonHost } = require('../../src/main/addonHost');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-qparser-clash-'));
  const a1 = path.join(dataDir, 'addons', 'addon-a');
  const a2 = path.join(dataDir, 'addons', 'addon-b');
  fs.mkdirSync(a1, { recursive: true });
  fs.mkdirSync(a2, { recursive: true });
  fs.writeFileSync(path.join(a1, 'addon.json'), JSON.stringify({ id: 'addon-a', name: 'A', version: '1.0.0', main: 'main.js' }));
  fs.writeFileSync(path.join(a1, 'main.js'), `
    exports.activate = (api) => {
      const reg = api.study.registerMoodleParser('testclashqtype', () => ({ type: 'addon-a:custom', prompt: 'Q' }));
      api.ipc.handle('ok', () => typeof reg === 'function');
    };
  `);
  fs.writeFileSync(path.join(a2, 'addon.json'), JSON.stringify({ id: 'addon-b', name: 'B', version: '1.0.0', main: 'main.js' }));
  fs.writeFileSync(path.join(a2, 'main.js'), `
    exports.activate = (api) => {
      const reg = api.study.registerMoodleParser('testclashqtype', () => ({ type: 'addon-b:custom', prompt: 'Q2' }));
      api.ipc.handle('res', () => reg);
    };
  `);
  const store = { getUserDataDir: () => dataDir, loadConfig: () => ({}), saveConfig() {} };
  const host = createAddonHost({ store, appVersion: '3.0.3', env: {} });
  host.loadAll();
  await host.activateAll();
  try {
    assert.equal(await host.invoke('addon-a', 'ok', []), true);
    assert.equal(await host.invoke('addon-b', 'res', []), null);
    const bEntry = host.list().find((e) => e.id === 'addon-b');
    assert.ok((bEntry?.notices || []).some((n) => /testclashqtype/i.test(n) && /addon-a/i.test(n)), JSON.stringify(bEntry?.notices));
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('renderer rollback on init error, plus api.ui.confirm and MCP opts.html.parse', async () => {
  const vm = require('vm');
  const { createDocument } = require(path.join(ROOT, 'ai-skill/skills/polykit-addon/scripts/lib/dom.js'));
  const doc = createDocument();
  const origCreate = doc.createElement.bind(doc);
  doc.createElement = (tag) => {
    const node = origCreate(tag);
    if (String(tag).toLowerCase() === 'template') {
      Object.defineProperty(node, 'content', {
        get() {
          const frag = doc.createDocumentFragment();
          for (const c of [...node.childNodes]) frag.appendChild(c);
          return frag;
        },
      });
    }
    return node;
  };
  doc.body.innerHTML = `
    <div id="addon-views-slot"></div>
    <div id="sidebar-pages"></div>
    <div id="addon-links-slot"></div>
    <div id="addon-status-slot"></div>
    <div id="set-sec-calendar"></div>
  `;
  let confirmArgs = null;
  let unregisteredView = '';
  let unregisteredWidget = '';
  let unregisteredTheme = '';
  const win = {
    document: doc,
    console: { log() {}, warn() {}, error() {}, info() {} },
    setTimeout, clearTimeout, setInterval, clearInterval, Promise, URL, Date, Math, JSON,
    PolyKitSheet: {
      confirm: async (opts) => { confirmArgs = opts; return true; },
    },
    PolyKitAddonSlots: {
      addStatCard() {}, addUpNextAction() {}, addKipSignal() {}, addCourseDecorator() {},
      addMcpToolCard() {}, addWidgetScope() {},
      removeByAddon(id) { this._removed = id; },
    },
    PolyKitHelpDocs: {
      addPages(p) { this._added = p; },
      removeByAddon(id) { this._removed = id; },
    },
    PolyKitHelpShowMe: { add() {} },
    PolyKitProjectMeta: require('../../src/shared/projectMeta'),
    PolyKitThemes: { register(d) { return d.id; }, unregister(t) { unregisteredTheme = t; }, dropMissing() {} },
    polykit: {
      addons: {
        rendererList: async () => ({
          success: true,
          addons: [{ id: 'broken-ui', name: 'Broken UI', version: '1.0.0', scripts: [], styles: ['polykit-addon://broken-ui/a.css'] }],
        }),
      },
    },
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/renderer/core/addons.js'), 'utf8'), win, { filename: 'addons.js' });

  win.PolyKitAddons.register('broken-ui', async (api) => {
    const confirmed = await api.ui.confirm({ title: 'Proceed?', text: 'Test', confirmLabel: 'Yes', danger: true });
    assert.equal(confirmed, true);
    api.views.add({ id: 'broken-ui-tab', title: 'Broken', html: '<div>Hi</div>' });
    api.widgets.register({ id: 'broken-ui-card', title: 'Card', category: 'schedule', html: '<div>W</div>', update() {} });
    api.settings.addRow({ section: 'calendar', title: 'Opt', html: '<input type="checkbox">' });
    api.links.add({ label: 'Portal', url: 'https://example.edu' });
    api.status.add({ id: 'chip', label: 'Chip', isOnline: () => true });
    api.themes.register({ id: 'darkx', label: 'DarkX', base: 'dark', vars: { '--accent': '#fff' } });
    api.sync.register(() => {});
    throw new Error('init crashed');
  });

  const entries = await win.PolyKitAddons.load({
    api: {
      toast() {},
      switchView() {},
      renderDashboard() {},
      TODAY_WIDGETS: { registerWidget() {}, mount() {}, unregisterWidget(w) { unregisteredWidget = w; } },
    },
    state: {},
    views: {
      registerView() {},
      unregisterView(v) { unregisteredView = v; },
      has: () => false,
    },
    features: {},
  });

  const broken = entries.find((e) => e.id === 'broken-ui');
  assert.equal(broken.status, 'failed');
  assert.equal(broken.error, 'init crashed');
  assert.deepEqual(JSON.parse(JSON.stringify(confirmArgs)), { title: 'Proceed?', text: 'Test', confirmLabel: 'Yes', cancelLabel: 'Cancel', danger: true });
  assert.equal(doc.head.querySelector('link[data-addon-style="broken-ui"]'), null, 'stylesheet rolled back');
  assert.equal(doc.getElementById('view-broken-ui-tab'), null, 'view DOM rolled back');
  assert.equal(doc.querySelector('.nav-btn[data-view="broken-ui-tab"]'), null, 'nav button rolled back');
  assert.equal(unregisteredView, 'broken-ui-tab');
  assert.equal(unregisteredWidget, 'broken-ui-card');
  assert.equal(unregisteredTheme, 'broken-ui:darkx');
  assert.equal(doc.getElementById('set-sec-calendar').querySelector('[data-addon="broken-ui"]'), null);
  assert.equal(doc.getElementById('addon-links-slot').querySelector('[data-addon="broken-ui"]'), null);
  assert.equal(doc.getElementById('addon-status-slot').querySelector('[data-addon="broken-ui"]'), null);
  assert.equal(win.PolyKitAddonSlots._removed, 'broken-ui');
  assert.equal(win.PolyKitHelpDocs._removed, 'broken-ui');
  assert.equal(win.PolyKitAddons.hasSyncHooks(), false, 'sync hook rolled back');

  // Verify MCP opts.html.parse
  const { createPolykitMcpServer } = require('../../src/mcp/createServer');
  const tmpMcp = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-mcp-html-'));
  const mDir = path.join(tmpMcp, 'addons', 'html-addon');
  fs.mkdirSync(mDir, { recursive: true });
  fs.writeFileSync(path.join(mDir, 'addon.json'), JSON.stringify({ id: 'html-addon', name: 'HTML', version: '1.0.0', mcp: 'mcp.js' }));
  fs.writeFileSync(path.join(mDir, 'mcp.js'), `
    let capturedParse = null;
    exports.register = ({ html }) => { capturedParse = html.parse; };
    exports.TOOL_NAMES = [];
    exports.getParsed = () => capturedParse('<div class="item"><b>Hello</b></div>')('.item b').text();
  `);
  createPolykitMcpServer({
    loadConfig: () => ({}),
    dataDir: tmpMcp,
    addonMcpModules: () => [{ id: 'html-addon', name: 'HTML', file: path.join(mDir, 'mcp.js') }],
  });
  assert.equal(require(path.join(mDir, 'mcp.js')).getParsed(), 'Hello');
  fs.rmSync(tmpMcp, { recursive: true, force: true });
});

test('sharedData: addon timetables are saved in the core shape, never over another addon, and read() is a copy', async () => {
  const { createSharedData } = require('../../src/main/sharedData');
  const { createAddonHost } = require('../../src/main/addonHost');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-campus-shape-'));
  const store = { getUserDataDir: () => dataDir, loadConfig: () => ({ addons: {} }), saveConfig() {} };
  const sharedData = createSharedData({ store });
  sharedData.updateSection('schedule', { courses: [{ id: 'm1', subject: 'CS', courseNumber: '101', title: 'Mine', meetings: [] }] }, { scheduleSource: 'manual' });
  for (const id of ['uni-a', 'uni-b']) {
    const dir = path.join(dataDir, 'addons', id);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id, name: id, version: '1.0.0', main: 'main.js' }));
    fs.writeFileSync(path.join(dir, 'main.js'), `
      exports.activate = (api) => {
        api.ipc.handle('sync', () => api.sharedData.update('schedule', {
          term: 'T1',
          courses: [{ id: '${id}-1', subject: 'IT', courseNumber: '6011', title: 'From ${id}', instructor: 'Dr A', portalOnly: 'x',
            meetings: [{ days: ['SUN'], beginTime: '0900', endTime: '1000', room: 'R1', portalOnly: 'y' }] }],
        }));
        api.ipc.handle('mutate', () => { api.sharedData.read().schedule.courses[0].title = 'changed'; return true; });
        api.ipc.handle('clear', () => api.sharedData.clear('schedule'));
      };
    `);
  }
  const host = createAddonHost({ store, appVersion: '3.0.3', env: {}, sharedData });
  host.loadAll();
  await host.activateAll();
  try {
    assert.equal(await host.invoke('uni-a', 'sync', []), true, 'an addon replaces a manual timetable');
    const snap = sharedData.readSnapshot();
    assert.equal(snap.scheduleSource, 'uni-a');
    assert.equal(snap.schedule.source, 'uni-a');
    assert.deepEqual(Object.keys(snap.schedule.courses[0]).sort(), ['courseNumber', 'id', 'instructor', 'meetings', 'subject', 'title']);
    assert.deepEqual(Object.keys(snap.schedule.courses[0].meetings[0]).sort(), ['beginTime', 'building', 'days', 'endTime', 'locationLabel', 'room']);
    assert.equal(await host.invoke('uni-b', 'sync', []), false, "another addon's timetable is left alone");
    assert.equal(sharedData.readSnapshot().schedule.courses[0].title, 'From uni-a');
    assert.equal(await host.invoke('uni-a', 'mutate', []), true);
    assert.equal(sharedData.readSnapshot().schedule.courses[0].title, 'From uni-a', 'changing read() changes nothing in PolyKit');

    // The typed timetable is kept aside, never lost, and comes back when the addon clears its own.
    assert.equal(sharedData.readSnapshot().manualSchedule.courses[0].title, 'Mine', 'the typed timetable is kept aside');
    assert.equal(await host.invoke('uni-a', 'sync', []), true);
    assert.equal(sharedData.readSnapshot().manualSchedule.courses[0].title, 'Mine', 'a second sync keeps the typed one, not the addon copy');
    assert.equal(await host.invoke('uni-a', 'clear', []), true);
    const back = sharedData.readSnapshot();
    assert.equal(back.schedule.courses[0].title, 'Mine', 'clearing the addon timetable brings the typed one back');
    assert.equal(back.scheduleSource, 'manual');
    assert.equal(back.manualSchedule, undefined);

    // Saving from the editor makes it the person's own again: nothing is kept aside any more.
    assert.equal(await host.invoke('uni-a', 'sync', []), true);
    sharedData.updateSection('schedule', { courses: [{ id: 'm2', subject: 'CS', courseNumber: '102', title: 'Edited', meetings: [] }] }, { scheduleSource: 'manual' });
    assert.equal(sharedData.readSnapshot().manualSchedule, undefined, 'a save from the editor drops the copy kept aside');
    assert.equal(sharedData.readSnapshot().schedule.courses[0].title, 'Edited');
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('a failed start revokes the api: code still running after rollback cannot register hooks or write data', async () => {
  const { createSharedData } = require('../../src/main/sharedData');
  const { createAddonHost } = require('../../src/main/addonHost');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-revoke-'));
  const store = { getUserDataDir: () => dataDir, loadConfig: () => ({ addons: {} }), saveConfig() {} };
  const sharedData = createSharedData({ store });
  const dir = path.join(dataDir, 'addons', 'late');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'late', name: 'Late', version: '1.0.0', main: 'main.js' }));
  fs.writeFileSync(path.join(dir, 'main.js'), `
    exports.activate = (api) => {
      exports.lateDone = new Promise((resolve) => setTimeout(() => {
        const errors = [];
        try { api.ipc.handle('late', () => true); } catch (err) { errors.push(err.message); }
        try { api.sharedData.update('late:data', { x: 1 }); } catch (err) { errors.push(err.message); }
        resolve(errors);
      }, 20));
      throw new Error('boom');
    };
  `);
  const host = createAddonHost({ store, appVersion: '3.0.3', env: {}, sharedData });
  host.loadAll();
  await host.activateAll();
  try {
    assert.equal(host.list().find((e) => e.id === 'late').status, 'error');
    const errors = await require(path.join(dir, 'main.js')).lateDone;
    assert.equal(errors.length, 2, JSON.stringify(errors));
    assert.ok(errors.every((m) => /not running/.test(m)));
    assert.equal(sharedData.readSnapshot()?.['late:data'], undefined);
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('shared_data.json: a damaged file is kept as a backup before a new one is written', () => {
  const { createSharedData } = require('../../src/main/sharedData');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-campus-bad-'));
  const file = path.join(dataDir, 'shared_data.json');
  fs.writeFileSync(file, '{ not json');
  const sharedData = createSharedData({ store: { getUserDataDir: () => dataDir } });
  const warn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(sharedData.updateSection('demo:x', { a: 1 }), true);
  } finally {
    console.warn = warn;
  }
  assert.equal(fs.readFileSync(`${file}.bak`, 'utf8'), '{ not json');
  assert.deepEqual(sharedData.readSnapshot()['demo:x'], { a: 1 });
  fs.rmSync(dataDir, { recursive: true, force: true });
});

test('renderer api: schedule.set keeps the core shape and owner, kip.addLines stays inside the message banks', async () => {
  const vm = require('vm');
  const { createDocument } = require(path.join(ROOT, 'ai-skill/skills/polykit-addon/scripts/lib/dom.js'));
  const doc = createDocument();
  doc.body.innerHTML = '<div id="addon-views-slot"></div><div id="sidebar-pages"></div>';
  const win = {
    document: doc,
    console: { log() {}, warn() {}, error() {}, info() {} },
    setTimeout, clearTimeout, setInterval, clearInterval, Promise, URL, Date, Math, JSON,
    PolyKitKipData: { MESSAGE_BANK: { mug: ['Hi.'], exam: { near: [] } } },
    PolyKitAddonSlots: { removeByAddon() {} },
    PolyKitHelpDocs: { removeByAddon() {} },
    PolyKitThemes: { dropMissing() {} },
    polykit: { addons: { rendererList: async () => ({ success: true, addons: [{ id: 'uni', name: 'Uni', version: '1.0.0', scripts: [], styles: ['polykit-addon://uni/a.css'] }] }) } },
  };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/shared/classSchedule.js'), 'utf8'), win, { filename: 'classSchedule.js' });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src/renderer/core/addons.js'), 'utf8'), win, { filename: 'addons.js' });
  const out = {};
  win.PolyKitAddons.register('uni', (api) => {
    const timetable = { courses: [{ id: 'u1', subject: 'IT', courseNumber: '6011', title: 'Sec', portalOnly: 'x', meetings: [] }] };
    out.refused = api.schedule.set(timetable);
    state.classScheduleSource = 'manual';
    out.replaced = api.schedule.set(timetable);
    out.course = { ...api.schedule.get().courses[0] };
    out.owner = state.classScheduleSource;
    for (const bank of ['__proto__.polluted', 'constructor.prototype.polluted', 'toString.x']) {
      try { api.kip.addLines(bank, ['x']); out[bank] = 'added'; } catch (err) { out[bank] = err.message; }
    }
    api.kip.addLines('exam.near', ['Good luck.']);
  });
  const state = { classSchedule: { courses: [] }, classScheduleSource: 'other-addon' };
  const entries = await win.PolyKitAddons.load({
    api: { toast() {}, switchView() {}, renderDashboard() {}, TODAY_WIDGETS: { registerWidget() {}, mount() {}, unregisterWidget() {} } },
    state,
    views: { registerView() {}, unregisterView() {}, has: () => false },
    features: {},
  });
  assert.equal(entries.find((e) => e.id === 'uni')?.status, 'active');
  assert.equal(out.refused, false, "another addon's timetable is left alone");
  assert.equal(out.replaced, true, 'a manual timetable is replaced');
  assert.equal(out.owner, 'uni');
  assert.deepEqual(Object.keys(out.course).sort(), ['courseNumber', 'id', 'instructor', 'meetings', 'subject', 'title']);
  for (const bank of ['__proto__.polluted', 'constructor.prototype.polluted', 'toString.x']) assert.match(out[bank], /no message bank/, bank);
  assert.equal(({}).polluted, undefined);
  assert.deepEqual([...win.PolyKitKipData.MESSAGE_BANK.exam.near], ['Good luck.']);
});

test('renderer api: the stage, Pomodoro break actions, topbar buttons, and Kip progress, XP, rewards and choices', async () => {
  const vm = require('vm');
  const { createDocument, CustomEvent } = require(path.join(ROOT, 'ai-skill/skills/polykit-addon/scripts/lib/dom.js'));
  const doc = createDocument();
  const origCreate = doc.createElement.bind(doc);
  doc.createElement = (tag) => {
    const node = origCreate(tag);
    if (String(tag).toLowerCase() === 'template') {
      Object.defineProperty(node, 'content', { get() { const f = doc.createDocumentFragment(); for (const c of [...node.childNodes]) f.appendChild(c); return f; } });
    }
    return node;
  };
  doc.body.innerHTML = `
    <div id="addon-views-slot"></div><div id="sidebar-pages"></div><div id="addon-overlays-slot"></div>
    <header class="toolbar"><div class="toolbar-right"><div id="toolbar-search-wrap"></div><div id="toolbar-pomo-wrap"><button id="btn-pomodoro"></button></div><div id="toolbar-sync-wrap"></div><div id="win-controls"></div></div></header>
    <div id="pomo-actions-banner" class="hidden"><div id="pomo-actions-title"></div><div id="pomo-actions-buttons"></div></div>
    <div id="pomo-card"><span data-pomo-actions-host></span></div>`;
  const fullScreenCalls = [];
  let fsListener = null;
  const win = {
    document: doc,
    CustomEvent,
    console: { log() {}, warn() {}, error() {}, info() {} },
    setTimeout, clearTimeout, setInterval, clearInterval, Promise, URL, Date, Math, JSON, Object, Array,
    PolyKitCompanion: { buildCompanionSceneSvg: (o) => `<svg data-mood="${o.mood}" data-vibe="${o.vibe}" data-level="${o.level}" data-prefix="${o.idPrefix}"></svg>` },
    PolyKitKipData: { MESSAGE_BANK: {}, EXPRESSION_CATALOG: ['due_study', 'pomodoro_done', 'addon_ok'], VIBES: ['study', 'lofi'], WEATHERS: ['stars'], noDashes: (t) => String(t).replace(/\s*[–—]\s*/g, ', ') },
    PolyKitHelpDocs: { removeByAddon() {} },
    PolyKitThemes: { dropMissing() {} },
    polykit: {
      window: {
        setFullscreen: async (on) => { fullScreenCalls.push(on); },
        onFullscreenChanged: (fn) => { fsListener = fn; return () => { fsListener = null; }; },
      },
      addons: { rendererList: async () => ({ success: true, forgetStorage: ['gone'], addons: [{ id: 'breaks', name: 'Breaks', version: '1.0.0', scripts: [], styles: ['polykit-addon://breaks/a.css'] }] }) },
    },
  };
  win.window = win;
  vm.createContext(win);
  for (const file of ['src/renderer/core/addonSlots.js', 'src/renderer/core/companionStorage.js', 'src/renderer/core/stage.js', 'src/renderer/core/pomodoroActions.js', 'src/renderer/core/topbarButtons.js', 'src/renderer/core/addons.js']) {
    vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), win, { filename: file });
  }
  win.PolyKitCompanionStorage.set('addonXp', { gone: 50, breaks: 5 });
  win.PolyKitCompanionStorage.set('custom', { phosphorTheme: 'mint', customExtra: 'starlight' });

  const state = {
    pomodoro: { active: false, paused: false, phase: 'focus', cycle: 1, completedToday: 0, remainingSec: 1500, totalSec: 1500, label: '', focusCompleted: false },
    companionActiveSpeech: '',
    companionSpeechOverrideUntil: 0,
  };
  const renders = [];
  const toasts = [];
  const progress = { level: 6, rankTitle: 'Reader', totalXp: 1300, inLevelXp: 100, span: 480 };
  const out = {};
  let ran = 0;
  let stageClosed = '';
  win.PolyKitAddons.register('breaks', (api) => {
    for (const bad of [{}, { label: 'x' }]) {
      try { api.stage.open(bad); } catch (err) { out.stageErr = err.message; }
    }
    const stage = api.stage.open({ label: 'Stretch', html: '<button id="breaks-done">Done</button>', onDismiss: () => out.allowDismiss, onClose: (r) => { stageClosed = r; } });
    out.stage = stage;
    out.key = api.pomodoro.addAction({ id: 'stretch', label: 'Stretch With Kip', when: (t) => t.focusCompleted, run: () => { ran += 1; } });
    api.pomodoro.addAction({ id: 'breathe', label: 'Breathe', run() {} });
    api.pomodoro.addAction({ id: 'plan', label: 'Plan', when: (t) => t.phase === 'focus', run() {} });
    try { api.pomodoro.addAction({ id: 'nolabel', run() {} }); } catch (err) { out.breakErr = err.message; }
    out.topbar = api.topbar.addButton({ id: 'stretch', label: 'Stretch With Kip', text: 'Stretch', description: 'A short stretch.', icon: '<svg onload="x()"><circle r="2"/></svg>', tone: 'green', after: 'pomodoro', hidden: true, onClick: () => { out.topClicks = (out.topClicks || 0) + 1; } });
    out.topbar2 = api.topbar.addButton({ id: 'second', label: 'Second', icon: '<svg><circle r="2"/></svg>', after: 'pomodoro', onClick() {} });
    out.topbarEnd = api.topbar.addButton({ id: 'end', label: 'At the end', text: 'End', onClick() {} });
    out.topbarErrs = [];
    for (const bad of [
      { id: 'a', label: 'A' },
      { id: 'a', onClick() {} },
      { id: 'A!', label: 'A', onClick() {} },
      { id: 'a', label: 'A', after: 'window', onClick() {} },
      { id: 'a', label: 'A', tone: 'red', onClick() {} },
      { id: 'a', label: 'A', icon: '<img src=x>', onClick() {} },
      { id: 'a', label: 'A', shortcut: 'nope', onClick() {} },
      { id: 'stretch', label: 'Again', onClick() {} },
    ]) {
      try { api.topbar.addButton(bad); out.topbarErrs.push('no error'); } catch (err) { out.topbarErrs.push(err.message); }
    }
    out.changes = [];
    api.pomodoro.onChange((now, before) => out.changes.push(`${before.phase}>${now.phase}:${now.focusCompleted}`));
    out.progress = api.kip.progress();
    try { api.kip.sceneSvg({ vibe: '<bad>' }); } catch (err) { out.sceneErr = err.message; }
    try { api.kip.addChoice({ id: 'tab', tab: 'shed', title: 'T', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], value: () => 'a', choose() {} }); } catch (err) { out.tabErr = err.message; }
    out.scene = api.kip.sceneSvg({ mood: 'pomodoro_done' });
    out.scene2 = api.kip.sceneSvg();
    out.xp = api.kip.awardXp(20, { reason: 'Stretch routine' });
    for (const bad of [0, 1001, 'x']) { try { api.kip.awardXp(bad); } catch (err) { out.xpErr = err.message; } }
    api.kip.say('Nice stretch — back to it!', { seconds: 99 });
    api.kip.addUnlocks([{ id: 'hard', level: 6, name: 'Hard Stretches', description: 'Tougher.' }]);
    try { api.kip.addUnlocks([{ id: 'low', level: 1, name: 'Too low' }]); } catch (err) { out.unlockErr = err.message; }
    let mat = 'plain';
    api.kip.addChoice({ id: 'mat', title: 'Stretch Mat', options: [{ id: 'plain', label: 'Plain' }, { id: 'gold', label: 'Gold', level: 10 }], value: () => mat, choose: (id) => { mat = id; } });
    try { api.kip.addChoice({ id: 'one', title: 'One', options: [{ id: 'a', label: 'A' }], value: () => 'a', choose() {} }); } catch (err) { out.choiceErr = err.message; }
  });
  const entries = await win.PolyKitAddons.load({
    api: { toast: (t) => toasts.push(t), switchView() {}, renderDashboard() {}, renderDeskCompanionCard: () => renders.push(1), computeCompanionProgress: () => progress, TODAY_WIDGETS: { registerWidget() {}, mount() {}, unregisterWidget() {} } },
    state,
    views: { registerView() {}, unregisterView() {}, has: () => false },
    features: {},
  });
  win.PolyKitPomodoroActions.attach({ state, features: {} });
  assert.equal(entries.find((e) => e.id === 'breaks')?.status, 'active', entries.map((e) => e.error).join());

  // The stage: a label is required; it lies over the page, Escape asks its owner, full screen goes to the window.
  assert.match(out.stageErr, /needs a label/);
  assert.equal(win.PolyKitStage.isOpen(), true);
  assert.ok(doc.body.classList.contains('pk-stage-open'));
  assert.ok(out.stage.element.querySelector('#breaks-done'));
  out.stage.setFullScreen(true);
  assert.deepEqual(fullScreenCalls, [true]);
  fsListener(false); // the person left full screen with the system's key
  assert.equal(out.stage.isFullScreen(), false);
  out.allowDismiss = false;
  doc.body.dispatchEvent(Object.assign(new CustomEvent('keydown', { bubbles: true }), { key: 'Escape', preventDefault() {}, stopPropagation() {} }));
  assert.equal(out.stage.isOpen(), true, 'onDismiss returning false keeps it open');
  out.allowDismiss = true;
  doc.body.dispatchEvent(Object.assign(new CustomEvent('keydown', { bubbles: true }), { key: 'Escape', preventDefault() {}, stopPropagation() {} }));
  assert.equal(out.stage.isOpen(), false);
  assert.equal(stageClosed, 'escape');
  assert.equal(doc.body.classList.contains('pk-stage-open'), false);

  // Pomodoro actions: each shows while its when(timer) says so (by default in any break), in the sheet and on the
  // Today card. Core puts none of them in the top bar and never splits the Pomodoro button.
  assert.equal(out.key, 'breaks:stretch');
  assert.match(out.breakErr, /needs a label/);
  const banner = doc.getElementById('pomo-actions-banner');
  const shown = () => [...doc.querySelector('[data-pomo-actions-host]').querySelectorAll('button')].map((b) => b.textContent);
  win.PolyKitPomodoroActions.render();
  assert.deepEqual(shown(), ['Plan'], 'during focus only what asks for it');
  assert.equal(doc.getElementById('pomo-actions-title').textContent, 'While you focus');
  state.pomodoro = { ...state.pomodoro, phase: 'short_break', focusCompleted: false };
  win.PolyKitPomodoroActions.render();
  assert.deepEqual(shown(), ['Breathe'], 'a skipped focus session does not count as completed');
  state.pomodoro = { ...state.pomodoro, phase: 'short_break', focusCompleted: true, completedToday: 1 };
  doc.dispatchEvent(new CustomEvent('polykit:pomodoro'));
  assert.deepEqual(shown(), ['Stretch With Kip', 'Breathe']);
  assert.equal(banner.classList.contains('hidden'), false);
  assert.equal(doc.getElementById('pomo-actions-title').textContent, 'Break time');
  assert.equal(doc.getElementById('btn-pomodoro').parentNode.id, 'toolbar-pomo-wrap');
  assert.equal(doc.getElementById('toolbar-pomo-wrap').querySelectorAll('button').length, 1, 'the Pomodoro button stays whole');
  assert.deepEqual(out.changes, ['focus>short_break:true']);
  doc.querySelector('[data-pomo-actions-host] button').click();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(ran, 1);

  // Topbar buttons: placed after the control they name (in the order added), the addon decides when they show,
  // the icon loses event handlers, and a bad definition explains itself.
  assert.deepEqual(out.topbarErrs, [
    'topbar.addButton needs onClick()',
    'topbar.addButton needs a label (what the button does, for its hover card and screen readers)',
    'Topbar button id must be lower-case letters, digits and dashes',
    'topbar.addButton: after must be one of search, pomodoro, sync',
    'topbar.addButton: tone must be one of neutral, accent, green',
    'topbar.addButton: icon must be svg markup (up to 4000 characters)',
    'topbar.addButton: "nope" is not one of this addon\'s shortcuts in addon.json',
    'The top bar already has a button called "breaks:stretch"',
  ]);
  const order = doc.querySelector('.toolbar-right').children.map((c) => c.id || c.dataset.topbarButton);
  assert.deepEqual(order, ['toolbar-search-wrap', 'toolbar-pomo-wrap', 'breaks:stretch', 'breaks:second', 'toolbar-sync-wrap', 'breaks:end', 'win-controls']);
  const wrap = doc.querySelector('[data-topbar-button="breaks:stretch"]');
  const topBtn = wrap.querySelector('button');
  assert.equal(wrap.dataset.addon, 'breaks');
  assert.ok(wrap.classList.contains('hidden'), 'starts hidden when asked');
  assert.equal(out.topbar.isHidden(), true);
  out.topbar.setHidden(false);
  assert.equal(wrap.classList.contains('hidden'), false);
  assert.equal(topBtn.textContent, 'Stretch');
  assert.ok(topBtn.classList.contains('tone-green'));
  assert.equal(topBtn.getAttribute('aria-label'), 'Stretch With Kip');
  assert.equal(topBtn.querySelector('svg').getAttribute('onload'), null, 'event handler attributes are dropped from the icon');
  assert.equal(wrap.querySelector('.toolbar-hover-title').textContent, 'Stretch With Kip');
  assert.equal(wrap.querySelector('.toolbar-hover-desc').textContent, 'A short stretch.');
  assert.ok(doc.querySelector('[data-topbar-button="breaks:second"] button').classList.contains('is-icon-only'));
  topBtn.click();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(out.topClicks, 1);
  out.topbar.update({ text: 'Again', tone: 'accent', label: 'Stretch again' });
  assert.equal(topBtn.textContent, 'Again');
  assert.ok(topBtn.classList.contains('tone-accent'));
  assert.equal(topBtn.getAttribute('aria-label'), 'Stretch again');
  out.topbarEnd.remove();
  assert.equal(doc.querySelector('[data-topbar-button="breaks:end"]'), null);

  // Kip: progress is a copy, XP is per addon (and removed addons' XP is gone), speech is cleaned and capped.
  assert.deepEqual({ ...out.progress }, { level: 6, rankTitle: 'Reader', xp: 1300, levelXp: 100, nextLevelXp: 480 });
  assert.match(out.sceneErr, /unknown vibe "<bad>"/);
  assert.match(out.tabErr, /tab must be/);
  assert.match(out.scene, /data-mood="pomodoro_done" data-vibe="study" data-level="6" data-prefix="addon_breaks_1_"/);
  assert.match(out.scene2, /data-prefix="addon_breaks_2_"/, 'each drawing gets its own SVG ids');
  assert.equal(out.xp, 25);
  assert.deepEqual({ ...win.PolyKitCompanionStorage.get('addonXp') }, { breaks: 25 });
  assert.match(out.xpErr, /1 to 1000/);
  assert.ok(toasts.includes('+20 Kip XP: Stretch routine'));
  assert.equal(state.companionActiveSpeech, 'Nice stretch, back to it!');
  assert.ok(state.companionSpeechOverrideUntil - Date.now() <= 15000);
  const unlocks = win.PolyKitAddonSlots.kipUnlocks();
  assert.equal(unlocks.length, 1);
  assert.equal(unlocks[0].level, 6);
  assert.match(out.unlockErr, /level from 2 to 50/);
  const choice = win.PolyKitAddonSlots.kipChoices()[0];
  assert.equal(choice.tab, 'studio');
  assert.deepEqual(choice.options.map((o) => [o.id, o.level]), [['plain', 1], ['gold', 10]]);
  assert.match(out.choiceErr, /at least two options/);

  // Removing the addon takes its Pomodoro actions, rewards and choices away.
  win.PolyKitAddonSlots.removeByAddon('breaks');
  state.pomodoro = { ...state.pomodoro };
  win.PolyKitPomodoroActions.render();
  assert.ok(banner.classList.contains('hidden'));
  assert.equal(win.PolyKitAddonSlots.kipUnlocks().length, 0);
  assert.equal(win.PolyKitAddonSlots.kipChoices().length, 0);
});

test('Kip: addon rewards join his roadmap in level order, and his bubble opens only the app itself', () => {
  const prevSlots = globalThis.PolyKitAddonSlots;
  try {
    globalThis.PolyKitAddonSlots = { kipUnlocks: () => [{ id: 'breaks:hard', level: 4, name: 'Hard Stretches', desc: '', category: 'addon' }] };
    delete require.cache[require.resolve('../../src/renderer/kip/levels.js')];
    const levels = require('../../src/renderer/kip/levels.js');
    const all = levels.allUnlocks();
    const at = all.findIndex((u) => u.id === 'breaks:hard');
    assert.ok(at > 0 && all[at - 1].level <= 4 && all[at + 1].level >= 4);
    assert.ok(levels.getNewlyUnlockedPerks(3, 4).some((u) => u.id === 'breaks:hard'));
  } finally {
    globalThis.PolyKitAddonSlots = prevSlots;
    delete require.cache[require.resolve('../../src/renderer/kip/levels.js')];
  }
  const pet = require('../../src/main/kipPet.js');
  assert.equal(pet.actionPayload('bubble', { kind: 'break', key: 'breaks:stretch' }), null);
  assert.deepEqual(pet.actionPayload('bubble', { kind: 'pomodoro', extra: 1 }), { kind: 'pomodoro' });
});

test('shared data: a campus_data.json from an older build is renamed once, and never over a newer file', () => {
  const { createSharedData } = require('../../src/main/sharedData');
  const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'pk-shared-'));
  const at = (name) => path.join(dir, name);
  try {
    fs.writeFileSync(at('campus_data.json'), '{"term":"old"}');
    createSharedData({ store: { getUserDataDir: () => dir } });
    assert.equal(fs.existsSync(at('campus_data.json')), false);
    assert.equal(fs.readFileSync(at('shared_data.json'), 'utf8'), '{"term":"old"}');
    fs.writeFileSync(at('campus_data.json'), '{"term":"stale"}');
    createSharedData({ store: { getUserDataDir: () => dir } });
    assert.equal(fs.readFileSync(at('shared_data.json'), 'utf8'), '{"term":"old"}');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('official addons: only a listed addon is downloaded, and only a file matching GitHub\'s digest', async () => {
  const { createOfficialAddons, CATALOG_URL } = require('../../src/services/officialAddons');
  const list = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'official-addons.json'), 'utf8');
  const downloadOfficialAddon = (id, { fetchImpl }) => createOfficialAddons({
    appVersion: '3.1.0',
    fetchImpl: async (url, opts) => (url === CATALOG_URL ? { ok: true, text: async () => list } : fetchImpl(url, opts)),
  }).download(id);
  const body = Buffer.from('addon bytes');
  const sha = require('crypto').createHash('sha256').update(body).digest('hex');
  const github = (asset) => async (url) => ({
    ok: true,
    json: async () => ({ assets: [{ name: 'kip-arcade.pkaddon', size: body.length, digest: `sha256:${sha}`, browser_download_url: 'https://github.com/AL-Sayed1/polykit-kip-arcade/releases/download/v1/kip-arcade.pkaddon', ...asset }] }),
    arrayBuffer: async () => (assert.match(url, /releases\/download/), body),
  });
  assert.deepEqual(await downloadOfficialAddon('kip-arcade', { fetchImpl: github() }), body);
  await assert.rejects(downloadOfficialAddon('something-else', { fetchImpl: github() }), /not an official addon/);
  await assert.rejects(downloadOfficialAddon('kip-arcade', { fetchImpl: github({ digest: `sha256:${'0'.repeat(64)}` }) }), /damaged/);
  await assert.rejects(downloadOfficialAddon('kip-arcade', { fetchImpl: github({ digest: '' }) }), /no file PolyKit can check/);
  await assert.rejects(downloadOfficialAddon('kip-arcade', { fetchImpl: github({ browser_download_url: 'https://example.com/x' }) }), /no file PolyKit can check/);
  await assert.rejects(downloadOfficialAddon('kip-arcade', { fetchImpl: async () => { throw new Error('offline'); } }), /Check your connection/);
});
