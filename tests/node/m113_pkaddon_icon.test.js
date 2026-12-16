'use strict';

// The picture a file manager shows for a .pkaddon file (src/services/pkaddonIcon.js and the native ones that follow it).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');

const Icon = require('../../src/services/pkaddonIcon');
const { run } = require('../../src/main/thumbnailCli');

const FILETYPES = path.resolve(__dirname, '..', '..', 'assets', 'filetypes');
const frame = fs.readFileSync(path.join(FILETYPES, 'pkaddon-frame.png'));
const layout = JSON.parse(fs.readFileSync(path.join(FILETYPES, 'pkaddon-frame.json'), 'utf8'));

const red = () => {
  const data = Buffer.alloc(128 * 128 * 4);
  for (let i = 0; i < data.length; i += 4) data.set([200, 10, 10, 255], i);
  return Icon.encodePng({ width: 128, height: 128, data });
};
const pack = (logo, extra = {}) => zlib.gzipSync(Buffer.from(JSON.stringify({
  format: 'polykit-addon',
  formatVersion: 1,
  manifest: { id: 'demo', name: 'Demo', version: '1.0.0', ...(logo ? { logo: 'logo.png' } : {}) },
  files: logo ? { 'logo.png': { encoding: 'base64', data: logo.toString('base64') } } : {},
  ...extra,
})));
const pixel = (png, x, y) => {
  const img = Icon.decodePng(png);
  return [...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4)];
};

test('the logo is drawn into the slot of the addon page', () => {
  const png = Icon.thumbnail(pack(red()), { frame, layout, size: 512 });
  const { x, y, width, height } = layout.slot;
  assert.deepEqual(pixel(png, x + width / 2, y + height / 2), [200, 10, 10, 255]);
  assert.deepEqual(pixel(png, x, y), pixel(frame, x, y), 'the corners of the slot are rounded');
  assert.deepEqual(pixel(png, 2, 2), [0, 0, 0, 0], 'around the page stays clear');
  assert.equal(Icon.decodePng(Icon.thumbnail(pack(red()), { frame, layout, size: 64 })).width, 64);
});

test('anything that is not an addon with a usable logo gets no thumbnail', () => {
  const make = (bytes) => Icon.thumbnail(bytes, { frame, layout });
  assert.equal(make(pack(null)), null);
  assert.equal(make(pack(Buffer.from('not a picture'))), null);
  assert.equal(make(pack(Buffer.alloc(300 * 1024))), null);
  assert.equal(make(Buffer.from('plain text')), null);
  assert.equal(make(zlib.gzipSync(Buffer.from('{"format":"something-else"}'))), null);
  assert.equal(make(zlib.gzipSync(Buffer.alloc(130 * 1024 * 1024))), null, 'a gzip bomb stops at the size cap');
});

test('the command a Linux file manager runs writes the picture', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-thumb-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const input = path.join(dir, 'demo.pkaddon');
  const output = path.join(dir, 'out.png');
  fs.writeFileSync(input, pack(red()));
  assert.equal(run([input, output, '128'], FILETYPES), true);
  assert.equal(Icon.decodePng(fs.readFileSync(output)).width, 128);
  fs.writeFileSync(input, pack(null));
  assert.equal(run([input, path.join(dir, 'none.png')], FILETYPES), false);
});
