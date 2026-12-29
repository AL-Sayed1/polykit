// The choices this page keeps itself (shared/preferences.js, PAGE): it tells the main process what it has when it opens
// and after a change, and takes what an addon brought from elsewhere. What shows one of them hears of it with onTake.
(function attachPagePreferences(root) {
  'use strict';

  const { PAGE } = root.PolyKitPreferences || {};
  const WAIT_MS = 300;
  const takers = new Map(); // name -> fn(value)
  let timer = null;

  function readOne({ key, text }) {
    try {
      const raw = root.localStorage.getItem(key);
      return raw === null || text ? raw : JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function readAll() {
    const values = Object.fromEntries(Object.entries(PAGE).map(([name, at]) => [name, readOne(at)]));
    return { ...values, look: root.PolyKitThemes?.picked() || '' };
  }

  async function take(values) {
    for (const [name, value] of Object.entries(values || {})) {
      if (name === 'look') await root.PolyKitThemes?.take(value);
      if (!Object.hasOwn(PAGE, name)) continue;
      const { key, text } = PAGE[name];
      try {
        if (value === null) root.localStorage.removeItem(key);
        else root.localStorage.setItem(key, text ? value : JSON.stringify(value));
        takers.get(name)?.(value);
      } catch (err) {
        console.warn(`[preferences] ${name}`, err);
      }
    }
  }

  /** Tells what is here, then takes what is waiting, until nothing is. */
  async function tell() {
    if (timer) root.clearTimeout(timer);
    timer = null;
    const page = root.polykit?.preferences?.page;
    if (!page) return;
    let took = null;
    for (let turn = 0; turn < 5; turn += 1) {
      const waiting = await page({ values: readAll(), took });
      if (!Object.keys(waiting || {}).length) return;
      await take(waiting);
      took = waiting;
    }
  }
  const soon = () => {
    if (!timer) timer = root.setTimeout(() => tell().catch(() => {}), WAIT_MS);
  };

  const keys = new Set(Object.values(PAGE || {}).map((at) => at.key));

  root.PolyKitPagePreferences = {
    /** One of the page's saved values was written: only the ones listed count. */
    changed: (key) => { if (keys.has(key)) soon(); },
    /** fn(value) shows a value that came from elsewhere; null means the usual one. */
    onTake: (name, fn) => takers.set(name, fn),
    start() {
      root.PolyKitThemes?.onChange?.(soon);
      root.polykit?.preferences?.onTake?.(() => tell().catch(() => {}));
      return tell().catch(() => {});
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
