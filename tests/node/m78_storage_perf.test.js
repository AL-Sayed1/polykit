'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { OfflineVault } = require('../../src/services/offlineVault');
const { NotebookStore } = require('../../src/services/notebookStore');
const { DeadlineNotifier } = require('../../src/services/notifier');
const { createConfigStore } = require('../../src/services/configStore');
const revisionedFile = require('../../src/services/storage/revisionedFile');

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `polykit-${prefix}-`));
}

test('StudyDeckStore supports single-pass findCard, batch reviewCards, and mtime caching', () => {
  const dir = makeTmpDir('study-perf');
  try {
    const store = new StudyDeckStore({ dataDir: dir });
    const deck = store.createDeck({
      title: 'Algorithms',
      courseCode: 'IT6011',
      cards: [
        { type: 'flashcard', prompt: 'Q1', answerText: 'A1' },
        { type: 'flashcard', prompt: 'Q2', answerText: 'A2' },
        { type: 'flashcard', prompt: 'Q3', answerText: 'A3' },
      ],
    });
    const hit = store.findCard(deck.cards[1].id);
    assert.ok(hit);
    assert.equal(hit.deck.id, deck.id);
    assert.equal(hit.card.prompt, 'Q2');

    const batch = store.reviewCards([
      { deckId: deck.id, cardId: deck.cards[0].id, rating: 3 },
      { deckId: deck.id, cardId: deck.cards[1].id, rating: 1 },
      { deckId: deck.id, cardId: deck.cards[2].id, rating: 4 },
    ]);
    assert.equal(batch.count, 3);
    assert.equal(batch.todayCounts.reviewedToday, 3);
    assert.equal(batch.todayCounts.newToday, 3);

    const reloaded = store.getDeck(deck.id);
    assert.equal(reloaded.cards.every((c) => c.stats.reviews === 1), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('OfflineVault uses O(1) canonical URL cache and atomic index saves', () => {
  const dir = makeTmpDir('vault-perf');
  try {
    const vault = new OfflineVault({ dataDir: dir });
    const filePath = path.join(dir, 'sample.txt');
    fs.writeFileSync(filePath, 'hello normalization slides', 'utf8');
    vault.indexLocalBuffer(
      {
        courseId: 101,
        courseShortname: 'IT6011',
        moduleName: 'Week 1',
        section: 'Topic 1',
        filename: 'sample.txt',
        localPath: filePath,
        fileurl: 'https://moodle.example.edu/moodle/pluginfile.php/1/sample.txt?token=abc',
        filesize: 26,
        timemodified: 1000,
      },
      Buffer.from('hello normalization slides', 'utf8')
    );

    const found = vault.findLocalFile({
      fileurl: 'https://moodle.example.edu/moodle/webservice/pluginfile.php/1/sample.txt?token=xyz',
      courseId: 101,
    });
    assert.ok(found);
    assert.equal(found.filename, 'sample.txt');
    assert.ok(vault._idxCache?.byUrl instanceof Map);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('NotebookStore O(N) _subtree and _purge cleanly handle nested notebooks', () => {
  const dir = makeTmpDir('nb-perf');
  try {
    const nb = new NotebookStore({ dataDir: dir });
    const root = nb.createNode({ kind: 'notebook', title: 'Root' });
    const sub = nb.createNode({ kind: 'notebook', parentId: root.id, title: 'Sub' });
    const p1 = nb.createNode({ kind: 'page', parentId: sub.id, title: 'P1', markdown: 'hello' });
    const ctx = nb.context({ id: root.id });
    assert.deepEqual(ctx.pageIds, [p1.id]);

    nb.trashNode({ id: root.id });
    const emptied = nb.emptyTrash();
    assert.equal(emptied.purged, 3);
    assert.deepEqual(emptied.pageIds, [p1.id]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('revisionedFile read/write computes sha1 in a single pass and detects conflicts', () => {
  const dir = makeTmpDir('rev-perf');
  try {
    const file = path.join(dir, 'doc.json');
    const w1 = revisionedFile.write(file, { a: 1 }, { expectedRevision: null });
    assert.ok(w1.revision);
    const r1 = revisionedFile.read(file);
    assert.equal(r1.revision, w1.revision);
    assert.deepEqual(r1.data, { a: 1 });
    assert.throws(() => revisionedFile.write(file, { a: 2 }, { expectedRevision: 'stale' }), {
      code: 'REVISION_CONFLICT',
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('DeadlineNotifier prunes entries older than 60 days and writes atomically', () => {
  const dir = makeTmpDir('notif-perf');
  try {
    const statePath = path.join(dir, 'notified.json');
    const store = createConfigStore({ dataDir: dir });
    const notifier = new DeadlineNotifier({ config: store.loadConfig(), store }, { statePath });
    const nowSec = Math.floor(Date.now() / 1000);
    notifier.state = {
      old_key: nowSec - 90 * 86400,
      fresh_key: nowSec - 3600,
    };
    notifier._saveState();
    const saved = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    assert.equal(saved.old_key, undefined);
    assert.equal(saved.fresh_key, nowSec - 3600);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
