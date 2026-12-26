'use strict';

// The right-click menu of text fields (spelling), and a window that was in full screen before a deck asked for it.
const test = require('node:test');
const assert = require('node:assert/strict');
const { editMenuItems, installEditMenu } = require('../../src/main/window');
const windowIpc = require('../../src/main/ipc/window');

function speller({ on = true } = {}) {
  const calls = [];
  const session = {
    isSpellCheckerEnabled: () => on,
    setSpellCheckerEnabled: (next) => { on = next; },
    addWordToSpellCheckerDictionary: (word) => calls.push(['add', word]) > 0,
  };
  const contents = { replaceMisspelling: (word) => calls.push(['replace', word]), send: (...args) => calls.push(['send', ...args]) };
  return { calls, session, contents };
}
const names = (items) => items.map((i) => i.label || i.role || '-');

test('a marked word offers corrections, the dictionary and a way to turn the marks off', () => {
  const { calls, session, contents } = speller();
  const params = { misspelledWord: 'sentnce', dictionarySuggestions: ['sentence', 'a', 'b', 'c', 'd', 'e'], editFlags: { canCopy: true } };
  const items = editMenuItems(params, { contents, session });
  assert.deepEqual(names(items), ['sentence', 'a', 'b', 'c', 'd', 'Add to Dictionary', '-', 'cut', 'copy', 'paste', '-', 'Check Spelling']);
  assert.deepEqual(items.filter((i) => i.role).map((i) => i.enabled), [false, true, false]);
  items[0].click();
  items.find((i) => i.label === 'Add to Dictionary').click();
  assert.deepEqual(calls, [['replace', 'sentence'], ['add', 'sentnce'], ['send', 'window:wordAdded', 'sentnce']]);
  items.at(-1).click();
  assert.equal(session.isSpellCheckerEnabled(), false);
  assert.deepEqual(names(editMenuItems({ misspelledWord: 'zzq' }, { contents, session: speller().session })).slice(0, 2), ['No Suggestions', 'Add to Dictionary']);
});

test('the spelling switch shows beside a marked word, and everywhere while it is off', () => {
  const on = speller();
  assert.deepEqual(names(editMenuItems({ misspelledWord: '' }, on)), ['cut', 'copy', 'paste']);
  const off = speller({ on: false });
  const items = editMenuItems({ misspelledWord: '', formControlType: 'none' }, off);
  assert.equal(items.at(-1).label, 'Check Spelling');
  assert.equal(items.at(-1).checked, false);
  assert.deepEqual(names(editMenuItems({ misspelledWord: '', formControlType: 'input-password' }, off)), ['cut', 'copy', 'paste']);
});

test('the menu opens for text fields only', () => {
  let handler;
  const { session } = speller();
  const opened = [];
  const win = { webContents: { on: (_name, fn) => { handler = fn; } } };
  installEditMenu(win, { session, Menu: { buildFromTemplate: (items) => ({ popup: ({ window }) => opened.push([items.length, window]) }) } });
  handler({}, { isEditable: false });
  handler({}, { isEditable: true, misspelledWord: '' });
  assert.deepEqual(opened, [[3, win]]);
});

function windowChannels() {
  const handlers = {};
  const win = { full: false, asked: [], isFullScreen: () => win.full, setFullScreen: (on) => { win.asked.push(on); win.full = on; } };
  const forgotten = [];
  windowIpc.register({
    ipcMain: { handle: (channel, fn) => { handlers[channel] = fn; } },
    session: { defaultSession: { removeWordFromSpellCheckerDictionary: (word) => forgotten.push(word) > 0 } },
    shell: {},
    getMainWindow: () => win,
  });
  return { win, forgotten, full: (on) => handlers['window:setFullscreen'](null, on), forget: (word) => handlers['window:forgetWord'](null, word) };
}

test('leaving a deck\'s full screen gives the window back as it was', () => {
  const { win, full } = windowChannels();
  full(true);
  full(false);
  assert.deepEqual(win.asked, [true, false], 'a window that was not in full screen leaves it again');
  win.asked.length = 0;
  win.full = true;
  full(true);
  assert.equal(full(false), true);
  assert.deepEqual(win.asked, [], 'one that was in full screen already is not touched');
});

test('a stage over a full-screen deck, and full screen ended by the system', () => {
  const { win, full } = windowChannels();
  full(true); // the deck
  full(true); // a stage over it
  assert.equal(full(false), true, 'the deck keeps the screen when the stage closes');
  assert.equal(full(false), false);
  full(true);
  win.full = false; // the system's own button; the deck ends without asking
  win.full = true; // and the person puts the window back
  full(true);
  assert.equal(full(false), true);
  win.full = false;
  assert.equal(full(false), false, 'nothing left to undo');
});

test('a word added by mistake can be taken out again', () => {
  const { forgotten, forget } = windowChannels();
  assert.equal(forget('Kaly'), true);
  for (const bad of [null, 5, 'x'.repeat(101)]) assert.equal(forget(bad), false);
  assert.deepEqual(forgotten, ['Kaly']);
});
