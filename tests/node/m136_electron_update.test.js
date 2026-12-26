'use strict';

// What the move to Electron 45 changed in PolyKit: file dialogs that remember their folder, a colour picker that waits
// for the clipboard, and the release check for an Electron that no longer gets security fixes.
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createFileDialogs } = require('../../src/main/fileDialogs');
const { electronSupport } = require('../../scripts/check-electron');

const pkg = require('../../package.json');
const lock = require('../../package-lock.json');

function fakeDialog(answers) {
  const asked = [];
  return {
    asked,
    showOpenDialog: async (...args) => {
      asked.push(args);
      return answers.shift();
    },
    showMessageBox: async () => ({ response: 1 }),
  };
}

test('a file dialog opens in the folder of the last pick, and an explicit folder wins', async () => {
  const picked = path.join(path.sep, 'uni', 'week 3', 'slides.pdf');
  const real = fakeDialog([
    { canceled: false, filePaths: [picked] },
    { canceled: true, filePaths: [] },
    { canceled: true, filePaths: [] },
    { canceled: true, filePaths: [] },
  ]);
  const dialog = createFileDialogs(real);
  const win = { id: 1 };
  const options = { title: 'Open a document' };
  assert.deepEqual((await dialog.showOpenDialog(win, options)).filePaths, [picked]);
  assert.deepEqual(real.asked[0], [win, options], 'nothing to remember yet');

  await dialog.showOpenDialog(win, options);
  assert.deepEqual(real.asked[1], [win, { ...options, defaultPath: path.dirname(picked) }]);
  assert.equal(options.defaultPath, undefined, 'the caller\'s options stay as they were');

  await dialog.showOpenDialog({ title: 'No window' });
  assert.equal(real.asked[2][0].defaultPath, path.dirname(picked), 'and without a window, after a cancelled one');

  await dialog.showOpenDialog(win, { defaultPath: 'elsewhere' });
  assert.equal(real.asked[3][1].defaultPath, 'elsewhere');
  assert.equal((await dialog.showMessageBox()).response, 1, 'the other dialogs are Electron\'s own');
  assert.equal(createFileDialogs(undefined), undefined);
});

test('the release check knows which Electron versions are supported', () => {
  assert.equal(electronSupport('45.8.2', '45.9.0').ok, true);
  assert.deepEqual([electronSupport('45.8.2', '47.0.0').ok, electronSupport('45.8.2', '47.0.0').last], [true, true]);
  assert.match(electronSupport('45.8.2', '47.0.0').message, /when Electron 48 comes out/);
  assert.equal(electronSupport('45.8.2', '48.0.0').ok, false);
  assert.match(electronSupport('35.7.5', '45.8.2').message, /Update to 43 or newer/);
  assert.throws(() => electronSupport('', '45.8.2'), /Could not compare/);
});

test('package.json and the lock file name the same Electron, and the Mac build says what it needs', () => {
  const major = (version) => /^\^?(\d+)\./.exec(version)[1];
  assert.equal(major(pkg.devDependencies.electron), major(lock.packages['node_modules/electron'].version));
  assert.equal(pkg.build.mac.minimumSystemVersion, '13.0', 'Electron 44 and later need macOS 13');
});
