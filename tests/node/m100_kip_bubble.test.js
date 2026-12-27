'use strict';

// Desktop Kip's speech bubble is never cut off, and a refused colour pick leads to the right settings.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { EventEmitter } = require('events');
const { createKipPet } = require('../../src/main/kipPet');
const Geometry = require('../../src/main/kipGeometry');
const { createColorPicker } = require('../../src/main/colorPicker');
const Poses = require('../../src/renderer/kipPet/poses');
const { Bubble } = require('../../src/renderer/kip/bubble');

const ROOT = path.join(__dirname, '..', '..');

const SCREEN = 1470;
const WORK_AREA = { x: 0, y: 33, width: SCREEN, height: 840 };

function viewAt(screenX, screenY = 500) {
  return {
    left: Math.max(0, WORK_AREA.x - screenX) + 6,
    right: Math.min(Geometry.WINDOW.width, WORK_AREA.x + WORK_AREA.width - screenX) - 6,
    top: Math.max(0, WORK_AREA.y - screenY) + 6,
  };
}

function openBubble(t) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const makeEl = () => {
    const el = {
      hidden: false,
      className: '',
      textContent: '',
      dataset: {},
      style: {},
      offsetWidth: 220,
      offsetHeight: 72,
      offsetTop: 0,
      classList: { toggle() {}, add() {}, remove() {} },
      addEventListener() {},
      setAttribute() {},
      querySelector: () => null,
      replaceChildren() {},
      append() {},
      remove() {},
      contains: () => false,
      getContext: () => ({
        clearRect() {},
        fillRect() {},
        fillStyle: '',
        globalAlpha: 1,
      }),
    };
    Object.defineProperty(el, 'offsetWidth', {
      get: () => Math.min(240, parseInt(el.style.maxWidth || '240', 10)),
      configurable: true,
    });
    return el;
  };
  const doc = { createElement: makeEl, activeElement: null };
  const origDoc = globalThis.document;
  const origRO = globalThis.ResizeObserver;
  globalThis.document = doc;
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  t.after(() => {
    globalThis.document = origDoc;
    globalThis.ResizeObserver = origRO;
  });
  const bubble = new Bubble({ host: makeEl(), live: makeEl() });
  return bubble;
}

const inside = ([left, right], view) => left >= view.left && right <= view.right;

test('tucked at either side, the whole bubble is on the visible half of his window', () => {
  for (const size of Object.keys(Geometry.SIZES)) {
    const scale = Geometry.scaleOf(size);
    for (const side of ['left', 'right']) {
      const body = Geometry.tuckedBody({ x: 400, y: 400 }, side, WORK_AREA, size, 'darwin', Geometry.TUCK.speak);
      const win = Geometry.windowFor(body, size);
      const view = viewAt(win.x, win.y);
      const wall = (side === 'left' ? WORK_AREA.x : WORK_AREA.x + WORK_AREA.width) - win.x;
      const reach = (Geometry.TUCK.speak + 13) * scale;
      const edge = side === 'left' ? wall + reach : wall - reach;
      const spot = Poses.bubbleSpot({ side, edge, mouth: 320, head: 240, middle: Geometry.STAND.x, view });
      assert.ok(spot.maxWidth >= 140, `${size}/${side}: readable maxWidth (${spot.maxWidth})`);
      const w = Math.min(250, spot.maxWidth);
      const [left] = spot.at(w, 90);
      assert.ok(inside([left, left + w], view), `${size}/${side}: [${left}, ${left + w}] in [${view.left}, ${view.right}]`);
    }
  }
});

test('the bubble follows when he slides while it is showing', (t) => {
  const bubble = openBubble(t);
  const placeAt = (screenX) => {
    const view = viewAt(screenX);
    const spot = Poses.bubbleSpot({ side: '', edge: 0, mouth: 320, head: 240, middle: Geometry.STAND.x, view });
    return {
      view,
      spot: {
        ...spot,
        place(el, w, h) {
          const [x, y] = spot.at(w, h);
          el.style.left = `${Math.round(x)}px`;
          el.style.top = `${Math.round(y)}px`;
        },
      },
    };
  };
  const first = placeAt(600);
  bubble.show({ talking: false }, { kind: 'say', text: 'Hello', scale: 2, ...first.spot });
  const moved = placeAt(SCREEN - 230);
  bubble.refit(moved.spot);
  const left = parseInt(bubble.el.style.left, 10);
  const width = bubble.body.offsetWidth;
  assert.ok(inside([left, left + width], moved.view), `[${left}, ${left + width}] in [${moved.view.left}, ${moved.view.right}]`);
  const pageSrc = fs.readFileSync(path.join(ROOT, 'src', 'renderer', 'kipPet', 'page.js'), 'utf8');
  assert.match(pageSrc, /window\.screenX !== S\.shownAt[\s\S]{0,120}bubble\.refit\(bubbleSpot\(\)\)/);
  bubble.dispose();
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
  const restEdge = rightEdge();
  assert.ok(restEdge > SCREEN, 'tucked at rest');
  pet.say('CS101 starts in 9 min.', null, { urgent: true });
  t.mock.timers.tick(500);
  const speakEdge = rightEdge();
  assert.ok(speakEdge < restEdge, 'leans further out to say it');
  screen.emit('display-metrics-changed');
  t.mock.timers.tick(1000);
  assert.equal(rightEdge(), speakEdge, 'still leaning out after display change');
  t.mock.timers.tick(20000);
  t.mock.timers.tick(500); // the slide back
  assert.equal(rightEdge(), restEdge, 'and back to his edge afterwards');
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
