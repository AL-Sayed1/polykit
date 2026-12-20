'use strict';

// Phase 1 regression tests: security boundaries (I-3b / I-8) and critical runtime bugs.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { REPO_ROOT } = require('../shared/sourceTree');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { ContentAddressedMedia } = require('../../src/services/contentAddressedMedia');
const { OfflineVault } = require('../../src/services/offlineVault');
const { sendDesktopNotification } = require('../../src/services/osIntegration');
const studyIpc = require('../../src/main/ipc/study');
const themeIpc = require('../../src/main/ipc/theme');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m75-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2m0AAAAASUVORK5CYII=',
  'base64'
);

test('study:saveMedia rejects filePath, ContentAddressedMedia enforces image magic bytes, and _ingestMediaRef rejects local paths', async () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'media-'));
  const secretFile = path.join(dir, 'secret.json');
  fs.writeFileSync(secretFile, '{"token":"super-secret"}', 'utf8');
  const realImg = path.join(dir, 'real.png');
  fs.writeFileSync(realImg, TINY_PNG);

  const media = new ContentAddressedMedia({ dir: path.join(dir, 'media') });
  assert.throws(
    () => media.save({ buffer: Buffer.from('{"secret":1}'), mime: 'image/png', filename: 'fake.png' }),
    /does not match/i
  );
  assert.ok(media.save({ buffer: TINY_PNG, mime: 'image/png', filename: 'ok.png' }).mediaId.endsWith('.png'));

  const store = new StudyDeckStore({ dataDir: dir });
  assert.equal(store._ingestMediaRef(realImg), null, 'string local path must not be ingested');
  assert.equal(store._ingestMediaRef({ filePath: realImg }), null, 'object filePath must not be ingested');

  const handlers = {};
  studyIpc.register({
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; } },
    studyDeckStore: store,
    getMainWindow: () => null,
  });
  const blocked = await handlers['study:saveMedia']({}, { filePath: secretFile, mime: 'image/png' });
  assert.equal(blocked.success, false);
  const fakeDataUrl = `data:image/png;base64,${Buffer.from('not a png').toString('base64')}`;
  const badMagic = await handlers['study:saveMedia']({}, { dataUrl: fakeDataUrl });
  assert.equal(badMagic.success, false);
});

test('OfflineVault rejects home and filesystem roots as custom_dir', () => {
  const dir = fs.mkdtempSync(path.join(TMP, 'vault-'));
  const vault = new OfflineVault({ dataDir: dir });
  assert.throws(() => vault.setCustomDir(os.homedir(), { migrate: false }), /subfolder/i);
  assert.throws(() => vault.setCustomDir(path.parse(dir).root, { migrate: false }), /subfolder/i);
});

test('System theme does not clobber data-theme in preload and resolves OS Light in theme:set', () => {
  const preload = fs.readFileSync(path.join(REPO_ROOT, 'src', 'main', 'preload.js'), 'utf8');
  assert.doesNotMatch(preload, /setAttribute\(['"]data-theme['"]/, 'preload must not overwrite data-theme with "system"');

  const handlers = {};
  let bgColor = '';
  themeIpc.register({
    ipcMain: { handle: (ch, fn) => { handlers[ch] = fn; } },
    nativeTheme: { shouldUseDarkColors: false },
    store: { loadConfig: () => ({ theme: 'system' }), saveConfig: () => {} },
    getMainWindow: () => ({ isDestroyed: () => false, setBackgroundColor: (c) => { bgColor = c; }, webContents: { send() {} } }),
    normalizeTheme: (t) => t,
    applyNativeTheme: (t) => t,
  });
  handlers['theme:set']({}, 'system');
  if (process.platform !== 'darwin') assert.equal(bgColor, '#F6F2EB');
});

test('sendDesktopNotification keeps notification in activeSet until close or click', async () => {
  const active = new Set();
  let last = null;
  class FakeNotification {
    constructor() { this.handlers = {}; last = this; }
    on(ev, fn) { this.handlers[ev] = fn; }
    show() { this.handlers.show?.(); }
  }
  const res = sendDesktopNotification({
    Notification: FakeNotification,
    activeSet: active,
    title: 'Class soon',
    body: 'IT6011 in 10 min',
    platform: 'win32',
  });
  await res.promise;
  assert.equal(active.has(last), true, 'must stay referenced after show() so click handlers survive GC');
  last.handlers.close?.();
  assert.equal(active.has(last), false, 'removed cleanly on close');
});

test('Phase 1 renderer fixes: dispatcher toast, exam flag, spotlight bank ID, delegated data-jump', () => {
  const read = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
  const disp = read('src/renderer/features/shortcuts/dispatcher.js');
  assert.match(disp, /function toast\(\)/);

  const exam = read('src/renderer/features/study/exam.js');
  assert.equal((exam.match(/bindExamFlagBtn\(\);/g) || []).length, 4, 'bindExamFlagBtn wired for widgets + mcq/tf + match + text');

  const spot = read('src/renderer/features/spotlight.js');
  assert.ok(spot.includes("$('study-bank-pane')") && !spot.includes("$('study-mode-bank')"));

  const shell = read('src/renderer/features/shell.js');
  assert.match(shell, /document\.addEventListener\('click'[\s\S]{0,120}\[data-jump\]/);
});
