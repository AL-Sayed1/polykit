'use strict';

// Study progress on its own: how far each card of a deck is, read and set without touching what the cards say.
// Mixed into StudyDeckStore. Progress never changes a card's revision, so it has its own change record.
const { cardProgress } = require('../../shared/cardProgress');
const { keptDate } = require('../content/keep');

const FSRS_FIELDS = ['due', 'stability', 'difficulty', 'elapsed_days', 'scheduled_days', 'learning_steps', 'reps', 'lapses', 'state', 'last_review'];
const same = (a, b) => FSRS_FIELDS.every((key) => (a?.[key] ?? null) === (b?.[key] ?? null));
const count = (value) => (Number.isInteger(value) && value >= 0 && value <= 1000000 ? value : 0);

module.exports = ({ newProgress }) => ({
  _deckForProgress(store, deckId) {
    const deck = store.decks.find((d) => d.id === String(deckId));
    if (!deck) throw new Error(`Study deck not found: ${deckId}`);
    return deck;
  },

  /** [{ cardId, fsrs, stats }]: `fsrs` is null for a card nobody has studied yet. */
  readProgress(deckId) {
    return (this._deckForProgress(this._loadRaw(), deckId).cards || []).map((card) => ({
      cardId: card.id,
      fsrs: card.fsrs && Number(card.fsrs.state) !== 0 ? { ...card.fsrs } : null,
      stats: { reviews: card.stats?.reviews || 0, easyCount: card.stats?.easyCount || 0, lastReviewedAt: card.stats?.lastReviewedAt || null },
    }));
  },

  /** Sets the progress of the cards given ({ cardId, fsrs, stats? }); `fsrs: null` starts a card over. */
  writeProgress(deckId, entries) {
    const store = this._loadRaw();
    const cards = new Map((this._deckForProgress(store, deckId).cards || []).map((c) => [c.id, c]));
    // Everything is checked before anything changes.
    const wanted = entries.map((entry) => {
      const card = cards.get(String(entry?.cardId));
      if (!card) throw new Error(`Card not found: ${entry?.cardId}`);
      if (entry.fsrs === undefined) throw new Error('fsrs is required (null starts the card over)');
      return { card, fsrs: cardProgress(entry.fsrs, Date.now(), { exact: true }) || null, stats: entry.stats };
    });
    let updated = 0;
    for (const { card, fsrs, stats } of wanted) {
      const studied = card.fsrs && Number(card.fsrs.state) !== 0;
      let changed = fsrs ? !same(card.fsrs, fsrs) : Boolean(studied);
      if (changed) card.fsrs = fsrs || newProgress();
      if (stats && typeof stats === 'object') {
        const next = { reviews: count(stats.reviews), easyCount: count(stats.easyCount), lastReviewedAt: keptDate(stats.lastReviewedAt) || null };
        if (JSON.stringify({ ...card.stats, ...next }) !== JSON.stringify(card.stats || {})) {
          card.stats = { ...card.stats, ...next };
          changed = true;
        }
      }
      if (changed) updated += 1;
    }
    if (updated) {
      this._saveRaw(store);
      this._noteProgress([String(deckId)]);
    }
    return { updated };
  },

  /** Notes progress that changed without a review (set by an addon, or started over). */
  _noteProgress(deckIds) {
    this.journal.append(deckIds.map((id) => ({ entity: 'progress', kind: 'updated', id, deckId: id })));
  },
});
