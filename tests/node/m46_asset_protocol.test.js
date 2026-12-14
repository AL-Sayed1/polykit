'use strict';

// Stage N3: allowed roots (I-3b) and the polykit-asset:// protocol.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createFileConfinement } = require('../../src/main/fileConfinement');
const { createAssetResponder, registerAppSchemes, parseRange } = require('../../src/main/assetProtocol');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m46-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const put = (rel, text = 'data') => {
  const file = path.join(TMP, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return file;
};

const roots = {
  app: { getPath: () => TMP },
  offlineVault: { rootDir: path.join(TMP, 'offline_vault'), getFilesDir: () => path.join(TMP, 'offline_vault', 'files') },
  downloadManager: { readCacheDir: path.join(TMP, 'read_cache') },
  notebookStore: { media: { dir: path.join(TMP, 'notes', 'assets') } },
};
const confinement = createFileConfinement(roots);
const respond = createAssetResponder({ confinement });
const get = (url, headers = {}, method = 'GET') => respond({ url, method, headers: new Headers(headers) });

const pdf = put('offline_vault/files/IT 1/Lecture (1).pdf', '%PDF-1.4 synthetic');
const image = put('notes/assets/abc.png', '0123456789');
put('preview_cache/a.txt');
put('preview_cache_evil/b.png');
put('secret.png');
put('notes/index.json', '{}');

test('only the named roots are allowed, and never a root itself or a sibling with the same prefix', () => {
  for (const file of [pdf, image, path.join(TMP, 'preview_cache', 'a.txt'), path.join(TMP, 'read_cache', 'missing.pdf')]) {
    assert.equal(confinement.isPathInsideAllowedRoots(file), true, file);
  }
  for (const file of [
    path.join(TMP, 'secret.png'),
    path.join(TMP, 'preview_cache_evil', 'b.png'),
    path.join(TMP, 'preview_cache', '..', 'secret.png'),
    path.join(TMP, 'preview_cache'),
    path.join(TMP, 'notes', 'index.json'),
    `${path.join(TMP, 'preview_cache', 'a.txt')}\0.png`,
    '',
    null,
  ]) {
    assert.equal(confinement.isPathInsideAllowedRoots(file), false, String(file));
  }
});

test('a link inside a root cannot lead out of it', () => {
  const outside = path.join(TMP, 'outside');
  put('outside/loot.png');
  const link = path.join(TMP, 'preview_cache', 'escape');
  // A junction needs no special rights on Windows; macOS uses a directory symlink.
  fs.symlinkSync(outside, link, process.platform === 'win32' ? 'junction' : 'dir');
  assert.equal(confinement.isPathInsideAllowedRoots(path.join(link, 'loot.png')), false);
  assert.equal(confinement.resolveAssetUrl('polykit-asset://preview/escape/loot.png'), null);
});

test('asset URLs round-trip and traversal in any spelling is rejected', () => {
  const url = confinement.toAssetUrl(pdf);
  assert.equal(url, 'polykit-asset://vaultfiles/IT%201/Lecture%20(1).pdf');
  assert.equal(confinement.resolveAssetUrl(url).file, pdf);
  assert.equal(confinement.resolveAssetUrl(`${url}#page=2`).file, pdf);
  assert.equal(confinement.toAssetUrl(path.join(TMP, 'secret.png')), null);
  for (const bad of [
    'polykit-asset://preview/../secret.png',
    'polykit-asset://preview/%2e%2e/secret.png',
    'polykit-asset://preview/%2E%2E%2Fsecret.png',
    'polykit-asset://preview/..%5Csecret.png',
    'polykit-asset://preview/%2Fetc%2Fpasswd',
    'polykit-asset://preview/C%3A/secret.png',
    'polykit-asset://preview//a.txt',
    'polykit-asset://preview/%00',
    'polykit-asset://preview/%',
    'polykit-asset://userdata/secret.png',
    'polykit-asset://preview',
    'file:///etc/passwd',
  ]) {
    assert.equal(confinement.resolveAssetUrl(bad), null, bad);
  }
});

test('files are served with their type; cached files are not stored', async () => {
  const res = await get(confinement.toAssetUrl(pdf));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(await res.text(), '%PDF-1.4 synthetic');

  const part = await get('polykit-asset://notes/abc.png', { range: 'bytes=2-4' });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 2-4/10');
  assert.equal(await part.text(), '234');
  assert.match(part.headers.get('cache-control'), /immutable/);
  assert.equal((await get('polykit-asset://notes/abc.png', { range: 'bytes=99-' })).status, 416);
});

test('no directory listing, unknown types, missing files, web origins or writes', async () => {
  assert.equal((await get('polykit-asset://vaultfiles/IT%201')).status, 404);
  assert.equal((await get('polykit-asset://preview/a.txt')).status, 404);
  assert.equal((await get('polykit-asset://notes/none.png')).status, 404);
  assert.equal((await get('polykit-asset://notes/abc.png', { referer: 'https://example.com/' })).status, 403);
  assert.equal((await get('polykit-asset://notes/abc.png', {}, 'POST')).status, 405);
  assert.deepEqual(parseRange('bytes=-3', 10), [7, 9]);
  assert.equal(parseRange('items=1', 10), null);
});

test('the app schemes are registered in one call, and the page CSP no longer allows file:', () => {
  const calls = [];
  registerAppSchemes({ registerSchemesAsPrivileged: (list) => calls.push(list) });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].map((s) => s.scheme), ['polykit-widget', 'polykit-asset', 'polykit-addon']);
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'renderer', 'index.html'), 'utf8');
  const csp = /http-equiv="Content-Security-Policy"[^>]*content="([^"]+)"/.exec(html)[1];
  assert.doesNotMatch(csp, /\bfile:/);
  for (const directive of ['img-src', 'media-src', 'frame-src']) {
    assert.match(csp, new RegExp(`${directive}[^;]*polykit-asset:`));
  }
});
