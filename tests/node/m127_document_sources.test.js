'use strict';

// Documents read beside notes: records, highlights, kept PDFs, citations and what gets pruned.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { NotebookStore } = require('../../src/services/notebookStore');
const sourceDocs = require('../../src/shared/sourceDocs');
const { parseLink } = require('../../src/main/deepLinks');

const PDF = Buffer.from('%PDF-1.4\n%%EOF');
const REMOTE = { kind: 'remote', provider: 'demo-lms', name: 'Week 1.pdf', fileurl: 'https://lms.example.edu/file/1/week1.pdf?token=secret' };
const DAY = 24 * 60 * 60 * 1000;

function makeStore() {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-sources-'));
  let time = Date.parse('2026-01-01T00:00:00Z');
  const store = new NotebookStore({ dataDir, now: () => time });
  return { store, dataDir, forward: (days) => { time += days * DAY; } };
}
const mark = (extra = {}) => ({ id: 'h-abc12345', type: 'text', color: 'green', rects: [{ p: 2, x: 0.1, y: 0.2, w: 0.5, h: 0.02 }], text: 'Key idea', ...extra });

test('one document has one record, whichever note it is opened from, and no credentials in it', () => {
  const { store } = makeStore();
  const a = store.ensureSource(REMOTE);
  const b = store.ensureSource({ ...REMOTE, name: 'Renamed.pdf', fileurl: REMOTE.fileurl.replace('secret', 'other') });
  assert.equal(a.id, b.id);
  assert.match(a.id, sourceDocs.SOURCE_ID_RE);
  assert.doesNotMatch(fs.readFileSync(store._sourceFile(a.id), 'utf8'), /secret|other|token/);
});

test('highlights are kept in reading order, replaced by id and removed', () => {
  const { store } = makeStore();
  const { id } = store.ensureSource(REMOTE);
  store.saveHighlight(id, mark());
  store.saveHighlight(id, mark({ id: 'h-first000', rects: [{ p: 1, x: 0, y: 0.9, w: 0.2, h: 0.05 }] }));
  store.saveHighlight(id, mark({ note: 'Ask about this' }));
  assert.deepEqual(store.readSource(id).highlights.map((h) => [h.id, h.note]), [['h-first000', ''], ['h-abc12345', 'Ask about this']]);
  store.removeHighlight(id, 'h-abc12345');
  assert.deepEqual(store.readSource(id).highlights.map((h) => h.id), ['h-first000']);
});

test('a highlight with a broken place, id or picture is refused', () => {
  for (const bad of [{ id: '../x' }, { type: 'x' }, { rects: [] }, { rects: [{ p: 0, x: 0, y: 0, w: 1, h: 1 }] }, { rects: [{ p: 1, x: 0, y: 0, w: 0, h: 1 }] }, { rects: [{ p: 1, x: 'a', y: 0, w: 1, h: 1 }] }, { image: 'C:/x.png' }]) {
    assert.throws(() => sourceDocs.normalizeHighlight(mark(bad)), /Invalid highlight/, JSON.stringify(bad));
  }
  assert.equal(sourceDocs.normalizeHighlight(mark({ color: 'url(x)' })).color, 'yellow');
});

test('ids and file names cannot leave the folder, and only a PDF is kept', () => {
  const { store } = makeStore();
  assert.throws(() => store.readSource('../../config'), /Unknown document/);
  assert.equal(store.sourceFilePath('../../index.json'), null);
  assert.throws(() => store.keepSourceFile(Buffer.from('MZ program')), /not a PDF/);
  const name = store.keepSourceFile(PDF);
  assert.ok(store.sourceFilePath(name).startsWith(path.join(store.root, '.sources', 'files')));
});

test('the tree never shows the documents folder, and no notebook can take its name', () => {
  const { store } = makeStore();
  store.ensureSource(REMOTE);
  store.keepSourceFile(PDF);
  store.createNode({ kind: 'page', title: 'Page' });
  assert.deepEqual(store.getTree().nodes.map((n) => n.title), ['Page']);
});

test('citations are found in notes, and a link names the document and the place', () => {
  const { store } = makeStore();
  const { id } = store.ensureSource(REMOTE);
  const page = store.createNode({ kind: 'page', title: 'Notes', markdown: `See [Week 1, p. 2](${sourceDocs.linkFor(id, 'h-abc12345')}).` });
  assert.deepEqual(store.sourceCitations(id), [{ kind: 'page', id: page.id, title: 'Notes', highlights: ['h-abc12345'] }]);
  assert.deepEqual(sourceDocs.parseLink(sourceDocs.linkFor(id, 'p12')), { sourceId: id, highlightId: null, page: 12 });
  assert.equal(sourceDocs.parseLink('https://example.edu'), null);
  assert.deepEqual(parseLink(sourceDocs.linkFor(id, 'h-abc12345')), { type: 'open', target: { kind: 'source', id, anchor: 'h-abc12345' } });
});

test('a document that was only looked at is dropped after a month; a marked, cited or linked one is not', () => {
  const { store, forward } = makeStore();
  const at = (n) => ({ ...REMOTE, fileurl: `https://lms.example.edu/file/${n}` });
  const file = store.keepSourceFile(PDF);
  const looked = store.ensureSource(at(1), { file });
  const marked = store.ensureSource(at(2));
  store.saveHighlight(marked.id, mark());
  const cited = store.ensureSource(at(3));
  const page = store.createNode({ kind: 'page', title: 'Notes', markdown: `[p. 1](${sourceDocs.linkFor(cited.id, 'p1')})` });
  const linked = store.ensureSource(at(4));
  store.addMaterials({ pageId: page.id }, [at(4)]);
  assert.deepEqual(store.pruneSources(), { removed: 0 });
  forward(31);
  const recent = store.ensureSource(at(5));
  assert.deepEqual(store.pruneSources(), { removed: 1 });
  assert.equal(store.readSource(looked.id), null);
  assert.equal(store.sourceFilePath(file), null);
  assert.deepEqual(store.listSources().map((s) => s.id).sort(), [marked.id, cited.id, linked.id, recent.id].sort());
});

test('a PDF two documents share stays while one of them is kept', () => {
  const { store, forward } = makeStore();
  const file = store.keepSourceFile(PDF);
  store.ensureSource({ ...REMOTE, fileurl: 'https://lms.example.edu/a' }, { file });
  const kept = store.ensureSource({ ...REMOTE, fileurl: 'https://lms.example.edu/b' }, { file });
  store.saveHighlight(kept.id, mark());
  forward(31);
  store.pruneSources();
  assert.ok(store.sourceFilePath(file));
});
