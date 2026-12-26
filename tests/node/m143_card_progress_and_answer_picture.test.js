'use strict';

// A new card may bring review progress from another app and a picture for its answer side.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { cardProgress } = require('../../src/shared/cardProgress');
const { createContentApi } = require('../../src/services/content/api');
const { StudyDeckStore } = require('../../src/services/studyDeckStore');
const { build } = require('../../src/shared/deckPrintModel');

const DAY = 86400000;
const iso = (days) => new Date(Date.now() + days * DAY).toISOString();
const good = { state: 2, due: iso(5), last_review: iso(-3), stability: 8.2, difficulty: 5.1, reps: 6, lapses: 1 };
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

function setup(gateway = null) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-m143-'));
  const store = new StudyDeckStore({ dataDir: dir, filePath: path.join(dir, 'study_decks.json') });
  const api = createContentApi({ addonId: 'importer', stores: { study: () => store, dataDir: () => dir }, gateway, journal: null });
  return { dir, store, api, done: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

test('progress that fits is kept, and a new card needs none', () => {
  const kept = cardProgress(good);
  assert.strictEqual(kept.scheduled_days, 8);
  assert.strictEqual(kept.stability, 8.2);
  assert.strictEqual(cardProgress(undefined), undefined);
  assert.strictEqual(cardProgress({ state: 0 }), undefined);
});

test('progress that would break a review is refused, saying which part', () => {
  for (const [change, message] of [
    [{ last_review: iso(1), due: iso(5) }, /last_review is in the future/],
    [{ due: iso(-4) }, /due is before/],
    [{ due: 'soon' }, /fsrs\.due must be a date/],
    [{ stability: 0 }, /stability must be a number/],
    [{ stability: '8' }, /stability must be a number/],
    [{ difficulty: 11 }, /difficulty must be a number/],
    [{ lapses: 7 }, /lapses must be a whole number from 0 to 6/],
    [{ state: 4 }, /state must be a whole number/],
    [{ due: iso(40000) }, /100 years/],
  ]) assert.throws(() => cardProgress({ ...good, ...change }), message, JSON.stringify(change));
});

test('an addon adds cards with progress, they review normally, and reading them does not give it away', async () => {
  const seen = [];
  const s = setup({ run: async (kind, item) => { seen.push([kind, item]); return { item }; } });
  try {
    const deck = await s.api.decks.create({ title: 'From elsewhere', cards: [{ prompt: 'A', answerText: '1', fsrs: good }, { prompt: 'B', answerText: '2' }] });
    assert.ok(deck.cards.every((c) => !('fsrs' in c)));
    assert.ok(seen.filter(([kind]) => kind === 'card').every(([, item]) => !('fsrs' in item)));
    const [a, b] = s.store.getDeck(deck.id).cards;
    assert.strictEqual(a.fsrs.reps, 6);
    assert.strictEqual(a.fsrs.due, good.due);
    assert.strictEqual(b.fsrs.state, 0);
    s.store.reviewCard(deck.id, a.id, 3);
    assert.strictEqual(s.store.getDeck(deck.id).cards[0].fsrs.reps, 7);

    // A question that is already there keeps the person's own progress.
    const again = await s.api.decks.importCards({ deckId: deck.id, cards: [{ prompt: 'A', answerText: '1', fsrs: good }] });
    assert.strictEqual(again.added, 0);
    assert.strictEqual(s.store.getDeck(deck.id).cards[0].fsrs.reps, 7);

    await assert.rejects(s.api.decks.create({ title: 'Bad', cards: [{ prompt: 'A', fsrs: { ...good, last_review: iso(2) } }] }), /in the future/);
    assert.strictEqual(s.store.listDecks().length, 1);
  } finally {
    s.done();
  }
});

test('a picture in the answer is stored, exported, imported again and printed', async () => {
  const s = setup();
  try {
    const { ref } = await s.api.attachments.add({ name: 'heart.png', bytes: PNG, target: 'deck' });
    const deck = await s.api.decks.create({ title: 'Organs', cards: [{ prompt: 'Heart', answerText: 'This one', answerImage: ref, answerImageAlt: 'A heart' }] });
    assert.strictEqual(deck.cards[0].answerImage, ref);

    const bundle = s.store.exportDeck(deck.id);
    assert.ok(bundle.media[ref].startsWith('data:image/png;base64,'));
    const other = setup();
    try {
      const copy = other.store.importDeck(bundle);
      assert.ok(other.store.loadMediaDataUrl(copy.cards[0].answerImage).dataUrl);
    } finally {
      other.done();
    }
    const printed = build(bundle).questions[0];
    assert.strictEqual(printed.answerImage, ref);
    assert.strictEqual(printed.answerImageAlt, 'A heart');
    assert.strictEqual(printed.image, '');
  } finally {
    s.done();
  }
});

test('an answer picture is never a path or an address', () => {
  const s = setup();
  try {
    const deck = s.store.createDeck({ title: 'Paths', cards: [{ prompt: 'A', answerText: '1', answerImage: 'C:\\secret.png' }] });
    // The text may stay on the card, as with a prompt picture, but only stored pictures are ever opened or sent.
    assert.ok(!s.store.loadMediaDataUrl(deck.cards[0].answerImage));
    assert.ok(!s.store.exportDeck(deck.id).media);
  } finally {
    s.done();
  }
});
