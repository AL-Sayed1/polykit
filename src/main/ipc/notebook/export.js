'use strict';

const { getOpenFiles } = require('../../openFiles');

// PDF and .polynote export, and .polynote import. The user picks every path in a system dialog, or opens
// a .polynote from the file manager.
const fs = require('fs');
const path = require('path');
const polynote = require('../../../services/notes/polynote');
const noteRefs = require('../../../shared/noteRefs');
const noteSections = require('../../../shared/noteSections');
const { MIME_BY_EXT, IMAGE_EXTS } = require('../../../services/contentAddressedMedia');
const { createNotePdf } = require('../../notePdf');
const { printsInOrder } = require('../studyExport');
const { createMaterialFiles } = require('./materials');
const { check, createNotify } = require('./common');

const MAX_FILE_BYTES = polynote.LIMITS.total + 10 * 1024 * 1024;
const MAX_PRINT_EMBEDS = 20;
const PRINT_EMBED_DEPTH = 2;

const fileName = (title, ext) =>
  `${String(title || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Note'}.${ext}`;

/** The pages a note embeds, and theirs, by folded name: { id, title, markdown }. */
function embeddedPages(notebookStore, markdown) {
  const out = {};
  let level = [markdown];
  for (let depth = 0; depth < PRINT_EMBED_DEPTH; depth += 1) {
    const next = [];
    for (const line of level.flatMap((text) => noteRefs.visibleLines(text))) {
      const title = noteSections.embedTarget(line);
      const key = title && noteRefs.fold(title);
      if (!key || out[key] || Object.keys(out).length >= MAX_PRINT_EMBEDS) continue;
      const hit = notebookStore.findPage(title);
      if (!hit) continue;
      const page = notebookStore.readPage({ id: hit.id });
      out[key] = { id: hit.id, title: hit.title, markdown: page.markdown };
      next.push(page.markdown);
    }
    level = next;
  }
  return out;
}

/** One page or journal day, the pages it embeds, and the questions in all of them as { blockId, card }. */
function noteContents({ notebookStore, studyDeckStore }, target) {
  const date = target?.date === undefined ? null : check.date(target.date);
  const id = date ? null : check.id(target?.pageId, 'pageId');
  const note = date ? notebookStore.readJournal({ date }) : notebookStore.readPage({ id });
  const markdown = note.markdown;
  const embeds = embeddedPages(notebookStore, markdown);
  const sources = [date || id, ...Object.values(embeds).map((e) => e.id)];
  const entries = sources.flatMap((source) => studyDeckStore.notebookCardsForPage(source));
  return { id: date || id, title: date || note.title, markdown, embeds, entries };
}

/** What the print page needs for a note. `prints`: what addons drew for its cards, by card id. */
function printable(ctx, target, prints) {
  const { notebookStore } = ctx;
  const { id, title, markdown, embeds, entries } = noteContents(ctx, target);
  const printed = [markdown, ...Object.values(embeds).map((e) => e.markdown)].join('\n');

  const images = {};
  for (const [, assetId, ext] of printed.matchAll(/\]\(assets\/([a-f0-9]{16,40}\.([a-z]+))/g)) {
    const file = IMAGE_EXTS.includes(ext) && notebookStore.attachmentPath(assetId);
    if (file) images[assetId] = `data:${MIME_BY_EXT[ext]};base64,${fs.readFileSync(file).toString('base64')}`;
  }
  const cards = {};
  const drawn = printsInOrder(entries.map((e) => e.card), prints);
  entries.forEach(({ blockId, card }, i) => {
    cards[blockId] = {
      prompt: card.prompt,
      answer: card.answerText || '',
      options: (card.options || []).map((o) => (typeof o === 'string' ? o : o?.text || '')).filter(Boolean),
      ...(drawn[i] ? { type: card.type, print: drawn[i] } : {}),
    };
  });
  return { id, title, markdown, images, cards, embeds };
}

function register(ctx) {
  const { ipcMain, dialog, BrowserWindow, notebookStore, studyDeckStore, notebookCardSync, getMainWindow } = ctx;
  const renderPdf = createNotePdf({ BrowserWindow });
  const materialFiles = createMaterialFiles(ctx);
  const notify = createNotify(ctx);

  const answer = (fn) => async (_event, payload) => {
    try {
      return { success: true, ...(await fn(payload || {})) };
    } catch (err) {
      return { success: false, message: err.message };
    }
  };

  async function save(title, ext, label, data) {
    const { canceled, filePath } = await dialog.showSaveDialog(getMainWindow(), {
      title: `Export ${label}`,
      defaultPath: fileName(title, ext),
      filters: [{ name: label, extensions: [ext] }],
    });
    if (canceled || !filePath) return { canceled: true };
    await fs.promises.writeFile(filePath, data);
    return { filename: path.basename(filePath) };
  }

  // Addons draw their own questions in the main window, so it asks for the note's cards first.
  ipcMain.handle('notebook:printCards', answer(async ({ target }) => ({
    cards: noteContents(ctx, target).entries.map((e) => e.card).filter((c) => String(c.type).includes(':')),
  })));

  ipcMain.handle('notebook:exportPdf', answer(async ({ target, prints }) => {
    const note = printable(ctx, target, prints);
    return save(note.title, 'pdf', 'PDF document', await renderPdf({ ...note, credit: ctx.store?.loadConfig?.()?.pdf_credit !== false }));
  }));

  ipcMain.handle('notebook:exportBundle', answer(async ({ id }) => {
    const { buffer, title, ...summary } = await polynote.exportBundle({
      notebookStore,
      studyDeckStore,
      id: check.id(id),
      materialFile: materialFiles.localFile,
    });
    return { ...summary, ...(await save(title, 'polynote', 'PolyNotebooks bundle', buffer)) };
  }));

  // `openId`: a bundle opened from the file manager (src/main/openFiles.js) instead of the Import dialog.
  ipcMain.handle('notebook:importBundle', answer(async ({ parentId, openId }) => {
    const parent = check.optionalId(parentId, 'parentId');
    let filePaths = [];
    if (openId) {
      filePaths = [getOpenFiles().take(openId, 'notebook')];
    } else {
      const picked = await dialog.showOpenDialog(getMainWindow(), {
        title: 'Import a PolyNotebooks bundle',
        properties: ['openFile'],
        filters: [{ name: 'PolyKit Notebook', extensions: ['polynote'] }],
      });
      if (picked.canceled || !picked.filePaths?.length) return { canceled: true };
      filePaths = picked.filePaths;
    }
    const stat = fs.statSync(filePaths[0]);
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) throw new Error('This bundle is too large.');
    const result = polynote.importBundle({
      notebookStore,
      studyDeckStore,
      notebookCardSync,
      buffer: fs.readFileSync(filePaths[0]),
      parentId: parent,
    });
    notify({ kind: 'tree', id: result.id }, { created: result.cards });
    return result;
  }));
}

module.exports = { register, printable };
