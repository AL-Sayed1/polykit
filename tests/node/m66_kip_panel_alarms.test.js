'use strict';

// Desktop Kip's panel, the persistent tuck, the petal ring against the screen edges, the colour picker lock,
// and the Pomodoro alarm presets. Fake windows, screen and AudioContext: nothing touches the desktop.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const ROOT = path.resolve(__dirname, '..', '..');
const kip = require('../../src/main/kipPet');
const Panel = require('../../src/main/kipPanel');
const Geo = require('../../src/main/kipGeometry');
const Poses = require('../../src/renderer/kipPet/poses');
const Synth = require('../../src/renderer/core/alarmSynth');

const WA = { x: 0, y: 0, width: 1920, height: 1040 };
const BODY = Geo.bodySize('normal');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

class FakeWebContents extends EventEmitter {
  constructor() { super(); this.sent = []; this.zoom = []; }
  send(channel, payload) { this.sent.push({ channel, payload }); }
  isDestroyed() { return false; }
  setWebRTCIPHandlingPolicy() {}
  setWindowOpenHandler() {}
  setZoomFactor(f) { this.zoom.push(f); }
}

function fakeWindows(wins) {
  return class FakeWindow extends EventEmitter {
    constructor(opts) {
      super();
      this.opts = opts;
      this.webContents = new FakeWebContents();
      this.bounds = { x: opts.x || 0, y: opts.y || 0, width: opts.width, height: opts.height };
      this.destroyed = false;
      this.ignoreCalls = [];
      this.shown = 0;
      wins.push(this);
    }
    setAlwaysOnTop() {}
    setVisibleOnAllWorkspaces() {}
    setIgnoreMouseEvents(ignore) { this.ignore = ignore; this.ignoreCalls.push(ignore); }
    setBounds(b) { this.bounds = { ...b }; }
    getBounds() { return { ...this.bounds }; }
    isFocused() { return true; }
    loadURL() {}
    showInactive() {}
    show() { this.shown += 1; }
    focus() {}
    blur() {}
    removeMenu() { this.menuRemoved = true; }
    setFocusable(v) { this.focusable = v; }
    isFocusable() { return this.focusable; }
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; this.emit('closed'); }
  };
}

function fakeScreen(cursor = { x: -1, y: -1 }) {
  const screen = new EventEmitter();
  const primary = { workArea: { ...WA } };
  screen.cursor = cursor;
  screen.getPrimaryDisplay = () => primary;
  screen.getDisplayNearestPoint = () => primary;
  screen.getCursorScreenPoint = () => screen.cursor;
  return screen;
}

function makePet({ pickColor } = {}) {
  const wins = [];
  const screen = fakeScreen();
  const main = { isDestroyed: () => false, webContents: new FakeWebContents() };
  let stored = null;
  const pet = kip.createKipPet({
    BrowserWindow: fakeWindows(wins),
    screen,
    getMainWindow: () => main,
    focusMainWindow: () => {},
    companionStore: { get: () => ({ state: { pet: stored } }), save: (p) => { stored = p.pet; } },
    rootDir: ROOT,
    preloadPath: 'preload.js',
    pickColor,
    platform: 'darwin',
    env: {},
    random: () => 0.5,
  });
  const poses = () => wins[0].webContents.sent.filter((m) => m.channel === 'kipPet:pose').map((m) => m.payload);
  return { pet, wins, screen, poses, stored: () => stored };
}

const timers = (t) => t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
const tuckedX = WA.width - BODY.width / 2;

// ---------------------------------------------------------------------------------------------------------------
// Persistent tuck
// ---------------------------------------------------------------------------------------------------------------
test('a tucked Kip slides out for his petals and tucks himself again afterwards', (t) => {
  timers(t);
  const { pet, poses } = makePet();
  pet.popOut({ x: 1800, y: 900 });
  pet.tuck();
  t.mock.timers.tick(400);
  const opened = pet.activate();
  t.mock.timers.tick(400);
  assert.equal(pet.getState().tucked, true, 'opening the petals does not untuck him');
  assert.equal(pet.getState().body.x, WA.width - BODY.width, 'but he is fully visible while they are open');
  assert.ok(opened.area.right <= BODY.width / 2 + 1, 'and the page is told the screen ends right beside him');
  pet.release();
  t.mock.timers.tick(400);
  assert.equal(pet.getState().body.x, tuckedX);
  assert.equal(poses().at(-1).pose, 'tucked');
  pet.openMenu();
  assert.equal(pet.getState().tucked, true, 'the keyboard route keeps him tucked too');
  pet.destroy();
});

test('only a real pull into the open desktop untucks him', (t) => {
  timers(t);
  const { pet, screen } = makePet();
  pet.popOut({ x: 1800, y: 900 });
  pet.tuck();
  t.mock.timers.tick(400);
  const drag = (to) => {
    const b = pet.getState().body;
    screen.cursor = { x: b.x + 20, y: b.y + 20 };
    pet.moveBy(0, 0);
    pet.moveBy(-5, 0);
    screen.cursor = to;
    t.mock.timers.tick(48);
    pet.dragEnd();
    screen.cursor = { x: -1, y: -1 }; // or he slides out to meet the pointer
    for (let i = 0; i < 400; i += 1) t.mock.timers.tick(16);
  };
  drag({ x: 1900, y: 500 }); // nudged along the edge
  assert.equal(pet.getState().tucked, true);
  assert.equal(pet.getState().body.x, tuckedX);
  drag({ x: 700, y: 500 }); // yanked out
  assert.equal(pet.getState().tucked, false);
  pet.destroy();
});

// ---------------------------------------------------------------------------------------------------------------
// Petals against the screen
// ---------------------------------------------------------------------------------------------------------------
test('the petal ring turns or clamps itself to stay inside the screen around him', () => {
  const half = Poses.PETAL.width / 2;
  const inside = (spots, a) => spots.every((s) => s.x >= a.left + half && s.x <= a.right - half && s.y >= a.top + half && s.y <= a.bottom - half);
  for (const size of Object.keys(Geo.SIZES)) {
    for (const [x, y] of [[0, 1], [1, 1], [0, 0], [1, 0], [0.5, 0]]) {
      for (const edge of ['bottom', 'left', 'right']) {
        const body = Geo.bodySize(size);
        const at = { x: x * (WA.width - body.width), y: y * (WA.height - body.height) };
        const spot = Geo.menuSpot(at, edge, WA, size, 'win32');
        const area = Geo.areaAround(spot, size, WA);
        for (const count of [5, 8]) {
          const spots = Poses.petalLayout(count, edge, area);
          assert.ok(inside(spots, area), `${size} ${edge} ${x},${y} ${count}: ${JSON.stringify({ area, spots })}`);
        }
      }
    }
  }
  const open = { left: -800, top: -800, right: 800, bottom: 800 };
  assert.deepEqual(Poses.petalLayout(8, 'bottom', open), Poses.petalLayout(8, 'bottom'), 'with room to spare nothing moves');
});

test('a hit never squashes him below his small size, and his window has a floor', (t) => {
  timers(t);
  for (const [scale, floor] of [[1.3, 0.75], [1, 0.75], [0.75, 0.71]]) {
    assert.ok(scale * (1 - Poses.squashFor(1e6, scale)) >= floor, `scale ${scale}`);
  }
  assert.equal(Poses.squashFor(0, 1), 0);
  const { pet, wins } = makePet();
  pet.popOut();
  assert.equal(wins[0].opts.minWidth, Geo.MIN_WINDOW);
  assert.equal(wins[0].opts.minHeight, Geo.MIN_WINDOW);
  assert.equal(wins[0].menuRemoved, true, 'the zoom shortcuts cannot shrink him');
  let blocked = 0;
  for (const key of ['-', '+', '0', 'a']) wins[0].webContents.emit('before-input-event', { preventDefault: () => { blocked += 1; } }, { control: true, key });
  assert.equal(blocked, 3);
  wins[0].webContents.emit('did-finish-load');
  assert.deepEqual(wins[0].webContents.zoom, [1]);
  pet.destroy();
});

// ---------------------------------------------------------------------------------------------------------------
// Colour picker
// ---------------------------------------------------------------------------------------------------------------
for (const [name, outcome] of [['a pick', () => Promise.resolve({ success: true, message: 'Copied #112233' })], ['a dismissal', () => Promise.resolve({ success: false })], ['a failure', () => Promise.reject(new Error('no capture'))]]) {
  test(`after ${name} in the colour picker, clicks and hovering work again`, async (t) => {
    timers(t);
    const { pet, wins, screen, poses } = makePet({ pickColor: outcome });
    pet.popOut();
    pet.activate();
    t.mock.timers.tick(400);
    pet.moveBy(0, 0); // a press whose release the picker window swallows
    pet.action('pickColor');
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
    const state = pet.getState();
    assert.equal(state.menuOpen, false);
    assert.equal(state.focusable, false);
    assert.ok(poses().some((p) => p.pose === 'reset'), 'his page forgets the press and the petals');
    const w = wins[0];
    const body = Geo.bodyRect('normal');
    screen.cursor = { x: w.bounds.x + body.x + 5, y: w.bounds.y + body.y + 5 };
    t.mock.timers.tick(300);
    assert.equal(w.ignore, false, 'over him: interactive');
    screen.cursor = { x: w.bounds.x + 2, y: w.bounds.y + 2 };
    t.mock.timers.tick(100);
    assert.equal(w.ignore, true, 'beside him: click-through');
    pet.destroy();
  });
}

// ---------------------------------------------------------------------------------------------------------------
// The panel
// ---------------------------------------------------------------------------------------------------------------
function makePanel() {
  const wins = [];
  const modes = [];
  let focused = 0;
  const main = { isDestroyed: () => false, webContents: new FakeWebContents() };
  const panel = Panel.createKipPanel({
    BrowserWindow: fakeWindows(wins),
    screen: fakeScreen(),
    getMainWindow: () => main,
    focusMainWindow: () => { focused += 1; },
    getKip: () => ({ size: 'normal', body: { x: 0, y: WA.height - BODY.height, ...BODY } }),
    onMode: (m) => modes.push(m),
    rootDir: ROOT,
    preloadPath: 'preload.js',
    platform: 'win32',
  });
  return { panel, wins, modes, main, focused: () => focused };
}

test('the panel is a sandboxed floating window kept on screen beside Kip', () => {
  const { panel, wins, modes } = makePanel();
  assert.equal(panel.open('shell').success, false);
  assert.equal(panel.open('capture').success, false, 'nothing to capture');
  panel.open('pomodoro');
  const w = wins[0];
  assert.equal(w.opts.webPreferences.sandbox, true);
  assert.equal(w.opts.webPreferences.contextIsolation, true);
  assert.equal(w.opts.webPreferences.nodeIntegration, false);
  w.webContents.emit('did-finish-load');
  assert.equal(w.shown, 1);
  const inside = () => w.bounds.x >= 0 && w.bounds.y >= 0 && w.bounds.x + w.bounds.width <= WA.width && w.bounds.y + w.bounds.height <= WA.height;
  assert.ok(inside(), JSON.stringify(w.bounds));
  panel.resize(5000);
  assert.ok(inside());
  panel.open('spotlight');
  assert.ok(Math.abs(w.bounds.x + w.bounds.width / 2 - WA.width / 2) <= 1, 'Spotlight is centred, as in the app');
  assert.equal(wins.length, 1, 'one window, reused');
  w.emit('blur');
  assert.equal(w.destroyed, true, 'clicking elsewhere puts it away');
  assert.deepEqual(modes, ['pomodoro', 'spotlight', null]);
});

test('a waiting capture is not lost to a blur or another panel, and keeps Kip quiet', () => {
  const { panel, wins } = makePanel();
  panel.open('capture', { kind: 'text', text: 'keep me' });
  wins[0].emit('blur');
  assert.equal(wins[0].destroyed, false);
  assert.equal(panel.open('spotlight').success, false);
  assert.equal(panel.getMode(), 'capture');
  assert.equal(panel.describe().capture.text, 'keep me');
  panel.close();

  const { pet, poses } = makePet();
  pet.popOut();
  pet.setPanel('capture');
  assert.equal(poses().at(-1).locked, true);
  const before = poses().length;
  pet.say('an idle line');
  assert.equal(poses().length, before, 'nothing talks over the prompt');
  pet.publish({ face: 'wink', speech: { id: 'a', text: 'ambient' } });
  pet.setPanel(null);
  assert.equal(poses().at(-1).locked, false);
  pet.say('hello again');
  assert.equal(poses().at(-1).pose, 'say');
  pet.destroy();
});

test('panel requests go to the main window and back; only a navigation brings it forward', async () => {
  const { panel, main, focused } = makePanel();
  panel.open('spotlight');
  const asked = panel.request('query', { text: 'x'.repeat(5000), extra: 1 });
  const sent = main.webContents.sent.at(-1);
  assert.equal(sent.channel, 'kipPet:request');
  assert.equal(sent.payload.kind, 'query');
  assert.deepEqual(Object.keys(sent.payload.payload), ['text']);
  assert.equal(sent.payload.payload.text.length, 2100);
  panel.reply(sent.payload.id, { success: true, items: [] });
  assert.deepEqual(await asked, { success: true, items: [] });

  const ran = panel.request('run', { seq: 1, index: 0 });
  panel.reply(main.webContents.sent.at(-1).payload.id, { success: true, front: false });
  await ran;
  assert.equal(focused(), 0, 'adding a task or note stays on the desktop');
  assert.ok(panel.getWindow());
  const nav = panel.request('run', { seq: 1, index: 0 });
  panel.reply(main.webContents.sent.at(-1).payload.id, { success: true, front: true });
  await nav;
  assert.equal(focused(), 1);
  assert.equal(panel.getWindow(), null);

  assert.equal((await panel.request('shell', {})).success, false);
  assert.equal((await panel.request('run', { seq: -1, index: 0 })).success, false);
  assert.equal((await panel.request('capture', { target: 'note' })).success, false, 'nothing was dropped');
});

test('a drop is checked: text, a web link or a small picture, never a path', () => {
  assert.deepEqual(Panel.cleanCapture({ kind: 'text', text: 'https://example.com/a' }), { kind: 'url', text: 'https://example.com/a' });
  assert.equal(Panel.cleanCapture({ kind: 'text', text: 'C:\\Users\\x\\secret.txt' }), null);
  assert.equal(Panel.cleanCapture({ kind: 'image', mime: 'image/svg+xml', bytes: new Uint8Array(4) }), null);
  assert.equal(Panel.cleanCapture({ kind: 'image', mime: 'image/png', bytes: new Uint8Array(11 * 1024 * 1024) }), null);
  assert.equal(Panel.cleanCapture({ kind: 'image', mime: 'image/png', bytes: [1, 2] }), null);
  const ok = Panel.cleanCapture({ kind: 'image', mime: 'image/png', bytes: new Uint8Array([1]), name: 'a\nb.png', path: 'C:\\x' });
  assert.deepEqual(Object.keys(ok).sort(), ['bytes', 'kind', 'mime', 'name']);
});

test("Kip's Spotlight is the app's: same markup, styles and row builder", () => {
  const sheet = (rel) => {
    const html = read(rel).replace(/\r\n/g, '\n');
    const from = html.indexOf('<div class="sheet-backdrop hidden" id="spotlight-sheet">');
    return html.slice(from, html.indexOf('<div class="spotlight-results" id="spotlight-results"></div>', from));
  };
  assert.ok(sheet('src/renderer/index.html').length > 500);
  assert.equal(sheet('src/renderer/kipPanel.html'), sheet('src/renderer/index.html'));
  const panel = read('src/renderer/kipPanel.html');
  for (const file of ['10-modals-spotlight.css', 'features/spotlight/view.js', 'spotlightParser.js']) assert.ok(panel.includes(file), file);
  for (const user of ['src/renderer/features/spotlight.js', 'src/renderer/kipPanel/page.js']) {
    assert.match(read(user), /\.resultsHtml\(/);
    assert.match(read(user), /\.filterMenuHtml\(/);
  }
});

test('the panel page is offline and its channels are only its own', () => {
  const html = read('src/renderer/kipPanel.html');
  for (const rule of [/script-src 'self'/, /connect-src 'none'/, /object-src 'none'/, /base-uri 'none'/]) assert.match(html, rule);
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html));
  assert.ok(!/\beval\(|new Function\(/.test(read('src/renderer/kipPanel/page.js')));
  const ipc = read('src/main/ipc/kipPet.js');
  for (const ch of ['ready', 'request', 'resize', 'close']) assert.match(ipc, new RegExp(`kipPanel:${ch}'[^\\n]*fromPanel`));
  assert.match(ipc, /kipPet:reply'[^\n]*fromMain/);
  assert.match(ipc, /kipPet:capture'[\s\S]{0,80}fromPet/);
  const preload = read('src/main/preload.js');
  for (const ch of ['kipPanel:ready', 'kipPanel:request', 'kipPet:capture', 'kipPet:reply', 'kipPet:request']) assert.ok(preload.includes(`'${ch}'`), ch);
});

// ---------------------------------------------------------------------------------------------------------------
// Alarms
// ---------------------------------------------------------------------------------------------------------------
function fakeAudio() {
  const log = { osc: [], sources: [], ramps: [], peaks: [], compressors: 0 };
  const param = () => ({
    setValueAtTime(v) { log.peaks.push(v); },
    exponentialRampToValueAtTime(v) { log.ramps.push(v); },
  });
  const node = (extra = {}) => ({ connect() {}, disconnect() {}, ...extra });
  const source = (extra) => {
    const s = node({ ...extra, start(at) { this.startAt = at; }, stop(at) { this.stopAt = at; } });
    log.sources.push(s);
    return s;
  };
  return {
    log,
    currentTime: 1,
    sampleRate: 48000,
    destination: {},
    createOscillator() { const o = source({ frequency: param(), detune: param() }); log.osc.push(o); return o; },
    createBufferSource: () => source({}),
    createGain: () => node({ gain: param() }),
    createBiquadFilter: () => node({ frequency: param(), Q: param() }),
    createDynamicsCompressor() {
      log.compressors += 1;
      return node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() });
    },
    createBuffer: (_c, length) => ({ getChannelData: () => new Float32Array(length) }),
  };
}

test('six distinct alarm presets, matching the sheet, the store and the old bell', () => {
  assert.deepEqual(Synth.IDS, ['marimba', 'crystal', 'rhodes', 'chime', 'gong', 'bowl']);
  const html = read('src/renderer/index.html');
  const select = html.slice(html.indexOf('id="pomo-alert-sound"'), html.indexOf('id="btn-pomo-test-sound"'));
  assert.deepEqual([...select.matchAll(/value="([^"]+)">([^<]+)</g)].map((m) => [m[1], m[2]]), [...Synth.PRESETS.map((p) => [p.id, p.label]), ['none', 'Silent']]);
  const store = read('src/services/configStore.js').match(/POMODORO_SOUNDS = \[([^\]]*)\]/)[1];
  assert.deepEqual([...store.matchAll(/'([a-z]+)'/g)].map((m) => m[1]), [...Synth.IDS, 'none']);
  assert.equal(Synth.normalizeId('bell'), 'marimba');
  assert.equal(Synth.normalizeId('nope', 'gong'), 'gong');
  assert.match(html, /id="pomo-alert-volume"/);
});

test('every preset is layered, enveloped cleanly and limited', () => {
  const shapes = new Set();
  for (const id of Synth.IDS) {
    const ctx = fakeAudio();
    const played = Synth.play(ctx, id, { volume: 100 });
    assert.ok(played.duration > 1.5 && played.duration < 8, `${id} lasts ${played.duration}`);
    assert.ok(ctx.log.osc.length >= 12, `${id} is layered`);
    assert.equal(ctx.log.compressors, 1, `${id} goes through the limiter`);
    assert.ok(ctx.log.ramps.every((v) => v > 0), `${id} never ramps to zero`);
    assert.ok(ctx.log.ramps.every((v) => v <= 0.8 || v > 20), `${id} keeps every voice at or under 0.8`);
    assert.ok(ctx.log.sources.every((s) => s.startAt >= 1 && s.stopAt > s.startAt), `${id} stops every source`);
    shapes.add(`${ctx.log.osc.length}:${played.duration.toFixed(2)}`);
    played.stop();
  }
  assert.equal(shapes.size, Synth.IDS.length, 'no two presets are the same phrase');
});

test('silent and zero volume make no sound', () => {
  const ctx = fakeAudio();
  assert.equal(Synth.play(ctx, 'none'), null);
  assert.equal(Synth.play(ctx, 'gong', { volume: 0 }), null);
  assert.equal(ctx.log.sources.length, 0);
  assert.equal(Synth.clampVolume(undefined), Synth.DEFAULT_VOLUME);
  assert.equal(Synth.clampVolume(400), 100);
});

// ---------------------------------------------------------------------------------------------------------------
// Saving a drop
// ---------------------------------------------------------------------------------------------------------------
test('a dropped link becomes a task exactly as written', async () => {
  require('../../src/renderer/features/today/kipPanelRequests');
  const made = [];
  const handler = globalThis.PolyKitKipPanelRequests.create({
    appCtx: {
      state: {},
      api: {},
      polykit: { tasks: { create: async (task) => { made.push(task); return { success: true, todos: [] }; } } },
    },
  });
  const url = 'https://example.com/week-3?due=friday#exam';
  assert.equal((await handler.handle('capture', { target: 'task', caption: url, kind: 'url', text: url })).success, true);
  assert.deepEqual([made[0].title, made[0].notes, made[0].dueDate], [url, url, '']);
});

test("Kip's Spotlight floats without dimming the screen, and its toast lets go of the mouse", async () => {
  const { panel, wins, main } = makePanel();
  panel.open('spotlight');
  const w = wins[0];
  w.webContents.emit('did-finish-load');
  assert.equal(w.bounds.width, Panel.MODES.spotlight.width);
  assert.equal(w.bounds.height, Panel.MODES.spotlight.height);
  assert.ok(w.bounds.width < WA.width && w.bounds.height < WA.height, 'floating panel, not a full-workArea sheet');
  assert.ok(Math.abs(w.bounds.x + w.bounds.width / 2 - WA.width / 2) <= 1, 'horizontally centred on the work area');
  assert.ok(w.bounds.y >= WA.y && w.bounds.y <= WA.y + 130, 'hangs near the top line like Spotlight');
  const css = read('src/renderer/styles/25-kip-panel.css');
  assert.match(css, /body\.pk-kip-panel #spotlight-sheet \{[^}]*background:\s*transparent;/);
  assert.match(css, /body\.pk-kip-panel #spotlight-sheet \{[^}]*backdrop-filter:\s*none;/);
  const answer = async (result) => {
    const asked = panel.request('run', { seq: 1, index: 0 });
    panel.reply(main.webContents.sent.at(-1).payload.id, result);
    await asked;
  };
  await answer({ success: true, stays: true, fill: 'files: ' });
  assert.ok(!w.ignore, 'a filter row keeps Spotlight open');
  await answer({ success: true, front: false, message: 'Task created: x' });
  assert.equal(w.ignore, true, 'only the toast is left: clicks pass through');
  w.emit('blur');
  assert.equal(w.destroyed, false, 'and it stays long enough to be read');
  panel.open('spotlight');
  assert.equal(w.ignore, false);
  panel.close();
});

test("the Pomodoro presets are styled as buttons", () => {
  const rule = read("src/renderer/styles/25-kip-panel.css").match(/\n  \.panel-chip \{([^}]*)\}/)[1];
  for (const prop of ["padding", "border", "border-radius", "font", "background"]) assert.match(rule, new RegExp(`\\b${prop}:`), prop);
});

test('on Windows Kip stays focusable for life; macOS toggles it around his petals', () => {
  for (const [platform, created, calls] of [['win32', true, []], ['darwin', false, [true, false]]]) {
    const wins = [];
    const toggles = [];
    class Watched extends fakeWindows(wins) {
      setFocusable(v) { toggles.push(v); super.setFocusable(v); }
    }
    const pet = kip.createKipPet({ BrowserWindow: Watched, screen: fakeScreen(), getMainWindow: () => null, companionStore: { get: () => ({ state: {} }), save: () => {} }, rootDir: ROOT, preloadPath: 'preload.js', env: { POLYKIT_E2E: '1' }, platform });
    pet.popOut();
    assert.equal(wins[0].opts.focusable, created, platform);
    pet.activate();
    pet.release();
    assert.deepEqual(toggles, calls, platform);
    pet.destroy();
  }
});

test('tucked, Kip stays quiet unless it is urgent, and never replays what he swallowed', () => {
  const wins = [];
  const pet = kip.createKipPet({ BrowserWindow: fakeWindows(wins), screen: fakeScreen(), getMainWindow: () => null, companionStore: { get: () => ({ state: {} }), save: () => {} }, rootDir: ROOT, preloadPath: 'preload.js', env: { POLYKIT_E2E: '1' }, platform: 'darwin' });
  pet.popOut();
  const sent = wins[0].webContents.sent;
  const said = () => sent.filter((m) => m.payload?.pose === 'say').map((m) => m.payload.text);
  const lastState = () => sent.filter((m) => m.channel === 'kipPet:state').at(-1).payload;
  pet.tuck(true);
  pet.say('A note was saved', null, { title: 'PolyKit' });
  pet.publish({ face: 'wink', speech: { id: 's1', text: 'Small talk' } });
  assert.equal(lastState().speech, undefined);
  assert.deepEqual(said(), []);
  pet.publish({ face: 'wink', speech: { id: 's2', text: 'CS101 starts in 9 min.', title: 'Next class', urgent: true } });
  pet.publish({ face: 'love', speech: { id: 's2', text: 'CS101 starts in 9 min.', title: 'Next class', urgent: true } });
  pet.tuck(false);
  pet.publish({ face: 'wink', speech: { id: 's2', text: 'CS101 starts in 9 min.', title: 'Next class', urgent: true } });
  assert.equal(lastState().speech, undefined, 'not said a second time once he is out again');
  pet.publish({ face: 'wink', speech: { id: 's3', text: 'Hello' } });
  assert.equal(lastState().speech.text, 'Hello');
  pet.destroy();
});

test('on macOS he is a panel over full-screen apps that never turns PolyKit into a Dock-less app', () => {
  const wins = [];
  const calls = [];
  class Mac extends fakeWindows(wins) {
    setVisibleOnAllWorkspaces(...a) { calls.push(a); }
    showInactive() { calls.push('showInactive'); }
  }
  const pet = kip.createKipPet({ BrowserWindow: Mac, screen: fakeScreen(), getMainWindow: () => null, companionStore: { get: () => ({ state: {} }), save: () => {} }, rootDir: ROOT, preloadPath: 'preload.js', env: { POLYKIT_E2E: '1' }, platform: 'darwin' });
  pet.popOut();
  assert.equal(wins[0].opts.type, 'panel');
  assert.equal(wins[0].opts.acceptFirstMouse, true);
  assert.deepEqual(calls[0], [true, { visibleOnFullScreen: true, skipTransformProcessType: true }]);
  pet.activate();
  calls.length = 0;
  pet.release();
  assert.deepEqual(calls, ['showInactive'], 'blur() sends a Mac window to the back, so he is brought forward again');
  pet.destroy();
});

test('Kip shortcuts are registered system wide, match the Window menu, and never under test', () => {
  const { createGlobalShortcutManager } = require('../../src/main/globalShortcuts');
  const shortcuts = require('../../src/shared/shortcuts');
  const topbar = require('../../src/main/topbar');
  const held = new Map();
  const globalShortcut = { register: (a, fn) => Boolean(held.set(a, fn)), unregister: (a) => held.delete(a) };
  const calls = [];
  const bindings = shortcuts.resolveBindings({}, process.platform);
  const options = { globalShortcut, run: (id) => calls.push(id) };
  createGlobalShortcutManager({ ...options, env: { POLYKIT_E2E: '1' } }).apply(bindings);
  assert.equal(held.size, 0);
  const manager = createGlobalShortcutManager({ ...options, env: {} });
  manager.apply(bindings);
  for (const fn of held.values()) fn();
  assert.deepEqual(calls, ['kip.toggle', 'kip.menu', 'kip.tuck']);
  const menu = topbar.buildApplicationMenuTemplate().flatMap((m) => m.submenu).map((i) => i.accelerator);
  for (const accelerator of held.keys()) assert.ok(menu.includes(accelerator), accelerator);
  manager.dispose();
  assert.equal(held.size, 0);
});
