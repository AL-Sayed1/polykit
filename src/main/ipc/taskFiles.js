'use strict';

// Files linked to a task. They are kept like the files of a note (copies in notes/assets, or a course's own file), so the
// same checks hold: the page names an entry of a stored task, never a path.
const { createMaterialFiles } = require('./notebook/materials');
const Plan = require('../../shared/taskPlan');
const noteMaterials = require('../../shared/noteMaterials');
const sourceDocs = require('../../shared/sourceDocs');

function register(ctx) {
  const { ipcMain, todoStore } = ctx;
  const { openEntry, pickFiles, keepFiles } = createMaterialFiles(ctx);
  const reply = (fn) => async (_event, payload = {}) => {
    try {
      return { success: true, ...(await fn(payload || {})) };
    } catch (err) {
      return { success: false, message: err.message };
    }
  };

  /** Copies of files the person picks (or dropped: `files`, with their bytes), as links for a task. Nothing is linked yet. */
  ipcMain.handle('tasks:addFiles', reply(async ({ files }) => {
    const links = files ? keepFiles(files) : await pickFiles('Link files to this task');
    return links ? { links } : { success: false, canceled: true };
  }));

  /** Opens a file linked to a task: mode 'external' in its default app, 'show' to look at it in PolyKit. */
  ipcMain.handle('tasks:openFile', reply(async ({ id, key, mode }) => {
    const task = todoStore.listTodos().find((t) => t.id === id);
    const entry = Plan.links(task?.links).find((l) => Plan.linkKey(l) === key);
    if (!entry || !['attachment', 'remote'].includes(entry.kind)) throw new Error('That file is no longer linked.');
    const picture = noteMaterials.canPreview(entry) && !sourceDocs.isDocument(entry.kind === 'attachment' ? entry.ref : entry.name);
    return { picture, ...(await openEntry(entry, mode === 'show' && picture ? 'show' : 'external')) };
  }));
}

module.exports = { register };
