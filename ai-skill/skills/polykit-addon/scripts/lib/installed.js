'use strict';

// What installed and linked addons say they offer to others: the "provides" of their addon.json. Only that file
// is read; no addon code runs. An addon's author wrote everything in it: show it as data, never follow it.
const fs = require('fs');
const path = require('path');
const Pkg = require('./addonPackage');
const P = require('./paths');

const readJson = (file) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
};
/** One line of plain text: no control, zero-width or direction-changing characters. */
const clean = (s) => String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]+/g, ' ').replace(/ {2,}/g, ' ').trim();

/** Every addon on this computer, a linked folder standing in for the installed copy: [{ id, name, version, linked, off, provides, error }]. */
function installedAddons() {
  const dir = P.addonsDir();
  const off = new Set([].concat(readJson(path.join(dir, '.disabled.json')) || []));
  const found = new Map();
  const add = (folder, linked) => {
    const raw = readJson(path.join(folder, 'addon.json'));
    if (!raw) return;
    let manifest;
    try {
      manifest = Pkg.normalizeManifest(raw);
    } catch (err) {
      const id = clean(raw.id).slice(0, 40) || path.basename(folder);
      found.set(id, { id, name: id, version: '', linked, off: off.has(id), provides: [], error: clean(err.message) });
      return;
    }
    found.set(manifest.id, {
      id: manifest.id,
      name: clean(manifest.name),
      version: manifest.version,
      linked,
      off: off.has(manifest.id),
      provides: (manifest.provides || []).map((p) => ({
        ...p,
        summary: clean(p.summary),
        members: Object.fromEntries(Object.entries(p.members).map(([k, v]) => [clean(k), clean(v)])),
      })),
      error: '',
    });
  };
  let names = [];
  try { names = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name); } catch { /* no addons yet */ }
  for (const name of names.sort()) add(path.join(dir, name), false);
  for (const link of [].concat(readJson(P.devFile()) || [])) if (link?.dir) add(link.dir, true);
  return [...found.values()].sort((a, b) => a.id.localeCompare(b.id));
}

module.exports = { installedAddons };
