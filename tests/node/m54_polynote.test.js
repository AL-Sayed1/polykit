'use strict';

// Stage N9: .polynote bundles (round trip on a fresh data folder, hostile archives) and the print window rules.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m54-'));
process.env.POLYKIT_DATA_DIR = TMP;
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const { NotebookStore } = require('../../src/services/notebookStore');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { createNotebookCardSync } = require('../../src/services/notes/cardSync');
const polynote = require('../../src/services/notes/polynote');
const { writeZip, readZip } = require('../../src/services/storage/zip');
const sourceDocs = require('../../src/shared/sourceDocs');
const { isBundledUrl, PAGE } = require('../../src/main/notePdf');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const MOODLE = 'https://moodle.example.test/webservice/pluginfile.php/1/mod_resource/content/1';

function profile() {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'd-'));
  const notebookStore = new NotebookStore({ dataDir });
  const studyDeckStore = new StudyDeckStore({ dataDir });
  const notebookCardSync = createNotebookCardSync({ notebookStore, studyDeckStore });
  return { dataDir, notebookStore, studyDeckStore, notebookCardSync };
}

/** A notebook with one page holding a picture, a card, a question, a local file and a course file. */
function seed(p) {
  const book = p.notebookStore.createNode({ kind: 'notebook', title: 'Databases' });
  const picture = p.notebookStore.attach({ buffer: PNG, mime: 'image/png' });
  const markdown = `# Joins\n\n![dot|50%](${picture.ref})\n\nInner join :: matching rows only\n`;
  const page = p.notebookStore.createNode({ parentId: book.id, title: 'مقدمة Joins', markdown });
  p.notebookCardSync.sync(page.id);
  const { line } = p.notebookCardSync.createEmbed({ pageId: page.id, card: { type: 'flashcard', prompt: 'What is a key?', answerText: 'An identifier' } });
  const current = p.notebookStore.readPage({ id: page.id });
  p.notebookCardSync.save({ pageId: page.id, markdown: `${current.markdown}\n${line}\n`, expectedRevision: current.revision });
  const slides = path.join(p.dataDir, 'slides.pdf');
  fs.writeFileSync(slides, PDF);
  p.notebookStore.addMaterials({ pageId: page.id }, [
    { kind: 'attachment', ref: p.notebookStore.attach({ filePath: slides }).ref, name: 'slides.pdf' },
    { kind: 'remote', provider: 'moodle', name: 'week1.xlsx', fileurl: `${MOODLE}/week1.xlsx?token=SECRETTOKEN` },
    { kind: 'remote', provider: 'moodle', name: 'setup.exe', fileurl: `${MOODLE}/setup.exe` },
  ]);
  const course = path.join(p.dataDir, 'week1.xlsx');
  fs.writeFileSync(course, 'sheet bytes');
  return { book, page, materialFile: async () => course };
}

const exportOf = (p, id, materialFile) =>
  polynote.exportBundle({ notebookStore: p.notebookStore, studyDeckStore: p.studyDeckStore, id, materialFile });

test('a notebook bundle recreates pages, pictures, materials and cards on an empty profile', async () => {
  const from = profile();
  const { book, page, materialFile } = seed(from);
  const bundle = await exportOf(from, book.id, materialFile);
  assert.equal(bundle.pages, 1);
  assert.equal(bundle.materials, 2);
  assert.deepEqual(bundle.linkedOnly, ['setup.exe']);

  const files = readZip(bundle.buffer, polynote.LIMITS);
  const everything = [...files.values()].map((b) => b.toString('utf8')).join('\n');
  assert.doesNotMatch(everything, /SECRETTOKEN|wstoken|"fsrs"|"stats"/);
  assert.ok(!everything.includes(from.dataDir) && !everything.includes(from.dataDir.replace(/\\/g, '\\\\')), 'no local paths');

  const to = profile();
  const result = polynote.importBundle({ ...to, buffer: bundle.buffer });
  assert.deepEqual({ kind: result.kind, pages: result.pages, cards: result.cards }, { kind: 'notebook', pages: 1, cards: 2 });
  const imported = to.notebookStore.getTree().nodes.find((n) => n.kind === 'page');
  assert.equal(imported.title, 'مقدمة Joins');
  const text = to.notebookStore.readPage({ id: imported.id }).markdown;
  assert.equal(text, from.notebookStore.readPage({ id: page.id }).markdown);

  const materials = to.notebookStore.materials({ pageId: imported.id });
  assert.deepEqual(materials.map((m) => [m.kind, m.name]), [['attachment', 'slides.pdf'], ['attachment', 'week1.xlsx'], ['remote', 'setup.exe']]);
  for (const m of materials.filter((x) => x.kind === 'attachment')) {
    assert.ok(to.notebookStore.attachmentPath(m.ref.slice(7)), `${m.name} opens without the network`);
  }
  assert.ok(to.notebookStore.attachmentPath(/assets\/([\w.]+)/.exec(text)[1]), 'the picture came along');
  const cards = to.studyDeckStore.notebookCardsForPage(imported.id).map((c) => c.card.prompt).sort();
  assert.deepEqual(cards, ['Inner join', 'What is a key?']);
});

test('highlights, the PDF they were made on and the citations travel, even when the course is gone', async () => {
  const from = profile();
  const store = from.notebookStore;
  const book = store.createNode({ kind: 'notebook', title: 'Biology' });
  const course = { kind: 'remote', provider: 'demo-lms', name: 'Cells.pptx', fileurl: 'https://lms.example.edu/files/7' };
  const source = store.ensureSource(course, { file: store.keepSourceFile(PDF) });
  const picture = store.attach({ buffer: PNG, mime: 'image/png' });
  store.saveHighlight(source.id, { id: 'h-aaaa1111', type: 'area', color: 'blue', rects: [{ p: 3, x: 0.1, y: 0.1, w: 0.4, h: 0.2 }], image: picture.ref, note: 'Exam!' });
  const page = store.createNode({ parentId: book.id, title: 'Cells', markdown: `Membranes [p. 3](polykit://open/source/${source.id}#h-aaaa1111)\n` });
  store.addMaterials({ pageId: page.id }, [course]);
  const { buffer } = await exportOf(from, book.id, async () => { throw new Error('offline'); });

  const to = profile();
  polynote.importBundle({ ...to, buffer });
  const imported = to.notebookStore.getTree().nodes.find((n) => n.kind === 'page');
  const cited = sourceDocs.citationsIn(to.notebookStore.readPage({ id: imported.id }).markdown)[0];
  const copy = to.notebookStore.readSource(cited.sourceId);
  assert.deepEqual(copy.highlights.map((h) => [h.id, h.note]), [['h-aaaa1111', 'Exam!']]);
  assert.equal(cited.highlightId, 'h-aaaa1111');
  assert.equal(copy.material.kind, 'attachment', 'it opens without the course');
  assert.ok(to.notebookStore.attachmentPath(copy.material.ref.slice(7)));
  assert.ok(to.notebookStore.attachmentPath(copy.highlights[0].image.slice(7)), 'the cropped picture came along');
  assert.equal(to.notebookStore.sourceCitations(copy.id).length, 1);

  const files = readZip(buffer, polynote.LIMITS);
  const manifest = JSON.parse(files.get('manifest.json').toString('utf8'));
  for (const bad of [{ id: '../x' }, { pdf: 'pages/n1.md' }, { file: 'materials/99.pdf' }]) {
    const next = new Map(files);
    next.set('manifest.json', Buffer.from(JSON.stringify({ ...manifest, sources: [{ ...manifest.sources[0], ...bad }] })));
    assert.throws(() => polynote.readBundle(writeZip(next)), /Not a usable \.polynote/, JSON.stringify(bad));
  }
});

test('importing next to the original keeps both sets of cards', async () => {
  const p = profile();
  const { page, materialFile } = seed(p);
  const { buffer } = await exportOf(p, page.id, materialFile);
  const copy = polynote.importBundle({ ...p, buffer });
  assert.notEqual(copy.id, page.id);
  assert.equal(p.studyDeckStore.notebookCardsForPage(page.id).length, 2);
  assert.equal(p.studyDeckStore.notebookCardsForPage(copy.id).length, 2);
});

test('an export that cannot include a course file fails and names it', async () => {
  const p = profile();
  const { page } = seed(p);
  await assert.rejects(() => exportOf(p, page.id, async () => { throw new Error('offline'); }), /could not be included: week1\.xlsx/);
});

test('hostile archives are refused before anything is written', () => {
  const manifest = (nodes, extra = {}) => Buffer.from(JSON.stringify({ format: 'polynote', version: 1, nodes, ...extra }));
  const page = { ref: 'n0', kind: 'page', parent: null, title: 'x', file: 'pages/n0.md' };
  const good = [['manifest.json', manifest([page])], ['pages/n0.md', Buffer.from('hi')]];
  const bad = {
    traversal: [...good, ['../evil.md', Buffer.from('x')]],
    absolute: [...good, ['/etc/passwd', Buffer.from('x')]],
    drive: [...good, ['C:\\evil.txt', Buffer.from('x')]],
    nested: [...good, ['materials/../1.pdf', Buffer.from('x')]],
    program: [...good, ['materials/1.exe', Buffer.from('MZ')]],
    webpage: [...good, ['materials/1.html', Buffer.from('<script>')]],
    forged: [...good, [`attachments/${'a'.repeat(40)}.png`, PNG]],
    newer: [['manifest.json', manifest([page], { version: 2 })], good[1]],
    orphan: [['manifest.json', manifest([page, { ...page, ref: 'n1', parent: 'n0', file: 'pages/n1.md' }])], good[1], ['pages/n1.md', Buffer.from('x')]],
    noPage: [good[0]],
    notBundle: [['manifest.json', Buffer.from('{}')]],
  };
  const p = profile();
  for (const [name, entries] of Object.entries(bad)) {
    assert.throws(() => polynote.importBundle({ ...p, buffer: writeZip(entries) }), Error, name);
  }
  assert.throws(() => polynote.importBundle({ ...p, buffer: Buffer.from('not a zip at all, just some text') }), /damaged/);
  assert.equal(p.notebookStore.getTree().nodes.length, 0);
  assert.doesNotThrow(() => polynote.importBundle({ ...p, buffer: writeZip(good) }));
});

test('size limits stop oversized and lying archives', () => {
  const zip = writeZip([['pages/n0.md', Buffer.alloc(4096)]]);
  assert.throws(() => readZip(zip, { entries: 10, entry: 1024, total: 8192 }), /too large/);
  assert.throws(() => readZip(zip, { entries: 0, entry: 8192, total: 8192 }), /too many/);
  const lying = Buffer.from(zip);
  lying.writeUInt32LE(8, lying.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 24);
  assert.throws(() => readZip(lying, polynote.LIMITS), /damaged/);
});

test('a card cannot make the import read a file from this computer', () => {
  const p = profile();
  const secret = path.join(p.dataDir, 'secret.png');
  fs.writeFileSync(secret, PNG);
  const page = { ref: 'n0', kind: 'page', parent: null, title: 'x', file: 'pages/n0.md' };
  const buffer = writeZip([
    ['manifest.json', Buffer.from(JSON.stringify({ format: 'polynote', version: 1, nodes: [page] }))],
    ['pages/n0.md', Buffer.from('<!-- pk:q id=b-abc123 -->\n')],
    ['cards.json', Buffer.from(JSON.stringify({ cards: [{ page: 'n0', blockId: 'b-abc123', card: { type: 'flashcard', prompt: 'p', answerText: 'a', promptImage: secret, prompt_image: secret } }] }))],
  ]);
  const { id } = polynote.importBundle({ ...p, buffer });
  assert.ok(!p.studyDeckStore.notebookCardsForPage(id)[0].card.promptImage);
});

test('the print window loads only bundled files and allows no connections', () => {
  const { pathToFileURL } = require('url');
  assert.ok(isBundledUrl(pathToFileURL(PAGE).href));
  assert.ok(isBundledUrl('data:image/png;base64,AA=='));
  for (const url of ['https://example.test/x.png', 'polykit-asset://notes/x.png', pathToFileURL(path.join(TMP, 'x.png')).href]) {
    assert.equal(isBundledUrl(url), false, url);
  }
  const html = fs.readFileSync(PAGE, 'utf8');
  assert.match(html, /default-src 'none'; script-src 'self'/);
  assert.doesNotMatch(html, /https?:\/\/|<script(?![^>]*src=)/);
});

test('the export and import channels use only the paths the user picked', async () => {
  const p = profile();
  const { book } = seed(p);
  const handlers = new Map();
  const target = path.join(p.dataDir, 'out.polynote');
  let picked = { canceled: true };
  const { createFileSources } = require('../../src/main/fileSources');
  const fileSources = createFileSources();
  fileSources.register('moodle-addon', { id: 'moodle', label: 'Moodle', allowedOrigin: () => 'https://moodle.example.test', matchesUrl: () => true, buildDownloadRequest: (r) => ({ url: r.fileurl }) });
  require('../../src/main/ipc/notebook/export').register({
    ...p,
    app: { getPath: () => p.dataDir },
    ipcMain: { handle: (channel, fn) => handlers.set(channel, fn) },
    dialog: { showSaveDialog: async () => picked, showOpenDialog: async () => ({ canceled: false, filePaths: [target] }) },
    offlineVault: { rootDir: p.dataDir, getFilesDir: () => p.dataDir, findLocalFile: () => ({ localPath: path.join(p.dataDir, 'week1.xlsx') }) },
    downloadManager: { readCacheDir: path.join(p.dataDir, 'read_cache') },
    addonHost: { fileSources },
    getMainWindow: () => null,
  });
  const call = (channel, payload) => handlers.get(channel)({}, payload);

  assert.equal((await call('notebook:exportBundle', { id: book.id })).canceled, true);
  picked = { canceled: false, filePath: target };
  const out = await call('notebook:exportBundle', { id: book.id, filePath: 'ignored' });
  assert.equal(out.filename, 'out.polynote');
  const back = await call('notebook:importBundle', { parentId: book.id });
  assert.equal(back.success, true, back.message);
  assert.equal(p.notebookStore.getTree().nodes.filter((n) => n.parentId === book.id && n.kind === 'notebook').length, 1);
  for (const [channel, payload] of [['notebook:exportBundle', { id: '../x' }], ['notebook:importBundle', { parentId: 'x' }], ['notebook:exportPdf', { target: { date: '../x' } }]]) {
    assert.equal((await call(channel, payload)).success, false, channel);
  }
});

test('addon ext on pages, cards and decks travels in shared notes and decks', async () => {
  const from = profile();
  const { page } = seed(from);
  from.notebookStore.updateNode({ id: page.id, ext: { demo: { remoteId: 7 } } });
  const [first] = from.studyDeckStore.notebookCardsForPage(page.id);
  from.studyDeckStore.editDeck(first.deckId, { action: 'update_card', cardId: first.card.id, card: { ...first.card, ext: { demo: { hint: 'note card' } } } });

  const to = profile();
  const bundle = await exportOf(from, page.id, async () => path.join(from.dataDir, 'week1.xlsx'));
  const { id } = polynote.importBundle({ ...to, buffer: bundle.buffer });
  assert.deepEqual(to.notebookStore.readPage({ id }).ext, { demo: { remoteId: 7 } });
  assert.ok(to.studyDeckStore.notebookCardsForPage(id).some((c) => c.card.ext?.demo?.hint === 'note card'), 'a note card keeps its ext');

  const deck = from.studyDeckStore.createDeck({ title: 'Shared', ext: { demo: { v: 1 } }, cards: [{ type: 'flashcard', prompt: 'Q', answerText: 'A', ext: { demo: { hint: 'h' } } }] });
  const copy = to.studyDeckStore.importDeck(JSON.parse(JSON.stringify(from.studyDeckStore.exportDeck(deck.id))));
  assert.deepEqual(copy.ext, { demo: { v: 1 } });
  assert.deepEqual(copy.cards[0].ext, { demo: { hint: 'h' } });
});
