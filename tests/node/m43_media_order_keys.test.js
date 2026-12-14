'use strict';

// Stage N1: the shared content-addressed media store and the sortable order keys.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { ContentAddressedMedia, IMAGE_EXTS, DOCUMENT_EXTS } = require('../../src/services/contentAddressedMedia');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { keyBetween } = require('../../src/shared/fractionalIndex');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m43-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));
const dir = () => fs.mkdtempSync(path.join(TMP, 'd-'));

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n%%EOF');
const zip = (entry) => Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), Buffer.from(entry)]);
const documents = () => new ContentAddressedMedia({ dir: dir(), exts: [...IMAGE_EXTS, ...DOCUMENT_EXTS] });

test('files are named by content, deduplicated and private', () => {
  const media = documents();
  const first = media.save({ buffer: PNG, filename: 'a.png' });
  const second = media.save({ buffer: PNG, filename: 'b.png' });
  assert.equal(first.mediaId, second.mediaId);
  assert.match(first.mediaId, /^[a-f0-9]{40}\.png$/);
  assert.deepEqual([first.width, first.height], [1, 1]);
  assert.deepEqual(fs.readdirSync(media.dir), [first.mediaId]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(media.pathFor(first.mediaId)).mode & 0o777, 0o600);
});

test('documents are recognised by their bytes and must match what they claim', () => {
  const media = documents();
  assert.match(media.save({ buffer: PDF }).mediaId, /\.pdf$/);
  assert.match(media.save({ buffer: zip('word/document.xml'), filename: 'a.docx' }).mediaId, /\.docx$/);
  assert.match(media.save({ buffer: zip('ppt/presentation.xml') }).mediaId, /\.pptx$/);
  assert.throws(() => media.save({ buffer: PDF, filename: 'a.png' }), /does not match/);
  assert.throws(() => media.save({ buffer: zip('ppt/presentation.xml'), filename: 'a.docx' }), /does not match/);
  assert.throws(() => media.save({ buffer: zip('payload.exe'), filename: 'a.zip' }), /Unsupported file format/);
  assert.throws(() => media.save({ buffer: Buffer.from('MZ\x90\x00'), filename: 'a.exe' }), /Unsupported file format/);
});

test('size caps: 10 MB for images, 50 MB for documents', () => {
  const media = documents();
  assert.throws(() => media.save({ buffer: Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024)]) }), /10 MB/);
  assert.throws(() => media.save({ buffer: Buffer.concat([PDF, Buffer.alloc(50 * 1024 * 1024)]) }), /50 MB/);
});

test('ids cannot traverse out of the media folder', () => {
  const media = documents();
  for (const id of ['../x.png', '..\\x.png', 'a/b.png', `${'a'.repeat(40)}.exe`, `${'a'.repeat(40)}.png/..`]) {
    assert.equal(media.pathFor(id), null, id);
  }
});

test('study decks still accept images only, with the same messages', () => {
  const store = new StudyDeckStore({ dataDir: dir(), configStore: { loadConfig: () => ({}), saveConfig: () => {} } });
  assert.throws(() => store.saveMedia({ buffer: PDF }), /Unsupported image format\. Allowed: PNG, JPEG, GIF, WebP, SVG\./);
  assert.throws(() => store.saveMedia({ dataUrl: 'data:application/pdf;base64,JVBERg==' }), /Invalid image data URI/);
  assert.throws(() => store.saveMedia({}), /No image data provided/);
  const { mediaId } = store.saveMedia({ buffer: PNG });
  assert.match(store.loadMediaDataUrl(mediaId).dataUrl, /^data:image\/png;base64,/);
});

test('order keys sort between their neighbours, wherever items are inserted', () => {
  const keys = [keyBetween(null, null)];
  let seed = 5;
  for (let i = 0; i < 3000; i += 1) {
    seed = (seed * 48271) % 2147483647;
    const at = seed % (keys.length + 1);
    keys.splice(at, 0, keyBetween(keys[at - 1] ?? null, keys[at] ?? null));
  }
  for (let i = 1; i < keys.length; i += 1) assert.ok(keys[i - 1] < keys[i], `${keys[i - 1]} < ${keys[i]}`);
  assert.ok(keys.every((k) => !k.endsWith('0')));
});

test('order keys stay short when appending, prepending or splitting one gap', () => {
  let last = null;
  for (let i = 0; i < 5000; i += 1) last = keyBetween(last, null);
  assert.ok(last.length < 100, String(last.length));
  let first = keyBetween(null, null);
  for (let i = 0; i < 500; i += 1) first = keyBetween(null, first);
  assert.ok(first.length < 100, String(first.length));
  const low = keyBetween(null, null);
  let high = keyBetween(low, null);
  for (let i = 0; i < 500; i += 1) high = keyBetween(low, high);
  assert.ok(low < high && high.length < 110, String(high.length));
  assert.throws(() => keyBetween('b', 'a'), /before/);
});
