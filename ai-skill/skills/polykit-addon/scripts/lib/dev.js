'use strict';

// `pkaddon dev`: links an addon folder into PolyKit so it loads from the folder itself, then watches it.
// Each saved change is checked first; when the check passes, PolyKit reloads the window (app scripts and
// styles) or restarts (main module, MCP module, addon.json). PolyKit asks once before it loads a new folder.
const fs = require('fs');
const path = require('path');
const { addonsDir, devFile, reloadFile } = require('./paths');
const { check, format } = require('./check');

function readLinks() {
  try {
    const raw = JSON.parse(fs.readFileSync(devFile(), 'utf8'));
    return Array.isArray(raw.links) ? raw.links.filter((l) => l && typeof l.dir === 'string') : [];
  } catch {
    return [];
  }
}

function writeLinks(links) {
  fs.mkdirSync(addonsDir(), { recursive: true });
  fs.writeFileSync(devFile(), `${JSON.stringify({ links }, null, 2)}\n`);
}

function manifestOf(dir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, 'addon.json'), 'utf8'));
  } catch {
    return null;
  }
}

function signal(id, kind, dir) {
  fs.mkdirSync(addonsDir(), { recursive: true });
  fs.writeFileSync(reloadFile(), JSON.stringify({ id, kind, dir, at: Date.now() }));
}

/** Adds (or refreshes) the link for `dir`. Returns { id, added, replacedInstalled }. */
function link(dir) {
  const abs = path.resolve(dir);
  const m = manifestOf(abs);
  if (!m || !m.id) throw new Error(`${abs} has no readable addon.json with an id.`);
  const links = readLinks().filter((l) => path.resolve(l.dir) !== abs && (manifestOf(l.dir) || {}).id !== m.id);
  const existed = readLinks().some((l) => path.resolve(l.dir) === abs);
  links.push({ dir: abs, id: m.id, linkedAt: new Date().toISOString() });
  writeLinks(links);
  return { id: m.id, added: !existed, replacedInstalled: fs.existsSync(path.join(addonsDir(), m.id)) };
}

/** Removes the link for a folder or an addon id. Returns the removed links. */
function unlink(target) {
  const abs = target ? path.resolve(target) : null;
  const links = readLinks();
  const keep = [];
  const removed = [];
  for (const l of links) {
    const id = l.id || (manifestOf(l.dir) || {}).id;
    if (!target || path.resolve(l.dir) === abs || id === target) removed.push({ ...l, id });
    else keep.push(l);
  }
  writeLinks(keep);
  return removed;
}

function list() {
  return readLinks().map((l) => ({ ...l, id: l.id || (manifestOf(l.dir) || {}).id || '?', exists: fs.existsSync(path.join(l.dir, 'addon.json')) }));
}

/** Which reload a change to `rel` needs. */
function kindFor(rel, manifest) {
  const r = rel.split(path.sep).join('/');
  const renderer = new Set([...((manifest.renderer && manifest.renderer.scripts) || []), ...((manifest.renderer && manifest.renderer.styles) || [])]);
  for (const w of Object.values(manifest.windows || {})) for (const f of [...(w.scripts || []), ...(w.styles || [])]) renderer.add(f);
  return renderer.has(r) ? 'renderer' : 'restart';
}

const IGNORED = /(^|[\\/])(\.git|node_modules|dist|\.pkaddon|test|tests)([\\/]|$)|\.pkaddon$|~$|\.swp$/;

/**
 * Links `dir` and watches it until the process ends. log(line) prints. Returns a stop function.
 * opts: { once: true } links and signals without watching (for scripts and tests).
 */
function start(dir, { log = (l) => process.stdout.write(`${l}\n`), once = false } = {}) {
  const abs = path.resolve(dir);
  const first = check(abs);
  if (first.errors) {
    log(format(first));
    log('\nNext step: fix the errors above, then run `pkaddon dev` again. PolyKit only loads an addon that passes the check.');
    return null;
  }
  const res = link(abs);
  signal(res.id, 'restart', abs);
  log(`Linked ${res.id} → ${abs}${res.replacedInstalled ? ` (it is loaded in place of the installed ${res.id} while linked)` : ''}.`);
  log(res.added
    ? 'If PolyKit is open, it asks to restart and load it. If it is closed, it loads the folder the next time it starts.'
    : 'If PolyKit is open, it restarts to load the current files; if not, it loads them when it starts.');
  if (first.warnings) log(`${first.warnings} warning(s): run \`pkaddon check\` to see them.`);
  if (once) return () => {};

  log('Watching for changes. Save a file: app scripts and styles reload the window, anything else restarts PolyKit. Ctrl+C stops watching (the link stays; `pkaddon dev --stop` removes it).');
  let timer = null;
  const changed = new Set();
  const flush = () => {
    const rels = [...changed];
    changed.clear();
    const result = check(abs);
    const stamp = new Date().toLocaleTimeString();
    if (result.errors) {
      log(`\n[${stamp}] ${rels.join(', ')} changed, but the check found errors, so PolyKit was not reloaded:`);
      log(format(result));
      return;
    }
    const m = manifestOf(abs) || {};
    if (m.id && m.id !== res.id) {
      log(`\n[${stamp}] The addon id changed to "${m.id}". Run \`pkaddon dev\` again to link it under the new id.`);
      return;
    }
    const kind = rels.every((r) => kindFor(r, m) === 'renderer') ? 'renderer' : 'restart';
    signal(res.id, kind, abs);
    log(`[${stamp}] ${rels.join(', ')} → ${kind === 'renderer' ? 'window reloaded' : 'PolyKit restarted'}${result.warnings ? ` (${result.warnings} warning(s))` : ''}.`);
  };
  let watcher;
  try {
    watcher = fs.watch(abs, { recursive: true }, (_e, file) => {
      if (!file || IGNORED.test(String(file))) return;
      changed.add(String(file));
      clearTimeout(timer);
      timer = setTimeout(flush, 300);
    });
  } catch (err) {
    log(`Could not watch ${abs}: ${err.message}. Run \`pkaddon dev --once\` after each change instead.`);
    return () => {};
  }
  return () => {
    clearTimeout(timer);
    watcher.close();
  };
}

module.exports = { start, link, unlink, list, signal, kindFor, readLinks };
