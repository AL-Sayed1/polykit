'use strict';

// Closing the window keeps PolyKit running. Quitting ends it, except that the installed app on a Mac leaves a copy in the
// background (src/main/background.js). These run the real main.js against a stand-in for Electron.
// build/test-mac-quit.js does the same with the real app on a Mac.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { EventEmitter } = require('node:events');
const { createElectronMockHarness } = require('../e2e/helpers/electronRunner');
const { endsWithLastWindow } = require('../../src/main/tray');
const { createBackground } = require('../../src/main/background');
const { applyAutostart, getAutostartState } = require('../../src/services/osIntegration');

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
/** Waits for something that has to happen, however busy the computer is. */
const until = async (test) => { for (let i = 0; i < 250 && !test(); i += 1) await settle(); };
const BUNDLE = '/Applications/PolyKit.app';

/** A Mac with PolyKit installed, for createBackground: what it starts lands in `started`. */
function installed(options = {}) {
  const started = [];
  return {
    started,
    options: {
      platform: 'darwin',
      systemVersion: '27.0',
      argv: [`${BUNDLE}/Contents/MacOS/PolyKit`],
      env: {},
      execPath: `${BUNDLE}/Contents/MacOS/PolyKit`,
      pid: 77,
      exists: () => true,
      onSignal: () => {},
      waitForParent: () => {},
      spawn: (file, args) => {
        const copy = Object.assign(new EventEmitter(), { unref() {}, stdio: [null, null, null, new EventEmitter()] });
        started.push([file, ...args]);
        if (args.includes('--background')) setImmediate(() => copy.stdio[3].emit('data', '.'));
        return copy;
      },
      ...options,
    },
  };
}
/** What `open` is told, from the shell line that waits for the copy to end. */
const openedWith = (started) => started.filter(([file]) => file === '/bin/sh').map((line) => line.slice(4));

/**
 * PolyKit with its window open. `quit()` does what Electron does for app.quit(), and says whether the app ended at once.
 * `mac`: installed(), for the app as it is installed on a Mac.
 */
async function withApp({ platform, config = {}, mac = null }, check) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m152-'));
  const before = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = dataDir;
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ mcp: { enabled: false }, notifier: { enabled: false }, ...config }));
  const harness = createElectronMockHarness({ dataDir, platform });
  const loadModule = Module._load;
  if (mac) {
    Module._load = (request, ...rest) => (request === './background'
      ? { createBackground: (own) => createBackground({ ...own, ...mac.options }) }
      : loadModule(request, ...rest));
  }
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
      harness.emitAppEvent('will-quit', event);
      return !event.defaultPrevented;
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

test('macOS: quitting the installed app leaves a copy in the background, then ends', async () => {
  const mac = installed();
  await withApp({ platform: 'darwin', mac }, async ({ harness, win, quit }) => {
    assert.equal(quit(), false, 'it first starts the copy');
    assert.equal(win.closed, true);
    await until(() => harness.quitCount);
    assert.deepEqual(mac.started, [[`${BUNDLE}/Contents/MacOS/PolyKit`, '--background']]);
    assert.equal(harness.quitCount, 1);
    assert.equal(quit(), true);
    assert.equal(mac.started.length, 1);
  });
});

test('macOS: "Quit PolyKit Completely", background running off, and logging out leave nothing', async () => {
  const labels = (menu) => menu.map((item) => item.label);
  let mac = installed();
  await withApp({ platform: 'darwin', mac }, ({ main, harness, quit }) => {
    main.ensureTopbarManager();
    const menus = harness.menuTemplates;
    const app = menus.find((menu) => menu[0]?.label === 'PolyKit')[0].submenu;
    assert.deepEqual(labels(app).slice(-2), ['Quit PolyKit', 'Quit PolyKit Completely']);
    assert.equal(labels(menus.find((menu) => labels(menu).includes('Open PolyKit'))).at(-1), 'Quit PolyKit Completely');
    app.at(-1).click();
    assert.equal(harness.quitCount, 1);
    assert.equal(quit(), true);
  });
  assert.deepEqual(mac.started, []);

  mac = installed();
  await withApp({ platform: 'darwin', mac, config: { close_to_tray: false } }, ({ main, harness, quit }) => {
    main.ensureTopbarManager();
    assert.equal(labels(harness.menuTemplates.find((menu) => menu[0]?.label === 'PolyKit')[0].submenu).at(-1), 'Quit PolyKit');
    assert.equal(quit(), true);
  });
  assert.deepEqual(mac.started, []);

  let powerOff = null;
  mac = installed({ systemPreferences: { subscribeWorkspaceNotification: (name, fn) => { assert.equal(name, 'NSWorkspaceWillPowerOffNotification'); powerOff = fn; } } });
  await withApp({ platform: 'darwin', mac }, ({ quit }) => {
    powerOff();
    assert.equal(quit(), true);
  });
  assert.deepEqual(mac.started, []);
});

test('macOS: the background copy opens the app afresh, with what it was asked for', async () => {
  const argv = [`${BUNDLE}/Contents/MacOS/PolyKit`, '--remote-debugging-port=9', '--background'];
  const next = (flag) => createBackground(installed({ argv: ['PolyKit', flag] }).options).askedFor();
  const asked = async (ask) => {
    const mac = installed({ argv });
    let opened = null;
    await withApp({ platform: 'darwin', mac }, async (it) => {
      assert.deepEqual(mac.started, []);
      await ask(it);
      await until(() => it.harness.quitCount);
      assert.equal(it.harness.quitCount, 1);
      assert.equal(it.win.hidden, false, 'its own window is never shown');
      assert.equal(it.win.showCount, 0);
      assert.equal(it.quit(), true, 'a quit really ends the copy');
      const lines = openedWith(mac.started);
      assert.equal(lines.length, 1);
      assert.deepEqual(lines[0].slice(0, 5), ['77', '-a', BUNDLE, '--args', '--remote-debugging-port=9']);
      opened = lines[0].slice(5);
    });
    return opened;
  };
  assert.deepEqual(await asked(({ harness }) => harness.emitAppEvent('activate')), []);
  assert.deepEqual(await asked(({ main }) => main.focusMainWindow()), [], 'a notification');
  assert.deepEqual(await asked(({ harness }) => { harness.emitAppEvent('activate'); harness.emitAppEvent('activate'); }), []);
  assert.deepEqual(await asked(({ harness }) => harness.emitAppEvent('open-url', {}, 'polykit://open/task/t1')), ['polykit://open/task/t1']);
  assert.deepEqual(await asked(({ harness }) => harness.emitAppEvent('open-file', {}, '/a/b.polydeck')), ['/a/b.polydeck']);
  assert.deepEqual(await asked(({ harness }) => harness.emitAppEvent('second-instance', {}, ['PolyKit', '--x', 'c.polydeck', 'polykit://open/view/study'], '/a')), [path.resolve('/a/c.polydeck'), 'polykit://open/view/study']);
  assert.deepEqual(await asked(({ main }) => main.focusMainWindow('polykit://open/page/p1')), ['polykit://open/page/p1'], 'a Spotlight result');

  const fromMenu = (label) => asked(({ main, harness }) => {
    main.ensureTopbarManager();
    const menu = harness.menuTemplates.find((items) => items.some((item) => item.label === 'Open PolyKit'));
    assert.equal(menu.at(-1).label, 'Stop Running in Background');
    menu.find((item) => item.label === label).click();
  });
  assert.deepEqual(next((await fromMenu('Settings…'))[0]), [['topbar:navigate', 'settings']]);
  assert.deepEqual(next((await fromMenu('Pomodoro Timer'))[0]), [['topbar:pomodoro']]);
  assert.deepEqual(next((await fromMenu('Check for Updates…'))[0]), [['topbar:navigate', 'settings'], ['updates:check']]);
  assert.deepEqual(next((await fromMenu('Daily Review'))[0]), [['shortcuts:run', 'study.dailyReview']]);
  assert.deepEqual(next('--next=junk'), []);
  assert.deepEqual(next(`--next=${Buffer.from(JSON.stringify([['app:quit'], ['topbar:navigate', { a: 1 }], 'x'])).toString('base64url')}`), []);
});

test('macOS: "Stop Running in Background" in the Dock ends the copy', async () => {
  const mac = installed({ argv: ['PolyKit', '--background'] });
  await withApp({ platform: 'darwin', mac }, ({ harness, win, quit }) => {
    win.destroy = () => { win.closed = true; };
    harness.emitAppEvent('child-process-gone', {}, { type: 'GPU', reason: 'crashed', exitCode: 5 });
    harness.emitAppEvent('child-process-gone', {}, { type: 'GPU', reason: 'killed', exitCode: 9 });
    assert.equal(harness.quitCount, 0, 'a crash is not a wish to stop');
    for (const type of ['Utility', 'GPU']) harness.emitAppEvent('child-process-gone', {}, { type, reason: 'killed', exitCode: 15 }); // macOS ends the helpers, not the copy itself
    assert.equal(win.closed, true);
    assert.equal(harness.quitCount, 1);
    assert.equal(quit(), true);
    assert.deepEqual(mac.started, []);
  });
});

test('macOS: a restart is opened by macOS and leaves no copy', async () => {
  const mac = installed({ argv: ['PolyKit', '--addons-off'], env: { POLYKIT_DATA_DIR: '/d', POLYKIT_ADDONS: 'off', HOME: '/h' } });
  await withApp({ platform: 'darwin', mac }, async ({ harness, quit }) => {
    await harness.ipcHandlers.get('app:restart')({}, {});
    assert.deepEqual(openedWith(mac.started).map((line) => line.slice(0, 6)), [['77', '-a', BUNDLE, '--env', 'POLYKIT_DATA_DIR=/d', '--args']]);
    assert.equal(harness.quitCount, 1);
    assert.equal(quit(), true);
    assert.equal(mac.started.length, 1);
  });
});

test('macOS: when quitting leaves a copy', () => {
  const stays = (options, cfg = {}) => createBackground(installed(options).options).staysAfterQuit(cfg);
  assert.equal(stays({}), true);
  assert.equal(stays({}, { topbar: { enabled: false } }), true);
  assert.equal(stays({ systemVersion: '26.4' }), true);
  assert.equal(stays({ systemVersion: '26.4' }, { topbar: { enabled: false } }), false, 'nothing would show that it runs');
  assert.equal(stays({ platform: 'win32' }), false);
  assert.equal(stays({ exists: () => false }), false, 'a development build');
  assert.equal(stays({ execPath: '/Volumes/Install PolyKit/PolyKit.app/Contents/MacOS/PolyKit' }), false, 'opened from the DMG');
  assert.equal(stays({ env: { POLYKIT_SMOKE_MODE: '1' } }), false);
  assert.equal(stays({ argv: ['PolyKit', '--background'] }), false);
});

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

test('Windows: a second start, the installer and signing out reach the PolyKit in the tray', async () => {
  await withApp({ platform: 'win32' }, ({ harness, win }) => {
    win.close();
    harness.emitAppEvent('second-instance', {}, ['PolyKit.exe']);
    assert.equal(win.hidden, false, 'opened again');
    assert.equal(harness.createdWindows.length, 1);
    assert.equal(harness.quitCount, 0);
    win.close();
    harness.emitAppEvent('second-instance', {}, ['PolyKit.exe', '--quit']);
    assert.equal(win.hidden, true, 'not opened to be closed');
    assert.equal(harness.quitCount, 1);
  });
  await withApp({ platform: 'win32' }, ({ harness, win, quit }) => {
    win.close();
    for (const fn of win.listeners.get('session-end')) fn();
    assert.equal(harness.quitCount, 1);
    assert.equal(quit(), true, 'and nothing holds Windows up');
  });
});

test('Windows: the first close to the tray says that PolyKit is still running, and only that one', () => withApp({ platform: 'win32' }, ({ harness, win }) => {
  win.close();
  win.show();
  win.close();
  assert.equal(harness.notifications.length, 1);
  assert.match(JSON.stringify(harness.notifications[0]), /PolyKit is still running/);
}));

test('Windows: PolyKit turned off in the startup apps of Windows stays off until it is turned on in PolyKit', () => {
  const item = { path: 'C:\\PolyKit\\PolyKit.exe', enabled: false };
  const app = {
    getLoginItemSettings: () => ({ openAtLogin: true, launchItems: [item, { path: 'C:\\Other.exe', enabled: true }] }),
    setLoginItemSettings: () => { item.enabled = true; },
  };
  const options = { app, platform: 'win32', execPath: item.path, isPackaged: true, isSmokeMode: false, windowsStore: false };
  applyAutostart(true, { ...options, atStart: true });
  assert.equal(item.enabled, false);
  assert.equal(getAutostartState(true, options).enabled, false, 'Settings shows what Windows does');
  applyAutostart(true, options);
  assert.equal(item.enabled, true);
  assert.equal(getAutostartState(true, options).enabled, true);
});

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

test('reminders are sent without anyone touching their settings, and a change to those is kept', async (t) => {
  // Until now the alerts had no settings at start: none was sent, and a change lasted only until PolyKit closed.
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
  await withApp({ platform: 'win32', config: { notifier: undefined, told_background: true } }, async ({ harness, win }) => {
    const two = (n) => String(n).padStart(2, '0');
    const due = new Date(Date.now() + 2 * 3600000);
    const dueDate = `${due.getFullYear()}-${two(due.getMonth() + 1)}-${two(due.getDate())}`;
    const call = (channel, ...args) => harness.ipcHandlers.get(channel)({}, ...args);
    assert.equal((await call('tasks:create', { title: 'Hand in the lab', dueDate, dueTime: `${two(due.getHours())}:${two(due.getMinutes())}` })).success, true);
    win.close(); // in the background
    t.mock.timers.tick(20000);
    assert.equal(harness.notifications.length, 1);
    assert.match(JSON.stringify(harness.notifications[0]), /Hand in the lab/);

    const { notifier } = await call('notifier:saveSettings', { categories: { classes: false } });
    assert.deepEqual([notifier.enabled, notifier.categories], [true, { tasks: true, classes: false }]);
    const file = JSON.parse(fs.readFileSync(path.join(process.env.POLYKIT_DATA_DIR, 'config.json'), 'utf8'));
    assert.deepEqual(file.notifier.categories, { tasks: true, classes: false });
  });
});
