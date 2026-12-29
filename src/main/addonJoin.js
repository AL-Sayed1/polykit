'use strict';

// Two versions of what an addon saved, changed apart on two computers, made into one. How is something only the addon
// knows: it says so in join.js, beside its addon.json:
//
//   exports.files = { 'save.json': ({ base, older, newer }) => joined, 'cache.json': 'newer' };
//   exports.settings = { … }; exports.storage = { … };   (api.settings and api.storage, by key)
//   exports.about = { files: { 'save.json': (value) => '12 levels' } };   (a few words, for a person who has to choose)
//
// base is the last version both had, or null when that is not known. Ready-made rules: 'newer' takes the newer one,
// 'keys' goes through an object key by key. The file runs in a thread of its own with a time limit, away from the
// addon's code, so it works while the addon is switched off and can never hold up PolyKit. What fails counts as unsaid.
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');

const FILE = 'join.js';
const PARTS = ['files', 'settings', 'storage'];
const LIMIT_MS = 5000;
const MOST = 20 * 1024 * 1024;

/** Runs in the thread. Its whole text is sent there, so it uses nothing from out here. */
function inThread() {
  const { workerData, parentPort } = require('worker_threads');
  const plain = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
  const kind = (v) => (Array.isArray(v) ? 'list' : v === null ? 'null' : typeof v);
  const says = (v) => JSON.stringify(v, (_, o) => (plain(o) ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]])) : o));
  const byKeys = (base, older, newer) => {
    if (!plain(older) || !plain(newer)) return says(older) === says(base) || newer === undefined ? newer : says(newer) === says(base) ? older : newer;
    const was = plain(base) ? base : {};
    const out = {};
    for (const key of new Set([...Object.keys(newer), ...Object.keys(older)])) {
      const [b, o, n] = [was[key], older[key], newer[key]];
      // Gone on one side: it stays gone unless the other changed it since.
      const value = o === undefined || n === undefined ? (says(o ?? n) === says(b) ? undefined : o ?? n) : byKeys(b, o, n);
      if (value !== undefined) out[key] = value;
    }
    return out;
  };
  const find = (table, name) => {
    if (!table || typeof table !== 'object') return undefined;
    if (Object.hasOwn(table, name)) return table[name];
    const wide = Object.keys(table).filter((k) => k.endsWith('*') && name.startsWith(k.slice(0, -1))).sort((a, b) => b.length - a.length)[0];
    return wide === undefined ? undefined : table[wide];
  };
  const copy = (v) => JSON.parse(JSON.stringify(v ?? null));
  let mod = null;
  let broken = '';
  try {
    mod = require(workerData.file);
  } catch (err) {
    broken = String(err?.message || err);
  }
  const words = (part, name, value) => {
    try {
      return String(find(mod?.about?.[part], name)?.(copy(value)) || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    } catch {
      return '';
    }
  };
  parentPort.postMessage(workerData.items.map(({ part, name, base, older, newer }) => {
    const about = () => ({ about: [words(part, name, older), words(part, name, newer)] });
    if (broken) return { failed: broken, about: ['', ''] };
    const rule = find(mod?.[part], name);
    if (rule === undefined) return about();
    try {
      if (rule === 'newer') return { value: newer, rule };
      if (rule === 'keys') return { value: byKeys(copy(base), copy(older), copy(newer)), rule };
      if (typeof rule !== 'function') throw new Error(`"${name}" needs a function, 'newer' or 'keys'`);
      const value = rule({ base: copy(base), older: copy(older), newer: copy(newer) });
      if (typeof value?.then === 'function') throw new Error(`"${name}": a join gives its answer at once`);
      if (kind(value) !== kind(newer) && kind(value) !== kind(older)) throw new Error(`"${name}": it gave ${kind(value)} for ${kind(newer)}`);
      const text = JSON.stringify(value);
      if (text.length > workerData.most) throw new Error(`"${name}": the result is too large`);
      return { value: JSON.parse(text) };
    } catch (err) {
      return { failed: String(err?.message || err), ...about() };
    }
  }));
}

/**
 * `items`: [{ part: 'files' | 'settings' | 'storage', name, base, older, newer }], values as plain JSON. Resolves to one
 * answer for each: { value, rule? } when it was joined (rule names a ready-made one), or { about: [of older, of newer], failed? } when nobody said how.
 */
function joinData(dir, items, { limit = LIMIT_MS } = {}) {
  const list = items.map(({ part, name, base = null, older, newer }) => {
    if (!PARTS.includes(part) || !name) throw new Error('addons.joinData needs { part, name, base, older, newer }');
    return { part, name: String(name), base, older, newer };
  });
  const unsaid = (failed) => list.map(() => ({ ...(failed ? { failed } : {}), about: ['', ''] }));
  const file = path.join(dir, FILE);
  if (!list.length || !fs.existsSync(file)) return Promise.resolve(unsaid());
  return new Promise((resolve) => {
    const worker = new Worker(`(${inThread})()`, { eval: true, workerData: { file, items: list, most: MOST }, stdout: true, stderr: true });
    let timer = null;
    const done = (answer) => {
      clearTimeout(timer);
      resolve(Array.isArray(answer) && answer.length === list.length ? answer : unsaid('It gave no answer'));
      worker.terminate();
    };
    timer = setTimeout(() => done(unsaid('It took too long')), limit);
    worker.once('message', done);
    worker.once('error', (err) => done(unsaid(String(err?.message || err))));
    worker.once('exit', () => done(null));
  });
}

module.exports = { joinData, FILE };
