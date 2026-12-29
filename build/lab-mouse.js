'use strict';
// Lab: where does the real mouse reach the page?
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { sleep, until, inWindow, loaded } = require('./mac-app-driver');
const { mouse } = require('./real-mouse');
const { addCloseTestAddon } = require('./close-test-addon');
const PORT = 9333, ROOT = path.join(__dirname, '..');
const page = (js) => inWindow(PORT, `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); ${js} })()`);
const FEEL = "if (!window.felt) { window.felt = []; for (const t of ['pointermove','pointerdown','click']) addEventListener(t, (e) => felt.push([t, e.clientX, e.clientY]), true); } felt.length = 0;";
async function feel(name, ys, xs = [0.5]) {
  await page(FEEL);
  const w = await page('return { x: screenX, y: screenY, w: innerWidth, h: innerHeight, ow: outerWidth, oh: outerHeight, sh: screen.height, avail: screen.availTop, dpr: devicePixelRatio, focus: document.hasFocus() }');
  const k = process.platform === 'darwin' ? 1 : w.dpr;
  const out = [];
  for (const fx of xs) for (const y of ys) {
    await page('felt.length = 0');
    const at = [Math.round((w.x + w.w * fx) * k), Math.round((w.y + y) * k)];
    mouse([['move', at[0] - 8, at[1]], ['move', at[0], at[1]], ['wait', 150], ['down'], ['up'], ['wait', 250]]);
    const got = await page('return felt');
    out.push(`${fx === 0.5 ? '' : `x${fx} `}y${y}:${got.some((g) => g[0] === 'pointermove') ? 'm' : '-'}${got.some((g) => g[0] === 'pointerdown') ? 'd' : '-'}${got.some((g) => g[0] === 'click') ? 'c' : '-'}${got.length ? `@${Math.round(got.at(-1)[2])}` : ''}`);
  }
  console.log(`== ${name} ${JSON.stringify(w)}\n   ${out.join('  ')}`);
}
const shot = (n) => { if (process.platform === 'darwin') spawnSync('screencapture', ['-x', `${process.env.RUNNER_TEMP || '/tmp'}/${n}.png`]); };
(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-mouse-'));
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ autostart: false, auto_update: false, mcp: { enabled: false } }));
  addCloseTestAddon(data);
  const env = { ...process.env, POLYKIT_DATA_DIR: data }; delete env.ELECTRON_RUN_AS_NODE;
  const app = spawn(require('electron'), [ROOT, `--remote-debugging-port=${PORT}`], { env, stdio: 'inherit' });
  try {
    await loaded(PORT);
    await until('addon', () => page('return Boolean(window.closeTest)').catch(() => false), 20000);
    await sleep(1500);
    console.log(process.platform, os.release());
    await page('window.focus()');
    const Y = [100, 60, 50, 40, 30, 26, 20, 14, 10, 6, 4, 3, 2, 1, 0];
    await feel('page', [200, 26, 100]);
    await page("closeTest.play(); await wait(500)");
    await feel('stage over the page', Y, [0.5]);
    await page("PolyKitStage.close(); window.h = PolyKitStage.open({ label: 'x', content: Object.assign(document.createElement('div'), { textContent: 'full' }), fullScreen: true }); await wait(4000)");
    shot('full');
    await feel('stage full screen, down from below', Y, [0.5]);
    shot('full-top');
    await feel('stage full screen, again', [...Y].reverse(), [0.5]);
    mouse([['move', 500, 300], ['wait', 2500]]); await feel('stage full screen, after a rest', [40, 20, 6, 4]);
    mouse([['move', 500, 0], ['wait', 1500]]); shot('menu'); console.log('frontmost', spawnSync('osascript', ['-e', 'tell application "System Events" to get {name, size, position} of every window of (first process whose frontmost is true)'], { encoding: 'utf8' }).stdout);
    for (const y of [28, 34, 45, 58, 62, 66, 70]) await feel('with the menu down, ' + y, [y]);
    await page('h.close(); await wait(4000)');
    await feel('page again', [200, 26]);
    const before = await page('return [screenX, screenY]');
    const w = await page('return [screenX + innerWidth / 2, screenY + 26, devicePixelRatio]'); const k = process.platform === 'darwin' ? 1 : w[2];
    mouse([['move', w[0] * k, w[1] * k], ['down'], ['wait', 100], ...[10, 20, 40, 60].map((d) => ['move', (w[0] + d) * k, (w[1] + d) * k]), ['wait', 100], ['up'], ['wait', 300]]);
    console.log('drag', before, await page('return [screenX, screenY]'));
  } finally { app.kill(); }
})().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
