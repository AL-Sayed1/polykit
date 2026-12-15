'use strict';

// PolyKit addon package format (.pkaddon).
//
// A .pkaddon file is gzip-compressed JSON:
//   { "format": "polykit-addon", "formatVersion": 1,
//     "manifest": { …addon.json… },
//     "files": { "<relative/path>": { "encoding": "utf8" | "base64", "data": "…" } } }
//
// buildPackage() makes one from a folder (scripts/pack-addon.js), parsePackage() checks one before
// PolyKit stages it, and extractPackage() writes it into <userData>/addons/<id>/ on the next start.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

let renameWithRetry;
try {
  ({ renameWithRetry } = require('./storage/atomicJson'));
} catch {
  // Standalone skill copy (ai-skill/skills/polykit-addon/scripts/lib/addonPackage.js): inline retry for Windows EPERM/EBUSY.
  renameWithRetry = (from, to, maxAttempts = 6) => {
    for (let i = 0; i < maxAttempts; i += 1) {
      try {
        fs.renameSync(from, to);
        return;
      } catch (err) {
        if (!['EPERM', 'EBUSY', 'EACCES'].includes(err?.code) || i === maxAttempts - 1) throw err;
        const waitUntil = Date.now() + 25 * (i + 1);
        while (Date.now() < waitUntil) { /* brief sync backoff */ }
      }
    }
  };
}

const FORMAT = 'polykit-addon';
const FORMAT_VERSION = 1;
const ADDON_ID_RE = /^[a-z][a-z0-9-]{1,39}$/;
const FILE_PATH_RE = /^(?!.*\.\.)(?!\/)[A-Za-z0-9._\-/ ]{1,200}$/;
const MAX_PACKAGE_BYTES = 20 * 1024 * 1024; // compressed
const MAX_UNPACKED_BYTES = 60 * 1024 * 1024;
const MAX_FILES = 2000;
const TEXT_EXT = new Set(['.js', '.cjs', '.mjs', '.json', '.css', '.html', '.md', '.txt', '.svg']);
const VERSION_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const MANIFEST_LIMITS = Object.freeze({
  maxPackageMb: MAX_PACKAGE_BYTES / (1024 * 1024),
  maxUnpackedMb: MAX_UNPACKED_BYTES / (1024 * 1024),
  maxFiles: MAX_FILES,
  maxNameLen: 60,
  maxDescLen: 300,
  maxAuthorLen: 100,
  maxShortcuts: 30,
  maxShortcutLabelLen: 80,
  maxShortcutDescLen: 200,
  maxViewIdLen: 40,
  maxNotifications: 10,
  maxNotifyLabelLen: 60,
  maxNotifyDescLen: 140,
});
const KNOWN_FIELDS = Object.freeze(['id', 'name', 'version', 'description', 'author', 'homepage', 'polykit', 'main', 'mcp', 'renderer', 'windows', 'shortcuts', 'notifications', '$schema']);
const SHORTCUT_FIELDS = Object.freeze(['name', 'label', 'description', 'keys', 'view', 'after']);

function fail(message) {
  const err = new Error(message);
  err.code = 'ADDON_INVALID';
  throw err;
}

function compareVersions(a, b) {
  const pa = String(a || '0').split(/[-+]/)[0].split('.').map((n) => Number(n) || 0);
  const pb = String(b || '0').split(/[-+]/)[0].split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
  }
  return 0;
}

/** `polykit` in the manifest is a minimum version: ">=3.0.0" or "3.0.0". */
function satisfiesPolykitVersion(range, appVersion) {
  if (!range) return true;
  const min = String(range).replace(/^>=\s*/, '').trim();
  if (!VERSION_RE.test(min)) return false;
  return compareVersions(appVersion, min) >= 0;
}

function safeRelPath(p) {
  const rel = String(p || '').replace(/\\/g, '/');
  if (!FILE_PATH_RE.test(rel) || rel.split('/').some((seg) => !seg || seg === '.' || seg === '..')) return null;
  return rel;
}

/** PolyKit's separate windows an addon can bring scripts and styles to (manifest `windows`). */
const ADDON_WINDOWS = ['kipPet', 'kipPanel'];

function stringList(value, field) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) fail(`manifest.${field} must be a list of file paths`);
  return value.map((v) => {
    const rel = safeRelPath(v);
    if (!rel) fail(`manifest.${field} has an unsafe path: ${v}`);
    return rel;
  });
}

const SHORTCUT_NAME_RE = /^[a-z][a-z0-9-]{0,39}$/;
const ACCEL_RE = /^[A-Za-z0-9+[\]\\,./;'`=-]{0,40}$/;

function keysField(keys, where) {
  if (keys === undefined || keys === null || keys === '') return '';
  if (typeof keys === 'string') {
    if (!ACCEL_RE.test(keys)) fail(`${where} must look like "Mod+Shift+K".`);
    return keys;
  }
  if (typeof keys === 'object' && !Array.isArray(keys)) {
    const win = keys.win === undefined ? '' : String(keys.win);
    const mac = keys.mac === undefined ? '' : String(keys.mac);
    if (!ACCEL_RE.test(win) || !ACCEL_RE.test(mac)) fail(`${where} must look like "Mod+Shift+K".`);
    return { win, mac };
  }
  return fail(`${where} must be keys like "Mod+Shift+K" or { "win": …, "mac": … }.`);
}

/** manifest.shortcuts: [{ name, label, description?, keys?, view?, after? }] — actions listed in Settings → Shortcuts. */
function shortcutList(raw) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail('manifest.shortcuts must be a list.');
  if (raw.length > 30) fail('manifest.shortcuts can list 30 shortcuts at most.');
  const names = new Set();
  return raw.map((s, i) => {
    const name = String(s?.name || '');
    if (!SHORTCUT_NAME_RE.test(name)) fail(`manifest.shortcuts[${i}].name must be lower-case letters, digits and dashes.`);
    if (names.has(name)) fail(`manifest.shortcuts lists "${name}" twice.`);
    names.add(name);
    const label = String(s.label || '').trim();
    if (!label || label.length > 80) fail(`manifest.shortcuts[${i}].label is required (80 characters at most).`);
    const view = s.view === undefined ? '' : String(s.view);
    if (view && !/^[a-z][a-z0-9-]{0,40}$/.test(view)) fail(`manifest.shortcuts[${i}].view is not a view id.`);
    const after = String(s.after || '');
    if (after && (!view || !/^[a-z]+\.[a-zA-Z0-9.]+$/.test(after))) fail(`manifest.shortcuts[${i}].after needs a view and a built-in shortcut id such as "view.calendar".`);
    return { name, label, description: String(s.description || '').slice(0, 200), keys: keysField(s.keys, `manifest.shortcuts[${i}].keys`), view, ...(after ? { after } : {}) };
  });
}

/**
 * manifest.notifications: [{ id, label, description?, default? }] — the addon's own alert types. Each gets a switch in
 * Settings → Notifications (on unless default is false), and api.notify(title, body, { category: id }) follows it.
 */
function notificationList(raw) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) fail('manifest.notifications must be a list.');
  if (raw.length > 10) fail('manifest.notifications can list 10 alert types at most.');
  const ids = new Set();
  return raw.map((n, i) => {
    const id = String(n?.id || '');
    if (!SHORTCUT_NAME_RE.test(id)) fail(`manifest.notifications[${i}].id must be lower-case letters, digits and dashes.`);
    if (ids.has(id)) fail(`manifest.notifications lists "${id}" twice.`);
    ids.add(id);
    const label = String(n.label || '').trim();
    if (!label || label.length > 60) fail(`manifest.notifications[${i}].label is required (60 characters at most).`);
    return { id, label, description: String(n.description || '').trim().slice(0, 140), default: n.default !== false };
  });
}

/** Validates and normalizes an addon manifest (addon.json). Throws ADDON_INVALID with a readable message. */
function normalizeManifest(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) fail('The addon has no manifest.');
  const id = String(raw.id || '');
  if (!ADDON_ID_RE.test(id)) fail('manifest.id must be 2–40 lowercase letters, digits or dashes, starting with a letter.');
  const name = String(raw.name || '').trim();
  if (!name || name.length > 60) fail('manifest.name is required (60 characters at most).');
  const version = String(raw.version || '');
  if (!VERSION_RE.test(version)) fail('manifest.version must look like 1.0.0.');
  const out = {
    id,
    name,
    version,
    description: String(raw.description || '').slice(0, 300),
    author: String(raw.author || '').slice(0, 100),
    homepage: /^https:\/\//i.test(String(raw.homepage || '')) ? String(raw.homepage) : '',
    polykit: raw.polykit ? String(raw.polykit) : '',
    main: raw.main ? safeRelPath(raw.main) || fail('manifest.main has an unsafe path.') : '',
    mcp: raw.mcp ? safeRelPath(raw.mcp) || fail('manifest.mcp has an unsafe path.') : '',
    renderer: {
      scripts: stringList(raw.renderer?.scripts, 'renderer.scripts'),
      styles: stringList(raw.renderer?.styles, 'renderer.styles'),
    },
  };
  // Scripts and styles for PolyKit's own separate windows (the desktop Kip and the Kip panel).
  out.windows = {};
  const rawWindows = raw.windows && typeof raw.windows === 'object' ? raw.windows : {};
  for (const name of Object.keys(rawWindows)) {
    if (!ADDON_WINDOWS.includes(name)) fail(`manifest.windows: "${name}" is not a PolyKit window (${ADDON_WINDOWS.join(', ')}).`);
    out.windows[name] = {
      scripts: stringList(rawWindows[name]?.scripts, `windows.${name}.scripts`),
      styles: stringList(rawWindows[name]?.styles, `windows.${name}.styles`),
    };
  }
  out.shortcuts = shortcutList(raw.shortcuts);
  out.notifications = notificationList(raw.notifications);
  const windowFiles = (kind) => Object.values(out.windows).flatMap((w) => w[kind]);
  for (const rel of [out.main, out.mcp, ...out.renderer.scripts, ...windowFiles('scripts')]) {
    if (rel && !/\.(c?js)$/.test(rel)) fail(`${rel} must be a .js file.`);
  }
  for (const rel of [...out.renderer.styles, ...windowFiles('styles')]) {
    if (!rel.endsWith('.css')) fail(`${rel} must be a .css file.`);
  }
  return out;
}

/** Reads a .pkaddon buffer → { manifest, files: Map<rel, Buffer> }. */
function parsePackage(buffer, { appVersion = '0.0.0' } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) fail('The file is empty.');
  if (buffer.length > MAX_PACKAGE_BYTES) fail('The addon file is larger than 20 MB.');
  let json;
  try {
    json = JSON.parse(zlib.gunzipSync(buffer, { maxOutputLength: MAX_UNPACKED_BYTES * 2 }).toString('utf8'));
  } catch {
    fail('This is not a PolyKit addon file (.pkaddon).');
  }
  if (!json || json.format !== FORMAT) fail('This is not a PolyKit addon file (.pkaddon).');
  if (Number(json.formatVersion) !== FORMAT_VERSION) fail('This addon was made for a different version of PolyKit.');
  const manifest = normalizeManifest(json.manifest);
  if (!satisfiesPolykitVersion(manifest.polykit, appVersion)) {
    fail(`${manifest.name} needs PolyKit ${manifest.polykit.replace(/^>=\s*/, '')} or newer.`);
  }
  const entries = json.files && typeof json.files === 'object' ? Object.entries(json.files) : [];
  if (entries.length > MAX_FILES) fail('The addon has too many files.');
  const files = new Map();
  let total = 0;
  for (const [p, entry] of entries) {
    const rel = safeRelPath(p);
    if (!rel) fail(`The addon has an unsafe file path: ${p}`);
    if (rel === 'addon.json') continue; // written from the checked manifest
    if (!entry || typeof entry.data !== 'string') fail(`${rel} has no content.`);
    const buf = entry.encoding === 'base64' ? Buffer.from(entry.data, 'base64') : Buffer.from(entry.data, 'utf8');
    total += buf.length;
    if (total > MAX_UNPACKED_BYTES) fail('The addon is larger than 60 MB unpacked.');
    files.set(rel, buf);
  }
  const windowFiles = Object.values(manifest.windows || {}).flatMap((w) => [...w.scripts, ...w.styles]);
  for (const rel of [manifest.main, manifest.mcp, ...manifest.renderer.scripts, ...manifest.renderer.styles, ...windowFiles]) {
    if (rel && !files.has(rel)) fail(`The manifest names ${rel}, but the addon does not include it.`);
  }
  return { manifest, files };
}

function walk(dir, base = dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.') || ent.name === 'node_modules') continue;
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(abs, base, out);
    else if (ent.isFile()) out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out;
}

/** Builds a .pkaddon buffer from a folder that holds addon.json. `include` limits the files (default: all). */
function buildPackage(folder, { include = null } = {}) {
  const manifestPath = path.join(folder, 'addon.json');
  if (!fs.existsSync(manifestPath)) fail(`${folder} has no addon.json.`);
  const manifest = normalizeManifest(JSON.parse(fs.readFileSync(manifestPath, 'utf8')));
  const rels = (include || walk(folder)).map((p) => safeRelPath(p) || fail(`Unsafe path: ${p}`));
  const files = {};
  for (const rel of rels.sort()) {
    if (rel === 'addon.json') continue;
    const buf = fs.readFileSync(path.join(folder, rel));
    files[rel] = TEXT_EXT.has(path.extname(rel).toLowerCase())
      ? { encoding: 'utf8', data: buf.toString('utf8') }
      : { encoding: 'base64', data: buf.toString('base64') };
  }
  const payload = { format: FORMAT, formatVersion: FORMAT_VERSION, manifest, files };
  return zlib.gzipSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 9 });
}

/** Writes a parsed package into `targetDir` (replacing it safely). */
function extractPackage({ manifest, files }, targetDir) {
  const tmp = `${targetDir}.installing`;
  const backup = `${targetDir}.replacing`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.rmSync(backup, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  for (const [rel, buf] of files) {
    const abs = path.join(tmp, ...rel.split('/'));
    if (!abs.startsWith(tmp + path.sep)) fail(`Unsafe path: ${rel}`);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, buf);
  }
  fs.writeFileSync(path.join(tmp, 'addon.json'), JSON.stringify(manifest, null, 2));
  const hadOld = fs.existsSync(targetDir);
  if (hadOld) renameWithRetry(targetDir, backup);
  try {
    renameWithRetry(tmp, targetDir);
  } catch (err) {
    if (hadOld && fs.existsSync(backup) && !fs.existsSync(targetDir)) {
      try { renameWithRetry(backup, targetDir); } catch { /* best-effort restore */ }
    }
    throw err;
  }
  if (hadOld) fs.rmSync(backup, { recursive: true, force: true });
}

module.exports = {
  ADDON_WINDOWS,
  FORMAT,
  FORMAT_VERSION,
  ADDON_ID_RE,
  FILE_PATH_RE,
  VERSION_RE,
  SHORTCUT_NAME_RE,
  ACCEL_RE,
  MAX_PACKAGE_BYTES,
  MAX_UNPACKED_BYTES,
  MAX_FILES,
  MANIFEST_LIMITS,
  KNOWN_FIELDS,
  SHORTCUT_FIELDS,
  normalizeManifest,
  parsePackage,
  buildPackage,
  extractPackage,
  safeRelPath,
  compareVersions,
  satisfiesPolykitVersion,
};
