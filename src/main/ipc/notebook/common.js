'use strict';

// Shared argument checks, reply shape and change pushes for the notebook:* channels.
const ID_RE = /^(nb|pg)_[a-f0-9]{16}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_MARKDOWN = 2 * 1024 * 1024;

const bad = (name) => {
  throw new Error(`Invalid ${name}`);
};

const check = {
  id: (value, name = 'id') => (typeof value === 'string' && ID_RE.test(value) ? value : bad(name)),
  optionalId: (value, name) => (value === null || value === undefined ? null : check.id(value, name)),
  date: (value, name = 'date') => (typeof value === 'string' && DATE_RE.test(value) ? value : bad(name)),
  optionalDate: (value) => (value === null || value === undefined ? undefined : check.date(value)),
  text: (value, name, max) => (typeof value === 'string' && value.length <= max ? value : bad(name)),
  optionalText: (value, name, max) => (value === null || value === undefined ? undefined : check.text(value, name, max)),
  markdown: (value) => check.text(value, 'markdown', MAX_MARKDOWN),
  /** A revision the caller read, or null for a file that did not exist yet. */
  revision: (value) => (value === null || /^[a-f0-9]{40}$/.test(String(value)) ? value : bad('expectedRevision')),
  line: (value) => (Number.isInteger(value) && value > 0 ? value : null),
};

/** Wraps a handler: object payload in, `{ success }` envelope out; a conflict keeps its code. */
function reply(fn) {
  const failure = (err) => ({
    success: false,
    message: err?.message || 'Notes request failed.',
    ...(err?.code === 'REVISION_CONFLICT' ? { code: err.code, revision: err.actualRevision ?? null } : {}),
  });
  return (_event, payload) => {
    try {
      const args = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
      return { success: true, ...fn(args) };
    } catch (err) {
      return failure(err);
    }
  };
}

/** Tells the page a note changed, and that decks changed when the card sync touched any. */
function createNotify({ getMainWindow }) {
  return function notify(change, sync) {
    const win = getMainWindow?.();
    if (!win || win.isDestroyed?.() || !win.webContents) return;
    win.webContents.send('notebook:changed', change);
    const results = [].concat(sync || []).flat();
    if (results.some((r) => r && (r.created || r.updated || r.archived || r.restored || r.page || r.journal))) {
      win.webContents.send('study:changed', { action: 'notebook' });
    }
  };
}

module.exports = { check, reply, createNotify };
