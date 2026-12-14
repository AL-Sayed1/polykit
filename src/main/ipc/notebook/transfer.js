'use strict';

// Sending blocks to a page, promoting a journal section and resolving `![[Page]]`.
const { check, reply, createNotify } = require('./common');

const SHAPE = "expected { from: { kind: 'page'|'journal', id }, start, end, expected, toPageId, mode: 'move'|'copy', breadcrumb? }";
const lineNumber = (value) => (Number.isInteger(value) && value > 0 ? value : null);

function transferArgs({ from, start, end, expected, toPageId, mode, breadcrumb }) {
  const refuse = (field) => {
    throw new Error(`Invalid ${field}: ${SHAPE}`);
  };
  if (!from || !['page', 'journal'].includes(from.kind)) refuse('from');
  if (!lineNumber(start) || !lineNumber(end) || start > end) refuse('start/end');
  if (!['move', 'copy'].includes(mode)) refuse('mode');
  if (breadcrumb !== undefined && typeof breadcrumb !== 'boolean') refuse('breadcrumb');
  return {
    from: { kind: from.kind, id: from.kind === 'journal' ? check.date(from.id, 'from.id') : check.id(from.id, 'from.id') },
    start,
    end,
    expected: check.markdown(expected),
    toPageId: check.id(toPageId, 'toPageId'),
    mode,
    breadcrumb: breadcrumb !== false,
  };
}

function register(ctx) {
  const { ipcMain, notebookStore, notebookCardSync } = ctx;
  const notify = createNotify(ctx);

  function sent(source, page, questions) {
    const sync = notebookCardSync.afterTransfer(source.id, page.id, questions);
    notify({ kind: source.kind, id: source.id }, sync);
    notify({ kind: 'page', id: page.id });
    return { page };
  }

  ipcMain.handle('notebook:transferBlocks', reply((payload) => {
    const args = transferArgs(payload);
    const { page, questions } = notebookStore.transferBlocks(args);
    return sent(args.from, page, questions);
  }));

  ipcMain.handle('notebook:promoteSection', reply(({ date, line, pageId }) => {
    if (!lineNumber(line)) throw new Error('Invalid line: expected { date, line, pageId }');
    const day = check.date(date);
    const { page } = notebookStore.promoteSection({ date: day, line, pageId: check.id(pageId, 'pageId') });
    return sent({ kind: 'journal', id: day }, page, []);
  }));

  /** The page a `[[title]]` names, with its text, or `page: null`. */
  ipcMain.handle('notebook:resolvePage', reply(({ title }) => {
    const hit = notebookStore.findPage(check.text(title, 'title', 200));
    return { page: hit ? notebookStore.readPage({ id: hit.id }) : null };
  }));
}

module.exports = { register };
