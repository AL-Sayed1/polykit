'use strict';

// The only list of local folders PolyKit opens, reveals or serves (I-3b). A new root is added here and
// nowhere else. Paths are compared after resolving links, so nothing inside a root can point out of it.
const fs = require('fs');
const path = require('path');

const ASSET_SCHEME = 'polykit-asset';
const ASSET_URL_RE = /^polykit-asset:\/\/([a-z]+)\/([^?#]+)(?:[?#].*)?$/i;

/** The real location of a path; a missing tail is kept under its nearest existing folder. */
function realPath(target) {
  let current = path.resolve(String(target));
  const tail = [];
  for (;;) {
    try {
      return path.join(fs.realpathSync(current), ...tail);
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return path.join(current, ...tail);
      tail.unshift(path.basename(current));
      current = parent;
    }
  }
}

function isUnder(root, target) {
  const rel = path.relative(root, target);
  return rel !== '' && rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function createFileConfinement(ctx) {
  const { app, offlineVault, downloadManager, notebookStore } = ctx;

  // Read on every call: the vault folder can be changed in Settings. The most specific root comes first.
  const roots = () =>
    [
      ['preview', path.join(app.getPath('userData'), 'preview_cache')],
      ['vaultfiles', offlineVault.getFilesDir()],
      ['vault', offlineVault.rootDir],
      ['readcache', downloadManager.readCacheDir],
      ['notes', notebookStore?.media?.dir],
    ].filter(([, dir]) => dir);

  function isPathInsideAllowedRoots(targetPath) {
    if (!targetPath || String(targetPath).includes('\0')) return false;
    const target = realPath(targetPath);
    return roots().some(([, dir]) => isUnder(realPath(dir), target));
  }

  /** The file behind a polykit-asset URL, or null for anything outside the allowed roots. */
  function resolveAssetUrl(url) {
    const match = ASSET_URL_RE.exec(String(url || ''));
    const dir = match && roots().find(([name]) => name === match[1].toLowerCase())?.[1];
    if (!dir) return null;
    let segments;
    try {
      segments = match[2].split('/').map(decodeURIComponent);
    } catch {
      return null;
    }
    if (segments.some((s) => !s || s === '.' || s === '..' || /[/\\:\0]/.test(s))) return null;
    const file = path.join(dir, ...segments);
    return isUnder(realPath(dir), realPath(file)) ? { root: match[1].toLowerCase(), file } : null;
  }

  function toAssetUrl(filePath) {
    const resolved = realPath(String(filePath || ''));
    for (const [name, dir] of roots()) {
      const rootReal = realPath(dir);
      if (!isUnder(rootReal, resolved)) continue;
      const rel = path.relative(rootReal, resolved).split(path.sep).map(encodeURIComponent).join('/');
      return `${ASSET_SCHEME}://${name}/${rel}`;
    }
    return null;
  }

  return { isPathInsideAllowedRoots, isPathInsidePreviewCache: isPathInsideAllowedRoots, resolveAssetUrl, toAssetUrl };
}

module.exports = { createFileConfinement, ASSET_SCHEME };
