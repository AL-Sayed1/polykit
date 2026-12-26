'use strict';

// Earlier versions of a page or journal day (services/notes/history.js). Restoring one is an ordinary edit in the page,
// so it is saved, checked and undone like typing; only the text before it is kept here first.
const { check, reply } = require('./common');

const targetOf = (value) => (value?.date !== undefined ? { date: check.date(value.date) } : { id: check.id(value?.pageId, 'pageId') });

function register({ ipcMain, notebookStore }) {
  ipcMain.handle('notebook:history', reply(({ target }) => notebookStore.noteHistory(targetOf(target))));
  ipcMain.handle('notebook:readVersion', reply(({ target, version }) =>
    notebookStore.readVersion({ ...targetOf(target), version: check.text(version, 'version', 60) })));
  ipcMain.handle('notebook:keepVersion', reply(({ target, saved }) => notebookStore.keepVersion({ ...targetOf(target), saved: saved === true })));
  ipcMain.handle('notebook:clearHistory', reply(({ target }) => notebookStore.clearHistory(targetOf(target))));
}

module.exports = { register };
