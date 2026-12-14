'use strict';

// Desktop Kip's speech bubble is never cut off, and a refused colour pick leads to the right settings.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { EventEmitter } = require('events');
const { createKipPet } = require('../../src/main/kipPet');
const { createColorPicker } = require('../../src/main/colorPicker');

const ROOT = path.join(__dirname, '..', '..');

const source = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'renderer', 'kipPet', 'tools.js'), 'utf8');
const SCREEN = 1470;

function open(t, screenX) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const element = () => ({ hidden: false, style: { setProperty() {} }, classList: { toggle() {}, remove() {} }, addEventListener() {}, setAttribute() {}, querySelector: () => null, replaceChildren() {} });
  const bubble = Object.assign(element(), { hidden: true, offsetHeight: 90, offsetTop: 142 });
  Object.defineProperty(bubble, 'offsetWidth', { get: () => parseInt(bubble.style.maxWidth || '250', 10) });
  const window = { screenX, screenY: 500, screen: { availLeft: 0, availTop: 33, availWidth: SCREEN } };
  window.PolyKitKipReminders = { MAX_SPEECH_MS: 10000 };
  vm.runInNewContext(source, { window, document: { createElement: element }, setTimeout, clearTimeout, setInterval, clearInterval });
  const tools = window.PolyKitKipPetTools.create({ bubble, input: Object.assign(element(), { hidden: true }), sparks: element(), scale: () => 1, onChange() {}, onAct() {} });
  /** The bubble's left and right edges, in window coordinates. */
  const edges = () => [parseInt(bubble.style.left, 10) - bubble.offsetWidth / 2, parseInt(bubble.style.left, 10) + bubble.offsetWidth / 2];
  return { tools, window, edges };
}

const inside = ([left, right], screenX) => left >= Math.max(0, -screenX) && right <= Math.min(460, SCREEN - screenX);

test('tucked at either side, the whole bubble is on the visible half of his window', (t) => {
  for (const screenX of [SCREEN - 230, -230]) {
    const { tools, edges } = open(t, screenX);
    tools.say('Allow PolyKit in System Settings.', 6000, null, 'Colour picker');
    assert.ok(inside(edges(), screenX), `${screenX}: ${edges()}`);
    t.mock.timers.reset();
  }
});

test('the bubble follows when he slides while it is showing', (t) => {
  const { tools, window, edges } = open(t, 600);
  tools.say('Hello', 6000);
  window.screenX = SCREEN - 230;
  t.mock.timers.tick(200);
  assert.ok(inside(edges(), window.screenX), String(edges()));
});

test('a screen or work area change does not send a tucked Kip back in the middle of a message', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'] });
  const workArea = { x: 0, y: 33, width: SCREEN, height: 840 };
  const screen = Object.assign(new EventEmitter(), {
    getPrimaryDisplay: () => ({ workArea }),
    getDisplayNearestPoint: () => ({ workArea }),
    getCursorScreenPoint: () => ({ x: 0, y: 0 }),
  });
  class Window extends EventEmitter {
    constructor(opts) { super(); this.bounds = opts; this.webContents = Object.assign(new EventEmitter(), { send() {} }); }
    setBounds(b) { this.bounds = b; }
    getBounds() { return this.bounds; }
    setAlwaysOnTop() {}
    setIgnoreMouseEvents() {}
    loadURL() {}
    destroy() {}
  }
  const pet = createKipPet({ BrowserWindow: Window, screen, getMainWindow: () => null, companionStore: { get: () => ({ state: {} }), save: () => {} }, rootDir: ROOT, preloadPath: 'preload.js', env: { POLYKIT_E2E: '1' }, platform: 'darwin' });
  const rightEdge = () => pet.getState().body.x + pet.getState().body.width;
  pet.popOut();
  pet.tuck(true);
  t.mock.timers.tick(500);
  pet.say('CS101 starts in 9 min.', null, { urgent: true });
  t.mock.timers.tick(500);
  assert.equal(rightEdge(), SCREEN, 'all the way out to say it');
  screen.emit('display-metrics-changed');
  t.mock.timers.tick(1000);
  assert.equal(rightEdge(), SCREEN, 'still out');
  t.mock.timers.tick(10000);
  t.mock.timers.tick(500); // the slide
  assert.ok(rightEdge() > SCREEN, 'and back to his edge afterwards');
  pet.destroy();
});

test('a refused screen capture opens the Screen Recording settings, on macOS only', async () => {
  for (const platform of ['darwin', 'win32']) {
    const opened = [];
    const picker = createColorPicker({
      screen: { getCursorScreenPoint: () => ({ x: 0, y: 0 }), getDisplayNearestPoint: () => ({ id: 1, scaleFactor: 1, bounds: { width: 10, height: 10 } }) },
      desktopCapturer: { getSources: async () => [] },
      shell: { openExternal: async (url) => { opened.push(url); } },
      rootDir: ROOT, platform,
    });
    assert.equal((await picker.start()).success, false);
    assert.equal(opened.length, platform === 'darwin' ? 1 : 0, platform);
    if (opened.length) assert.match(opened[0], /Privacy_ScreenCapture$/);
  }
});
