'use strict';

// File names, titles and asset references for the notes folder. Names must work on Windows and macOS.
const fs = require('fs');
const path = require('path');

const MAX_NAME_BYTES = 150;
const RESERVED_ROOT_NAMES = new Set(['journals', 'assets', '.trash', '.sources', '.crops.json', '.history', 'index.json', '.store.lock']);
const ASSET_ON_DISK_RE = /\]\((?:\.\.\/)+(assets\/[a-f0-9]{40}\.[a-z]+)/g;
const ASSET_CANONICAL_RE = /\]\((assets\/[a-f0-9]{40}\.[a-z]+)/g;

/** Titles stay usable inside `[[…]]`. */
function cleanTitle(title) {
  return String(title ?? '').replace(/[[\]|\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200).trim();
}

function safeName(title) {
  let name = String(title || '')
    .normalize('NFC')
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .replace(/^[.\s]+/, '');
  while (Buffer.byteLength(name) > MAX_NAME_BYTES) name = Array.from(name).slice(0, -1).join('');
  name = name.replace(/[. ]+$/, '') || 'Untitled';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\..*)?$/i.test(name) ? `_${name}` : name;
}

/** `title` as a file or folder name that no entry in `taken` (lower-cased) already uses. */
function uniqueName(title, extension, taken) {
  const base = safeName(title);
  for (let n = 1; ; n += 1) {
    const name = `${n === 1 ? base : `${base} (${n})`}${extension}`;
    if (!taken.has(name.toLowerCase())) return name;
  }
}

const hasNotes = (dir, depth = 0) => listDir(dir).some((e) => !e.name.startsWith('.')
  && (e.isDirectory() ? depth < 8 && hasNotes(path.join(dir, e.name), depth + 1) : e.name.toLowerCase().endsWith('.md')));

/** Disk keeps asset links relative (so other Markdown apps show them); the API uses `assets/<id>`. */
const toCanonicalAssets = (body) => body.replace(ASSET_ON_DISK_RE, ']($1');
const toDiskAssets = (body, depth) => body.replace(ASSET_CANONICAL_RE, (_, ref) => `](${'../'.repeat(depth)}${ref}`);

function listDir(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    if (err && err.code === 'ENOENT') return [];
    throw err;
  }
}

// Files the operating system drops into folders; they must not keep a trashed notebook alive.
const OS_FILES = ['.DS_Store', 'Thumbs.db', 'desktop.ini'];

function removeIfEmpty(dir) {
  if (listDir(dir).every((e) => OS_FILES.includes(e.name))) {
    for (const name of OS_FILES) fs.rmSync(path.join(dir, name), { force: true });
  }
  try {
    fs.rmdirSync(dir);
  } catch (err) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST', 'EPERM', 'EBUSY'].includes(err && err.code)) throw err;
  }
}

/** The marker of a code fence left open at the end of `body`, or null. */
function openFence(body) {
  let fence = null;
  for (const line of body.split('\n')) {
    const mark = /^\s*(?:[-*+] )?(`{3,}|~{3,})/.exec(line);
    if (!mark) continue;
    if (!fence) fence = mark[1];
    else if (mark[1][0] === fence[0] && mark[1].length >= fence.length) fence = null;
  }
  return fence;
}

module.exports = {
  RESERVED_ROOT_NAMES, cleanTitle, safeName, uniqueName, hasNotes, openFence, toCanonicalAssets, toDiskAssets, listDir, removeIfEmpty,
};
