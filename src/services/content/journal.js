'use strict';

// The change journal: <dataDir>/changes/journal.jsonl, one JSON record per line, written by every process that
// changes notes, decks, cards, tasks or review history (the desktop app, its MCP server and the stand-alone one).
// A cursor is "<epoch>:<seq>"; a new epoch (after a restore) or a seq older than what compaction dropped makes a
// reader start again. Stores append while holding their own lock, so the lock order is always store, then journal.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { withLock, replaceText } = require('../storage/revisionedFile');
const context = require('./context');

const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_RECORDS = 20000;
// Compaction rewrites the file, so it only runs once the file is well past the limits.
const COMPACT_SLACK = 2000;
const COMPACT_BYTES = 8 * 1024 * 1024;
const COMPACT_TO_BYTES = 6 * 1024 * 1024;
const MAX_BEFORE_BYTES = 256 * 1024;

class CursorExpiredError extends Error {
  constructor(message = 'The change cursor is too old; read everything again') {
    super(message);
    this.name = 'CursorExpiredError';
    this.code = 'CURSOR_EXPIRED';
  }
}

function createChangeJournal({ dataDir, now = Date.now } = {}) {
  if (!dataDir) throw new Error('createChangeJournal: dataDir required');
  const dir = path.join(dataDir, 'changes');
  const file = path.join(dir, 'journal.jsonl');
  const metaFile = path.join(dir, 'meta.json');
  const lockFile = path.join(dir, 'journal');
  const lostFile = path.join(dir, 'lost'); // a change could not be noted: everything before it is unreliable

  function readMeta() {
    try {
      const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
      if (meta && typeof meta.epoch === 'string' && Number.isInteger(meta.seq)) return { floor: 0, count: 0, ...meta };
    } catch { /* first write, or an unreadable meta file: start a new epoch */ }
    return null;
  }

  function freshMeta() {
    return { epoch: crypto.randomBytes(6).toString('hex'), seq: 0, floor: 0, count: 0 };
  }

  function writeMeta(meta) {
    fs.mkdirSync(dir, { recursive: true });
    replaceText(metaFile, JSON.stringify(meta));
  }

  function readRecords() {
    let text = '';
    try {
      text = fs.readFileSync(file, 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT') return [];
      throw err;
    }
    const out = [];
    for (const line of text.split('\n')) {
      if (!line) continue;
      try {
        out.push(JSON.parse(line));
      } catch { /* a line cut off by a crash is skipped */ }
    }
    return out;
  }

  function compact(meta) {
    const all = readRecords();
    const cutoff = now() - MAX_AGE_MS;
    let start = Math.max(0, all.length - MAX_RECORDS);
    while (start < all.length && Date.parse(all[start].at) < cutoff) start += 1;
    const sizes = all.map((r) => Buffer.byteLength(JSON.stringify(r)) + 1);
    let bytes = sizes.slice(start).reduce((sum, n) => sum + n, 0);
    if (bytes > COMPACT_BYTES) while (start < all.length && bytes > COMPACT_TO_BYTES) bytes -= sizes[start++];
    if (start === 0) return { ...meta, count: all.length };
    const kept = all.slice(start);
    replaceText(file, kept.map((r) => JSON.stringify(r)).join('\n') + (kept.length ? '\n' : ''));
    return { ...meta, floor: all[start - 1].seq, count: kept.length };
  }

  function shouldCompact(meta) {
    if (meta.count > MAX_RECORDS + COMPACT_SLACK) return true;
    try {
      return fs.statSync(file).size > COMPACT_BYTES;
    } catch {
      return false;
    }
  }

  function clip(record) {
    if (record.before === undefined) return record;
    if (JSON.stringify(record.before).length <= MAX_BEFORE_BYTES) return record;
    const { before: _dropped, ...rest } = record;
    return { ...rest, beforeTruncated: true };
  }

  /** The meta to write after, starting a new epoch when a change went unnoted. Call with the lock held. */
  function lockedMeta() {
    if (fs.existsSync(lostFile)) {
      fs.rmSync(file, { recursive: true, force: true });
      const made = freshMeta();
      writeMeta(made);
      fs.rmSync(lostFile, { force: true });
      return made;
    }
    return readMeta() || freshMeta();
  }

  /** Adds records: { entity, kind, id, type?, deckId?, revision?, before? }. origin, checked, seq and at are filled in. */
  function append(records) {
    if (!records || !records.length) return [];
    const { origin, checked } = context.current();
    try {
      return write(records, origin, checked);
    } catch (err) {
      // The item is saved already, so this never fails the save: readers are sent back to read everything instead.
      console.error('[changes] a change could not be noted:', err?.message || err);
      try {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(lostFile, '');
      } catch { /* nothing more can be done */ }
      return [];
    }
  }

  function write(records, origin, checked) {
    return withLock(lockFile, () => {
      let meta = lockedMeta();
      const at = new Date(now()).toISOString();
      const written = records.map((r) => {
        meta = { ...meta, seq: meta.seq + 1 };
        return clip({ epoch: meta.epoch, seq: meta.seq, at, origin, checked, ...r });
      });
      fs.mkdirSync(dir, { recursive: true });
      fs.appendFileSync(file, `${written.map((r) => JSON.stringify(r)).join('\n')}\n`, { mode: 0o600 });
      meta = { ...meta, count: meta.count + written.length };
      if (shouldCompact(meta)) meta = compact(meta);
      writeMeta(meta);
      return written;
    });
  }

  /** The cursor after the newest record. */
  function cursor() {
    let meta = readMeta();
    if (!meta || fs.existsSync(lostFile)) {
      meta = withLock(lockFile, () => {
        const made = lockedMeta();
        writeMeta(made);
        return made;
      });
    }
    return `${meta.epoch}:${meta.seq}`;
  }

  /** { changes, cursor, more }. Without a cursor: nothing, plus where to start from. Throws CURSOR_EXPIRED. */
  function since(from, { entities, limit = 1000 } = {}) {
    if (from === undefined || from === null || from === '') return { changes: [], cursor: cursor(), more: false };
    const match = /^([0-9a-f]+):(\d+)$/.exec(String(from));
    const meta = readMeta();
    if (!match || !meta || match[1] !== meta.epoch || fs.existsSync(lostFile)) throw new CursorExpiredError();
    const seq = Number(match[2]);
    if (seq < meta.floor || seq > meta.seq) throw new CursorExpiredError();
    const max = Math.max(1, Math.min(5000, Number(limit) || 1000));
    const wanted = Array.isArray(entities) && entities.length ? new Set(entities) : null;
    // Records written since the meta was read wait for the next call, so none is handed out twice.
    const newer = readRecords().filter((r) => r.epoch === meta.epoch && r.seq > seq && r.seq <= meta.seq && (!wanted || wanted.has(r.entity)));
    const page = newer.slice(0, max);
    const more = newer.length > page.length;
    // With a filter, everything up to the head has been seen once the page is not full.
    const last = more ? page[page.length - 1].seq : meta.seq;
    return { changes: page, cursor: `${meta.epoch}:${last}`, more };
  }

  /** Forgets everything and starts a new epoch (after a backup was restored). */
  function reset() {
    withLock(lockFile, () => {
      try { fs.unlinkSync(file); } catch { /* none yet */ }
      writeMeta(freshMeta());
    });
  }

  return { dir, file, append, cursor, since, reset };
}

module.exports = { createChangeJournal, CursorExpiredError, MAX_RECORDS, MAX_AGE_MS };
