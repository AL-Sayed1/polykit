'use strict';

// Closing the window keeps PolyKit running; quitting ends it, on every system and whichever way it is asked. These run
// the real main.js against a stand-in for Electron. build/test-mac-quit.js does the same with the real app on a Mac.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createElectronMockHarness } = require('../e2e/helpers/electronRunner');
const { endsWithLastWindow } = require('../../src/main/tray');

/** PolyKit with its window open. `quit()` does what Electron does for app.quit(), and says whether the app ended. */
async function withApp({ platform, config = {} }, check) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m152-'));
  const before = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = dataDir;
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ mcp: { enabled: false }, notifier: { enabled: false }, ...config }));
  const harness = createElectronMockHarness({ dataDir, platform });
  const dock = [];
  harness.electronMock.app.dock = { hide: () => dock.push('hide'), show: () => dock.push('show') };
  let main = null;
  try {
    main = harness.loadMain();
    const win = main.createWindow();
    const quit = () => {
      const event = { defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
      harness.emitAppEvent('before-quit', event);
      if (event.defaultPrevented) return false;
      for (const open of harness.electronMock.BrowserWindow.getAllWindows()) open.close();
      if (harness.electronMock.BrowserWindow.getAllWindows().length) return false; // a window refused, so Electron stops here
      harness.emitAppEvent('will-quit');
      return true;
    };
    await check({ harness, main, win, quit, dock });
  } finally {
    await main?.stopEmbeddedMcpServer?.().catch(() => {});
    harness.restore();
    if (before === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = before;
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

for (const platform of ['darwin', 'win32']) {
  test(`${platform}: closing the window only hides it, and quitting then ends PolyKit`, () => withApp({ platform }, ({ win, quit, dock }) => {
    win.close();
    assert.equal(win.closed, false);
    assert.equal(win.hidden, true);
    assert.equal(quit(), true);
    assert.deepEqual(dock, [], 'the Dock icon is there for as long as PolyKit runs');
  }));

  test(`${platform}: quitting with the window open ends PolyKit, with the menu bar item on or off`, async () => {
    for (const enabled of [true, false]) {
      await withApp({ platform, config: { topbar: { enabled }, close_to_tray: true } }, ({ win, quit }) => {
        assert.equal(quit(), true);
        assert.equal(win.closed, true);
      });
    }
  });

  test(`${platform}: with background running off, closing the window ends PolyKit`, () => withApp({ platform, config: { close_to_tray: false } }, ({ harness, win }) => {
    win.close();
    assert.equal(win.closed, true);
    harness.emitAppEvent('window-all-closed');
    assert.equal(harness.quitCount, 1);
  }));
}

test('macOS: closing a full-screen window waits for full screen to end, and quitting does not', () => withApp({ platform: 'darwin' }, ({ win, quit }) => {
  let ended = null;
  win.once = (event, fn) => { assert.equal(event, 'leave-full-screen'); ended = fn; };
  win.fullscreen = true;
  win.close();
  assert.equal(win.hidden, false);
  ended();
  assert.equal(win.hidden, true);
  win.fullscreen = true;
  assert.equal(quit(), true);
}));

test('macOS: the closed window comes back from the Dock and from a second start', () => withApp({ platform: 'darwin' }, ({ harness, win }) => {
  win.close();
  harness.emitAppEvent('second-instance', {}, []);
  assert.equal(win.hidden, false);
  assert.equal(harness.createdWindows.length, 1);
}));

test('only macOS with background running on outlives its last window', () => {
  assert.equal(endsWithLastWindow({}, 'darwin'), false);
  assert.equal(endsWithLastWindow({ close_to_tray: false }, 'darwin'), true);
  assert.equal(endsWithLastWindow({}, 'win32'), true);
  assert.equal(endsWithLastWindow({}, 'linux'), true);
});

test('starting PolyKit, its window and its settings never open the Keychain', () => withApp({ platform: 'darwin' }, async ({ harness, win }) => {
  // After an update macOS can ask for the login password first, and PolyKit then has no window and cannot be quit.
  assert.ok(win);
  let asked = 0;
  harness.electronMock.safeStorage.isEncryptionAvailable = () => { asked += 1; return true; };
  const { createConfigStore } = require('../../src/services/configStore');
  const store = createConfigStore({ dataDir: process.env.POLYKIT_DATA_DIR });
  store.saveConfig({ theme: 'dark' });
  store.loadConfig();
  for (const channel of ['settings:get', 'settings:save']) await harness.ipcHandlers.get(channel)({}, {});
  assert.equal(asked, 0);
}));

test('a page whose process died in the background is loaded again, but not over and over', async () => {
  const { installCrashRecovery } = require('../../src/main/window');
  const on = {};
  let reloads = 0;
  let clock = 0;
  installCrashRecovery({ isDestroyed: () => false, webContents: { on: (name, fn) => { on[name] = fn; }, reload: () => { reloads += 1; } } }, { now: () => clock });
  const die = async (reason) => {
    on['render-process-gone']({}, { reason });
    await new Promise((r) => setTimeout(r, 230));
  };
  await die('clean-exit');
  assert.equal(reloads, 0, 'closed on purpose');
  for (let i = 0; i < 4; i += 1) await die('crashed');
  assert.equal(reloads, 2);
  clock = 120000;
  await die('oom');
  assert.equal(reloads, 3);
});
