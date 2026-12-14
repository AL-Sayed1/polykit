// Kip's memory of the deadlines it has already raised, kept with the rest of Kip's state
// (core/companionStorage.js). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const storage = root.PolyKitCompanionStorage || require('../core/companionStorage.js');

  // Kip raises a deadline in two turns, then lets it go: some Moodle ones are not even the student's.
  const DEADLINE_MENTIONS = 2;

  /** True while any deadline in `keys` still has a mention left (or is being mentioned in `turn`). */
  function hasUnheardDeadline(keys, heard = {}, turn = '') {
    return keys.some((key) => !heard[key] || heard[key].n < DEADLINE_MENTIONS || heard[key].turn === turn);
  }

  /** The memory after Kip has mentioned `keys` during `turn`; re-renders of one turn count once. */
  function markDeadlinesHeard(keys, heard = {}, turn = '') {
    const next = { ...heard };
    for (const key of keys) {
      if (next[key]?.turn !== turn) next[key] = { n: (next[key]?.n || 0) + 1, turn };
    }
    return Object.fromEntries(Object.entries(next).slice(-100));
  }

  function loadDeadlineMemory() {
    return storage.get('deadlines') || {};
  }

  function saveDeadlineMemory(heard) {
    storage.set('deadlines', heard);
  }

  const api = { hasUnheardDeadline, markDeadlinesHeard, loadDeadlineMemory, saveDeadlineMemory };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipDeadlines = api;
})(typeof window !== 'undefined' ? window : globalThis);
