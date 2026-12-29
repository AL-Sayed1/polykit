'use strict';

// Saved data that comes to an addon from somewhere else (another computer, a restored file): api.addons.putData. The
// files could be written by anyone, but not safely while the addon runs: it would write back what it has in memory.
// So the data goes in place while the addon is not looking:
//   - now, when it is switched off, when it can stop for a moment, or when it says how (api.data.onArrive, and
//     api.storage.onArrive for what only its page scripts keep);
//   - otherwise it waits in <addons>/.arriving/<id>.json until the app page next loads, before any addon script runs.
// Each part names what it takes the place of (`was`). A part that is no longer that was changed here meanwhile, and stays.
// A part may carry a `mark`: once it is really in place, that is kept for whoever brought it (placed()), also when it
// only happened at the next start. By then the addon may have saved something newer on top of it.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { isDeepStrictEqual } = require('util');
const { writeJsonAtomic, writeFileAtomic } = require('../services/storage/atomicJson');

const KINDS = ['files', 'settings', 'storage'];
const MOST_PLACED = 5000;
const hashOf = (bytes) => crypto.createHash('sha1').update(bytes).digest('hex');
const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
const marked = (part) => (part?.mark ? { mark: String(part.mark).slice(0, 100) } : {});
const some = (part) => Object.keys(part || {}).length > 0;

/**
 * `fileOf(id, rel)` is the confined path of a data file; `settings` reads and writes an addon's settings without its
 * secrets; `sendStorage(id, storage)` hands page storage to the open app page, false when there is none.
 */
function createAddonArrivals({ dir, fileOf, settings, sendStorage }) {
  const waitingFile = (id) => path.join(dir, `${id}.json`);
  const waiting = (id) => {
    try {
      return JSON.parse(fs.readFileSync(waitingFile(id), 'utf8'));
    } catch {
      return {};
    }
  };
  const keep = (id, change) => {
    if (!KINDS.some((k) => some(change[k]))) return fs.rmSync(waitingFile(id), { force: true });
    fs.mkdirSync(dir, { recursive: true });
    return writeJsonAtomic(waitingFile(id), change, { mode: 0o600 });
  };

  const placedFile = path.join(dir, 'placed');
  const placed = () => {
    try {
      return JSON.parse(fs.readFileSync(placedFile, 'utf8'));
    } catch {
      return [];
    }
  };
  function note(id, part, list) {
    const fresh = list.filter(([, mark]) => mark).map(([name, mark]) => ({ id, part, name, mark }));
    if (!fresh.length) return;
    fs.mkdirSync(dir, { recursive: true });
    writeJsonAtomic(placedFile, [...placed(), ...fresh].slice(-MOST_PLACED), { mode: 0o600 });
  }
  const handed = new Map(); // id -> { key: mark }: page storage on its way into the page

  /** A change as it is kept: files as base64, everything checked. */
  function checked(id, change) {
    if (!plain(change)) throw new Error('addons.putData needs { files, settings, storage }');
    const out = { files: {}, settings: {}, storage: {} };
    for (const [rel, part] of Object.entries(change.files || {})) {
      fileOf(id, rel); // throws for a path outside the data folder
      if (part?.bytes !== null && !(part?.bytes instanceof Uint8Array)) throw new Error(`addons.putData: files["${rel}"].bytes must be bytes, or null to remove it`);
      out.files[rel] = { bytes: part.bytes === null ? null : Buffer.from(part.bytes).toString('base64'), was: part.was || null, ...marked(part) };
    }
    for (const kind of ['settings', 'storage']) {
      for (const [key, part] of Object.entries(change[kind] || {})) {
        if (kind === 'settings' && key === 'secrets') throw new Error('addons.putData: saved sign-ins stay on their computer');
        out[kind][key] = { value: part?.value ?? null, was: part?.was ?? null, ...marked(part) };
      }
    }
    return out;
  }

  /** Files and settings, each only where it still takes the place of what it was meant for. */
  function write(id, change) {
    const files = [];
    for (const [rel, { bytes, was, mark }] of Object.entries(change.files || {})) {
      const file = fileOf(id, rel);
      const here = fs.existsSync(file) ? hashOf(fs.readFileSync(file)) : null;
      const same = here === (bytes === null ? null : hashOf(Buffer.from(bytes, 'base64')));
      if (here !== was && !same) continue;
      files.push([rel, mark]);
      if (same) continue;
      if (bytes === null) fs.rmSync(file, { force: true });
      else {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        writeFileAtomic(file, Buffer.from(bytes, 'base64'));
      }
    }
    note(id, 'files', files);
    if (some(change.settings)) {
      const next = { ...settings.get(id) };
      const keys = [];
      for (const [key, { value, was, mark }] of Object.entries(change.settings)) {
        if (![was, value].some((v) => isDeepStrictEqual(next[key] ?? null, v))) continue;
        keys.push([key, mark]);
        if (value === null) delete next[key];
        else next[key] = value;
      }
      settings.set(id, next);
      note(id, 'settings', keys);
    }
  }

  const names = (change) => Object.fromEntries(KINDS.map((k) => [k, Object.keys(change[k] || {})]));

  /**
   * `running` says whether the addon's code runs, `onArrive` is what it gave api.data.onArrive, and `pause(fn)` runs fn
   * while it is stopped, or is null when it cannot stop now. `takesStorage` says that its page scripts hear of new
   * storage by themselves. Resolves to 'now' or 'later'.
   */
  async function put(id, raw, { running, onArrive = null, pause = null, takesStorage = false }) {
    const change = checked(id, raw);
    if (running && onArrive) {
      const after = await onArrive(names(change));
      if (after === false) return 'busy';
      write(id, change);
      const { storage } = change;
      if (some(storage) && !hand(id, storage)) merge(id, { storage });
      if (typeof after === 'function') await after();
      return 'now';
    }
    const page = { storage: change.storage };
    const rest = { files: change.files, settings: change.settings };
    let later = some(page.storage) && !(running && takesStorage && hand(id, page.storage));
    if (later) merge(id, page);
    if (!some(rest.files) && !some(rest.settings)) return later ? 'later' : 'now';
    if (!running) write(id, rest);
    else if (pause) await pause(() => write(id, rest));
    else {
      merge(id, rest);
      later = true;
    }
    return later ? 'later' : 'now';
  }

  /** Into the open page. Which values took their place, the page says by itself (storagePlaced). */
  function hand(id, storage) {
    handed.set(id, { ...handed.get(id), ...Object.fromEntries(Object.entries(storage).map(([key, { mark }]) => [key, mark])) });
    return sendStorage(id, storage);
  }

  function merge(id, change) {
    const old = waiting(id);
    keep(id, Object.fromEntries(KINDS.map((k) => [k, { ...old[k], ...change[k] }])));
  }

  const ids = () => {
    try {
      return fs.readdirSync(dir).filter((n) => n.endsWith('.json')).map((n) => n.slice(0, -5));
    } catch {
      return [];
    }
  };

  return {
    put,
    ids,
    /** Puts an addon's waiting files and settings in place. Its code must not be running. */
    settle(id) {
      const { storage, ...rest } = waiting(id);
      write(id, rest);
      keep(id, { storage });
    },
    hasStorage: (id) => some(waiting(id).storage),
    hasFiles: (id) => { const w = waiting(id); return some(w.files) || some(w.settings); },
    /** Page storage for a page that is loading, before any addon script runs, or for `only` one. It is handed over once. */
    takeStorage(only = '') {
      const out = {};
      for (const id of only ? ids().filter((i) => i === only) : ids()) {
        const { storage, ...rest } = waiting(id);
        if (some(storage)) {
          out[id] = storage;
          handed.set(id, Object.fromEntries(Object.entries(storage).map(([key, { mark }]) => [key, mark])));
        }
        keep(id, rest);
      }
      return out;
    },
    /** The page put these values in place: { id: [keys] }. */
    storagePlaced(done) {
      for (const [id, keys] of Object.entries(plain(done) ? done : {})) {
        const marks = handed.get(id);
        if (marks && Array.isArray(keys)) note(id, 'storage', keys.filter((k) => Object.hasOwn(marks, k)).map((k) => [k, marks[k]]));
      }
    },
    /** Tells `fn` what went in place since the last time, [{ id, part, name, mark }], and forgets it once fn is through. */
    placed(fn) {
      const list = placed();
      if (!list.length) return;
      fn(list);
      fs.rmSync(placedFile, { force: true });
    },
    forget: (id) => fs.rmSync(waitingFile(id), { force: true }),
  };
}

module.exports = { createAddonArrivals };
