'use strict';

const { getOpenFiles } = require('../openFiles');

const fs = require('fs');
const path = require('path');
const { cleanupDeckReferences } = require('./studyTrash');

const { checkCards, withBeforeSave, checkedPatch } = require('../addonContent');
const contentContext = require('../../services/content/context');

function register(ctx) {
  const { ipcMain, dialog, store, studyDeckStore, moodleClient, getMainWindow } = ctx;

  // Study Hub (Question Banks & Multi-Type Study Decks)
  ipcMain.handle('study:listDecks', (_, courseCode = null) => {
    try {
      return { success: true, decks: studyDeckStore.listDecks(courseCode || null) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to list study decks.', decks: [] };
    }
  });

  ipcMain.handle('study:hubStats', () => {
    try {
      return { success: true, stats: studyDeckStore.getHubStats() };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to compute study stats.' };
    }
  });

  ipcMain.handle('study:buildQueue', (_, opts = {}) => {
    try {
      return { success: true, queue: studyDeckStore.buildStudyQueue(opts || {}) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to build study queue.' };
    }
  });

  ipcMain.handle('study:previewReview', (_, deckId, cardId) => {
    try {
      return { success: true, preview: studyDeckStore.previewReview(deckId, cardId) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to preview FSRS schedule.' };
    }
  });

  ipcMain.handle('study:reviewCard', (_, deckId, cardId, rating) => {
    try {
      return { success: true, ...studyDeckStore.reviewCard(deckId, cardId, rating) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to record FSRS review.' };
    }
  });

  ipcMain.handle('study:reviewCards', (_, reviews = []) => {
    try {
      return { success: true, ...studyDeckStore.reviewCards(reviews) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to record batch FSRS reviews.' };
    }
  });

  ipcMain.handle('study:resetCardFsrs', (_, deckId, cardId) => {
    try {
      return { success: true, card: studyDeckStore.resetCardFsrs(deckId, cardId) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to reset card schedule.' };
    }
  });

  ipcMain.handle('study:getDeck', (_, deckId) => {
    try {
      const deck = studyDeckStore.getDeck(deckId);
      if (!deck) return { success: false, message: 'Study deck not found.' };
      return { success: true, deck };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to load study deck.' };
    }
  });

  ipcMain.handle('study:getExamHistory', (_, deckId) => {
    try {
      return { success: true, history: studyDeckStore.getExamHistory(deckId) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to load exam history.', history: [] };
    }
  });

  ipcMain.handle('study:saveExamAttempt', (_, deckId, attemptPayload = {}) => {
    try {
      return { success: true, ...studyDeckStore.saveExamAttempt(deckId, attemptPayload) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to save exam attempt.' };
    }
  });

  ipcMain.handle('study:updateExamAttempt', (_, deckId, attemptId, cardId, isOk) => {
    try {
      return { success: true, ...studyDeckStore.updateExamAttemptSelfGrade(deckId, attemptId, cardId, isOk) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to update exam attempt.' };
    }
  });

  const createFailed = (err) => ({ success: false, message: err?.message || 'Failed to create study deck.' });
  ipcMain.handle('study:createDeck', (_, payload = {}) => {
    const create = (checked) => ({ success: true, deck: studyDeckStore.createDeck(checked) });
    try {
      const hooks = ctx.addonContent?.gateway;
      if (!hooks?.has('deck') && !hooks?.has('card')) return create(payload);
      return (async () => {
        const deck = await ctx.addonContent.beforeUserSave('deck', payload);
        return create({ ...deck, cards: await checkCards(ctx, Array.isArray(deck.cards) ? deck.cards : []) });
      })().catch(createFailed);
    } catch (err) {
      return createFailed(err);
    }
  });

  const editDeck = (deckId, patch) => {
    try {
      // A note card's text lives in its note: the edit is written there and the card follows.
      if (patch?.action === 'update_card' && ctx.notebookCardSync) {
        const cardId = String(patch.cardId || patch.card?.id || '');
        const current = studyDeckStore.getDeck(deckId)?.cards.find((c) => c.id === cardId);
        if (current?.source?.kind === 'notebook') {
          if (patch.expectedRevision !== undefined && Number(patch.expectedRevision) !== (current.rev || 0)) {
            return { success: false, code: 'REVISION_CONFLICT', message: 'The question changed since it was opened' };
          }
          const result = ctx.notebookCardSync.writeBack({ deckId, cardId, card: patch.card || {} });
          getMainWindow?.()?.webContents?.send('notebook:changed', { kind: /^pg_/.test(current.source.pageId) ? 'page' : 'journal', id: current.source.pageId });
          return { success: true, result };
        }
      }
      const result = studyDeckStore.editDeck(deckId, patch);
      return { success: true, result };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to update study deck.', ...(err?.code === 'REVISION_CONFLICT' ? { code: err.code } : {}) };
    }
  };

  ipcMain.handle('study:editDeck', (_, deckId, patch = {}) => {
    // A rename or change of details is checked like a new deck.
    if (ctx.addonContent && ['rename', 'update_meta'].includes(patch?.action)) {
      const current = studyDeckStore.getDeck(deckId);
      if (current) {
        const meta = { ...current, cards: undefined, examHistory: undefined };
        const wanted = Object.fromEntries(['title', 'courseCode', 'tags', 'priority', 'description'].filter((k) => patch[k] !== undefined).map((k) => [k, patch[k]]));
        return withBeforeSave(ctx, 'deck', { ...meta, ...wanted }, (checked) => editDeck(deckId, { action: patch.action, ...checkedPatch(meta, wanted, checked) }));
      }
    }
    if (ctx.addonContent?.gateway.has('card') && patch?.action === 'update_card' && patch.card) {
      return ctx.addonContent.beforeUserSave('card', { ...patch.card, id: patch.cardId || patch.card.id })
        .then((card) => editDeck(deckId, { ...patch, card }));
    }
    if (ctx.addonContent?.gateway.has('card') && patch?.action === 'add_cards' && Array.isArray(patch.cards)) {
      return checkCards(ctx, patch.cards).then((cards) => editDeck(deckId, { ...patch, cards }));
    }
    return editDeck(deckId, patch);
  });

  ipcMain.handle('study:deleteDecks', (_, deckIds = []) => {
    try {
      const res = studyDeckStore.deleteDecks(deckIds);
      cleanupDeckReferences(ctx, res.deletedIds);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to delete selected decks.' };
    }
  });

  ipcMain.handle('study:mergeDecks', (_, payload = {}) => {
    try {
      const res = studyDeckStore.mergeDecks(payload);
      if (payload?.deleteSources !== false && Array.isArray(payload?.deckIds) && res?.deck?.id) {
        cleanupDeckReferences(ctx, payload.deckIds, res.deck.id);
      }
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to merge selected decks.' };
    }
  });

  ipcMain.handle('study:bulkCards', (_, payload = {}) => {
    try {
      return { success: true, ...studyDeckStore.bulkCardAction(payload) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed bulk card operation.' };
    }
  });

  ipcMain.handle('study:exportDeck', async (_, deckId) => {
    try {
      const payload = studyDeckStore.exportDeck(deckId);
      const safeName = String(payload.title || 'study-deck')
        .replace(/[<>:"/\\|?*]+/g, '_')
        .slice(0, 60);
      const { canceled, filePath } = await dialog.showSaveDialog(getMainWindow(), {
        title: 'Export Study Deck',
        defaultPath: path.join(store.getDefaultDownloadsDir(), `${safeName}.polydeck`),
        filters: [{ name: 'PolyKit Deck', extensions: ['polydeck'] }],
      });
      if (canceled || !filePath) return { success: false, canceled: true };
      fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
      return { success: true, filePath };
    } catch (err) {
      return { success: false, message: err?.message || 'Export failed.' };
    }
  });

  // `openId`: a deck opened from the file manager (src/main/openFiles.js) instead of the Import dialog.
  ipcMain.handle('study:importDeck', async (_, payload) => {
    try {
      let file = '';
      if (payload?.openId) {
        file = getOpenFiles().take(payload.openId, 'deck');
      } else {
        const { canceled, filePaths } = await dialog.showOpenDialog(getMainWindow(), {
          title: 'Import Study Deck',
          properties: ['openFile'],
          filters: [{ name: 'PolyKit Deck', extensions: ['polydeck', 'json'] }],
        });
        if (canceled || !filePaths?.length) return { success: false, canceled: true };
        file = filePaths[0];
      }
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      const deck = contentContext.run({ origin: 'import' }, () => studyDeckStore.importDeck(raw));
      return { success: true, deck };
    } catch (err) {
      return { success: false, message: err?.message || 'Import failed.' };
    }
  });

  ipcMain.handle('study:quizSources', async (_, courseId, force = false) => {
    try {
      const quizzes = await moodleClient.getCourseQuizAttemptsSummary(courseId, Boolean(force));
      return { success: true, quizzes };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to load Moodle quizzes.', quizzes: [] };
    }
  });

  ipcMain.handle('study:pickImage', async () => {
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(getMainWindow(), {
        title: 'Choose Question / Diagram Image',
        properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'] }],
      });
      if (canceled || !filePaths?.length) return { success: false, canceled: true };
      const saved = studyDeckStore.saveMedia({ filePath: filePaths[0] });
      const loaded = studyDeckStore.loadMediaDataUrl(saved.mediaId);
      return {
        success: true,
        mediaId: saved.mediaId,
        filename: saved.filename,
        mime: saved.mime,
        width: saved.width,
        height: saved.height,
        dataUrl: loaded?.dataUrl || '',
      };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to load image file.' };
    }
  });

  ipcMain.handle('study:saveMedia', async (_, payload = {}) => {
    try {
      // Never accept arbitrary local file paths from the renderer (I-3b); use study:pickImage for OS file selection.
      const src = payload && typeof payload === 'object' ? payload : {};
      if (src.filePath) {
        return { success: false, message: 'Direct file paths are not allowed. Use the image picker instead.' };
      }
      const rawBuf = Buffer.isBuffer(src.buffer)
        ? src.buffer
        : src.buffer instanceof Uint8Array
          ? Buffer.from(src.buffer)
          : null;
      const saved = studyDeckStore.saveMedia({
        buffer: rawBuf,
        dataUrl: typeof src.dataUrl === 'string' ? src.dataUrl : '',
        filename: typeof src.filename === 'string' ? src.filename : '',
        mime: typeof src.mime === 'string' ? src.mime : '',
      });
      const loaded = studyDeckStore.loadMediaDataUrl(saved.mediaId);
      return {
        success: true,
        mediaId: saved.mediaId,
        filename: saved.filename,
        mime: saved.mime,
        width: saved.width,
        height: saved.height,
        dataUrl: loaded?.dataUrl || '',
      };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to save image.' };
    }
  });

  ipcMain.handle('study:loadMedia', async (_, mediaId) => {
    try {
      const loaded = studyDeckStore.loadMediaDataUrl(mediaId);
      if (!loaded) return { success: false, message: 'Media not found.' };
      return { success: true, ...loaded };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to read media.' };
    }
  });

  function normalizeImportedZones(dropzones, bgW, bgH) {
    if (!Array.isArray(dropzones) || !(bgW > 0) || !(bgH > 0)) return dropzones;
    const round1 = (n) => Math.round(Math.min(99, Math.max(1, n)) * 10) / 10;
    return dropzones.map((z) => {
      const rawC = String(z?.coords || '');
      if (!rawC.startsWith('px:')) return z;
      const body = rawC.slice(3).trim();
      const shape = String(z?.shape || 'circle').toLowerCase();
      if (body.includes(';')) {
        const parts = body.split(';').map((s) => s.trim()).filter(Boolean);
        if (shape === 'circle' && parts.length === 2) {
          const [cx, cy] = parts[0].split(',').map(Number);
          const r = Number(parts[1]);
          const xp = Number.isFinite(cx) ? round1((cx / bgW) * 100) : z.x;
          const yp = Number.isFinite(cy) ? round1((cy / bgH) * 100) : z.y;
          const rp = Number.isFinite(r) ? Math.round(((r / Math.min(bgW, bgH)) * 100) * 10) / 10 : 8;
          return { ...z, x: xp, y: yp, coords: `${xp},${yp};${rp}` };
        }
        if ((shape === 'rect' || shape === 'rectangle') && parts.length === 2) {
          const [x0, y0] = parts[0].split(',').map(Number);
          const [w0, h0] = parts[1].split(',').map(Number);
          const xp = Number.isFinite(x0) ? round1((x0 / bgW) * 100) : z.x;
          const yp = Number.isFinite(y0) ? round1((y0 / bgH) * 100) : z.y;
          const wp = Number.isFinite(w0) ? round1((w0 / bgW) * 100) : 14;
          const hp = Number.isFinite(h0) ? round1((h0 / bgH) * 100) : 10;
          return { ...z, x: xp, y: yp, coords: `${xp},${yp};${wp},${hp}` };
        }
        const polyPts = parts
          .map((p) => {
            const [px, py] = p.split(',').map(Number);
            return Number.isFinite(px) && Number.isFinite(py) ? [round1((px / bgW) * 100), round1((py / bgH) * 100)] : null;
          })
          .filter(Boolean);
        if (polyPts.length) {
          const avgX = round1(polyPts.reduce((s, p) => s + p[0], 0) / polyPts.length);
          const avgY = round1(polyPts.reduce((s, p) => s + p[1], 0) / polyPts.length);
          return { ...z, x: avgX, y: avgY, coords: polyPts.map((p) => p.join(',')).join(';') };
        }
      } else {
        const nums = body.split(',').map(Number).filter(Number.isFinite);
        if (nums.length >= 2) {
          const xp = round1((nums[0] / bgW) * 100);
          const yp = round1((nums[1] / bgH) * 100);
          const rp = nums[2] ? Math.round(((nums[2] / Math.min(bgW, bgH)) * 100) * 10) / 10 : null;
          return { ...z, x: xp, y: yp, coords: rp ? `${xp},${yp};${rp}` : `${xp},${yp}` };
        }
      }
      return z;
    });
  }

  async function ingestMoodleQuestionImages(q) {
    const out = { ...q };
    const fetchSave = async (url) => {
      if (!url) return null;
      try {
        if (/^data:image\//i.test(url)) {
          return studyDeckStore.saveMedia({ dataUrl: url });
        }
        const img = await moodleClient.fetchImageAsDataUrl(url);
        if (img?.dataUrl) return studyDeckStore.saveMedia({ dataUrl: img.dataUrl, mime: img.mimetype });
      } catch {
        // non-fatal if optional image cannot be fetched
      }
      return null;
    };

    if (out.promptImageUrl) {
      const saved = await fetchSave(out.promptImageUrl);
      if (saved) out.promptImage = saved.mediaId;
      delete out.promptImageUrl;
    }
    if (out.backgroundImageUrl) {
      const saved = await fetchSave(out.backgroundImageUrl);
      if (saved) {
        out.backgroundImage = saved.mediaId;
        if (saved.width) out.backgroundWidth = saved.width;
        if (saved.height) out.backgroundHeight = saved.height;
        if (out.dropzones && saved.width && saved.height) {
          out.dropzones = normalizeImportedZones(out.dropzones, saved.width, saved.height);
        }
      }
      delete out.backgroundImageUrl;
    }
    if (Array.isArray(out.dragItems)) {
      const nextDrag = [];
      for (const item of out.dragItems) {
        const copy = { ...item };
        if (copy.imageUrl) {
          const saved = await fetchSave(copy.imageUrl);
          if (saved) copy.image = saved.mediaId;
          delete copy.imageUrl;
        }
        nextDrag.push(copy);
      }
      out.dragItems = nextDrag;
    }
    return out;
  }

  ipcMain.handle('study:importQuizAttempts', async (_, payload = {}) => {
    try {
      const selections = Array.isArray(payload.selections) ? payload.selections : [];
      if (!selections.length) {
        return { success: false, message: 'Select at least one quiz attempt to import.' };
      }
      const collected = [];
      const errors = [];
      for (const sel of selections) {
        const attemptId = Number(sel?.attemptId || sel);
        if (!Number.isFinite(attemptId) || attemptId <= 0) continue;
        try {
          const review = await moodleClient.getQuizAttemptReview(attemptId, Boolean(payload.force), {
            attemptState: sel?.state || '',
          });
          for (const q of review.questions || []) {
            const hydratedQ = await ingestMoodleQuestionImages(q);
            collected.push({
              ...hydratedQ,
              source: {
                ...(hydratedQ.source || { kind: 'moodle_quiz' }),
                quizId: sel?.quizId || null,
                quizName: sel?.quizName || 'Moodle Quiz',
                attemptId,
                attemptNumber: sel?.attemptNumber || null,
              },
            });
          }
        } catch (err) {
          errors.push(`Attempt #${attemptId}: ${err?.message || 'review restricted by quiz settings'}`);
        }
      }
      if (!collected.length) {
        return {
          success: false,
          message: errors[0] || 'No questions could be extracted from the selected quiz attempts.',
          errors,
        };
      }
      const cfg = store.loadConfig();
      const defaultDedupe = cfg.study?.quiz_import_dedupe !== false;
      const merged = contentContext.run({ origin: 'import' }, () => studyDeckStore.mergeQuizQuestions({
        targetDeckId: payload.targetDeckId || null,
        createNew: Boolean(payload.createNew),
        courseCode: payload.courseCode || 'GENERAL',
        title: payload.title || `${payload.courseCode || 'Course'} Quiz Question Bank`,
        cards: collected,
        dedupe: payload.dedupe !== undefined ? Boolean(payload.dedupe) : defaultDedupe,
      }));
      return {
        success: true,
        deck: merged.deck,
        added: merged.added,
        updated: merged.updated || 0,
        skippedDuplicates: merged.skippedDuplicates || 0,
        total: merged.total,
        extracted: collected.length,
        errors,
      };
    } catch (err) {
      return { success: false, message: err?.message || 'Quiz import failed.' };
    }
  });
}

module.exports = { register };
