'use strict';

// Export and import of everything PolyKit keeps for the user, as one file.
//
//   "PKBK1\n" + one JSON header line + gzip(records) [ + 16-byte tag when encrypted ]
//   record: u32 length, JSON { path, size }, size bytes. The first is manifest.json; a zero length ends the file.
//
// With a password the records are AES-256-GCM encrypted (scrypt key, the header is authenticated) and sign-ins are
// included. Without one, every saved secret is left out. Files are only ever read from and written to the data
// folder, under the names listed here.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { decryptSecret, encryptSecret } = require('./configStore');
const { writeJsonAtomic } = require('./storage/atomicJson');
const { renew } = require('../shared/kipXp');

const MAGIC = 'PKBK1\n';
const FILES = ['config.json', 'todos.json', 'study_decks.json', 'study_review_logs.json', 'companion.json', 'shared_data.json'];
const FOLDERS = ['study_media', 'notes', 'dashboard', 'addons', 'addon-data'];
const ITEMS = [...FILES, ...FOLDERS];
// What the person made, without settings, sign-ins or addons (services/content/snapshot.js).
const CONTENT_ITEMS = ['todos.json', 'study_decks.json', 'study_review_logs.json', 'study_media', 'notes'];
// Parts of the addons folder that describe this computer, not the user's addons.
const SKIPPED = new Set(['addons/.staged', 'addons/.pending.json', 'addons/.dev.json', 'addons/.lists', 'addons/.pictures']);
const MIN_PASSWORD = 8;
const LIMITS = Object.freeze({ files: 100000, fileBytes: 1024 ** 3, totalBytes: 4 * 1024 ** 3, headerBytes: 4096 });
const STAGING = '.import-staging';
const MARKER = '.import-pending.json';
const SCRYPT = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/** A record path: relative, forward slashes, inside one of the listed items. */
function safePath(rel) {
  if (typeof rel !== 'string' || !rel || rel.length > 500 || /[\\:\u0000-\u001f]/.test(rel)) return false;
  const parts = rel.split('/');
  if (parts.some((p) => !p || p === '.' || p === '..')) return false;
  if ([...SKIPPED].some((s) => rel === s || rel.startsWith(`${s}/`))) return false;
  return parts.length === 1 ? FILES.includes(parts[0]) : FOLDERS.includes(parts[0]);
}

function walk(dataDir, rel, out) {
  if (SKIPPED.has(rel)) return;
  let stat;
  try {
    stat = fs.lstatSync(path.join(dataDir, rel));
  } catch {
    return;
  }
  if (stat.isDirectory()) {
    for (const name of fs.readdirSync(path.join(dataDir, rel)).sort()) walk(dataDir, `${rel}/${name}`, out);
  } else if (stat.isFile() && safePath(rel) && !/\.(tmp|lock)$/.test(rel)) out.push(rel);
}

/** Applies `fn` to every string in a JSON value; returns the new value. */
function mapStrings(value, fn) {
  if (typeof value === 'string') return fn(value);
  if (Array.isArray(value)) return value.map((v) => mapStrings(v, fn));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, mapStrings(v, fn)]));
  return value;
}

/** config.json as it goes into a backup: never the MCP token or this computer's folders and approvals. */
function exportConfig(config, { logins, safeStorage }) {
  const out = structuredClone(config || {});
  if (out.mcp) delete out.mcp.token;
  delete out.offline_vault;
  delete out.dashboard;
  if (!logins) {
    for (const addon of Object.values(out.addons || {})) delete addon?.secrets;
    return mapStrings(out, (s) => (s.startsWith('enc:') ? '' : s));
  }
  // Keychain-locked values only open on this computer: they travel unlocked, inside the encrypted file.
  return mapStrings(out, (s) => (s.startsWith('enc:') ? `plain:${decryptSecret(s, safeStorage)}` : s));
}

/** Tasks without sign-ins lose calendar feed links, which carry an access key. */
function exportTodos(todos) {
  const out = structuredClone(todos || {});
  out.icsSubscriptions = [];
  if (out.outlook) out.outlook.icsFeedUrl = '';
  return out;
}

function record(rel, size) {
  const header = Buffer.from(JSON.stringify({ path: rel, size }));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(header.length);
  return Buffer.concat([length, header]);
}

async function* records(dataDir, entries, manifest) {
  const head = Buffer.from(JSON.stringify(manifest));
  yield record('manifest.json', head.length);
  yield head;
  for (const entry of entries) {
    if (entry.data) {
      yield record(entry.path, entry.data.length);
      yield entry.data;
      continue;
    }
    const handle = await fs.promises.open(path.join(dataDir, entry.path), 'r');
    try {
      const { size } = await handle.stat();
      yield record(entry.path, size);
      for (let at = 0; at < size;) {
        const chunk = Buffer.alloc(Math.min(1 << 20, size - at));
        const { bytesRead } = await handle.read(chunk, 0, chunk.length, at);
        if (!bytesRead) throw new Error(`${entry.path} changed while it was being exported. Try again.`);
        yield chunk.subarray(0, bytesRead);
        at += bytesRead;
      }
    } finally {
      await handle.close();
    }
  }
  yield Buffer.alloc(4); // end
}

function countSummary(dataDir) {
  const todos = readJson(path.join(dataDir, 'todos.json'));
  const decks = readJson(path.join(dataDir, 'study_decks.json'));
  const pages = [];
  walk(dataDir, 'notes', pages);
  let addonNames = [];
  try {
    addonNames = fs.readdirSync(path.join(dataDir, 'addons'))
      .map((id) => readJson(path.join(dataDir, 'addons', id, 'addon.json')))
      .filter(Boolean)
      .map((m) => String(m.name || m.id).slice(0, 80));
  } catch {
    // no addons
  }
  return {
    tasks: (todos?.todos || []).length,
    decks: (Array.isArray(decks) ? decks : decks?.decks || []).length,
    pages: pages.filter((p) => p.endsWith('.md') && !p.includes('/.')).length,
    addons: addonNames,
  };
}

/**
 * Writes a backup of `dataDir` to `file`. A password of at least 8 characters includes sign-ins and encrypts the whole
 * file; without one there are none in it. `stays`: the file is kept in the data folder itself.
 */
async function exportBackup({ dataDir, file, password = '', appVersion = '', safeStorage = null, items: only = null, stays = false }) {
  const logins = Boolean(password);
  if (logins && String(password).length < MIN_PASSWORD) throw new Error(`Use a password of at least ${MIN_PASSWORD} characters.`);
  const found = [];
  // Addon data may hold sign-ins PolyKit cannot recognise, so it only travels in the encrypted kind.
  const included = ITEMS.filter((item) => (logins || stays || item !== 'addon-data') && (!only || only.includes(item)));
  for (const item of included) walk(dataDir, item, found);
  const entries = found.map((rel) => {
    if (rel === 'config.json') {
      return { path: rel, data: Buffer.from(JSON.stringify(exportConfig(readJson(path.join(dataDir, rel)), { logins, safeStorage }))) };
    }
    if (rel === 'todos.json' && !logins) {
      return { path: rel, data: Buffer.from(JSON.stringify(exportTodos(readJson(path.join(dataDir, rel))))) };
    }
    return { path: rel };
  });
  const manifest = { created: new Date().toISOString(), appVersion, logins, items: included };
  const header = { version: 1, encrypted: logins };
  let cipher = null;
  if (logins) {
    header.salt = crypto.randomBytes(16).toString('base64');
    header.iv = crypto.randomBytes(12).toString('base64');
  }
  const preamble = Buffer.from(`${MAGIC}${JSON.stringify(header)}\n`);
  if (logins) {
    const key = crypto.scryptSync(password, Buffer.from(header.salt, 'base64'), 32, SCRYPT);
    cipher = crypto.createCipheriv('aes-256-gcm', key, Buffer.from(header.iv, 'base64'));
    cipher.setAAD(preamble);
  }
  // The desktop app and the MCP server may write the same copy at once: each has its own temporary file.
  const partial = `${file}.${process.pid}-${crypto.randomBytes(3).toString('hex')}.partial`;
  try {
    fs.writeFileSync(partial, preamble, { mode: 0o600 });
    const stages = [Readable.from(records(dataDir, entries, manifest), { objectMode: false }), zlib.createGzip()];
    if (cipher) stages.push(cipher);
    await pipeline(...stages, fs.createWriteStream(partial, { flags: 'a' }));
    if (cipher) fs.appendFileSync(partial, cipher.getAuthTag());
    fs.renameSync(partial, file);
  } finally {
    fs.rmSync(partial, { force: true });
  }
  return { logins, files: entries.length };
}

function readHeader(file) {
  const bad = new Error('That file is not a PolyKit backup.');
  const fd = fs.openSync(file, 'r');
  try {
    const buf = Buffer.alloc(LIMITS.headerBytes);
    const read = fs.readSync(fd, buf, 0, buf.length, 0);
    const text = buf.subarray(0, read);
    const end = text.indexOf('\n', MAGIC.length);
    if (text.subarray(0, MAGIC.length).toString() !== MAGIC || end < 0) throw bad;
    let header;
    try {
      header = JSON.parse(text.subarray(MAGIC.length, end).toString());
    } catch {
      throw bad;
    }
    if (header?.version !== 1) throw new Error('That backup was made by a newer PolyKit.');
    return { header, preamble: Buffer.from(text.subarray(0, end + 1)), size: fs.fstatSync(fd).size };
  } finally {
    fs.closeSync(fd);
  }
}

/** Hands out exact byte counts from a stream of chunks. */
function byteReader(stream) {
  const iterator = stream[Symbol.asyncIterator]();
  let buffer = Buffer.alloc(0);
  const fill = async () => {
    const { value, done } = await iterator.next();
    if (done) return false;
    buffer = buffer.length ? Buffer.concat([buffer, value]) : value;
    return true;
  };
  return {
    async take(n) {
      while (buffer.length < n) if (!(await fill())) throw new Error('The backup ends early.');
      const out = buffer.subarray(0, n);
      buffer = buffer.subarray(n);
      return out;
    },
    /** Reads to the end, which is when the decryption tag is checked. */
    async finish() {
      let extra = buffer.length;
      buffer = Buffer.alloc(0);
      while (await fill()) {
        extra += buffer.length;
        buffer = Buffer.alloc(0);
      }
      if (extra) throw new Error('The backup has data after its end.');
    },
  };
}

async function unpack(file, password, target) {
  const { header, preamble, size } = readHeader(file);
  const tagBytes = header.encrypted ? 16 : 0;
  if (size <= preamble.length + tagBytes) throw new Error('The backup ends early.');
  let decipher = null;
  if (header.encrypted) {
    if (!password) throw new Error('This backup needs its password.');
    const key = crypto.scryptSync(password, Buffer.from(String(header.salt), 'base64'), 32, SCRYPT);
    decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(String(header.iv), 'base64'));
    decipher.setAAD(preamble);
    const tag = Buffer.alloc(16);
    const fd = fs.openSync(file, 'r');
    fs.readSync(fd, tag, 0, 16, size - 16);
    fs.closeSync(fd);
    decipher.setAuthTag(tag);
  }
  const gunzip = zlib.createGunzip();
  const source = fs.createReadStream(file, { start: preamble.length, end: size - tagBytes - 1 });
  const done = pipeline(...[source, decipher, gunzip].filter(Boolean));
  done.catch(() => {}); // surfaced by the reader, or awaited below
  const reader = byteReader(gunzip);
  let manifest = null;
  let files = 0;
  let total = 0;
  try {
    for (;;) {
      const length = (await reader.take(4)).readUInt32BE();
      if (!length) break;
      if (length > LIMITS.headerBytes) throw new Error('The backup is damaged.');
      const entry = JSON.parse((await reader.take(length)).toString());
      const bytes = Number(entry?.size);
      total += bytes;
      files += 1;
      if (!Number.isSafeInteger(bytes) || bytes < 0 || bytes > LIMITS.fileBytes || total > LIMITS.totalBytes || files > LIMITS.files) {
        throw new Error('The backup is too large.');
      }
      if (!manifest) {
        if (entry.path !== 'manifest.json' || bytes > 65536) throw new Error('The backup is damaged.');
        manifest = JSON.parse((await reader.take(bytes)).toString());
        continue;
      }
      if (!safePath(entry.path)) throw new Error('The backup names a file outside PolyKit’s data. Nothing was imported.');
      const out = path.join(target, ...entry.path.split('/'));
      fs.mkdirSync(path.dirname(out), { recursive: true });
      const fd = fs.openSync(out, 'wx', 0o600);
      try {
        for (let left = bytes; left > 0;) {
          const chunk = await reader.take(Math.min(left, 1 << 20));
          fs.writeSync(fd, chunk);
          left -= chunk.length;
        }
      } finally {
        fs.closeSync(fd);
      }
    }
    await reader.finish();
    await done;
  } finally {
    source.destroy();
    gunzip.destroy();
  }
  if (!manifest) throw new Error('The backup is damaged.');
  return { manifest, encrypted: Boolean(header.encrypted) };
}

/** Unpacks and checks a backup beside the data, without touching any of it. Returns what is inside. */
/** `allowed` limits what the file may replace (a backup an addon offers may only bring content). */
async function stageImport({ dataDir, file, password = '', allowed = null }) {
  discardImport({ dataDir });
  const staging = path.join(dataDir, STAGING);
  fs.mkdirSync(staging, { recursive: true, mode: 0o700 });
  try {
    const { manifest, encrypted } = await unpack(file, password, staging);
    const logins = encrypted && manifest.logins === true;
    const items = ITEMS.filter((item) => Array.isArray(manifest.items) && manifest.items.includes(item) && (!allowed || allowed.includes(item)));
    // What may not be replaced is not kept either, so the summary and the restore only speak of the rest.
    if (allowed) for (const item of ITEMS.filter((i) => !allowed.includes(i))) fs.rmSync(path.join(staging, item), { recursive: true, force: true });
    fs.writeFileSync(path.join(staging, '.manifest.json'), JSON.stringify({ items, logins }));
    return { created: String(manifest.created || ''), appVersion: String(manifest.appVersion || ''), logins, ...countSummary(staging) };
  } catch (err) {
    discardImport({ dataDir });
    if (/^(The backup|This backup|That )/.test(err?.message || '')) throw err;
    throw new Error(readHeader(file).header.encrypted ? 'Wrong password, or the backup is damaged.' : 'The backup is damaged.');
  }
}

/** A restore the person is looking at, or has confirmed and not restarted into yet. */
function hasStagedImport({ dataDir }) {
  return fs.existsSync(path.join(dataDir, MARKER)) || fs.existsSync(path.join(dataDir, STAGING));
}

function discardImport({ dataDir }) {
  fs.rmSync(path.join(dataDir, MARKER), { force: true });
  fs.rmSync(path.join(dataDir, STAGING), { recursive: true, force: true });
}

/** Keeps what belongs to this computer, and its sign-ins when the backup has none, then locks secrets to it. */
function mergeStaged(dataDir, staging, { logins, safeStorage }) {
  const file = path.join(staging, 'config.json');
  const config = readJson(file);
  if (config) {
    const current = readJson(path.join(dataDir, 'config.json')) || {};
    const next = logins ? mapStrings(config, (s) => (s.startsWith('plain:') ? encryptSecret(s.slice(6), safeStorage) : s)) : config;
    next.mcp = { ...next.mcp, token: current.mcp?.token || '' };
    for (const key of ['offline_vault', 'dashboard']) if (current[key]) next[key] = current[key];
    if (!logins) {
      for (const [id, addon] of Object.entries(current.addons || {})) {
        if (addon?.secrets) next.addons = { ...next.addons, [id]: { ...next.addons?.[id], secrets: addon.secrets } };
      }
    }
    writeJsonAtomic(file, next, { mode: 0o600, pretty: true });
  }
  const todosFile = path.join(staging, 'todos.json');
  const todos = readJson(todosFile);
  const current = readJson(path.join(dataDir, 'todos.json'));
  if (todos && current && !logins) {
    todos.icsSubscriptions = current.icsSubscriptions || [];
    if (current.outlook) todos.outlook = current.outlook;
    writeJsonAtomic(todosFile, todos, { mode: 0o600 });
  }
  // Widgets ask for their access again on the computer they arrive on.
  const widgets = path.join(staging, 'dashboard', 'widgets');
  for (const name of fs.existsSync(widgets) ? fs.readdirSync(widgets) : []) {
    const widget = readJson(path.join(widgets, name));
    if (!widget || !('approvedScopes' in widget)) continue;
    Object.assign(widget, { approvedAt: null, approvedScopes: [], approvedActions: [], approvedDomains: [], approvedDataSharing: false });
    writeJsonAtomic(path.join(widgets, name), widget, { mode: 0o600 });
  }
}

/** Confirms a staged import: it replaces the data the next time PolyKit starts. */
function confirmImport({ dataDir, safeStorage = null }) {
  const staging = path.join(dataDir, STAGING);
  const manifest = readJson(path.join(staging, '.manifest.json'));
  if (!manifest) throw new Error('There is no import waiting.');
  mergeStaged(dataDir, staging, { logins: manifest.logins, safeStorage });
  const contains = manifest.items.filter((item) => fs.existsSync(path.join(staging, item)));
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  writeJsonAtomic(path.join(dataDir, MARKER), { items: manifest.items, contains, backup: `backup-before-import-${stamp}` }, { mode: 0o600 });
}

/**
 * Run before anything reads the data folder. Moves the data being replaced into backup-before-import-<date>/ and puts
 * the imported data in its place. Safe to run again if it was interrupted.
 */
function applyPendingImport({ dataDir }) {
  const marker = readJson(path.join(dataDir, MARKER));
  if (!marker) {
    if (hasStagedImport({ dataDir })) discardImport({ dataDir }); // looked at, never confirmed
    return { applied: false };
  }
  const staging = path.join(dataDir, STAGING);
  if (!/^backup-before-import-[\d-]+$/.test(marker.backup || '') || !fs.existsSync(staging)) {
    discardImport({ dataDir });
    return { applied: false };
  }
  const backup = path.join(dataDir, marker.backup);
  fs.mkdirSync(backup, { recursive: true, mode: 0o700 });
  for (const item of ITEMS.filter((i) => marker.items.includes(i))) {
    const current = path.join(dataDir, item);
    const staged = path.join(staging, item);
    if (marker.contains.includes(item) && !fs.existsSync(staged)) continue; // swapped before an interruption
    if (fs.existsSync(current) && !fs.existsSync(path.join(backup, item))) fs.renameSync(current, path.join(backup, item));
    if (fs.existsSync(staged)) fs.renameSync(staged, current);
  }
  // What Kip earned since the backup may be known elsewhere under the ledger's id: this copy goes on under a new one.
  const kip = marker.contains.includes('companion.json') && readJson(path.join(dataDir, 'companion.json'));
  if (kip) writeJsonAtomic(path.join(dataDir, 'companion.json'), renew(kip), { mode: 0o600 });
  // Addons' change cursors belong to the data that was just replaced: they read CURSOR_EXPIRED and sync again.
  fs.rmSync(path.join(dataDir, 'changes'), { recursive: true, force: true });
  discardImport({ dataDir });
  return { applied: true, backup: marker.backup };
}

/** The day it is here, 'YYYY-MM-DD', for backup file names (toISOString gives the day in UTC). */
function localDay(date = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

module.exports = {
  localDay,
  FILES,
  ITEMS, CONTENT_ITEMS,
  MIN_PASSWORD,
  safePath,
  readHeader,
  exportBackup,
  stageImport,
  confirmImport,
  discardImport,
  hasStagedImport,
  applyPendingImport,
};
