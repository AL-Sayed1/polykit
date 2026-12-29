'use strict';

// Kip is quiet when nobody can see him: the main process says whether the window is on show (main/windowShown.js),
// because document.hidden is never true in a window without background throttling, and the page passes it on
// (renderer/core/windowShown.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { watchShown } = require('../../src/main/windowShown');
const { create } = require('../../src/renderer/core/windowShown');

const ROOT = path.join(__dirname, '..', '..');

function fakeWindow() {
  const win = new EventEmitter();
  let minimized = false;
  return Object.assign(win, {
    isMinimized: () => minimized,
    isDestroyed: () => false,
    minimize: () => { minimized = true; win.emit('minimize'); },
    restore: () => { minimized = false; win.emit('restore'); },
    hide: () => win.emit('hide'),
    show: () => win.emit('show'),
  });
}

test('the window is out of sight when it is minimized, closed to the tray or its app is hidden', () => {
  const win = fakeWindow();
  const heard = [];
  let appHidden = false;
  const watch = watchShown(win, { appHidden: () => appHidden, onChange: (shown) => heard.push(shown) });
  assert.equal(watch.shown(), true);
  win.minimize();
  win.restore();
  watch.hide();
  assert.equal(watch.shown(), false);
  win.show();
  appHidden = true;
  win.hide();
  appHidden = false;
  win.show();
  assert.deepEqual(heard, [false, true, false, true, false, true]);
});

test('closed to the tray while minimized, it is on show only once it is both back and restored', () => {
  const win = fakeWindow();
  const heard = [];
  const watch = watchShown(win, { onChange: (shown) => heard.push(shown) });
  win.minimize();
  watch.hide();
  win.restore();
  assert.equal(watch.shown(), false);
  win.show();
  assert.deepEqual(heard, [false, true]);
});

test('a window other windows cover (a macOS hide) is still on show, and one that starts hidden is not', () => {
  const heard = [];
  const covered = fakeWindow();
  const watch = watchShown(covered, { onChange: (shown) => heard.push(shown) });
  covered.hide();
  assert.equal(watch.shown(), true);
  assert.deepEqual(heard, []);
  const atSignIn = fakeWindow();
  const second = watchShown(atSignIn, { hidden: true, onChange: (shown) => heard.push(shown) });
  assert.equal(second.shown(), false);
  atSignIn.show();
  assert.deepEqual(heard, [true]);
});

test('the page hears every change, and a change beats an older first answer', async () => {
  let answer;
  let push;
  const page = create({ isShown: () => new Promise((resolve) => { answer = resolve; }), onShownChanged: (fn) => { push = fn; } });
  const heard = [];
  const gone = new AbortController();
  page.onChange((shown) => heard.push(shown));
  page.onChange(() => heard.push('gone'), { signal: gone.signal });
  gone.abort();
  push(false);
  answer(true);
  await new Promise(setImmediate);
  assert.equal(page.isShown(), false);
  push(false);
  push(true);
  assert.deepEqual(heard, [false, true]);
});

test('closing the window to the tray is quitting: the page hears of it, and minimizing is something else', async () => {
  const win = fakeWindow();
  let closed = 0;
  const watch = watchShown(win, { onChange() {}, onClosed: () => { closed += 1; } });
  win.minimize();
  win.restore();
  assert.equal(closed, 0);
  watch.hide();
  assert.equal(closed, 1);
  let push;
  const page = create({ isShown: async () => true, onShownChanged() {}, onClosedToTray: (fn) => { push = fn; } });
  const heard = [];
  page.onClosed(() => heard.push('closed'));
  push();
  assert.deepEqual(heard, ['closed']);
});

test('he is watched only in a window with the focus, in view, and with nothing over him', async () => {
  let push;
  const page = { focus: true, over: null };
  const card = { isConnected: true, getBoundingClientRect: () => ({ left: 100, top: 100, width: 300, height: 200 }), contains: (n) => n === card };
  const doc = { hasFocus: () => page.focus, elementFromPoint: (x, y) => (y > 700 ? null : page.over || card) };
  const shown = create({ isShown: async () => true, onShownChanged: (fn) => { push = fn; } }, doc);
  assert.equal(shown.isWatched(card), true);
  page.focus = false;
  assert.equal(shown.isWatched(card), false, 'another window has the focus');
  page.focus = true;
  page.over = {};
  assert.equal(shown.isWatched(card), false, 'a game or a sheet lies over him');
  page.over = null;
  card.getBoundingClientRect = () => ({ left: 100, top: 600, width: 300, height: 200 });
  assert.equal(shown.isWatched(card), false, 'half of him is below the edge');
  card.getBoundingClientRect = () => ({ left: 0, top: 0, width: 0, height: 0 });
  assert.equal(shown.isWatched(card), false, 'another page is open');
  card.getBoundingClientRect = () => ({ left: 100, top: 100, width: 300, height: 200 });
  push(false);
  assert.equal(shown.isWatched(card), false, 'minimized');
  assert.equal(shown.isWatched(null), false);
});

test('nothing of Kip in the main window trusts document.hidden', () => {
  for (const file of ['widgets/kipCompanion.js', 'kipCustomize.js', 'kipVoice.js']) {
    const code = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'features', 'today', file), 'utf8');
    assert.doesNotMatch(code, /(?:doc|document)\.hidden|visibilitychange/, file);
  }
});

// ---- on the desktop he can be seen while PolyKit is not in focus ----------------------------------------------------

/** Kip's mind with Kip on the desktop. `page.focus` is whether PolyKit's window has the focus. */
async function onDesktop(t) {
  require('../../src/renderer/kip/data.js');
  require('../../src/renderer/kip/levels.js');
  require('../../src/renderer/kip/day.js');
  require('../../src/renderer/kip/director.js');
  const Storage = globalThis.PolyKitCompanionStorage || require('../../src/renderer/core/companionStorage');
  for (const dep of ['kipXp', 'kipReminders', 'classSchedule']) require(`../../src/shared/${dep}`);
  const before = globalThis.document;
  const page = { focus: true, shown: [], ticks: [] };
  globalThis.document = { getElementById: () => null, hasFocus: () => page.focus };
  await Storage.hydrate(null);
  Storage.set('ui', { memory: { seen: Date.now() - 3600000, said: {} } });
  t.after(() => { globalThis.document = before; Storage.reset(); });
  const state = { view: 'tasks', todos: [{ id: 'a', title: 'Essay', completed: false }, { id: 'b', title: 'Lab', completed: false }], tasksLoaded: true, studyHubStats: null, pomodoro: {}, calLayers: {} };
  const { factory } = require('../../src/renderer/features/today/kipVoice');
  const kip = factory({ state, timers: { getTimerScope: () => ({ setInterval() {} }) }, features: { tasks: require('../shared/taskModel').tasksFeature({ state }) }, api: { findNextUniversityClass: () => null, renderDeskCompanionCard() {}, switchView() {} } });
  kip.setKipStage('desktop', { visible: () => true, listening: () => page.focus, busy: () => false, held: () => '', release() {}, show: (words) => page.shown.push(words) });
  return { kip, state, page };
}

test('on the desktop he says nothing by himself while PolyKit is not in focus, and still answers a touch', async (t) => {
  const { kip, state, page } = await onDesktop(t);
  kip.kipTick();
  page.shown.length = 0;
  page.focus = false;
  state.todos = [{ id: 'a', title: 'Essay', completed: true }, { id: 'b', title: 'Lab', completed: false }];
  for (let i = 0; i < 3; i += 1) kip.kipTick();
  assert.equal(kip.kipSays('', { line: 'An addon has something to say.' }), false, 'nor for an addon');
  assert.equal(kip.kipHappened('timerUp', {}), false, 'so that his timer sends a notification instead');
  assert.deepEqual(page.shown, []);
  assert.equal(kip.kipTouched('pet'), true);
  assert.equal(page.shown.length, 1);
  assert.equal(page.shown[0].asked, true);
  page.focus = true;
  assert.equal(kip.kipSays('', { line: 'An addon has something to say.' }), true);
});

test('what gathered while nobody was listening does not come out in a row', () => {
  const { create: director, MOMENTS } = require('../../src/renderer/kip/director.js');
  const now = Date.now();
  const kip = director({ memory: { seen: now } });
  for (const id of ['taskDone', 'cardsDone', 'classBack', 'level', 'dueDay', 'exam']) kip.add(id, now, { data: { deadline: { key: 'd' }, exam: 'e', level: 3 } });
  kip.back();
  const said = [];
  for (let at = now; at < now + 60000; at += 5000) {
    const m = kip.next(at);
    if (m) said.push(m.id);
  }
  assert.equal(said.length, 1, `within a minute he said ${said}`);
  const small = kip.waiting().concat(said).filter((id) => MOMENTS[id].kind === 'event' && MOMENTS[id].ttl < 3600000);
  assert.equal(small.length, 1, 'of the small things the best is left');
  for (const id of ['level', 'dueDay', 'exam']) assert.ok([...said, ...kip.waiting()].includes(id), `${id} still waits for its turn`);
});
