'use strict';

// Printable, offline PDF of one study deck. The user picks the path in a system dialog.
const fs = require('fs');
const path = require('path');
const { createDeckPdf } = require('../notePdf');

const DECK_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;
const IMG_SRC_RE = /<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi;

/** The portable deck plus every stored picture it uses, those inside imported HTML included. */
function printableDeck(studyDeckStore, deckId) {
  const { media = {}, ...deck } = studyDeckStore.exportDeck(deckId);
  for (const card of deck.cards) {
    for (const [, src] of `${card.promptHtml || ''}${card.templateHtml || ''}`.matchAll(IMG_SRC_RE)) {
      if (media[src] || /^[a-z]+:/i.test(src)) continue;
      try {
        const loaded = studyDeckStore.loadMediaDataUrl(src);
        if (loaded?.dataUrl) media[src] = loaded.dataUrl;
      } catch {
        // not one of ours: the page shows it as missing
      }
    }
  }
  return { deck, media };
}

function register(ctx) {
  const { ipcMain, dialog, BrowserWindow, studyDeckStore, store, getMainWindow } = ctx;
  const renderPdf = createDeckPdf({ BrowserWindow });

  ipcMain.handle('study:exportDeckPdf', async (_, deckId) => {
    try {
      if (typeof deckId !== 'string' || !DECK_ID_RE.test(deckId)) return { success: false, message: 'Invalid deck id.' };
      const printable = printableDeck(studyDeckStore, deckId);
      if (!printable.deck.cards.length) return { success: false, message: 'This deck has no questions to print yet.' };
      const safeName = String(printable.deck.title || 'study-deck')
        .replace(/[<>:"/\\|?*\u0000-\u001f]+/g, '_')
        .slice(0, 60);
      const { canceled, filePath } = await dialog.showSaveDialog(getMainWindow(), {
        title: 'Export Study Deck as PDF',
        defaultPath: path.join(store.getDefaultDownloadsDir(), `${safeName}.pdf`),
        filters: [{ name: 'PDF document', extensions: ['pdf'] }],
      });
      if (canceled || !filePath) return { success: false, canceled: true };
      await fs.promises.writeFile(filePath, await renderPdf({ ...printable, credit: store.loadConfig?.()?.pdf_credit !== false }));
      return { success: true, filePath };
    } catch (err) {
      return { success: false, message: err?.message || 'PDF export failed.' };
    }
  });
}

module.exports = { register, printableDeck };
