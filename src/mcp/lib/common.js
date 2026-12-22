'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_FOREGROUND_WAIT_MS = 16000;
const READ_MAX_BYTES = 15 * 1024 * 1024;

function jsonResult(obj) {
  return {
    content: [{ type: 'text', text: JSON.stringify(obj, null, 2) }],
  };
}

function expandHomeDir(dirPath) {
  const raw = String(dirPath || '').trim();
  if (!raw) return '';
  if (raw === '~') return os.homedir();
  if (raw.startsWith('~/') || raw.startsWith('~\\')) {
    return path.join(os.homedir(), raw.slice(2));
  }
  return raw;
}

function resolveCustomDestDir({ dest_dir } = {}, fallbackDir) {
  const chosen = expandHomeDir(dest_dir);
  return chosen ? path.resolve(chosen) : path.resolve(fallbackDir);
}

function ensureWritableDir(dirPath) {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    return null;
  } catch (err) {
    return {
      error: `Cannot create or write to destination directory "${dirPath}": ${err?.message || err}`,
      dest_dir: dirPath,
      suggestion: 'Pass a writable dest_dir, e.g. "~/Downloads/PolyKit", or omit it to use PolyKit defaults.',
    };
  }
}

module.exports = {
  DEFAULT_FOREGROUND_WAIT_MS,
  READ_MAX_BYTES,
  jsonResult,
  expandHomeDir,
  resolveCustomDestDir,
  ensureWritableDir,
};
