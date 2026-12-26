'use strict';

// Study Hub → Import → Paste or open a list: the preview, the file, and the cards (src/services/study/textImport.js).
const fs = require('fs');
const path = require('path');
const { parseCards, toCards, decodeText, SEPARATORS, MAX_BYTES, MAX_CARDS } = require('../../services/study/textImport');
const { checkCards } = require('../addonContent');
const contentContext = require('../../services/content/context');

const PREVIEW_ROWS = 20;

function register(ctx) {
  const { ipcMain, dialog, studyDeckStore, getMainWindow } = ctx;

  const parse = ({ text, separator } = {}) => {
    if (typeof text !== 'string') throw new Error('Paste a list, or choose a file.');
    if (Buffer.byteLength(text) > MAX_BYTES) throw new Error('That list is larger than 5 MB. Split it into smaller ones.');
    return parseCards(text, { separator: Object.hasOwn(SEPARATORS, separator) ? separator : 'auto' });
  };
  const failed = (err) => ({ success: false, message: err?.message || 'Could not read that list.' });

  ipcMain.handle('studyImport:preview', (_, payload) => {
    try {
      const { rows, separator, skipped, tooMany } = parse(payload);
      return { success: true, rows: rows.slice(0, PREVIEW_ROWS), count: rows.length, separator, skipped, tooMany, max: MAX_CARDS };
    } catch (err) {
      return failed(err);
    }
  });

  ipcMain.handle('studyImport:openFile', async () => {
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(getMainWindow(), {
        title: 'Open a List of Cards',
        properties: ['openFile'],
        filters: [{ name: 'Text or CSV', extensions: ['csv', 'tsv', 'txt'] }],
      });
      if (canceled || !filePaths?.length) return { success: false, canceled: true };
      const [file] = filePaths;
      if (fs.statSync(file).size > MAX_BYTES) throw new Error('That file is larger than 5 MB. Split it into smaller ones.');
      return { success: true, text: decodeText(fs.readFileSync(file)), name: path.basename(file, path.extname(file)) };
    } catch (err) {
      return failed(err);
    }
  });

  /** deckId adds to a deck; without one, title names a new deck. */
  ipcMain.handle('studyImport:save', async (_, payload = {}) => {
    try {
      const { rows, tooMany } = parse(payload);
      if (tooMany) throw new Error(`That list has more than ${MAX_CARDS} cards. Split it into smaller ones.`);
      const target = payload.deckId ? studyDeckStore.getDeck(String(payload.deckId)) : null;
      if (payload.deckId && !target) throw new Error('That deck is no longer there.');
      const { cards, repeated } = toCards(rows, target?.cards);
      if (!cards.length) throw new Error(repeated ? 'The deck already has all of these cards.' : 'There are no cards in that list.');
      const checked = ctx.addonContent?.gateway.has('card') ? await checkCards(ctx, cards) : cards;
      return contentContext.run({ origin: 'import' }, () => {
        const deck = target
          ? studyDeckStore.editDeck(target.id, { action: 'add_cards', cards: checked })
          : studyDeckStore.createDeck({ title: String(payload.title || '').trim().slice(0, 120) || 'Imported cards', cards: checked });
        return { success: true, deckId: deck.id, title: deck.title, added: cards.length, repeated };
      });
    } catch (err) {
      return failed(err);
    }
  });
}

module.exports = { register };
