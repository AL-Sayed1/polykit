'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-shortcuts-'));
process.env.POLYKIT_DATA_DIR = tmp;
process.env.POLYKIT_CONFIG_PATH = path.join(tmp, 'config.json');

const { createConfigStore } = require('../../src/services/configStore');
const { createGlobalShortcutManager } = require('../../src/main/globalShortcuts');
const { createShortcutService } = require('../../src/main/shortcutService');
const ipc = require('../../src/main/ipc/shortcuts');
const topbar = require('../../src/main/topbar');

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// Stands in for Electron's globalShortcut; `foreign` keys belong to some other app.
function fakeGlobalShortcut(foreign = []) {
  const held = new Map();
  return {
    held,
    register(accelerator, fn) {
      if (accelerator === 'CmdOrCtrl+Alt+Shift+X') throw new Error('invalid accelerator');
      if (foreign.includes(accelerator)) return false;
      held.set(accelerator, fn);
      return true;
    },
    unregister: (accelerator) => held.delete(accelerator),
  };
}

function setup({ foreign = [], env = {}, platform = 'win32' } = {}) {
  fs.rmSync(process.env.POLYKIT_CONFIG_PATH, { force: true });
  const store = createConfigStore({ configPath: process.env.POLYKIT_CONFIG_PATH });
  const globalShortcut = fakeGlobalShortcut(foreign);
  const ran = [];
  const changes = [];
  const manager = createGlobalShortcutManager({ globalShortcut, run: (id) => ran.push(id), platform, env });
  const service = createShortcutService({ store, manager, platform, onChange: (s) => changes.push(s) });
  service.start();
  return { store, globalShortcut, ran, changes, manager, service };
}

test('a change re-registers only PolyKit’s global keys and is persisted', () => {
  const { service, globalShortcut, ran, changes, store } = setup();
  globalShortcut.held.set('CmdOrCtrl+Alt+Q', () => {}); // someone else's registration in this process
  assert.deepEqual([...globalShortcut.held.keys()].sort(), ['CmdOrCtrl+Alt+K', 'CmdOrCtrl+Alt+Q', 'CmdOrCtrl+Alt+Shift+K', 'CmdOrCtrl+Shift+K']);

  assert.equal(service.set({ id: 'kip.toggle', accelerator: 'Mod+Alt+J' }).success, true);
  assert.equal(globalShortcut.held.has('CmdOrCtrl+Shift+K'), false);
  assert.equal(globalShortcut.held.has('CmdOrCtrl+Alt+Q'), true);
  globalShortcut.held.get('CmdOrCtrl+Alt+J')();
  assert.deepEqual(ran, ['kip.toggle']);
  assert.equal(changes.at(-1).bindings['kip.toggle'], 'Mod+Alt+J');
  assert.deepEqual(store.loadConfig().userShortcuts, { 'kip.toggle': 'Mod+Alt+J' });

  assert.equal(service.set({ id: 'kip.toggle', accelerator: '' }).success, true);
  assert.equal(globalShortcut.held.has('CmdOrCtrl+Alt+J'), false);
  assert.equal(service.state().globalStatus['kip.toggle'], 'unbound');

  service.dispose();
  assert.deepEqual([...globalShortcut.held.keys()], ['CmdOrCtrl+Alt+Q']);
});

test('merged global shortcuts default to the in-app key, follow edits, can be customized, and can be paused', () => {
  const { service, globalShortcut, ran, store } = setup();
  // Enable global on Spotlight -> registers Mod+K without conflicting with itself.
  const on = service.setGlobal({ id: 'nav.spotlight', enabled: true });
  assert.equal(on.success, true);
  assert.deepEqual(on.globals['nav.spotlight'], { enabled: true, custom: false, accelerator: 'Mod+K' });
  assert.equal(globalShortcut.held.has('CmdOrCtrl+K'), true);
  globalShortcut.held.get('CmdOrCtrl+K')();
  assert.deepEqual(ran, ['nav.spotlight']);
  assert.deepEqual(store.loadConfig().userShortcuts, { 'nav.spotlight:global': true });

  // Changing the in-app key automatically moves the inherited global shortcut.
  const moved = service.set({ id: 'nav.spotlight', accelerator: 'Mod+Shift+O' });
  assert.equal(moved.success, true);
  assert.equal(globalShortcut.held.has('CmdOrCtrl+K'), false);
  assert.equal(globalShortcut.held.has('CmdOrCtrl+Shift+O'), true);
  assert.deepEqual(moved.globals['nav.spotlight'], { enabled: true, custom: false, accelerator: 'Mod+Shift+O' });

  // Customizing the global shortcut keeps in-app intact and checks conflicts against other actions.
  const clash = service.setGlobal({ id: 'nav.spotlight', enabled: true, accelerator: 'Mod+Shift+N' });
  assert.equal(clash.success, false);
  assert.equal(clash.conflict.id, 'general.newTask');
  const custom = service.setGlobal({ id: 'nav.spotlight', enabled: true, accelerator: 'Mod+Alt+Space' });
  assert.equal(custom.success, true);
  assert.deepEqual(custom.globals['nav.spotlight'], { enabled: true, custom: true, accelerator: 'Mod+Alt+Space' });
  assert.equal(globalShortcut.held.has('CmdOrCtrl+Alt+Space'), true);
  assert.equal(globalShortcut.held.has('CmdOrCtrl+Shift+O'), false);

  // Setting the custom global key back to the in-app key simplifies back to same-key.
  const same = service.setGlobal({ id: 'nav.spotlight', enabled: true, accelerator: 'Mod+Shift+O' });
  assert.equal(same.globals['nav.spotlight'].custom, false);
  assert.equal(store.loadConfig().userShortcuts['nav.spotlight:global'], true);

  // Pausing global shortcuts releases all OS hotkeys while keeping config intact.
  const paused = service.setGlobalPaused(true);
  assert.equal(paused.globalPaused, true);
  assert.equal(globalShortcut.held.size, 0);
  assert.equal(paused.globalStatus['nav.spotlight'], 'paused');
  const resumed = service.setGlobalPaused(false);
  assert.equal(resumed.globalPaused, false);
  assert.equal(globalShortcut.held.has('CmdOrCtrl+Shift+O'), true);

  // Resetting the action restores its default in-app key and turns global off.
  const reset = service.reset({ id: 'nav.spotlight' });
  assert.equal(reset.bindings['nav.spotlight'], 'Mod+K');
  assert.equal(reset.globals['nav.spotlight'].enabled, false);
  assert.equal(globalShortcut.held.has('CmdOrCtrl+K'), false);
});

test('keys held elsewhere or blocked on Wayland are reported, recording frees keys, and tests never take any', () => {
  const taken = setup({ foreign: ['CmdOrCtrl+Shift+K'] });
  assert.equal(taken.service.state().globalStatus['kip.toggle'], 'taken');
  taken.service.setGlobal({ id: 'study.pomodoro', enabled: true, accelerator: 'Mod+Alt+Shift+X' });
  assert.equal(taken.service.state().globalStatus['study.pomodoro'], 'taken', 'a throwing registration counts as taken');

  const wayland = setup({ foreign: ['CmdOrCtrl+K'], platform: 'linux', env: { XDG_SESSION_TYPE: 'wayland' } });
  wayland.service.setGlobal({ id: 'nav.spotlight', enabled: true });
  assert.equal(wayland.service.state().globalStatus['nav.spotlight'], 'wayland');

  const { service, globalShortcut } = setup();
  service.setRecording(true);
  assert.equal(globalShortcut.held.size, 0);
  service.setGlobal({ id: 'nav.spotlight', enabled: true, accelerator: 'Mod+Alt+J' });
  assert.equal(globalShortcut.held.size, 0, 'nothing is re-registered mid-recording');
  service.setRecording(false);
  assert.equal(globalShortcut.held.has('CmdOrCtrl+Alt+J'), true);

  const quiet = setup({ env: { POLYKIT_E2E: '1' } });
  assert.equal(quiet.globalShortcut.held.size, 0);
  assert.equal(quiet.service.state().globalStatus['kip.toggle'], 'disabled');
});

test('conflicts name the other action, replace moves the keys, and reset restores defaults', () => {
  const { service, store } = setup();
  const clash = service.set({ id: 'general.sync', accelerator: 'Mod+K' });
  assert.equal(clash.success, false);
  assert.deepEqual(clash.conflict, { id: 'nav.spotlight', label: 'Spotlight search', target: 'app' });
  assert.deepEqual(store.loadConfig().userShortcuts, {});

  const replaced = service.set({ id: 'general.sync', accelerator: 'Mod+K', replace: true });
  assert.equal(replaced.bindings['general.sync'], 'Mod+K');
  assert.equal(replaced.bindings['nav.spotlight'], '');

  const blocked = service.reset({ id: 'nav.spotlight' });
  assert.equal(blocked.conflict.id, 'general.sync');
  service.reset({ id: 'general.sync' });
  assert.equal(service.reset({ id: 'nav.spotlight' }).bindings['nav.spotlight'], 'Mod+K');
  assert.deepEqual(store.loadConfig().userShortcuts, {});

  service.set({ id: 'kip.tuck', accelerator: '' });
  service.set({ id: 'nav.sidebar', accelerator: 'Mod+Shift+B' });
  assert.deepEqual(service.reset({}).overrides, {});
});

test('shortcut IPC is for the main window only and rejects bad requests', () => {
  const { service, globalShortcut } = setup();
  const handlers = {};
  const sender = {};
  ipc.register({ ipcMain: { handle: (c, fn) => { handlers[c] = fn; } }, shortcutService: service, getMainWindow: () => ({ webContents: sender }) });
  const main = { sender };
  assert.equal(handlers['shortcuts:set']({ sender: {} }, { id: 'nav.sidebar', accelerator: '' }).success, false);
  assert.equal(handlers['shortcuts:setGlobal']({ sender: {} }, { id: 'nav.spotlight', enabled: true }).success, false);
  assert.equal(handlers['shortcuts:setGlobalPaused']({ sender: {} }, true).success, false);
  for (const bad of [null, { id: 'nope', accelerator: 'Mod+J' }, { id: 'nav.sidebar', accelerator: 5 }, { id: 'nav.sidebar', accelerator: 'Mod+C' }, { id: 'nav.sidebar', accelerator: 'J' }]) {
    assert.equal(handlers['shortcuts:set'](main, bad).success, false, JSON.stringify(bad));
  }
  for (const bad of [null, { id: 'nav.sidebar', enabled: true }, { id: 'nav.spotlight', enabled: 'yes' }, { id: 'nav.spotlight', enabled: true, accelerator: 9 }]) {
    assert.equal(handlers['shortcuts:setGlobal'](main, bad).success, false, JSON.stringify(bad));
  }
  assert.equal(handlers['shortcuts:setGlobalPaused'](main, 'yes').success, false);
  assert.equal(handlers['shortcuts:setGlobalPaused'](main, true).globalPaused, true);
  assert.equal(handlers['shortcuts:setGlobalPaused'](main, false).globalPaused, false);

  handlers['shortcuts:setRecording'](main, true);
  assert.equal(globalShortcut.held.size, 0);
  assert.equal(handlers['shortcuts:get'](main).success, true);
  assert.equal(globalShortcut.held.size, 3, 'a reloaded window never leaves the keys released');
});

test('the macOS menu follows the user’s bindings, includes pause toggle, and quitting releases global keys', () => {
  const { service } = setup();
  service.set({ id: 'view.tasks', accelerator: 'Mod+Shift+T' });
  service.set({ id: 'view.calendar', accelerator: '' });
  const menu = topbar.buildApplicationMenuTemplate({}, service.bindings()).flatMap((m) => m.submenu);
  const item = (label) => menu.find((i) => i.label === label);
  assert.equal(item('Tasks').accelerator, 'CmdOrCtrl+Shift+T');
  assert.equal('accelerator' in item('Calendar'), false);
  const trayMenu = topbar.buildTopbarMenuTemplate(null, { isGlobalShortcutsPaused: () => true });
  const pauseItem = trayMenu.find((i) => i.label === 'Pause Global Shortcuts');
  assert.equal(pauseItem.type, 'checkbox');
  assert.equal(pauseItem.checked, true);
  const mainSrc = fs.readFileSync(path.resolve(__dirname, '../../src/main/main.js'), 'utf8');
  assert.match(mainSrc, /app\.on\('will-quit', \(\w*\) => \{[\s\S]{0,120}?shortcutService\.dispose\(\);/);
});
