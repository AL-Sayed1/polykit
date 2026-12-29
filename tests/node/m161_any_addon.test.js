// Addons PolyKit was not made for: a club's sign-in, a sound page, a whiteboard, and two strangers who chose the same names.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const SKILL = path.join(ROOT, 'ai-skill/skills/polykit-addon/scripts');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m161-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/** A window with the addon parts of the app and the addons given as { id: init }. */
async function appWith(addons) {
  const { createDocument } = require(path.join(SKILL, 'lib/dom.js'));
  const { standIns } = require(path.join(SKILL, 'lib/browser.js'));
  const { Event } = require(path.join(SKILL, 'lib/dom.js'));
  const document = createDocument();
  document.body.innerHTML = '<div id="addon-views-slot"></div><div id="sidebar-pages"></div><div id="pk-bento-parking"></div>';
  const listed = Object.keys(addons).map((id) => ({ id, name: id, version: '1.0.0', scripts: [], styles: ['polykit-addon://x/a.css'], shortcuts: [] }));
  const win = {
    ...standIns(document, Event, () => {}),
    document,
    console: { log() {}, warn() {}, error() {}, info() {} },
    setTimeout, clearTimeout, setInterval, clearInterval, Promise, URL, Date, Math, JSON,
    addEventListener() {}, removeEventListener() {}, innerWidth: 1000, innerHeight: 700,
    localStorage: { getItem: () => null, setItem() {}, removeItem() {}, key: () => null, length: 0 },
    PolyKitProjectMeta: require('../../src/shared/projectMeta'),
    polykit: { addons: { rendererList: async () => ({ success: true, addons: listed }) } },
  };
  win.window = win;
  win.globalThis = win;
  vm.createContext(win);
  for (const file of ['src/shared/addonStorage.js', 'src/shared/courseworkSchema.js', 'src/renderer/core/viewRegistry.js', 'src/renderer/core/addonSlots.js', 'src/renderer/core/addonContent.js', 'src/renderer/core/addonEditor.js', 'src/renderer/core/addonSurfaces.js', 'src/renderer/core/menu.js', 'src/renderer/core/popover.js', 'src/renderer/core/places.js', 'src/renderer/core/addons.js']) {
    vm.runInContext(read(file), win, { filename: file });
  }
  const shown = [];
  const views = win.PolyKitViewRegistry.createViewRegistry([{ id: 'calendar', title: 'Calendar' }]);
  const cards = new Map();
  for (const [id, init] of Object.entries(addons)) win.PolyKitAddons.register(id, init);
  await win.PolyKitAddons.load({
    api: { toast() {}, switchView: (view) => shown.push(view), TODAY_WIDGETS: { get: (id) => cards.get(id), register: (def) => { cards.set(def.id, def); return def; } } },
    state: { secret: true },
    features: {},
    views,
  });
  return { win, views, document, shown, cards };
}

test('two addons that call their page the same both start, and each opens its own', async () => {
  const ran = [];
  const apis = {};
  const page = (id) => (api) => {
    apis[id] = api;
    api.views.add({ id: 'board', title: id, html: `<p>${id}</p>`, onShow: (...args) => ran.push([id, args.length]) });
  };
  const { win, views, document, shown } = await appWith({ chess: page('chess'), kanban: page('kanban') });
  assert.equal(document.getElementById('view-board').textContent, 'chess');
  assert.equal(document.getElementById('view-kanban-board').textContent, 'kanban');
  apis.chess.views.show('board');
  apis.kanban.views.show('board');
  assert.deepEqual(shown, ['board', 'kanban-board']);
  views.transition(null, 'kanban-board', { state: {} });
  assert.deepEqual(ran, [['kanban', 0]], 'PolyKit\'s own objects stay out of an addon\'s hooks');
  assert.equal(win.PolyKitAddonSlots.viewFor('kanban', 'calendar'), 'calendar', 'other pages keep their names');
});

test('an account is a course account only when it brings courses', async () => {
  const provider = (def) => (api) => api.accounts.register(def);
  const { win } = await appWith({
    club: provider({ id: 'club', label: 'Chess club' }),
    campus: provider({ id: 'campus', label: 'Campus', courses: true }),
    lms: (api) => { provider({ id: 'lms', label: 'LMS' })(api); api.coursework.registerProvider({ getData: () => [] }); },
  });
  assert.equal(win.PolyKitAddonSlots.accountProviders().length, 3, 'all three are in Settings');
  assert.deepEqual([...win.PolyKitAddonSlots.courseAccounts()].map((a) => a.id).sort(), ['campus', 'lms']);
});

test('a place PolyKit no longer has still takes a button, so the addon starts', async () => {
  const { win } = await appWith({ old: (api) => { api.surfaces.addAction({ surface: 'course.header.actions', id: 'x', label: 'X', run() {} }); api.surfaces.addAction({ surface: 'tasks.toolbar', id: 'y', label: 'Y', run() {} }); } });
  assert.equal(win.PolyKitAddonSlots.surfaceActions('tasks.toolbar').length, 1);
  assert.ok(!win.PolyKitAddonSlots.SURFACES.includes('course.header.actions'));
});

test('a small panel opens under a button or a box, one at a time', async () => {
  let api;
  let closed = 0;
  const { document } = await appWith({ sounds: (a) => { api = a; } });
  const button = document.createElement('button');
  document.body.append(button);
  const open = () => api.ui.popover({ anchor: button, label: 'Sounds', html: '<input class="vol">', onClose: () => { closed += 1; } });
  const panel = open();
  assert.ok(panel.root.querySelector('.vol') && panel.root.isConnected);
  assert.equal(open(), null, 'a second press closes it');
  assert.equal(closed, 1);
  const boxed = api.ui.popover({ anchor: { left: 10, top: 10, right: 40, bottom: 30 }, label: 'Meaning', html: '<p>word</p>' });
  assert.equal(boxed.root.style.top, '34px');
  assert.throws(() => api.ui.popover({ label: 'Nowhere' }), /needs an anchor/);
  assert.throws(() => api.ui.popover({ anchor: button }), /needs a label/);
  boxed.close();
  assert.equal(boxed.root.isConnected, false);
});

test('plain keys work on an addon\'s own page only', () => {
  const S = require('../../src/shared/shortcuts');
  assert.equal(S.validate('Space', 'win32').ok, false);
  assert.equal(S.validate('Space', 'win32', { when: 'player' }).ok, true);
  assert.equal(S.validate('Mod+Z', 'win32', { when: 'whiteboard' }).ok, true, 'undo on a page of its own');
  assert.equal(S.validate('Tab', 'win32', { when: 'player' }).ok, false, 'Tab moves around the page');
  try {
    S.setAddonActions([{ id: 'player', name: 'Player', shortcuts: [{ name: 'play', label: 'Play', keys: 'Space', when: 'player' }, { name: 'open', label: 'Open', keys: 'P' }] }]);
    const keys = S.resolveBindings({}, 'win32');
    assert.deepEqual([keys['addon.player.play'], keys['addon.player.open']], ['Space', ''], 'the keys an addon.json asks for follow the same rule');
  } finally {
    S.setAddonActions([]);
  }
});

test('a click on an addon\'s alert runs its own code and never leaves main', () => {
  const { DeadlineNotifier } = require('../../src/services/notifier');
  const sent = [];
  const n = new DeadlineNotifier({ config: { notifier: { enabled: true } } }, { statePath: path.join(TMP, 'notified.json'), notifyFn: (title, body, opts) => sent.push(opts) });
  let clicks = 0;
  n.sendFromAddon({ addonId: 'club', title: 'Your turn', body: '', onClick: () => { clicks += 1; } });
  sent[0].onClick();
  assert.equal(clicks, 1);
});

test('pkaddon check and test accept addons that draw, play sound, read a selection or use a form', async () => {
  const dir = path.join(TMP, 'studio');
  fs.mkdirSync(path.join(dir, 'app'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({
    id: 'studio', name: 'Studio', version: '1.0.0', description: 'Draws and plays.', author: 'Someone', polykit: '>=4.4.0', category: 'miscellaneous',
    renderer: { scripts: ['app/app.js'] }, shortcuts: [{ name: 'play', label: 'Play', keys: 'Space', when: 'studio' }],
  }));
  fs.writeFileSync(path.join(dir, 'app/app.js'), `'use strict';
PolyKitAddons.register('studio', (api) => {
  const page = api.views.add({ id: 'studio', title: 'Studio', layout: 'full', html: '<canvas></canvas><form><input name="title" value="Sketch"></form>' });
  const pen = page.querySelector('canvas').getContext('2d');
  pen.fillStyle = 'red';
  pen.fillRect(0, 0, 4, 4);
  if (pen.measureText('a').width > 10) throw new Error('too wide');
  const audio = new AudioContext();
  const gain = audio.createGain();
  gain.gain.setTargetAtTime(0.5, audio.currentTime, 0.1);
  audio.createOscillator().connect(gain).connect(audio.destination);
  const form = page.querySelector('form');
  if (form.elements.title.value !== 'Sketch' || new FormData(form).get('title') !== 'Sketch') throw new Error('form');
  if (getSelection().toString() || window.getSelection().rangeCount) throw new Error('selection');
  api.app.on('quit', () => audio.close());
  api.shortcuts.on('play', () => audio.resume());
  const top = api.topbar.addButton({ id: 'mix', label: 'Mixer', text: 'Mix', onClick: () => api.ui.popover({ anchor: top.element, label: 'Mixer', html: '<p class="studio-mix">Loud</p>' }) });
});
`);
  const { execFileSync } = require('child_process');
  const pk = (...args) => execFileSync(process.execPath, [path.join(SKILL, 'pkaddon.js'), ...args], { encoding: 'utf8' });
  assert.equal(JSON.parse(pk('check', dir, '--json')).ok, true);
  assert.match(pk('test', dir, '--smoke-only'), /without errors/);
  const { loadAddon } = require(path.join(SKILL, 'lib/harness.js'));
  const h = await loadAddon(dir, { quiet: true });
  h.app.topbarButtons[0].element.click();
  assert.equal(h.app.popover.root.querySelector('.studio-mix').textContent, 'Loud');
  assert.deepEqual(h.problems, []);
  await h.close();
});
