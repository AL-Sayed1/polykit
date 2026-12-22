'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const shortcuts = require('../../src/shared/shortcuts');
const views = require('../../src/shared/views');

const ev = (props) => ({ key: '', code: '', ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...props });

test('accelerators are canonical per platform and survive a round trip', () => {
  assert.equal(shortcuts.normalize('shift+mod+k', 'win32'), 'Mod+Shift+K');
  assert.equal(shortcuts.normalize('Ctrl+K', 'win32'), 'Mod+K');
  assert.equal(shortcuts.normalize('Ctrl+Mod+K', 'darwin'), 'Mod+Ctrl+K');
  assert.equal(shortcuts.normalize('Super+K', 'darwin'), 'Mod+K');
  for (const bad of ['', 'Mod', 'Mod+K+J', 'Mod+Banana', null, 'x'.repeat(50)]) assert.equal(shortcuts.normalize(bad, 'win32'), '');
  for (const action of shortcuts.ACTIONS) {
    for (const platform of ['win32', 'darwin']) {
      const accel = shortcuts.resolveBindings({}, platform)[action.id];
      assert.equal(shortcuts.normalize(accel, platform), accel);
    }
  }
});

test('labels are native on each platform and never name both', () => {
  assert.equal(shortcuts.format('Mod+Alt+Shift+K', 'win32'), 'Ctrl+Alt+Shift+K');
  assert.equal(shortcuts.format('Mod+Alt+Shift+K', 'darwin'), '⌥⇧⌘K');
  assert.equal(shortcuts.format('Mod+Ctrl+Up', 'darwin'), '⌃⌘↑');
  assert.equal(shortcuts.format('Super+K', 'win32'), 'Win+K');
  assert.equal(shortcuts.format('Mod+=', 'win32'), 'Ctrl++');
  assert.equal(shortcuts.format('Mod++', 'darwin'), '⌘+');
  assert.equal(shortcuts.format('', 'win32'), '');
  for (const action of shortcuts.ACTIONS) {
    const win = shortcuts.format(action.defaults.win, 'win32');
    const mac = shortcuts.format(action.defaults.mac, 'darwin');
    assert.ok(!/[⌘⌥⌃⇧]/.test(win), win);
    assert.ok(!/Ctrl|Alt|Shift|Win/.test(mac), mac);
  }
  assert.equal(shortcuts.toElectron('Mod+Shift+K', 'win32'), 'CmdOrCtrl+Shift+K');
  assert.equal(shortcuts.toElectron('Ctrl+Alt+Escape', 'darwin'), 'Control+Alt+Esc');
});

test('key events map to accelerators whatever the layout or modifier does to the character', () => {
  const on = (platform, props) => shortcuts.eventToAccelerator(ev(props), platform);
  assert.equal(on('win32', { key: 'K', code: 'KeyK', ctrlKey: true, shiftKey: true }), 'Mod+Shift+K');
  assert.equal(on('darwin', { key: '˚', code: 'KeyK', metaKey: true, altKey: true }), 'Mod+Alt+K', 'Option changes the character');
  assert.equal(on('win32', { key: 'a', code: 'KeyQ', ctrlKey: true }), 'Mod+A', 'letters follow the layout');
  assert.equal(on('win32', { key: '!', code: 'Digit1', ctrlKey: true, shiftKey: true }), 'Mod+Shift+1');
  assert.equal(on('win32', { key: '{', code: 'BracketLeft', ctrlKey: true, shiftKey: true }), 'Mod+Shift+[');
  assert.equal(on('win32', { key: '+', code: 'NumpadAdd', ctrlKey: true }), 'Mod+=');
  assert.equal(on('win32', { key: 'k', ctrlKey: true }), 'Mod+K', 'synthetic events carry no code');
  assert.equal(on('win32', { key: 'Control', code: 'ControlLeft', ctrlKey: true }), '', 'a modifier alone is not a shortcut');
  assert.equal(on('win32', { key: '@', code: 'Digit2', ctrlKey: true, altKey: true, getModifierState: () => true }), '', 'AltGr is typing');
  assert.equal(on('darwin', { key: 'k', code: 'KeyK', ctrlKey: true }), 'Ctrl+K', 'Control is not Command on macOS');
  assert.equal(shortcuts.matchesEvent(ev({ key: 'k', code: 'KeyK', ctrlKey: true }), 'Mod+K', 'darwin'), false);
});

test('text editing and system combinations cannot be bound, and typing keys need a modifier', () => {
  const ok = (accel, platform = 'win32') => shortcuts.validate(accel, platform).ok;
  for (const accel of ['Mod+C', 'Mod+V', 'Mod+Z', 'Mod+Shift+Z', 'Mod+A', 'Mod+Left', 'Alt+Right', 'Alt+F4', 'Super+L']) assert.equal(ok(accel), false, accel);
  for (const accel of ['Mod+Q', 'Mod+W', 'Mod+H', 'Mod+Tab', 'Mod+Space', 'Alt+Up']) assert.equal(ok(accel, 'darwin'), false, accel);
  assert.equal(ok('K'), false);
  assert.equal(ok('Shift+K'), false);
  assert.equal(ok('F9'), true);
  assert.equal(ok('Mod+Shift+Y'), true);
  for (const action of shortcuts.ACTIONS) {
    for (const [platform, key] of [['win32', 'win'], ['darwin', 'mac']]) {
      if (action.defaults[key]) assert.ok(ok(action.defaults[key], platform), `${action.id} default on ${platform}`);
    }
  }
});

test('defaults are unique, and views keep their accelerators', () => {
  for (const platform of ['win32', 'darwin']) {
    const bound = Object.values(shortcuts.resolveBindings({}, platform)).filter(Boolean);
    assert.equal(new Set(bound).size, bound.length, platform);
  }
  for (const view of views.VIEWS) {
    assert.equal(shortcuts.toElectron(shortcuts.getAction(`view.${view.id}`).defaults.win, 'win32') || undefined, view.accelerator);
  }
});

test('Mod+1–9 open the sidebar page in that place, not a fixed view', () => {
  assert.equal(shortcuts.PAGE_KEY_COUNT, 9);
  const bindings = shortcuts.resolveBindings({}, 'win32');
  for (let n = 1; n <= shortcuts.PAGE_KEY_COUNT; n++) {
    const id = shortcuts.pageActionId(n);
    assert.equal(id, `nav.page${n}`);
    assert.ok(shortcuts.getAction(id), id);
    assert.equal(bindings[id], `Mod+${n}`, id);
  }
  // The workspace views give their old number keys up to the sidebar positions.
  for (const id of ['tasks', 'calendar', 'moodle', 'study', 'ide']) assert.equal(bindings[`view.${id}`] || '', '', id);
  assert.equal(bindings['view.settings'], 'Mod+,');
});

test('overrides resolve over defaults, take keys from them, and reset when removed', () => {
  const bindings = shortcuts.resolveBindings({ 'nav.spotlight': 'Mod+Shift+P', 'kip.toggle': '' }, 'win32');
  assert.equal(bindings['nav.spotlight'], 'Mod+Shift+P');
  assert.equal(bindings['study.pomodoro'], '', 'a default gives way to the user’s use of the same keys');
  assert.equal(bindings['kip.toggle'], '');
  assert.equal(shortcuts.resolveBindings({}, 'win32')['study.pomodoro'], 'Mod+Shift+P');
  assert.equal(shortcuts.findConflict(bindings, 'general.sync', 'Ctrl+Shift+P', 'win32').id, 'nav.spotlight');
  assert.equal(shortcuts.findConflict(bindings, 'nav.spotlight', 'Mod+Shift+P', 'win32'), null);
  assert.deepEqual(shortcuts.sanitizeOverrides({ 'nav.spotlight': 'nonsense', nope: 'Mod+J', 'kip.tuck': '', 'kip.menu': 7 }, 'win32'), { 'kip.tuck': '' });
  assert.deepEqual(shortcuts.sanitizeOverrides('junk', 'win32'), {});
});

test('global-capable actions merge with in-app shortcuts, migrate legacy global.* ids, and detect cross-app clashes', () => {
  assert.equal(shortcuts.ACTIONS.some((a) => a.id.startsWith('global.')), false, 'duplicate global.* rows are merged');
  for (const id of ['nav.spotlight', 'study.pomodoro', 'notebook.quickCapture', 'general.newTask']) {
    assert.equal(shortcuts.getAction(id).globalCapable, true, id);
  }

  // Legacy global.* entries migrate automatically on read (same key -> true, custom -> accelerator).
  const migrated = shortcuts.sanitizeOverrides({ 'global.spotlight': 'Mod+K', 'global.quickTask': 'Mod+Alt+N' }, 'win32');
  assert.deepEqual(migrated, { 'nav.spotlight:global': true, 'general.newTask:global': 'Mod+Alt+N' });

  // Global enabled with true follows the in-app binding and never conflicts with itself.
  const bindings = shortcuts.resolveBindings({ 'nav.spotlight:global': true, 'general.newTask:global': 'Mod+Alt+N' }, 'win32');
  const globals = shortcuts.resolveGlobalBindings({ 'nav.spotlight:global': true, 'general.newTask:global': 'Mod+Alt+N' }, 'win32', bindings);
  assert.deepEqual(globals['nav.spotlight'], { enabled: true, custom: false, accelerator: 'Mod+K' });
  assert.deepEqual(globals['general.newTask'], { enabled: true, custom: true, accelerator: 'Mod+Alt+N' });
  assert.equal(shortcuts.findConflict(bindings, 'nav.spotlight', 'Mod+K', 'win32', globals), null);
  assert.deepEqual(
    { id: shortcuts.findConflict(bindings, 'general.sync', 'Mod+Alt+N', 'win32', globals)?.id, target: shortcuts.findConflict(bindings, 'general.sync', 'Mod+Alt+N', 'win32', globals)?.target },
    { id: 'general.newTask', target: 'global' },
  );

  // OS-aware Super label on Linux vs Win on Windows.
  assert.equal(shortcuts.format('Super+K', 'linux'), 'Super+K');
  assert.equal(shortcuts.format('Super+K', 'win32'), 'Win+K');

  // Common-app clash advisory and non-colliding alternative suggestion.
  assert.ok(shortcuts.commonAppConflict('Mod+K', 'darwin').length > 0);
  assert.equal(shortcuts.commonAppConflict('Mod+Alt+K', 'darwin'), '');
  const used = [...Object.values(bindings), ...Object.values(globals).map((g) => g.accelerator)].filter(Boolean);
  const alt = shortcuts.suggestGlobalAlternative('Mod+K', used, 'darwin');
  assert.ok(alt && !used.includes(alt), `expected free alternative, got ${alt}`);
  assert.equal(shortcuts.commonAppConflict(alt, 'darwin'), '');
});

test('a shortcut limited to one page shares its keys with another page only', () => {
  const tabs = (id) => ({ id, name: id, shortcuts: [{ name: 'first-tab', label: 'First tab', keys: 'Alt+1', when: id }] });
  try {
    assert.deepEqual(shortcuts.setAddonActions([tabs('moodle'), tabs('canvas'), { id: 'late', name: 'late', shortcuts: [{ name: 'anywhere', label: 'Anywhere', keys: 'Alt+1' }] }]), []);
    const bindings = shortcuts.resolveBindings({}, 'win32');
    assert.equal(bindings['addon.moodle.first-tab'], 'Alt+1');
    assert.equal(bindings['addon.canvas.first-tab'], 'Alt+1');
    // A shortcut that works everywhere would be live on both pages, so it gets no keys.
    assert.equal(bindings['addon.late.anywhere'], '');
    assert.equal(shortcuts.findConflict(bindings, 'addon.moodle.first-tab', 'Alt+1', 'win32'), null);
    assert.ok(shortcuts.findConflict(bindings, 'addon.late.anywhere', 'Alt+1', 'win32'));
  } finally {
    shortcuts.setAddonActions([]);
  }
});

test('core registers no coursework keys, and "when" is checked in the manifest', () => {
  const { normalizeManifest } = require('../../src/services/addonPackage');
  assert.deepEqual(shortcuts.ACTIONS.filter((a) => /moodle|canvas|coursework|sub-tab/i.test(`${a.id} ${a.label}`)).map((a) => a.id), []);
  const manifest = (shortcut) => ({ id: 'lms', name: 'LMS', version: '1.0.0', polykit: '>=4.1.0', shortcuts: [{ name: 'tab', label: 'Tab', ...shortcut }] });
  assert.equal(normalizeManifest(manifest({ when: 'lms' })).shortcuts[0].when, 'lms');
  assert.throws(() => normalizeManifest(manifest({ when: 'Not A Page' })), /when is the id/);
  assert.throws(() => normalizeManifest(manifest({ when: 'lms', view: 'lms' })), /when is the id/);
});
