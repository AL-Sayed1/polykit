'use strict';

// api.preferences (src/main/preferences.js): the person's own choices, read and written for another computer.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createConfigStore } = require('../../src/services/configStore');
const { createShortcutService } = require('../../src/main/shortcutService');
const { createPreferences } = require('../../src/main/preferences');
const { NAMES, CONFIG, PAGE } = require('../../src/shared/preferences');

function computer(platform = 'win32') {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-prefs-'));
  const store = createConfigStore({ dataDir });
  const manager = { apply() {}, status: () => ({}), dispose() {} };
  const shortcuts = createShortcutService({ store, manager, platform });
  const sent = [];
  const make = () => createPreferences({ dataDir, store, shortcuts, sendToPage: (values) => sent.push(values) });
  return { dataDir, store, shortcuts, sent, make, prefs: make() };
}

test('every name is one place in the settings, and what belongs to one computer has none', () => {
  const { store } = computer();
  const usual = store.getDefaultConfig();
  for (const [name, steps] of Object.entries(CONFIG)) assert.notEqual(steps.reduce((v, s) => v?.[s], usual), undefined, name);
  const paths = Object.values(CONFIG).map((steps) => steps.join('.'));
  for (const kept of ['autostart', 'close_to_tray', 'auto_update', 'start_hidden', 'topbar.enabled', 'notifier.enabled', 'pomodoro.alert_volume']) assert.ok(!paths.includes(kept), kept);
  assert.ok(!paths.some((p) => /^(mcp|offline_vault|dashboard|addons)/.test(p)));
  assert.equal(new Set(NAMES).size, NAMES.length);
  assert.equal(new Set(Object.values(PAGE).map((p) => p.key)).size, Object.keys(PAGE).length);
});

test('a choice nobody changed is null, and writing null puts it back', () => {
  const { prefs, store } = computer();
  assert.ok(Object.values(prefs.read().values).every((v) => v === null || JSON.stringify(v) === '{}'));
  prefs.write({ 'timer.focus': 50, 'reminders.before_deadline': [72, 12], start_page: 'calendar', 'timer.start_focus': true });
  store.saveConfig({ autostart: true, pomodoro: { alert_volume: 10 } });
  const { values } = prefs.read();
  assert.equal(values['timer.focus'], 50);
  assert.deepEqual(values['reminders.before_deadline'], [12, 72]);
  assert.equal(values.start_page, 'calendar');
  prefs.write({ 'timer.focus': null, start_page: null });
  assert.equal(prefs.read().values['timer.focus'], null);
  assert.equal(store.loadConfig().pomodoro.alert_volume, 10);
  assert.equal(store.loadConfig().pomodoro.auto_start_focus, true);
  assert.equal(store.loadConfig().autostart, true);
  assert.throws(() => prefs.write({ autostart: true }), /no preference "autostart"/);
});

test('what is written for the page waits until the page has taken it, also over a restart', () => {
  const { prefs, make, sent } = computer();
  assert.equal(prefs.read().ready, false);
  prefs.write({ 'tasks.show': 'own', theme: { base: 'dark', look: 'demo:night' } });
  assert.equal(sent.length, 1);
  assert.equal(prefs.read().values['tasks.show'], 'own');
  const later = make();
  assert.deepEqual(later.read().values.theme, { base: 'dark', look: 'demo:night' });
  const waiting = later.fromPage({ values: { 'tasks.show': 'all', look: '', 'calendar.view': 'month', other: 'x' } });
  assert.deepEqual(waiting, { 'tasks.show': 'own', look: 'demo:night' });
  assert.equal(later.read().ready, true);
  assert.equal(later.read().values['tasks.show'], 'own');
  assert.equal(later.read().values['calendar.view'], null);
  later.write({ 'tasks.show': 'work' }); // something newer while the page takes the first
  assert.deepEqual(later.fromPage({ values: { 'tasks.show': 'own', look: 'demo:night' }, took: waiting }), { 'tasks.show': 'work' });
  assert.deepEqual(later.fromPage({ values: { 'tasks.show': 'work', look: 'demo:night' }, took: { 'tasks.show': 'work' } }), {});
  assert.deepEqual(make().read().values, later.read().values);
});

test('listeners hear of a real change only', () => {
  const { prefs, store } = computer();
  const cleanups = [];
  let heard = 0;
  prefs.apiFor(cleanups).onChange(() => { heard += 1; });
  prefs.changed();
  store.saveConfig({ autostart: true });
  prefs.changed();
  assert.equal(heard, 0);
  store.saveConfig({ study: { daily_new_limit: 5 } });
  prefs.changed();
  assert.equal(heard, 1);
  cleanups.forEach((off) => off());
  prefs.write({ 'timer.focus': 30 });
  assert.equal(heard, 1);
});

test('keys say whether they work on every system, and ones that cannot work here are left out', () => {
  // A Mac's settings, read on any system the tests run on.
  let own = {};
  const macKeys = createShortcutService({
    store: { loadConfig: () => ({ userShortcuts: own }), saveConfig: ({ userShortcuts }) => { own = userShortcuts; } },
    manager: { apply() {}, status: () => ({}) },
    platform: 'darwin',
  });
  const action = 'app.spotlight';
  const ids = require('../../src/shared/shortcuts').CORE_ACTIONS.filter((a) => !a.when).map((a) => a.id);
  const [a, b, c] = ids.includes(action) ? [action, ...ids.filter((i) => i !== action)] : ids;
  macKeys.bring({ [a]: 'Mod+Alt+Shift+K', [b]: 'Ctrl+K', [c]: '' });
  assert.deepEqual(macKeys.saved(), {
    [a]: { keys: 'Mod+Alt+Shift+K', everywhere: true },
    [b]: { keys: 'Ctrl+K', everywhere: false },
    [c]: { keys: '', everywhere: true },
  });
  const pc = computer('win32');
  pc.prefs.write({ shortcuts: { [a]: 'Mod+Alt+Shift+K', [b]: 'Mod+W' } });
  assert.deepEqual(Object.keys(pc.prefs.read().values.shortcuts), [a]);
  // Keys another of the person's shortcuts has here: the one that arrives gets them.
  pc.prefs.write({ shortcuts: { [c]: 'Mod+Alt+Shift+K' } });
  assert.equal(pc.shortcuts.bindings()[c], 'Mod+Alt+Shift+K');
  assert.equal(pc.shortcuts.bindings()[a], '');
  pc.prefs.write({ shortcuts: { [a]: null, [c]: null } });
  assert.deepEqual(pc.prefs.read().values.shortcuts, {});
});
