'use strict';

// Files opened with PolyKit from the system: a double-click in Explorer, Finder or a Linux file manager,
// "Open with", or a file dropped on the app icon. Windows and Linux pass the path on the command line (to a
// second copy when PolyKit is already running); macOS sends an `open-file` event, which can come before the
// app is ready. Each file waits here until the page asks for it, then the page runs the same import it uses
// for the matching Import button. The page only ever gets an id, so it cannot ask for any other path.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const { pkg } = require('../services/appVersion');

const FILE_TYPE_RUNTIME = Object.freeze({
  pkaddon: { kind: 'addon', maxBytes: 20 * 1024 * 1024 },
  polydeck: { kind: 'deck', maxBytes: 32 * 1024 * 1024 },
  polynote: { kind: 'notebook', maxBytes: 200 * 1024 * 1024 },
  pkwidget: { kind: 'widget', maxBytes: 1024 * 1024 },
});

/** Every PolyKit file type (derived from package.json build.fileAssociations): what it is called and what opening it does. */
const TYPES = Object.freeze((pkg.build?.fileAssociations || []).map((assoc) => {
  const meta = FILE_TYPE_RUNTIME[assoc.ext];
  if (!meta) throw new Error(`openFiles: missing runtime metadata for .${assoc.ext}`);
  return Object.freeze({
    kind: meta.kind,
    ext: `.${assoc.ext}`,
    name: assoc.description,
    mime: assoc.mimeType,
    maxBytes: meta.maxBytes,
  });
}));

/** The file's type, or null. Decks saved before 3.0.0 end in .polydeck.json and still open. */
function typeOf(file) {
  const lower = String(file || '').toLowerCase();
  if (lower.endsWith('.polydeck.json')) return TYPES.find((t) => t.kind === 'deck');
  return TYPES.find((t) => lower.endsWith(t.ext)) || null;
}

/** The PolyKit files named on a command line, skipping the app itself and any --switch. */
function filesFromArgv(argv = [], cwd = process.cwd()) {
  const out = [];
  for (const arg of argv.slice(1)) {
    if (typeof arg !== 'string' || !arg || arg.startsWith('-')) continue;
    if (!typeOf(arg)) continue;
    let file = arg;
    if (file.startsWith('file://')) {
      try {
        file = decodeURIComponent(new URL(file).pathname);
      } catch {
        continue;
      }
    }
    out.push(path.resolve(cwd || process.cwd(), file));
  }
  return out;
}

function createOpenFiles({ send = null, focus = null } = {}) {
  const waiting = new Map();
  let pageReady = false;

  /** Sets how a file reaches the page and how the window comes forward; the window may be made after files arrive. */
  function connect(options = {}) {
    if ('send' in options) send = options.send;
    if ('focus' in options) focus = options.focus;
  }

  function describe(id, item) {
    return { id, kind: item.type.kind, typeName: item.type.name, name: path.basename(item.file), size: item.size };
  }

  /** Queues one file. Returns its entry, or null when it is not a PolyKit file the app can open. */
  function add(file) {
    const type = typeOf(file);
    if (!type) return null;
    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      return null;
    }
    if (!stat.isFile()) return null;
    for (const [id, item] of waiting) if (item.file === file) return describe(id, item);
    const id = crypto.randomBytes(8).toString('hex');
    const item = { file, type, size: stat.size };
    waiting.set(id, item);
    const entry = describe(id, item);
    if (pageReady && typeof send === 'function') send(entry);
    if (typeof focus === 'function') focus();
    return entry;
  }

  function addAll(files) {
    return files.map(add).filter(Boolean);
  }

  /** What the page has not handled yet. Called once the page is listening. */
  function pending() {
    pageReady = true;
    return [...waiting].map(([id, item]) => describe(id, item));
  }

  /** The page forgets the window it had (a reload) and will ask again. */
  function pageGone() {
    pageReady = false;
  }

  /** Hands a waiting file to its import, once: the path for `id` when its type is `kind`. */
  function take(id, kind) {
    const item = waiting.get(String(id || ''));
    if (!item || item.type.kind !== kind) throw new Error('That file is no longer waiting to be opened.');
    waiting.delete(String(id));
    if (item.size > item.type.maxBytes) throw new Error(`The file is too large to be a ${item.type.name}.`);
    return item.file;
  }

  /** The path for a waiting file, left waiting: to read what it is before the person decides. */
  function peek(id, kind) {
    const item = waiting.get(String(id || ''));
    if (!item || item.type.kind !== kind) throw new Error('That file is no longer waiting to be opened.');
    if (item.size > item.type.maxBytes) throw new Error(`The file is too large to be a ${item.type.name}.`);
    return item.file;
  }

  /** The page decided not to open it. */
  function dismiss(id) {
    return waiting.delete(String(id || ''));
  }

  return { connect, add, addAll, pending, pageGone, peek, take, dismiss, size: () => waiting.size };
}

let shared = null;
/** The one queue the app uses; the ipc handlers take files from it. */
function getOpenFiles() {
  if (!shared) shared = createOpenFiles();
  return shared;
}

module.exports = { TYPES, typeOf, filesFromArgv, createOpenFiles, getOpenFiles };
