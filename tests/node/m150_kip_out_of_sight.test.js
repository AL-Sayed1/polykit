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
