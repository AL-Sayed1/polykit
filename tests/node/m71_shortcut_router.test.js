'use strict';

// Global keys: Spotlight, quick note and quick task open the floating panel when unfocused,
// Pomodoro runs quietly when unfocused and opens its sheet when focused.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createShortcutRouter, PANEL_MODES } = require('../../src/main/shortcutRouter');

function harness({ window = true, focused = false, visible = true, loading = false } = {}) {
  const calls = [];
  let mode = null;
  const win = {
    isDestroyed: () => false,
    isFocused: () => focused,
    isVisible: () => visible,
    webContents: { isLoading: () => loading, send: (channel, id) => calls.push(`${channel} ${id}`) },
  };
  const run = createShortcutRouter({
    kipPet: { toggle: () => calls.push('toggle'), openMenu: () => calls.push('menu'), tuck: () => calls.push('tuck') },
    kipPanel: {
      getMode: () => mode,
      open: (next) => { mode = next; calls.push(`open ${next}`); },
      close: () => { mode = null; calls.push('close'); },
    },
    getMainWindow: () => (window ? win : null),
    focusMainWindow: () => calls.push('focus'),
    withMainContents: (deliver) => deliver(win.webContents),
  });
  return { run, calls };
}

test('each search action opens its panel without bringing the window forward, and a second press closes it', () => {
  for (const [id, mode] of Object.entries(PANEL_MODES)) {
    const { run, calls } = harness();
    run(id);
    run(id);
    assert.deepEqual(calls, [`open ${mode}`, 'close']);
  }
});

test('another action’s key switches the open panel', () => {
  const { run, calls } = harness();
  run('nav.spotlight');
  run('general.newTask');
  assert.deepEqual(calls, ['open spotlight', 'open task']);
});

test('a hidden window that still holds focus uses the panel', () => {
  const { run, calls } = harness({ focused: true, visible: false });
  run('notebook.quickCapture');
  assert.deepEqual(calls, ['open note']);
});

test('with PolyKit in front, the action runs directly in the window; with no ready window, it focuses first', () => {
  const inFront = harness({ focused: true });
  inFront.run('nav.spotlight');
  assert.deepEqual(inFront.calls, ['shortcuts:run nav.spotlight']);

  for (const options of [{ window: false }, { loading: true }]) {
    const { run, calls } = harness(options);
    run('nav.spotlight');
    assert.deepEqual(calls, ['focus', 'shortcuts:run nav.spotlight'], JSON.stringify(options));
  }
});

test('Pomodoro stays quiet when unfocused, opens its sheet when focused, and Kip actions stay in main', () => {
  const bg = harness({ focused: false });
  for (const id of ['study.pomodoro', 'kip.toggle', 'kip.menu', 'kip.tuck']) bg.run(id);
  assert.deepEqual(bg.calls, ['shortcuts:run study.pomodoro:global', 'toggle', 'menu', 'tuck']);

  const fg = harness({ focused: true });
  fg.run('study.pomodoro');
  assert.deepEqual(fg.calls, ['shortcuts:run study.pomodoro']);
});
