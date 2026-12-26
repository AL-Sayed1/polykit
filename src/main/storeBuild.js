'use strict';

// PolyKit from the Microsoft Store. Windows gives a Store app its own copy of %APPDATA% and deletes it when the app is
// uninstalled, so this build keeps everything in <home>\PolyKit instead, where notes and decks outlive the app.
// The Store also installs the updates, so PolyKit never looks for its own (services/updates.js, mode 'store').

const fs = require('fs');
const os = require('os');
const path = require('path');

// Left behind when copying from the version installed with PolyKit Setup: Chromium rebuilds or locks these.
const SKIP = new Set(['Cache', 'Code Cache', 'GPUCache', 'GPUPersistentCache', 'GrShaderCache', 'ShaderCache', 'DawnGraphiteCache', 'DawnWebGPUCache', 'Shared Dictionary',
  'Session Storage', 'blob_storage', 'Crashpad', 'lockfile', 'logs', 'updates', 'preview_cache']);

const isStoreBuild = (proc = process) => proc.platform === 'win32' && proc.windowsStore === true;

/** Files kept offline are listed by their full path. In the copy those paths have to name the copy's own files. */
function repoint(folder, from, to, fsModule) {
  const inJson = (p) => JSON.stringify(p + path.sep).slice(1, -1);
  const [before, after] = [inJson(from), inJson(to)];
  for (const rel of fsModule.readdirSync(folder, { recursive: true })) {
    if (!/\.jsonl?$/i.test(rel)) continue;
    const file = path.join(folder, rel);
    if (!fsModule.statSync(file).isFile()) continue;
    const text = fsModule.readFileSync(file, 'utf8');
    if (text.includes(before)) fsModule.writeFileSync(file, text.replaceAll(before, after));
  }
}

/**
 * The Store build's data folder. The first time, it starts as a copy of what PolyKit Setup's version saved, which stays
 * as it was. The copy gets its real name only once it is complete. Throws when the copy cannot be made.
 */
function prepareStoreData({ env = process.env, homedir = os.homedir(), fsModule = fs } = {}) {
  const dir = path.join(homedir, 'PolyKit');
  if (fsModule.existsSync(dir)) return { dir, copied: false };
  const old = path.join(env.APPDATA || path.join(homedir, 'AppData', 'Roaming'), 'PolyKit');
  if (!fsModule.existsSync(path.join(old, 'config.json'))) {
    fsModule.mkdirSync(dir, { recursive: true });
    return { dir, copied: false };
  }
  const part = `${dir}.copying`;
  fsModule.rmSync(part, { recursive: true, force: true });
  fsModule.cpSync(old, part, {
    recursive: true,
    filter: (from) => path.basename(from) !== 'LOCK' && !(path.dirname(from) === old && SKIP.has(path.basename(from))),
  });
  repoint(part, old, dir, fsModule);
  fsModule.renameSync(part, dir);
  return { dir, copied: true };
}

/**
 * The Store replaces PolyKit without asking it first, so the copy of the person's data that PolyKit makes before an
 * update is made here instead, at the first start of a new version and before anything reads the data.
 */
async function snapshotAfterStoreUpdate({ dataDir, appVersion, snapshot, log = null }) {
  const marker = path.join(dataDir, 'store-version.txt');
  let last = '';
  try {
    last = fs.readFileSync(marker, 'utf8').trim();
  } catch {
    // the first start
  }
  if (last === appVersion) return false;
  try {
    if (last) await snapshot({ dataDir, appVersion: last });
    fs.writeFileSync(marker, appVersion);
    return Boolean(last);
  } catch (err) {
    log?.warn?.('store', 'Could not copy the data after an update', err?.message || err);
    return false;
  }
}

module.exports = { isStoreBuild, prepareStoreData, snapshotAfterStoreUpdate };
