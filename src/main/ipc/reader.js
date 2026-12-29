'use strict';

// The document reader: opens a linked document as a PDF and keeps its highlights (services/notes/sources.js).
// The page never sends a path. It names a source, an entry of a note's materials, a file linked to a task, or a course file whose link the
// file source of that addon accepts; the file itself always comes from the notes folder, the vault or the download cache.
const fs = require('fs');
const path = require('path');
const { createFileConfinement } = require('../fileConfinement');
const { createDocumentPdf } = require('../documentPdf');
const { createMaterialFiles } = require('./notebook/materials');
const { check, reply, createNotify } = require('./notebook/common');
const { registerReaderTools } = require('./readerTools');
const noteMaterials = require('../../shared/noteMaterials');
const sourceDocs = require('../../shared/sourceDocs');
const Plan = require('../../shared/taskPlan');

const MAX_PDF_BYTES = 200 * 1024 * 1024;

const targetOf = (value) => (value?.date !== undefined ? { date: check.date(value.date) } : { pageId: check.id(value?.pageId, 'pageId') });
const sourceIdOf = (value) => (sourceDocs.SOURCE_ID_RE.test(String(value)) ? String(value) : (() => { throw new Error('Invalid sourceId'); })());

/** The type a file really is: its bytes for PDF and old Office files saved under a new name, else its extension. */
function typeOf(file, name, mimetype) {
  const fd = fs.openSync(file, 'r');
  const head = Buffer.alloc(1024);
  try {
    fs.readSync(fd, head, 0, head.length, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (head.includes('%PDF-')) return 'pdf';
  const named = sourceDocs.extensionOf(name) || sourceDocs.extensionOf(file);
  if (sourceDocs.DOCUMENT_EXTS.includes(named) && named !== 'pdf') return named;
  if (/presentationml/.test(mimetype || '')) return 'pptx';
  if (/wordprocessingml/.test(mimetype || '')) return 'docx';
  return named;
}

function register(ctx) {
  const { app, ipcMain, shell, notebookStore, BrowserWindow, log } = ctx;
  const { localFile } = createMaterialFiles(ctx);
  const confinement = createFileConfinement(ctx);
  const notify = createNotify(ctx);
  const converter = ctx.documentPdf || createDocumentPdf({
    BrowserWindow,
    cacheDir: () => path.join(app.getPath('userData'), 'preview_cache', 'pdf'),
    log,
  });
  // source id -> the PDF the reader is showing, so a first highlight keeps exactly that one.
  const shown = new Map();

  const answer = (fn) => async (_event, payload) => {
    try {
      return { success: true, ...(await fn(payload && typeof payload === 'object' ? payload : {})) };
    } catch (err) {
      return { success: false, message: err?.message || 'This document could not be opened.' };
    }
  };
  const changed = (source) => {
    notify({ kind: 'source', id: source.id });
    return { source };
  };

  /** The material a request names. */
  function materialOf({ sourceId, task, target, key, material }) {
    if (sourceId !== undefined) {
      const source = notebookStore.readSource(sourceIdOf(sourceId));
      if (!source) throw new Error('This document is not on this computer. Open it once from its course or note, and its citations work again.');
      return source.material;
    }
    if (task !== undefined) {
      const entry = Plan.links(ctx.todoStore.listTodos().find((t) => t.id === task)?.links).find((l) => Plan.linkKey(l) === key);
      if (!entry || !['attachment', 'remote'].includes(entry.kind)) throw new Error('That file is no longer linked.');
      return entry;
    }
    if (key !== undefined) {
      const entry = notebookStore.materials(targetOf(target)).find((m) => noteMaterials.keyOf(m) === key);
      if (!entry) throw new Error('That material is no longer linked.');
      return entry;
    }
    // The provider's own spelling of the link, so a file is one document however it was reached.
    const source = ctx.addonHost?.fileSources?.get?.(material?.provider);
    const fileurl = source?.normalizeUrl?.(material.fileurl) || material?.fileurl;
    return noteMaterials.normalize({ ...material, kind: 'remote', fileurl });
  }

  async function originalFile(material) {
    const file = await localFile(material);
    if (!confinement.isPathInsideAllowedRoots(file)) throw new Error('Access denied: file is outside PolyKit folders.');
    return file;
  }

  /** The PDF to read, the kept copy first: a changed course file would move every highlight. */
  async function pdfOf(material, source, latest) {
    const kept = source?.file && notebookStore.sourceFilePath(source.file);
    const newer = Boolean(kept && material.timemodified && material.timemodified > (source.material.timemodified || 0));
    if (kept && !(newer && (latest || !source.highlights.length))) return { pdf: kept, file: source.file, outdated: newer };
    const original = await originalFile(material);
    const ext = typeOf(original, material.name, material.mimetype);
    if (ext === 'pdf') return { pdf: original, file: null };
    if (!sourceDocs.DOCUMENT_EXTS.includes(ext)) throw new Error('PolyKit reads PDF, Word, PowerPoint, OpenDocument and text files.');
    return { pdf: await converter.toPdf(original, ext), file: null, converted: true };
  }

  /** The PDF the reader shows for a document: { bytes, file }, with `file` its kept copy. */
  async function bytesOf(id) {
    const source = notebookStore.readSource(id);
    if (!source) throw new Error('This document is not on this computer.');
    const pdf = shown.get(id) && fs.existsSync(shown.get(id)) && !source.file ? shown.get(id) : (await pdfOf(source.material, source)).pdf;
    return { bytes: await fs.promises.readFile(pdf), file: source.file };
  }
  registerReaderTools(ctx, { answer, sourceIdOf, bytesOf, changed });

  ipcMain.handle('reader:open', answer(async (request) => {
    const material = materialOf(request);
    const before = notebookStore.readSource(notebookStore.sourceIdOf(material));
    const { pdf, file, converted = false, outdated = false } = await pdfOf(material, before, request.latest === true);
    if (fs.statSync(pdf).size > MAX_PDF_BYTES) throw new Error('This document is too large to read here (200 MB at most).');
    const data = await fs.promises.readFile(pdf);
    const patch = outdated ? {} : { material: { ...material, name: before?.name || material.name } };
    if (!file) patch.file = converted || (before?.highlights.length && material.kind === 'remote') ? notebookStore.keepSourceFile(data) : null;
    const source = notebookStore.ensureSource(material, patch);
    shown.set(source.id, pdf);
    return { source, outdated, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
  }));

  ipcMain.handle('reader:source', reply(({ sourceId }) => {
    const source = notebookStore.readSource(sourceIdOf(sourceId));
    if (!source) throw new Error('This document is not on this computer.');
    return { source, citations: notebookStore.sourceCitations(source.id) };
  }));

  ipcMain.handle('reader:recent', reply(() => ({
    sources: notebookStore.listSources().slice(0, 50).map(({ id, name, page, pages, highlights, openedAt }) => ({ id, name, page, pages, openedAt, highlights: highlights.length })),
  })));

  ipcMain.handle('reader:position', reply(({ sourceId, page, pages }) => {
    notebookStore.setSourcePosition(sourceIdOf(sourceId), { page, pages });
    return {};
  }));

  ipcMain.handle('reader:saveHighlight', reply(({ sourceId, highlight }) => {
    const id = sourceIdOf(sourceId);
    const before = notebookStore.readSource(id);
    if (!before) throw new Error('Open the document again to highlight it.');
    // A course file can change or disappear; the notes' own attachments cannot.
    if (!before.file && before.material.kind === 'remote' && shown.has(id)) {
      notebookStore.setSourceFile(id, notebookStore.keepSourceFile(fs.readFileSync(shown.get(id))));
    }
    return changed(notebookStore.saveHighlight(id, highlight));
  }));

  ipcMain.handle('reader:removeHighlight', reply(({ sourceId, highlightId }) =>
    changed(notebookStore.removeHighlight(sourceIdOf(sourceId), check.text(highlightId, 'highlightId', 20)))));

  // Citing a document links it to the note, so it is listed there and travels with it.
  ipcMain.handle('reader:link', reply(({ sourceId, target }) => {
    const source = notebookStore.readSource(sourceIdOf(sourceId));
    if (!source) throw new Error('This document is not on this computer.');
    const where = targetOf(target);
    notebookStore.addMaterials(where, [source.material]);
    notify({ kind: 'materials', id: where.pageId || where.date });
    return {};
  }));

  /** Opens the original in the app this computer uses for it. */
  ipcMain.handle('reader:external', answer(async ({ sourceId }) => {
    const source = notebookStore.readSource(sourceIdOf(sourceId));
    if (!source) throw new Error('This document is not on this computer.');
    const file = await originalFile(source.material);
    if (noteMaterials.isRunnable(file)) throw new Error('PolyKit does not run programs.');
    const problem = await shell.openPath(file);
    if (problem) throw new Error(problem);
    return {};
  }));
}

module.exports = { register, typeOf };
