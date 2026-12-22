'use strict';

// The document reader: its IPC (which file may be opened, what is kept), its geometry, citations, and api.documents.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { NotebookStore } = require('../../src/services/notebookStore');
const readerIpc = require('../../src/main/ipc/reader');
const Geometry = require('../../src/shared/readerGeometry');
const blocks = require('../../src/shared/notebookBlocks');
const { plain } = require('../../src/renderer/features/reader/cite');

const pdf = (label) => Buffer.from(`%PDF-1.4\n% ${label}\n%%EOF`);
const SITE = 'https://lms.example.edu';
const COURSE_FILE = { kind: 'remote', provider: 'demo-lms', name: 'Week 1.pdf', fileurl: `${SITE}/files/1`, timemodified: 100 };
const mark = { id: 'h-abc12345', type: 'text', color: 'green', rects: [{ p: 1, x: 0.1, y: 0.2, w: 0.5, h: 0.02 }], text: 'Key idea' };

/** The real handlers over a temporary profile and one pretend learning platform. */
function mount(t) {
  const dataDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pk-reader-')));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const notebookStore = new NotebookStore({ dataDir });
  const file = path.join(dataDir, 'preview_cache', 'week1.pdf');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, pdf('one'));
  const handlers = {};
  const source = { id: 'demo-lms', label: 'Demo', normalizeUrl: (u) => String(u).replace(/\?.*$/, '') };
  const fetched = [];
  readerIpc.register({
    app: { getPath: () => dataDir },
    ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
    shell: { openPath: async () => '' },
    dataDir,
    notebookStore,
    offlineVault: { findLocalFile: () => null, getFilesDir: () => path.join(dataDir, 'offline_vault', 'files'), getVaultDir: () => path.join(dataDir, 'offline_vault') },
    downloadManager: { fetchToCache: async (_source, request) => { fetched.push(request.fileurl); return { localPath: file }; } },
    addonHost: { fileSources: { get: (id) => (id === source.id ? source : null), sameAllowedOrigin: (_s, url) => url.startsWith(SITE) } },
    getMainWindow: () => null,
    documentPdf: { toPdf: async () => { const out = path.join(dataDir, 'preview_cache', 'made.pdf'); fs.writeFileSync(out, pdf('made')); return out; } },
  });
  return { notebookStore, dataDir, file, fetched, call: (name, payload) => handlers[`reader:${name}`](null, payload) };
}

test('a course file opens through its own file source only, and is one document however its link is spelled', async (t) => {
  const { call, fetched } = mount(t);
  const opened = await call('open', { material: { ...COURSE_FILE, fileurl: `${COURSE_FILE.fileurl}?download=1` } });
  assert.equal(opened.success, true, opened.message);
  assert.equal(Buffer.from(opened.data).toString(), pdf('one').toString());
  assert.deepEqual(fetched, [COURSE_FILE.fileurl]);
  assert.equal((await call('open', { material: COURSE_FILE })).source.id, opened.source.id);
  assert.match((await call('open', { material: { ...COURSE_FILE, fileurl: 'https://evil.example/files/1' } })).message, /not on your connected/);
  assert.match((await call('open', { material: { ...COURSE_FILE, provider: 'other' } })).message, /No file provider/);
  assert.equal((await call('open', { material: { kind: 'attachment', ref: '../../config.json', name: 'x.pdf' } })).success, false);
  assert.equal((await call('open', { sourceId: '../../config' })).success, false);
});

test('the PDF is kept from the first highlight on, so a changed course file cannot move it', async (t) => {
  const { call, file, notebookStore } = mount(t);
  const { source } = await call('open', { material: COURSE_FILE });
  assert.equal(source.file, null, 'only looking keeps nothing');
  assert.equal((await call('saveHighlight', { sourceId: source.id, highlight: mark })).success, true);
  assert.ok(notebookStore.sourceFilePath(notebookStore.readSource(source.id).file));

  fs.writeFileSync(file, pdf('two'));
  const newer = { ...COURSE_FILE, timemodified: 200 };
  const again = await call('open', { material: newer });
  assert.equal(again.outdated, true);
  assert.equal(Buffer.from(again.data).toString(), pdf('one').toString());
  const updated = await call('open', { material: newer, latest: true });
  assert.equal(Buffer.from(updated.data).toString(), pdf('two').toString());
  assert.equal(updated.source.highlights.length, 1);
  assert.equal((await call('open', { material: newer })).outdated, false);
});

test('a slide deck is converted once and its pages are kept', async (t) => {
  const { call, file, notebookStore } = mount(t);
  fs.writeFileSync(file, 'PK not a pdf');
  const { source, data, message } = await call('open', { material: { ...COURSE_FILE, name: 'Week 1.pptx' } });
  assert.equal(message, undefined);
  assert.equal(Buffer.from(data).toString(), pdf('made').toString());
  assert.ok(notebookStore.sourceFilePath(source.file));
  assert.match((await call('open', { material: { ...COURSE_FILE, name: 'Sheet.xlsx', fileurl: `${SITE}/files/2` } })).message, /PolyKit reads PDF/);
});

test('selected text is one box per line and reads as one paragraph', () => {
  const lines = Geometry.mergeLines([{ x: 0, y: 0, w: 40, h: 10 }, { x: 42, y: 1, w: 30, h: 9 }, { x: 0, y: 14, w: 20, h: 10 }, { x: 5, y: 5, w: 0, h: 10 }]);
  assert.deepEqual(lines, [{ x: 0, y: 0, w: 72, h: 10 }, { x: 0, y: 14, w: 20, h: 10 }]);
  assert.equal(Geometry.cleanText('photo-\nsynthesis  makes\nsugar'), 'photosynthesis makes sugar');
});

test('search ignores case and accents and finds words across lines', () => {
  const { text, starts } = Geometry.pageText([{ str: 'Café', hasEOL: true }, { str: 'society' }]);
  assert.deepEqual(Geometry.findAll(text, 'cafe SOCIETY'), [{ from: 0, to: 12 }]);
  assert.deepEqual(Geometry.locate(starts, [{ str: 'Café' }, { str: 'society' }], 7), { item: 1, offset: 2 });
  assert.deepEqual(Geometry.findAll('a (b) c', '(b)'), [{ from: 2, to: 5 }]);
});

test('quoted text cannot turn into a card, a blank or a link', () => {
  const quoted = plain('Map :: a >> b {{c}} [[d]]');
  assert.deepEqual(blocks.parse(quoted).blocks, []);
  assert.doesNotMatch(quoted, /\[\[/);
});

test('a card made in the reader keeps its page link on the line and out of the card', () => {
  const link = '[p. 3](polykit://open/source/src_0123456789abcdef#h-abc12345)';
  const line = `- Osmosis :: water moves ${link} ^b-abcdef`;
  assert.deepEqual(blocks.toCard(blocks.parse(line).blocks[0]), { type: 'flashcard', prompt: 'Osmosis', answerText: 'water moves' });
  assert.equal(blocks.rewriteBlock(line, 'b-abcdef', 'Osmosis :: water crosses'), `- Osmosis :: water crosses ${link} ^b-abcdef`);
  assert.equal(blocks.toCard(blocks.parse(`Osmosis :: ${link} is why ^b-abcdef`).blocks[0]).answerText, `${link} is why`);
});

test('a file found in the Offline Vault names its source, so Spotlight can open it in the reader', (t) => {
  const { OfflineVault } = require('../../src/services/offlineVault');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-reader-vault-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const vault = new OfflineVault({ dataDir });
  vault.indexLocalBuffer({ courseId: 'demo-lms:7', filename: 'Week 1.txt', fileurl: `${SITE}/files/1`, timemodified: 100, mimetype: 'text/plain' }, Buffer.from('osmosis and membranes'));
  vault.indexLocalBuffer({ courseId: '9', filename: 'Old.txt', fileurl: `${SITE}/files/2`, mimetype: 'text/plain' }, Buffer.from('osmosis again'));
  const hits = vault.search('osmosis');
  assert.deepEqual(hits.map((h) => [h.filename, h.providerId]).sort(), [['Old.txt', ''], ['Week 1.txt', 'demo-lms']]);
  assert.equal(hits.find((h) => h.providerId).timemodified, 100);
});
