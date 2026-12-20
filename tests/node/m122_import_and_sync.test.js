'use strict';

// Importing questions into a deck (api.decks.importCards) and course syncs that run on their own in the background.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createContentApi } = require('../../src/services/content/api');
const { createChangeJournal } = require('../../src/services/content/journal');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { OfflineVault } = require('../../src/services/offlineVault');

const tmp = (name) => fs.mkdtempSync(path.join(os.tmpdir(), `pk-${name}-`));
const card = (prompt) => ({ type: 'flashcard', prompt, answer: 'a' });

function contentApi() {
  const dataDir = tmp('import');
  const study = new StudyDeckStore({ dataDir });
  const api = createContentApi({ addonId: 'demo', stores: { study: () => study, dataDir: () => dataDir }, journal: createChangeJournal({ dataDir }) });
  return { api, study };
}

test('importCards makes a deck once, skips what it has and never removes a card', async () => {
  const { api, study } = contentApi();
  const first = await api.decks.importCards({ title: 'Quiz Bank', courseCode: 'cs1', cards: [card('One'), card('Two')] });
  assert.equal(first.added, 2);
  const second = await api.decks.importCards({ title: 'quiz bank', courseCode: 'CS1', cards: [card('Two'), card('Three')] });
  assert.equal(second.deck.id, first.deck.id);
  assert.deepEqual([second.added, second.total], [1, 3]);
  assert.equal(second.added + second.updated + second.skippedDuplicates, 2);

  // A deck the person filled with the same question twice keeps both.
  const own = study.createDeck({ title: 'Mine', cards: [card('Same'), card('Same')] });
  const merged = await api.decks.importCards({ deckId: own.id, cards: [card('New')] });
  assert.equal(merged.total, 3);

  await assert.rejects(api.decks.importCards({ title: 'Empty', cards: [] }), /cards are required/);
  await assert.rejects(api.decks.importCards({ cards: [card('x')] }), /title is required/);
});

test('drop zones given in picture pixels become percentages of the stored picture', async () => {
  const { api } = contentApi();
  // A 200 x 100 PNG header is enough for PolyKit to know the size.
  const png = Buffer.alloc(33);
  png.write('89504e470d0a1a0a0000000d49484452', 0, 'hex');
  png.writeUInt32BE(200, 16);
  png.writeUInt32BE(100, 20);
  const res = await api.decks.importCards({
    title: 'Pictures',
    cards: [{
      type: 'ddmarker', prompt: 'Mark it', backgroundImage: `data:image/png;base64,${png.toString('base64')}`,
      dropzones: [{ id: 'z1', label: 'A', shape: 'circle', coords: 'px:100,50;10' }],
    }],
  });
  assert.equal(res.deck.cards[0].dropzones[0].coords, '50,50;10');
});

const source = (files) => ({
  id: 'fake',
  listCourseFiles: async (courseId) => [{ name: 'Week 1', modules: [{ name: 'Slides', files: files.map((name) => ({ filename: `${courseId}-${name}`, fileurl: `https://lms.test/${courseId}/${name}`, filesize: 4 })) }] }],
  downloadFile: async (url, dest) => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    fs.writeFileSync(dest, 'data');
  },
});

test('a course sync reports progress, runs once when asked twice, and two courses both stay indexed', async () => {
  const vault = new OfflineVault({ dataDir: tmp('vault') });
  const seen = [];
  const off = vault.onSyncProgress((job) => seen.push(job));
  const options = { politeDelayMs: 0 };
  const a = vault.syncCourse(source(['a.txt', 'b.txt']), '1', 'ONE', options);
  const again = vault.syncCourse(source(['other.txt']), '1', 'ONE', options);
  const b = vault.syncCourse(source(['c.txt']), '2', 'TWO', options);
  assert.equal(again, a);
  assert.deepEqual(Object.keys(vault.getStatus().syncing).sort(), ['1', '2']);
  await Promise.all([a, b]);
  off();

  const status = vault.getStatus();
  assert.deepEqual(status.syncing, {});
  assert.deepEqual([status.courses['1'].fileCount, status.courses['2'].fileCount], [2, 1]);
  const one = seen.filter((job) => job.courseId === '1');
  assert.ok(one.some((job) => job.percent === 50));
  assert.deepEqual([one.at(-1).percent, one.at(-1).finished], [100, true]);
  assert.ok(one.every((job, i) => !i || job.percent >= one[i - 1].percent));
});

test('a failed sync ends its job', async () => {
  const vault = new OfflineVault({ dataDir: tmp('vault') });
  const seen = [];
  vault.onSyncProgress((job) => seen.push(job));
  const broken = { listCourseFiles: async () => { throw new Error('offline'); } };
  await assert.rejects(vault.syncCourse(broken, '3', 'THREE'), /offline/);
  assert.deepEqual(vault.getSyncJobs(), {});
  assert.equal(seen.at(-1).finished, true);
});

test('the addon test harness imports cards the same way', async () => {
  const { contentMembers } = require('../../ai-skill/skills/polykit-addon/scripts/lib/content');
  const h = { deckList: [], taskList: [] };
  const api = contentMembers(h, 'demo', 'main', {});
  const first = await api.decks.importCards({ title: 'Bank', courseCode: 'CS1', cards: [card('One')] });
  const second = await api.decks.importCards({ title: 'Bank', courseCode: 'CS1', cards: [card('One'), card('Two')] });
  assert.equal(second.deck.id, first.deck.id);
  assert.deepEqual([second.added, second.skippedDuplicates, second.total], [1, 1, 2]);
});
