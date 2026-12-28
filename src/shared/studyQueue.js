// The Study Hub's queue as addons see it (UMD, pure): api.study.queue in the main module (src/main/addonHost.js) and
// in app scripts (src/renderer/core/addons.js). PolyKit's scheduler picks the cards and their order; an addon gets
// which card comes next and why, never the scheduling data.
(function attachPolyKitStudyQueue(global) {
  'use strict';

  const Answers = global.PolyKitAnswerCheck || (typeof module !== 'undefined' && module.exports ? require('./answerCheck') : null);
  const OPTIONS = ['deckIds', 'types', 'due', 'limit'];
  const MAX_CARDS = 500;

  const list = (value, name) => {
    if (value === undefined) return null;
    if (!Array.isArray(value) || !value.length || value.some((v) => typeof v !== 'string' || !v.trim())) throw new Error(`study.queue: ${name} is a list of at least one id; leave it out for all of them`);
    return value.map((v) => v.trim());
  };

  /** Checks an addon's options and gives StudyDeckStore.buildStudyQueue's. */
  function toStoreOptions(opts = {}) {
    if (!opts || typeof opts !== 'object' || Array.isArray(opts)) throw new Error('study.queue takes { deckIds, types, due, limit }');
    const unknown = Object.keys(opts).find((k) => !OPTIONS.includes(k));
    if (unknown) throw new Error(`study.queue: there is no "${unknown}" option (${OPTIONS.join(', ')})`);
    if (opts.due !== undefined && typeof opts.due !== 'boolean') throw new Error('study.queue: due is true or false');
    if (opts.limit !== undefined && !(Number.isInteger(opts.limit) && opts.limit >= 1 && opts.limit <= MAX_CARDS)) throw new Error(`study.queue: limit is a whole number from 1 to ${MAX_CARDS}`);
    const deckIds = list(opts.deckIds, 'deckIds');
    const types = list(opts.types, 'types');
    return {
      // One deck behaves as it does when opened in the Study Hub: a "maintaining" deck then gives its new cards too.
      scope: !deckIds ? 'all' : deckIds.length === 1 ? 'deck' : 'decks',
      deckIds: deckIds || [],
      cardTypes: types || [],
      mode: opts.due === false ? 'all' : 'fsrs',
    };
  }

  /** What an addon gets from a built queue. */
  function shape(queue, { limit = 100 } = {}) {
    return {
      cards: queue.items.slice(0, limit).map((c) => ({
        deckId: c.deckId,
        deckTitle: c.deckTitle,
        courseCode: c.courseCode,
        cardId: c.id,
        type: c.type,
        status: c.fsrsStatus,
        marking: Answers.getMarking(c),
      })),
      available: queue.items.length,
      total: queue.totalMatching,
      due: queue.dueCount,
      new: queue.newCount,
      left: { new: queue.limits.remainingNew, reviews: queue.limits.remainingRev },
    };
  }

  const api = { toStoreOptions, shape, MAX_CARDS };
  global.PolyKitStudyQueue = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
