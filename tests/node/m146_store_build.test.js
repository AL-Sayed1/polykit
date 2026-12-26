'use strict';

// The Microsoft Store build: data outside AppData, no updater, and a package that matches the app.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const { isStoreBuild, prepareStoreData, snapshotAfterStoreUpdate } = require('../../src/main/storeBuild');
const { applyAutostart, getAutostartState } = require('../../src/services/osIntegration');
const { createUpdateManager } = require('../../src/main/updates');
const U = require('../../src/services/updates');
const { manifest } = require('../../build/build-store');
const { pkg, APP_CORE_VERSION } = require('../../src/services/appVersion');

function folders() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-store-'));
  const homedir = path.join(root, 'home');
  fs.mkdirSync(homedir);
  return { homedir, old: path.join(root, 'roaming', 'PolyKit'), env: { APPDATA: path.join(root, 'roaming') } };
}
const put = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
};

test('only the Windows Store package counts as the Store build', () => {
  assert.equal(isStoreBuild({ platform: 'win32', windowsStore: true }), true);
  assert.equal(isStoreBuild({ platform: 'win32' }), false);
  assert.equal(isStoreBuild({ platform: 'darwin', windowsStore: true }), false);
});

test('a new person starts with an empty folder in their home', () => {
  const f = folders();
  assert.deepEqual(prepareStoreData(f), { dir: path.join(f.homedir, 'PolyKit'), copied: false });
  assert.deepEqual(fs.readdirSync(path.join(f.homedir, 'PolyKit')), []);
});

test('the installed version’s data is copied once, with offline files pointing at the copy', () => {
  const f = folders();
  put(path.join(f.old, 'config.json'), '{"theme":"dark"}');
  put(path.join(f.old, 'notes', 'a.md'), 'hello');
  put(path.join(f.old, 'offline_vault', 'x.pdf'), 'pdf');
  put(path.join(f.old, 'offline_vault', 'search_index.json'), JSON.stringify({ localPath: path.join(f.old, 'offline_vault', 'x.pdf'), other: 'C:\\Keep\\y.pdf' }));
  put(path.join(f.old, 'GPUCache', 'data'), 'x');
  put(path.join(f.old, 'Local Storage', 'leveldb', 'LOCK'), '');
  put(path.join(f.old, 'Local Storage', 'leveldb', '1.log'), 'saved');
  const { dir, copied } = prepareStoreData(f);
  assert.equal(copied, true);
  assert.equal(fs.readFileSync(path.join(dir, 'notes', 'a.md'), 'utf8'), 'hello');
  assert.equal(fs.readFileSync(path.join(dir, 'Local Storage', 'leveldb', '1.log'), 'utf8'), 'saved');
  assert.equal(fs.existsSync(path.join(dir, 'GPUCache')), false);
  assert.equal(fs.existsSync(path.join(dir, 'Local Storage', 'leveldb', 'LOCK')), false);
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'offline_vault', 'search_index.json'), 'utf8'));
  assert.deepEqual(index, { localPath: path.join(dir, 'offline_vault', 'x.pdf'), other: 'C:\\Keep\\y.pdf' });
  assert.match(fs.readFileSync(path.join(f.old, 'offline_vault', 'search_index.json'), 'utf8'), /roaming/, 'the original is untouched');

  put(path.join(f.old, 'notes', 'a.md'), 'changed later');
  assert.equal(prepareStoreData(f).copied, false);
  assert.equal(fs.readFileSync(path.join(dir, 'notes', 'a.md'), 'utf8'), 'hello');
});

test('a copy that fails leaves nothing that looks like a finished one', () => {
  const f = folders();
  put(path.join(f.old, 'config.json'), '{}');
  const broken = { ...fs, cpSync: (from, to) => { put(path.join(to, 'config.json'), '{'); throw new Error('EBUSY'); } };
  assert.throws(() => prepareStoreData({ ...f, fsModule: broken }), /EBUSY/);
  assert.equal(fs.existsSync(path.join(f.homedir, 'PolyKit')), false);
  assert.equal(prepareStoreData(f).copied, true, 'the next start tries again');
});

test('the first start of a new version saves a copy of the data', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-store-'));
  const made = [];
  const snapshot = async (o) => made.push(o.appVersion);
  const run = (appVersion) => snapshotAfterStoreUpdate({ dataDir, appVersion, snapshot });
  assert.equal(await run('4.2.0'), false);
  assert.equal(await run('4.2.0'), false);
  assert.equal(await run('4.3.0'), true);
  assert.deepEqual(made, ['4.2.0']);
  await snapshotAfterStoreUpdate({ dataDir, appVersion: '4.4.0', snapshot: async () => { throw new Error('full'); } });
  assert.equal(await run('4.4.0'), true, 'a copy that failed is made at the next start');
});

test('the Store build never looks for updates and opens the Store instead', async () => {
  assert.equal(U.installMode({ platform: 'win32', isPackaged: true, windowsStore: true, execPath: 'C:\\x\\PolyKit.exe' }), 'store');
  const opened = [];
  const updates = createUpdateManager({
    app: { isPackaged: true },
    shell: { openExternal: (url) => opened.push(url) },
    store: { loadConfig: () => ({}), getUserDataDir: () => os.tmpdir() },
    fetchImpl: () => assert.fail('asked GitHub'),
    env: {},
    platform: 'win32',
    windowsStore: true,
  });
  updates.schedule();
  assert.equal((await updates.check({ manual: true })).status, 'idle');
  assert.equal((await updates.install()).success, false);
  updates.openDownload();
  assert.deepEqual(opened, ['ms-windows-store://downloadsandupdates']);
});

test('start-up is left to Windows Settings', () => {
  const app = { setLoginItemSettings: () => assert.fail('wrote a login item'), getLoginItemSettings: () => assert.fail('read a login item') };
  assert.equal(applyAutostart(true, { app, platform: 'win32', windowsStore: true, isSmokeMode: false }).method, 'windows-settings');
  assert.equal(getAutostartState(true, { app, platform: 'win32', windowsStore: true, isSmokeMode: false }).method, 'windows-settings');
});

test('the package lists every PolyKit file type, link and picture', () => {
  const text = manifest({ name: 'A.PolyKit', publisher: 'CN=1234', publisherDisplayName: 'Me & Co', displayName: 'PolyKit' });
  assert.match(text, new RegExp(`Version="${APP_CORE_VERSION.replaceAll('.', '\\.')}\\.0"`));
  assert.match(text, /<PublisherDisplayName>Me &amp; Co</);
  assert.ok(!text.includes('{{'));
  for (const { ext } of pkg.build.fileAssociations) assert.ok(text.includes(`<uap:FileType>.${ext}</uap:FileType>`), ext);
  for (const scheme of pkg.build.protocols[0].schemes) assert.ok(text.includes(`<uap:Protocol Name="${scheme}">`), scheme);
  const assets = fs.readdirSync(path.join(ROOT, 'build', 'store', 'assets'));
  for (const [, name] of text.matchAll(/assets\\([A-Za-z0-9]+)\.png/g)) assert.ok(assets.some((a) => a.startsWith(`${name}.`)), name);
  assert.throws(() => manifest({ name: '', publisher: 'x', publisherDisplayName: 'x', displayName: 'x' }), /IDENTITY/);
});

test('the Store update action builds this package, keeps its secret out of logs and names a listed product', () => {
  const { MICROSOFT_STORE, RELEASE_ARTIFACTS } = require('../../src/shared/projectMeta');
  assert.ok(MICROSOFT_STORE.url.endsWith(`/${MICROSOFT_STORE.id}`));
  assert.ok(MICROSOFT_STORE.catalogUrl.includes(`/${MICROSOFT_STORE.id}?`));
  const flow = fs.readFileSync(path.join(ROOT, '.github', 'workflows', 'store-update.yml'), 'utf8').replace(/\r/g, '');
  assert.ok(flow.includes('run: npm run build:store'));
  assert.ok(pkg.scripts['build:store']);
  assert.match(RELEASE_ARTIFACTS.windowsStore('1.2.3'), /-Store\.msix$/);
  assert.match(flow, /uses: microsoft\/microsoft-store-apppublisher@[0-9a-f]{40} /, 'pinned to a commit');
  for (const [, script] of flow.matchAll(/run: \|\n([\s\S]*?)(?=\n {6}- |\n {6}#|$)/g)) assert.ok(!script.includes('${{'), 'values reach scripts through env');
});
