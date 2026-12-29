// Addon themes (Help → Addons → "Themes"). An addon registers a theme: a base (light or dark) plus CSS colour
// variables. It shows up as its own card in Settings → Appearance next to Light, Dark and System.
// The picked theme is kept in localStorage, so every PolyKit window (the main window, Kip and the Kip panel)
// applies it before first paint and follows changes, even windows that never load the addon's code.
(function attachPolyKitThemes(root) {
  'use strict';
  const KEY = 'polykit.addonTheme.v1';
  // The theme the person picked whose addon is off, gone or not here yet. It comes back with its addon.
  const AWAY_KEY = 'polykit.addonThemeAway.v1';
  const VAR_RE = /^--[a-z0-9-]{1,60}$/i;
  const doc = () => root.document;
  const themes = new Map(); // id -> { id, label, base, vars, swatch }
  const listeners = new Set();
  let applied = null; // { id, base, vars }

  function read() {
    try {
      const raw = JSON.parse(root.localStorage.getItem(KEY) || 'null');
      if (!raw || typeof raw.id !== 'string' || !raw.vars || typeof raw.vars !== 'object') return null;
      return { id: raw.id, base: raw.base === 'light' ? 'light' : 'dark', vars: raw.vars };
    } catch {
      return null;
    }
  }

  function cleanVars(vars) {
    const out = {};
    for (const [k, v] of Object.entries(vars || {})) {
      const val = String(v ?? '').trim();
      if (VAR_RE.test(k) && val && val.length <= 200 && !/[;{}<>]/.test(val)) out[k] = val;
    }
    return out;
  }

  /** Puts a theme's variables on <html> (or takes them off with null). Does not save. */
  function paint(next) {
    const html = doc()?.documentElement;
    if (!html) return;
    if (applied) for (const k of Object.keys(applied.vars)) html.style.removeProperty(k);
    applied = next || null;
    if (applied) {
      for (const [k, v] of Object.entries(applied.vars)) html.style.setProperty(k, v);
      html.setAttribute('data-pk-theme', applied.id);
    } else {
      html.removeAttribute('data-pk-theme');
    }
    markCards();
    for (const fn of listeners) {
      try { fn(applied ? applied.id : null); } catch (err) { console.error(err); }
    }
  }

  function markCards() {
    const cards = doc()?.getElementById('settings-theme-cards');
    if (!cards) return;
    const id = applied?.id || null;
    cards.querySelectorAll('button[data-addon-theme]').forEach((b) => b.classList.toggle('active', b.dataset.addonTheme === id));
    if (id) cards.querySelectorAll('button[data-theme-val]').forEach((b) => b.classList.remove('active'));
  }

  function away() {
    try {
      return root.localStorage.getItem(AWAY_KEY) || '';
    } catch {
      return '';
    }
  }
  function setAway(id) {
    try {
      if (id) root.localStorage.setItem(AWAY_KEY, id);
      else root.localStorage.removeItem(AWAY_KEY);
    } catch {
      // storage off: the theme does not come back by itself
    }
  }

  /** Picks an addon theme by id (null goes back to PolyKit's own Light, Dark or System). */
  async function use(id) {
    const t = id ? themes.get(id) : null;
    if (id && !t) return false;
    setAway('');
    return show(t);
  }

  /** PolyKit's own theme until the addon of theme `id` is there. */
  function wait(id) {
    setAway(id);
    return show(null);
  }

  async function show(t) {
    try {
      if (t) root.localStorage.setItem(KEY, JSON.stringify({ id: t.id, base: t.base, vars: t.vars }));
      else root.localStorage.removeItem(KEY);
    } catch {
      // storage full or off: still paint this window
    }
    if (t) {
      const setTheme = root.PolyKitApp?.setTheme || root.polykit?.theme?.set;
      if (typeof root.PolyKitThemes._setBase === 'function') await root.PolyKitThemes._setBase(t.base);
      else if (typeof setTheme === 'function') await setTheme(t.base);
    }
    paint(t ? { id: t.id, base: t.base, vars: t.vars } : null);
    return true;
  }

  function addCard(t) {
    const cards = doc()?.getElementById('settings-theme-cards');
    if (!cards || cards.querySelector(`button[data-addon-theme="${CSS.escape(t.id)}"]`)) return;
    const b = doc().createElement('button');
    b.type = 'button';
    b.className = 'theme-swatch-card';
    b.dataset.addonTheme = t.id;
    b.title = t.label;
    const bg = t.swatch.background || t.vars['--bg-canvas'] || (t.base === 'light' ? '#F6F2EB' : '#141210');
    const fg = t.swatch.text || t.vars['--text-primary'] || (t.base === 'light' ? '#1F1A15' : '#F4EFE8');
    b.style.background = bg;
    b.style.color = fg;
    const bars = doc().createElement('div');
    bars.className = 'theme-swatch-bars';
    for (const c of [t.vars['--accent'], t.vars['--bg-card'], t.vars['--text-secondary']]) {
      const dot = doc().createElement('span');
      dot.className = 'theme-swatch-dot';
      dot.style.background = c || fg;
      bars.appendChild(dot);
    }
    const label = doc().createElement('span');
    label.className = 'ix-105';
    label.textContent = t.label;
    b.append(bars, label);
    b.addEventListener('click', () => use(t.id));
    cards.appendChild(b);
    markCards();
  }

  /**
   * def: { id, label, base: 'light'|'dark', vars: { '--accent': '#…', … }, swatch?: { background, text } }.
   * Used by api.themes.register in core/addons.js, which prefixes the id with the addon id.
   */
  function register(def) {
    const t = {
      id: String(def.id),
      label: String(def.label || def.id).slice(0, 40),
      base: def.base === 'light' ? 'light' : 'dark',
      vars: cleanVars(def.vars),
      swatch: def.swatch && typeof def.swatch === 'object' ? def.swatch : {},
    };
    if (themes.has(t.id)) throw new Error(`Theme "${t.id}" already exists`);
    themes.set(t.id, t);
    addCard(t);
    // The saved theme may be newer than what was painted at boot (e.g. the addon updated its colours).
    if (applied?.id === t.id) {
      try { root.localStorage.setItem(KEY, JSON.stringify({ id: t.id, base: t.base, vars: t.vars })); } catch { /* keep painting */ }
      paint({ id: t.id, base: t.base, vars: t.vars });
    } else if (away() === t.id) use(t.id);
    return t.id;
  }

  /** Removes a registered theme card and resets if that theme is active. */
  function unregister(id) {
    themes.delete(String(id));
    const cards = doc()?.getElementById('settings-theme-cards');
    cards?.querySelector(`button[data-addon-theme="${CSS.escape(String(id))}"]`)?.remove();
    if (applied?.id === String(id)) wait(applied.id);
  }

  /** After addons load: a saved theme whose addon is gone or off waits, and PolyKit's own theme shows. */
  function dropMissing() {
    if (applied && !themes.has(applied.id)) wait(applied.id);
  }

  function boot() {
    paint(read());
    root.addEventListener?.('storage', (e) => {
      if (e.key === KEY) paint(read());
    });
    // Picking Light, Dark or System leaves the addon theme.
    doc()?.addEventListener('click', (e) => {
      const b = e.target?.closest?.('#settings-theme-cards button[data-theme-val]');
      if (b && (applied || away())) use(null);
    }, true);
    // PolyKit's own theme code marks its cards when the theme changes; keep the addon card marked instead.
    if (typeof root.MutationObserver === 'function' && doc()?.documentElement) {
      new root.MutationObserver(() => markCards()).observe(doc().documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    }
  }

  root.PolyKitThemes = {
    register,
    unregister,
    use,
    dropMissing,
    current: () => (applied ? applied.id : null),
    /** The theme the person picked, also while its addon is not here: '' for PolyKit's own. */
    picked: () => applied?.id || away(),
    /** Takes a pick made elsewhere; one whose addon is not here waits for it. */
    async take(id) {
      if ((id || '') === (applied?.id || away())) return;
      await (id && !themes.has(id) ? wait(id) : use(id || null));
    },
    list: () => [...themes.values()].map((t) => ({ id: t.id, label: t.label, base: t.base })),
    onChange(fn) {
      if (typeof fn !== 'function') return () => {};
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    _setBase: null,
  };
  boot();
})(typeof window !== 'undefined' ? window : globalThis);
