'use strict';
// Desktop Kip's utilities: throwing physics, what may be dropped on him, class and eye-break timing,
// the countdown, the colour picker and the focus look.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { EventEmitter } = require('node:events');

const ROOT = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const Physics = require('../../src/main/kipPhysics');
const R = require('../../src/shared/kipReminders');
const Screen = require('../../src/renderer/kip/pomodoroScreen');
const { createColorPicker, MAC_PERMISSION } = require('../../src/main/colorPicker');

const BOUNDS = { minX: 0, maxX: 1000, minY: 0, maxY: 600 };

test('release speed comes from the last moments of the drag, and holding still means no throw', () => {
  const samples = [0, 20, 40, 60].map((t) => ({ t, x: t * 2, y: -t }));
  assert.deepEqual(Physics.releaseVelocity(samples, 60), { vx: 2000, vy: -1000 });
  assert.deepEqual(Physics.releaseVelocity(samples, 400), { vx: 0, vy: 0 });
  assert.deepEqual(Physics.releaseVelocity([{ t: 0, x: 0, y: 0 }], 0), { vx: 0, vy: 0 });
  assert.equal(Physics.releaseVelocity([{ t: 0, x: 0, y: 0 }, { t: 10, x: 99999, y: 0 }], 10).vx, Physics.MAX_SPEED);
});

test('he falls, bounces off walls and floor, loses energy and settles', () => {
  let s = { x: 500, y: 100, vx: 1500, vy: -400 };
  const hits = [];
  let frames = 0;
  while (!s.rest && frames < 1000) {
    s = Physics.step(s, 1 / 60, BOUNDS);
    if (s.impact > 220) hits.push([s.side, s.impact]);
    assert.ok(s.x >= 0 && s.x <= 1000 && s.y >= 0 && s.y <= 600);
    frames += 1;
  }
  assert.ok(s.rest && s.y === 600, `settled after ${frames} frames`);
  assert.ok(hits.some((h) => h[0] === 'right') && hits.some((h) => h[0] === 'floor'));
  const floor = hits.filter((h) => h[0] === 'floor').map((h) => h[1]);
  assert.ok(floor.length > 1 && floor[1] < floor[0], 'each bounce is smaller');
});

test('only a gentle release near a side, off the floor, clings', () => {
  assert.equal(Physics.clingSide({ x: 5, y: 200, vx: 0, vy: 0 }, BOUNDS), 'left');
  assert.equal(Physics.clingSide({ x: 995, y: 200, vx: 0, vy: 0 }, BOUNDS), 'right');
  assert.equal(Physics.clingSide({ x: 5, y: 200, vx: 900, vy: 0 }, BOUNDS), null);
  assert.equal(Physics.clingSide({ x: 5, y: 598, vx: 0, vy: 0 }, BOUNDS), null);
  assert.equal(Physics.clingSide({ x: 500, y: 200, vx: 0, vy: 0 }, BOUNDS), null);
});

test('a drop keeps text and web links and refuses files and paths', () => {
  assert.deepEqual(R.safeDropText('  Read chapter 4 \n and 5 '), { kind: 'text', text: 'Read chapter 4 and 5' });
  assert.deepEqual(R.safeDropText('https://example.com/a?b=1'), { kind: 'url', text: 'https://example.com/a?b=1' });
  for (const bad of ['file:///C:/Users/me/a.pdf', 'C:\\Users\\me\\notes.txt', 'd:/x', '\\\\server\\share', '/Users/me/x', '/home/me/x', '~/secret', '"C:\\a b\\c.txt"', 'ok\n/etc/passwd', '', '   ', null, 42]) {
    assert.equal(R.safeDropText(bad), null, String(bad));
  }
  assert.equal(R.safeDropText('x'.repeat(5000)).text.length, R.MAX_TEXT);
});

test('the next class is mentioned only in the ten minutes before it starts', () => {
  const courses = [
    { subject: 'IT', courseNumber: '6008', title: 'Networks', meetings: [{ days: ['SUN', 'TUE'], beginTime: '0900', locationLabel: '36.101' }] },
    { subject: 'EN', courseNumber: '5001', title: 'English', meetings: [{ days: ['SUN'], beginTime: '09:30' }] },
  ];
  const at = (h, m) => new Date(2026, 11, 6, h, m); // a Sunday
  assert.equal(R.nextClass({ courses }, at(8, 40)), null);
  const soon = R.nextClass({ courses }, at(8, 52));
  assert.deepEqual([soon.code, soon.minutes, soon.location], ['IT6008', 8, '36.101']);
  assert.equal(R.nextClass({ courses }, at(9, 0)), null);
  assert.equal(R.nextClass({ courses }, at(9, 25)).code, 'EN5001');
  assert.equal(R.nextClass({ courses }, new Date(2026, 11, 7, 8, 55)), null, 'not on Monday');
  assert.equal(R.nextClass(null, at(8, 55)), null);
  const moodle = [{ id: 4, shortname: 'IT-6008-S1', fullname: 'Networks' }];
  assert.equal(R.matchCourse(moodle, 'IT6008').id, 4);
  assert.equal(R.matchCourse(moodle, 'XX1000'), null);
  assert.equal(R.matchCourse(moodle, ''), null);
});

test('an eye break is due every twenty minutes of focus, and countdowns take a preset or custom minutes', () => {
  assert.deepEqual([0, 1199, 1200, 2400].map(R.eyeBreaksDue), [0, 0, 1, 2]);
  assert.deepEqual([0, 181, 2.5, 'x'].map((m) => R.startCountdown(m)), [null, null, null, null]);
  assert.equal(R.startCountdown(7, 0).totalSec, 420, 'a custom duration');
  const c = R.startCountdown(5, 1000);
  assert.equal(R.countdownLeft(c, 1000), 300);
  assert.equal(R.countdownLeft(c, 999999999), 0);
  assert.equal(R.countdownLeft(null), 0);
});

test('a countdown shows on his screen, and the Pomodoro takes priority over it', () => {
  const view = Screen.timeScreen({ active: false }, { endTs: 100000 + 299000, totalSec: 300 }, 100000);
  assert.deepEqual([view.phaseText, view.timeText, view.sub], ['TIMER', '04:59', 'COUNTDOWN']);
  assert.equal(Screen.timeScreen({ active: false }, { endTs: 1, totalSec: 300 }, 100000), null);
  assert.equal(Screen.timeScreenFrom({ active: true, phase: 'focus', left: 60, total: 100 }, { left: 5, total: 300 }).phaseText, 'FOCUS');
});

function pickerEnv({ empty = false, platform = 'win32' } = {}) {
  const wins = [];
  const copied = [];
  class Win extends EventEmitter {
    constructor(opts) {
      super();
      this.opts = opts;
      this.webContents = Object.assign(new EventEmitter(), { send() {} });
      wins.push(this);
    }
    setAlwaysOnTop() {}
    setBounds() {}
    loadURL() { queueMicrotask(() => this.webContents.emit('did-finish-load')); }
    show() {}
    focus() {}
    isDestroyed() { return Boolean(this.gone); }
    destroy() { this.gone = true; this.emit('closed'); }
  }
  const display = { id: 1, scaleFactor: 1.5, bounds: { x: 0, y: 0, width: 100, height: 80 } };
  const picker = createColorPicker({
    BrowserWindow: Win,
    screen: { getCursorScreenPoint: () => ({ x: 1, y: 1 }), getDisplayNearestPoint: () => display },
    desktopCapturer: { getSources: async () => [{ display_id: '1', thumbnail: { isEmpty: () => empty, toDataURL: () => 'data:image/png;base64,AA' } }] },
    clipboard: { writeText: (t) => copied.push(t) },
    rootDir: ROOT,
    preloadPath: 'preload.js',
    platform,
  });
  return { picker, wins, copied };
}

test('the colour picker copies a hex value, validates it and keeps the capture off disk', async () => {
  const { picker, wins, copied } = pickerEnv();
  const done = picker.start();
  await new Promise((r) => setImmediate(r));
  assert.equal(wins[0].opts.webPreferences.sandbox, true);
  assert.equal(wins[0].opts.webPreferences.contextIsolation, true);
  assert.equal((await picker.pick('red')).success, false);
  assert.equal((await picker.pick('#1a2b3c')).success, true);
  assert.deepEqual(copied, ['#1A2B3C']);
  assert.equal((await done).hex, '#1A2B3C');
  assert.equal(wins[0].gone, true);
  const src = read('src/main/colorPicker.js') + read('src/renderer/colorPicker.js');
  assert.ok(!/writeFile|require\('fs'\)|fetch\(|XMLHttpRequest/.test(src));
  const html = read('src/renderer/colorPicker.html');
  assert.match(html, /script-src 'self'/);
  assert.match(html, /connect-src 'none'/);
});

test('Escape or a failed capture closes the picker, with permission help only on macOS', async () => {
  const { picker, wins } = pickerEnv();
  const done = picker.start();
  await new Promise((r) => setImmediate(r));
  picker.cancel();
  assert.equal((await done).success, false);
  assert.equal(wins[0].gone, true);
  assert.equal((await pickerEnv({ empty: true, platform: 'darwin' }).picker.start()).message, MAC_PERMISSION);
  const win = (await pickerEnv({ empty: true }).picker.start()).message;
  assert.ok(win && !/System Settings|macOS/.test(win));
});

test('focus keeps the look that was picked, with a visor before headphones unlock, and review stays in Study Hub', () => {
  const src = read('src/renderer/features/today/kipPetUtilities.js');
  const window = { PolyKitKipReminders: R, PolyKitKipData: { KIP_ACCESSORIES: { headphones: { unlockLevel: 11 } } } };
  new Function('window', src)(window); // eslint-disable-line no-new-func
  const state = { pomodoro: { active: true, paused: false, phase: 'focus' }, studyHubStats: { dueCount: 4 } };
  const utils = window.PolyKitKipPetUtilities.create({ appCtx: { state, polykit: {}, api: {} }, speak() {}, changed() {}, isPopped: () => true });
  const low = utils.extras(2, { accessories: {} });
  assert.deepEqual([low.quiet, low.visor, Boolean(low.custom.accessories.headphones), low.dueCards], [true, true, false, 4]);
  for (const headphones of [false, true]) {
    const high = utils.extras(12, { accessories: { headphones } });
    assert.deepEqual([high.visor, high.custom.accessories], [false, { headphones }], 'unlocked is not worn');
  }
  state.pomodoro.phase = 'short_break';
  assert.equal(utils.extras(12, { accessories: {} }).quiet, false);
  assert.ok(!/gradeCard|reviewCard|polykit\.study\./.test(src), 'no review flow outside Study Hub');
});
