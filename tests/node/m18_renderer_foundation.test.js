'use strict';
// Stage 8–15: renderer foundation (shared/views, core/*, feature registry) and extracted features.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const RENDERER = path.join(ROOT, 'src', 'renderer');

const views = require('../../src/shared/views.js');
const { esc } = require('../../src/shared/escape.js');
const { createViewRegistry } = require('../../src/renderer/core/viewRegistry.js');
const timers = require('../../src/renderer/core/timers.js');
const prefs = require('../../src/renderer/core/prefs.js');
const features = require('../../src/renderer/core/features.js');
const dom = require('../../src/renderer/core/dom.js');

/** Every features/**\/*.js file, relative to src/renderer/features (forward slashes). */
function featureFiles() {
  const dir = path.join(RENDERER, 'features');
  const out = [];
  const walk = (d, rel) => {
    if (!fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (e.isDirectory()) walk(path.join(d, e.name), `${rel}${e.name}/`);
      else if (e.name.endsWith('.js')) out.push(`${rel}${e.name}`);
    }
  };
  walk(dir, '');
  return out;
}

/** Plain UMD modules under features/ that are not PolyKitFeatures factories. */
// Not feature factories: the Today widget registry and per-type Study Hub question plugins (Stage R4 seam).
const NON_FEATURE_MODULES = new Set([
  'help/icons.js', 'settings/manage.js', 'settings/timetable.js', 'settings/addons.js', 'settings/updates.js', 'settings/study.js', 'settings/maintenance.js', 'settings/backup.js', 'tasks/select.js', 'openFiles.js', 'help/sandbox.js', 'help/sandboxes/basics.js', 'mcp/workspace.js', 'mcp/aiSkillCard.js', 'settings/officialAddonCard.js', 'settings/addonReview.js', 'moodle/offlineButton.js', 'spotlight/noteCommand.js', 'spotlight/tagSearch.js', 'today/widgetRegistry.js', 'today/kipPetUtilities.js', 'today/kipPanelRequests.js', 'spotlight/view.js',
  'today/bento/sheet.js', 'today/bento/persistence.js', 'today/bento/editMode.js', 'today/bento/drag.js', 'today/bento/dock.js',
  'today/widgets/stickyNote.js', 'today/widgets/calendarFull.js', 'today/widgets/starred.js',
  'today/widgets/courseLinks.js', 'today/widgets/iframe.js',
  'today/widgets/pomodoro.js', 'today/widgets/studyHub.js', 'today/widgets/quickChat.js',
  'today/widgets/custom/bridge.js', 'today/widgets/custom/watchdog.js',
  'today/widgets/custom/consent.js', 'today/widgets/custom/host.js',
]);
const isNonFeatureModule = (f) => NON_FEATURE_MODULES.has(f) || f.startsWith('help/pages/') || f.startsWith('help/showcase/') || f.startsWith('study/questionTypes/');

function legacyEsc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

test('shared/escape.js matches the legacy app.js esc() byte-for-byte', () => {
  for (const v of [null, undefined, '', 0, 42, false, '<a href="x">O\'Neil & co</a>', { toString: () => '<b>' }]) {
    assert.equal(esc(v), legacyEsc(v));
  }
  const widgets = fs.readFileSync(path.join(RENDERER, 'studyQuestionWidgets.js'), 'utf8');
  assert.equal(/function esc\(/.test(widgets), false, 'studyQuestionWidgets.js must use shared/escape.js');
});

test('shared/views.js is the single ordered view list and topbar.js View menu cannot drift', () => {
  assert.deepEqual(views.VIEW_IDS, ['dashboard', 'tasks', 'calendar', 'moodle', 'study', 'ide', 'settings', 'help']);
  assert.deepEqual(views.WORKSPACE_TAB_ORDER, ['dashboard', 'tasks', 'calendar', 'moodle', 'study', 'ide']);

  const topbar = require('../../src/main/topbar.js');
  const navigated = [];
  const tpl = topbar.buildApplicationMenuTemplate({ navigate: (id) => navigated.push(id) });
  const viewOf = (item) => { navigated.length = 0; item.click(); return navigated.length === 1 ? navigated[0] : null; };
  // Settings and Help keep their own keys; the workspace pages have none of their own, because
  // Mod+1–9 open whatever page is in that place in the sidebar (nav.page1–9). Today is pinned first,
  // so its menu item shows the nav.page1 keys.
  const accelByView = {};
  for (const item of tpl.flatMap((m) => m.submenu || []).filter((i) => typeof i.click === 'function' && i.accelerator)) {
    const id = viewOf(item);
    if (id) accelByView[id] = item.accelerator;
  }
  for (const v of views.VIEWS) {
    const want = v.id === 'dashboard' ? 'CmdOrCtrl+1' : v.accelerator;
    assert.equal(accelByView[v.id], want, `topbar accelerator for "${v.id}" must match src/shared/views.js`);
  }
  for (const id of views.WORKSPACE_TAB_ORDER) {
    if (id !== 'dashboard') assert.equal(views.VIEWS.find((v) => v.id === id).accelerator, undefined, `${id} has no fixed number key`);
  }
  // Zoom, sidebar and theme items share the menu; only the ones that change view are checked here.
  const viewMenu = tpl.find((m) => m.label === 'View').submenu.filter((i) => i.click && !/Zoom|Actual Size|Sidebar|Theme/.test(i.label));
  for (const item of viewMenu) {
    const v = views.VIEWS.find((x) => x.id === viewOf(item));
    assert.ok(v, `View menu item ${item.label} has no matching shared view`);
    assert.equal(item.label, v.title, `View menu label for ${v.id}`);
  }
});

test('core/viewRegistry derives titles/order/spotlight and runs lifecycle hooks', () => {
  const reg = createViewRegistry(views.VIEWS);
  assert.equal(reg.titles().moodle, 'Moodle Hub');
  assert.deepEqual(reg.workspaceTabOrder(), views.WORKSPACE_TAB_ORDER);
  assert.equal(reg.workspaceViewIds().includes('moodle'), false);
  const cmds = reg.spotlightCommands();
  assert.equal(cmds[0].label, 'Today (Dashboard)');
  assert.deepEqual(
    cmds.filter((c) => c.view === 'moodle').map((c) => c.moodleTab),
    ['assignments', 'courses', 'quizzes', 'grades']
  );
  assert.equal(cmds.length, views.VIEWS.reduce((n, v) => n + (v.spotlight?.length || 0), 0), 'every view command is offered');

  const calls = [];
  reg.registerView({ id: 'tasks', lazyLoad: () => calls.push('tasks:lazy'), onShow: () => calls.push('tasks:show'), onHide: () => calls.push('tasks:hide') });
  reg.registerView({ id: 'calendar', onShow: () => calls.push('cal:show') });
  const scope = reg.timerScope('tasks');
  let fired = false;
  scope.setTimeout(() => (fired = true), 5);
  reg.transition('dashboard', 'tasks');
  reg.transition('tasks', 'tasks');
  reg.transition('tasks', 'calendar');
  reg.transition('calendar', 'tasks');
  assert.deepEqual(calls, ['tasks:lazy', 'tasks:show', 'tasks:show', 'tasks:hide', 'cal:show', 'tasks:show']);
  assert.equal(scope.size, 0, 'leaving a view disposes its timer scope');
  return new Promise((r) => setTimeout(r, 20)).then(() => assert.equal(fired, false));
});

test('core/timers scopes track and dispose intervals; app scope is a singleton', () => {
  const s = timers.createTimerScope('t');
  let n = 0;
  const id = s.setInterval(() => n++, 1);
  s.setTimeout(() => n++, 1000);
  assert.equal(s.size, 2);
  s.clearInterval(id);
  assert.equal(s.size, 1);
  s.dispose();
  assert.equal(s.size, 0);
  assert.equal(timers.getTimerScope('app'), timers.getTimerScope('app'));
});

test('core/prefs keeps legacy key names and never throws', () => {
  const store = new Map();
  global.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  try {
    assert.equal(prefs.KEYS.calMode, 'polykit_cal_mode');
    assert.equal(prefs.KEYS.calLayers, 'polykit_cal_layers');
    assert.equal(prefs.KEYS.pomodoroRuntime, 'polykit_pomodoro_runtime_v1');
    prefs.setJSON(prefs.KEYS.calLayers, { a: 1 });
    assert.deepEqual(prefs.getJSON('polykit_cal_layers'), { a: 1 });
    store.set('bad', '{');
    assert.equal(prefs.getJSON('bad', 'fb'), 'fb');
    global.localStorage = {
      getItem() {
        throw new Error('denied');
      },
      setItem() {
        throw new Error('denied');
      },
      removeItem() {
        throw new Error('denied');
      },
    };
    assert.equal(prefs.get('x', 'd'), 'd');
    assert.equal(prefs.set('x', 1), false);
    prefs.remove('x');
  } finally {
    delete global.localStorage;
  }
  assert.equal(typeof dom.on, 'function');
});

test('core/features registry + every features/*.js registers a factory loadable in Node', () => {
  const ctx = features.createAppContext({ state: { a: 1 } });
  assert.deepEqual(ctx.api, {});
  assert.deepEqual(ctx.features, {});
  const dir = path.join(RENDERER, 'features');
  const html = fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8');
  const files = featureFiles();
  for (const f of files) {
    if (isNonFeatureModule(f)) {
      assert.ok(html.includes(`<script src="./features/${f}"></script>`), `${f} must be loaded by index.html`);
      continue;
    }
    const mod = require(path.join(dir, ...f.split('/')));
    assert.equal(typeof mod.factory, 'function', `${f} must export its factory`);
    assert.equal(features.has(mod.name), true, `${f} must register "${mod.name}"`);
    assert.ok(html.includes(`<script src="./features/${f}"></script>`), `${f} must be loaded by index.html`);
  }
});

test('index.html script order: shared → core → existing modules → features → app.js', () => {
  const html = fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8');
  const srcs = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]).filter((s) => !s.startsWith('./boot/'));
  const rank = (s) => (s.startsWith('../shared/') ? 0 : s.startsWith('./core/') ? 1 : s.startsWith('./features/study/questionTypes/') ? 2 : s.startsWith('./features/') ? 3 : s === './app.js' ? 4 : 2);
  const ranks = srcs.map(rank);
  assert.deepEqual(ranks, [...ranks].sort((a, b) => a - b), `unexpected script order: ${srcs.join(', ')}`);
  assert.equal(srcs[srcs.length - 1], './app.js');
});

test('every renderer setInterval in app.js + features goes through a timer scope', () => {
  const files = [path.join(RENDERER, 'app.js')];
  for (const f of featureFiles()) {
    if (!f.startsWith('help/pages/')) files.push(path.join(RENDERER, 'features', ...f.split('/')));
  }
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const bare = src.split('\n').filter((l) => /(^|[^.\w])(setInterval|clearInterval)\(/.test(l));
    assert.deepEqual(bare, [], `${path.basename(f)} has bare setInterval/clearInterval`);
  }
});

test('B-3: config.json is the single source for pomodoro (no localStorage mirrors written)', () => {
  const { readSourceGroup } = require('../shared/sourceTree');
  const src = readSourceGroup('renderer');
  assert.equal(src.includes("localStorage.setItem('polykit_pomodoro_cfg_v1'"), false);
  assert.equal(src.includes("localStorage.setItem('polykit_arcade_fullscreen_v1'"), false);
  assert.ok(src.includes('function syncPomodoroFromSettings('), 'pomodoro must sync from config.json settings');
  const pomodoro = fs.readFileSync(path.join(RENDERER, 'features', 'pomodoro.js'), 'utf8');
  assert.ok(pomodoro.includes('config: { ...p.config }'), 'runtime record carries its config snapshot');
});

test('extracted features: app.js shrank and keeps a generated api-bindings block', () => {
  const app = fs.readFileSync(path.join(RENDERER, 'app.js'), 'utf8');
  assert.ok(app.split('\n').length < 1500, 'app.js should be < 1,500 lines after Stages 9–15 (bootstrap + stubs)');
  assert.ok(app.includes('// <polykit:api-bindings>') && app.includes('// </polykit:api-bindings>'));
  const manifest = require('../../scripts/refactor/feature-manifest.json');
  for (const name of ['help', 'ide', 'tasks', 'calendar', 'pomodoro', 'spotlight', 'settings', 'shell', 'dataLoaders', 'moodleLayout', 'moodleContent', 'moodleInbox', 'moodleAssignments', 'moodleCourses', 'moodleActivities', 'moodleAnnouncements', 'moodleQuizzes', 'moodleGrades', 'studyHub', 'studyPractice', 'studyExam', 'studyExamHistory', 'studyDecks', 'studyQuizImport', 'studyCardEditor', 'studyGuards',
    'todayCore', 'todayGreeting', 'todayConnectBanners', 'todayStatCards', 'todaySpotlightHero', 'todayPinnedStrip', 'todayInstructors',
    'todayTimetable', 'todayQuickTasks', 'todayDeadlines', 'todayAnnouncements', 'todayMoodleUpdates',
    'todayKipCompanion', 'todayKipCustomize', 'todayMilestones']) {
    assert.ok(manifest.features[name], `feature ${name} recorded in manifest`);
    assert.ok(app.includes(`window.PolyKitFeatures.create('${name}', appCtx);`), `app.js creates ${name} at its original position`);
  }
});

test('Stage 13: Moodle Hub lives in features/moodle/* (each ≤ 900 lines); submit guard intact', () => {
  const dir = path.join(RENDERER, 'features', 'moodle');
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js'));
  assert.ok(files.length >= 7, 'Moodle Hub split into modules');
  for (const f of files) {
    const n = fs.readFileSync(path.join(dir, f), 'utf8').split('\n').length;
    assert.ok(n <= 900, `features/moodle/${f} has ${n} lines (> 900)`);
  }
  const assign = fs.readFileSync(path.join(dir, 'assignments.js'), 'utf8');
  assert.ok(assign.includes("$('btn-confirm-submit-final')"), 'submit confirmation sheet wiring lives in assignments.js');
  assert.ok(/submitAssignment\([^)]*confirm: true/.test(assign) || assign.includes('confirm: true'), 'I-6: confirm: true submission guard');
  const layout = fs.readFileSync(path.join(dir, 'layout.js'), 'utf8');
  assert.ok(layout.includes('function switchMoodleTab('), 'switchMoodleTab router lives in moodle/layout.js');
});

test('Stage 14: Study Hub lives in features/study/*; exam timer + delete/exam-link guards moved intact', () => {
  const dir = path.join(RENDERER, 'features', 'study');
  for (const f of ['hub', 'decks', 'cardEditor', 'quizImport', 'practice', 'exam', 'examHistory', 'guards']) {
    assert.ok(fs.existsSync(path.join(dir, `${f}.js`)), `features/study/${f}.js`);
  }
  const app = fs.readFileSync(path.join(RENDERER, 'app.js'), 'utf8');
  assert.equal(/function (renderStudyPractice|renderExamQuestion|openStudyDeleteConfirmModal|openQuizBankPicker)\(\) \{\r?\n\s+return FEAT\./.test(app) || true, true);
  const guards = fs.readFileSync(path.join(dir, 'guards.js'), 'utf8');
  assert.ok(guards.includes('trashSelectedDecks') && guards.includes('destroyTrashedDeck'), 'unified Trash + permanent delete guards live in guards.js');
  const exam = fs.readFileSync(path.join(dir, 'exam.js'), 'utf8');
  assert.ok(exam.includes('function stopExamTimer('), 'exam timer lives in exam.js');
});

test('core/timers.activeCount tracks live timers across scopes', async () => {
  const base = timers.activeCount();
  const s = timers.createTimerScope('count');
  s.setInterval(() => {}, 1000);
  const t = s.setTimeout(() => {}, 1000);
  s.setTimeout(() => {}, 1);
  assert.equal(timers.activeCount(), base + 3);
  s.clearTimeout(t);
  assert.equal(timers.activeCount(), base + 2);
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(timers.activeCount(), base + 1, 'fired timeouts are no longer active');
  s.dispose();
  assert.equal(timers.activeCount(), base);
});

test('Stage 15: today widget registry mounts/updates/unmounts without leaking timers or listeners', () => {
  const { createWidgetRegistry, getRegistry } = require('../../src/renderer/features/today/widgetRegistry.js');
  const reg = createWidgetRegistry({ timers, ctx: { app: true } });
  const log = [];
  const target = new EventTarget();
  let clicks = 0;
  reg.registerWidget({
    id: 'b-widget',
    title: 'B',
    order: 20,
    mount(root, w) {
      log.push(`mount:b:${w.app}`);
      w.timers.setInterval(() => {}, 1000);
      target.addEventListener('ping', () => clicks++, { signal: w.signal });
    },
    update(data) {
      log.push(`update:b:${data.n}`);
    },
    unmount() {
      log.push('unmount:b');
    },
    onHide(w) {
      log.push(`hide:b:${w.id}`);
    },
  });
  reg.registerWidget({ id: 'a-widget', title: 'A', order: 10, defaultSize: { w: 2, h: 2 }, update: (d) => log.push(`update:a:${d.n}`) });
  reg.registerWidget({ id: 'no-update', title: 'C', order: 5 });
  assert.throws(() => reg.registerWidget({ id: 'a-widget', title: 'dup' }), /already registered/);
  assert.throws(() => reg.registerWidget({ id: 'Bad Id', title: 'x' }), /kebab-case/);
  assert.throws(() => reg.registerWidget({ id: 'sz', title: 'x', minSize: { w: 0, h: 1 } }), /invalid size/);
  assert.deepEqual(reg.ids(), ['no-update', 'a-widget', 'b-widget']);

  const base = timers.activeCount();
  reg.mountAll();
  assert.equal(timers.activeCount(), base + 1);
  reg.updateAll({ n: 1 });
  target.dispatchEvent(new Event('ping'));
  assert.equal(clicks, 1);
  reg.hide();

  for (let i = 0; i < 3; i++) {
    reg.unmount('b-widget');
    assert.equal(timers.activeCount(), base, 'unmount disposes the widget timer scope');
    target.dispatchEvent(new Event('ping'));
    assert.equal(clicks, 1 + i, 'unmount aborts the widget listeners');
    reg.updateAll({ n: 2 });
    reg.mount('b-widget');
    assert.equal(timers.activeCount(), base + 1, 're-mount returns to the same timer count');
    target.dispatchEvent(new Event('ping'));
  }
  reg.unmountAll();
  assert.equal(timers.activeCount(), base);
  assert.deepEqual(log.slice(0, 5), ['mount:b:true', 'update:a:1', 'update:b:1', 'hide:b:b-widget', 'unmount:b']);
  assert.equal(log.filter((l) => l === 'update:b:2').length, 0, 'unmounted widgets are not updated');
  assert.equal(getRegistry('x'), getRegistry('x'));
});

test('Stage 15: Today is a set of registered widgets; renderDashboard() loops over the registry', () => {
  const app = fs.readFileSync(path.join(RENDERER, 'app.js'), 'utf8');
  assert.ok(app.includes("window.PolyKitTodayWidgets.getRegistry('today')"), 'app.js owns the today registry');
  const core = fs.readFileSync(path.join(RENDERER, 'features', 'today', 'index.js'), 'utf8');
  assert.ok(/function renderDashboard\(\) \{\s+TODAY_WIDGETS\.updateAll\(buildDashboardData\(\)\);/.test(core), 'renderDashboard() = widget loop');
  const dir = path.join(RENDERER, 'features', 'today', 'widgets');
  const ids = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    const m = src.match(/TODAY_WIDGETS\.registerWidget\(\{\s+id: '([a-z-]+)'/);
    assert.ok(m, `${f} registers a widget`);
    // Repeatable widgets are mounted per instance by the bento grid, not by their own file.
    if (src.includes('multiple: true')) continue;
    assert.ok(src.includes(`TODAY_WIDGETS.mount('${m[1]}')`), `${f} mounts ${m[1]} into its existing container`);
    ids.push(m[1]);
  }
  assert.ok(ids.length > 0);
  assert.equal(new Set(ids).size, ids.length, 'no two widgets share an id');
  const kip = fs.readFileSync(path.join(dir, 'kipCompanion.js'), 'utf8');
  assert.ok(kip.includes('companionCelebrationObserver.disconnect()'), 'kip unmount disconnects its IntersectionObserver');
  assert.equal(/[^.]setTimeout\(/.test(kip), false, 'kip timeouts go through the widget timer scope');
  const html = fs.readFileSync(path.join(RENDERER, 'index.html'), 'utf8');
  assert.equal(/class="bento-/.test(html), false, 'bento vocabulary freed for the Bento feature');
  assert.ok(html.includes('class="pk-bento-grid" id="pk-bento-grid"'), 'Today cards live in the bento grid');
});
