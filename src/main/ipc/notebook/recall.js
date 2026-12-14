'use strict';

// The cards behind a note: what the editor's badges and embedded questions show.
const { check, reply, createNotify } = require('./common');

// A question may carry a picture as a data URL until the deck stores it.
const MAX_CARD_JSON = 8 * 1024 * 1024;

/** A note is a page id or a journal date. */
const noteId = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? check.date(value, 'pageId') : check.id(value, 'pageId'));

function register(ctx) {
  const { ipcMain, studyDeckStore, notebookCardSync } = ctx;
  const notify = createNotify(ctx);

  ipcMain.handle('notebook:cards', reply(({ pageId }) => ({ cards: studyDeckStore.notebookCardsForPage(noteId(pageId)) })));

  /** The deck a note's cards go to, or null while it has none. */
  ipcMain.handle('notebook:deckFor', reply(({ pageId }) => ({ deckId: notebookCardSync.deckFor(noteId(pageId)) })));

  ipcMain.handle('notebook:createQuestion', reply(({ pageId, card }) => {
    if (!card || typeof card !== 'object' || Array.isArray(card) || JSON.stringify(card).length > MAX_CARD_JSON) {
      throw new Error('Invalid card');
    }
    const id = noteId(pageId);
    const result = notebookCardSync.createEmbed({ pageId: id, card });
    notify({ kind: /^pg_/.test(id) ? 'page' : 'journal', id }, { created: 1 });
    return result;
  }));
}

module.exports = { register };
