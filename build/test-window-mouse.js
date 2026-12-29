'use strict';

// Proves with the computer's own mouse, on macOS and Windows, that what covers the top of PolyKit gets the mouse there: a
// game over the page or in full screen, one of PolyKit's dialogs, whatever an addon lays over the window. And that the
// toolbar moves the window as soon as it can be seen. A page test cannot show this: its events skip the window's own areas.
//   node build/test-window-mouse.js        runs PolyKit from its source

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { sleep, until, inWindow, loaded } = require('./mac-app-driver');
const { mouse } = require('./real-mouse');

const PORT = 9333;
const isMac = process.platform === 'darwin';
const page = (js) => inWindow(PORT, `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); ${js} })()`);
/** Where a place in the page is for the system. */
const place = (js) => page(`const k = ${isMac ? 1 : 'devicePixelRatio'}; const [x, y] = ${js}; return [Math.round((screenX + (outerWidth - innerWidth) / 2 + x) * k), Math.round((screenY + y) * k)];`);

/** Presses at each height, in three places across, and answers with the presses the page did not hear of. */
async function deafAt(heights) {
  const deaf = [];
  for (const across of [0.03, 0.4, 0.8]) {
    for (const y of heights) {
      await page("window.felt ||= addEventListener('pointerdown', (e) => { window.lastPress = [e.clientX, e.clientY]; }, true) || true; window.lastPress = null;");
      const [px, py] = await place(`[innerWidth * ${across}, ${y}]`);
      mouse([['move', px - 6, py], ['move', px, py], ['wait', 120], ['down'], ['up'], ['wait', 200]]);
      const at = await page('return window.lastPress');
      if (!at || Math.abs(at[1] - y) > 2) deaf.push(`${Math.round(across * 100)}% across, ${y} from the top`);
    }
  }
  return deaf;
}

async function drag() {
  const from = await page('return [screenX, screenY]');
  const [x, y] = await place('[innerWidth * 0.45, 26]');
  mouse([['move', x, y], ['wait', 200], ['down'], ['wait', 100], ...[10, 25, 45, 60].map((d) => ['move', x + d, y + d]), ['wait', 150], ['up'], ['wait', 500]]);
  const to = await page('return [screenX, screenY]');
  return from[0] !== to[0] || from[1] !== to[1];
}

const TOP = [50, 40, 26, 14, 6];
const COVERS = {
  'a game over the page': ["window.game = PolyKitStage.open({ label: 'Game', content: document.createElement('p'), onDismiss: () => false });", 'game.close();'],
  'a game in full screen': ["window.game = PolyKitStage.open({ label: 'Game', content: document.createElement('p'), onDismiss: () => false, fullScreen: true }); await wait(4000);", 'game.close(); await wait(4000);'],
  'a dialog': ["window.sheet = document.createElement('div'); sheet.className = 'sheet-backdrop'; document.body.append(sheet);", 'sheet.remove();'],
  'a layer of an addon, inside its page': ["window.layer = document.createElement('div'); layer.style.cssText = 'position: fixed; inset: 0; z-index: 9000; background: teal'; document.getElementById('app-shell').append(layer);", 'layer.remove();'],
};

async function main() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-mouse-'));
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ autostart: false, auto_update: false, mcp: { enabled: false } }));
  const env = { ...process.env, POLYKIT_DATA_DIR: dataDir };
  delete env.ELECTRON_RUN_AS_NODE;
  const app = spawn(require('electron'), [path.join(__dirname, '..'), `--remote-debugging-port=${PORT}`], { env, stdio: 'ignore' });
  let failed = 0;
  const check = async (name, fn) => {
    try {
      await fn();
      console.log(`  ✓ ${name}`);
    } catch (err) {
      failed += 1;
      console.log(`  ✗ ${name}\n    ${err.message}`);
    }
  };
  try {
    await loaded(PORT);
    await until('the toolbar', () => page("return Boolean(window.PolyKitStage && document.querySelector('.toolbar')?.offsetWidth)").catch(() => false), 20000);
    await sleep(2000);
    console.log(`[window mouse test] ${os.version()} ${os.release()}`);
    await check('the toolbar moves the window, and the page below it gets the mouse', async () => {
      assert.deepEqual(await deafAt([200]), []);
      assert.ok(await drag());
    });
    for (const [name, [cover, uncover]] of Object.entries(COVERS)) {
      await check(`${name} gets the mouse up to the top, and the window moves again after it`, async () => {
        await page(`${cover} await wait(400);`);
        const deaf = await deafAt(TOP);
        await page(`${uncover} await wait(400);`);
        assert.deepEqual(deaf, [], 'the mouse did not arrive');
        assert.ok(await drag(), 'the toolbar does not move the window');
      });
    }
  } finally {
    app.kill();
  }
  if (failed) throw new Error(`${failed} failed`);
}

main().then(() => process.exit(0), (err) => {
  console.error(err.message);
  process.exit(1);
});
