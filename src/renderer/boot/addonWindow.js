// PolyKit renderer boot: addons in PolyKit's separate windows (the desktop Kip and the Kip panel).
// Runs last on those pages. It asks the app which running addons bring scripts or styles to this window (manifest
// `windows`, see Help → Addons) and loads them, then calls each addon's init with a small window api. Addon files load
// from polykit-addon://, which these pages allow. Nothing loads in safe mode (no addon is running then).
(function attachPolyKitAddonWindow(pkRoot) {
  const windowName = document.currentScript?.dataset?.window || '';
  const polykit = pkRoot.polykit;
  const inits = new Map();
  const failures = [];

  const loadScript = (src) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`could not load ${src}`));
    document.body.appendChild(s);
  });
  const loadStyle = (href, id) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.addon = id;
    document.head.appendChild(link);
  };

  /** Follows a dotted path ('MESSAGE_BANK.exam') into an object; returns [parent, key]. */
  function walk(rootObj, path) {
    const parts = String(path || '').split('.').filter(Boolean);
    if (!parts.length) throw new Error('A Kip path is empty');
    let node = rootObj;
    for (const part of parts.slice(0, -1)) {
      if (!node || typeof node !== 'object' || !(part in node)) throw new Error(`Kip has no "${path}"`);
      node = node[part];
    }
    return [node, parts[parts.length - 1]];
  }

  function apiFor(id) {
    const Kip = pkRoot.PolyKitKipData || null;
    return Object.freeze({
      id,
      window: windowName,
      /** Calls a handler your main module registered with api.ipc.handle(name, fn). */
      invoke: (name, ...args) => polykit.addons.invoke(id, name, args),
      /** Listens for api.emit(name, payload) from your main module. Returns an unsubscribe function. */
      on(name, fn) {
        if (typeof fn !== 'function') return () => {};
        return polykit.addons.onEvent((evt) => {
          if ((evt?.id ?? evt?.addonId) === id && evt?.name === name) fn(evt.payload);
        });
      },
      /** The theme the app is using (the same PolyKitThemes the app page has). */
      themes: pkRoot.PolyKitThemes || null,
      kip: Object.freeze({
        /** Kip's tables in this window (names, titles, lines), as in src/renderer/kip/data.js. */
        data: Kip,
        /** Adds lines to one of Kip's message banks, e.g. addLines('mug', ['Clink!']). */
        addLines(bank, lines) {
          if (!Kip) return;
          const [parent, key] = walk(Kip.MESSAGE_BANK, bank);
          if (!Array.isArray(parent[key])) parent[key] = [];
          for (const line of lines || []) parent[key].push(Kip.noDashes ? Kip.noDashes(String(line)) : String(line));
        },
        /** Replaces one value, e.g. set('PROGRESSION_TITLES.17.title', 'Lab Icon'). */
        set(path, value) {
          if (!Kip) return;
          const [parent, key] = walk(Kip, path);
          if (!parent || typeof parent !== 'object' || !(key in parent)) throw new Error(`Kip has no "${path}"`);
          parent[key] = value;
        },
      }),
    });
  }

  pkRoot.PolyKitAddonWindow = Object.freeze({
    /** This window: 'kipPet' or 'kipPanel'. */
    name: windowName,
    /** Called by an addon's window script: PolyKitAddonWindow.register('<addon id>', (api) => { ... }). */
    register(id, init) {
      if (typeof init === 'function') inits.set(String(id), init);
    },
    /** Addons whose window files failed to load or start, with why. */
    failures: () => failures.slice(),
  });

  async function loadAll() {
    if (!windowName || !polykit?.addons?.rendererList) return;
    let list = [];
    try {
      const res = await polykit.addons.rendererList(windowName);
      list = res?.success ? res.addons || [] : [];
    } catch {
      return;
    }
    const fromAddon = (url) => /^polykit-addon:\/\//.test(String(url));
    for (const addon of list) {
      try {
        if (![...(addon.scripts || []), ...(addon.styles || [])].every(fromAddon)) throw new Error('addon files must come from polykit-addon://');
        for (const href of addon.styles || []) loadStyle(href, addon.id);
        for (const src of addon.scripts || []) await loadScript(src);
        const init = inits.get(addon.id);
        if (init) await init(apiFor(addon.id));
      } catch (err) {
        // One addon going wrong never stops the window or the other addons.
        failures.push({ id: addon.id, message: String(err?.message || err) });
        console.warn(`PolyKit addon ${addon.id} (${windowName}):`, err);
      }
    }
    document.documentElement.dataset.addonsReady = '1';
  }

  loadAll();
})(typeof window !== 'undefined' ? window : globalThis);
