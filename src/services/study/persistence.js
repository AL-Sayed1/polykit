'use strict';

// How StudyDeckStore reads and writes study_decks.json: every read-modify-write holds the file lock (so the desktop
// app and the MCP process never overwrite each other), and every save stamps revisions and records the changes.
const { writeJsonAtomic, readJsonStrict } = require('../storage/atomicJson');
const { withLock } = require('../storage/revisionedFile');
const { diffDecks } = require('../content/diff');

// Methods that change the decks file. reviewCard and reviewCards take the lock themselves.
const WRITE_METHODS = [
  'saveExamAttempt', 'updateExamAttemptSelfGrade', 'createDeck', 'mergeQuizQuestions', 'deleteDecks', 'trashDecks', 'restoreDeck',
  'deleteTrashedDeckForever', 'emptyDeckTrash', 'purgeDeckTrash', 'mergeDecks', 'bulkCardAction', 'editDeck', 'resetCardFsrs',
  'importDeck', 'syncNotebookCards', 'dropArchivedNotebookCards',
];

module.exports = function persistence(StudyDeckStore) {
  Object.assign(StudyDeckStore.prototype, {
    // Re-entrant: a write method that calls another write method already holds the lock.
    _withLock(fn) {
      if (this._lockDepth > 0) return fn();
      return withLock(this.filePath, () => {
        this._lockDepth = 1;
        try {
          return fn();
        } finally {
          this._lockDepth = 0;
        }
      });
    },

    _loadRaw() {
      const stamp = this._fileStamp(this.filePath);
      if (stamp && this._rawCache?.stamp === stamp) return structuredClone(this._rawCache.data);
      // Strict: a corrupt file is backed up to .bak and StoreReadError is thrown.
      const parsed = readJsonStrict(this.filePath, { fallback: null });
      if (parsed && Array.isArray(parsed.decks)) {
        for (const d of parsed.decks) {
          if (Array.isArray(d?.cards)) d.cards = d.cards.filter((c) => c && String(c.type || '').toLowerCase() !== 'description');
        }
        if (!Array.isArray(parsed.trashedDecks)) parsed.trashedDecks = [];
        if (stamp) this._rawCache = { stamp, data: structuredClone(parsed) };
        return parsed;
      }
      this._rawCache = null;
      return { version: 1, decks: [], trashedDecks: [] };
    },

    _saveRaw(data) {
      const payload = { version: 1, decks: data.decks || [] };
      if (Array.isArray(data.trashedDecks) && data.trashedDecks.length) payload.trashedDecks = data.trashedDecks;
      const records = diffDecks(this._loadRaw(), { decks: payload.decks, trashedDecks: payload.trashedDecks || [] }, new Date().toISOString());
      writeJsonAtomic(this.filePath, payload, { mode: 0o600, pretty: true });
      this._rawCache = { stamp: this._fileStamp(this.filePath), data: structuredClone({ ...payload, trashedDecks: payload.trashedDecks || [] }) };
      this.journal.append(records);
    },
  });

  for (const name of WRITE_METHODS) {
    const write = StudyDeckStore.prototype[name];
    if (typeof write !== 'function') throw new Error(`StudyDeckStore has no write method "${name}"`);
    StudyDeckStore.prototype[name] = function locked(...args) {
      return this._withLock(() => write.apply(this, args));
    };
  }
};
