'use strict';

// Proves on a real Mac that the build in dist/ can update itself: it is installed in /Applications, started, and
// offered updates from a stand-in for GitHub's release list. GitHub Actions only: it replaces /Applications/PolyKit.app.
//   node build/test-mac-update.js        after `npm run build:mac`

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const { sleep, run, until, pidsUnder, killAll, inWindow, loaded, appRecords, askToQuit, describeStuck } = require('./mac-app-driver');
const { resolveMacIdentity } = require('./mac-identity');

const INSTALLED = '/Applications/PolyKit.app';
const PROGRAM = `${INSTALLED}/Contents/MacOS/PolyKit`;
const PORT = 9378;
const BUNDLE_ID = 'app.polykit.desktop';
const SHIP_IT = `${BUNDLE_ID}.ShipIt`;
const plistValue = (app, key) => run('plutil', '-extract', key, 'raw', '-o', '-', `${app}/Contents/Info.plist`);
const pids = () => pidsUnder(PROGRAM);
const stopPolyKit = () => killAll(PROGRAM);
const inPolyKit = (expression) => inWindow(PORT, expression);

/** A copy of the build with other Info.plist values, signed again, as a release's update .zip. */
function makeUpdate(work, source, name, values, identity) {
  const dir = path.join(work, name);
  const app = path.join(dir, 'PolyKit.app');
  fs.mkdirSync(dir);
  run('ditto', source, app);
  for (const [key, value] of Object.entries(values)) run('plutil', '-replace', key, '-string', value, `${app}/Contents/Info.plist`);
  run('codesign', '--force', '--sign', identity, '--preserve-metadata=identifier,entitlements,flags,runtime', app);
  const zip = path.join(dir, 'PolyKit-99.0.0-macOS-arm64.zip');
  run('ditto', '-c', '-k', '--sequesterRsrc', '--keepParent', app, zip);
  fs.rmSync(app, { recursive: true });
  return zip;
}

function releaseServer(zip, digest) {
  const name = `PolyKit-99.0.0-macOS-${process.arch}.zip`;
  const server = http.createServer((req, res) => {
    if (req.url === '/update.zip') return fs.createReadStream(zip).pipe(res);
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify([{
      tag_name: 'v99.0.0',
      html_url: 'https://github.com/AL-Sayed1/polykit/releases',
      assets: [{ name, size: fs.statSync(zip).size, digest: `sha256:${digest}`, browser_download_url: `http://127.0.0.1:${server.address().port}/update.zip` }],
    }]));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function scenario(title, { source, zip, digest }, check) {
  console.log(`\n[update test] ${title}`);
  await stopPolyKit();
  fs.rmSync(INSTALLED, { recursive: true, force: true });
  run('ditto', source, INSTALLED);
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-update-'));
  const hash = digest || crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
  const server = await releaseServer(zip, hash);
  const env = { ...process.env, POLYKIT_DATA_DIR: dataDir, POLYKIT_ADDONS: 'off', POLYKIT_UPDATE_FEED: `http://127.0.0.1:${server.address().port}/releases`, POLYKIT_UPDATE_FIRST_MS: '3600000' };
  const child = spawn(PROGRAM, [`--remote-debugging-port=${PORT}`], { env, stdio: 'ignore' });
  try {
    await loaded(PORT);
    const status = await inPolyKit('window.polykit.updates.check()');
    console.log('  after the check:', JSON.stringify({ mode: status.mode, status: status.status, installable: status.installable, needs: status.latest?.needs, error: status.error }));
    assert.equal(status.mode, 'mac');
    await check({ status, child, dataDir, version: () => plistValue(INSTALLED, 'CFBundleShortVersionString') });
    console.log('  ok');
  } catch (err) {
    const log = path.join(dataDir, 'logs', 'main.log');
    if (fs.existsSync(log)) console.log(fs.readFileSync(log, 'utf8').slice(-3000));
    const shipIt = path.join(os.homedir(), `Library/Caches/${SHIP_IT}/ShipIt_stderr.log`);
    if (fs.existsSync(shipIt)) console.log(fs.readFileSync(shipIt, 'utf8').slice(-3000));
    throw err;
  } finally {
    server.close();
    server.closeAllConnections();
    await stopPolyKit();
  }
}

async function main() {
  if (process.platform !== 'darwin' || !process.env.CI) throw new Error('This test replaces /Applications/PolyKit.app, so it only runs on a Mac in GitHub Actions.');
  const identity = resolveMacIdentity();
  if (identity === '-') {
    console.log('::warning::Ad-hoc builds cannot update themselves, so the update test was skipped. It needs the signing certificate.');
    return;
  }
  const root = path.resolve(__dirname, '..');
  const source = path.join(root, 'dist', process.arch === 'arm64' ? 'mac-arm64' : 'mac', 'PolyKit.app');
  const current = require('../package.json').version;
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-updates-'));
  const newer = { CFBundleShortVersionString: '99.0.0' };
  const good = makeUpdate(work, source, 'good', newer, identity);
  const install = 'window.polykit.updates.install()';

  await scenario('a new version replaces the installed one and opens', { source, zip: good }, async ({ status, child, dataDir, version }) => {
    assert.equal(status.status, 'ready');
    const res = await inPolyKit(install);
    assert.notEqual(res?.success, false, res?.message);
    await until('the new version to be in place', () => fs.existsSync(`${INSTALLED}/Contents/Info.plist`) && version() === '99.0.0', 120000);
    const pid = await until('the new version to open', () => pids().find((p) => p !== child.pid), 60000);
    console.log(`  99.0.0 is installed and open (${child.pid} -> ${pid})`);
    run('codesign', '--verify', '--deep', '--strict', INSTALLED);
    assert.notEqual(spawnSync('xattr', ['-p', 'com.apple.quarantine', INSTALLED]).status, 0, 'macOS would ask about the new version again');
    assert.equal(fs.readdirSync(path.join(dataDir, 'backups', 'updates')).length, 1);
    await sleep(8000); // Squirrel opened it without the debugging port, so there is no page to ask
    askToQuit(pid);
    const copy = await until('the new version to go to the background', () => pids().length === 1 && pids().find((p) => p !== pid), 15000);
    await until('macOS to see it there', () => appRecords(BUNDLE_ID).some((r) => r.type === 'UIElement'), 10000);
    await until('the copy to be ready to be asked to end', () => askToQuit(copy) === 'true', 15000);
    console.log(`  after quitting ${pid}, ${copy} ran in the background and was asked to end`);
    // Squirrel's installer must not be left behind either: macOS 27 would say the app is still running.
    await until('the new version to end', () => !pids().length, 15000).catch((err) => {
      for (const running of pids()) console.log(describeStuck(running));
      throw err;
    });
    console.log(`  after quitting: ${spawnSync('launchctl', ['list', SHIP_IT], { encoding: 'utf8' }).stdout.replace(/\s+/g, ' ') || 'no installer job'}`);
    await until('macOS to let go of the app', () => !appRecords(BUNDLE_ID).length, 15000);
  });

  await scenario('an app signed by someone else is refused', { source, zip: makeUpdate(work, source, 'stranger', newer, '-') }, async ({ status, child, version }) => {
    assert.equal(status.status, 'ready');
    const res = await inPolyKit(install);
    console.log('  answer:', res?.message);
    assert.equal(res?.success, false);
    assert.deepEqual([version(), pids().includes(child.pid)], [current, true]);
  });

  await scenario('a damaged download is thrown away', { source, zip: good, digest: '0'.repeat(64) }, async ({ status, child, version }) => {
    assert.equal(status.status, 'error');
    assert.match(status.error, /checksum/);
    assert.deepEqual([version(), pids().includes(child.pid)], [current, true]);
  });

  const tooNew = makeUpdate(work, source, 'too-new', { ...newer, LSMinimumSystemVersion: '99.0' }, identity);
  await scenario('a version for a newer macOS is not offered', { source, zip: tooNew }, async ({ status, version }) => {
    assert.deepEqual([status.status, status.installable, status.latest.needs], ['available', false, 'macOS 99.0']);
    assert.equal(version(), current);
  });

  fs.rmSync(INSTALLED, { recursive: true, force: true });
  fs.rmSync(work, { recursive: true, force: true });
  console.log('\n[update test] This build can update itself.');
}

main().then(() => process.exit(0), (err) => {
  console.error(err);
  process.exit(1);
});
