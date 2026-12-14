'use strict';

const { check, reply, createNotify } = require('./common');

function register(ctx) {
  const { ipcMain, notebookStore, notebookCardSync, studyDeckStore } = ctx;
  const notify = createNotify(ctx);
  const changed = (id, sync) => notify({ kind: 'tree', id }, sync);

  ipcMain.handle('notebook:getTree', reply(({ includeTrashed }) => notebookStore.getTree({ includeTrashed: Boolean(includeTrashed) })));

  ipcMain.handle('notebook:createNode', reply(({ kind, parentId, title, courseCode, markdown }) => {
    const node = notebookStore.createNode({
      kind: kind === 'notebook' ? 'notebook' : 'page',
      parentId: check.optionalId(parentId, 'parentId'),
      title: check.optionalText(title, 'title', 200),
      courseCode: check.optionalText(courseCode, 'courseCode', 40) || null,
      markdown: markdown === undefined ? '' : check.markdown(markdown),
    });
    const sync = node.kind === 'page' && markdown ? notebookCardSync.sync(node.id) : null;
    changed(node.id, sync);
    return { node };
  }));

  ipcMain.handle('notebook:renameNode', reply(({ id, title, courseCode }) => {
    const payload = { id: check.id(id) };
    if (title !== undefined) payload.title = check.text(title, 'title', 200);
    if (courseCode !== undefined) payload.courseCode = check.optionalText(courseCode, 'courseCode', 40) || null;
    const node = notebookStore.renameNode(payload);
    const renamedDeck = node.kind === 'notebook' ? notebookCardSync.renameNotebook(node.id) : null;
    changed(node.id, renamedDeck ? { updated: 1 } : null);
    return { node };
  }));

  ipcMain.handle('notebook:moveNode', reply(({ id, parentId, beforeId, afterId }) => {
    const before = notebookStore.context({ id: check.id(id) }).node.parentId;
    const node = notebookStore.moveNode({
      id,
      parentId: check.optionalId(parentId, 'parentId'),
      beforeId: check.optionalId(beforeId, 'beforeId'),
      afterId: check.optionalId(afterId, 'afterId'),
    });
    // Cards follow their note into another notebook's deck.
    const sync = node.parentId !== before ? notebookCardSync.syncSubtree(id) : null;
    changed(id, sync);
    return { node };
  }));

  ipcMain.handle('notebook:trashNode', reply(({ id }) => {
    const targetId = check.id(id);
    const pageIds = notebookStore.context({ id: targetId }).pageIds;
    const result = notebookStore.trashNode({ id: targetId });
    const sync = notebookCardSync.archiveSubtree(targetId, pageIds);
    changed(targetId, sync);
    return result;
  }));

  ipcMain.handle('notebook:restoreNode', reply(({ id }) => {
    const node = notebookStore.restoreNode({ id: check.id(id) });
    changed(id, notebookCardSync.syncSubtree(id));
    return { node };
  }));

  /** The files are gone, so their archived cards go too. */
  const destroyed = (id, { purged, pageIds }) => {
    studyDeckStore.dropArchivedNotebookCards(pageIds);
    changed(id);
    return { purged };
  };

  ipcMain.handle('notebook:deleteForever', reply(({ id }) => destroyed(id, notebookStore.deleteForever({ id: check.id(id) }))));

  ipcMain.handle('notebook:emptyTrash', reply(() => destroyed(null, notebookStore.emptyTrash())));
}

module.exports = { register };
