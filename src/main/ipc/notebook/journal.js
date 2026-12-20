'use strict';

const { buildTagIndex } = require('../../../services/tagIndex');
const { check, reply, createNotify } = require('./common');
const { withBeforeSave } = require('../../addonContent');

function register(ctx) {
  const { ipcMain, notebookStore, notebookCardSync, studyDeckStore } = ctx;
  const notify = createNotify(ctx);

  ipcMain.handle('notebook:readJournal', reply(({ date }) => ({
    journal: notebookStore.readJournal({ date: check.optionalDate(date) }),
    today: notebookStore.today(),
    dates: notebookStore.listJournals(),
  })));

  const writeJournal = reply(({ date, markdown, expectedRevision, activeLine }) => {
    const result = notebookCardSync.save({
      pageId: check.date(date),
      markdown: check.markdown(markdown),
      expectedRevision: check.revision(expectedRevision),
      activeLine: check.line(activeLine),
    });
    if (result.saved) notify({ kind: 'journal', id: date, revision: result.revision }, result.sync);
    return result;
  });
  // As for a page: checked before saving, never changed.
  ipcMain.handle('notebook:writeJournal', (event, payload) =>
    withBeforeSave(ctx, 'page', { id: payload?.date, markdown: payload?.markdown }, () => writeJournal(event, payload), { transform: false }));

  ipcMain.handle('notebook:capture', reply(({ text, date }) => {
    const captured = notebookStore.capture({ text: check.text(text, 'text', 20000), date: check.optionalDate(date) });
    // A captured "front :: back" becomes a card at once.
    const sync = notebookCardSync.sync(captured.date);
    notify({ kind: 'journal', id: captured.date }, sync);
    return { date: captured.date, sync };
  }));

  ipcMain.handle('notebook:journalEntries', reply(({ date }) => ({
    entries: notebookStore.journalEntries({ date: check.optionalDate(date) }),
  })));

  // Without `key` the whole day is filed.
  ipcMain.handle('notebook:promoteEntry', reply(({ date, key, notebookId, title }) => {
    const node = notebookStore.promoteEntry({
      date: check.date(date),
      key: check.optionalText(key, 'key', 40) || null,
      notebookId: check.optionalId(notebookId, 'notebookId'),
      title: check.optionalText(title, 'title', 200) || '',
    });
    const sync = notebookCardSync.afterPromote(date, node.id);
    notify({ kind: 'journal', id: date }, sync);
    notify({ kind: 'tree', id: node.id });
    return { node };
  }));

  /** Tags across notes and decks, with what carries each. */
  ipcMain.handle('notebook:tags', reply(() => ({
    tags: buildTagIndex({ notes: notebookStore.taggedNotes(), decks: studyDeckStore.listDecks() }),
  })));

  /** Which notes and notebooks carry a tag, for the sidebar's search. */
  ipcMain.handle('notebook:tagged', reply(({ text } = {}) => ({
    ids: notebookStore.taggedIds(check.optionalText(text, 'text', 200) || ''),
  })));

  ipcMain.handle('notebook:references', reply(({ id, title, tag, notebook }) => ({
    references: notebookStore.references({
      id: check.optionalId(id, 'id'),
      title: check.optionalText(title, 'title', 200) || null,
      tag: check.optionalText(tag, 'tag', 200) || null,
      notebook: check.optionalText(notebook, 'notebook', 200) || null,
    }),
  })));
}

module.exports = { register };
