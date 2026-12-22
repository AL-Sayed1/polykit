'use strict';

// What the document reader does with files: opening one the person picks, reading the text of scanned pages, and
// saving a copy that carries the highlights. The page draws a scanned page and sends the picture; everything else happens here, offline.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const ocr = require('../../services/ocr');
const { withoutOwnText } = require('../../services/ocr/layout');
const sourceDocs = require('../../shared/sourceDocs');
const { check } = require('./notebook/common');

const MAX_PICTURE_BYTES = 60 * 1024 * 1024;
const MAX_OPEN_BYTES = 50 * 1024 * 1024; // what the notes folder keeps
const MAX_PAGES = 3000;
const MAX_OWN = 5000;
const IDLE_MS = 5 * 60 * 1000; // a job whose window went away gives its memory back

function registerReaderTools(ctx, { answer, sourceIdOf, bytesOf, changed }) {
  const { ipcMain, dialog, getMainWindow, notebookStore } = ctx;
  // Loaded on first use: most sessions never need the PDF writer.
  const pdfEdit = () => require('../../services/pdfEdit');
  const createRecognizer = ctx.createRecognizer || ocr.createRecognizer;
  const jobs = new Map();

  function end(id) {
    const job = jobs.get(id);
    if (!job) return;
    jobs.delete(id);
    clearTimeout(job.idle);
    job.recognizer.close();
  }
  function jobOf(id) {
    const job = jobs.get(String(id));
    if (!job) throw new Error('Text recognition was stopped.');
    clearTimeout(job.idle);
    job.idle = setTimeout(() => end(String(id)), IDLE_MS);
    job.idle.unref?.();
    return job;
  }

  ipcMain.handle('reader:ocrStart', answer(async ({ sourceId, languages }) => {
    const id = sourceIdOf(sourceId);
    if ([...jobs.values()].some((job) => job.sourceId === id)) throw new Error('The text of this document is already being read.');
    const chosen = ocr.checkLanguages(languages);
    const { bytes } = await bytesOf(id);
    // Kept from now on, so that the text is added to exactly the pages it was read from.
    const file = notebookStore.keepSourceFile(bytes);
    notebookStore.setSourceFile(id, file);
    const job = crypto.randomBytes(8).toString('hex');
    jobs.set(job, { sourceId: id, bytes, file, pages: new Map(), recognizer: createRecognizer({ languages: chosen }) });
    const { recognizer } = jobOf(job);
    return { job, threads: recognizer.threads, data: new Uint8Array(bytes) };
  }));

  ipcMain.handle('reader:ocrPage', answer(async ({ job: id, page, image, dpi, toPicture, own }) => {
    const job = jobOf(id);
    if (!Number.isInteger(page) || page < 1 || page > MAX_PAGES) throw new Error('Invalid page');
    if (!(image instanceof Uint8Array) || !image.length || image.length > MAX_PICTURE_BYTES) throw new Error('Invalid image');
    if (!Array.isArray(toPicture) || toPicture.length !== 6 || !toPicture.every(Number.isFinite)) throw new Error('Invalid toPicture');
    const read = await job.recognizer.recognize(image, { dpi: Math.min(600, Math.max(70, Number(dpi) || 300)) });
    const lines = withoutOwnText(read, Array.isArray(own) ? own.slice(0, MAX_OWN) : []);
    job.pages.set(page, { page, lines, toPicture });
    return { words: lines.reduce((sum, line) => sum + line.words.length, 0) };
  }));

  ipcMain.handle('reader:ocrFinish', answer(async ({ job: id }) => {
    const job = jobOf(id);
    try {
      const source = notebookStore.readSource(job.sourceId);
      if (!source) throw new Error('This document is no longer in your notes.');
      if (source.file !== job.file) throw new Error('This document changed while its text was being read. Try again.');
      const words = [...job.pages.values()].reduce((sum, p) => sum + p.lines.reduce((n, line) => n + line.words.length, 0), 0);
      if (!words) return { words, source };
      const bytes = await pdfEdit().addTextLayer(job.bytes, [...job.pages.values()]);
      return { words, ...changed(notebookStore.replaceSourceFile(job.sourceId, bytes)) };
    } finally {
      end(String(id));
    }
  }));

  ipcMain.handle('reader:ocrCancel', answer(async ({ job }) => {
    end(String(job));
    return {};
  }));

  /** Opens any document on this computer. The notes keep a copy, so its highlights and citations stay when it moves. */
  ipcMain.handle('reader:pick', answer(async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog(getMainWindow(), {
      title: 'Open a document',
      properties: ['openFile'],
      filters: [{ name: 'PDF and other documents', extensions: sourceDocs.DOCUMENT_EXTS }],
    });
    if (canceled || !filePaths?.length) return { canceled: true };
    const name = path.basename(filePaths[0]);
    if (!sourceDocs.isDocument(name)) throw new Error('PolyKit reads PDF, Word, PowerPoint, OpenDocument and text files.');
    if ((await fs.promises.stat(filePaths[0])).size > MAX_OPEN_BYTES) throw new Error(`"${name}" is larger than 50 MB.`);
    const { ref } = notebookStore.attachFile({ buffer: await fs.promises.readFile(filePaths[0]), filename: name });
    return { sourceId: notebookStore.ensureSource({ kind: 'attachment', ref, name }).id, name };
  }));

  /** Saves the PDF with the person's highlights and notes as ordinary annotations, wherever they choose. */
  ipcMain.handle('reader:saveCopy', answer(async ({ sourceId }) => {
    const id = sourceIdOf(sourceId);
    const { name, highlights } = notebookStore.readSource(id) || {};
    if (!name) throw new Error('This document is not on this computer.');
    const { bytes } = await bytesOf(id);
    const safe = check.text(name, 'name', 300).replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[\\/:*?"<>|\s]+/g, ' ').trim() || 'Document';
    const { canceled, filePath } = await dialog.showSaveDialog(getMainWindow(), {
      title: 'Save a copy',
      defaultPath: `${safe}${highlights.length ? ' (annotated)' : ''}.pdf`,
      filters: [{ name: 'PDF document', extensions: ['pdf'] }],
    });
    if (canceled || !filePath) return { canceled: true };
    await fs.promises.writeFile(filePath, highlights.length ? await pdfEdit().addAnnotations(bytes, highlights) : bytes);
    return { filename: path.basename(filePath) };
  }));
}

module.exports = { registerReaderTools };
