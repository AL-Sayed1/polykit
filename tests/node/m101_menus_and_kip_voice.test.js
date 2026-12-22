'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const topbar = require('../../src/main/topbar');
const { createTray } = require('../../src/main/tray');
const views = require('../../src/shared/views');
const companion = require('../../src/renderer/deskCompanion');
const { MESSAGE_BANK } = require('../../src/renderer/kip/data');

const ROOT = path.join(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const flat = (tpl) => tpl.flatMap((i) => [i, ...(i.submenu ? flat(i.submenu) : [])]);
const byLabel = (tpl, label) => flat(tpl).find((i) => i.label === label);

function withPlatform(platform, fn) {
  const original = Object.getOwnPropertyDescriptor(process, 'platform');
  Object.defineProperty(process, 'platform', { value: platform, configurable: true });
  try {
    return fn();
  } finally {
    Object.defineProperty(process, 'platform', original);
  }
}

test('the macOS application menu carries the Study, Kip and Help menus', () => {
  withPlatform('darwin', () => {
    const calls = [];
    const tpl = topbar.buildApplicationMenuTemplate({
      runShortcut: (id) => calls.push(id),
      checkUpdates: () => calls.push('updates'),
      openExternalLink: (url) => calls.push(url),
    });
    assert.deepEqual(tpl.map((m) => m.label), ['PolyKit', 'File', 'Edit', 'View', 'Study', 'Kip', 'Window', 'Help']);
    assert.equal(tpl.at(-1).role, 'help');
    const expected = {
      'New Task': 'general.newTask',
      'Capture to Journal': 'notebook.quickCapture',
      'Spotlight Search…': 'nav.spotlight',
      'Toggle Sidebar': 'nav.sidebar',
      'Light or Dark Theme': 'general.theme',
      'Daily Review': 'study.dailyReview',
      'Study Full Screen': 'study.fullscreen',
      'Show Previous Tab': 'nav.prevTab',
      'Show Next Tab': 'nav.nextTab',
    };
    for (const [label, id] of Object.entries(expected)) {
      calls.length = 0;
      byLabel(tpl, label).click();
      assert.deepEqual(calls, [id], label);
    }
    assert.equal(byLabel(tpl, 'New Task').accelerator, 'CmdOrCtrl+Shift+N');
    // A text field keeps these keys, so the menu must not claim them.
    assert.equal(byLabel(tpl, 'Show Next Tab').accelerator, undefined);
    calls.length = 0;
    byLabel(tpl, 'Check for Updates…').click();
    byLabel(tpl, 'Report an Issue').click();
    assert.equal(calls[0], 'updates');
    assert.match(calls[1], /^https:\/\/github\.com\/.+\/issues$/);
  });
});

test('the menu bar menu goes to every page, shows keys without registering them, and counts what is waiting', () => {
  const went = [];
  const tpl = topbar.buildTopbarMenuTemplate({ openTasks: 3, dueCards: 1 }, { navigate: (v) => went.push(v) });
  assert.equal(tpl[0].label, '3 tasks open · 1 card due');
  assert.equal(tpl[0].enabled, false);
  byLabel(tpl, 'Go To').submenu.forEach((i) => i.click());
  assert.deepEqual(went, views.VIEWS.map((v) => v.id).filter((id) => id !== 'dashboard' && id !== 'settings'));
  for (const item of flat(tpl).filter((i) => i.accelerator)) assert.equal(item.registerAccelerator, false, item.label);
  assert.equal(topbar.formatStatusLine({ openTasks: 0, dueCards: -2 }), '');
  assert.equal(topbar.formatStatusLine({ openTasks: '4', dueCards: 1.5 }), '');
  assert.equal(topbar.formatStatusLine(null), '');
});

test('the Windows tray has the same menu, and its Quit marks quitting before it quits', () => {
  withPlatform('win32', () => {
    const order = [];
    let menu = null;
    const env = process.env.POLYKIT_SMOKE_MODE;
    delete process.env.POLYKIT_SMOKE_MODE;
    try {
      const tray = createTray({
        app: { quit: () => order.push('quit') },
        Tray: class {
          setContextMenu(m) { menu = m; }
        },
        Menu: { buildFromTemplate: (t) => t },
        nativeImage: { createFromPath: () => ({}) },
        rootDir: ROOT,
        focusMainWindow: () => {},
        handleTopbarAction: (a) => order.push(a),
        markQuitting: () => order.push('marked'),
      });
      tray.ensureWindowsTray();
    } finally {
      if (env !== undefined) process.env.POLYKIT_SMOKE_MODE = env;
    }
    const labels = (t) => flat(t).map((i) => i.label).filter(Boolean);
    assert.deepEqual(labels(menu), labels(topbar.buildTopbarMenuTemplate(null, {})));
    byLabel(menu, 'Quit PolyKit').click();
    assert.deepEqual(order, ['marked', 'quit']);
  });
});

test('Kip has over a hundred new lines, with no dashes or one platform\'s key names', () => {
  const all = Object.values(MESSAGE_BANK).flat();
  assert.ok(all.length >= 338 + 100, `only ${all.length} lines`);
  assert.equal(new Set(all).size, all.length, 'no line is written twice');
  for (const line of all) assert.doesNotMatch(line, /[\u2014\u2013]/, line);
  // The older sticky notes name keys per platform; no new line types one out.
  const source = read('src/renderer/kip/data.js');
  const added = source.slice(source.indexOf('const MORE_LINES'), source.indexOf('Object.entries(MORE_LINES)'));
  assert.ok(added.length > 1000);
  assert.doesNotMatch(added, /Ctrl\+|⌘|[\u2014\u2013]/);
});

test('every line of a context pool gets its turn, and the new situations have their own', () => {
  const base = { hr: 11, dayName: 'Tuesday' };
  assert.deepEqual(companion.buildContextMessages(base), companion.buildContextMessages({ ...base, lineSeed: 0 }));
  const heard = new Set();
  for (let lineSeed = 0; lineSeed < MESSAGE_BANK.chill.length; lineSeed += 1) {
    for (const line of companion.buildContextMessages({ ...base, lineSeed })) heard.add(line);
  }
  for (const line of MESSAGE_BANK.chill) assert.ok(heard.has(line), line);

  const says = (ctx, pool) => companion.buildContextMessages(ctx).some((m) => m === pool[0].replace('{completedToday}', '2').replace('{completedPlural}', 's'));
  assert.ok(says({ ...base, dayName: 'Monday' }, MESSAGE_BANK.monday));
  assert.ok(says({ ...base, dayName: 'Friday' }, MESSAGE_BANK.friday));
  assert.ok(says({ ...base, completedTasks: 2 }, MESSAGE_BANK.tasksMomentum));
  assert.ok(!says({ ...base, completedTasks: 2, allTasksDone: true }, MESSAGE_BANK.tasksMomentum));
});

test('the Kip card shows one pill and a speech bubble that can wrap at any size', () => {
  const html = read('src/renderer/index.html');
  assert.match(html, /id="dash-companion-level-pill"/);
  assert.doesNotMatch(html, /dash-companion-(vibe|mood)-pill/);
  // A plain chat bubble: no mood colour and no hover hint.
  assert.doesNotMatch(html, /id="dash-companion-speech"[^>]*(data-tone|title)=/);
  assert.match(html, /id="dash-companion-speech-text"/);
  const css = read('src/renderer/styles/14-today-companion.css');
  const bubble = css.slice(css.indexOf('.companion-speech-bubble {'), css.indexOf('.companion-xp-wrap {'));
  assert.match(bubble, /min-width: 0/);
  assert.match(bubble, /overflow-wrap: anywhere/);
  assert.match(bubble, /@container kip-pane/);
  assert.doesNotMatch(bubble, /line-clamp|[^-]height: \d+px|text-overflow/);
});
