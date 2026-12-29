'use strict';

// Linked course materials of a page or journal day. The renderer names an entry by its key; the file
// always comes from the stored list, and every path is confined before it is opened or served.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createFileConfinement } = require('../../fileConfinement');
const noteMaterials = require('../../../shared/noteMaterials');
const sourceDocs = require('../../../shared/sourceDocs');
const { check, reply, createNotify } = require('./common');

const ATTACH_EXTS = [...sourceDocs.DOCUMENT_EXTS, 'png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];
const MAX_ATTACH = 20;
const MAX_ATTACH_BYTES = 50 * 1024 * 1024;

const targetOf = (value) => {
  if (value && value.date !== undefined) return { date: check.date(value.date) };
  return { pageId: check.id(value?.pageId, 'pageId') };
};
const idOf = (target) => target.pageId || target.date;

/** Where each linked material is on this computer. */
function createMaterialFiles(ctx) {
  const { app, dialog, shell, getMainWindow, notebookStore, offlineVault, downloadManager, addonHost } = ctx;
  const confinement = createFileConfinement(ctx);

  /** The local file of an entry, downloading a course file that is not on this computer yet. */
  async function localFile(entry) {
    if (entry.kind === 'attachment') {
      const file = notebookStore.attachmentPath(entry.ref.slice('assets/'.length));
      if (!file) throw new Error('This file is no longer in your notes folder.');
      return file;
    }
    const registry = addonHost?.fileSources;
    const source = registry?.get?.(entry.provider) || null;
    if (!source) throw new Error(`No file provider registered for "${entry.provider}".`);
    // Credentials are attached only when the link matches the provider's allowed origin (I-5).
    if (!registry.sameAllowedOrigin(source, entry.fileurl)) {
      throw new Error(`This link is not on your connected ${source.label} site.`);
    }
    const request = { fileurl: entry.fileurl, filename: entry.name, courseId: entry.courseId || null, timemodified: entry.timemodified || 0 };
    const hit = offlineVault.findLocalFile(request);
    if (hit && confinement.isPathInsideAllowedRoots(hit.localPath)) return hit.localPath;
    // A vault file that could not be moved with its folder is outside PolyKit's folders now: fetch it again.
    return (await downloadManager.fetchToCache(source, { ...request, bypassCache: Boolean(hit) })).localPath;
  }

  /** A copy under its real name, so another app never edits the content-addressed original. */
  function namedCopy(source, name) {
    const ext = path.extname(source);
    const base = path.basename(name, path.extname(name)).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 100) || 'document';
    const dir = path.join(app.getPath('userData'), 'preview_cache', crypto.createHash('sha1').update(source).digest('hex').slice(0, 12));
    fs.mkdirSync(dir, { recursive: true });
    const copy = path.join(dir, `${base}${ext}`);
    if (!fs.existsSync(copy)) fs.copyFileSync(source, copy);
    return copy;
  }

  /** Opens an entry in its default app (`mode` 'external'), or says where it is so the page can show it. */
  async function openEntry(entry, mode) {
    let file = await localFile(entry);
    if (!confinement.isPathInsideAllowedRoots(file)) throw new Error('Access denied: file is outside PolyKit folders.');
    if (entry.kind === 'attachment') file = namedCopy(file, entry.name);
    if (mode === 'external') {
      if (noteMaterials.isRunnable(file)) shell.showItemInFolder(file);
      else {
        const problem = await shell.openPath(file);
        if (problem) throw new Error(problem);
      }
      return { success: true };
    }
    return {
      success: true,
      localPath: file,
      previewUrl: confinement.toAssetUrl(file),
      filename: entry.name,
      ext: path.extname(file).toLowerCase(),
      mimetype: entry.mimetype || '',
      size: fs.statSync(file).size,
    };
  }

  const attachOne = (name, buffer) => ({ kind: 'attachment', ref: notebookStore.attachFile({ buffer, filename: name }).ref, name });

  /** Copies of the files the person picks, as entries, or null when they picked none. */
  async function pickFiles(title) {
    const { canceled, filePaths } = await dialog.showOpenDialog(getMainWindow(), {
      title,
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Documents and images', extensions: ATTACH_EXTS }],
    });
    if (canceled || !filePaths?.length) return null;
    return filePaths.slice(0, MAX_ATTACH).map((filePath) => {
      if (fs.statSync(filePath).size > MAX_ATTACH_BYTES) throw new Error(`"${path.basename(filePath)}" is larger than 50 MB.`);
      return attachOne(path.basename(filePath), fs.readFileSync(filePath));
    });
  }

  /** Copies of files dropped on the page, which sends their bytes and never a path. */
  function keepFiles(files) {
    if (!Array.isArray(files) || !files.length || files.length > MAX_ATTACH) throw new Error('Invalid files');
    return files.map((file) => {
      const name = path.basename(check.text(file?.name, 'name', 255));
      if (!(file.bytes instanceof Uint8Array) || !file.bytes.length) throw new Error(`"${name}" is empty.`);
      if (file.bytes.length > MAX_ATTACH_BYTES) throw new Error(`"${name}" is larger than 50 MB.`);
      return attachOne(name, Buffer.from(file.bytes));
    });
  }

  return { localFile, openEntry, pickFiles, keepFiles };
}

function register(ctx) {
  const { ipcMain, notebookStore, addonHost } = ctx;
  const { openEntry, pickFiles, keepFiles } = createMaterialFiles(ctx);
  const notify = createNotify(ctx);

  const describe = (list) => list.map((m) => ({ ...m, key: noteMaterials.keyOf(m), previewable: noteMaterials.canPreview(m), readable: sourceDocs.isDocument(m.kind === 'attachment' ? m.ref : m.name) || /^application\/pdf/.test(m.mimetype || '') }));
  const changed = (target, list) => {
    notify({ kind: 'materials', id: idOf(target) });
    return { materials: describe(list) };
  };

  // The course files of every connected LMS, from the same file sources the Offline Vault reads.
  const connectedSources = () => {
    const registry = addonHost?.fileSources;
    return (registry?.list?.() || []).map(({ id }) => registry.get(id)).filter((source) => source?.isAuthenticated?.());
  };

  ipcMain.handle('notebook:courses', async () => {
    const sources = connectedSources();
    if (!sources.length) return { success: false, message: 'Connect a course addon to link course files.' };
    const results = await Promise.allSettled(sources.map(async (source) => ((await source.listCourses(false)) || []).map((c) => ({
      provider: source.id,
      providerLabel: source.label,
      id: String(c.id),
      name: String(c.shortname || c.course_code || c.fullname || c.name || `Course ${c.id}`),
      active: c.is_active !== false,
    }))));
    const courses = results.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).sort((a, b) => Number(b.active) - Number(a.active));
    if (courses.length) return { success: true, courses };
    const failed = results.find((r) => r.status === 'rejected');
    return { success: false, message: failed?.reason?.message || 'Your course site has no courses for you.' };
  });

  ipcMain.handle('notebook:courseFiles', async (_event, payload) => {
    try {
      const source = connectedSources().find((s) => s.id === payload?.provider);
      if (!source) throw new Error('That course site is no longer connected.');
      const courseId = check.text(payload?.courseId, 'courseId', 80);
      const sections = (await source.listCourseFiles(courseId, false)) || [];
      const files = sections.flatMap((section) => (section.modules || []).flatMap((mod) => (mod.files || [])
        .filter((f) => f.fileurl && f.type !== 'url')
        .map((f) => ({
          kind: 'remote', provider: source.id, courseId, section: section.name || '', name: f.filename || 'file',
          fileurl: f.fileurl, mimetype: f.mimetype, size: f.filesize, timemodified: f.timemodified,
        }))));
      return { success: true, files };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('notebook:materials', reply(({ target }) => ({ materials: describe(notebookStore.materials(targetOf(target))) })));

  ipcMain.handle('notebook:linkMaterial', reply(({ target, add, remove }) => {
    const where = targetOf(target);
    if (remove !== undefined) return changed(where, notebookStore.removeMaterial(where, check.text(remove, 'remove', 2100)));
    if (!Array.isArray(add) || !add.length || add.length > noteMaterials.MAX_MATERIALS) throw new Error('Invalid add');
    if (add.some((m) => m?.kind !== 'remote')) throw new Error('Only remote course files are linked this way');
    return changed(where, notebookStore.addMaterials(where, add));
  }));

  ipcMain.handle('notebook:attachMaterial', async (_event, payload) => {
    try {
      const where = targetOf(payload?.target);
      const entries = await pickFiles('Attach course materials');
      if (!entries) return { success: false, canceled: true };
      return { success: true, added: entries.map(noteMaterials.keyOf), ...changed(where, notebookStore.addMaterials(where, entries)) };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  // Files dropped on a note. The page sends their bytes, never a path.
  ipcMain.handle('notebook:attachFiles', reply(({ target, files }) => {
    const where = targetOf(target);
    const entries = keepFiles(files);
    return { added: entries.map(noteMaterials.keyOf), ...changed(where, notebookStore.addMaterials(where, entries)) };
  }));

  ipcMain.handle('notebook:openMaterial', async (_event, payload) => {
    try {
      const where = targetOf(payload?.target);
      const entry = notebookStore.materials(where).find((m) => noteMaterials.keyOf(m) === payload?.key);
      if (!entry) throw new Error('That material is no longer linked.');
      return await openEntry(entry, payload.mode);
    } catch (err) {
      return { success: false, message: err.message };
    }
  });
}

module.exports = { register, createMaterialFiles };
