'use strict';

const fs = require('fs');
const path = require('path');
const { createFileConfinement } = require('../../fileConfinement');
const { check, reply, createNotify } = require('./common');
const { withBeforeSave } = require('../../addonContent');

const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'];
const ATTACH_EXTS = [...IMAGE_EXTS, 'pdf', 'pptx', 'docx'];
// Pasted or dropped pictures arrive as bytes; SVG is left to the file picker.
const PASTE_MIMES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const READ_MIMES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const MAX_PASTE_BYTES = 10 * 1024 * 1024;

function register(ctx) {
  const { ipcMain, dialog, notebookStore, notebookCardSync, getMainWindow } = ctx;
  const confinement = createFileConfinement(ctx);
  const notify = createNotify(ctx);

  const urlFor = (attachmentId) => {
    const file = notebookStore.attachmentPath(attachmentId);
    return file ? confinement.toAssetUrl(file) : null;
  };

  ipcMain.handle('notebook:readPage', reply(({ id }) => ({ page: notebookStore.readPage({ id: check.id(id) }) })));

  const writePage = reply(({ id, markdown, expectedRevision, activeLine }) => {
    const result = notebookCardSync.save({
      pageId: check.id(id),
      markdown: check.markdown(markdown),
      expectedRevision: check.revision(expectedRevision),
      activeLine: check.line(activeLine),
    });
    if (result.saved) notify({ kind: 'page', id, revision: result.revision }, result.sync);
    return result;
  });
  // Text saved from the editor is checked, never changed: the person is typing in it.
  ipcMain.handle('notebook:writePage', (event, payload) =>
    withBeforeSave(ctx, 'page', { id: payload?.id, markdown: payload?.markdown }, () => writePage(event, payload), { transform: false }));

  ipcMain.handle('notebook:search', reply(({ query, limit }) => ({
    results: notebookStore.search(check.text(query, 'query', 200), { limit: Number(limit) || 50 }),
  })));

  ipcMain.handle('notebook:assetUrl', reply(({ attachmentId }) => {
    const url = urlFor(check.text(attachmentId, 'attachmentId', 80));
    if (!url) throw new Error('Attachment not found');
    return { url };
  }));

  // The bytes of a picture in the notes, for cropping: the page may show it but not read it.
  ipcMain.handle('notebook:readAsset', reply(({ attachmentId }) => {
    const file = notebookStore.attachmentPath(check.text(attachmentId, 'attachmentId', 80));
    const mime = file && READ_MIMES[path.extname(file).toLowerCase()];
    if (!mime) throw new Error('This picture is not in your notes.');
    return { mime, bytes: new Uint8Array(fs.readFileSync(file)) };
  }));

  // The whole picture a cropped one was cut from, and the part that was kept, so the crop can be changed.
  ipcMain.handle('notebook:cropSource', reply(({ attachmentId }) => {
    const crop = notebookStore.cropOf(check.text(attachmentId, 'attachmentId', 80));
    return { source: crop && { attachmentId: crop.from, rect: crop.rect, url: urlFor(crop.from) } };
  }));

  ipcMain.handle('notebook:attachData', reply(({ name, mime, bytes, crop }) => {
    if (!PASTE_MIMES.includes(mime)) throw new Error('Only PNG, JPEG, GIF and WebP images can be pasted');
    if (!(bytes instanceof Uint8Array) || !bytes.length) throw new Error('Invalid bytes');
    if (bytes.length > MAX_PASTE_BYTES) throw new Error('Image exceeds 10 MB limit.');
    const saved = notebookStore.attach({ buffer: Buffer.from(bytes), mime, filename: check.optionalText(name, 'name', 200) || '' });
    if (crop) notebookStore.saveCrop(saved.attachmentId, { from: check.text(crop.from, 'crop.from', 80), rect: crop.rect });
    return { attachmentId: saved.attachmentId, ref: saved.ref, url: urlFor(saved.attachmentId) };
  }));

  ipcMain.handle('notebook:attach', async (_event, options) => {
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(getMainWindow(), {
        title: options?.imagesOnly ? 'Insert a picture' : 'Attach a file',
        properties: ['openFile'],
        filters: [options?.imagesOnly ? { name: 'Images', extensions: IMAGE_EXTS } : { name: 'Images and documents', extensions: ATTACH_EXTS }],
      });
      if (canceled || !filePaths?.length) return { success: false, canceled: true };
      const saved = notebookStore.attach({ filePath: filePaths[0] });
      return { success: true, attachmentId: saved.attachmentId, ref: saved.ref, url: urlFor(saved.attachmentId) };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });
}

module.exports = { register };
