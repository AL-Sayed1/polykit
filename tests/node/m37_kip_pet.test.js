'use strict';
// Stage B6: desktop Kip (frameless always-on-top pet window), its stored state, pose logic and art.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { readSourceGroup } = require('../shared/sourceTree');

const ROOT = path.join(__dirname, '..', '..');
const kip = require('../../src/main/kipPet');
const Poses = require('../../src/renderer/kipPet/poses');
const Platform = require('../../src/shared/platform');
const Geo = require('../../src/main/kipGeometry');
const { CompanionStore } = require('../../src/services/companionStore');

const WA = { x: 0, y: 0, width: 1920, height: 1040 };
const BODY = Geo.bodySize('normal');
const FLOOR = WA.height - BODY.height;
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

// ---------------------------------------------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------------------------------------------
class FakeWebContents extends EventEmitter {
  constructor() {
    super();
    this.sent = [];
  }
  send(channel, payload) { this.sent.push({ channel, payload }); }
  isDestroyed() { return false; }
  setWebRTCIPHandlingPolicy() {}
  setWindowOpenHandler() {}
}

function makeEnv({ displays, cursor = { x: -1, y: -1 }, env = {}, saved = null, panel = null, pickColor, platform = 'darwin', now } = {}) { // Windows keeps him focusable: see m66
  const calls = [];
  const wins = [];
  const screen = new EventEmitter();
  const primary = { workArea: { ...WA } };
  screen.getPrimaryDisplay = () => primary;
  screen.getDisplayNearestPoint = (pt) => (displays || [primary]).find((d) => pt.x >= d.workArea.x && pt.x < d.workArea.x + d.workArea.width) || primary;
  screen.getCursorScreenPoint = () => cursor;
  class FakeWindow extends EventEmitter {
    constructor(opts) {
      super();
      this.opts = opts;
      this.webContents = new FakeWebContents();
      this.bounds = { x: opts.x, y: opts.y, width: opts.width, height: opts.height };
      this.destroyed = false;
      this.focusable = opts.focusable;
      this.ignore = null;
      wins.push(this);
    }
    setAlwaysOnTop(...a) { calls.push(['setAlwaysOnTop', ...a]); }
    setVisibleOnAllWorkspaces(...a) { calls.push(['setVisibleOnAllWorkspaces', ...a]); }
    setIgnoreMouseEvents(ignore) { this.ignore = ignore; }
    setBounds(b) { this.bounds = { ...b }; }
    isFocused() { return true; }
    loadURL() {}
    showInactive() { calls.push(['showInactive']); }
    show() { calls.push(['show']); }
    focus() { calls.push(['focus']); }
    blur() { calls.push(['blur']); }
    setFocusable(v) { this.focusable = v; calls.push(['setFocusable', v]); }
    isFocusable() { return this.focusable; }
    getBounds() { return { ...this.bounds }; }
    setPosition(x, y) { this.bounds.x = x; this.bounds.y = y; }
    isDestroyed() { return this.destroyed; }
    destroy() { this.destroyed = true; this.emit('closed'); }
  }
  const mainWc = new FakeWebContents();
  const main = { isDestroyed: () => false, webContents: mainWc, getBounds: () => ({ x: 100, y: 100, width: 1320, height: 860 }) };
  let stored = saved;
  const saves = [];
  const companionStore = {
    get: () => ({ state: { pet: stored } }),
    save: (patch) => { saves.push(patch); stored = patch.pet; },
  };
  const focusCalls = [];
  const pet = kip.createKipPet({
    BrowserWindow: FakeWindow,
    screen,
    getMainWindow: () => main,
    focusMainWindow: () => focusCalls.push('focus'),
    companionStore,
    rootDir: ROOT,
    preloadPath: 'preload.js',
    installNavigationGuards: () => calls.push(['guards']),
    env,
    panel,
    pickColor,
    platform,
    random: () => 0.5,
    ...(now ? { now } : {}),
  });
  return { pet, wins, calls, screen, mainWc, saves, focusCalls, main };
}

// ---------------------------------------------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------------------------------------------
test('his body, not the window, meets the screen edges on any display', () => {
  const b = Geo.boundsFor(WA, 'normal', 'win32');
  assert.deepEqual(b, { minX: 0, maxX: WA.width - BODY.width, minY: 0, maxY: FLOOR });
  assert.deepEqual(Geo.clampBody({ x: -900, y: 5000 }, b), { x: 0, y: FLOOR });
  const left = Geo.boundsFor({ x: -1920, y: 0, width: 1920, height: 1080 }, 'normal', 'win32');
  assert.equal(Geo.clampBody({ x: -2500, y: 20 }, left).x, -1920);
  assert.deepEqual(Geo.boundsFor(WA, 'large', 'darwin'), Geo.boundsFor(WA, 'large', 'win32'), 'on macOS he reaches the top of the screen too');
  const win = Geo.windowFor({ x: 0, y: FLOOR }, 'normal');
  assert.ok(win.x < 0 && win.y + win.height > WA.height, 'the transparent margin may hang off screen');
});

test('sizes scale the window, the body and the ring room together', () => {
  assert.deepEqual(Object.keys(Geo.SIZES), ['small', 'normal', 'large']);
  for (const size of Object.keys(Geo.SIZES)) {
    const r = Geo.bodyRect(size);
    const w = Geo.windowFor({ x: 500, y: 500 }, size);
    assert.equal(w.x + r.x, 500);
    assert.equal(w.y + r.y, 500);
    assert.ok(r.x + r.width < w.width && r.y + r.height < w.height);
  }
  const corner = Geo.menuSpot({ x: 0, y: FLOOR }, 'bottom', WA, 'normal', 'win32');
  assert.ok(corner.x + BODY.width / 2 >= Geo.PETAL_CLEARANCE - 1, 'he steps away from a corner before his petals open');
  assert.equal(corner.y, FLOOR);
});

// ---------------------------------------------------------------------------------------------------------------
// Snapshots and actions
// ---------------------------------------------------------------------------------------------------------------
test('snapshots are size-capped, plain objects and speech never carries a dash', () => {
  assert.equal(kip.sanitizeSnapshot(null), null);
  assert.equal(kip.sanitizeSnapshot([1]), null);
  assert.equal(kip.sanitizeSnapshot({ blob: 'x'.repeat(40000) }), null);
  const clean = kip.sanitizeSnapshot({ face: 'due_study', speech: { id: 'a', text: 'Study now — then rest – ok', ttlMs: 99999999 } });
  assert.ok(!/[–—]/.test(clean.speech.text));
  assert.ok(clean.speech.ttlMs <= 10000);
  assert.equal(kip.sanitizeSnapshot({ speech: { id: 'a', text: '   ' } }).speech, undefined);
});

test('actions are an allowlist with checked payloads, and a bad one says what was expected', () => {
  const { pet } = makeEnv();
  const bad = pet.action('openFile');
  assert.equal(bad.success, false);
  for (const id of kip.ACTIONS) assert.ok(bad.message.includes(id));
  assert.equal(pet.action('quickTask').success, false, 'no panel was given to this Kip');
  for (const minutes of [181, 2.5, -1, 'x']) assert.equal(pet.action('timer', { minutes }).success, false, String(minutes));
  assert.deepEqual(kip.actionPayload('timer', { minutes: 42 }), { minutes: 42 });
  assert.equal(pet.action('bubble', { kind: 'shell' }).success, false);
  assert.deepEqual(kip.actionPayload('quickTask', { text: 'ignored' }), {});
  assert.deepEqual(kip.actionPayload('timer', { minutes: 10, extra: 1 }), { minutes: 10 });
  assert.deepEqual(kip.actionPayload('bubble', { kind: 'course', courseId: 7, url: 'x' }), { kind: 'course', courseId: 7 });
  assert.deepEqual(kip.sanitizeSnapshot({ speech: { id: 'a', text: 'hi', act: { kind: 'evil' } } }).speech.act, undefined);
  const ui = Poses.petalSet('main', {}).map((i) => i.id);
  for (const id of ui.filter((i) => !['timer', 'tuck'].includes(i))) assert.ok(kip.ACTIONS.includes(id), id);
});

test('the panel, timers and Pomodoro never pull the app forward; opening a view does', () => {
  const opened = [];
  const { pet, mainWc, focusCalls } = makeEnv({ panel: { open: (mode) => { opened.push(mode); return { success: true }; }, close: () => {} } });
  for (const id of ['quickTask', 'quickNote', 'spotlight', 'pomodoroSetup']) assert.equal(pet.action(id).success, true, id);
  assert.deepEqual(opened, ['task', 'note', 'spotlight', 'pomodoro']);
  assert.equal(focusCalls.length, 0, 'the panel floats on the desktop; the main window stays where it is');
  pet.action('timer', { minutes: 25 });
  assert.equal(mainWc.sent.length, 0, 'queued until the main window bridge reports ready');
  pet.markBridgeReady();
  assert.equal(pet.action('addNote', { text: 'Keep' }).success, false, 'Kip no longer makes sticky notes');
  pet.action('timer', { minutes: 5 });
  pet.action('togglePomodoro');
  pet.action('bubble', { kind: 'pomodoro' });
  assert.equal(focusCalls.length, 0);
  assert.deepEqual(mainWc.sent.map((s) => s.payload.id), ['timer', 'timer', 'togglePomodoro', 'bubble']);
  assert.deepEqual(mainWc.sent[0].payload.payload, { minutes: 25 });
  pet.action('studyHub');
  pet.action('bubble', { kind: 'tasks' });
  assert.equal(focusCalls.length, 2);
});

// ---------------------------------------------------------------------------------------------------------------
// The window
// ---------------------------------------------------------------------------------------------------------------
test('the pet window is frameless, transparent, always on top, sandboxed and never steals focus', () => {
  const { pet, wins, calls } = makeEnv();
  pet.popOut();
  const o = wins[0].opts;
  assert.equal(o.frame, false);
  assert.equal(o.transparent, true);
  assert.equal(o.alwaysOnTop, true);
  assert.equal(o.skipTaskbar, true);
  assert.equal(o.focusable, false);
  assert.equal(o.show, false);
  assert.equal(o.webPreferences.contextIsolation, true);
  assert.equal(o.webPreferences.nodeIntegration, false);
  assert.equal(o.webPreferences.sandbox, true);
  assert.equal(wins[0].ignore, true, 'click-through until the cursor is over Kip');
  wins[0].webContents.emit('did-finish-load');
  pet.publish({ face: 'wink' });
  pet.publish({ face: 'love', speech: { id: 'x', text: 'hi' } });
  assert.ok(calls.some((c) => c[0] === 'showInactive'));
  assert.ok(!calls.some((c) => c[0] === 'show' || c[0] === 'focus'), 'spawning and updating never show or focus');
  assert.equal(calls.filter((c) => c[0] === 'setAlwaysOnTop').length, 1, 'updates do not re-raise the window');
});

test('only a click or key activation may focus Kip, and releasing hands focus back', () => {
  const { pet, wins, calls } = makeEnv();
  pet.popOut();
  pet.activate();
  assert.ok(calls.some((c) => c[0] === 'setFocusable' && c[1] === true));
  assert.ok(calls.some((c) => c[0] === 'focus'));
  pet.release();
  assert.equal(wins[0].focusable, false);
  assert.equal(wins[0].ignore, true);
});

test('the window is click-through except over Kip, his petals and his bubble', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const { pet, wins, screen } = makeEnv();
  pet.popOut();
  const w = wins[0];
  const at = (x, y) => { screen.getCursorScreenPoint = () => ({ x: w.bounds.x + x, y: w.bounds.y + y }); t.mock.timers.tick(100); };
  const r = Geo.bodyRect('normal');
  at(r.x + 5, r.y + 5);
  assert.equal(w.ignore, false, 'over Kip: clicks and text drops reach him');
  at(20, 20);
  assert.equal(w.ignore, true, 'over the empty margin: clicks reach the app behind');
  assert.equal(pet.setRegions([{ x: 10, y: 10, width: 40, height: 40 }]).success, true);
  at(20, 20);
  assert.equal(w.ignore, false, 'a petal there catches the click');
  assert.equal(pet.setRegions('all').success, false);
  assert.equal(pet.setRegions(Array(50).fill({ x: 0, y: 0, width: 1, height: 1 })).success, false);
  pet.destroy();
});

test('clicking anywhere else (a blur) folds the petals away and gives focus back', () => {
  let clock = 0;
  const { pet, wins } = makeEnv({ now: () => clock });
  pet.popOut();
  pet.activate();
  clock += 1000;
  wins[0].emit('blur');
  assert.equal(pet.getState().menuOpen, false);
  assert.equal(wins[0].focusable, false);
  assert.ok(wins[0].webContents.sent.some((m) => m.payload?.pose === 'dismiss'));
  pet.destroy();
});

test('a blur the instant a key opens the petals neither folds them nor tucks him again', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const { pet, wins, calls } = makeEnv({ now: () => 0 });
  pet.popOut();
  pet.tuck(true);
  t.mock.timers.tick(400);
  pet.activate();
  calls.length = 0;
  wins[0].emit('blur');
  wins[0].emit('blur');
  t.mock.timers.tick(400);
  assert.equal(pet.getState().menuOpen, true);
  assert.equal(calls.filter(([name]) => name === 'focus').length, 1, 'focus is asked for once more, not in a loop');
  assert.ok(!wins[0].webContents.sent.some((m) => m.payload?.pose === 'dismiss'));
  const { x } = pet.getState().body;
  assert.ok(x >= 0 && x + BODY.width <= WA.width, 'still fully on screen');
  pet.destroy();
});

test('a display change while the petals are open keeps a tucked Kip fully on screen until they close', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const { pet, screen } = makeEnv();
  pet.popOut();
  pet.tuck(true);
  t.mock.timers.tick(400);
  pet.activate();
  t.mock.timers.tick(400);
  screen.emit('display-metrics-changed');
  let { x } = pet.getState().body;
  assert.ok(x >= 0 && x + BODY.width <= WA.width, 'the petals are not cut off');
  pet.release();
  t.mock.timers.tick(400);
  ({ x } = pet.getState().body);
  assert.ok(x < 0 || x + BODY.width > WA.width, 'tucked again once they close');
  pet.destroy();
});

test('no card of his stays up longer than ten seconds', () => {
  const clean = kip.sanitizeSnapshot({ speech: { id: 'a', text: 'IT6001 starts in 10 min', ttlMs: 20000 } });
  assert.equal(clean.speech.ttlMs, 10000);
  const { pet, wins } = makeEnv();
  pet.popOut();
  pet.say('Take a break', null, { ttlMs: 20000 });
  assert.equal(wins[0].webContents.sent.find((m) => m.payload?.pose === 'say').payload.ttlMs, 10000);
  assert.ok(read('src/renderer/kipPet/tools.js').includes('Reminders.MAX_SPEECH_MS'));
  pet.destroy();
});

function throwIt({ pet, screen }, t, moves, hold = 0) {
  let cursor = { x: pet.getState().body.x + 60, y: pet.getState().body.y + 40 };
  screen.getCursorScreenPoint = () => cursor;
  pet.moveBy(0, 0);
  pet.moveBy(1, 1);
  for (const m of moves) { cursor = { x: cursor.x + m[0], y: cursor.y + m[1] }; t.mock.timers.tick(16); }
  if (hold) t.mock.timers.tick(hold);
  pet.dragEnd();
}

test('letting go throws him: he flies, bounces and comes to rest on the floor', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const env = makeEnv();
  env.pet.popOut({ x: 900, y: 900 });
  const startX = env.pet.getState().body.x;
  throwIt(env, t, Array(8).fill([30, -45]));
  assert.equal(env.pet.getState().motion, 'fly');
  const path = [];
  for (let i = 0; i < 400; i += 1) { t.mock.timers.tick(16); path.push(env.pet.getState().body); }
  const end = env.pet.getState();
  assert.equal(end.motion, 'idle');
  assert.equal(end.body.y, FLOOR);
  assert.ok(Math.min(...path.map((p) => p.y)) < FLOOR - 200, 'he went up before coming down');
  assert.ok(Math.max(...path.map((p) => Math.abs(p.x - startX))) > 100, 'he travelled sideways');
  assert.ok(path.every((p) => p.x >= 0 && p.x <= WA.width - BODY.width && p.y >= 0 && p.y <= FLOOR));
  assert.ok(env.wins[0].webContents.sent.some((m) => m.payload?.pose === 'impact'));
  assert.equal(env.saves.at(-1).pet.popped, true);
  env.pet.destroy();
});

test('a gentle release at a side makes him cling; reduced motion just sets him down', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const env = makeEnv();
  env.pet.popOut({ x: 400, y: 900 });
  throwIt(env, t, [[-600, -500]], 300);
  assert.equal(env.pet.getState().edge, 'left');
  assert.equal(env.pet.getState().body.x, 0);
  assert.ok(env.pet.getState().body.y < FLOOR);
  env.pet.setPrefs({ reducedMotion: true });
  throwIt(env, t, [[500, 0]], 300);
  assert.equal(env.pet.getState().motion, 'idle');
  assert.equal(env.pet.getState().body.y, FLOOR);
  env.pet.destroy();
});

test('pulled from his card he follows the cursor and never blocks the window that holds the mouse', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const { pet, wins, screen } = makeEnv();
  let cursor = { x: 600, y: 400 };
  screen.getCursorScreenPoint = () => cursor;
  assert.equal(pet.yank().success, true);
  assert.equal(wins[0].ignore, true);
  cursor = { x: 900, y: 300 };
  t.mock.timers.tick(32);
  const b = pet.getState().body;
  assert.ok(Math.abs(b.x + BODY.width / 2 - 900) <= 1 && b.y < 300, JSON.stringify(b));
  t.mock.timers.tick(300);
  pet.dragEnd();
  for (let i = 0; i < 200; i += 1) t.mock.timers.tick(16);
  assert.equal(pet.getState().body.y, FLOOR);
  pet.destroy();
});

test('a held Kip can never turn click-through, and a lost release lets go by itself', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const { pet, wins, screen } = makeEnv();
  pet.popOut();
  pet.moveBy(0, 0); // pressed
  screen.getCursorScreenPoint = () => ({ x: -500, y: -500 }); // flicked off his body before the first move
  t.mock.timers.tick(200);
  assert.equal(wins[0].ignore, false, 'the window keeps receiving the pointer');
  pet.moveBy(-40, 0);
  assert.equal(pet.getState().motion, 'carry');
  for (let i = 0; i < 1500; i += 1) t.mock.timers.tick(16);
  assert.notEqual(pet.getState().motion, 'carry', 'the watchdog released him');
  const page = read('src/renderer/kipPet/page.js') + read('src/renderer/features/today/kipPetBridge.js');
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) assert.ok(page.includes(`'${ev}'`), ev);
  assert.match(page, /!\(e\.buttons & 1\)/);
  pet.destroy();
});

test('tuck away leaves half of him showing, he peeks on hover, and the size is saved', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const { pet, wins, screen, saves } = makeEnv();
  pet.popOut({ x: 1800, y: 900 });
  pet.tuck();
  t.mock.timers.tick(400);
  let s = pet.getState();
  assert.equal(s.tucked, true);
  assert.equal(s.body.x, WA.width - BODY.width / 2);
  screen.getCursorScreenPoint = () => ({ x: s.body.x + 10, y: s.body.y + 10 });
  t.mock.timers.tick(100);
  t.mock.timers.tick(400);
  assert.equal(pet.getState().body.x, WA.width - BODY.width, 'slid out to meet the cursor');
  screen.getCursorScreenPoint = () => ({ x: 10, y: 10 });
  t.mock.timers.tick(100);
  t.mock.timers.tick(400);
  assert.equal(pet.getState().body.x, WA.width - BODY.width / 2);
  pet.tuck(false);
  t.mock.timers.tick(400);
  assert.equal(pet.getState().tucked, false);
  assert.equal(pet.setSize('huge').success, false);
  pet.setSize('large');
  s = pet.getState();
  assert.equal(wins[0].bounds.width, Geo.windowFor({ x: 0, y: 0 }, 'large').width);
  assert.equal(s.body.y + s.body.height, WA.height, 'still standing on the floor');
  assert.equal(saves.at(-1).pet.size, 'large');
  pet.destroy();
});

test('a display being removed or resized pulls Kip back onto a visible one', () => {
  const second = { workArea: { x: 1920, y: 0, width: 1920, height: 1080 } };
  const first = { workArea: { ...WA } };
  const env = makeEnv({ displays: [first, second] });
  env.pet.popOut({ x: 2500, y: 500 });
  assert.ok(env.pet.getState().body.x >= 1920);
  env.screen.getDisplayNearestPoint = () => first; // second display unplugged
  env.screen.emit('display-removed');
  const b = env.pet.getState().body;
  assert.ok(b.x + b.width <= WA.width, JSON.stringify(b));
});

test('dock back and quit close the window and remove every listener', () => {
  const { pet, wins, screen, mainWc } = makeEnv();
  pet.popOut();
  assert.equal(screen.listenerCount('display-removed'), 1);
  pet.dockBack();
  assert.equal(wins[0].destroyed, true);
  assert.equal(screen.listenerCount('display-removed'), 0);
  assert.equal(screen.listenerCount('display-metrics-changed'), 0);
  assert.deepEqual(mainWc.sent.map((s) => s.payload.popped), [true, false]);
  pet.popOut();
  pet.destroy();
  assert.equal(wins[1].destroyed, true);
  assert.equal(screen.listenerCount('display-added'), 0);
  assert.equal(pet.popOut().success, false, 'nothing reopens during quit');
});

test('Kip returns after a restart only if he was out, and never during E2E smoke runs', () => {
  const saved = { popped: true, bx: 400, by: 300, edge: 'bottom' };
  const back = makeEnv({ saved });
  assert.equal(back.pet.restore(), true);
  assert.equal(back.wins.length, 1);
  assert.equal(makeEnv({ saved: { popped: false } }).pet.restore(), false);
  assert.equal(makeEnv({ saved, env: { POLYKIT_SMOKE_MODE: '1' } }).pet.restore(), false);
  assert.equal(makeEnv({ saved, env: { POLYKIT_SMOKE_MODE: '1', POLYKIT_KIP_PET: '1' } }).pet.restore(), true);
});

test('closing the main window closes Kip but keeps him saved as out', () => {
  const { pet, wins, saves } = makeEnv();
  pet.popOut();
  pet.mainClosed();
  assert.equal(wins[0].destroyed, true);
  assert.notEqual(saves.at(-1).pet.popped, false);
});

// ---------------------------------------------------------------------------------------------------------------
// Stored state
// ---------------------------------------------------------------------------------------------------------------
test('companion.json v1 upgrades to v2 with a pet field, and the pet field is validated and bounded', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-pet-'));
  try {
    fs.writeFileSync(path.join(dir, 'companion.json'), JSON.stringify({ version: 1, xp: 40, level: 2, custom: null, ui: null, celebratedLevel: null, arcadeStats: null, deadlines: null }));
    const store = new CompanionStore({ dataDir: dir });
    const first = store.get();
    assert.equal(first.state.version, 2);
    assert.equal(first.state.pet, null);
    assert.equal(first.state.xp, 40);
    store.save({ pet: { popped: true, x: 3, y: 4, edge: 'left' }, bogus: 1 });
    const next = store.get().state;
    assert.deepEqual(next.pet, { popped: true, x: 3, y: 4, edge: 'left' });
    assert.equal(next.bogus, undefined);
    store.save({ pet: 'nope' });
    assert.deepEqual(store.get().state.pet, { popped: true, x: 3, y: 4, edge: 'left' }, 'an invalid pet patch is dropped');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Poses, faces and the petal ring
// ---------------------------------------------------------------------------------------------------------------
test('Kip has no legs at rest: only the special moves draw limbs', () => {
  for (const edge of ['bottom', 'left', 'right']) {
    for (const pose of ['idle', 'sleep', 'tucked']) assert.equal(Poses.bodyFor(pose, { edge }).frame, null, `${pose} on ${edge}`);
  }
  const walk = new Set(Array.from({ length: 6 }, (_, i) => Poses.bodyFor('walk', { step: i }).frame));
  assert.equal(walk.size, 6);
  assert.deepEqual([0, 1].map((s) => Poses.bodyFor('grow', { step: s }).frame), [6, 7], 'legs grow in before and retract after a walk');
  assert.notEqual(Poses.bodyFor('dangle', { edge: 'left' }).frame, Poses.bodyFor('dangle', { edge: 'right' }).frame);
  assert.ok(Poses.bodyFor('flying', { vx: 9999 }).rot === 28 && Poses.bodyFor('carried').frame !== null);
});

test('Kip’s face reacts, and stays composed during a focus session', () => {
  assert.equal(Poses.chooseFace({ dizzy: true, hovering: true }), 'dizzy');
  assert.equal(Poses.chooseFace({ pose: 'flying' }), 'carried');
  assert.equal(Poses.chooseFace({ petting: true, quiet: true }), 'playful');
  assert.equal(Poses.chooseFace({ hovering: true }), 'playful');
  assert.equal(Poses.chooseFace({ hovering: true, quiet: true }), null);
  assert.equal(Poses.chooseFace({ idleMs: Poses.IDLE_SLEEPY_MS, quiet: true }), null);
  assert.equal(Poses.chooseFace({ idleMs: Poses.IDLE_SLEEPY_MS }), 'sleepy');
  const { PET_FACES, renderPetFace } = require('../../src/renderer/kip/petFaces');
  for (const f of PET_FACES) assert.ok(renderPetFace(f).includes('pet-eyes'), `${f} has steerable eyes`);
});

test('the petals fan into free space without overlapping, and arrows walk round them', () => {
  const main = Poses.petalSet('main', { pomodoro: { active: true, left: 65 }, dueCards: 3, countdown: null });
  assert.equal(main.length, 8);
  assert.ok(!main.some((i) => /sticky/i.test(i.id)));
  assert.ok(main.some((i) => i.id === 'quickNote'), 'a quick note goes to today\'s journal');
  assert.equal(main.find((i) => i.id === 'togglePomodoro').sub, '1:05');
  assert.equal(main.find((i) => i.id === 'studyHub').sub, '3 due');
  assert.deepEqual(Poses.petalSet('timer', {}).map((i) => i.id), ['countdown', 'countdown', 'countdown', 'custom', 'back']);
  assert.ok(main.some((i) => i.id === 'tuck') && !main.some((i) => i.id === 'dockBack'), 'the ring tucks him away');
  const sizes = Poses.petalSet('size', {}).map((i) => i.id);
  assert.ok(sizes.includes('dockBack') && !sizes.includes('tuck'), 'right-click docks him back');
  assert.equal(Poses.petalSet('main', {}).find((i) => i.label === 'Focus').id, 'pomodoroSetup', 'idle, Focus opens the setup');
  assert.ok(Poses.petalSet('timer', { countdown: { left: 5 } }).some((i) => i.minutes === 0), 'a running timer can be stopped');
  for (const edge of ['bottom', 'left', 'right']) {
    for (const count of [4, 5, 8]) {
      const spots = Poses.petalLayout(count, edge);
      for (let i = 0; i < count; i += 1) {
        for (let j = i + 1; j < count; j += 1) assert.ok(Math.hypot(spots[i].x - spots[j].x, spots[i].y - spots[j].y) >= Poses.PETAL.width, `${edge} ${count}`);
        if (edge === 'bottom') assert.ok(spots[i].y <= 40, 'nothing blooms below the floor');
        if (edge === 'left') assert.ok(spots[i].x >= -40);
        if (edge === 'right') assert.ok(spots[i].x <= 40);
      }
    }
  }
  assert.equal(Poses.ringIndex(7, 'ArrowRight', 8), 0);
  assert.equal(Poses.ringIndex(0, 'ArrowLeft', 8), 7);
  assert.equal(Poses.ringIndex(3, 'End', 8), 7);
});

test('rubbing him counts as petting, a single pass does not, and eyes stay on the glass', () => {
  const rub = Poses.createRub();
  assert.equal([0, 20, 40, 60, 80, 100].some((x, i) => rub(x, i * 50)), false);
  const again = Poses.createRub();
  assert.equal([0, 30, 0, 30, 0, 30, 0].some((x, i) => again(x, i * 80)), true);
  assert.deepEqual(Poses.eyeOffset(9999, -9999), { x: 4, y: -3 });
});

test('petting needs a settled Kip: dragging him out of his card throws no hearts', () => {
  const strokes = (petting, from, buttons = 0) => [0, 30, 0, 30, 0, 30, 0].filter((x, i) => petting.move(x, from + i * 80, buttons)).length;
  const petting = Poses.createPetting(0);
  assert.equal(strokes(petting, 0), 0, 'not the moment he appears');
  petting.pose('carried', 100);
  assert.equal(strokes(petting, 2000), 0, 'not while carried, however the pointer swings');
  petting.pose('flying', 3000);
  petting.pose('grow', 3200);
  assert.equal(strokes(petting, 3300), 0, 'not while landing');
  petting.pose('idle', 4000);
  assert.equal(strokes(petting, 4100), 0, 'not straight after landing');
  assert.equal(strokes(petting, 6000, 1), 0, 'not with the button held');
  assert.equal(strokes(petting, 7000), 1, 'a rub once he has settled');
});

test('macOS keeps him under the drag level so dropped text and pictures can reach him', () => {
  // AppKit window levels; a drag travels at 500 and is never offered to a window above it.
  const LEVELS = { 'pop-up-menu': 101, 'screen-saver': 1000 };
  for (const [platform, expected] of [['darwin', 'pop-up-menu'], ['win32', 'screen-saver']]) {
    const { pet, calls } = makeEnv({ platform });
    pet.popOut();
    const used = calls.filter((c) => c[0] === 'setAlwaysOnTop').map((c) => c[2]);
    assert.deepEqual(used, [expected], platform);
    if (platform === 'darwin') assert.ok(used.every((level) => LEVELS[level] < 500));
    pet.destroy();
  }
  // Re-raising him after the colour picker must use the same level.
  assert.ok(!/setAlwaysOnTop\(true, 'screen-saver'\)/.test(read('src/main/kipPet.js')));
});

// ---------------------------------------------------------------------------------------------------------------
// Text, platform parity and page safety
// ---------------------------------------------------------------------------------------------------------------
test('shortcuts show only the running OS’s keys and no UI string hedges between systems', () => {
  assert.equal(Platform.formatShortcut('Mod+Shift+K', 'win32'), 'Ctrl+Shift+K');
  assert.equal(Platform.formatShortcut('Mod+Shift+K', 'darwin'), '⇧⌘K');
  assert.equal(Platform.formatShortcut('Mod+Alt+K', 'win32'), 'Ctrl+Alt+K');
  assert.equal(Platform.formatShortcut('Mod+Alt+K', 'darwin'), '⌥⌘K');
  const files = ['src/main/kipPet.js', 'src/main/kipMotion.js', 'src/main/colorPicker.js', 'src/renderer/kipPet/petals.js', 'src/renderer/kipPet/tools.js', 'src/renderer/features/today/kipPetUtilities.js', 'src/shared/kipReminders.js', 'src/main/ipc/kipPet.js', 'src/renderer/features/today/kipPetBridge.js', 'src/renderer/kipPet/page.js', 'src/renderer/kipPet/poses.js', 'src/renderer/kipPet.html'];
  for (const f of files) {
    const src = read(f);
    assert.ok(!/Ctrl\s*\/\s*Cmd|Cmd\s*\/\s*Ctrl|\(Windows\)|\(macOS\)/i.test(src), `${f} hedges between operating systems`);
    assert.ok(!/[–—]/.test(src), `${f} contains an em or en dash`);
  }
  const topbar = require('../../src/main/topbar');
  const tpl = JSON.stringify(topbar.buildApplicationMenuTemplate({}));
  assert.ok(tpl.includes('CmdOrCtrl+Shift+K') && tpl.includes('CmdOrCtrl+Alt+K') && tpl.includes('CmdOrCtrl+Alt+Shift+K'), 'accelerators use CommandOrControl so they match the displayed label');
});

test('the pet page is offline, inline-script free and sandboxed like the rest of the app', () => {
  const html = read('src/renderer/kipPet.html');
  assert.match(html, /script-src 'self'/);
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /object-src 'none'/);
  assert.match(html, /base-uri 'none'/);
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), 'no inline scripts');
  assert.ok(!/https?:\/\//i.test(html.replace(/<meta[^>]*>/g, '')), 'no remote URLs');
  const main = readSourceGroup('main');
  assert.ok(!/webviewTag\s*:\s*true|nodeIntegrationInSubFrames\s*:\s*true|sandbox\s*:\s*false/.test(main));
  const src = read('src/main/kipPet.js');
  assert.ok(!/require\(\s*['"]electron['"]\s*\)/.test(src), 'electron objects are injected');
  const page = read('src/renderer/kipPet/page.js') + read('src/renderer/kipPet/tools.js');
  assert.ok(!/\.path\b|webkitGetAsEntry|getAsFile|FileReader|readAsText/.test(page), 'a dropped path is never read');
  assert.match(page, /IMAGE_MIMES\.includes\(f\.type\)[^;]*f\.size <= MAX_IMAGE_BYTES/, 'only a small picture is ever read');
  assert.deepEqual([...page.matchAll(/getData\('([^']+)'\)/g)].map((m) => m[1]).sort(), ['text/plain', 'text/uri-list']);
  assert.ok(!/\beval\(|new Function\(/.test(page));
  const css = read('src/renderer/styles/24-kip-pet.css');
  assert.match(css, /html:has\(> body\.pk-kip-pet\),\s*body\.pk-kip-pet \{[^}]*background: transparent/, 'no background behind him');
});

test('pet IPC: the main window and Kip can only call their own channels', () => {
  const ipcSrc = read('src/main/ipc/kipPet.js');
  for (const ch of ['popOut', 'toggle', 'openMenu', 'publish', 'bridgeReady', 'yank']) {
    assert.match(ipcSrc, new RegExp(`kipPet:${ch}'[^\\n]*fromMain`), `${ch} is main-window only`);
  }
  for (const ch of ['action', 'moveBy', 'activate', 'release', 'setPrefs', 'setRegions']) {
    assert.match(ipcSrc, new RegExp(`kipPet:${ch}'[^\\n]*fromPet`), `${ch} is pet only`);
  }
});

// ---------------------------------------------------------------------------------------------------------------
// Art
// ---------------------------------------------------------------------------------------------------------------
test('desktop Kip art stays small, metadata free and cut into whole frames', () => {
  const dir = path.join(ROOT, 'assets', 'kip-pet');
  let total = 0;
  const info = {};
  for (const name of fs.readdirSync(dir)) {
    const buf = fs.readFileSync(path.join(dir, name));
    assert.match(name, /\.png$/);
    assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    for (let at = 8; at < buf.length; at += 12 + buf.readUInt32BE(at)) {
      const chunk = buf.toString('latin1', at + 4, at + 8);
      assert.ok(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(chunk), `${name} carries ${chunk}`);
    }
    assert.ok(buf.length <= 256 * 1024, `${name} is ${buf.length} bytes`);
    total += buf.length;
    info[name] = { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  assert.ok(total <= 700 * 1024, `desktop Kip art totals ${total} bytes`);
  const limbs = info['kip_limbs.png'];
  assert.equal(limbs.w % Poses.SHEET.cols, 0);
  assert.equal(limbs.h % Poses.SHEET.rows, 0);
  const cellRatio = (limbs.w / Poses.SHEET.cols) / (limbs.h / Poses.SHEET.rows);
  assert.ok(Math.abs(cellRatio - Poses.SHEET.frameW / Poses.SHEET.frameH) < 0.01, 'limb cells keep the frame aspect');
  assert.equal(info['kip_sparks.png'].w, info['kip_sparks.png'].h * 2, 'a heart and a star');
  assert.ok(info['kip_visor.png'].w > info['kip_visor.png'].h);
  assert.equal(path.basename(Poses.SHEET.src), 'kip_limbs.png');
  assert.ok(fs.existsSync(path.join(ROOT, 'src', 'renderer', Poses.SHEET.src)), 'sheet path resolves from the pet page');
});

test('a carry that is cut short never leaves Kip click-through', async () => {
  const cursor = { x: 600, y: 400 };
  const { pet } = makeEnv({ cursor });
  pet.popOut();
  assert.equal(pet.yank().success, true);
  pet.setSize('large'); // stops the motion midway, with no release from any page
  const body = pet.getState().body;
  Object.assign(cursor, { x: body.x + body.width / 2, y: body.y + body.height / 2 });
  await new Promise((r) => setTimeout(r, 250));
  assert.equal(pet.getWindow().ignore, false, 'he catches the mouse again');
  pet.destroy();
});
