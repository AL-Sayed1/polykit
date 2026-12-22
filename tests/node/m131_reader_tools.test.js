'use strict';

// Editing in the document reader: text recognition, what is written into a PDF, page notes, and undo.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PDFDocument, PDFName, degrees, StandardFonts } = require('../../src/services/vendor/pdf-lib.min.js');
const { addTextLayer, addAnnotations, toPoints, drawnOrder } = require('../../src/services/pdfEdit');
const { createRecognizer, checkLanguages, threadCount, LANGUAGES } = require('../../src/services/ocr');
const { linesFromTsv, withoutOwnText } = require('../../src/services/ocr/layout');
const { NotebookStore } = require('../../src/services/notebookStore');
const sourceDocs = require('../../src/shared/sourceDocs');
const readerIpc = require('../../src/main/ipc/reader');
const { createHistory } = require('../../src/renderer/features/reader/history');
const { placeAt } = require('../../src/renderer/features/reader/pageNotes');
const { samplePages, needsReading, LANGUAGES: OFFERED } = require('../../src/renderer/features/reader/ocr');
const { BUNDLES } = require('../../scripts/vendor/build-ocr');

const W = 400;
const H = 300;
const line = (rtl, ...words) => ({ rtl, words: words.map(([text, x, w]) => ({ text, x, y: 100, w, h: 24 })) });
/** The page drawn at twice its size: the matrix pdf.js gives for an upright page. */
const TO_PICTURE = [2, 0, 0, -2, 0, H * 2];
const WORDS = line(false, ['Osmosis', 80, 120], ['moves', 212, 90], ['water', 314, 80]);

async function makePdf({ rotate = 0, text = '', shareResources = false } = {}) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < 2; i += 1) {
    const page = doc.addPage([W, H]);
    if (text) page.drawText(text, { x: 20, y: 20, size: 12, font });
    if (rotate) page.setRotation(degrees(rotate));
    if (shareResources) {
      // Resources on the page tree, as many scanners write them.
      page.node.Parent().set(PDFName.of('Resources'), page.node.get(PDFName.of('Resources')) || doc.context.obj({}));
      page.node.delete(PDFName.of('Resources'));
    }
  }
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

/** What a PDF reader finds: the text of a page and where each piece starts, and its annotations. */
async function read(bytes, n = 1) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  const page = await (await task.promise).getPage(n);
  const { items } = await page.getTextContent();
  const annotations = await page.getAnnotations();
  await task.destroy();
  return { text: items.map((i) => i.str).join('').trim(), items: items.filter((i) => i.str.trim()), annotations };
}

test('the vendored engine, language models and PDF writer are complete and unmodified', () => {
  for (const { dir, files } of BUNDLES) {
    const listed = [...fs.readFileSync(path.join(dir, 'VENDOR.md'), 'utf8').matchAll(/^\| (\S+) \| ([a-f0-9]{64}) \|$/gm)];
    assert.deepEqual(listed.map((m) => m[1]), files.map(([, file]) => path.basename(file)));
    for (const [, name, hash] of listed) {
      assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, name))).digest('hex'), hash, name);
    }
  }
  assert.deepEqual(Object.keys(OFFERED), Object.keys(LANGUAGES), 'the reader offers what is bundled');
});

test('a scanned picture is read offline, and its text can be selected in the PDF afterwards', async () => {
  const image = fs.readFileSync(path.join(__dirname, 'fixtures', 'ocr-lines.png'));
  const recognizer = createRecognizer({ languages: ['eng'], threads: 1 });
  try {
    const lines = await recognizer.recognize(new Uint8Array(image), { dpi: 200 });
    assert.deepEqual(lines.map((l) => l.words.map((w) => w.text).join(' ')), ['Osmosis moves water across a membrane.', 'It needs no energy.']);
    const out = await addTextLayer(await makePdf(), [{ page: 1, lines, toPicture: [1100 / W, 0, 0, -1100 / W, 0, (H * 1100) / W] }]);
    assert.match((await read(out)).text, /^Osmosis moves water across a membrane\.\s*It needs no energy\.$/);
    await assert.rejects(recognizer.recognize(new Uint8Array([1, 2, 3])), /could not be read/);
    assert.equal((await recognizer.recognize(new Uint8Array(image))).length, 2, 'a bad picture does not stop the next one');
  } finally {
    await recognizer.close();
  }
  await assert.rejects(recognizer.recognize(new Uint8Array(image)), /stopped/);
});

test('languages come from the bundled list, and recognition leaves most of the computer free', () => {
  assert.deepEqual(checkLanguages(['ara', 'eng', 'ara']), ['ara', 'eng']);
  for (const bad of [[], ['../eng'], ['eng', 'ara', 'fra', 'deu'], 'eng', undefined]) assert.throws(() => checkLanguages(bad), /Choose 1 to 3/);
  assert.deepEqual([1, 4, 8, 64].map(threadCount), [1, 1, 2, 3]);
});

test('the text layer is added after the original bytes and sits on the words', async () => {
  for (const shareResources of [false, true]) {
    const original = await makePdf({ text: 'Own text', shareResources });
    const out = await addTextLayer(original, [{ page: 1, lines: [WORDS], toPicture: TO_PICTURE }]);
    assert.ok(out.subarray(0, original.length).equals(original), 'nothing in the PDF was rewritten');
    const { items, text } = await read(out);
    assert.match(text, /Own text/);
    assert.match(text, /Osmosis moves water/);
    const start = items.find((i) => i.str.startsWith('Osmosis'));
    assert.deepEqual(start.transform.slice(4).map(Math.round), [40, H - 62]);
    assert.doesNotMatch((await read(out, 2)).text, /Osmosis/, 'only the page that was read');
  }
});

test('Arabic comes back in reading order with its numbers and spaces', async () => {
  const lines = [line(true, ['عام', 300, 60], ['2008', 220, 70], ['تأسست', 120, 90])];
  const { text } = await read(await addTextLayer(await makePdf(), [{ page: 1, lines, toPicture: TO_PICTURE }]));
  assert.equal(text.replace(/\s+/g, ' '), 'عام 2008 تأسست');
  assert.equal(drawnOrder('abc'), 'abc');
});

test('words are put on level lines, noise is dropped, and text the page already has is not added twice', () => {
  const tsv = ['4\t1\t1\t1\t1\t0\t0\t0\t9\t9\t-1\t', '5\t1\t1\t1\t1\t1\t10\t100\t40\t20\t96\tOne', '5\t1\t1\t1\t1\t2\t60\t102\t40\t26\t95\ttwo', '5\t1\t1\t1\t1\t3\t110\t104\t5\t90\t3\t|', '5\t1\t1\t1\t2\t1\t10\t200\t40\t20\t90\tScanned'];
  const lines = linesFromTsv(tsv.join('\n'));
  assert.deepEqual(lines.map((l) => l.words.map((w) => w.text)), [['One', 'two'], ['Scanned']]);
  assert.equal(new Set(lines[0].words.map((w) => w.h)).size, 1, 'one height for the line');
  assert.deepEqual(withoutOwnText(lines, [[0, 190, 100, 40]]).length, 1);
});

test('highlights, areas and notes become annotations at the same place, on a turned page too', async () => {
  const at = '2026-01-01T00:00:00.000Z';
  const rect = { p: 1, x: 0.1, y: 0.2, w: 0.5, h: 0.1 };
  const marks = [
    { id: 'h-aaaaaa', type: 'text', color: 'green', note: 'مهم', createdAt: at, rects: [rect, { ...rect, y: 0.32 }] },
    { id: 'h-aaaaab', type: 'area', color: 'blue', note: '', createdAt: at, rects: [rect] },
    { id: 'h-aaaaac', type: 'note', color: 'yellow', note: 'Ask about this', createdAt: at, rects: [rect] },
    { id: 'h-aaaaad', type: 'note', color: 'yellow', note: 'اسأل عن هذا', createdAt: at, rects: [rect] },
  ];
  const original = await makePdf();
  const out = await addAnnotations(original, marks);
  assert.ok(out.subarray(0, original.length).equals(original));
  const { annotations } = await read(out);
  assert.deepEqual(annotations.map((a) => a.subtype), ['Highlight', 'Square', 'FreeText', 'Text']);
  assert.deepEqual(annotations.map((a) => a.contentsObj.str), ['مهم', '', 'Ask about this', 'اسأل عن هذا']);
  assert.deepEqual(annotations[1].rect.map(Math.round), [40, 210, 240, 240]);

  const turned = (await PDFDocument.load(await makePdf({ rotate: 90 }))).getPages()[0];
  // Turned a quarter clockwise, the top left corner of what is seen is the bottom left corner of the page.
  assert.deepEqual(toPoints(turned, { x: 0, y: 0, w: 0.1, h: 0.2 }).map(Math.round), [0, 0, 80, 30]);
});

test('a PDF whose author locked it can be read but not saved with changes', async () => {
  const doc = await PDFDocument.load(await makePdf({ text: 'Locked' }));
  await doc.encrypt({ ownerPassword: 'owner', userPassword: '', permissions: { modifying: false } });
  const locked = Buffer.from(await doc.save());
  await assert.rejects(addAnnotations(locked, []), /does not allow changes/);
  assert.match((await read(await addTextLayer(locked, [{ page: 1, lines: [WORDS], toPicture: TO_PICTURE }]))).text, /Locked[\s\S]*Osmosis moves water/);
});

test('a note on a page needs words and one place', () => {
  const note = { id: 'h-abc12345', type: 'note', rects: [{ p: 1, x: 0, y: 0, w: 0.3, h: 0.1 }], note: 'Hello' };
  assert.equal(sourceDocs.normalizeHighlight(note).type, 'note');
  assert.throws(() => sourceDocs.normalizeHighlight({ ...note, note: '  ' }), /needs its text/);
  assert.throws(() => sourceDocs.normalizeHighlight({ ...note, rects: [note.rects[0], note.rects[0]] }), /one rectangle/);
  const kept = placeAt(note.rects[0], 0.95, -1);
  assert.deepEqual([kept.x.toFixed(2), kept.y], ['0.70', 0], 'a note stays on its page');
});

test('only pages that are pictures are read, and a few pages tell a scan', () => {
  const items = (n) => [{ str: 'x'.repeat(n) }];
  assert.equal(needsReading(items(5), () => false), true);
  assert.equal(needsReading(items(60), () => true), true, 'a scanning app\'s line is not the page\'s text');
  assert.equal(needsReading(items(60), () => false), false);
  assert.equal(needsReading(items(900), () => true), false);
  assert.deepEqual(samplePages(3), [1, 2, 3]);
  assert.deepEqual(samplePages(101), [1, 26, 51, 76, 101]);
});

test('undo and redo walk through made, changed and deleted marks', async () => {
  const marks = new Map();
  let broken = false;
  const history = createHistory({
    write: async (h) => (broken ? false : Boolean(marks.set(h.id, h))),
    erase: async (id) => marks.delete(id),
  });
  const save = (h) => { history.record(marks.get(h.id) || null, h); marks.set(h.id, h); };
  save({ id: 'a', color: 'yellow' });
  save({ id: 'a', color: 'green' });
  history.record(marks.get('a'), null);
  marks.delete('a');

  broken = true;
  assert.equal(await history.undo(), false);
  broken = false;
  assert.equal(await history.undo(), true, 'a step that failed can be tried again');
  assert.equal(marks.get('a').color, 'green');
  await history.undo();
  assert.equal(marks.get('a').color, 'yellow');
  await history.undo();
  assert.deepEqual([marks.size, history.canUndo(), history.canRedo()], [0, false, true]);
  await history.redo();
  await history.redo();
  assert.equal(marks.get('a').color, 'green');
  save({ id: 'b' });
  assert.equal(history.canRedo(), false);
});

/* ------------------------------------------------------------ the channels */

async function mount(t, { recognize = async () => [WORDS], savePath = null, picked = null } = {}) {
  const dataDir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'pk-reader-tools-')));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const notebookStore = new NotebookStore({ dataDir });
  const original = await makePdf();
  const material = { kind: 'remote', provider: 'demo-lms', name: 'Week: 1.pdf', fileurl: 'https://lms.example.edu/1' };
  const { id } = notebookStore.ensureSource(material, { file: notebookStore.keepSourceFile(original) });
  const handlers = {};
  const closed = [];
  const dialogs = [];
  readerIpc.register({
    app: { getPath: () => dataDir },
    ipcMain: { handle: (name, fn) => { handlers[name] = fn; } },
    shell: {},
    dialog: { showOpenDialog: async () => (picked ? { filePaths: [picked] } : { canceled: true }), showSaveDialog: async (_win, options) => { dialogs.push(options); return savePath ? { filePath: path.join(dataDir, savePath) } : { canceled: true }; } },
    dataDir,
    notebookStore,
    offlineVault: { findLocalFile: () => null, getFilesDir: () => dataDir, getVaultDir: () => dataDir },
    getMainWindow: () => null,
    createRecognizer: ({ languages }) => ({ threads: 2, recognize: (image, options) => recognize(image, options, languages), close: async () => { closed.push(languages); } }),
  });
  return { notebookStore, dataDir, id, original, closed, dialogs, call: (name, payload) => handlers[`reader:${name}`](null, payload) };
}
const PAGE = { page: 1, image: new Uint8Array([1]), dpi: 300, toPicture: TO_PICTURE };

test('recognised text replaces the kept PDF, and highlights stay', async (t) => {
  const { call, id, notebookStore, original, closed } = await mount(t);
  const before = notebookStore.readSource(id).file;
  const { job, threads, data } = await call('ocrStart', { sourceId: id, languages: ['eng'] });
  assert.equal(threads, 2);
  assert.ok(Buffer.from(data).equals(original));
  assert.match((await call('ocrStart', { sourceId: id, languages: ['eng'] })).message, /already being read/);
  assert.equal((await call('ocrPage', { job, ...PAGE })).words, 3);
  await call('saveHighlight', { sourceId: id, highlight: { id: 'h-abc12345', type: 'text', rects: [{ p: 1, x: 0, y: 0, w: 1, h: 1 }] } });
  const done = await call('ocrFinish', { job });
  assert.equal(done.success, true, done.message);
  assert.equal(done.source.highlights.length, 1);
  assert.notEqual(done.source.file, before);
  assert.equal(notebookStore.sourceFilePath(before), null, 'the copy without text is not left behind');
  assert.match((await read(fs.readFileSync(notebookStore.sourceFilePath(done.source.file)))).text, /Osmosis moves water/);
  assert.deepEqual(closed, [['eng']]);
});

test('a stopped or empty job changes nothing, and bad input is refused', async (t) => {
  const { call, id, notebookStore } = await mount(t, { recognize: async () => [] });
  const { file } = notebookStore.readSource(id);
  assert.match((await call('ocrStart', { sourceId: id, languages: ['xxx'] })).message, /Choose 1 to 3/);
  const { job } = await call('ocrStart', { sourceId: id, languages: ['ara', 'eng'] });
  for (const bad of [{ page: 0 }, { image: 'x' }, { image: new Uint8Array(0) }, { toPicture: [1, 2] }, { toPicture: [1, 0, 0, 1, 0, NaN] }]) {
    assert.match((await call('ocrPage', { job, ...PAGE, ...bad })).message, /Invalid/);
  }
  assert.equal((await call('ocrPage', { job, ...PAGE })).words, 0);
  assert.equal((await call('ocrFinish', { job })).words, 0);
  const second = await call('ocrStart', { sourceId: id, languages: ['eng'] });
  await call('ocrCancel', { job: second.job });
  assert.match((await call('ocrFinish', { job: second.job })).message, /stopped/);
  assert.equal(notebookStore.readSource(id).file, file);
});

test('a copy is saved only where the person chose, with the marks in it', async (t) => {
  const cancelled = await mount(t);
  assert.deepEqual(await cancelled.call('saveCopy', { sourceId: cancelled.id }), { success: true, canceled: true });
  const { call, id, dataDir, dialogs } = await mount(t, { savePath: 'mine.pdf' });
  await call('saveHighlight', { sourceId: id, highlight: { id: 'h-abc12345', type: 'note', note: 'Hi', rects: [{ p: 1, x: 0, y: 0, w: 0.5, h: 0.1 }] } });
  assert.equal((await call('saveCopy', { sourceId: id })).filename, 'mine.pdf');
  assert.equal(dialogs[0].defaultPath, 'Week 1 (annotated).pdf');
  assert.equal((await read(fs.readFileSync(path.join(dataDir, 'mine.pdf')))).annotations.length, 1);
});

test('any document on this computer opens from a copy of its own', async (t) => {
  assert.deepEqual(await (await mount(t)).call('pick'), { success: true, canceled: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-pick-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'Thesis draft.pdf');
  fs.writeFileSync(file, await makePdf({ text: 'Mine' }));
  const { call, notebookStore } = await mount(t, { picked: file });
  const res = await call('pick');
  assert.equal(res.success, true, res.message);
  fs.rmSync(file);
  const { name, material } = notebookStore.readSource(res.sourceId);
  assert.deepEqual([name, material.kind], ['Thesis draft.pdf', 'attachment']);
  assert.ok(fs.existsSync(notebookStore.attachmentPath(material.ref.slice('assets/'.length))), 'the copy stays when the original goes');
  const program = path.join(dir, 'run.exe');
  fs.writeFileSync(program, 'x');
  assert.match((await (await mount(t, { picked: program })).call('pick')).message, /PolyKit reads PDF/);
});
