'use strict';

// Importers and exporters that main modules add (api.content.addImporter / addExporter). They show up in the Study
// Hub's and Notes' Import and Export menus; PolyKit picks the files in its own dialogs, so an addon sees only the
// bytes of the file the person chose.
const fs = require('fs');
const path = require('path');

const TARGETS = ['deck', 'note'];
const MAX_BYTES = 100 * 1024 * 1024; // all chosen files together
const MAX_FILES = 2000;
const MAX_SCANNED = 20000; // entries looked at in a chosen folder
const ID_RE = /^[a-z][a-z0-9-]{0,39}$/;
const EXT_RE = /^[a-z0-9]{1,12}$/;

const extensionOf = (value, label) => {
  const ext = String(value || '').replace(/^\./, '').toLowerCase();
  if (!EXT_RE.test(ext)) throw new Error(`${label} must be a file extension, like "csv"`);
  return ext;
};

/**
 * The files under `folder` with one of `extensions`: [{ file, path }], path relative with "/". Links and hidden
 * entries are left alone, so nothing outside the chosen folder is read.
 */
function filesIn(folder, extensions) {
  const out = [];
  let scanned = 0;
  const walk = (dir, prefix) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      scanned += 1;
      if (scanned > MAX_SCANNED || out.length > MAX_FILES) return;
      if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
      const file = path.join(dir, entry.name);
      const rel = `${prefix}${entry.name}`;
      if (entry.isDirectory()) walk(file, `${rel}/`);
      else if (entry.isFile() && extensions.includes(path.extname(entry.name).slice(1).toLowerCase())) out.push({ file, path: rel });
    }
  };
  walk(folder, '');
  if (scanned > MAX_SCANNED) throw new Error('That folder holds too much. Choose a smaller one.');
  return out;
}

/** The chosen files read for an importer, within the limits. */
function readFiles(chosen) {
  if (chosen.length > MAX_FILES) throw new Error(`Too many files (${MAX_FILES} at most).`);
  let total = 0;
  for (const { file } of chosen) {
    const stat = fs.statSync(file);
    if (!stat.isFile()) throw new Error('Choose files, not folders.');
    total += stat.size;
    if (total > MAX_BYTES) throw new Error('That is too much to import at once (100 MB at most).');
  }
  return chosen.map(({ file, path: rel }) => ({ name: path.basename(file), path: rel, bytes: fs.readFileSync(file) }));
}

function createAddonTransfers({ getMainWindow = () => null, dialog = null, onChange = () => {} }) {
  const importers = new Map();
  const exporters = new Map();

  function add(map, addonId, def, extra, method) {
    const id = String(def?.id || '');
    if (!ID_RE.test(id)) throw new Error(`content.${method}: id must be lower-case letters, digits and dashes`);
    if (!TARGETS.includes(def.for)) throw new Error(`content.${method}: for is 'deck' or 'note'`);
    if (typeof def.run !== 'function') throw new Error(`content.${method} needs run()`);
    const key = `${addonId}:${id}`;
    if (map.has(key)) throw new Error(`content.${method}: "${id}" is already added`);
    const entry = { addonId, id, label: String(def.label || id).slice(0, 60), for: def.for, run: def.run, ...extra };
    map.set(key, entry);
    onChange();
    return () => {
      if (map.get(key) !== entry) return;
      map.delete(key);
      onChange();
    };
  }

  function addImporter(addonId, def = {}) {
    const extensions = (Array.isArray(def.extensions) ? def.extensions : []).map((e) => extensionOf(e, 'content.addImporter: each of extensions'));
    if (!extensions.length) throw new Error('content.addImporter needs extensions, like ["csv"]');
    return add(importers, addonId, def, { extensions, folder: def.folder === true }, 'addImporter');
  }

  const addExporter = (addonId, def = {}) => add(exporters, addonId, def, { extension: extensionOf(def.extension, 'content.addExporter: extension') }, 'addExporter');

  const describe = (map) => [...map.values()]
    .map(({ addonId, id, label, for: target }) => ({ addonId, id, label, for: target }))
    .sort((a, b) => a.addonId.localeCompare(b.addonId));

  const list = () => ({ importers: describe(importers), exporters: describe(exporters) });

  async function runImport(addonId, id, where) {
    const entry = importers.get(`${addonId}:${id}`);
    if (!entry) return { success: false, message: 'That importer is not available.' };
    const picked = await dialog.showOpenDialog(getMainWindow(), {
      title: entry.label,
      ...(entry.folder
        ? { properties: ['openDirectory'] }
        : { properties: ['openFile', 'multiSelections'], filters: [{ name: entry.label, extensions: entry.extensions }] }),
    });
    if (picked.canceled || !picked.filePaths?.[0]) return { success: false, canceled: true };
    const chosen = entry.folder
      ? filesIn(picked.filePaths[0], entry.extensions)
      : picked.filePaths.map((file) => ({ file, path: path.basename(file) }));
    if (!chosen.length) return { success: false, message: `No .${entry.extensions.join(' or .')} files in that folder.` };
    const notebookId = String(where?.notebookId || '');
    const res = await entry.run({ files: readFiles(chosen), target: { notebookId: /^[\w-]{1,80}$/.test(notebookId) ? notebookId : null } });
    return { success: res?.success !== false, message: String(res?.message || 'Imported').slice(0, 300) };
  }

  async function runExport(addonId, id, ids) {
    const entry = exporters.get(`${addonId}:${id}`);
    if (!entry) return { success: false, message: 'That exporter is not available.' };
    const made = await entry.run({ ids: (Array.isArray(ids) ? ids : []).map(String).slice(0, 500) });
    if (!made?.bytes) return { success: false, message: String(made?.message || 'There was nothing to export.').slice(0, 300) };
    const bytes = Buffer.from(made.bytes);
    if (bytes.length > MAX_BYTES) return { success: false, message: 'The export is too large (100 MB at most).' };
    // Only the name of what the addon suggests: the folder is the person's choice.
    const name = path.basename(String(made.name || `export.${entry.extension}`)).replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').slice(0, 120);
    const picked = await dialog.showSaveDialog(getMainWindow(), {
      title: entry.label,
      defaultPath: name,
      filters: [{ name: entry.label, extensions: [entry.extension] }],
    });
    if (picked.canceled || !picked.filePath) return { success: false, canceled: true };
    // Linux dialogs do not add the extension, and without it the matching importer would not list the file.
    const target = path.extname(picked.filePath) ? picked.filePath : `${picked.filePath}.${entry.extension}`;
    fs.writeFileSync(target, bytes);
    const note = String(made.message || '').slice(0, 300);
    return { success: true, message: `Saved ${path.basename(target)}${note ? `. ${note}` : ''}` };
  }

  return { addImporter, addExporter, list, runImport, runExport };
}

module.exports = { createAddonTransfers, MAX_BYTES };
