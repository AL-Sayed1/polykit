'use strict';

// Proves on a real Mac that closing the window keeps PolyKit running in the Dock and that quitting ends it, with nothing
// left for macOS to call "Running in Background". GitHub Actions only: it stops any PolyKit it finds.
//   node build/test-mac-quit.js        after a macOS build (npm run build:mac)

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { sleep, run, until, pidsUnder, killAll, inWindow, loaded, appRecord, askToQuit } = require('./mac-app-driver');

const PORT = 9379;
const BUNDLE_ID = 'app.polykit.desktop';
const APP = path.join(path.resolve(__dirname, '..'), 'dist', process.arch === 'arm64' ? 'mac-arm64' : 'mac', 'PolyKit.app');
const everyProcess = () => pidsUnder(`${APP}/Contents/`);
const inPolyKit = (expression) => inWindow(PORT, expression);
const isShown = () => inPolyKit('window.polykit.window.isShown()');

/** Opens the build the way Finder does, with a data folder of its own. */
async function open(config = {}) {
  await killAll(`${APP}/Contents/`);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-quit-'));
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ autostart: false, auto_update: false, ...config }));
  run('open', '-a', APP, '--env', `POLYKIT_DATA_DIR=${dataDir}`, '--env', 'POLYKIT_ADDONS=off', '--args', `--remote-debugging-port=${PORT}`);
  await loaded(PORT);
  const pid = pidsUnder(`${APP}/Contents/MacOS/PolyKit`)[0];
  assert.equal(appRecord(BUNDLE_ID).type, 'Foreground');
  return { pid, dataDir };
}

const closeWindow = () => inPolyKit('void window.polykit.window.close()');

async function assertGone() {
  await until('every PolyKit process to end', () => !everyProcess().length, 15000);
  await until('macOS to let go of the app', () => !appRecord(BUNDLE_ID), 15000);
}

const scenarios = {
  'closing the window keeps PolyKit in the Dock, and its Dock icon opens it again': async () => {
    const { pid } = await open();
    await closeWindow();
    await until('the window to close', async () => !(await isShown()), 10000);
    await sleep(2000);
    assert.deepEqual(appRecord(BUNDLE_ID), { type: 'Foreground', leftSomething: false });
    run('open', '-a', APP);
    await until('the window to come back', isShown, 10000);
    assert.equal(pidsUnder(`${APP}/Contents/MacOS/PolyKit`)[0], pid, 'the same PolyKit');
    askToQuit(pid);
    await assertGone();
  },
  'quitting from the Dock with the window closed ends it': async () => {
    const { pid } = await open();
    await closeWindow();
    await until('the window to close', async () => !(await isShown()), 10000);
    askToQuit(pid);
    await assertGone();
  },
  'quitting with the window open ends it': async () => {
    const { pid } = await open();
    askToQuit(pid);
    await assertGone();
  },
  'with background running off, closing the window ends it': async () => {
    await open({ close_to_tray: false });
    await closeWindow();
    await assertGone();
  },
};

async function main() {
  if (process.platform !== 'darwin' || !process.env.CI) throw new Error('This test stops any running PolyKit, so it only runs on a Mac in GitHub Actions.');
  console.log(`[quit test] macOS ${run('sw_vers', '-productVersion')}`);
  for (const [title, check] of Object.entries(scenarios)) {
    try {
      await check();
    } catch (err) {
      console.log(`[quit test] FAILED: ${title}`);
      console.log(`  processes: ${everyProcess().join(', ') || 'none'}; macOS says: ${JSON.stringify(appRecord(BUNDLE_ID))}`);
      throw err;
    } finally {
      await killAll(`${APP}/Contents/`);
    }
    console.log(`[quit test] ok: ${title}`);
  }
}

main().then(() => process.exit(0), (err) => {
  console.error(err);
  process.exit(1);
});
