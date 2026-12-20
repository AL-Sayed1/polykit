'use strict';

// Stage N1: PolyNotebooks folders on disk — tree, pages, trash, repair, journals and linked references.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { NotebookStore } = require('../../src/services/notebookStore');
const { ConflictError } = require('../../src/services/storage/revisionedFile');
const { StoreReadError } = require('../../src/services/storage/atomicJson');
const frontmatter = require('../../src/shared/frontmatter');
const noteRefs = require('../../src/shared/noteRefs');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m42-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

const DAY = 86400000;
function setup(clock = { at: new Date(2026, 11, 10, 14, 32).getTime() }) {
  const dataDir = fs.mkdtempSync(path.join(TMP, 'd-'));
  const store = new NotebookStore({ dataDir, now: () => clock.at });
  const notes = path.join(dataDir, 'notes');
  const read = (rel) => fs.readFileSync(path.join(notes, rel), 'utf8');
  const exists = (rel) => fs.existsSync(path.join(notes, rel));
  return { dataDir, store, notes, read, exists, clock };
}
const allFiles = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? allFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const titles = (store, parentId = null) => store.getTree().nodes.filter((n) => n.parentId === parentId).map((n) => n.title);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

test('constructing the store touches nothing on disk', () => {
  const { notes } = setup();
  assert.equal(fs.existsSync(notes), false);
});

test('notebooks are folders and pages are readable Markdown with frontmatter', () => {
  const { store, read } = setup();
  const course = store.createNode({ kind: 'notebook', title: 'Networks', courseCode: 'IT6011' });
  const sub = store.createNode({ kind: 'notebook', parentId: course.id, title: 'Labs' });
  const page = store.createNode({ parentId: sub.id, title: 'Week 1: OSI?', markdown: '# Layers\n' });
  const text = read('Networks/Labs/Week 1- OSI-.md');
  const { data, body } = frontmatter.parse(text);
  assert.equal(data.id, page.id);
  assert.equal(data.title, 'Week 1: OSI?');
  assert.equal(data.notebook, sub.id);
  assert.equal(data.course, 'IT6011');
  assert.ok(data.created && data.updated);
  assert.equal(body, '# Layers');
  assert.ok(text.startsWith('---\n') && !text.includes('\r'));
});

test('names are safe on Windows and macOS and never collide or take reserved folders', () => {
  const { store } = setup();
  const names = ['journals', 'CON', '..', 'a/b', 'Same', 'same'].map((title) => store.createNode({ kind: 'notebook', title }).name);
  assert.deepEqual(names, ['journals (2)', '_CON', 'Untitled', 'a-b', 'Same', 'same (2)']);
  assert.equal(store.createNode({ title: 'x'.repeat(400) }).name.length <= 154, true);
  assert.equal(store.createNode({ title: 'ملاحظات المحاضرة' }).name, 'ملاحظات المحاضرة.md');
});

test('order, reorder and move; a notebook cannot move into its own subtree', () => {
  const { store, exists, read } = setup();
  const a = store.createNode({ kind: 'notebook', title: 'A', courseCode: 'AA1' });
  const b = store.createNode({ kind: 'notebook', parentId: a.id, title: 'B' });
  const [p1, p2, p3] = ['one', 'two', 'three'].map((title) => store.createNode({ parentId: a.id, title }));
  assert.deepEqual(titles(store, a.id), ['B', 'one', 'two', 'three']);
  store.moveNode({ id: p3.id, parentId: a.id, beforeId: p1.id });
  store.moveNode({ id: p1.id, parentId: a.id, afterId: p2.id });
  assert.deepEqual(titles(store, a.id), ['B', 'three', 'two', 'one']);
  assert.throws(() => store.moveNode({ id: a.id, parentId: b.id }), /into itself/);
  assert.throws(() => store.moveNode({ id: a.id, parentId: a.id }), /into itself/);
  assert.throws(() => store.createNode({ parentId: p1.id, title: 'x' }), /Only a notebook/);

  const other = store.createNode({ kind: 'notebook', title: 'Other', courseCode: 'BB2' });
  store.moveNode({ id: p2.id, parentId: other.id });
  assert.ok(exists('Other/two.md') && !exists('A/two.md'));
  assert.equal(frontmatter.parse(read('Other/two.md')).data.course, 'BB2');
  store.moveNode({ id: a.id, parentId: other.id });
  assert.ok(exists('Other/A/B') && exists('Other/A/one.md') && !exists('A'));
});

test('saving a page writes only that file; an identical save writes nothing', () => {
  const { store, notes, clock } = setup();
  const nb = store.createNode({ kind: 'notebook', title: 'N' });
  const page = store.createNode({ parentId: nb.id, title: 'p' });
  store.createNode({ parentId: nb.id, title: 'q' });
  const snapshot = () => Object.fromEntries(allFiles(notes).map((f) => [path.relative(notes, f), fs.readFileSync(f, 'utf8')]));
  const before = snapshot();
  clock.at += 5000;
  const first = store.writePage({ id: page.id, markdown: 'hello', expectedRevision: store.readPage({ id: page.id }).revision });
  const after = snapshot();
  const changed = Object.keys(after).filter((k) => after[k] !== before[k]);
  assert.deepEqual(changed, [path.join('N', 'p.md')]);
  assert.equal(first.saved, true);
  assert.deepEqual(store.writePage({ id: page.id, markdown: 'hello\r\n', expectedRevision: 'stale' }), { revision: first.revision, saved: false });
});

test('a stale save conflicts; renaming or moving does not disturb an open editor', () => {
  const { store, dataDir } = setup();
  const mcp = new NotebookStore({ dataDir });
  const page = store.createNode({ title: 'draft' });
  const opened = store.readPage({ id: page.id });
  mcp.writePage({ id: page.id, markdown: 'from MCP' });
  assert.throws(() => store.writePage({ id: page.id, markdown: 'mine', expectedRevision: opened.revision }), ConflictError);
  assert.equal(store.readPage({ id: page.id }).markdown, 'from MCP');

  const fresh = store.readPage({ id: page.id });
  const nb = mcp.createNode({ kind: 'notebook', title: 'N' });
  mcp.renameNode({ id: page.id, title: 'final' });
  mcp.moveNode({ id: page.id, parentId: nb.id });
  assert.equal(store.writePage({ id: page.id, markdown: 'still saving', expectedRevision: fresh.revision }).saved, true);
  assert.equal(store.readPage({ id: page.id }).markdown, 'still saving');
});

test('tree edits can be strict about the revision they were based on', () => {
  const { store, dataDir } = setup();
  store.createNode({ title: 'a' });
  const { revision } = store.getTree();
  new NotebookStore({ dataDir }).createNode({ title: 'b' });
  assert.throws(() => store.createNode({ title: 'c' }, { expectedRevision: revision }), { code: 'REVISION_CONFLICT' });
  store.createNode({ title: 'c' });
  assert.deepEqual(titles(store).sort(), ['a', 'b', 'c']);
});

test('frontmatter written by other apps survives saves and renames', () => {
  const { store, notes, read } = setup();
  const page = store.createNode({ title: 'p' });
  const file = path.join(notes, 'p.md');
  fs.writeFileSync(file, read('p.md').replace('\n---\n', '\ncssclass: wide\nmeta:\n  nested: 1\ntags:\n  - exam\n---\n') + 'body\n');
  store.writePage({ id: page.id, markdown: 'new body' });
  store.renameNode({ id: page.id, title: 'q' });
  const text = read('q.md');
  assert.match(text, /\ncssclass: wide\nmeta:\n {2}nested: 1\ntags:\n {2}- exam\n/);
  assert.deepEqual(store.readPage({ id: page.id }).tags, ['exam']);
});

test('attachments are shared files, linked relatively on disk from any depth', () => {
  const { store, read, exists } = setup();
  const file = store.attach({ buffer: PNG, filename: 'dot.png' });
  assert.ok(exists(`assets/${file.attachmentId}`));
  assert.equal(store.attachmentPath('../index.json'), null);
  const nb = store.createNode({ kind: 'notebook', title: 'N' });
  const sub = store.createNode({ kind: 'notebook', parentId: nb.id, title: 'S' });
  const page = store.createNode({ parentId: sub.id, title: 'p', markdown: `![d](${file.ref})` });
  assert.ok(read('N/S/p.md').includes(`](../../${file.ref})`));
  const { revision } = store.readPage({ id: page.id });
  store.moveNode({ id: page.id, parentId: null });
  assert.ok(read('p.md').includes(`](${file.ref})`));
  assert.equal(store.readPage({ id: page.id }).revision, revision);
  store.capture({ text: `![d](${file.ref})` });
  assert.ok(read('journals/2026-12-10.md').includes(`](../${file.ref})`));
});

test('trash keeps files for 30 days; restore brings back the notebooks a page needs', () => {
  const { store, exists, clock } = setup();
  const nb = store.createNode({ kind: 'notebook', title: 'N' });
  const keep = store.createNode({ parentId: nb.id, title: 'keep', markdown: 'text' });
  const other = store.createNode({ parentId: nb.id, title: 'other' });
  assert.deepEqual(store.trashNode({ id: nb.id }), { trashed: 3 });
  assert.deepEqual(store.getTree().nodes, []);
  assert.ok(!exists('N') && exists(`.trash/${keep.id}.md`));
  assert.deepEqual(store.search('text'), []);
  // The editor that was open on it can still finish saving.
  store.writePage({ id: keep.id, markdown: 'last words' });

  store.createNode({ kind: 'notebook', title: 'N' });
  store.restoreNode({ id: keep.id });
  assert.ok(exists('N (2)/keep.md'));
  assert.equal(store.readPage({ id: keep.id }).markdown, 'last words');
  assert.ok(!store.getTree().nodes.some((n) => n.id === other.id));

  clock.at += 29 * DAY;
  assert.deepEqual(store.purgeTrash(), { purged: 0, pageIds: [] });
  clock.at += 2 * DAY;
  assert.deepEqual(store.purgeTrash(), { purged: 1, pageIds: [other.id] });
  assert.ok(!exists(`.trash/${other.id}.md`));
});

test('the index repairs itself from the files', () => {
  const { store, notes, read } = setup();
  const nb = store.createNode({ kind: 'notebook', title: 'N' });
  const page = store.createNode({ parentId: nb.id, title: 'p', markdown: 'kept' });
  // Moved by hand, plus a plain file and folder from another app.
  fs.renameSync(path.join(notes, 'N'), path.join(notes, 'Renamed'));
  fs.mkdirSync(path.join(notes, 'Imported'));
  fs.writeFileSync(path.join(notes, 'Imported', 'Plain.md'), '# No frontmatter\n');
  const tree = store.getTree().nodes;
  assert.equal(tree.find((n) => n.id === nb.id).name, 'Renamed');
  assert.equal(store.readPage({ id: page.id }).markdown, 'kept');
  const plain = tree.find((n) => n.title === 'Plain');
  assert.equal(store.readPage({ id: plain.id }).markdown, '# No frontmatter');
  assert.match(read('Imported/Plain.md'), /^---\nid: pg_/);
  assert.equal(store.getTree().nodes.length, 4);
});

test('system files, leftover folders and an interrupted trash do not bring notes back wrong', () => {
  const { store, notes, exists, read } = setup();
  const nb = store.createNode({ kind: 'notebook', title: 'N' });
  const page = store.createNode({ parentId: nb.id, title: 'p', markdown: 'kept' });
  fs.writeFileSync(path.join(notes, 'N', '.DS_Store'), 'x');
  // As if the app stopped after moving the file but before recording the trash.
  fs.mkdirSync(path.join(notes, '.trash'), { recursive: true });
  fs.renameSync(path.join(notes, 'N', 'p.md'), path.join(notes, '.trash', `${page.id}.md`));
  store.getTree();
  assert.equal(store.readPage({ id: page.id }).markdown, 'kept');

  store.trashNode({ id: nb.id });
  assert.ok(!exists('N'));
  fs.mkdirSync(path.join(notes, 'scans'));
  fs.writeFileSync(path.join(notes, 'scans', 'a.png'), 'x');
  assert.deepEqual(store.getTree().nodes, []);

  // A file added by hand keeps its content when a same-named page is restored.
  fs.mkdirSync(path.join(notes, 'N'));
  fs.writeFileSync(path.join(notes, 'N', 'p.md'), 'by hand\n');
  store.restoreNode({ id: page.id });
  assert.ok(read('N/p.md').includes('by hand') || read('N (2)/p.md').includes('kept'));
  assert.equal(store.readPage({ id: page.id }).markdown, 'kept');
  assert.ok(allFiles(notes).some((f) => fs.readFileSync(f, 'utf8').includes('by hand')));
});

test('a corrupt index is backed up and never overwritten; quick capture still works', () => {
  const { store, notes, read } = setup();
  store.createNode({ title: 'p' });
  fs.writeFileSync(path.join(notes, 'index.json'), '{ broken');
  assert.throws(() => store.getTree(), StoreReadError);
  assert.throws(() => store.createNode({ title: 'x' }), StoreReadError);
  assert.equal(read('index.json'), '{ broken');
  assert.equal(read('index.json.bak'), '{ broken');
  assert.equal(store.capture({ text: 'safe' }).date, '2026-12-10');
});

test('bad input is rejected', () => {
  const { store } = setup();
  assert.throws(() => store.readPage({ id: '../index' }), /not found/);
  assert.throws(() => store.readPage({ id: '__proto__' }), /not found/);
  assert.throws(() => store.createNode({ kind: 'folder', title: 'x' }), /Invalid kind/);
  const page = store.createNode({ title: 'p' });
  assert.throws(() => store.writePage({ id: page.id, markdown: 'x'.repeat(2 * 1024 * 1024 + 1) }), /2 MB/);
  assert.throws(() => store.updateNode({ id: page.id, links: [{ kind: 'file', ref: 'x' }] }), /Invalid links/);
  assert.throws(() => store.readJournal({ date: '../../x' }), /Invalid journal date/);
  assert.throws(() => store.readJournal({ date: '2026-02-30' }), /Invalid journal date/);
  assert.throws(() => store.capture({ text: '   ' }), /Nothing to capture/);
});

test('quick capture appends to today without choosing a folder', () => {
  const { store, dataDir, read, clock } = setup();
  store.capture({ text: 'Read [[OSI Model]] #IT6011' });
  clock.at += 60000;
  new NotebookStore({ dataDir, now: () => clock.at }).capture({ text: '[ ] submit lab\nbefore Sunday' });
  store.capture({ text: 'عربي #مراجعة' });
  assert.equal(frontmatter.parse(read('journals/2026-12-10.md')).body, [
    '- 14:32 Read [[OSI Model]] #IT6011',
    '- [ ] 14:33 submit lab',
    '  before Sunday',
    '- 14:33 عربي #مراجعة',
  ].join('\n'));
  assert.deepEqual(store.listJournals(), ['2026-12-10']);
  assert.equal(store.journalEntries().length, 3);

  // An unfinished code block cannot swallow the next note.
  store.writeJournal({ markdown: '```js\nlet a;' });
  store.capture({ text: 'after #x' });
  assert.deepEqual(noteRefs.extract(store.readJournal().markdown).tags.map((t) => t.tag), ['x']);
});

test('page links and #course mentions show up as linked references', () => {
  const { store } = setup();
  const target = store.createNode({ title: 'OSI Model' });
  const nb = store.createNode({ kind: 'notebook', title: 'Networks', courseCode: 'IT6011' });
  const source = store.createNode({ parentId: nb.id, title: 'Week 2', markdown: 'see [[osi model|layers]]\n`[[OSI Model]] #IT6011`\nexam #it6011' });
  store.capture({ text: 'revise [[OSI Model]] for #IT6011' });
  assert.deepEqual(store.references({ id: target.id }).map((r) => [r.kind, r.line]), [['journal', 1], ['page', 1]]);
  assert.deepEqual(store.references({ tag: '#IT6011' }).map((r) => [r.title, r.line]), [['2026-12-10', 1], ['Week 2', 3]]);

  store.renameNode({ id: target.id, title: 'OSI Layers' });
  assert.equal(store.references({ id: target.id }).length, 2, 'old links still resolve after a rename');
  store.updateNode({ id: source.id, tags: ['revision'] });
  assert.deepEqual(store.references({ tag: 'revision' }).map((r) => r.id), [source.id]);
});

test('a quick note or a whole day is promoted into a notebook in one call', () => {
  const { store, read } = setup();
  const nb = store.createNode({ kind: 'notebook', title: 'Networks', courseCode: 'IT6011' });
  store.capture({ text: 'first' });
  const { key } = store.capture({ text: 'Subnetting **tricks** #IT6011\n/24 has 254 hosts' });
  const page = store.promoteEntry({ date: '2026-12-10', key, notebookId: nb.id });
  assert.equal(page.title, 'Subnetting tricks');
  assert.equal(store.readPage({ id: page.id }).markdown, 'Subnetting **tricks** #IT6011\n/24 has 254 hosts');
  assert.match(read('Networks/Subnetting tricks.md'), /\nsource: journals\/2026-12-10\n/);
  assert.equal(store.readJournal().markdown, '- 14:32 first\n- 14:32 Moved to [[Subnetting tricks]]');
  assert.deepEqual(store.references({ id: page.id }).map((r) => r.kind), ['journal']);
  assert.throws(() => store.promoteEntry({ date: '2026-12-10', key }), /reload the journal/);

  const day = store.promoteEntry({ date: '2026-12-10', title: 'Thursday' });
  assert.equal(day.parentId, null);
  assert.equal(store.readJournal().markdown, '- Moved to [[Thursday]]');
  assert.match(store.readPage({ id: day.id }).markdown, /first/);
});

test('search covers titles, pages and journals', () => {
  const { store } = setup();
  store.createNode({ title: 'Routing', markdown: 'distance vector' });
  store.createNode({ title: 'Other', markdown: 'more about ROUTING tables' });
  store.capture({ text: 'routing quiz' });
  assert.deepEqual(store.search('routing').map((r) => [r.kind, r.matchIn]), [['page', 'title'], ['page', 'content'], ['journal', 'content']]);
  assert.match(store.search('vector')[0].snippet, /distance vector/);
  assert.equal(store.search('').length, 0);
});

test('no lock or temporary files are left behind', () => {
  const { store, notes } = setup();
  const nb = store.createNode({ kind: 'notebook', title: 'N' });
  const page = store.createNode({ parentId: nb.id, title: 'p' });
  store.writePage({ id: page.id, markdown: 'x' });
  store.capture({ text: 'y' });
  store.trashNode({ id: nb.id });
  assert.deepEqual(allFiles(notes).filter((f) => /\.(lock|tmp)$/.test(f)), []);
});
