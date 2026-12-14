'use strict';

// Study Hub 30-day Trash IPC channels (mirroring PolyNotebooks Trash) + cross-link cleanup on permanent removal.
function cleanupDeckReferences(ctx, deckIds, remapToId = null) {
  const ids = (Array.isArray(deckIds) ? deckIds : []).filter(Boolean);
  if (!ids.length) return;
  try {
    const nbRes = ctx.notebookStore?.unlinkDeckIds?.(ids, remapToId);
    if (nbRes?.updated) {
      ctx.getMainWindow?.()?.webContents?.send?.('notebook:changed', { kind: 'tree', id: null });
    }
  } catch {
    // Non-fatal: keep deck operation atomic even if notebook store is absent in isolated tests.
  }
  try {
    ctx.todoStore?.pruneLinkedDeckIds?.(ids, remapToId);
  } catch {
    // Non-fatal
  }
}

function register(ctx) {
  const { ipcMain, studyDeckStore } = ctx;

  ipcMain.handle('study:listTrash', () => {
    try {
      return { success: true, decks: studyDeckStore.listTrashedDecks() };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to load Study Trash.', decks: [] };
    }
  });

  ipcMain.handle('study:trashDecks', (_, deckIds = []) => {
    try {
      return { success: true, ...studyDeckStore.trashDecks(deckIds) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to move decks to Trash.' };
    }
  });

  ipcMain.handle('study:restoreDeck', (_, deckId) => {
    try {
      return { success: true, ...studyDeckStore.restoreDeck(deckId) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to restore deck from Trash.' };
    }
  });

  ipcMain.handle('study:deleteTrashedDeck', (_, deckId) => {
    try {
      const res = studyDeckStore.deleteTrashedDeckForever(deckId);
      cleanupDeckReferences(ctx, res.deletedIds);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to delete deck permanently.' };
    }
  });

  ipcMain.handle('study:emptyTrash', () => {
    try {
      const res = studyDeckStore.emptyDeckTrash();
      cleanupDeckReferences(ctx, res.deletedIds);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to empty Study Trash.' };
    }
  });
}

module.exports = { register, cleanupDeckReferences };
