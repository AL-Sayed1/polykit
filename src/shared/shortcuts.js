// The one registry of PolyKit's keyboard shortcuts (UMD, pure: renderer <script> + main require()).
// An accelerator is 'Mod+Shift+K': Mod is Command on macOS and Ctrl elsewhere, Ctrl is the macOS Control key,
// Super is the Windows/Super key. User overrides map an action id to an accelerator (or '' when unbound), and
// '<id>:global' to true (follow in-app shortcut) or a custom global accelerator for global-capable actions.
(function attachPolyKitShortcuts(global) {
  'use strict';

  const inNode = typeof module !== 'undefined' && module.exports;
  const Platform = inNode ? require('./platform') : global.PolyKitPlatform;
  const Views = inNode ? require('./views') : global.PolyKitViews;

  const MODIFIERS = ['Mod', 'Ctrl', 'Alt', 'Shift', 'Super'];
  const GLOBAL_SUFFIX = ':global';

  const CORE_CATEGORIES = Object.freeze([
    { id: 'navigation', label: 'Navigation' },
    { id: 'study', label: 'Study Hub & Pomodoro' },
    { id: 'notebooks', label: 'PolyNotebooks' },
    { id: 'general', label: 'General' },
    { id: 'kip', label: 'Desktop Kip' },
  ]);

  // Pre-2.1.3 separate global.* ids, migrated automatically on read into '<id>:global'.
  const LEGACY_GLOBAL_IDS = Object.freeze({
    'global.spotlight': 'nav.spotlight',
    'global.quickNote': 'notebook.quickCapture',
    'global.quickTask': 'general.newTask',
    'global.pomodoro': 'study.pomodoro',
  });

  // scope: 'global' is always system-wide (Electron globalShortcut); 'app' works while PolyKit is focused
  // (and may also opt into system-wide registration when globalCapable is true).
  const action = (id, category, label, description, keys, opts = 'app') => {
    const cfg = typeof opts === 'string' ? { scope: opts } : (opts || {});
    return Object.freeze({
      id,
      category,
      label,
      description,
      scope: cfg.scope || 'app',
      globalCapable: Boolean(cfg.globalCapable),
      globalDescription: cfg.globalDescription || '',
      defaults: Object.freeze(typeof keys === 'string' ? { win: keys, mac: keys } : keys),
    });
  };

  // Every view can have its own keys. Workspace pages start without any, because Mod+1 to Mod+9 open the pages
  // in the order the sidebar shows them (pageAction below).
  const viewAction = (v) => action(`view.${v.id}`, 'navigation', `Open ${v.title}`, '', String(v.accelerator || '').replace('CmdOrCtrl', 'Mod'));

  // Mod+1 to Mod+9 open the first nine pages in the sidebar, in the order it shows them. Today is pinned first,
  // so it is always page 1; a page someone moves, removes or an addon adds changes which page a number opens.
  const PAGE_KEY_COUNT = 9;
  const pageActionId = (n) => `nav.page${n}`;
  const pageAction = (n) => action(
    pageActionId(n),
    'navigation',
    n === 1 ? 'Open sidebar page 1 (Today)' : `Open sidebar page ${n}`,
    n === 1 ? 'Today is pinned first in the sidebar.' : 'Pages follow the order you give them in Customize on Today.',
    `Mod+${n}`,
  );

  const CORE_ACTIONS = Object.freeze([
    action('nav.spotlight', 'navigation', 'Spotlight search', 'Search views, courses, tasks and files.', 'Mod+K', {
      globalCapable: true,
      globalDescription: 'Opens floating Spotlight without switching apps.',
    }),
    ...Array.from({ length: PAGE_KEY_COUNT }, (_, i) => pageAction(i + 1)),
    ...Views.VIEWS.map(viewAction),
    action('nav.prevTab', 'navigation', 'Previous sidebar page', '', 'Mod+['),
    action('nav.nextTab', 'navigation', 'Next sidebar page', '', 'Mod+]'),
    action('nav.sidebar', 'navigation', 'Collapse or expand sidebar', '', 'Mod+\\'),
    action('nav.zoomIn', 'navigation', 'Zoom in', '', 'Mod+='),
    action('nav.zoomOut', 'navigation', 'Zoom out', '', 'Mod+-'),
    action('nav.zoomReset', 'navigation', 'Reset zoom', '', 'Mod+0'),
    action('study.dailyReview', 'study', 'Daily Review', 'Open the Study Hub review queue.', 'Mod+Shift+D'),
    action('study.fullscreen', 'study', 'Study full screen or file search', 'Full screen while studying a deck, file search elsewhere.', 'Mod+Shift+F'),
    action('study.pomodoro', 'study', 'Pomodoro timer', 'Show or hide the focus timer.', 'Mod+Shift+P', {
      globalCapable: true,
      globalDescription: 'Starts or pauses the timer without leaving your app.',
    }),
    action('notebook.quickCapture', 'notebooks', 'Capture to journal', 'Add a line to today’s journal.', 'Mod+Shift+J', {
      globalCapable: true,
      globalDescription: 'Adds a line to today’s journal from any app.',
    }),
    action('general.newTask', 'general', 'New task', '', 'Mod+Shift+N', {
      globalCapable: true,
      globalDescription: 'Creates a task from any app.',
    }),
    action('general.sync', 'general', 'Sync all', 'Refresh your course site and addon data.', 'Mod+Shift+S'),
    action('general.refresh', 'general', 'Refresh', '', { win: '', mac: 'Mod+R' }),
    action('general.theme', 'general', 'Toggle light or dark theme', '', 'Mod+Shift+L'),
    action('kip.toggle', 'kip', 'Pop Kip out or dock him', '', 'Mod+Shift+K', 'global'),
    action('kip.menu', 'kip', 'Open Kip’s round menu', 'Then press 1 to 9 to pick an item.', 'Mod+Alt+K', 'global'),
    action('kip.tuck', 'kip', 'Tuck Kip away', '', 'Mod+Alt+Shift+K', 'global'),
  ]);

  // Keys that belong to one view or widget. Listed in Settings and Help, never rebound.
  const context = (category, label, keys) => Object.freeze({ category, label, keys: Object.freeze(keys) });
  const CONTEXT_KEYS = Object.freeze([
    context('navigation', 'Focus the current view’s search, or open Spotlight', ['/']),
    context('navigation', 'Calendar: today, month, week, agenda, previous, next', ['T', 'M', 'W', 'A', 'Left', 'Right']),
    context('study', 'Reveal, rate, flag and shuffle cards', ['Space', '1–4', 'F', 'S']),
    context('study', 'Decks: Practice, Exam Mode or Question Bank', ['Alt+1–3']),
    context('study', 'Study full screen', ['Shift+F']),
    context('notebooks', 'Find in the open note or document', ['Mod+F']),
    context('notebooks', 'Find and replace in the open note', ['Mod+Alt+F']),
    context('general', 'Edit a Spotlight +task, +note or +pomo before creating it', ['Mod+E']),
    context('general', 'Tasks: select all shown, delete the selected, stop selecting', ['Mod+A', 'Delete', 'Escape']),
    context('general', 'Exit full screen or close the open window', ['Escape']),
  ]);

  // Addons add their own actions (manifest `shortcuts`). Both processes register the same list at start,
  // so the bindings agree everywhere. Addons never override built-in shortcut defaults.
  const ADDON_ID_RE = /^[a-z][a-z0-9-]{1,39}$/;
  const ADDON_NAME_RE = /^[a-z][a-z0-9-]{0,39}$/;
  const ADDON_ACTION_RE = /^addon\.[a-z][a-z0-9-]{1,39}\.[a-z][a-z0-9-]{0,39}$/;
  const isAddonActionId = (id) => ADDON_ACTION_RE.test(String(id || ''));
  const addonActionId = (addonId, name) => `addon.${addonId}.${name}`;

  let CATEGORIES = CORE_CATEGORIES;
  let ACTIONS = CORE_ACTIONS;
  let BY_ID = new Map(ACTIONS.map((a) => [a.id, a]));
  let addonProblems = [];
  const getAction = (id) => BY_ID.get(id) || null;

  const keysOf = (keys) => {
    if (typeof keys === 'string') return { win: keys, mac: keys };
    if (keys && typeof keys === 'object') return { win: String(keys.win || ''), mac: String(keys.mac || '') };
    return { win: '', mac: '' };
  };

  /** Where an addon's page shortcut goes in the list: after `after` and any addon shortcuts already placed there. */
  function navInsertAt(actions, after) {
    let at = after ? actions.findIndex((a) => a.id === after) : -1;
    if (at < 0) {
      for (let i = 0; i < actions.length; i += 1) if (Views.WORKSPACE_TAB_ORDER.some((id) => actions[i].id === `view.${id}`)) at = i;
    }
    at += 1;
    while (at < actions.length && actions[at].addonId && actions[at].category === 'navigation' && actions[at].navAfter === (after || null)) at += 1;
    return at;
  }

  /**
   * Registers every running addon's shortcuts. `addons` is a list of { id, name, shortcuts } in a
   * fixed order (the order addons load in). Calling it again replaces the earlier list. Returns the problems found,
   * which PolyKit shows as notices on the addon's row in Settings → Addons.
   */
  function setAddonActions(addons) {
    const categories = [...CORE_CATEGORIES];
    const actions = [...CORE_ACTIONS];
    const problems = [];
    const seen = new Set(CORE_ACTIONS.map((a) => a.id));
    for (const addon of Array.isArray(addons) ? addons : []) {
      const addonId = String(addon?.id || '');
      if (!ADDON_ID_RE.test(addonId)) continue;
      const list = Array.isArray(addon.shortcuts) ? addon.shortcuts : [];
      let ownCategory = false;
      for (const def of list) {
        const name = String(def?.name || '');
        const id = addonActionId(addonId, name);
        if (!ADDON_NAME_RE.test(name) || seen.has(id)) {
          problems.push({ addonId, message: `The shortcut "${name}" was left out: its name is not valid or is used twice.` });
          continue;
        }
        seen.add(id);
        // A shortcut that opens a page sits with the built-in "Open …" ones in Navigation, after the one `after`
        // names (or after the last of them); the others get a group named after the addon.
        const view = typeof def.view === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(def.view) ? def.view : '';
        const after = view && typeof def.after === 'string' && CORE_ACTIONS.some((a) => a.id === def.after && a.category === 'navigation') ? def.after : '';
        // `when` limits a shortcut to one page, so two addons can use the same keys on their own pages.
        const when = !view && typeof def.when === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(def.when) ? def.when : '';
        if (!view) ownCategory = true;
        const at = view ? navInsertAt(actions, after) : actions.length;
        actions.splice(at, 0, Object.freeze({
          id,
          category: view ? 'navigation' : `addon.${addonId}`,
          navAfter: after || null,
          label: String(def.label || name).slice(0, 80),
          description: String(def.description || '').slice(0, 200),
          scope: 'app',
          globalCapable: false,
          globalDescription: '',
          addonId,
          name,
          view,
          when,
          defaults: Object.freeze(keysOf(def.keys)),
        }));
      }
      if (ownCategory) categories.push(Object.freeze({ id: `addon.${addonId}`, label: String(addon.name || addonId).slice(0, 60), addonId }));
    }
    CATEGORIES = Object.freeze(categories);
    ACTIONS = Object.freeze(actions);
    BY_ID = new Map(ACTIONS.map((a) => [a.id, a]));
    addonProblems = problems;
    return problems.slice();
  }
  const globalKey = (id) => `${id}${GLOBAL_SUFFIX}`;
  const baseActionId = (key) => {
    const s = String(key || '');
    return s.endsWith(GLOBAL_SUFFIX) ? s.slice(0, -GLOBAL_SUFFIX.length) : s;
  };

  const KEY_ALIASES = { ESC: 'Escape', ESCAPE: 'Escape', RETURN: 'Enter', ENTER: 'Enter', SPACE: 'Space', TAB: 'Tab', DELETE: 'Delete', BACKSPACE: 'Backspace', INSERT: 'Insert', HOME: 'Home', END: 'End', PAGEUP: 'PageUp', PAGEDOWN: 'PageDown', UP: 'Up', DOWN: 'Down', LEFT: 'Left', RIGHT: 'Right' };
  const PUNCTUATION = ['[', ']', '\\', ',', '.', '/', ';', "'", '`', '-', '='];

  function keyToken(raw) {
    const k = String(raw || '');
    if (/^[a-z0-9]$/i.test(k)) return k.toUpperCase();
    if (/^f([1-9]|1\d|2[0-4])$/i.test(k)) return k.toUpperCase();
    if (PUNCTUATION.includes(k)) return k;
    return KEY_ALIASES[k.toUpperCase()] || '';
  }

  /** Canonical form of an accelerator for one platform, or '' when it is not one key plus modifiers. */
  function normalize(accel, platform = Platform.currentPlatform()) {
    if (typeof accel !== 'string' || !accel || accel.length > 40) return '';
    const mac = Platform.isMac(platform);
    const mods = new Set();
    let key = '';
    for (const part of accel.split('+')) {
      let mod = MODIFIERS.find((m) => m.toLowerCase() === part.toLowerCase());
      if (mod) {
        if (!mac && mod === 'Ctrl') mod = 'Mod';
        if (mac && mod === 'Super') mod = 'Mod';
        mods.add(mod);
      } else {
        const token = keyToken(part);
        if (!token || key) return '';
        key = token;
      }
    }
    return key ? [...MODIFIERS.filter((m) => mods.has(m)), key].join('+') : '';
  }

  /** The modifiers held during a keyboard event, in canonical order. */
  function modifiersOf(ev, platform = Platform.currentPlatform()) {
    const mac = Platform.isMac(platform);
    const held = {
      Mod: mac ? ev.metaKey : ev.ctrlKey,
      Ctrl: mac && ev.ctrlKey,
      Alt: ev.altKey,
      Shift: ev.shiftKey,
      Super: !mac && ev.metaKey,
    };
    return MODIFIERS.filter((m) => held[m]);
  }

  const CODE_KEYS = {
    BracketLeft: '[', BracketRight: ']', Backslash: '\\', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'",
    Backquote: '`', Minus: '-', Equal: '=', NumpadAdd: '=', NumpadSubtract: '-', Space: 'Space', ArrowUp: 'Up',
    ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', NumpadEnter: 'Enter',
  };
  const KEY_SYMBOLS = { '+': '=', _: '-', '?': '/', '{': '[', '}': ']', '|': '\\', '<': ',', '>': '.' };

  // Letters follow the keyboard layout (what Electron does too); everything else is read from the physical key,
  // because Shift and Option change the character that is typed.
  function eventKey(ev) {
    const key = String(ev.key || '');
    const code = String(ev.code || '');
    if (/^[a-z]$/i.test(key)) return key.toUpperCase();
    const physical = /^(?:Key|Digit|Numpad)([A-Z0-9])$/.exec(code);
    if (physical) return physical[1];
    if (CODE_KEYS[code]) return CODE_KEYS[code];
    if (key === ' ') return 'Space';
    return keyToken(KEY_SYMBOLS[key] || (key.startsWith('Arrow') ? key.slice(5) : key));
  }

  /** The accelerator a keydown represents, or '' for a modifier on its own and for AltGr typing. */
  function eventToAccelerator(ev, platform = Platform.currentPlatform()) {
    if (ev.getModifierState?.('AltGraph')) return '';
    const key = eventKey(ev);
    return key ? [...modifiersOf(ev, platform), key].join('+') : '';
  }

  function matchesEvent(ev, accel, platform = Platform.currentPlatform()) {
    const wanted = normalize(accel, platform);
    return Boolean(wanted) && eventToAccelerator(ev, platform) === wanted;
  }

  /** Electron's spelling, for menu items and globalShortcut. */
  function toElectron(accel, platform = Platform.currentPlatform()) {
    const names = { Mod: 'CmdOrCtrl', Ctrl: 'Control', Escape: 'Esc', Enter: 'Return' };
    return normalize(accel, platform).split('+').filter(Boolean).map((p) => names[p] || p).join('+');
  }

  const KEY_LABELS = { '=': '+', Up: '↑', Down: '↓', Left: '←', Right: '→' };

  const MAC_MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift', 'Mod'];

  // One part at a time, because the zoom-in key is itself written '+'.
  function partLabel(part, platform) {
    if (part === 'Super') return platform === 'linux' ? 'Super' : 'Win';
    if (part === 'Escape' && !Platform.isMac(platform)) return 'Esc';
    const label = KEY_LABELS[part] || part;
    return label === '+' ? label : Platform.formatShortcut(label, platform);
  }

  /** What the user reads: 'Ctrl+Shift+K' on Windows/Linux, '⇧⌘K' on macOS. '' when unbound. */
  function format(accel, platform = Platform.currentPlatform()) {
    const raw = String(accel || '');
    // 'Mod++' is the way static markup writes the zoom-in keys.
    const parts = (raw.endsWith('++') ? [...raw.slice(0, -2).split('+'), '+'] : raw.split('+')).filter(Boolean);
    if (!Platform.isMac(platform)) return parts.map((p) => partLabel(p, platform)).join('+');
    const rank = (p) => (MAC_MODIFIER_ORDER.includes(p) ? MAC_MODIFIER_ORDER.indexOf(p) : MAC_MODIFIER_ORDER.length);
    return [...parts].sort((x, y) => rank(x) - rank(y)).map((p) => partLabel(p, platform)).join('');
  }

  // A default an addon set must also pass validate(), so an addon cannot take typing keys or system keys.
  const defaultFor = (a, platform) => {
    const keys = a.defaults;
    const raw = normalize(Platform.isMac(platform) ? keys.mac : keys.win, platform);
    if (raw && a.addonId && !validate(raw, platform, a).ok) return '';
    return raw;
  };
  /** The default keys of an action before any addon moved them (what Reset restored before addons existed). */
  const builtInDefaultFor = (a, platform) => normalize(Platform.isMac(platform) ? a.defaults.mac : a.defaults.win, platform);

  /** Drops unknown ids and unreadable values from stored overrides; migrates legacy global.* ids on read. */
  function sanitizeOverrides(raw, platform = Platform.currentPlatform()) {
    const clean = {};
    if (!raw || typeof raw !== 'object') return clean;
    for (const a of ACTIONS) {
      if (!Object.prototype.hasOwnProperty.call(raw, a.id)) continue;
      const value = raw[a.id];
      if (value === '') clean[a.id] = '';
      else if (normalize(value, platform)) clean[a.id] = normalize(value, platform);
    }
    const appBinding = (a) => (a.id in clean ? clean[a.id] : defaultFor(a, platform));
    for (const a of ACTIONS) {
      if (!a.globalCapable) continue;
      const gKey = globalKey(a.id);
      if (!Object.prototype.hasOwnProperty.call(raw, gKey)) continue;
      const value = raw[gKey];
      if (value === true) clean[gKey] = true;
      else if (typeof value === 'string') {
        const norm = normalize(value, platform);
        if (norm) clean[gKey] = norm === appBinding(a) ? true : norm;
      }
    }
    // An addon that is switched off or removed keeps the keys the person gave its shortcuts, for when it is back.
    for (const [key, value] of Object.entries(raw)) {
      if (!isAddonActionId(key) || BY_ID.has(key)) continue;
      if (value === '') clean[key] = '';
      else if (normalize(value, platform)) clean[key] = normalize(value, platform);
    }
    for (const [legacyId, targetId] of Object.entries(LEGACY_GLOBAL_IDS)) {
      const gKey = globalKey(targetId);
      if (gKey in clean || !Object.prototype.hasOwnProperty.call(raw, legacyId)) continue;
      const norm = normalize(raw[legacyId], platform);
      if (!norm) continue;
      const target = getAction(targetId);
      clean[gKey] = target && norm === appBinding(target) ? true : norm;
    }
    return clean;
  }

  /** Whether two actions can be live at once. Actions limited to different pages never are. */
  const overlaps = (a, b) => !a?.when || !b?.when || a.when === b.when;

  /** actionId → accelerator ('' when unbound). A user's binding wins over a default that uses the same keys. */
  function resolveBindings(overrides, platform = Platform.currentPlatform()) {
    const clean = sanitizeOverrides(overrides, platform);
    const claimedBy = new Map();
    const claim = (map, accel, a) => map.set(accel, [...(map.get(accel) || []), a]);
    for (const [key, value] of Object.entries(clean)) {
      // Keys kept for an addon that is not running claim nothing.
      if (typeof value === 'string' && value && BY_ID.has(baseActionId(key))) claim(claimedBy, value, BY_ID.get(baseActionId(key)));
    }
    // Built-in actions first, then addon actions in load order (an addon "Open …" shortcut listed among the built-in
    // ones still comes after them); a default whose keys are already taken stays unset, so two actions never share keys.
    const used = new Map();
    const resolved = {};
    for (const a of [...ACTIONS.filter((x) => !x.addonId), ...ACTIONS.filter((x) => x.addonId)]) {
      if (a.id in clean) resolved[a.id] = clean[a.id];
      else {
        const fallback = defaultFor(a, platform);
        const taken = [...(claimedBy.get(fallback) || []), ...(used.get(fallback) || [])]
          .some((other) => other.id !== a.id && overlaps(a, other));
        resolved[a.id] = fallback && taken ? '' : fallback;
      }
      if (resolved[a.id]) claim(used, resolved[a.id], a);
    }
    const bindings = {};
    for (const a of ACTIONS) bindings[a.id] = resolved[a.id];
    return bindings;
  }

  /** actionId → { enabled, custom, accelerator } for every global-only or global-capable action. */
  function resolveGlobalBindings(overrides, platform = Platform.currentPlatform(), resolvedBindings = null) {
    const clean = sanitizeOverrides(overrides, platform);
    const bindings = resolvedBindings || resolveBindings(clean, platform);
    const globals = {};
    for (const a of ACTIONS) {
      if (a.scope === 'global') {
        const accel = bindings[a.id] || '';
        globals[a.id] = { enabled: Boolean(accel), custom: false, accelerator: accel };
      } else if (a.globalCapable) {
        const entry = clean[globalKey(a.id)];
        if (entry === true) {
          globals[a.id] = { enabled: true, custom: false, accelerator: bindings[a.id] || '' };
        } else if (typeof entry === 'string' && entry) {
          globals[a.id] = { enabled: true, custom: entry !== bindings[a.id], accelerator: entry };
        } else {
          globals[a.id] = { enabled: false, custom: false, accelerator: '' };
        }
      }
    }
    return globals;
  }

  /**
   * Finds another action already using `accel` (either in-app or as a custom global shortcut).
   * An action never conflicts with itself, so its global shortcut may share its in-app keys.
   */
  function findConflict(bindings, id, accel, platform = Platform.currentPlatform(), globals = null) {
    const wanted = normalize(accel, platform);
    if (!wanted) return null;
    const own = getAction(id);
    for (const a of ACTIONS) {
      if (a.id === id || !overlaps(own, a)) continue;
      if (bindings[a.id] === wanted) return { id: a.id, label: a.label, target: 'app', action: a };
      if (globals && globals[a.id]?.enabled && globals[a.id].accelerator === wanted) {
        return { id: a.id, label: a.label, target: 'global', action: a };
      }
    }
    return null;
  }

  /** What the keys do in a text field, or ''. */
  function textUse(accel, platform = Platform.currentPlatform()) {
    const parts = accel.split('+');
    const key = parts.pop();
    const mods = parts.join('+');
    const arrow = ['Up', 'Down', 'Left', 'Right'].includes(key);
    if (arrow && (parts.includes('Mod') || parts.includes('Alt') || parts.includes('Ctrl'))) return 'moves the text cursor';
    if (mods === 'Mod' && ['C', 'V', 'X', 'Z', 'A', ...(Platform.isMac(platform) ? [] : ['Y'])].includes(key)) return 'edits text';
    return mods === 'Mod+Shift' && key === 'Z' ? 'edits text' : '';
  }

  function systemUse(accel, platform) {
    const mac = Platform.isMac(platform);
    const system = mac
      ? ['Mod+Q', 'Mod+W', 'Mod+H', 'Mod+M', 'Mod+Tab', 'Mod+Space', 'Mod+Alt+H']
      : ['Alt+F4', 'Alt+Tab', 'Super+L', 'Mod+Alt+Delete', 'Mod+W'];
    return system.includes(accel) ? 'belongs to the system' : '';
  }

  // These work the page itself for people who use the keyboard, so no page may take them for something else.
  const PAGE_KEYS_KEPT = ['Tab', 'Enter', 'Escape'];

  /**
   * Whether the keys can be bound at all; conflicts between actions are findConflict's job. `action`: what they are for.
   * One that works on its own page only (`when`) may use plain keys and the undo keys there, as a drawing page or a
   * player does; text fields keep them (features/shortcuts/dispatcher.js).
   */
  function validate(accel, platform = Platform.currentPlatform(), action = null) {
    const clean = normalize(accel, platform);
    if (!clean) return { ok: false, reason: 'That key cannot be used in a shortcut.' };
    const parts = clean.split('+');
    const key = parts.pop();
    const onItsPage = Boolean(action?.when);
    if (onItsPage && !parts.length && PAGE_KEYS_KEPT.includes(key)) return { ok: false, reason: `${format(clean, platform)} is how people move around a page with the keyboard.` };
    if (!onItsPage && !/^F\d+$/.test(key) && !parts.some((m) => m !== 'Shift')) {
      const names = Platform.isMac(platform) ? '⌘, ⌥ or ⌃' : platform === 'linux' ? 'Ctrl, Alt or Super' : 'Ctrl, Alt or Win';
      return { ok: false, reason: `Add ${names} so typing is not captured.` };
    }
    const reserved = (onItsPage ? '' : textUse(clean, platform)) || systemUse(clean, platform);
    return reserved ? { ok: false, reason: `${format(clean, platform)} ${reserved}.` } : { ok: true, accelerator: clean };
  }

  const COMMON_APP_CLASHES = Object.freeze({
    'Mod+K': 'Quick-open or search in browsers, VS Code, Slack and Discord',
    'Mod+Shift+P': 'Command Palette in VS Code and private windows in browsers',
    'Mod+Shift+N': 'New private window or folder in browsers and editors',
    'Mod+Shift+J': 'Developer console or downloads in browsers',
    'Mod+P': 'Print or quick-open file in browsers and editors',
    'Mod+F': 'Find in page across most apps',
    'Mod+N': 'New window or document in most apps',
    'Mod+T': 'New tab in browsers and editors',
    'Mod+R': 'Reload in browsers and editors',
    'Mod+L': 'Focus address bar in browsers',
    'Mod+S': 'Save in most apps',
    'Mod+O': 'Open file in most apps',
  });

  /** Returns a short advisory when a global shortcut is widely claimed inside other desktop apps, else ''. */
  function commonAppConflict(accel, platform = Platform.currentPlatform()) {
    const clean = normalize(accel, platform);
    if (!clean) return '';
    if (COMMON_APP_CLASHES[clean]) return COMMON_APP_CLASHES[clean];
    const parts = clean.split('+');
    const key = parts.pop();
    if (parts.length === 1 && parts[0] === 'Mod' && !/^F\d+$/.test(key)) {
      return 'Used inside many desktop apps';
    }
    return '';
  }

  /** Suggests a valid, unused, low-collision global alternative based on `accel`, or ''. */
  function suggestGlobalAlternative(accel, used = [], platform = Platform.currentPlatform()) {
    const clean = normalize(accel, platform);
    const key = clean ? clean.split('+').pop() : 'K';
    const usedSet = new Set([...used].map((u) => normalize(u, platform)).filter(Boolean));
    const mac = Platform.isMac(platform);
    const candidates = [
      `Mod+Alt+${key}`,
      `Alt+Shift+${key}`,
      `Mod+Alt+Shift+${key}`,
      ...(mac ? [`Ctrl+Alt+${key}`, `Ctrl+Shift+${key}`] : []),
      'Mod+Alt+Space',
      'Alt+Shift+Space',
    ];
    for (const raw of candidates) {
      const candidate = normalize(raw, platform);
      if (!candidate || usedSet.has(candidate)) continue;
      if (!validate(candidate, platform).ok) continue;
      if (commonAppConflict(candidate, platform)) continue;
      return candidate;
    }
    return '';
  }

  /**
   * Why an action has no keys although it has a default: { accelerator, by } where `by` is the action that holds
   * them. null when the action has its default, has keys the person chose, or has no default.
   */
  function blockedDefault(id, overrides = {}, platform = Platform.currentPlatform()) {
    const a = getAction(id);
    if (!a) return null;
    const clean = sanitizeOverrides(overrides, platform);
    if (id in clean) return null;
    const fallback = defaultFor(a, platform);
    if (!fallback) return null;
    const bindings = resolveBindings(clean, platform);
    if (bindings[id] === fallback) return null;
    const holder = ACTIONS.find((x) => x.id !== id && overlaps(a, x) && bindings[x.id] === fallback);
    return { accelerator: fallback, by: holder || null };
  }

  /** Kept for compatibility: built-in defaults are never moved by addons. */
  const defaultMovedBy = () => '';

  const api = {
    get CATEGORIES() {
      return CATEGORIES;
    },
    get ACTIONS() {
      return ACTIONS;
    },
    CORE_CATEGORIES, CORE_ACTIONS, CONTEXT_KEYS, LEGACY_GLOBAL_IDS,
    setAddonActions, isAddonActionId, PAGE_KEY_COUNT, pageActionId, addonActionId, blockedDefault, defaultMovedBy, builtInDefaultFor,
    addonProblems: () => addonProblems.slice(),
    getAction, globalKey, baseActionId,
    normalize, modifiersOf, eventToAccelerator, matchesEvent,
    toElectron, format, sanitizeOverrides, resolveBindings, resolveGlobalBindings,
    findConflict, validate, textUse, commonAppConflict, suggestGlobalAlternative,
  };
  global.PolyKitShortcuts = api;
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
