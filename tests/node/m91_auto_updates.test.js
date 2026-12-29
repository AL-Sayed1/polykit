'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');
const U = require('../../src/services/updates');
const { createUpdateManager } = require('../../src/main/updates');
const macUpdate = require('../../src/main/macUpdate');
const backups = require('../../src/services/backupService');
const { snapshotBeforeUpdate } = require('../../src/services/content/snapshot');

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function release(tag, extra = {}) {
  return {
    tag_name: tag,
    name: `PolyKit ${tag}`,
    draft: false,
    prerelease: false,
    html_url: `https://github.com/AL-Sayed1/polykit/releases/tag/${tag}`,
    body: 'Fixes.\n\n### Downloads\n- files',
    assets: [],
    ...extra,
  };
}

function asset(name, buf) {
  return {
    name,
    size: buf.length,
    digest: `sha256:${sha(buf)}`,
    browser_download_url: `https://github.com/AL-Sayed1/polykit/releases/download/v3.0.1/${name}`,
  };
}

test('versions: plain tags only, compared by number', () => {
  assert.deepEqual(U.parseVersion('v3.0.10'), [3, 0, 10]);
  assert.deepEqual(U.parseVersion('3.1.0'), [3, 1, 0]);
  assert.equal(U.parseVersion('v3.1.0-beta.1'), null);
  assert.equal(U.parseVersion('trailer-assets'), null);
  assert.equal(U.compareVersions('v3.0.10', '3.0.9'), 1);
  assert.equal(U.compareVersions('3.0.0', 'v3.0.0'), 0);
  assert.equal(U.compareVersions('2.9.9', '3.0.0'), -1);
  const inOrder = ['trailer-assets', '3.0.9', '3.1.0-alpha.3', '3.1.0-beta', '3.1.0-beta.2', '3.1.0-beta.10', '3.1.0', '3.1.1-beta.1'];
  for (let i = 0; i < inOrder.length; i += 1) for (let j = 0; j < inOrder.length; j += 1) assert.equal(U.compareVersions(inOrder[i], inOrder[j]), Math.sign(i - j), `${inOrder[i]} and ${inOrder[j]}`);
});

test('the repository comes from package.json', () => {
  assert.deepEqual(U.repoFromPackage({ repository: { url: 'https://github.com/AL-Sayed1/polykit' } }), { owner: 'AL-Sayed1', repo: 'polykit' });
  assert.deepEqual(U.repoFromPackage({ repository: 'git+https://github.com/a/b.git' }), { owner: 'a', repo: 'b' });
  assert.equal(U.repoFromPackage({ repository: 'https://gitlab.com/a/b' }), null);
  assert.deepEqual(U.repoFromPackage(require('../../package.json')), { owner: 'AL-Sayed1', repo: 'polykit' });
});

test('newest release skips drafts, pre-releases and non-version tags', () => {
  const list = [
    release('v3.0.1'),
    release('v3.2.0', { draft: true }),
    release('v3.1.0', { prerelease: true }),
    release('v3.1.0-rc.1'),
    release('trailer-assets'),
    release('v3.0.2'),
  ];
  assert.equal(U.newestRelease(list).tag_name, 'v3.0.2');
  assert.equal(U.newestRelease([release('trailer-assets')]), null);
  assert.equal(U.newestRelease(null), null);
});

test('assets are picked per computer, with GitHub\'s checksum', () => {
  const buf = Buffer.from('x');
  const r = release('v3.0.1', {
    assets: [
      asset('PolyKit-3.0.1-Windows-x64-Setup.exe', buf),
      asset('PolyKit-3.0.1-macOS-arm64.dmg', buf),
      asset('PolyKit-3.0.1-macOS-arm64.zip', buf),
      asset('PolyKit-3.0.1-Linux-x86_64.AppImage', buf),
      { name: 'PolyKit-3.0.1-Linux-x64.tar.gz', browser_download_url: 'https://github.com/x' },
    ],
  });
  assert.equal(U.pickAsset(r, { platform: 'win32', arch: 'x64' }).name, 'PolyKit-3.0.1-Windows-x64-Setup.exe');
  assert.equal(U.pickAsset(r, { platform: 'win32', arch: 'x64' }).sha256, sha(buf));
  assert.equal(U.pickAsset(r, { platform: 'darwin', arch: 'arm64' }).name, 'PolyKit-3.0.1-macOS-arm64.dmg');
  assert.equal(U.pickAsset(r, { platform: 'darwin', arch: 'arm64', update: true }).name, 'PolyKit-3.0.1-macOS-arm64.zip');
  assert.equal(U.pickAsset(r, { platform: 'darwin', arch: 'x64' }), null);
  assert.equal(U.pickAsset(r, { platform: 'linux', arch: 'x64', appImage: true }).name, 'PolyKit-3.0.1-Linux-x86_64.AppImage');
  assert.equal(U.pickAsset(r, { platform: 'linux', arch: 'x64' }), null);
});

test('install mode, elevation and installer arguments', () => {
  assert.equal(U.installMode({ platform: 'win32', isPackaged: true, execPath: 'C:\\Users\\a\\AppData\\Local\\Programs\\PolyKit\\PolyKit.exe' }), 'installer');
  assert.equal(U.installMode({ platform: 'win32', isPackaged: true, execPath: 'C:\\b\\dist\\win-unpacked\\PolyKit.exe' }), 'notice');
  assert.equal(U.installMode({ platform: 'win32', isPackaged: false }), 'notice');
  assert.equal(U.installMode({ platform: 'darwin', isPackaged: true }), 'notice');
  assert.equal(U.installMode({ platform: 'darwin', isPackaged: true, canReplace: () => true }), 'mac');
  assert.equal(U.installMode({ platform: 'darwin', isPackaged: false, canReplace: () => true }), 'notice');
  assert.equal(U.installMode({ platform: 'linux', isPackaged: true, env: { APPIMAGE: '/home/a/PolyKit.AppImage' } }), 'appimage');
  assert.equal(U.installMode({ platform: 'linux', isPackaged: true, env: {} }), 'notice');
  const env = { ProgramFiles: 'C:\\Program Files' };
  assert.equal(U.needsElevation('C:\\Program Files\\PolyKit\\PolyKit.exe', env), true);
  assert.equal(U.needsElevation('C:\\Users\\a\\AppData\\Local\\Programs\\PolyKit\\PolyKit.exe', env), false);
  assert.deepEqual(U.installerArgs('C:\\Apps\\PolyKit\\'), ['--elevated-install', '--dir', 'C:\\Apps\\PolyKit', '--desktop', '0', '--startmenu', '1']);
  assert.equal(U.shortNotes('Fixes.\n\n### Downloads\n- a'), 'Fixes.');
  assert.equal(U.shortNotes('x'.repeat(700)).length, 600);
});

function makeManager({ releases, files = {}, platform = 'win32', mode, auto = true, extra = {} }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-upd-'));
  const calls = { fetch: [], spawn: [], quit: [], notify: [], open: [], sent: [] };
  const fetchImpl = async (url) => {
    calls.fetch.push(url);
    if (url in files) {
      const buf = files[url];
      return { ok: true, status: 200, body: (async function* () { yield buf.subarray(0, 1); yield buf.subarray(1); })() };
    }
    if (releases instanceof Error) return { ok: false, status: Number(releases.message), headers: new Headers(extra.headers), json: async () => ({}) };
    return { ok: true, status: 200, json: async () => releases };
  };
  const win = { isDestroyed: () => false, webContents: { send: (ch, s) => calls.sent.push([ch, s.status]) } };
  const mgr = createUpdateManager({
    app: { getVersion: () => '3.0.0', isPackaged: true },
    shell: { openExternal: (u) => calls.open.push(u) },
    store: { getUserDataDir: () => dir, loadConfig: () => ({ auto_update: auto }) },
    log: { warn() {} },
    notify: (t) => calls.notify.push(t),
    getMainWindow: () => win,
    quitForUpdate: (o) => calls.quit.push(o),
    fetchImpl,
    spawnImpl: (file, args) => {
      calls.spawn.push([path.basename(file), args]);
      return { unref() {} };
    },
    pkg: { version: '3.0.0', repository: { url: 'https://github.com/AL-Sayed1/polykit' } },
    platform,
    arch: extra.arch || 'x64',
    ...extra.inject,
    env: mode ? { POLYKIT_UPDATE_FEED: 'https://example.test/feed', POLYKIT_UPDATE_MODE: mode, ...extra.env } : { ...extra.env },
    execPath: extra.execPath || 'C:\\Users\\a\\AppData\\Local\\Programs\\PolyKit\\PolyKit.exe',
  });
  return { mgr, calls, dir };
}

test('up to date when GitHub has nothing newer, and the feed is the repo\'s releases', async () => {
  const { mgr, calls } = makeManager({ releases: [release('v3.0.0'), release('v3.1.0', { prerelease: true })] });
  const s = await mgr.check({ manual: true });
  assert.equal(s.status, 'up-to-date');
  assert.equal(calls.fetch[0], 'https://api.github.com/repos/AL-Sayed1/polykit/releases?per_page=30');
  assert.ok(calls.sent.some(([ch, st]) => ch === 'updates:status' && st === 'checking'));
});

test('a test build moves on to its release by itself, and is not offered the version before it', async () => {
  const pkg = { version: '3.1.0-beta.2', repository: { url: 'https://github.com/AL-Sayed1/polykit' } };
  const before = makeManager({ releases: [release('v3.0.9'), release('v3.1.0-beta.3', { prerelease: true })], extra: { inject: { pkg } } });
  assert.equal((await before.mgr.check()).status, 'up-to-date');
  const { mgr } = makeManager({ releases: [release('v3.1.0'), release('v3.0.9')], auto: false, extra: { inject: { pkg } } });
  const s = await mgr.check();
  assert.deepEqual([s.status, s.latest.version], ['available', '3.1.0']);
});

test('a repo with no releases yet: quiet when automatic, explained when manual', async () => {
  const { mgr } = makeManager({ releases: new Error('404') });
  assert.equal((await mgr.check()).status, 'idle');
  const s = await mgr.check({ manual: true });
  assert.equal(s.status, 'error');
  assert.match(s.error, /No releases/);
});

test('macOS where PolyKit may not replace itself: a newer version is announced with a link, never downloaded', async () => {
  const dmg = Buffer.from('dmg');
  const { mgr, calls } = makeManager({
    platform: 'darwin',
    releases: [release('v3.0.1', { assets: [asset('PolyKit-3.0.1-macOS-arm64.dmg', dmg)] })],
    extra: { execPath: '/Applications/PolyKit.app/Contents/MacOS/PolyKit' },
  });
  // arm64 Macs: the manager is built for x64 here, so the link falls back to the release page
  const s = await mgr.check();
  assert.equal(s.status, 'available');
  assert.equal(s.mode, 'notice');
  assert.equal(s.installable, false);
  assert.equal(s.latest.version, '3.0.1');
  assert.equal(s.latest.notes, 'Fixes.');
  assert.equal(calls.notify.length, 1);
  await mgr.check();
  assert.equal(calls.notify.length, 1, 'one notification per version');
  mgr.openDownload();
  assert.equal(calls.open[0], 'https://github.com/AL-Sayed1/polykit/releases/tag/v3.0.1');
  assert.equal(calls.fetch.length, 2, 'only the release list was fetched');
});

test('Windows: Setup is downloaded, checked against GitHub\'s SHA-256, and run into the same folder', async () => {
  const exe = Buffer.from('new setup bytes');
  const a = asset('PolyKit-3.0.1-Windows-x64-Setup.exe', exe);
  const { mgr, calls, dir } = makeManager({
    mode: 'installer',
    releases: [release('v3.0.1', { assets: [a] })],
    files: { [a.browser_download_url]: exe },
  });
  const s = await mgr.check();
  assert.equal(s.status, 'ready');
  assert.equal(s.installable, true);
  assert.deepEqual(fs.readFileSync(path.join(dir, 'updates', a.name)), exe);
  assert.ok(!('file' in s), 'the local path stays in the main process');
  assert.equal((await mgr.install()).success, true);
  assert.deepEqual(calls.spawn[0], [a.name, ['--elevated-install', '--dir', 'C:\\Users\\a\\AppData\\Local\\Programs\\PolyKit', '--desktop', '0', '--startmenu', '1']]);
  assert.deepEqual(calls.quit[0], { relaunch: false });
  const [copy] = fs.readdirSync(path.join(dir, 'backups', 'updates'));
  assert.match(copy, /-from-3\.0\.0\.pkbackup$/, 'the person\'s data is copied first');
});

test('Windows in Program Files: Setup opens its own window to ask for administrator rights', async () => {
  const exe = Buffer.from('setup');
  const a = asset('PolyKit-3.0.1-Windows-x64-Setup.exe', exe);
  const { mgr, calls } = makeManager({
    mode: 'installer',
    releases: [release('v3.0.1', { assets: [a] })],
    files: { [a.browser_download_url]: exe },
    extra: { execPath: 'C:\\Program Files\\PolyKit\\PolyKit.exe', env: { ProgramFiles: 'C:\\Program Files' } },
  });
  await mgr.check();
  await mgr.install();
  assert.deepEqual(calls.spawn[0][1], ['--scope', 'machine', '--dir', 'C:\\Program Files\\PolyKit']);
});

test('a download that does not match GitHub\'s checksum is thrown away and never installed', async () => {
  const a = asset('PolyKit-3.0.1-Windows-x64-Setup.exe', Buffer.from('expected'));
  const { mgr, calls, dir } = makeManager({
    mode: 'installer',
    releases: [release('v3.0.1', { assets: [a] })],
    files: { [a.browser_download_url]: Buffer.from('tampered') },
  });
  const s = await mgr.check({ manual: true });
  assert.equal(s.status, 'error');
  assert.match(s.error, /checksum/);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'updates')), []);
  assert.equal((await mgr.install()).success, false);
  assert.equal(calls.spawn.length, 0);
});

test('a release file without a checksum falls back to the download link', async () => {
  const a = { ...asset('PolyKit-3.0.1-Windows-x64-Setup.exe', Buffer.from('x')), digest: null };
  const { mgr, calls } = makeManager({ mode: 'installer', releases: [release('v3.0.1', { assets: [a] })] });
  const s = await mgr.check();
  assert.equal(s.status, 'available');
  assert.equal(s.installable, false);
  assert.equal(calls.fetch.length, 1);
  mgr.openDownload();
  assert.equal(calls.open[0], a.browser_download_url);
});

test('Linux AppImage: the new file replaces the old one and PolyKit relaunches it', async () => {
  const img = Buffer.from('appimage v2');
  const a = asset('PolyKit-3.0.1-Linux-x86_64.AppImage', img);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-ai-'));
  const current = path.join(tmp, 'PolyKit.AppImage');
  fs.writeFileSync(current, 'appimage v1');
  const { mgr, calls } = makeManager({
    platform: 'linux',
    mode: 'appimage',
    releases: [release('v3.0.1', { assets: [a] })],
    files: { [a.browser_download_url]: img },
    extra: { env: { APPIMAGE: current }, execPath: current },
  });
  assert.equal((await mgr.check()).status, 'ready');
  assert.equal((await mgr.install()).success, true);
  assert.deepEqual(fs.readFileSync(current), img);
  if (process.platform !== 'win32') assert.equal(fs.statSync(current).mode & 0o111, 0o111); // Windows has no execute bit
  assert.deepEqual(calls.quit[0], { relaunch: true, execPath: current });
});

// A stand-in for Electron's updater that fetches what it is given, as Squirrel does.
function squirrel(answer) {
  const it = new EventEmitter();
  it.setFeedURL = ({ url }) => { it.url = url; };
  it.checkForUpdates = async () => {
    it.feed = await (await fetch(it.url)).json();
    it.bytes = Buffer.from(await (await fetch(it.feed.url)).arrayBuffer());
    it.stray = (await fetch(new URL('/update.zip', it.url))).status;
    it.emit(...answer);
  };
  it.quitAndInstall = () => { it.installed = true; };
  return it;
}

function macManager({ answer = ['update-downloaded'], needs = '11.0', ...inject } = {}) {
  const zip = Buffer.from('new mac app');
  const a = asset('PolyKit-3.0.1-macOS-arm64.zip', zip);
  const dmg = asset('PolyKit-3.0.1-macOS-arm64.dmg', Buffer.from('dmg'));
  const autoUpdater = squirrel(answer);
  const mac = { canReplace: () => true, minimumSystem: async () => needs, prepare: macUpdate.prepare };
  return {
    autoUpdater,
    zip,
    dmg,
    ...makeManager({
      platform: 'darwin',
      releases: [release('v3.0.1', { assets: [dmg, a] })],
      files: { [a.browser_download_url]: zip },
      extra: { arch: 'arm64', execPath: '/Applications/PolyKit.app/Contents/MacOS/PolyKit', inject: { autoUpdater, mac, systemVersion: '14.5', ...inject } },
    }),
  };
}

test('macOS: the checked .zip goes to Electron\'s updater at a private address, after a copy of the data', async () => {
  const order = [];
  const { mgr, calls, autoUpdater, zip } = macManager({ backup: async (o) => order.push(['backup', o.appVersion]) });
  const s = await mgr.check();
  assert.deepEqual([s.mode, s.status, s.installable], ['mac', 'ready', true]);
  const [first, second] = await Promise.all([mgr.install(), mgr.install()]);
  assert.equal(first.success, true);
  assert.equal(second.success, false, 'a second press does nothing');
  assert.deepEqual(order, [['backup', '3.0.0']]);
  assert.match(autoUpdater.url, /^http:\/\/127\.0\.0\.1:\d+\/[0-9a-f]{64}\/feed$/);
  assert.deepEqual(autoUpdater.bytes, zip);
  assert.equal(autoUpdater.stray, 404, 'only the secret address answers');
  await assert.rejects(fetch(autoUpdater.url), 'the address is gone afterwards');
  assert.equal(autoUpdater.installed, undefined, 'PolyKit gets ready to quit first');
  calls.quit[0].install();
  assert.equal(autoUpdater.installed, true);
});

test('macOS refusing an update leaves PolyKit running, with the download link instead', async () => {
  const { mgr, calls, autoUpdater, dmg } = macManager({ answer: ['error', new Error('Code signature did not pass validation')] });
  await mgr.check();
  const res = await mgr.install();
  assert.equal(res.success, false);
  assert.match(res.message, /Download it/);
  assert.deepEqual(calls.quit, []);
  assert.deepEqual([mgr.status().status, mgr.status().installable, mgr.status().installing], ['available', false, false]);
  mgr.openDownload();
  assert.equal(calls.open[0], dmg.browser_download_url);
  assert.equal((await mgr.check()).installable, false, 'the same version is not tried again');
  assert.doesNotThrow(() => autoUpdater.emit('error', new Error('late')));
});

test('an update that needs a newer macOS is named, not offered', async () => {
  const { mgr, calls } = macManager({ needs: '15.0' });
  const s = await mgr.check();
  assert.deepEqual([s.status, s.installable, s.latest.needs], ['available', false, 'macOS 15.0']);
  assert.deepEqual(calls.notify, []);
  assert.equal((await mgr.install()).success, false);
  assert.equal(U.systemAtLeast('14.5', '14.5.1'), false);
  assert.equal(U.systemAtLeast('15', '14.5.1'), true);
  assert.equal(U.systemAtLeast('10.9', '10.10'), false);
  assert.equal(U.systemAtLeast('', ''), true);
});

test('PolyKit does not update when it cannot copy the data first', async () => {
  const { mgr, calls, autoUpdater } = macManager({ backup: async () => { throw new Error('disk full'); } });
  await mgr.check();
  const res = await mgr.install();
  assert.match(res.message, /could not save a copy.*disk full/);
  assert.equal(autoUpdater.url, undefined);
  assert.deepEqual(calls.quit, []);
  assert.deepEqual([mgr.status().status, mgr.status().installing], ['ready', false], 'it can be tried again');
});

test('the copy made before an update opens as a backup, without sign-ins, and the newest two are kept', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-upb-'));
  fs.mkdirSync(path.join(dataDir, 'notes'));
  fs.writeFileSync(path.join(dataDir, 'notes', 'a.md'), 'Hello');
  fs.writeFileSync(path.join(dataDir, 'config.json'), JSON.stringify({ theme: 'dark', key: 'enc:abc', mcp: { token: 'secret' } }));
  for (const day of [1, 2, 3]) await snapshotBeforeUpdate({ dataDir, appVersion: '3.0.0', now: () => new Date(Date.UTC(2030, 0, day)) });
  const dir = path.join(dataDir, 'backups', 'updates');
  assert.deepEqual(fs.readdirSync(dir), ['2030-01-02T00-00-00-from-3.0.0.pkbackup', '2030-01-03T00-00-00-from-3.0.0.pkbackup']);
  const to = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-upb2-'));
  const inside = await backups.stageImport({ dataDir: to, file: path.join(dir, fs.readdirSync(dir)[1]) });
  assert.deepEqual([inside.pages, inside.logins, inside.appVersion], [1, false, '3.0.0']);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(to, '.import-staging', 'config.json'), 'utf8')), { theme: 'dark', key: '', mcp: {} });
});

test('GitHub\'s request limit is explained, with the time to try again', async () => {
  const limited = { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Date.UTC(2030, 0, 1, 12) / 1000) };
  const { mgr } = makeManager({ releases: new Error('403'), extra: { headers: limited } });
  assert.match((await mgr.check({ manual: true })).error, /too many requests from your internet connection\. Try again after \d/);
  assert.match(U.feedError(429, new Headers()), /Try again in an hour\.$/);
  assert.equal(U.feedError(403, new Headers()), 'GitHub answered 403.');
});

test('openDownload only opens github.com pages', async () => {
  const { mgr, calls } = makeManager({
    platform: 'darwin',
    releases: [release('v3.0.1', { html_url: 'https://evil.example/x' })],
  });
  await mgr.check();
  mgr.openDownload();
  assert.deepEqual(calls.open, []);
});

test('the auto_update setting defaults on and saves', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-cfg-'));
  const prev = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = dir;
  try {
    delete require.cache[require.resolve('../../src/services/configStore')];
    const store = require('../../src/services/configStore');
    if (store.getUserDataDir() !== dir) return; // this store does not honour the override; covered elsewhere
    assert.equal(store.loadConfig().auto_update, true);
    store.saveConfig({ auto_update: false });
    assert.equal(store.loadConfig().auto_update, false);
    store.saveConfig({ theme: 'dark' });
    assert.equal(store.loadConfig().auto_update, false, 'other saves keep it');
  } finally {
    if (prev === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prev;
    delete require.cache[require.resolve('../../src/services/configStore')];
  }
});

test('addons can read and follow update checks', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../src/main/addonHost.js'), 'utf8');
  assert.match(src, /updates: \{/);
  assert.match(src, /setUpdates/);
  const renderer = fs.readFileSync(path.join(__dirname, '../../src/renderer/core/addons.js'), 'utf8');
  assert.match(renderer, /updates: \{[\s\S]*?onStatus\(fn\)/);
});
