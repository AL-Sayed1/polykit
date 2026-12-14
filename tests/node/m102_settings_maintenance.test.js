'use strict';

// Settings added with the overhaul: "Restore defaults", switching addons off, and the startup options.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createConfigStore } = require('../../src/services/configStore');
const { resetPartial } = require('../../src/main/ipc/settings');
const { AT_LOGIN_FLAG, ADDONS_OFF_FLAG, relaunchArgs, shouldStartHidden } = require('../../src/main/startup');
const { resolveAutostartTarget } = require('../../src/services/osIntegration');
const { createAddonHost, listAddonMcpModules } = require('../../src/main/addonHost');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-maint-'));

test('a full reset puts options back and leaves sign-ins, addons, MCP and folders alone', () => {
  const dir = tmp();
  const store = createConfigStore({ dataDir: dir, safeStorage: null });
  store.saveConfig({
    theme: 'light', autostart: true, start_view: 'tasks', start_hidden: true, pdf_credit: false,
    moodle: { token: 'synthetic-token' },
    mcp: { port: 9001 },
    addons: { demo: { settings: { a: 1 } } },
    notifier: { interval_minutes: 90, addon_categories: { 'demo:x': false } },
    study: { daily_new_limit: 3, default_deck_ids: ['d1'], fsrs: { request_retention: 0.8 } },
    userShortcuts: { spotlight: '' },
  });
  const before = store.loadConfig();
  const saved = store.saveConfig(resetPartial('all', store.getDefaultConfig()));
  const defaults = createConfigStore({ dataDir: tmp(), safeStorage: null }).saveConfig({}); // as written back, so normalized
  // Saving sorts the alert hours, so compare them as a set.
  for (const cfg of [saved, defaults]) cfg.notifier.thresholds_hours.sort((a, b) => a - b);
  for (const key of ['theme', 'autostart', 'start_view', 'start_hidden', 'pdf_credit', 'study', 'notifier', 'pomodoro']) {
    assert.deepEqual(saved[key], defaults[key], key);
  }
  assert.deepEqual(saved.userShortcuts, {});
  assert.equal(saved.moodle.token, 'synthetic-token');
  assert.equal(saved.mcp.port, 9001);
  assert.deepEqual(saved.addons, before.addons);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a section reset touches that section only, and an unknown one is refused', () => {
  const defaults = createConfigStore({ dataDir: tmp(), safeStorage: null }).getDefaultConfig();
  assert.deepEqual(Object.keys(resetPartial('appearance', defaults)), ['theme']);
  assert.deepEqual(Object.keys(resetPartial('study', defaults)), ['study']);
  for (const scope of ['', 'moodle', 'constructor', '__proto__']) assert.equal(resetPartial(scope, defaults), null, scope);
});

test('PolyKit starts hidden only for a login start that was asked to, and never loses its way back', () => {
  const config = { start_hidden: true, autostart: true, close_to_tray: true };
  const at = { config, argv: ['app', AT_LOGIN_FLAG], env: {}, platform: 'win32' };
  assert.equal(shouldStartHidden(at), true);
  assert.equal(shouldStartHidden({ ...at, argv: ['app'] }), false, 'opened by hand');
  assert.equal(shouldStartHidden({ ...at, argv: ['app'], platform: 'darwin', loginItem: { wasOpenedAtLogin: true } }), true);
  assert.equal(shouldStartHidden({ ...at, platform: 'linux' }), false);
  assert.equal(shouldStartHidden({ ...at, env: { POLYKIT_E2E: '1' } }), false);
  for (const off of ['start_hidden', 'autostart', 'close_to_tray']) {
    assert.equal(shouldStartHidden({ ...at, config: { ...config, [off]: false } }), false, off);
  }
});

test('login start is marked on the command line, and a restart drops the mark', () => {
  assert.ok(resolveAutostartTarget({ platform: 'win32', execPath: 'PolyKit.exe', isPackaged: true }).args.includes(AT_LOGIN_FLAG));
  const mac = resolveAutostartTarget({ platform: 'darwin', execPath: '/Applications/PolyKit.app/Contents/MacOS/PolyKit', isPackaged: true });
  assert.deepEqual(mac.programArguments.slice(-2), ['--args', AT_LOGIN_FLAG]);
  const argv = ['app', '.', AT_LOGIN_FLAG, ADDONS_OFF_FLAG];
  assert.deepEqual(relaunchArgs(argv), ['.']);
  assert.deepEqual(relaunchArgs(argv, { addonsOff: true }), ['.', ADDONS_OFF_FLAG]);
});

test('an addon switched off stays installed but is not loaded after a restart', () => {
  const dir = tmp();
  const folder = path.join(dir, 'addons', 'demo');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'addon.json'), JSON.stringify({
    id: 'demo', name: 'Demo', version: '1.0.0', description: 'Synthetic', polykit: '>=3.0.0', mcp: 'mcp.js',
  }));
  const start = () => {
    const host = createAddonHost({ store: createConfigStore({ dataDir: dir, safeStorage: null }), appVersion: '3.0.2', env: {}, log: () => {} });
    host.loadAll();
    return host;
  };
  const first = start();
  assert.equal(first.list()[0].status, 'active');
  assert.equal(first.setEnabled('missing', false).success, false);
  const after = first.setEnabled('demo', false).addons[0];
  assert.deepEqual([after.enabled, after.pendingToggle, after.status], [false, true, 'active']);
  const second = start();
  assert.deepEqual([second.list()[0].status, second.list()[0].pendingToggle], ['off', false]);
  assert.deepEqual(listAddonMcpModules(dir, { appVersion: '3.0.2', env: {} }), []);
  second.setEnabled('demo', true);
  assert.equal(start().list()[0].status, 'active');
  assert.equal(listAddonMcpModules(dir, { appVersion: '3.0.2', env: {} }).length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});
