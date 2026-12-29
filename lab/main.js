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
log('lock', app.requestSingleInstanceLock());
let win; let tray; let stopping = false;
const show = () => { if (!win) { win = new BrowserWindow({ width: 500, height: 300, x: 200, y: 200 }); win.loadURL('data:text/html,<h1>lab</h1>'); win.on('closed', () => { win = null; }); } win.show(); app.focus({ steal: true }); };
app.on('activate', (_e, v) => { log('activate', v); if (bg) { bg = false; app.setActivationPolicy('regular'); log('regular'); } show(); });
app.on('window-all-closed', () => log('window-all-closed'));
app.on('before-quit', (e) => {
  log('before-quit');
  if (bg || stopping) return;
  e.preventDefault(); stopping = true; win?.hide(); app.releaseSingleInstanceLock();
  const c = spawn(process.execPath, ['--background'], { detached: true, stdio: ['pipe', 'pipe', 'ignore'], env: process.env });
  const s = Date.now(); c.stdout.once('data', () => { log('child here after', Date.now() - s); app.exit(0); });
});
app.on('will-quit', () => log('will-quit'));
process.on('SIGTERM', () => { log('SIGTERM'); app.exit(0); });
process.on('exit', (c) => log('exit', c));
app.whenReady().then(() => {
  log('ready', Date.now() - t0);
  if (process.env.LAB_TRAY !== '0') { tray = new Tray(nativeImage.createEmpty()); tray.setTitle('LAB'); tray.setContextMenu(Menu.buildFromTemplate([{ label: 'x' }])); }
  if (!bg) show();
  else setTimeout(() => { const n = new Notification({ title: 'Lab reminder', body: 'from the background' }); for (const ev of ['show', 'failed', 'click']) n.on(ev, (_e, m) => log('notification', ev, m || '')); n.show(); globalThis.n = n; }, 3000);
});
