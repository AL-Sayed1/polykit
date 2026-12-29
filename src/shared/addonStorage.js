// PolyKit shared: an addon's own small storage in its page scripts (api.storage).
// Values are JSON, kept in the page's localStorage under "pk-addon:<id>:<key>", so the app window and PolyKit's other
// windows (the desktop Kip and the Kip panel) see the same values. When the person removes an addon, PolyKit forgets
// every key under its prefix at the next start (forget()), so an addon's page data goes with it.
// Loaded as a plain script (window.PolyKitAddonStorage) and with require() by the addon skill's test harness.
(function attachAddonStorage(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PolyKitAddonStorage = api;
})(typeof window !== 'undefined' ? window : globalThis, () => {
  const ID_RE = /^[a-z][a-z0-9-]{0,39}$/;
  const MAX_KEY = 100;
  const MAX_VALUE = 512 * 1024; // characters of JSON for one value
  const MAX_TOTAL = 2 * 1024 * 1024; // characters of JSON for all of one addon's values

  const prefixFor = (id) => `pk-addon:${id}:`;

  function checkKey(key) {
    const k = String(key ?? '');
    if (!k || k.length > MAX_KEY) throw new Error(`api.storage keys are 1 to ${MAX_KEY} characters (got ${JSON.stringify(key)})`);
    return k;
  }

  function ownKeys(ls, prefix) {
    const out = [];
    if (!ls) return out;
    for (let i = 0; i < ls.length; i += 1) {
      const k = ls.key(i);
      if (k && k.startsWith(prefix)) out.push(k);
    }
    return out;
  }

  const arriving = new Map(); // id -> the addon's functions that hear of values from elsewhere

  /**
   * The api.storage object for one addon. ls is the page's localStorage (or a stand-in with the same methods);
   * onListen(id) runs when the addon asks to hear of values that arrive.
   */
  function create(id, ls, { onListen = () => {} } = {}) {
    if (!ID_RE.test(String(id || ''))) throw new Error('api.storage needs an addon id');
    const prefix = prefixFor(id);
    const used = () => ownKeys(ls, prefix).reduce((n, k) => n + String(ls.getItem(k) || '').length, 0);
    return Object.freeze({
      /** The saved value for key (a copy), or fallback when there is none or it cannot be read. */
      get(key, fallback = null) {
        const raw = ls ? ls.getItem(prefix + checkKey(key)) : null;
        if (raw == null) return fallback;
        try {
          return JSON.parse(raw);
        } catch {
          return fallback;
        }
      },
      /** Saves a JSON value under key. undefined or null removes it. Returns true when saved. */
      set(key, value) {
        const k = prefix + checkKey(key);
        if (!ls) return false;
        if (value === undefined || value === null) {
          ls.removeItem(k);
          return true;
        }
        let raw;
        try {
          raw = JSON.stringify(value);
        } catch {
          raw = undefined;
        }
        if (typeof raw !== 'string') throw new Error(`api.storage.set("${key}"): the value must be JSON (plain objects, arrays, strings, numbers, true/false)`);
        if (raw.length > MAX_VALUE) throw new Error(`api.storage.set("${key}"): the value is ${raw.length} characters of JSON; one value can be ${MAX_VALUE}. Keep big files with api.data.writeJson in your main module.`);
        const before = String(ls.getItem(k) || '').length;
        if (used() - before + raw.length > MAX_TOTAL) throw new Error(`api.storage.set("${key}"): your addon's storage would pass ${MAX_TOTAL} characters. Keep big files with api.data.writeJson in your main module.`);
        try {
          ls.setItem(k, raw);
        } catch {
          return false;
        }
        return true;
      },
      /** Removes key. Returns true when it was there. */
      remove(key) {
        const k = prefix + checkKey(key);
        if (!ls || ls.getItem(k) == null) return false;
        ls.removeItem(k);
        return true;
      },
      /** Your saved keys. */
      keys() {
        return ownKeys(ls, prefix).map((k) => k.slice(prefix.length)).sort();
      },
      /** Removes all of your keys. */
      clear() {
        for (const k of ownKeys(ls, prefix)) ls.removeItem(k);
      },
      /** fn(keys) runs when values from another computer took the place of yours, so they need not wait for the window to load again. */
      onArrive(fn) {
        if (typeof fn !== 'function') throw new Error('storage.onArrive needs a function');
        if (!arriving.has(id)) arriving.set(id, new Set());
        arriving.get(id).add(fn);
        onListen(id);
        return () => arriving.get(id).delete(fn);
      },
    });
  }

  /** Removes every key of the given (removed) addons. Returns how many keys were removed. */
  function forget(ids, ls) {
    let n = 0;
    for (const id of Array.isArray(ids) ? ids : []) {
      if (!ID_RE.test(String(id || ''))) continue;
      for (const k of ownKeys(ls, prefixFor(id))) {
        ls.removeItem(k);
        n += 1;
      }
    }
    return n;
  }

  const sorted = (v) => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
  const says = (v) => JSON.stringify(sorted(v ?? null));

  /**
   * Values brought from elsewhere (main/addonArrivals.js): { id: { key: { value, was } } }. One goes in only where the
   * storage still holds what it is meant to replace. Returns the keys that did: { id: [keys] }.
   */
  function arrive(arrived, ls) {
    const out = {};
    for (const [id, values] of Object.entries(arrived || {})) {
      if (!ID_RE.test(id)) continue;
      const own = create(id, ls);
      const keys = [];
      for (const [key, { value, was }] of Object.entries(values || {})) {
        try {
          const here = says(own.get(key));
          if (here === says(value) || (here === says(was) && own.set(key, value))) keys.push(key);
        } catch {
          // too large for this computer: it stays as it is
        }
      }
      if (!keys.length) continue;
      out[id] = keys;
      for (const fn of [...(arriving.get(id) || [])]) {
        try {
          fn([...keys]);
        } catch (err) {
          console.error(`[addon ${id}] storage.onArrive:`, err);
        }
      }
    }
    return out;
  }

  return Object.freeze({ create, forget, arrive, prefixFor, MAX_KEY, MAX_VALUE, MAX_TOTAL });
});
