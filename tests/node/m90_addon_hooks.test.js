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
        shortcutDefaults: { 'view.moodle': 'Mod+7', 'not.real': 'Mod+9' },
      },
      { id: 'other', name: 'Other', shortcuts: [{ name: 'grades2', label: 'Also grades', keys: 'Mod+Shift+G' }], shortcutDefaults: { 'view.moodle': 'Mod+8' } },
    ]);
    assert.ok(S.CATEGORIES.some((c) => c.id === 'addon.myuni' && c.label === 'My Uni'));
    assert.equal(S.getAction('addon.myuni.grades').view, 'myuni-grades');
    assert.equal(S.getAction('addon.myuni.Bad Name'), null);
    assert.ok(problems.some((p) => p.addonId === 'myuni' && /Bad Name/.test(p.message)));
    assert.ok(problems.some((p) => p.addonId === 'myuni' && /not\.real/.test(p.message)));
    assert.ok(problems.some((p) => p.addonId === 'other' && /another addon already/.test(p.message)));

    const b = S.resolveBindings({}, 'win32');
    assert.equal(b['addon.myuni.grades'], 'Mod+Shift+G');
    assert.equal(b['addon.other.grades2'], '', 'a later addon never gets keys an earlier one has');
    assert.equal(b['addon.myuni.clash'], '', 'an addon never gets keys a built-in action has');
    assert.equal(b['view.moodle'], 'Mod+7', 'the first addon moved the built-in default');
    assert.equal(S.defaultMovedBy('view.moodle'), 'myuni');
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

test('the manifest checks shortcuts, shortcutDefaults and window files', () => {
  const { normalizeManifest, ADDON_WINDOWS } = require('../../src/services/addonPackage');
  const base = { id: 'myuni', name: 'My Uni', version: '1.0.0' };
  const m = normalizeManifest({
    ...base,
    shortcuts: [{ name: 'grades', label: 'Grades', keys: { win: 'Ctrl+Alt+G', mac: 'Mod+Alt+G' } }],
    shortcutDefaults: { 'view.moodle': 'Mod+5' },
    windows: { kipPet: { scripts: ['windows/kip.js'], styles: ['windows/kip.css'] } },
  });
  assert.equal(m.shortcuts[0].name, 'grades');
  assert.deepEqual(m.shortcutDefaults, { 'view.moodle': 'Mod+5' });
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
  const card = parseWithFirstParser('PMATCHJME', { aid: 7, rawType: 'pmatchjme', basePrompt: 'Where?', rightAnswerRaw: 'Isa Town' });
  assert.deepEqual(card.source, { kind: 'moodle_quiz', attemptId: 7, moodleType: 'pmatchjme' });
  assert.equal(parseWithFirstParser('pmatchjme', { aid: 7, rawType: 'pmatchjme' }), null, 'null hands the question back');

  const store = new StudyDeckStore({ dataDir: fs.mkdtempSync(path.join(os.tmpdir(), 'pk-addon-deck-')) });
  const deck = store.createDeck({ title: 'Maps', cards: [{ type: 'myuni:map-pin', prompt: 'Where?', answerText: 'Isa Town', data: { place: 'Isa Town' } }] });
  const saved = store.getDeck(deck.id).cards[0];
  assert.equal(saved.type, 'myuni:map-pin');
  assert.deepEqual(saved.data, { place: 'Isa Town' });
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
  }, { registerQuestionType: (t, fn) => handlers.set(t, fn), registerModalExtras() {}, labels });
  T.register({ type: 'myuni:broken', label: 'Broken', render: () => true, grade: () => { throw new Error('x'); } },
    { registerQuestionType() {}, registerModalExtras() {}, labels });
  const card = { type: 'myuni:map-pin', data: { place: 'Isa Town' }, answerText: 'Isa Town' };
  assert.equal(labels['myuni:map-pin'], 'Map pin');
  assert.ok(handlers.has('myuni:map-pin'));
  assert.equal(T.isAnswered(card, ''), false);
  assert.equal(T.grade(card, 'Isa Town').kind, 'correct');
  assert.equal(T.grade(card, 'Riffa').kind, 'wrong');
  assert.equal(T.grade({ type: 'myuni:broken' }, 'a').kind, 'ungraded');
  assert.equal(T.grade({ type: 'flashcard' }, 'a'), null, 'built-in types are left to PolyKit');
  assert.equal(T.showsAnswerBox('myuni:map-pin'), true);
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
    'api.shortcuts.on', 'shortcutDefaults', 'api.settings.addRow', 'api.themes.register', 'api.help.addShowMe',
    'api.help.addSections', 'api.study.registerQuestionType', 'api.study.registerMoodleParser', 'api.moodleHub.addTab',
    'api.calendar.addLayer', 'api.tasks.addAction', 'api.moodle.provide', 'api.moodle.upload', 'api.moodle.download',
    'core_files_get_files', 'core_user_add_user_private_files', 'PolyKitAddonWindow.register', 'api.kip.addLines',
    'api.widgets.addStat', 'api.widgets.addUpNextAction', '\"notifications\"', 'once:',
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
        shortcuts: [{ name: 'grades', label: 'Open Grades', keys: 'Mod+4', view: 'myuni-grades' }],
        shortcutDefaults: { 'view.moodle': 'Mod+5', 'view.study': 'Mod+6', 'view.ide': 'Mod+7' },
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
    assert.equal(keyOf('Grades'), 'CmdOrCtrl+4');
    assert.equal(keyOf('Moodle Hub'), 'CmdOrCtrl+5');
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

test('addon slots: Stat Cards figures and Up Next buttons keep their own keys, and only one addon replaces each figure', () => {
  global.window = global;
  require('../../src/renderer/core/addonSlots.js');
  const S = global.PolyKitAddonSlots;
  assert.deepEqual(S.BUILT_IN_STATS, ['classes', 'due-48h', 'due-week']);
  const value = () => '3.80';
  S.addStatCard({ key: 'myuni-gpa', addonId: 'myuni', label: 'GPA', value });
  assert.throws(() => S.addStatCard({ key: 'myuni-gpa', addonId: 'myuni', label: 'GPA', value }), /already has a stat card/);
  assert.throws(() => S.addStatCard({ key: 'myuni-x', addonId: 'myuni', label: 'X', value, replaces: 'gpa' }), /replaces must be one of/);
  S.addStatCard({ key: 'myuni-credits', addonId: 'myuni', label: 'Classes / Credits', value, replaces: 'classes' });
  assert.throws(() => S.addStatCard({ key: 'other-classes', addonId: 'other', label: 'Mine', value, replaces: 'classes' }), /already replaces/);
  assert.deepEqual(S.statCards().map((c) => c.key), ['myuni-gpa', 'myuni-credits']);
  S.addUpNextAction({ key: 'myuni:attendance', addonId: 'myuni', label: 'Attendance', view: 'academics' });
  assert.throws(() => S.addUpNextAction({ key: 'myuni:attendance', addonId: 'myuni', label: 'Again', view: 'x' }), /already has a button/);
  assert.equal(S.upNextActions()[0].view, 'academics');
});

test('Stat Cards starts on the shelf, and the core Today board has nothing that waits on an addon', () => {
  const G = require('../../src/shared/bentoGrid.js');
  const board = G.defaultLayout().breakpoints.lg.map((it) => it.widget);
  assert.ok(!board.includes('stat-cards'), 'Stat Cards is added from the shelf');
  assert.ok(!board.includes('attendance'));
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const stat = read('src/renderer/features/today/widgets/statCards.js');
  assert.ok(!/GPA|totalCredit|overallGpa/.test(stat), 'GPA and credits come from addons, not core');
  assert.ok(!/attendance|data-jump="academics"/i.test(read('src/renderer/features/today/widgets/spotlightHero.js')));
  assert.ok(!/'attendance'/.test(read('src/renderer/features/today/bento/dock.js')));
  assert.ok(!/set-notif-cat-attendance/.test(read('src/renderer/index.html')));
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
  assert.deepEqual(shown.map((s) => s[0]), ['Fee due', 'No category']);
  n.updateSettings({ addon_categories: { 'myuni:grades': true } });
  assert.deepEqual(client.config.notifier.addon_categories, { 'myuni:attendance': false, 'myuni:grades': true });
  fs.rmSync(tmp, { recursive: true, force: true });
});
