const { app, BrowserWindow, Tray, Menu, nativeImage, Notification } = require('electron');
const { spawn } = require('child_process'); const fs = require('fs'); const http = require('http');
let bg = process.argv.includes('--background');
const t0 = Date.now();
const log = (...a) => fs.appendFileSync('/tmp/lab-app.log', `${new Date().toISOString()} [${process.pid}${bg ? ' bg' : ''}] ${a.join(' ')}\n`);
log('top', process.argv.slice(1).join(' '));
if (bg) {
  app.setActivationPolicy('accessory'); log('accessory set');
  fs.writeSync(1, 'here'); 
  try { while (fs.readSync(0, Buffer.alloc(10)) > 0); } catch (e) { log('read', e.message); }
  log('parent gone');
}
const after = Number((process.argv.find((a) => a.startsWith('--after=')) || '').slice(8));
if (after) { const s = Date.now(); while (Date.now() - s < 5000) { try { process.kill(after, 0); } catch { break; } require('child_process').spawnSync('/bin/sleep', ['0.03']); } log('waited', Date.now() - s); }
log('lock', app.requestSingleInstanceLock());
let win; let tray; let stopping = false;
const show = () => { if (!win) { win = new BrowserWindow({ width: 500, height: 300, x: 200, y: 200 }); win.loadURL('data:text/html,<h1>lab</h1>'); win.on('closed', () => { win = null; }); } win.show(); app.focus({ steal: true }); };
app.on('activate', (_e, v) => { log('activate', v); if (!bg) return show();
  const b = process.execPath.replace(/\/Contents\/MacOS\/.*/, '');
  spawn('/bin/sh', ['-c', 'while kill -0 "$1" 2>/dev/null; do sleep 0.05; done; shift; exec /usr/bin/open "$@"', 'sh', String(process.pid), '-a', b, '--env', `LAB_TRAY=${process.env.LAB_TRAY}`, '--args', '--again'], { stdio: 'ignore', detached: true }).unref(); app.quit(); });
app.on('window-all-closed', () => log('window-all-closed'));
app.on('before-quit', (e) => {
  log('before-quit');
  if (bg || stopping) return;
  e.preventDefault(); stopping = true; win?.hide(); app.releaseSingleInstanceLock();
  const c = spawn(process.execPath, ['--background'], { detached: true, stdio: ['pipe', 'pipe', 'ignore'], env: process.env });
  const s = Date.now(); c.stdout.once('data', () => { log('child here after', Date.now() - s); app.exit(0); });
});
app.on('child-process-gone', (_e, d) => log('child gone', d.type, d.reason));
app.on('will-quit', () => log('will-quit'));
process.on('SIGTERM', () => { log('SIGTERM'); app.exit(0); });
process.on('exit', (c) => log('exit', c));
app.whenReady().then(() => {
  if (bg) { const c = spawn('/bin/cat', { stdio: ['pipe', 'ignore', 'ignore'] }); c.on('exit', (code, sig) => { log('sentinel', code, sig); if (sig === 'SIGKILL') app.quit(); }); }
  log('ready', Date.now() - t0);
  if (process.env.LAB_TRAY !== '0') { tray = new Tray(nativeImage.createEmpty()); tray.setTitle('LAB'); tray.setContextMenu(Menu.buildFromTemplate([{ label: 'x' }])); }
  if (!bg) show();
  setTimeout(() => { const n = new Notification({ title: 'Lab reminder', body: 'from the background' }); for (const ev of ['show', 'failed', 'click']) n.on(ev, (_e, m) => log('notification', ev, m || '')); n.show(); globalThis.n = n; }, 3000);
});
