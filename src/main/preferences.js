'use strict';

// api.preferences for addons' main modules: the choices that are about the person (shared/preferences.js), read and
// written in one place. Most are in config.json. Some the app page keeps itself (the sidebar, the calendar's view, an
// addon's theme): it tells what it has when it opens and after a change, and this keeps a copy in preferences.json, so
// they can be read with no window open. What is written for the page waits there until the page has taken it.
const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('util');
const { CONFIG, PAGE, NAMES, MAX_PAGE_VALUE } = require('../shared/preferences');
const { writeJsonAtomic } = require('../services/storage/atomicJson');

const THEME_ID = /^[a-z0-9][a-z0-9._:-]{0,120}$/i;
const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
const at = (cfg, steps) => steps.reduce((v, step) => v?.[step], cfg);
/** Lists of hours or decks mean the same in any order. */
const inOrder = (v) => (Array.isArray(v) ? [...v].sort() : v);
const base = (v) => (['light', 'dark'].includes(v) ? v : 'system');

/**
 * `shortcuts` is the shortcut service; `sendToPage(values)` hands values to the open app page. saveWith(fn) sets how
 * settings are saved once everything they reach is there (ipc/settings.js), until then they only go to the file.
 */
function createPreferences({ dataDir, store, shortcuts, sendToPage = () => false, log = null }) {
  let apply = (partial) => store.saveConfig(partial);
  const file = path.join(dataDir, 'preferences.json');
  const listeners = new Set();
  let page = null; // { values, waiting }: what the page has, and what it has yet to take

  function load() {
    if (page) return page;
    let saved = null;
    try {
      saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      // the page has not said anything yet
    }
    page = { values: plain(saved?.values) ? saved.values : null, waiting: plain(saved?.waiting) ? saved.waiting : {} };
    return page;
  }
  const keep = () => writeJsonAtomic(file, page, { mode: 0o600 });

  /** Only values of names the page keeps, small enough, with what is usual as null. */
  function cleanPage(values) {
    const out = {};
    for (const [name, value] of Object.entries(plain(values) ? values : {})) {
      if (name === 'look') {
        if (value === '' || (typeof value === 'string' && THEME_ID.test(value))) out.look = value;
        continue;
      }
      if (!Object.hasOwn(PAGE, name)) continue;
      const text = JSON.stringify(value ?? null);
      if (text.length > MAX_PAGE_VALUE || (PAGE[name].text && value != null && typeof value !== 'string')) continue;
      out[name] = value == null || isDeepStrictEqual(value, PAGE[name].usual) ? null : JSON.parse(text);
    }
    return out;
  }

  /** { ready, values }: null is a choice nobody changed. Before the page has opened once, its part is not known. */
  function read() {
    const cfg = store.loadConfig();
    const usual = store.getDefaultConfig();
    const { values: has, waiting } = load();
    const kept = { ...has, ...waiting };
    const theme = { base: base(cfg.theme), look: kept.look || '' };
    const values = {
      theme: theme.base === 'system' && !theme.look ? null : theme,
      shortcuts: shortcuts.saved(),
    };
    for (const [name, steps] of Object.entries(CONFIG)) {
      const value = at(cfg, steps);
      values[name] = isDeepStrictEqual(inOrder(value), inOrder(at(usual, steps))) ? null : structuredClone(value);
    }
    for (const name of Object.keys(PAGE)) values[name] = structuredClone(kept[name] ?? null);
    return { ready: Boolean(has), values };
  }

  /** Writes the given names; null puts one back to how PolyKit comes. `shortcuts` changes only the ones named in it. */
  function write(values) {
    if (!plain(values)) throw new Error('preferences.write needs { name: value }');
    for (const name of Object.keys(values)) if (!NAMES.includes(name)) throw new Error(`There is no preference "${name}"`);
    const usual = store.getDefaultConfig();
    const partial = {};
    const forPage = {};
    for (const [name, value] of Object.entries(values)) {
      if (name === 'theme') {
        partial.theme = base(value?.base);
        forPage.look = value?.look || '';
      } else if (name === 'shortcuts') {
        if (plain(value)) shortcuts.bring(value);
      } else if (Object.hasOwn(CONFIG, name)) {
        const steps = CONFIG[name];
        const next = value ?? at(usual, steps);
        if (steps.length === 1) partial[steps[0]] = next;
        else partial[steps[0]] = { ...partial[steps[0]], [steps[1]]: next };
      } else forPage[name] = value;
    }
    if (Object.keys(partial).length) apply(partial);
    const clean = cleanPage(forPage);
    if (Object.keys(clean).length) {
      load();
      page.waiting = { ...page.waiting, ...clean };
      keep();
      sendToPage(page.waiting);
    }
    changed();
  }

  /** The app page says what it has. Answers what it should take first; those are not its own answers yet. */
  function fromPage({ values, took = null } = {}) {
    load();
    const before = page;
    const waiting = { ...page.waiting };
    // Taken, unless something newer came for the same place meanwhile.
    for (const [name, value] of Object.entries(plain(took) ? took : {})) if (isDeepStrictEqual(waiting[name], value)) delete waiting[name];
    page = { values: { ...page.values, ...cleanPage(values) }, waiting };
    if (!isDeepStrictEqual(before, page)) keep();
    changed();
    return waiting;
  }

  let told = null;
  /** Tells listeners when a choice is not what it was. Called after anything that may have changed one. */
  function changed() {
    if (!listeners.size) return;
    const now = read();
    if (isDeepStrictEqual(now, told)) return;
    told = now;
    for (const fn of listeners) {
      try {
        fn();
      } catch (err) {
        log?.warn?.('addons', 'preferences.onChange failed', err);
      }
    }
  }

  /** The part one addon gets. `cleanups` collects what to undo when it stops. */
  const apiFor = (cleanups = []) => ({
    read,
    write: async (values) => write(values),
    onChange(fn) {
      if (typeof fn !== 'function') throw new Error('onChange needs a function');
      told = read();
      const listener = () => fn();
      listeners.add(listener);
      const off = () => listeners.delete(listener);
      cleanups.push(off);
      return off;
    },
  });

  return { read, write, fromPage, changed, apiFor, saveWith: (fn) => { apply = fn; } };
}

module.exports = { createPreferences };
