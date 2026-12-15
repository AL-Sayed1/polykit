// Kip's state adapter (UMD). Callers read and write synchronously against an in-memory copy; the
// main process owns the data (<userData>/companion.json). Without a bridge (Node tests, mock preload)
// it stays in memory.
(function attachPolyKitCompanionStorage(global) {
  'use strict';

  const LEGACY_KEYS = Object.freeze({
    custom: 'polykit_kip_custom_v1',
    ui: 'polykit_companion_ui_v1',
    celebratedLevel: 'polykit_kip_celebrated_level_v1',
    arcadeStats: 'polykit_arcade_stats_v1',
    deadlines: 'polykit_kip_deadline_mentions_v1',
  });
  // Fields that moved here after companion.json first shipped: imported when the file lacks them.
  const LATE_FIELDS = Object.freeze(['deadlines']);
  // Data an older PolyKit wrote for features that have since left it (the arcade of 3.0.4 and older: its scores and
  // the cabinet frame picked in Kip's Customize). PolyKit no longer writes them; an addon may read one
  // (api.kip.retiredData) to carry it over. A dotted name is a field inside a field.
  const RETIRED_FIELDS = Object.freeze(['arcadeStats', 'custom.arcadeFlair']);
  const SAVE_DELAY_MS = 250;

  let cache = {};
  let dirty = new Set();
  let bridge = null;
  let saveTimer = null;

  const clone = (v) => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);

  function get(field) {
    return cache[field] === undefined ? null : clone(cache[field]);
  }

  function flush() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    if (!bridge || !dirty.size) return Promise.resolve();
    const patch = {};
    for (const field of dirty) patch[field] = cache[field];
    dirty = new Set();
    return Promise.resolve(bridge.save(patch)).catch(() => {});
  }

  function set(field, value) {
    if (JSON.stringify(cache[field]) === JSON.stringify(value)) return;
    cache[field] = clone(value);
    dirty.add(field);
    if (bridge && !saveTimer) saveTimer = setTimeout(flush, SAVE_DELAY_MS);
  }

  // One-time import of the values earlier versions kept in localStorage (they are left untouched).
  function readLegacy() {
    const out = {};
    for (const [field, key] of Object.entries(LEGACY_KEYS)) {
      try {
        const raw = global.localStorage.getItem(key);
        if (raw === null || raw === '') continue;
        const value = field === 'celebratedLevel' ? Number(raw) : JSON.parse(raw);
        if (value) out[field] = value;
      } catch { /* unreadable legacy value: skip */ }
    }
    return out;
  }

  /** Loads the stored state. If loading fails nothing is ever written back. */
  async function hydrate(api) {
    if (!api?.get || !api?.save) {
      cache = { ...readLegacy(), ...cache };
      return false;
    }
    let res = await api.get();
    if (!res?.success) return false;
    if (!res.exists) res = await api.save(readLegacy(), { migrate: true });
    else {
      const legacy = readLegacy();
      const late = Object.fromEntries(LATE_FIELDS.filter((f) => legacy[f] && !res.state[f]).map((f) => [f, legacy[f]]));
      if (Object.keys(late).length) res = await api.save(late);
    }
    if (!res?.success) return false;
    const pending = {};
    for (const field of dirty) pending[field] = cache[field];
    cache = { ...res.state, ...pending };
    bridge = api;
    await flush();
    return true;
  }

  function reset() {
    cache = {};
    dirty = new Set();
    bridge = null;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
  }

  const api = { LEGACY_KEYS, RETIRED_FIELDS, get, set, flush, hydrate, reset };

  global.PolyKitCompanionStorage = api;
  global.addEventListener?.('pagehide', () => { flush(); });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
