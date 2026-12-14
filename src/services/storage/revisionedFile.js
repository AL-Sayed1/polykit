'use strict';

// Revision-checked JSON/text files for stores that more than one process can write (desktop app and
// stdio MCP). The revision is the sha1 of the file bytes; a write with a stale `expectedRevision`
// throws ConflictError instead of overwriting the other writer's data.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeJsonAtomic, readJsonStrict, renameWithRetry } = require('./atomicJson');

const LOCK_STALE_MS = 5000;
const LOCK_WAIT_MS = 2000;

class ConflictError extends Error {
  constructor(message, { file, expectedRevision, actualRevision } = {}) {
    super(message);
    this.name = 'ConflictError';
    this.code = 'REVISION_CONFLICT';
    this.file = file;
    this.expectedRevision = expectedRevision;
    this.actualRevision = actualRevision;
  }
}

function sha1(buf) {
  return crypto.createHash('sha1').update(buf).digest('hex');
}

/** null when the file does not exist. */
function revisionOf(file) {
  try {
    return sha1(fs.readFileSync(file));
  } catch (err) {
    if (err && err.code === 'ENOENT') return null;
    throw err;
  }
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// Cross-process compare-and-swap guard: an exclusive lock file held only around check + rename.
function withLock(file, fn) {
  const lock = `${file}.lock`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const deadline = Date.now() + LOCK_WAIT_MS;
  let fd;
  while (fd === undefined) {
    try {
      fd = fs.openSync(lock, 'wx');
    } catch (err) {
      if (!['EEXIST', 'EPERM', 'EACCES'].includes(err && err.code)) throw err;
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > LOCK_STALE_MS) fs.unlinkSync(lock);
      } catch { /* released meanwhile */ }
      if (Date.now() > deadline) throw new ConflictError(`${path.basename(file)} is busy; try again`, { file });
      sleepSync(15);
    }
  }
  try {
    return fn();
  } finally {
    fs.closeSync(fd);
    try { fs.unlinkSync(lock); } catch { /* ignore */ }
  }
}

function assertRevision(file, expectedRevision) {
  if (expectedRevision === undefined) return;
  const actualRevision = revisionOf(file);
  if (actualRevision !== expectedRevision) {
    throw new ConflictError(`${path.basename(file)} changed since it was read`, { file, expectedRevision, actualRevision });
  }
}

/** { data, revision }. Missing file → fallback + revision null. Corrupt → StoreReadError (backup kept). */
function read(file, { fallback = null } = {}) {
  let buf;
  try {
    buf = fs.readFileSync(file);
  } catch (err) {
    if (err && err.code === 'ENOENT') return { data: fallback, revision: null };
    throw err;
  }
  const revision = sha1(buf);
  try {
    return { data: JSON.parse(buf.toString('utf8')), revision };
  } catch {
    // Delegate to readJsonStrict to create the .bak backup and throw StoreReadError cleanly.
    return { data: readJsonStrict(file, { fallback }), revision };
  }
}

/** `expectedRevision`: undefined = no check, null = file must not exist yet, string = must match. */
function write(file, data, { expectedRevision, pretty = false } = {}) {
  return withLock(file, () => {
    assertRevision(file, expectedRevision);
    const text = pretty ? JSON.stringify(data, null, 2) : JSON.stringify(data);
    replaceText(file, text);
    return { revision: sha1(Buffer.from(text, 'utf8')) };
  });
}

function readText(file, { fallback = '' } = {}) {
  try {
    const buf = fs.readFileSync(file);
    return { text: buf.toString('utf8'), revision: sha1(buf) };
  } catch (err) {
    if (err && err.code === 'ENOENT') return { text: fallback, revision: null };
    throw err;
  }
}

// Temp file + fsync + rename, so a crash leaves either the old text or the new text.
function replaceText(file, text) {
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  let fd;
  try {
    fd = fs.openSync(tmp, 'w', 0o600);
    fs.writeFileSync(fd, String(text), 'utf8');
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = undefined;
    renameWithRetry(tmp, file);
  } catch (err) {
    if (fd !== undefined) fs.closeSync(fd);
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
    throw err;
  }
}

function writeText(file, text, { expectedRevision } = {}) {
  return withLock(file, () => {
    assertRevision(file, expectedRevision);
    const str = String(text);
    replaceText(file, str);
    return { revision: sha1(Buffer.from(str, 'utf8')) };
  });
}

/** Removes the file under the same lock; false when it was already gone. */
function remove(file, { expectedRevision } = {}) {
  return withLock(file, () => {
    assertRevision(file, expectedRevision);
    try {
      fs.unlinkSync(file);
      return true;
    } catch (err) {
      if (err && err.code === 'ENOENT') return false;
      throw err;
    }
  });
}

module.exports = { read, write, readText, writeText, replaceText, remove, revisionOf, withLock, ConflictError };
