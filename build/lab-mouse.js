'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawn } = require('node:child_process');
const { sleep, until, inWindow, loaded } = require('./mac-app-driver');
const { mouse } = require('./real-mouse');
const PORT = 9444, ROOT = path.join(__dirname, '..');
const page = (js) => inWindow(PORT, `(async () => { const wait = (ms) => new Promise((r) => setTimeout(r, ms)); ${js} })()`);
async function main(js) {
  const [t] = await fetch('http://127.0.0.1:9555/json').then((r) => r.json());
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  const v = await new Promise((r) => { ws.onmessage = (m) => r(JSON.parse(m.data).result); ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: `(() => { const { BrowserWindow, app } = process.mainModule.require('electron'); const w = BrowserWindow.getAllWindows().find((x) => /renderer.index/.test(x.webContents.getURL())); ${js} })()`, returnByValue: true } })); });
  ws.close(); return v.exceptionDetails ? v.exceptionDetails.exception?.description : v.result?.value;
}
async function feel(name, ys) {
  const out = [];
  for (const y of ys) {
    await page("window.f ||= addEventListener('pointerdown', (e) => { window.lp = e.clientY; }, true) || true; window.lp = null");
    mouse([['move', 480, y], ['move', 500, y], ['wait', 150], ['down'], ['up'], ['wait', 200]]);
    out.push(`${y}:${(await page('return window.lp')) === null ? '-' : 'ok'}`);
  }
  console.log(`  ${name}: ${out.join(' ')}`);
}
const edge = async (name) => {
  mouse([['move', 500, 300], ['wait', 2000]]);
  await feel(`${name}, down to`, [40, 10, 5]);
  mouse([['move', 500, 300], ['wait', 1500], ['move', 500, 0], ['wait', 1500]]);
  await feel(`${name}, from the edge`, [10, 25, 35, 45, 55, 65]);
};
(async () => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-mouse-'));
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ autostart: false, auto_update: false, mcp: { enabled: false } }));
  const env = { ...process.env, POLYKIT_DATA_DIR: data }; delete env.ELECTRON_RUN_AS_NODE;
  const app = spawn(require('electron'), ['--inspect=9555', ROOT, `--remote-debugging-port=${PORT}`], { env, stdio: 'ignore' });
  const game = "window.h = PolyKitStage.open({ label: 'x', content: document.createElement('p'), onDismiss: () => false, fullScreen: FS }); await wait(4000)";
  try {
    await loaded(PORT); await sleep(3000);
    console.log(os.release());
    await page(game.replace('FS', 'true')); await edge('now');
    console.log(await main('w.setWindowButtonVisibility(false); return w.isFullScreen()')); await sleep(1500); await edge('no window buttons');
    await main('w.setWindowButtonVisibility(true)'); await page('h.close(); await wait(4000)');
    await page(game.replace('FS', 'false'));
    console.log(await main('w.setSimpleFullScreen(true); return [w.isSimpleFullScreen(), w.getBounds()]')); await sleep(2500); await edge('simple full screen');
    await main('w.setSimpleFullScreen(false)'); await sleep(2000);
    console.log(await main('w.setKiosk(true); return [w.isKiosk(), w.getBounds()]')); await sleep(3000); await edge('kiosk');
    await main('w.setKiosk(false)'); await sleep(2000);
  } finally { app.kill(); }
})().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
