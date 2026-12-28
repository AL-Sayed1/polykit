/* PolyKit docs demos, built from the PolyKit app (GPL-3.0-only). Source: https://github.com/AL-Sayed1/polykit */
var PK_ASSETS = (function () { try { return new URL('img', document.currentScript.src).href; } catch (e) { return 'assets/app/img'; } })();
/* shared/escape.js */
// Shared HTML escaping (UMD: <script> in the renderer, require() in Node tests).
// Single source for the esc() helper used by app.js, features/*, and studyQuestionWidgets.js.
(function attachPolyKitEscape(global) {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  const api = { esc, escAttr: esc };

  global.PolyKitEscape = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

/* shared/projectMeta.js */
// Single source of truth for PolyKit's cross-layer project constants (UMD: browser <script> + Node require()).
// Verified against package.json by tests/node/m105_ssot_and_drift.test.js.
(function attachPolyKitProjectMeta(global) {
  'use strict';

  const REPO = Object.freeze({
    owner: 'AL-Sayed1',
    name: 'polykit',
    slug: 'AL-Sayed1/polykit',
    url: 'https://github.com/AL-Sayed1/polykit',
    siteUrl: 'https://al-sayed1.github.io/polykit/',
  });

  const LICENSE = 'GPL-3.0-only';
  const DEFAULT_MCP_PORT = 7799;
  const ADDON_LIMITS = Object.freeze({
    maxPackageMb: 50,
    maxUnpackedMb: 150,
    maxFiles: 2000,
    maxShortcuts: 30,
    maxNotifications: 10,
  });

  const SETTINGS_SECTIONS = Object.freeze([
    'accounts',
    'addons',
    'calendar',
    'appearance',
    'general',
    'notifications',
    'study',
    'data',
    'about',
  ]);

  /** The AI tools the addon skill is known to work with. */
  const AI_SKILL_TOOLS = Object.freeze(['Claude Code', 'Codex', 'Antigravity', 'GitHub Copilot', 'Cursor']);

  /**
   * The commands that install the addon skill from GitHub, pinned to the release tag of this PolyKit version.
   * Claude Code refuses a new tag while the old one is added, so its commands drop that first (on a first
   * install that line only says the marketplace was not found).
   */
  function aiSkillCommands(version) {
    const source = `${REPO.slug}#v${version}`;
    const drop = 'claude plugin marketplace remove polykit';
    return Object.freeze({
      claude: `${drop}\nclaude plugin install polykit-addon --marketplace ${source}`,
      claudeOlder: `${drop}\nclaude plugin marketplace add ${source}\nclaude plugin install polykit-addon@polykit`,
      other: `npx skills add ${source} --skill polykit-addon -g`,
    });
  }

  /** PolyKit in the Microsoft Store (the package comes from `npm run build:store`). */
  const MICROSOFT_STORE = Object.freeze({
    id: '9PHQHGVN83RM',
    url: 'https://apps.microsoft.com/detail/9PHQHGVN83RM',
    catalogUrl: 'https://displaycatalog.mp.microsoft.com/v7.0/products/9PHQHGVN83RM?market=US&languages=en-US',
  });

  const RELEASE_ARTIFACTS = Object.freeze({
    windowsSetup: (version) => `PolyKit-${version}-Windows-x64-Setup.exe`,
    windowsStore: (version) => `PolyKit-${version}-Windows-x64-Store.msix`, // goes to Partner Center, not on the releases page
    macDmg: (version, arch = 'arm64') => `PolyKit-${version}-macOS-${arch}.dmg`,
    macZip: (version, arch = 'arm64') => `PolyKit-${version}-macOS-${arch}.zip`,
    linuxAppImage: (version, arch = 'x86_64') => `PolyKit-${version}-Linux-${arch}.AppImage`,
    linuxTarGz: (version, arch = 'x64') => `PolyKit-${version}-Linux-${arch}.tar.gz`,
    ASSET_PATTERNS: Object.freeze({
      'win32-x64': /-Windows-x64-Setup\.exe$/i,
      'darwin-arm64': /-macOS-arm64\.dmg$/i,
      'darwin-x64': /-macOS-x64\.dmg$/i,
      'darwin-arm64-update': /-macOS-arm64\.zip$/i, // what an installed PolyKit replaces itself with
      'darwin-x64-update': /-macOS-x64\.zip$/i,
      'linux-x64-appimage': /-Linux-x86_64\.AppImage$/i,
      'linux-arm64-appimage': /-Linux-arm64\.AppImage$/i,
    }),
  });

  function formatAiToolList(tools = AI_SKILL_TOOLS) {
    const names = [...tools];
    if (names.length <= 1) return names[0] || '';
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  }

  const api = Object.freeze({
    REPO,
    LICENSE,
    DEFAULT_MCP_PORT,
    ADDON_LIMITS,
    SETTINGS_SECTIONS,
    AI_SKILL_TOOLS,
    RELEASE_ARTIFACTS,
    MICROSOFT_STORE,
    formatAiToolList,
    aiSkillCommands,
  });

  global.PolyKitProjectMeta = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* shared/questionTypes.js */
// Single source of truth for PolyKit's 14 built-in Study Hub question types, labels, and aliases (UMD).
// Consumed by services/study/questionTypes, studyQuestionWidgets.js, features/study/hub.js, mcp/tools/study.js,
// Help docs, website build, and scripts/build-addon-skill.js.
(function attachPolyKitQuestionTypes(global) {
  'use strict';

  const QUESTION_TYPES = Object.freeze([
    Object.freeze({ id: 'flashcard', label: 'Flashcard', coreMoodle: true }),
    Object.freeze({ id: 'mcq', label: 'MCQ', coreMoodle: true }),
    Object.freeze({ id: 'truefalse', label: 'True / False', coreMoodle: true }),
    Object.freeze({ id: 'shortanswer', label: 'Short Answer', coreMoodle: true }),
    Object.freeze({ id: 'numerical', label: 'Numerical', coreMoodle: true }),
    Object.freeze({ id: 'calculated', label: 'Calculated', coreMoodle: true }),
    Object.freeze({ id: 'match', label: 'Matching', coreMoodle: true }),
    Object.freeze({ id: 'cloze', label: 'Cloze (Blanks)', coreMoodle: true }),
    Object.freeze({ id: 'gapselect', label: 'Select Missing Words', coreMoodle: true }),
    Object.freeze({ id: 'ddwtos', label: 'Drag Words into Text', coreMoodle: true }),
    Object.freeze({ id: 'ordering', label: 'Ordering', coreMoodle: true }),
    Object.freeze({ id: 'ddimageortext', label: 'Drag onto Image', coreMoodle: true }),
    Object.freeze({ id: 'ddmarker', label: 'Drag Markers', coreMoodle: true }),
    Object.freeze({ id: 'essay', label: 'Essay', coreMoodle: true }),
  ]);

  const VALID_TYPES = new Set(QUESTION_TYPES.map((t) => t.id));
  const QTYPE_LABELS = Object.freeze(Object.fromEntries(QUESTION_TYPES.map((t) => [t.id, t.label])));
  const QUESTION_TYPE_COUNT = QUESTION_TYPES.length;
  const CORE_MOODLE_TYPE_COUNT = QUESTION_TYPES.filter((t) => t.coreMoodle).length;

  // Addon question types are named "<addon id>:<type>" (Help → Addons). They are kept as they are, with their
  // card's `data`, even while the addon is off, so turning an addon off or on never loses its cards.
  const ADDON_TYPE_RE = /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{0,39}$/;
  const isAddonQuestionType = (type) => ADDON_TYPE_RE.test(String(type || ''));

  function normalizeQuestionType(rawType) {
    const t = String(rawType || 'flashcard').trim().toLowerCase();
    if (isAddonQuestionType(t)) return t;
    if (['multichoice', 'multiple_choice', 'choice', 'multichoiceset', 'calculatedmulti'].includes(t)) return 'mcq';
    if (t === 'true_false' || t === 'tf') return 'truefalse';
    if (t === 'short_answer' || t === 'fill') return 'shortanswer';
    if (t === 'numeric' || t === 'number') return 'numerical';
    if (['calculatedsimple', 'calculated_simple', 'formula'].includes(t)) return 'calculated';
    if (t === 'matching' || t === 'randomsamatch') return 'match';
    if (['multianswer', 'embedded', 'embedded_answers'].includes(t)) return 'cloze';
    if (['select_missing_words', 'missing_words', 'selectwords'].includes(t)) return 'gapselect';
    if (['drag_text', 'dragdrop_text', 'drag_and_drop_into_text'].includes(t)) return 'ddwtos';
    if (['order', 'sequence', 'sort'].includes(t)) return 'ordering';
    if (['drag_image', 'dragdrop_image', 'dd_image'].includes(t)) return 'ddimageortext';
    if (['drag_markers', 'dragdrop_markers', 'markers'].includes(t)) return 'ddmarker';
    if (t === 'open' || t === 'free_response') return 'essay';
    return VALID_TYPES.has(t) ? t : 'flashcard';
  }

  /** What a question is worth in Exam Mode: 1 unless the card says otherwise. */
  function cardWeight(card) {
    const n = Number(card?.weight);
    return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n * 100) / 100, 100) : 1;
  }

  /** Marks over the graded items of an exam ([{ kind, weight }]). */
  function examMarks(items) {
    const sum = (kinds) => Math.round(items.filter((x) => kinds.includes(x.kind)).reduce((n, x) => n + cardWeight(x), 0) * 100) / 100;
    const earned = sum(['correct']);
    const total = sum(['correct', 'wrong']);
    return { earned, total, percent: total > 0 ? Math.round((earned / total) * 100) : 0 };
  }

  const api = Object.freeze({
    cardWeight,
    examMarks,
    QUESTION_TYPES,
    VALID_TYPES,
    QTYPE_LABELS,
    QUESTION_TYPE_COUNT,
    CORE_MOODLE_TYPE_COUNT,
    ADDON_TYPE_RE,
    isAddonQuestionType,
    normalizeQuestionType,
  });

  global.PolyKitQuestionTypes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* shared/mcpCatalog.js */
// Single source of truth for PolyKit's built-in MCP tools (UMD: browser <script> + Node require()).
// Consumed by features/mcp/workspace.js, Help docs, showcase demos, and tests/shared/contracts.js.
(function attachPolyKitMcpCatalog(global) {
  'use strict';

  const MCP_TIERS = Object.freeze([
    Object.freeze({
      id: 'readOnly',
      title: 'Class Timetable',
      description: 'Your class timetable, from Settings or an addon. AI apps can read it, not change it.',
    }),
    Object.freeze({
      id: 'notes',
      title: 'ID-Scoped PolyNotebooks',
      description: 'Creates new notebooks and pages. Reads or edits an existing one only by the ID you give with Copy ID ▾. No browsing, searching or deleting of notes.',
    }),
    Object.freeze({
      id: 'build',
      title: 'Decks & Bento Widgets',
      description: 'Creates Study Hub decks; reads or edits an existing deck only by its ID. New Today widgets wait for your approval.',
    }),
  ]);

  const MCP_TOOLS = Object.freeze([
    Object.freeze({
      name: 'polykit_timetable',
      tier: 'readOnly',
      safety: 'readOnly',
      tileDesc: 'Your weekly class timetable',
      helpDesc: 'Your class timetable, with alternating weeks, term dates and holidays, from Settings or an addon.',
      changes: 'Nothing',
    }),
    Object.freeze({
      name: 'polykit_notes_read',
      tier: 'notes',
      safety: 'readOnly',
      tileDesc: 'Read the one page whose ID you copied',
      helpDesc: 'Reads one notebook page by its ID, whole or in part.',
      changes: 'Nothing',
    }),
    Object.freeze({
      name: 'polykit_notes_write',
      tier: 'notes',
      safety: 'write',
      tileDesc: 'Add notebooks & pages; edit a page by its ID',
      helpDesc: 'Makes notebooks and pages. Changes, adds or removes parts of a page by its ID, without rewriting the rest.',
      changes: 'Your notes',
    }),
    Object.freeze({
      name: 'polykit_study_decks',
      tier: 'build',
      safety: 'destructive',
      tileDesc: 'Create decks; read & edit a deck by its ID',
      helpDesc: 'Makes decks, and reads, edits or deletes a deck by its ID.',
      changes: 'Your decks',
    }),
    Object.freeze({
      name: 'polykit_dashboard_widgets',
      tier: 'build',
      safety: 'write',
      tileDesc: 'Build Today widgets; you add & approve them',
      helpDesc: 'Lists and saves Today widgets.',
      changes: 'Your widgets',
    }),
    Object.freeze({
      name: 'polykit_schema_guide',
      tier: 'build',
      safety: 'readOnly',
      tileDesc: 'How to write notes, cards & widgets',
      helpDesc: 'A how-to for writing notes, cards and widgets. Holds none of your data.',
      changes: 'Nothing',
    }),
  ]);

  const MCP_TOOL_NAMES = Object.freeze(MCP_TOOLS.map((t) => t.name).sort());
  const MCP_TOOL_COUNT = MCP_TOOLS.length;
  const SAFETY_CRITICAL_TOOLS = Object.freeze({
    destructive: Object.freeze(MCP_TOOLS.filter((t) => t.safety === 'destructive').map((t) => t.name)),
    readOnly: Object.freeze(MCP_TOOLS.filter((t) => t.safety === 'readOnly').map((t) => t.name)),
  });

  const api = Object.freeze({
    MCP_TIERS,
    MCP_TOOLS,
    MCP_TOOL_NAMES,
    MCP_TOOL_COUNT,
    SAFETY_CRITICAL_TOOLS,
  });

  global.PolyKitMcpCatalog = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* shared/views.js */
// Single source of truth for PolyKit's top-level views (UMD: renderer <script> + main-process require()).
// Order = the sidebar's default order. The renderer view registry (core/viewRegistry.js), the
// toolbar titles, Spotlight view commands and the application menu in src/main/topbar.js are all
// derived from / checked against this list (tests/node/m18_renderer_foundation.test.js guards against drift).
// Workspace pages have no fixed keys: Mod+1 to Mod+9 open the sidebar's pages in the order it shows them
// (nav.page1–9 in src/shared/shortcuts.js), so the keys follow what people arrange in Customize on Today.
(function attachPolyKitViews(global) {
  'use strict';

  const VIEWS = Object.freeze([
    {
      id: 'dashboard',
      title: 'Today',
      workspaceTab: true,
      docPage: 'today-board',
      spotlight: [{ label: 'Today (Dashboard)' }],
    },
    { id: 'tasks', title: 'Tasks', workspaceTab: true, docPage: 'tasks', spotlight: [{ label: 'Tasks' }] },
    { id: 'calendar', title: 'Calendar', workspaceTab: true, docPage: 'calendar', spotlight: [{ label: 'Calendar' }] },
    {
      id: 'study',
      title: 'Study Hub',
      workspaceTab: true,
      docPage: 'study-hub',
      spotlight: [{ label: 'Study Hub & Question Banks' }],
    },
    {
      id: 'ide',
      title: 'AI Integration & MCP',
      workspaceTab: true,
      docPage: 'ai-mcp',
      spotlight: [{ label: 'AI Integration & MCP' }],
    },
    {
      id: 'settings',
      title: 'Settings',
      accelerator: 'CmdOrCtrl+,',
      workspaceTab: false,
      docPage: 'settings',
      spotlight: [{ label: 'Settings & Accounts' }],
    },
    {
      id: 'help',
      title: 'Help & Guide',
      accelerator: 'CmdOrCtrl+/',
      workspaceTab: false,
      docPage: 'welcome',
      spotlight: [{ label: 'Help & Power Guide' }],
    },
  ].map((v) => Object.freeze(v)));

  const api = {
    VIEWS,
    VIEW_IDS: Object.freeze(VIEWS.map((v) => v.id)),
    WORKSPACE_TAB_ORDER: Object.freeze(VIEWS.filter((v) => v.workspaceTab).map((v) => v.id)),
    getView(id) {
      return VIEWS.find((v) => v.id === id) || null;
    },
  };

  global.PolyKitViews = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

/* shared/platform.js */
// Shared OS detection + shortcut/label formatting (UMD). UI text is OS-aware, never hedged
// ("Ctrl/Cmd"). The renderer passes `window.polykit.platform` (from preload); Node callers pass process.platform.
(function attachPolyKitPlatform(global) {
  'use strict';

  function currentPlatform() {
    if (global && global.polykit && typeof global.polykit.platform === 'string') return global.polykit.platform;
    if (typeof process !== 'undefined' && process && process.platform) return process.platform;
    return 'win32';
  }

  function isMac(platform = currentPlatform()) {
    return platform === 'darwin';
  }

  const MAC_GLYPHS = { Mod: '⌘', Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Enter: '↩', Backspace: '⌫', Tab: '⇥', Escape: '⎋' };
  const MAC_ORDER = ['Ctrl', 'Alt', 'Shift', 'Mod'];

  // Formats an accelerator such as 'Mod+Shift+Z' for one platform: 'Ctrl+Shift+Z' on Windows, '⇧⌘Z' on macOS.
  function formatShortcut(accel, platform = currentPlatform()) {
    const parts = String(accel || '').split('+').filter(Boolean);
    if (!isMac(platform)) {
      return parts.map((p) => (p === 'Mod' ? 'Ctrl' : p)).join('+');
    }
    const mods = parts.filter((p) => MAC_ORDER.includes(p)).sort((a, b) => MAC_ORDER.indexOf(a) - MAC_ORDER.indexOf(b));
    const keys = parts.filter((p) => !MAC_ORDER.includes(p));
    return mods.map((m) => MAC_GLYPHS[m]).join('') + keys.map((k) => MAC_GLYPHS[k] || k).join('');
  }

  // True when the platform's primary modifier is held on a keyboard event (⌘ on macOS, Ctrl elsewhere).
  function isModKey(ev, platform = currentPlatform()) {
    return isMac(platform) ? Boolean(ev.metaKey) : Boolean(ev.ctrlKey);
  }

  function fileManagerName(platform = currentPlatform()) {
    if (platform === 'darwin') return 'Finder';
    if (platform === 'linux') return 'Files';
    return 'File Explorer';
  }

  function revealInFolderLabel(platform = currentPlatform()) {
    if (platform === 'darwin') return 'Reveal in Finder';
    if (platform === 'linux') return 'Show in Files';
    return 'Show in File Explorer';
  }

  function deleteKeyName(platform = currentPlatform()) {
    return isMac(platform) ? 'Delete' : 'Backspace';
  }

  const api = { currentPlatform, isMac, formatShortcut, isModKey, fileManagerName, revealInFolderLabel, deleteKeyName };
  global.PolyKitPlatform = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

/* shared/shortcuts.js */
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
    action('general.sync', 'general', 'Sync all', 'Refresh your LMS and addon data.', 'Mod+Shift+S'),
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
      for (let i = 0; i < actions.length; i += 1) if (/^view\./.test(actions[i].id) && !['view.settings', 'view.help'].includes(actions[i].id)) at = i;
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
    if (raw && a.addonId && !validate(raw, platform).ok) return '';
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

  function reservedReason(accel, platform) {
    const mac = Platform.isMac(platform);
    const parts = accel.split('+');
    const key = parts.pop();
    const mods = parts.join('+');
    const arrow = ['Up', 'Down', 'Left', 'Right'].includes(key);
    if (arrow && (parts.includes('Mod') || parts.includes('Alt') || parts.includes('Ctrl'))) return 'moves the text cursor';
    if (mods === 'Mod' && ['C', 'V', 'X', 'Z', 'A', ...(mac ? [] : ['Y'])].includes(key)) return 'edits text';
    if (mods === 'Mod+Shift' && key === 'Z') return 'edits text';
    const system = mac
      ? ['Mod+Q', 'Mod+W', 'Mod+H', 'Mod+M', 'Mod+Tab', 'Mod+Space', 'Mod+Alt+H']
      : ['Alt+F4', 'Alt+Tab', 'Super+L', 'Mod+Alt+Delete', 'Mod+W'];
    return system.includes(accel) ? 'belongs to the system' : '';
  }

  /** Whether the keys can be bound at all; conflicts between actions are findConflict's job. */
  function validate(accel, platform = Platform.currentPlatform()) {
    const clean = normalize(accel, platform);
    if (!clean) return { ok: false, reason: 'That key cannot be used in a shortcut.' };
    const parts = clean.split('+');
    const key = parts.pop();
    if (!/^F\d+$/.test(key) && !parts.some((m) => m !== 'Shift')) {
      const names = Platform.isMac(platform) ? '⌘, ⌥ or ⌃' : platform === 'linux' ? 'Ctrl, Alt or Super' : 'Ctrl, Alt or Win';
      return { ok: false, reason: `Add ${names} so typing is not captured.` };
    }
    const reserved = reservedReason(clean, platform);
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
    findConflict, validate, commonAppConflict, suggestGlobalAlternative,
  };
  global.PolyKitShortcuts = api;
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* shared/bentoGrid.js */
// Bento layout model (UMD, pure): validation, collision resolution, compaction and breakpoint mapping.
// Used by the main-process layout store and by the renderer grid.
(function attachPolyKitBentoGrid(global) {
  'use strict';

  // 2: rows have a fixed height (before, rows grew with their content).
  const VERSION = 2;
  const COLS = Object.freeze({ lg: 12, md: 6, sm: 1 });
  const MAX_ITEMS = 60;
  const MAX_H = 30;
  const MAX_Y = 600;
  const MAX_CONFIG_BYTES = 4096;
  const ITEM_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
  const WIDGET_RE = /^(custom:)?[a-z][a-z0-9_-]{0,63}$/;

  // Today widgets that stay outside the grid: the page header, the sign-in prompts, and the
  // milestone row (part of Kip's card).
  const FIXED_WIDGETS = Object.freeze(['greeting', 'connect-banners', 'milestones']);

  // Heights fit each card's usual content: rows are 40 px plus a 16 px gap.
  const DEFAULT_ITEMS = [
    ['spotlight-hero', 0, 0, 12, 3],
    ['pinned-strip', 0, 3, 12, 2],
    ['timetable', 0, 5, 8, 13],
    ['quick-tasks', 8, 5, 4, 13],
    ['coursework-updates', 0, 18, 6, 10],
    ['kip-companion', 6, 18, 6, 10],
    ['deadlines', 0, 28, 6, 9],
    ['announcements', 6, 28, 6, 9],
  ];

  // Layouts saved while rows still grew with their content: each card was really at least this tall.
  const LEGACY_HEIGHTS = Object.freeze({
    'spotlight-hero': 3, timetable: 13, 'coursework-updates': 6, 'kip-companion': 10, 'quick-tasks': 4,
    deadlines: 9, announcements: 6, 'calendar-full': 10, starred: 4, 'course-links': 4,
  });

  /** Version 1 to 2: grows saved cards to the height they were shown at, so nothing suddenly scrolls. */
  function migrateToFixedRows(data) {
    const breakpoints = {};
    for (const [bp, items] of Object.entries(data?.breakpoints || {})) {
      if (!COLS[bp] || !Array.isArray(items)) {
        breakpoints[bp] = items;
        continue;
      }
      const grown = items.map((it) => (it && Number.isFinite(it.h) && LEGACY_HEIGHTS[it.widget] > it.h ? { ...it, h: LEGACY_HEIGHTS[it.widget] } : it));
      breakpoints[bp] = grown.every((it) => it && [it.x, it.y, it.w, it.h].every(Number.isFinite)) ? compact(grown, COLS[bp]) : grown;
    }
    return { ...data, breakpoints };
  }

  /** Whether two arrangements place every item identically. */
  function sameLayout(a, b) {
    if (a === b) return true;
    if (a.length !== b.length) return false;
    const byId = new Map(b.map((it) => [it.i, it]));
    return a.every((it) => {
      const o = byId.get(it.i);
      return o && o.x === it.x && o.y === it.y && o.w === it.w && o.h === it.h;
    });
  }

  /**
   * The cards to draw when some of the board has nothing to show: a card takes over the space of a hidden one that
   * stood right beside it (same row, same height). The saved layout stays as it is.
   */
  function withoutHidden(items, isHidden) {
    const shown = items.filter((it) => !isHidden(it)).map((it) => ({ ...it }));
    for (const gone of items.filter(isHidden)) {
      const beside = shown.find((it) => it.y === gone.y && it.h === gone.h && (it.x + it.w === gone.x || gone.x + gone.w === it.x));
      if (!beside) continue;
      beside.x = Math.min(beside.x, gone.x);
      beside.w += gone.w;
    }
    return shown;
  }

  /**
   * Cards standing side by side get shorter together when one of them is empty, to the tallest any of them needs.
   * `needOf(item)` is `{ rows, empty }`, or null for a card that fills whatever it is given. Beside a card of another
   * height nothing changes, because the room given up would stay open.
   */
  function shrinkEmpty(items, needOf) {
    return items.map((it) => {
      const beside = items.filter((o) => o.y < it.y + it.h && it.y < o.y + o.h);
      if (beside.some((o) => o.y !== it.y || o.h !== it.h)) return it;
      const needs = beside.map(needOf);
      if (!needs.every(Boolean) || !needs.some((n) => n.empty)) return it;
      return { ...it, h: Math.min(it.h, Math.max(...needs.map((n) => n.rows))) };
    });
  }

  function defaultLayout() {
    return {
      version: VERSION,
      breakpoints: { lg: DEFAULT_ITEMS.map(([widget, x, y, w, h]) => ({ i: widget, widget, x, y, w, h })) },
      customWidgets: [],
    };
  }

  const clampInt = (v, min, max) => Math.min(max, Math.max(min, Math.round(Number(v) || 0)));

  function collides(a, b) {
    return a.i !== b.i && a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  const byPosition = (a, b) => a.y - b.y || a.x - b.x;

  function fit(item, cols) {
    const w = clampInt(item.w, 1, cols);
    return { ...item, w, h: clampInt(item.h, 1, MAX_H), x: clampInt(item.x, 0, cols - w), y: clampInt(item.y, 0, MAX_Y) };
  }

  /**
   * Removes overlaps and floats every item as high as it can go. `priorityId` (the item the user is
   * moving) is placed first, so everything else makes room for it.
   */
  function compact(items, cols, priorityId = null) {
    const list = items.map((it) => fit(it, cols));
    const priority = list.find((it) => it.i === priorityId);
    const order = list.filter((it) => it !== priority).sort(byPosition);
    const placed = [];
    if (priority) placed.push(priority);
    for (const item of order) {
      const next = { ...item, y: 0 };
      // Fall to the first free slot at or below the top, never jumping above where collisions allow.
      let blocker = placed.find((p) => collides(next, p));
      while (blocker) {
        next.y = blocker.y + blocker.h;
        blocker = placed.find((p) => collides(next, p));
      }
      placed.push(next);
    }
    if (priority) {
      // The moved item floats up too, as long as it does not overlap anything.
      const others = placed.filter((p) => p.i !== priority.i);
      while (priority.y > 0 && !others.some((p) => collides({ ...priority, y: priority.y - 1 }, p))) priority.y -= 1;
    }
    return placed.sort(byPosition);
  }

  function moveItem(items, id, { x, y }, cols) {
    const next = items.map((it) => (it.i === id ? fit({ ...it, x: x ?? it.x, y: y ?? it.y }, cols) : it));
    return compact(next, cols, id);
  }

  function resizeItem(items, id, { w, h }, cols, minSize = {}) {
    const minW = Math.min(cols, minSize.w || 1);
    const next = items.map((it) => {
      if (it.i !== id) return it;
      // A card against the right edge still gets its minimum width: `fit` shifts it left.
      const width = clampInt(w ?? it.w, minW, Math.max(minW, cols - it.x));
      return fit({ ...it, w: width, h: clampInt(h ?? it.h, minSize.h || 1, MAX_H) }, cols);
    });
    return compact(next, cols, id);
  }

  /** Places a new item at a grid position; everything else makes room for it. */
  function insertItem(items, item, { x, y }, cols) {
    return compact([...items, fit({ ...item, x, y }, cols)], cols, item.i);
  }

  /**
   * Places a new item at a grid position by taking the top of `shareWith`'s space: that card starts below the new
   * one and gets shorter by as much, when it covers the same columns and stays at least `minH` rows tall. Otherwise
   * the new item is inserted and the others move down.
   */
  function shareItem(items, item, { x, y }, shareWith, cols, minH = 3) {
    const host = items.find((it) => it.i === shareWith);
    // The new card takes the top of the host's space, wherever the host sits now (y is only a fallback).
    const placed = fit({ ...item, x, y: host ? host.y : y }, cols);
    const fitsIn = host && host.x <= placed.x && host.x + host.w >= placed.x + placed.w && host.y === placed.y && host.h - placed.h >= minH;
    if (!fitsIn) return insertItem(items, item, { x, y }, cols);
    const rest = items.map((it) => (it.i === shareWith ? { ...it, y: it.y + placed.h, h: it.h - placed.h } : it));
    return compact([...rest, placed], cols, item.i);
  }

  /**
   * A widget's smallest size on one breakpoint. Minimums are declared in wide (12-column) units; the
   * 6-column layout has roughly twice the column width, and the 1-column layout is always full width.
   */
  function minForBreakpoint(min, bp) {
    const w = Math.max(1, min?.w || 1);
    const h = Math.max(1, min?.h || 1);
    if (bp === 'sm') return { w: 1, h };
    if (bp === 'md') return { w: w <= 2 ? w : w <= 6 ? 3 : COLS.md, h };
    return { w: Math.min(w, COLS.lg), h };
  }

  /** Grows items saved (or derived) below their minimum. Returns `items` itself when all fit. */
  function enforceMinimums(items, minOf, bp) {
    const cols = COLS[bp];
    let grew = false;
    const next = items.map((it) => {
      const min = minForBreakpoint(minOf(it), bp);
      const w = Math.min(cols, Math.max(it.w, min.w));
      const h = Math.max(it.h, min.h);
      if (w === it.w && h === it.h) return it;
      grew = true;
      return { ...it, w, h };
    });
    return grew ? compact(next, cols) : items;
  }

  function breakpointForWidth(width) {
    if (width >= 900) return 'lg';
    if (width >= 580) return 'md';
    return 'sm';
  }

  /** Derives a narrower layout from `lg`, keeping reading order. */
  function deriveBreakpoint(lgItems, bp) {
    const cols = COLS[bp];
    const ordered = [...lgItems].sort(byPosition);
    if (bp === 'lg') return compact(ordered, cols);
    if (bp === 'sm') {
      let y = 0;
      return ordered.map((it) => {
        const next = { ...it, x: 0, y, w: 1 };
        y += it.h;
        return next;
      });
    }
    const out = [];
    let y = 0;
    let open = null; // a half-width item waiting for a neighbour
    for (const it of ordered) {
      if (it.w > 6) {
        if (open) { open.w = cols; y += open.h; open = null; }
        out.push({ ...it, x: 0, y, w: cols });
        y += it.h;
      } else if (!open) {
        open = { ...it, x: 0, y, w: 3 };
        out.push(open);
      } else {
        const h = Math.max(open.h, it.h);
        open.h = h;
        out.push({ ...it, x: 3, y, w: 3, h });
        y += h;
        open = null;
      }
    }
    if (open) open.w = cols;
    return compact(out, cols);
  }

  /** Items for one breakpoint: the stored arrangement reconciled with `lg`, or derived from it. */
  function layoutForBreakpoint(layout, bp) {
    const lg = layout.breakpoints.lg;
    if (bp === 'lg') return compact(lg, COLS.lg);
    const stored = layout.breakpoints[bp];
    if (!stored || !stored.length) return deriveBreakpoint(lg, bp);
    const ids = new Set(lg.map((it) => it.i));
    const kept = stored.filter((it) => ids.has(it.i));
    const known = new Set(kept.map((it) => it.i));
    let bottom = kept.reduce((max, it) => Math.max(max, it.y + it.h), 0);
    for (const it of lg.filter((x) => !known.has(x.i)).sort(byPosition)) {
      kept.push({ ...it, x: 0, y: bottom, w: Math.min(it.w, COLS[bp]) });
      bottom += it.h;
    }
    return compact(kept, COLS[bp]);
  }

  function withBreakpoint(layout, bp, items) {
    return { ...layout, breakpoints: { ...layout.breakpoints, [bp]: items } };
  }

  function addItem(layout, item) {
    const lg = layout.breakpoints.lg;
    if (lg.length >= MAX_ITEMS || lg.some((it) => it.i === item.i)) return layout;
    const bottom = lg.reduce((max, it) => Math.max(max, it.y + it.h), 0);
    let placed = fit({ x: 0, y: bottom, ...item }, COLS.lg);
    // First free slot, reading left to right then top to bottom, so small widgets fill gaps.
    if (item.x === undefined && item.y === undefined) {
      search: for (let y = 0; y <= bottom; y += 1) {
        for (let x = 0; x + placed.w <= COLS.lg; x += 1) {
          const candidate = { ...placed, x, y };
          if (!lg.some((it) => collides(candidate, it))) {
            placed = candidate;
            break search;
          }
        }
      }
    }
    return withBreakpoint(layout, 'lg', [...lg, placed]);
  }

  function removeItem(layout, id) {
    const breakpoints = {};
    for (const [bp, items] of Object.entries(layout.breakpoints)) breakpoints[bp] = items.filter((it) => it.i !== id);
    return { ...layout, breakpoints };
  }

  function nextInstanceId(layout, widget, random = Math.random) {
    const used = new Set(layout.breakpoints.lg.map((it) => it.i));
    const base = widget.replace(/[^a-z0-9_-]/g, '_');
    let id = base;
    while (used.has(id)) id = `${base}-${Math.floor(random() * 1e8).toString(36)}`;
    return id.slice(0, 64);
  }

  /** Strict validation of a layout received over IPC or read from disk. */
  function validateLayout(raw) {
    const fail = (message) => ({ ok: false, message });
    if (!raw || typeof raw !== 'object' || !raw.breakpoints || typeof raw.breakpoints !== 'object') {
      return fail('layout.breakpoints is required');
    }
    const breakpoints = {};
    for (const bp of Object.keys(raw.breakpoints)) {
      if (!COLS[bp]) return fail(`unknown breakpoint "${bp}"`);
      const items = raw.breakpoints[bp];
      if (!Array.isArray(items) || items.length > MAX_ITEMS) return fail(`breakpoints.${bp} must be an array of at most ${MAX_ITEMS} items`);
      const seen = new Set();
      breakpoints[bp] = [];
      for (const it of items) {
        if (!it || !ITEM_ID_RE.test(String(it.i)) || !WIDGET_RE.test(String(it.widget))) return fail(`breakpoints.${bp} has an item with an invalid i or widget`);
        if (seen.has(it.i)) return fail(`breakpoints.${bp} repeats the instance id "${it.i}"`);
        if (![it.x, it.y, it.w, it.h].every(Number.isFinite)) return fail(`item "${it.i}" needs numeric x, y, w and h`);
        seen.add(it.i);
        const clean = fit({ i: it.i, widget: it.widget, x: it.x, y: it.y, w: it.w, h: it.h }, COLS[bp]);
        if (it.config !== undefined) {
          if (!it.config || typeof it.config !== 'object' || Array.isArray(it.config) || JSON.stringify(it.config).length > MAX_CONFIG_BYTES) {
            return fail(`item "${it.i}" config must be a small object`);
          }
          clean.config = it.config;
        }
        breakpoints[bp].push(clean);
      }
    }
    if (!breakpoints.lg) return fail('layout.breakpoints.lg is required');
    const customWidgets = Array.isArray(raw.customWidgets)
      ? [...new Set(raw.customWidgets.filter((id) => typeof id === 'string' && ITEM_ID_RE.test(id)))].slice(0, 200)
      : [];
    return { ok: true, layout: { version: VERSION, breakpoints, customWidgets } };
  }

  const api = {
    VERSION, COLS, MAX_ITEMS, FIXED_WIDGETS, LEGACY_HEIGHTS, migrateToFixedRows, sameLayout,
    defaultLayout, withoutHidden, shrinkEmpty, collides, compact, moveItem, resizeItem, insertItem, minForBreakpoint, enforceMinimums,
    breakpointForWidth, deriveBreakpoint,
    layoutForBreakpoint, withBreakpoint, addItem, shareItem, removeItem, nextInstanceId, validateLayout,
  };

  global.PolyKitBentoGrid = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/core/icons.js */
// PolyKit's line icons (UMD), drawn on a 24px grid in the text colour. Used by the document reader and the notebooks.
(function attachPolyKitIcons(global) {
  'use strict';

  const PATHS = Object.freeze({
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    right: '<path d="M9 6l6 6-6 6"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
    split: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M12 4.5v15"/>',
    full: '<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>',
    panel: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9 4.5v15"/>',
    fit: '<path d="M4 5v14M20 5v14M8 12h8M10.500 9L7.500 12l3 3M13.500 9l3 3-3 3"/>',
    area: '<path d="M5 8V6a1 1 0 0 1 1-1h2M16 5h2a1 1 0 0 1 1 1v2M19 16v2a1 1 0 0 1-1 1h-2M8 19H6a1 1 0 0 1-1-1v-2M11 5h2M11 19h2M5 11v2M19 11v2"/>',
    cursor: '<path d="M9 4h6M9 20h6M12 4v16"/>',
    moon: '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10z"/>',
    quote: '<path d="M9.500 7C6.500 8 5 10.300 5 13.500V17h5v-5H7.500M18.500 7c-3 1-4.500 3.300-4.500 6.500V17h5v-5h-2.500"/>',
    copy: '<rect x="8.500" y="8.500" width="11" height="11" rx="2"/><path d="M15.500 8.500v-2a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2"/>',
    comment: '<path d="M4.500 6.500a2 2 0 0 1 2-2h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4.500 3.500v-3.500a2 2 0 0 1-2-2z"/>',
    card: '<rect x="4" y="8" width="13" height="11" rx="2"/><path d="M8 5h10a2 2 0 0 1 2 2v8"/>',
    trash: '<path d="M4.500 7h15M9.500 7V4.500h5V7M6.500 7l1 12.500h9l1-12.500M10 11v5M14 11v5"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.700 0l3-3a4 4 0 0 0-5.700-5.700l-1 1M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1-1"/>',
    file: '<path d="M14 3.500H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-10zM14 3.500v5h5"/>',
    page: '<path d="M14 3.500H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-10zM14 3.500v5h5M9 13h6M9 16.500h4"/>',
    book: '<path d="M5 5.500a2 2 0 0 1 2-2h12v17H7a2 2 0 0 1-2-2zM5 18.500a2 2 0 0 1 2-2h12M9 7.500h6"/>',
    journal: '<rect x="4.500" y="5" width="15" height="15" rx="2.500"/><path d="M4.500 10h15M8.500 3v4M15.500 3v4"/>',
    star: '<path d="M12 4l2.500 5.200 5.700.8-4.100 4 1 5.700-5.100-2.700-5.100 2.700 1-5.700-4.100-4 5.700-.8z"/>',
    history: '<path d="M4.500 12a7.500 7.500 0 1 0 2.400-5.500L4.500 8.700M4.500 4.500v4.200h4.200M12 8v4.300l2.800 1.700"/>',
    clock: '<circle cx="12" cy="12" r="8"/><path d="M12 7.500V12l3 2"/>',
    outline: '<path d="M4.500 6.500h15M8.500 12h11M12.500 17.500h7"/>',
    list: '<path d="M9 6.500h11M9 12h11M9 17.500h11"/><circle cx="4.700" cy="6.500" r=".9"/><circle cx="4.700" cy="12" r=".9"/><circle cx="4.700" cy="17.500" r=".9"/>',
    ordered: '<path d="M10 6.500h10M10 12h10M10 17.500h10M4 5l1.500-.8V9M4 14.500c.3-1.300 2.600-1.200 2.300.2-.2.900-2.300 1.500-2.300 3h2.600"/>',
    task: '<rect x="4.500" y="4.500" width="15" height="15" rx="3"/><path d="M8.500 12.300l2.500 2.500 4.700-5.300"/>',
    text: '<path d="M5 7V5h14v2M12 5v14M9.500 19h5"/>',
    h1: '<path d="M4 6v12M12 6v12M4 12h8M16 10l3-2v10"/>',
    h2: '<path d="M4 6v12M11 6v12M4 12h7M15 10.500c0-3 5-3 5 0 0 2.300-5 4-5 7.500h5"/>',
    h3: '<path d="M4 6v12M11 6v12M4 12h7M15 9c.8-2 5-1.800 5 .8 0 2-2 2.400-3 2.400 1 0 3.200.5 3.200 2.800 0 3-4.500 3.500-5.400 1"/>',
    code: '<path d="M8.500 7.500L4 12l4.500 4.500M15.500 7.500L20 12l-4.500 4.500"/>',
    codeBlock: '<rect x="3.500" y="4.500" width="17" height="15" rx="2.500"/><path d="M9.500 9.500L7 12l2.500 2.500M14.500 9.500L17 12l-2.500 2.500"/>',
    table: '<rect x="3.500" y="5" width="17" height="14" rx="2"/><path d="M3.500 10h17M3.500 14.500h17M10 5v14"/>',
    image: '<rect x="3.500" y="5" width="17" height="14" rx="2.500"/><circle cx="8.800" cy="10" r="1.500"/><path d="M4 17l5-4 3.500 2.500L16 12l4.500 4"/>',
    divider: '<path d="M4 12h16M8 7h8M8 17h8"/>',
    math: '<path d="M17 6V4.500H7l5.500 7.500L7 19.500h10V18"/>',
    callout: '<path d="M12 4a6 6 0 0 0-3.500 10.900c.6.500 1 1.200 1 2.100h5c0-.9.400-1.600 1-2.100A6 6 0 0 0 12 4zM10 20h4"/>',
    cloze: '<path d="M7 5H4.500v14H7M17 5h2.500v14H17M9 14.500h6"/>',
    question: '<circle cx="12" cy="12" r="8"/><path d="M9.700 9.800c.2-2.700 4.700-2.500 4.600 0 0 1.700-2.300 1.800-2.300 3.700M12 16.300v.1"/>',
    embed: '<rect x="3.500" y="4.500" width="17" height="15" rx="2.500"/><path d="M7.500 9h9M7.500 12.500h9M7.500 16h5"/>',
    save: '<path d="M5 5.500a1 1 0 0 1 1-1h10l3.500 3.500V18.500a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1zM8.500 4.500v4.500h6V4.500M8 19.500v-6h8v6"/>',
    attach: '<path d="M18.500 11.500l-6.700 6.700a4.200 4.200 0 0 1-6-6l7.200-7.200a2.800 2.800 0 0 1 4 4l-7.200 7.200a1.400 1.400 0 0 1-2-2l6.200-6.200"/>',
    transfer: '<path d="M8 4.500v14M4.500 8L8 4.500 11.500 8M16 19.500v-14M12.500 16l3.500 3.500 3.500-3.500"/>',
    focus: '<circle cx="12" cy="12" r="3"/><path d="M4.500 9V6.500a2 2 0 0 1 2-2H9M15 4.500h2.500a2 2 0 0 1 2 2V9M19.500 15v2.500a2 2 0 0 1-2 2H15M9 19.500H6.500a2 2 0 0 1-2-2V15"/>',
    play: '<path d="M8 5.500v13l10.500-6.500z"/>',
    download: '<path d="M12 4.5v11M7.500 11l4.500 4.500 4.500-4.500M5 19.500h14"/>',
    upload: '<path d="M12 15.500v-11M7.500 9L12 4.500 16.500 9M5 19.500h14"/>',
    settings: '<path d="M4.500 7.500h8M17 7.500h2.500M4.500 16.500H7M11.500 16.500h8"/><circle cx="14.750" cy="7.500" r="2.250"/><circle cx="9.250" cy="16.500" r="2.250"/>',
    send: '<path d="M4.500 12H16M11.500 7l5 5-5 5M19.500 5v14"/>',
    repeat: '<path d="M17 3.500l3 3-3 3M20 6.500H8a4 4 0 0 0-4 4v1M7 20.500l-3-3 3-3M4 17.500h12a4 4 0 0 0 4-4v-1"/>',
    undo: '<path d="M8.500 5L4.500 9l4 4M4.500 9H14a5 5 0 0 1 0 10h-3"/>',
    redo: '<path d="M15.500 5l4 4-4 4M19.500 9H10a5 5 0 0 0 0 10h3"/>',
    alignLeft: '<path d="M4.500 6.500h15M4.500 12h9M4.500 17.500h12"/>',
    alignCenter: '<path d="M4.500 6.500h15M7.500 12h9M6 17.500h12"/>',
    alignRight: '<path d="M4.500 6.500h15M10.500 12h9M7.500 17.500h12"/>',
    direction: '<path d="M13 19V5M17 19V5M19 5h-8.500a3.500 3.500 0 0 0 0 7H13M9 15l-3.500 2.500L9 20"/>',
    select: '<path d="M6 4l12.500 7.500-5.500 1.500-3 5.500z"/>',
    note: '<path d="M5 6.500a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2V14l-5.500 5.500H7a2 2 0 0 1-2-2zM19 14h-3.500a2 2 0 0 0-2 2v3.500M8.500 9h7M8.500 12.500h4"/>',
    crop: '<path d="M7 3v14h14M3 7h14v14"/>',
    marker: '<path d="M14.500 4.500l5 5-8 8H7l-1.500-1.500v-3zM4 20.500h16M11 8l5 5"/>',
    tag: '<path d="M4.500 5.500v6l8.300 8.300a1 1 0 0 0 1.400 0l5.600-5.600a1 1 0 0 0 0-1.400L11.500 4.500h-6a1 1 0 0 0-1 1z"/><circle cx="8.300" cy="8.300" r="1"/>',
    tip: '<path d="M12 4a6 6 0 0 0-3.500 10.900c.6.500 1 1.200 1 2.100h5c0-.9.400-1.600 1-2.100A6 6 0 0 0 12 4zM10 20h4"/>',
    info: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8v.1"/>',
    warning: '<path d="M12 4.500l8.500 15h-17zM12 10v4.500M12 17v.1"/>',
  });

  /** Icon markup: app-authored paths only, so it is safe to put in innerHTML. An unknown name draws nothing. */
  function svg(name, size = 16) {
    return `<svg class="pk-icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || ''}</svg>`;
  }

  const api = { svg, names: () => Object.keys(PATHS), has: (name) => Boolean(PATHS[name]) };
  global.PolyKitIcons = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/core/shortcutState.js */
// The window's copy of the shortcut bindings. Starts from the registry defaults, then follows the main process.
(function attachPolyKitShortcutState(global) {
  'use strict';

  const inNode = typeof module !== 'undefined' && module.exports;
  const Shortcuts = inNode ? require('../../shared/shortcuts') : global.PolyKitShortcuts;
  const Platform = inNode ? require('../../shared/platform') : global.PolyKitPlatform;

  const platform = Platform.currentPlatform();
  // Recomputed when addons register their shortcuts (src/renderer/core/addons.js).
  let defaults = Shortcuts.resolveBindings({}, platform);
  const defaultGlobals = Shortcuts.resolveGlobalBindings({}, platform, defaults);
  let current = {
    bindings: defaults,
    overrides: {},
    globals: defaultGlobals,
    globalStatus: {},
    globalPaused: false,
  };
  const listeners = new Set();

  function apply(next) {
    if (!next?.bindings) return;
    const overrides = next.overrides || {};
    const globals = next.globals || Shortcuts.resolveGlobalBindings(overrides, platform, next.bindings);
    current = {
      bindings: next.bindings,
      overrides,
      globals,
      globalStatus: next.globalStatus || {},
      globalPaused: Boolean(next.globalPaused),
    };
    listeners.forEach((listener) => listener(current));
  }

  const binding = (id) => current.bindings[id] || '';
  const label = (id) => Shortcuts.format(binding(id), platform) || 'Not set';
  const globalInfo = (id) => current.globals[id] || { enabled: false, custom: false, accelerator: '' };
  const globalBinding = (id) => {
    const info = globalInfo(id);
    return info.enabled ? info.accelerator || '' : '';
  };
  const globalLabel = (id) => {
    const action = Shortcuts.getAction(id);
    const accel = globalBinding(id);
    if (accel) return Shortcuts.format(accel, platform);
    return action?.globalCapable ? 'Off' : 'Not set';
  };
  const isGlobalPaused = () => Boolean(current.globalPaused);

  /**
   * The label for a static token in markup. A token that is some action's default ('Mod+K') shows that action's
   * current keys; anything else (a key that cannot be rebound) is only formatted for the platform.
   */
  function labelForToken(token) {
    const raw = String(token || '');
    // The keys that open the sidebar's pages by their place, shown as one range while none of them was changed.
    if (raw === `Mod+1–${Shortcuts.PAGE_KEY_COUNT}`) {
      const moved = Shortcuts.ACTIONS.some((a) => a.id.startsWith('nav.page') && binding(a.id) !== defaults[a.id]);
      return moved ? 'Custom' : Shortcuts.format(raw, platform);
    }
    // Markup names a built-in action by the keys it had before any addon moved them.
    const wanted = Shortcuts.normalize(raw === 'Mod++' ? 'Mod+=' : raw, platform);
    const action = wanted && Shortcuts.CORE_ACTIONS.find((a) => Shortcuts.builtInDefaultFor(a, platform) === wanted);
    return action ? label(action.id) : Shortcuts.format(raw, platform);
  }

  /** Called after addons register their shortcuts: new defaults, then the main process's bindings again. */
  function refreshRegistry() {
    defaults = Shortcuts.resolveBindings({}, platform);
    const bindings = { ...defaults, ...current.bindings };
    for (const id of Object.keys(bindings)) if (!Shortcuts.getAction(id)) delete bindings[id];
    apply({ ...current, bindings, globals: null });
    if (connected) connected.get().then(apply).catch(() => {});
  }

  let connected = null;
  function connect(api) {
    connected = api || null;
    if (!api) return;
    api.onChanged(apply);
    api.get().then(apply).catch(() => {});
  }

  const api = {
    platform,
    binding,
    label,
    globalInfo,
    globalBinding,
    globalLabel,
    isGlobalPaused,
    labelForToken,
    apply,
    connect,
    refreshRegistry,
    get state() {
      return current;
    },
    get defaults() {
      return defaults;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  global.PolyKitShortcutState = api;
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/core/companionStorage.js */
// Kip's state adapter (UMD). Callers read and write synchronously against an in-memory copy; the
// main process owns the data (<userData>/companion.json). Without a bridge (Node tests, mock preload)
// it stays in memory.
(function attachPolyKitCompanionStorage(global) {
  'use strict';

  const LEGACY_KEYS = Object.freeze({
    custom: 'polykit_kip_custom_v1',
    ui: 'polykit_companion_ui_v1',
    celebratedLevel: 'polykit_kip_celebrated_level_v1',
  });
  const SAVE_DELAY_MS = 250;

  let cache = {};
  let dirty = new Set();
  let bridge = null;
  let saveTimer = null;
  let ready = false;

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
    try {
      return await load(api);
    } finally {
      ready = true;
    }
  }

  async function load(api) {
    if (!api?.get || !api?.save) {
      cache = { ...readLegacy(), ...cache };
      return false;
    }
    let res = await api.get();
    if (!res?.success) return false;
    if (!res.exists) res = await api.save(readLegacy(), { migrate: true });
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
    ready = false;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
  }

  /** True once loading was tried, so nothing is decided from a state that is still empty. */
  const isReady = () => ready;

  const api = { LEGACY_KEYS, get, set, flush, hydrate, isReady, reset };

  global.PolyKitCompanionStorage = api;
  global.addEventListener?.('pagehide', () => { flush(); });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/data.js */
// Kip's data: levels and what each one unlocks, his looks, his expressions and everything he says.
// No em dashes or en dashes anywhere in his words.
(function (root) {
  'use strict';

  const STORAGE_KEY = 'polykit_companion_ui_v1';
  const KIP_CUSTOM_STORAGE_KEY = 'polykit_kip_custom_v1';
  const KIP_CELEBRATED_LEVEL_KEY = 'polykit_kip_celebrated_level_v1';

  const BASE_VIBES = ['study', 'lofi', 'caffeine'];
  const VIBES = ['study', 'lofi', 'caffeine', 'synth', 'brew'];
  const BASE_WEATHERS = ['rain', 'stars', 'sunset'];
  const WEATHERS = ['rain', 'stars', 'sunset', 'shooting_stars', 'skyline_lights'];

  const VIBE_LABELS = {
    study: 'Study',
    lofi: 'Lo-Fi',
    caffeine: 'Caffeine',
    synth: 'Midnight Synth',
    brew: 'Artisan Brew',
  };

  const PROGRESSION_TITLES = [
    { minLevel: 1, title: 'Hatchling' },
    { minLevel: 2, title: 'Warm-Up' },
    { minLevel: 3, title: 'Night Scholar' },
    { minLevel: 4, title: 'Caffeine Sage' },
    { minLevel: 5, title: 'Desk Alchemist' },
    { minLevel: 6, title: 'CRT Virtuoso' },
    { minLevel: 7, title: 'Signal Architect' },
    { minLevel: 8, title: 'Lab Legend' },
    { minLevel: 9, title: 'Honors Luminary' },
    { minLevel: 10, title: 'Studio Laureate' },
    { minLevel: 11, title: 'Campus Maestro' },
    { minLevel: 12, title: 'Timeless Beacon' },
    { minLevel: 13, title: 'Pixel Scholar' },
    { minLevel: 14, title: 'Brew Master' },
    { minLevel: 15, title: 'CRT Artisan' },
    { minLevel: 16, title: 'Honors Fellow' },
    { minLevel: 17, title: 'Campus Luminary' },
    { minLevel: 18, title: 'Campus Icon' },
    { minLevel: 20, title: 'Rooftop Regular' },
    { minLevel: 22, title: 'Deep Diver' },
    { minLevel: 25, title: 'Mission Control' },
    { minLevel: 27, title: 'Open Book' },
    { minLevel: 30, title: 'Solid Gold' },
  ];

  // What each level gives. An id already earned never moves to a later level.
  // category: theme (screen colour), shell (body), accessory (worn), channel (his screen), prop (on the desk),
  // scene (window), place (room), tape (music). `line` is what he says about it, with an optional [face].
  const LEVEL_UNLOCKS = [
    { level: 1, category: 'theme', id: 'amber', name: 'Amber glass', desc: 'The screen he was born with.', line: '[smile] Amber. Like tea. Or a traffic light that believes in you.' },
    { level: 2, category: 'prop', id: 'succulent_1', name: 'Fern the cactus', desc: 'A small pot with a big personality.', line: "[happy] This is Fern. He's a cactus. Long story." },
    { level: 3, category: 'theme', id: 'mint', name: 'Mint glass', desc: 'A green screen, like the old computers.', line: '[cool] Green screen. Now I look like I know what a server is.' },
    { level: 3, category: 'channel', id: 'fire', name: 'Fireplace channel', desc: 'A log fire. Gives no heat at all.', line: '[happy] I put the fire on. It gives no heat at all. Enjoy.' },
    { level: 4, category: 'prop', id: 'kit', name: 'Kit the kit fox', desc: 'Moves in on the desk. Naps on Kip.', line: "[love] A fox! His name is Kit. We're keeping him. I've already told the lamp." },
    { level: 4, category: 'prop', id: 'desk_mat_accent', name: 'Desk mat and keyboard', desc: 'A tiny keyboard for tiny emails.', line: '[proud] I have a keyboard now. I have no fingers, but I have a keyboard.' },
    { level: 5, category: 'accessory', id: 'glasses', name: 'Round glasses', desc: 'Brass frames that follow his eyes.', line: "[calm] Glasses. My eyes are drawn on, but thank you, it's the thought." },
    { level: 6, category: 'prop', id: 'string_lights', name: 'String lights', desc: 'Little bulbs across the room.', line: '[shiny] Ooh. Tiny lamps. A whole family of them.' },
    { level: 6, category: 'channel', id: 'draw', name: 'Draw on me', desc: 'His glass becomes a sketchpad.', line: '[squeeze] You can draw on my face now. I want you to know I agreed to this.' },
    { level: 7, category: 'accessory', id: 'headphones', name: 'Headphones', desc: 'Big, soft and slightly too loud.', line: "[cool] What? Sorry, headphones. I said, WHAT?" },
    { level: 8, category: 'scene', id: 'shooting_stars', name: 'Shooting stars', desc: 'A night sky with better special effects.', line: '[star] Shooting stars. Quick, wish for something. I wished for batteries.' },
    { level: 8, category: 'shell', id: 'seafoam', name: 'Seafoam shell', desc: 'A cool green body.', line: '[proud] Seafoam. I feel like a very calm bathroom.' },
    { level: 9, category: 'theme', id: 'coral', name: 'Coral glass', desc: 'A warm pink screen.', line: "[squeeze] Coral. I'm not blushing, this is just my face now." },
    { level: 9, category: 'channel', id: 'fish', name: 'Fish tank channel', desc: 'Four fish. Press the glass to feed them.', line: '[curious] Four fish live in me now. Nobody asked how I feel about it. I feel great.' },
    { level: 10, category: 'prop', id: 'golden_mug', name: 'Golden mug', desc: 'The cup, but famous.', line: '[star] A golden mug. It is still empty. It is empty in GOLD.' },
    { level: 10, category: 'accessory', id: 'nightcap', name: 'Nightcap', desc: 'For the late shift.', line: '[sleepy] A nightcap. This is the most honest hat I own.' },
    { level: 11, category: 'prop', id: 'succulent_2', name: 'Fern grows up', desc: 'Bigger, rounder, just as prickly.', line: '[proud] Fern got bigger. They grow up so fast. Well. No. Extremely slowly.' },
    { level: 12, category: 'tape', id: 'synth', name: 'Midnight synth tape', desc: 'Music for driving through a city that is not there.', line: '[cool] Midnight synth. I own no car, but I am driving.' },
    { level: 12, category: 'place', id: 'train', name: 'Night train', desc: 'A window seat with hills going by.', line: '[whee] A train! I got us the window seat. All of them are window seats.' },
    { level: 13, category: 'theme', id: 'ice', name: 'Ice glass', desc: 'A cold blue screen.', line: '[calm] Ice blue. Very serious. I could read the news like this.' },
    { level: 13, category: 'shell', id: 'butter', name: 'Butter shell', desc: 'Soft yellow all over.', line: '[happy] Butter yellow. Please keep me away from toast.' },
    { level: 14, category: 'scene', id: 'skyline_lights', name: 'City skyline', desc: 'Lit windows across the river.', line: '[curious] A city. Every light is somebody else still working. Wave.' },
    { level: 14, category: 'channel', id: 'pong', name: 'Pong channel', desc: 'Move your pointer on the glass to play him.', line: "[smug] Pong. I should warn you, I've been practising against me." },
    { level: 15, category: 'prop', id: 'polaroids', name: 'Photos on a string', desc: 'Kip, Kit and a very blurry lamp.', line: '[love] I hung up our photos. You blinked in one. So did I, for once.' },
    { level: 15, category: 'accessory', id: 'propeller', name: 'Propeller cap', desc: 'Spins when he is pleased.', line: '[whee] A propeller! If I believe hard enough I will leave the desk.' },
    { level: 16, category: 'theme', id: 'paper', name: 'Paper glass', desc: 'Black and white, before it was cool.', line: '[smug] Black and white. I am now a classic.' },
    { level: 16, category: 'prop', id: 'succulent_3', name: 'Fern in bloom', desc: 'He did it. He made a flower.', line: '[gasp] Fern made a FLOWER. Nobody move. Nobody breathe on him.' },
    { level: 17, category: 'accessory', id: 'grad_cap', name: 'Graduation cap', desc: 'With a tassel that swings.', line: '[proud] A graduation cap. I majored in standing still.' },
    { level: 17, category: 'tape', id: 'brew', name: 'Coffee shop tape', desc: 'Slow jazz and somebody stirring something.', line: '[cool] Coffee shop jazz. I ordered nothing and stayed for four hours.' },
    { level: 18, category: 'prop', id: 'shelf_trophy', name: 'Trophy', desc: 'Best Television in This Room.', line: '[star] Best Television in This Room. It was close.' },
    { level: 18, category: 'shell', id: 'midnight', name: 'Midnight shell', desc: 'A deep blue body.', line: "[cool] Midnight blue. You can't see me. You can. But it's moodier." },
    { level: 19, category: 'channel', id: 'space', name: 'Space channel', desc: 'Stars. Press the glass to go faster.', line: '[shiny] Space! Press me and we go faster. Do not ask where.' },
    { level: 19, category: 'shell', id: 'walnut', name: 'Walnut shell', desc: 'Real wood. He insists.', line: '[smug] Walnut. I am furniture now. Expensive furniture.' },
    { level: 20, category: 'place', id: 'roof', name: 'Rooftop', desc: 'Sunset, fairy lights, fresh air.', line: '[star] A rooftop! Do not let me near the edge. I have no arms most of the time.' },
    { level: 21, category: 'scene', id: 'snow', name: 'Snow', desc: 'Quiet, white, and safely outside.', line: '[snug] Snow. Finally, weather that looks like my reception.' },
    { level: 21, category: 'prop', id: 'onair', name: 'On Air sign', desc: 'Lights up while you focus.', line: "[focus] On Air. When that is lit, we're working. I will whisper." },
    { level: 22, category: 'accessory', id: 'party', name: 'Party hat', desc: 'There does not have to be a reason.', line: '[whee] Party hat! Whose birthday is it? Mine? Every day? Agreed.' },
    { level: 22, category: 'place', id: 'sub', name: 'Submarine', desc: 'Two portholes and a lot of pipes.', line: '[wow] We are underwater. In a box. And I am electrical. This is fine.' },
    { level: 23, category: 'shell', id: 'bubblegum', name: 'Bubblegum shell', desc: 'Pink. Extremely pink.', line: '[love] Pink! I should have been pink the whole time.' },
    { level: 23, category: 'accessory', id: 'beanie', name: 'Beanie', desc: 'Knitted, wide, warm.', line: '[snug] A beanie. Somebody knitted this for a television. I love people.' },
    { level: 24, category: 'prop', id: 'duck', name: 'Rubber duck', desc: 'Explain your problem to him.', line: '[think] A duck. Explain the problem to him. He is a better listener than me.' },
    { level: 25, category: 'place', id: 'orbit', name: 'Orbit', desc: 'The whole planet, going past.', line: '[gasp] That is EVERYONE. Everyone is down there. Hi, everyone!' },
    { level: 25, category: 'theme', id: 'grape', name: 'Grape glass', desc: 'Purple, and not sorry about it.', line: '[wink] Purple. I taste like cough medicine and mystery.' },
    { level: 26, category: 'accessory', id: 'wizard', name: 'Wizard hat', desc: 'The stars on it twinkle.', line: '[think] I put on my hat. I can now turn homework into finished homework. Slowly. With you.' },
    { level: 27, category: 'shell', id: 'clear', name: 'See-through shell', desc: 'All his wires, on display.', line: "[squeeze] You can see my INSIDES. Is that where that screw went?" },
    { level: 28, category: 'tape', id: 'chip', name: 'Arcade tape', desc: 'Bleeps you can study to.', line: '[star] Arcade music. This is my native language.' },
    { level: 29, category: 'scene', id: 'aurora', name: 'Northern lights', desc: 'The sky, showing off.', line: '[shiny] The northern lights. It is just the sky having good reception.' },
    { level: 30, category: 'shell', id: 'gold', name: 'Solid gold Kip', desc: 'You did this. Look at him.', line: '[gasp] I am GOLD. You studied so much that I turned into GOLD.' },
    { level: 30, category: 'accessory', id: 'crown', name: 'Crown', desc: 'He will be insufferable.', line: '[smug] A crown. You may approach the desk.' },
  ];

  // Found by playing with him, whatever his level. The hint is shown until then.
  const SECRETS = [
    { category: 'channel', id: 'saver', name: 'Screensaver channel', desc: 'It hit the corner. You saw it.', hint: 'Leave him alone for a while, then watch closely.', line: '[gasp] You were THERE. For the corner. We never have to talk about anything else.' },
    { category: 'accessory', id: 'fox_ears', name: 'Fox ears', desc: 'Kit approves.', hint: 'Somebody on the desk likes being petted.', line: '[snug] Do I look like Kit? He says no. He says it with his whole face.' },
    { category: 'accessory', id: 'headband', name: 'Champion headband', desc: 'You beat him at Pong.', hint: 'He is very sure he cannot be beaten.', line: '[focus] The headband. I put it on when I lose, so I look like I tried.' },
    { category: 'accessory', id: 'tomato', name: 'Tomato hat', desc: 'Four focus rounds in one day.', hint: 'Four rounds in one day would do it.', line: '[proud] Four rounds, one day, one tomato. I am a very productive salad.' },
  ];

  const unlockLevelOf = (id) => LEVEL_UNLOCKS.find((u) => u.id === id)?.level || 1;
  /** { id: { id, name, unlockLevel, ... } } for the unlocks of one category, plus what everyone starts with. */
  function table(category, base = {}) {
    const out = {};
    for (const [id, name] of Object.entries(base)) out[id] = { id, name, unlockLevel: 1 };
    for (const u of LEVEL_UNLOCKS) if (u.category === category) out[u.id] = { id: u.id, name: u.name, unlockLevel: u.level };
    for (const u of SECRETS) if (u.category === category) out[u.id] = { id: u.id, name: u.name, unlockLevel: Infinity, secret: true };
    return out;
  }

  const PHOSPHOR_THEMES = {
    amber: { id: 'amber', name: 'Amber glass', unlockLevel: 1, primary: '#FFBE55', glow: '#E09132', secondary: '#FFF3D1', screenTop: '#2D1D10', screenMid: '#1C120A', screenBot: '#120B06' },
    mint: { id: 'mint', name: 'Mint glass', unlockLevel: unlockLevelOf('mint'), primary: '#7CF2B8', glow: '#3EC987', secondary: '#E0FFF0', screenTop: '#0E291D', screenMid: '#0A1C14', screenBot: '#06110C' },
    coral: { id: 'coral', name: 'Coral glass', unlockLevel: unlockLevelOf('coral'), primary: '#FF9678', glow: '#E05A40', secondary: '#FFE5DD', screenTop: '#2E1510', screenMid: '#1D0D0A', screenBot: '#130705' },
    ice: { id: 'ice', name: 'Ice glass', unlockLevel: unlockLevelOf('ice'), primary: '#84D9FF', glow: '#4BA3DC', secondary: '#E5F7FF', screenTop: '#0E2233', screenMid: '#091622', screenBot: '#050C14' },
    paper: { id: 'paper', name: 'Paper glass', unlockLevel: unlockLevelOf('paper'), primary: '#F5EFE4', glow: '#C4B9A9', secondary: '#FFFFFF', screenTop: '#27231E', screenMid: '#1A1713', screenBot: '#100E0B' },
    grape: { id: 'grape', name: 'Grape glass', unlockLevel: unlockLevelOf('grape'), primary: '#D3A4FF', glow: '#9A6BD0', secondary: '#F6EAFF', screenTop: '#24163A', screenMid: '#190F26', screenBot: '#100919' },
  };

  const KIP_ACCESSORIES = table('accessory');
  const KIP_SHELLS = table('shell', { terracotta: 'Terracotta shell' });
  const KIP_CHANNELS = table('channel', { kip: 'Kip', timer: 'Timer', next: 'Next up', cards: 'Cards' });
  const KIP_PLACES = table('place', { studio: 'The studio' });
  const KIP_TAPES = table('tape', { lofi: 'Side A, lo-fi' });
  // 'auto' follows the time of day.
  const WINDOW_SCENES = table('scene', { auto: 'Time of day', day: 'Daylight', sunset: 'Sunset', night: 'Night', rain: 'Rain' });
  // Things on the desk that can be put away. Fern is one thing however big he gets.
  const KIP_PROPS = table('prop');

  const EXPRESSION_CATALOG = [
    // Existing 11 faces
    'due_study',
    'chill_headphones',
    'exam_coffee',
    'urgent_sweat',
    'addon_warn',
    'late_sleep',
    'wink',
    'surprised',
    'glitch',
    'love',
    'flustered',
    // 24 context-aware expressions
    'pomodoro_focus',
    'pomodoro_break',
    'pomodoro_done',
    'exam_crunch',
    'streak_fire',
    'victory_stars',
    'morning_yawn',
    'morning_bright',
    'afternoon_tea',
    'weekend_shades',
    'in_class_notes',
    'class_soon',
    'addon_alert',
    'addon_ok',
    'addon_milestone',
    'caffeine_wired',
    'inbox_mail',
    'rainy_cozy',
    'starry_dream',
    'sunset_glow',
    'lamp_dark_glow',
    'deep_think',
    'dizzy_poke',
    'smug_coder',
    // 5 extra rare / celebration expressions (40 total)
    'level_up_party',
    'starry_eyed',
    'artisan_sip',
    'scholar_wink',
    'vibing_beats',
  ];

  function noDashes(str) {
    return String(str || '').replace(/[\u2014\u2013]/g, ', ');
  }

  function fillTemplate(tpl, vars = {}) {
    const out = String(tpl || '').replace(/\{(\w+)\}/g, (_, k) => {
      const val = vars[k];
      return val !== undefined && val !== null && val !== '' ? String(val) : '';
    });
    return noDashes(out);
  }

  // How Kip talks. He is a second-hand television who thinks he is staff: loyal, nosy, a bit dramatic, never a nag.
  // The useful part comes first, then the joke. One thought a line. He teases himself and Kit, never you.
  // A line may start with [face] or [face channel]; without one the bank's face below is used. Addons add plain
  // lines to these banks (api.kip.addLines), so a bank keeps its name.
  const MESSAGE_BANK = {
    // ---- hello ----
    morningEarly: [
      "[happy] Good morning! I've been on since six. Nobody asked me to be.",
      '[yawn] Morning. I dreamt I was a microwave. Very warm. Very stressful.',
      "[squeeze] You're up! Kit slept on my vents again. I'm toasty and furious.",
      '[smile] First one here! I saved you the good chair. It is the only chair.',
      '[curious] Morning. Today has never been used before. Smells new.',
      '[happy] Good morning! My tubes are warm, my antennas are combed, we are live.',
      '[yawn] Morning. Even the clock needed a minute to believe it was this early.',
      '[smile] Early start! Fern did not move all night. Classic Fern.',
      '[cool] Morning broadcast begins now. Weather report: cozy inside, suspicious outside.',
      '[love] Look who beat the sun! Or tied with it. Either way, good morning.',
      '[cheeky] Good morning. I practised looking awake for twenty minutes before you got here.',
    ],
    hello: [
      '[curious] There you are. I was about to start talking to the lamp.',
      "[happy] You're back! Act natural, everyone.",
      "[wink] Hi. Here's the lineup: you, me, and absolutely no adverts.",
      '[love] Oh good, my favourite person. Second favourite is the repairman.',
      "[smile] Welcome back. Nothing broke. Don't check.",
      '[happy] Hey! I kept your seat warm. Well, I kept my own glass warm. Same spirit.',
      '[cheeky] You walked in right before I beat my own record at staring at the wall.',
      '[curious] Welcome back. Did you bring snacks, or just good intentions?',
      '[proud] Desk status: lamp intact, cactus upright, fox suspicious. All clear.',
      '[smile] Ah, the boss is here. Quick, Kit, look like you know spreadsheets.',
      '[snug] Good to see you. Pull up a chair, I just finished warming up.',
      '[wink] Back on air! Same studio, brand new hour.',
    ],
    away: [
      '[sad] It has been days! I did all my best material for Kit. He left halfway.',
      "[gasp] You're back! I learned a new face while you were gone. This is it.",
      "[side] I'm not upset you were gone. I'm a television. I'm fine. Hi.",
      '[love] Look who remembered where the studio is! I missed your typing.',
      '[proud] While you were away I guarded the desk from dust. Mostly I lost. Welcome back!',
      '[happy] You returned! Fern grew approximately zero millimetres in your honour.',
      '[curious] Back from the outside world! Tell me everything. Is it still round?',
    ],
    first: ["[happy] Hi! I'm Kip. Poke me, turn my dial, bend my antennas. Gently. I'm vintage."],
    // ---- classes ----
    classNext: [
      '[wow next] {classCourse} {classCd}, {classLoc}. Go, go! I will guard the desk.',
      '[smile next] {classCourse} starts {classCd}, {classLoc}. Take a pen that works this time.',
      '[focus next] {classCourse} {classCd}, {classLoc}. Leaving now is on time. Leaving soon is not.',
      '[curious next] {classCourse} {classCd}, {classLoc}. Bring me back a fact.',
      '[cool next] {classCourse} {classCd}, {classLoc}. Look like you did the reading.',
      '[happy next] {classCourse} {classCd}, {classLoc}. Grab water, charger, and your best nodding face.',
      '[wink next] {classCourse} {classCd}, {classLoc}. Sit somewhere you can actually see the board.',
      '[proud next] {classCourse} starts {classCd}, {classLoc}. I would come, but I have a very short cord.',
      '[love next] {classCourse} {classCd}, {classLoc}. Have a good one, I will hold the fort.',
      '[cheeky next] {classCourse} {classCd}, {classLoc}. Do not let Kit sneak into your bag again.',
      '[calm next] {classCourse} starts {classCd}, {classLoc}. Deep breath, easy walk, you got this.',
    ],
    classInProgress: [
      '[side] {classCourse} is on right now. If you are in it, hello from under the table.',
      '[think] {classCourse} is on. I am watching my fish quietly so you can listen.',
      '[focus] {classCourse} is live. Take the weird notes, those are always on the test.',
      '[wink] Still in {classCourse}! I am keeping my voice down so the front row does not hear.',
      '[calm] {classCourse} in progress. One good question beats three pages of copying.',
      '[curious] Listening to {classCourse}? Write down anything the lecturer repeats twice.',
      '[snug] {classCourse} is rolling. I am cheering silently at zero decibels.',
    ],
    classBack: [
      '[curious] Back already? Quick, tell me one thing from {classCourse} before it falls out.',
      '[happy] How was {classCourse}? I reorganised my channels. It took a minute.',
      '[love] {classCourse} is over and you survived. I never doubted you. Kit did.',
      '[smile] Welcome back from {classCourse}! Three bullet points now saves an hour next week.',
      '[wink] {classCourse} done. Drink some water before your brain tries to file all that away.',
      '[proud] One more {classCourse} in the books. Turn the messy notes into two cards later?',
      '[snug] Back at the desk after {classCourse}. Stretch your shoulders, they were up by your ears.',
      '[think] How did {classCourse} go? Scale of smooth reception to pure static.',
    ],
    classDone: [
      '[happy] No more classes today. The rest of it is yours.',
      '[cool] That is all the classes. We can take our shoes off. I have no shoes.',
      '[smile] Classes done. Next one is {soonestLabel}. Until then, we roam free.',
      '[whee] No more classes today. Take off the backpack. Take off both backpacks.',
      '[snug] Last bell rung. Nothing on the timetable until {soonestLabel}.',
      '[proud] Timetable cleared for today! Even the clock looks relieved.',
      '[love] All classes finished. Do one tiny wrap-up, then let your brain breathe.',
      '[wink] Free schedule from here on out. Next stop is {soonestLabel}.',
      '[calm] No more lectures today. Just you, the desk, and a very lazy fox.',
    ],
    // ---- exams and deadlines ----
    exam: [
      '[think] {examTitle} is {examTag} away. That is loads. Do not ask Kit, he says it is not.',
      '[calm] {examTitle} in {examTag}. A few cards a day and we stroll in.',
      '[focus] {examTag} until {examTitle}. I have cleared my schedule. I had no schedule.',
      '[wink] {examTitle}, {examTag}. Start with the bit you like least. Then we never see it again.',
      '[calm] {examTitle} in {examTag}. One small bit today and it stops being scary.',
      '[smile] {examTag} to {examTitle}. Future you will send thank-you cards for ten minutes today.',
      '[proud] {examTitle} is {examTag} out. Slow and steady beats midnight panic every single time.',
      '[curious] {examTitle} in {examTag}. Which topic still feels like static? Let us tune that one first.',
      '[love] {examTag} until {examTitle}. Plenty of runway. We are going to cruise right into it.',
      '[cool] {examTitle} in {examTag}. Little bites each day, zero drama at the end.',
    ],
    examTomorrow: [
      "[love] {examTitle} is tomorrow. You know more than you think. I've been watching you.",
      '[calm] {examTitle} tomorrow. One easy pass, bag by the door, then bed. I will keep the light on.',
      '[proud] Tomorrow, {examTitle}. Tonight, sleep. It is the only cheating that works.',
      '[smile] {examTitle} is tomorrow. Pack your pen tonight so morning you has one less job.',
      '[snug] One quick skim for {examTitle}, then let sleep do the heavy lifting.',
      '[wink] {examTitle} tomorrow! No cramming past midnight. Tired brains forget the easy ones.',
      '[love] {examTitle} tomorrow. You put the hours in. Trust the work and rest up.',
    ],
    examDay: [
      "[star] It's {examTitle} day! Pen, water, ID. I'd wish you luck but I've seen you work.",
      '[proud] {examTitle} today. Go be brilliant. I will be here, chewing my own cable.',
      '[love] {examTitle} today. Breathe in. Now out. That is the first question done.',
      '[smile] {examTitle} day! Read the question twice, answer the easy ones first, smile at the tricky ones.',
      '[happy] Big day: {examTitle}. Eat something real, bring water, leave the worry on my desk.',
      '[cool] {examTitle} today. Walk in like you own the lecture hall. Leave the podium there, though.',
      '[star] Today is {examTitle}. I turned my brightness up a notch for good luck.',
    ],
    examSoon: [
      '[wow] {examTitle} starts in under an hour. Water, pen, shoes. In any order.',
      '[love] {examTitle}, less than an hour. Off you go. I am already proud, it is embarrassing.',
      '[calm] Under an hour to {examTitle}. Close the notes now. What you know is already packed.',
      '[smile] {examTitle} is nearly here! Deep breath, steady hands, go show them.',
      '[proud] Less than an hour to {examTitle}. I will keep the desk warm for your victory lap.',
      '[star] {examTitle} soon! Shake out your hands, sip some water, you are ready.',
    ],
    urgent: [
      '[worry] {urgentTitle} is due {dueWhen}. Finished and ugly beats pretty and late.',
      '[curious] {urgentTitle}, due {dueWhen}. One small bite now and it stops growling.',
      '[think] {urgentTitle} is due {dueWhen}. No panic. I checked, there is still time.',
      '[think] {urgentTitle} is due {dueWhen}. Open it for five minutes. That is how it always starts.',
      '[focus] {urgentTitle} is due {dueWhen}. Just write the messy first draft. Editing is easier.',
      '[calm] {urgentTitle}, due {dueWhen}. One section now, quick break, next section. Easy.',
      '[wink] {urgentTitle} is due {dueWhen}. Let us knock the scary part out while the lamp is warm.',
      '[smile] {urgentTitle} is due {dueWhen}. Half done is already miles better than staring at it.',
      '[side] {urgentTitle}, due {dueWhen}. It looks bigger than it is. Open it and watch it shrink.',
    ],
    dueSoon: [
      '[focus] {urgentTitle} is due {dueWhen}. Shall we ruin its day?',
      '[side] {urgentTitle}, due {dueWhen}. Just open it. I will look away.',
      '[wow] {urgentTitle} wants to be in {dueWhen}. Send the version you have. It counts.',
      '[focus] {urgentTitle}, due {dueWhen}. Close the extra tabs, one sprint, send it off.',
      '[calm] {urgentTitle} is due {dueWhen}. Done beats perfect when the clock is ticking.',
      '[proud] Final stretch on {urgentTitle}, due {dueWhen}. Check the filename, hit submit, breathe.',
      '[wink] {urgentTitle} is due {dueWhen}. Ten focused minutes and we are out of the woods.',
      '[love] {urgentTitle}, due {dueWhen}. You have pulled off tighter finishes than this. Go get it.',
    ],
    // ---- cards ----
    due: [
      '[smile cards] {dueCards} card{duePlural} ready. That is one advert break. Two if you make tea.',
      '[curious cards] {dueCards} card{duePlural} waiting. I peeked. You know most of them.',
      '[wink cards] {dueCards} card{duePlural} came back to see you. They missed you. They are clingy.',
      '[proud cards] {dueCards} card{duePlural} due. A small one. Shall we get it over with?',
      '[happy cards] {dueCards} card{duePlural} lined up neatly. Knock out five and see how fast it flies.',
      '[calm cards] {dueCards} card{duePlural} ready for review. Short burst now keeps the pile tiny.',
      '[cheeky cards] {dueCards} card{duePlural} waiting in the lobby. They brought their own chairs.',
      '[focus cards] {dueCards} card{duePlural} due. Two minutes of honest recall beats an hour of rereading.',
      '[love cards] {dueCards} card{duePlural} ready. Your future exam self is cheering from the stands.',
      '[cool cards] {dueCards} card{duePlural} on deck. Tap through them while the coffee cools.',
    ],
    reviewedGood: [
      '[proud] All done, {reviewedToday} today. Your brain is slightly heavier now. Mind the stairs.',
      '[star] {reviewedToday} cards! I would high five you but, you know. Glass.',
      '[happy] Every card, gone. {reviewedToday} of them. I kept count on my antennas. Twice round.',
      '[whee] Zero cards left after {reviewedToday} today! Clean sweep!',
      '[love] {reviewedToday} cards reviewed and the queue is spotless. Look at that discipline.',
      '[cool] {reviewedToday} cards done. Spaced repetition is doing the rest while you live your life.',
      '[smug] All {reviewedToday} cards cleared. My reception gets clearer every time you finish a deck.',
      '[snug] Queue empty, {reviewedToday} reviewed today. That is the good kind of quiet.',
    ],
    streakFire: [
      '[star] {streakDays} days in a row! I told the lamp. The lamp is thrilled.',
      '[love] {streakDays} days. At this point I think you might like me.',
      '[proud] {streakDays} days running. Fern is taking notes. He has nowhere to put them.',
      '[whee] {streakDays} day streak! That is a whole season of good habits.',
      '[cool] {streakDays} days straight. Even Kit looked up from his nap to nod.',
      '[happy] {streakDays} days without missing a beat. You make it look easy.',
      '[shiny] {streakDays} days in a row! I polished my glass to match.',
      '[star] {streakDays} days! That streak is warmer than my back vents.',
    ],
    // ---- tasks ----
    taskDone: [
      '[star] {doneTitle}: DONE! That noise was me clapping. I have no hands. It was hard.',
      '[proud] {doneTitle} is finished. You are terrifying. Keep going.',
      '[happy] Crossed off {doneTitle}! I felt that in my tubes.',
      '[cheeky] {doneTitle} never stood a chance.',
      '[whee] {doneTitle}? Gone. Vanished. Who was that? Nobody knows.',
      '[cool] {doneTitle}: ticked and retired. Next!',
      '[love] {doneTitle} is out of your hair. Does that not feel lighter?',
      '[smug] Another one down: {doneTitle}. This desk is unstoppable.',
      '[shiny] {doneTitle} complete! I gave it a little mental fireworks show.',
      '[happy] Goodbye, {doneTitle}. Thank you for visiting the list. Never come back.',
      '[proud] {doneTitle}, sorted. One fewer thing bouncing around in your head.',
    ],
    tasksMomentum: [
      '[smug] {completedToday} task{completedPlural} done so far. The list has started avoiding eye contact.',
      '[proud] {completedToday} task{completedPlural} ticked. I like this episode.',
      '[happy] {completedToday} task{completedPlural} finished today! The momentum is real.',
      '[cool] Already {completedToday} down today. That is a proper roll.',
      '[wink] {completedToday} task{completedPlural} cleared. Pick one small one next and keep the streak warm.',
      '[love] Look at you, {completedToday} done already. Kit is impressed and he is hard to impress.',
      '[star] {completedToday} ticked off today. Smooth signal, zero static.',
    ],
    allTasksDone: [
      '[gasp] The list is empty. I checked twice. What do people do now?',
      '[cool] Nothing left to do. We are, legally speaking, on holiday.',
      '[star] Empty list! I am going to frame it. It is a picture of nothing. Beautiful.',
      '[whee] Zero tasks left! Go do something wildly unproductive to celebrate.',
      '[proud] Every single task ticked. I am putting a gold star on the whole desk.',
      '[snug] Nothing left on the list. Tea, music, or a very serious nap.',
      '[happy] Task list: completely clear. That is rarer than a clear broadcast on channel nine.',
      '[love] All done! Close the tabs with pride. You earned the quiet.',
    ],
    inboxUnread: [
      '[curious] {unreadCount} unread message{unreadPlural}. I did not read them. I read the first word. It was "Hi".',
      '[smile] You have {unreadCount} message{unreadPlural}. You are popular. I get static.',
      '[wink] {unreadCount} unread message{unreadPlural} waiting. Might be good news, might be a room change.',
      '[side] {unreadCount} message{unreadPlural} in the inbox. I promised not to peek. Mostly.',
      '[curious] {unreadCount} unread message{unreadPlural}. Quick skim later so nothing sneaks up?',
      '[calm] You have {unreadCount} unread message{unreadPlural} whenever you feel like opening the post.',
    ],
    // ---- focus ----
    pomodoroFocus: [
      "[focus] Shh. We're live.",
      "[focus] Lights down. I'm a candle now. Don't look at me.",
      '[focus] Going quiet. See you on the other side.',
      '[focus] You work. I burn dramatically. Good plan.',
      '[focus] Do not disturb mode: on. Kit is on mute too.',
      '[focus] One thing at a time. I will watch the clock so you do not have to.',
      '[focus] Studio quiet. Rolling tape on this round.',
      '[focus] Turning my small talk off. Just steady light until the bell.',
      '[focus] Phones down, tabs tidy. See you at the break.',
      '[focus] Locking in with you. I will keep the candle steady.',
    ],
    pomodoroBreak: [
      '[smile] Break. Go look at something that is not a rectangle. Sorry, me included.',
      '[happy] Tea time. Mine is imaginary. Yours should not be.',
      '[snug] Break. Kit is already stretching. Copy him.',
      '[wink] Break. Stand up. Yes, all the way.',
      '[cheeky] Officially not working. Enjoy it with your whole chest.',
      '[calm] Break time. Roll your shoulders, unclench your jaw, sip some water.',
      '[happy] Five minutes of being a person instead of a productivity machine.',
      '[love] Step away from the keyboard for a minute. The work will still be right here.',
      '[cool] Intermission! Stretch your legs, look out a real window.',
      '[snug] Break time. Let the last round settle in before the next one.',
      '[whee] Break! Do a tiny lap of the room. Pretend you are checking the perimeter.',
    ],
    pomodoroComplete: [
      '[happy] And CUT! Good take. Go find some water.',
      '[whee] Time! Stand up and wiggle. Only I can see you, and I am cheering.',
      '[proud] Round done. That was lovely to watch. In a normal way.',
      '[star] That was real work. I watched. I did not blink. I cannot.',
      '[love] Focus round finished! You stayed with it the whole way.',
      '[cool] Bell rung! Solid round. Shake out your hands and grab a breather.',
      '[proud] Another round in the bank. That is how big projects quietly disappear.',
      '[happy] Ding! Candle burned all the way down. Take your break, you earned it.',
      '[smug] Round complete. We make a terrifyingly good team.',
      '[snug] Finished! Let your eyes rest on something far away for a moment.',
    ],
    breakEnd: [
      "[smile] Ad break's over. Same channel?",
      '[wink] And we are back. Another round, or shall we pretend I said nothing?',
      '[curious] Break is up! Ready for one more round, or calling it a win?',
      '[happy] Welcome back from intermission. Ready when you are.',
      '[calm] Break finished. No rush, start the next round whenever your chair stops spinning.',
      '[cool] Back on air! Shall we line up another focus block?',
      '[smile] Tea finished? Whenever you want round two, I have my candle ready.',
    ],
    eyeBreak: [
      '[calm] Look at something far away for twenty seconds. I will not be offended.',
      '[wink] Twenty seconds of window, please. Your eyes sent me a letter.',
      '[smile] Quick eye break: find the farthest corner of the room and blink a few times.',
      '[snug] Look past me for twenty seconds. I am charming, but not at thirty centimetres.',
      '[love] Rest your eyes on the distance for twenty seconds. Your future self says thanks.',
      '[calm] Blink, soften your shoulders, look far away for twenty seconds.',
      '[cheeky] Twenty seconds looking away from glowing glass. Yes, even my glowing glass.',
    ],
    timerUp: [
      '[wow] Ding! Your {timerMinutes} minute{timerPlural} just ran out of the building.',
      '[happy] Ding! {timerMinutes} minute{timerPlural}, all used. I hope they were good ones.',
      '[star] Time! {timerMinutes} minute{timerPlural} on the dot. Precision television.',
      '[smile] Bell! Your {timerMinutes} minute{timerPlural} timer is done.',
      '[wink] Ding ding! {timerMinutes} minute{timerPlural} went fast, did it not?',
      '[proud] Your {timerMinutes} minute{timerPlural} hourglass just ran dry. Right on cue.',
      '[cool] {timerMinutes} minute{timerPlural} up! That is my best kitchen-timer impression.',
    ],
    // ---- the clock ----
    lateNight: [
      "[yawn] It's {clock}. Even the test card has gone home.",
      "[sleepy] It's {clock}. I'd put my nightcap on, but I'd like some company.",
      '[asleep] Mmh. {clock}. Tomorrow you is going to have words with tonight you.',
      '[sleepy] This is the hour when typos are born. Bed is right there.',
      '[yawn] It is {clock}. Everything feels harder at this hour. Sleep makes it smaller.',
      '[snug] Late shift at {clock}. Wrap this last bit cleanly and let the pillow take over.',
      '[calm] {clock} already. Save your work, close the lid, pick it up fresh in the morning.',
      '[side] It is {clock}. Only owls, bakers, and students are awake. And one tiny TV.',
      '[love] Still up at {clock}? Do not forget water, and do not stay much longer.',
      '[sleepy] {clock}. My signal is getting fuzzy, which means it is definitely bedtime.',
    ],
    midday: [
      '[curious] Midday check-in: have you eaten something that is not caffeine?',
      '[smile] Halfway through the day! Good moment for lunch and a quick reset.',
      '[snug] Noon vibes. Step away for a real bite, your brain runs on fuel too.',
      '[happy] Lunch hour! I cannot eat, so I live vicariously through your sandwich.',
      '[wink] Midday! Drink a whole glass of water and un-shrimp your posture.',
      '[calm] Half the day done, half to go. Plenty of time for the important bit.',
    ],
    afternoonSlump: [
      '[sleepy] It is that part of the afternoon where everything is soup. Water helps.',
      '[yawn] Mid afternoon. Kit has the right idea. Kit is asleep.',
      '[calm] Afternoon dip! Do the smallest, easiest task first to wake the gears up.',
      '[smile] Three o clock fog is real. Stand up for thirty seconds, then pick one tiny win.',
      '[curious] Mid-afternoon check: fresh air, cold water, or a five-minute card sprint?',
      '[snug] That sleepy afternoon hour. One cup of tea and a twenty-five minute timer works wonders.',
      '[cheeky] Afternoon energy level: slightly warm biscuit. Let us keep it gentle.',
      '[wink] When the afternoon drags, pick a task so small it feels silly not to do it.',
    ],
    evening: [
      '[snug] Evening desk mode. Lamp on, pace down, cozy progress.',
      '[calm] The evening is good for tidy work: sort notes, review a few cards, plan tomorrow.',
      '[smile] Quiet evening hour. Pick one finish line so you know when you are done for tonight.',
      '[love] Lamp-lit evening is my favourite lighting. Makes my glass look cinematic.',
      '[happy] Good evening! One gentle wrap-up session, then the night is yours.',
      '[wink] Evening tip: write tomorrow morning first task down now so your brain can clock out.',
    ],
    weekend: [
      '[cool] It is {dayName}. I am wearing my weekend face. It is the same face, but relaxed.',
      '[happy] {dayName}! Do something with no due date on it.',
      '[snug] {dayName}. I vote for one small useful thing and then nothing at all.',
      '[whee] Weekend! Nothing but repeats and snacks.',
      '[smile] Happy {dayName}! Even thirty calm minutes now makes Monday half as loud.',
      '[love] {dayName} pace: slow coffee, zero rush, gentle progress if you want it.',
      '[calm] It is {dayName}. Rest counts as maintenance, not slacking.',
      '[cheeky] {dayName} broadcast: mostly cartoons in my head, occasional study wisdom.',
      '[snug] {dayName}! Kit has been horizontally recharging since ten.',
      '[cool] {dayName}. No bells, no rushing down corridors, just your own speed.',
    ],
    monday: [
      '[side] Monday. We do not have to like it. We just have to be better dressed than it.',
      '[calm] Monday again. I ran a check. It is not your fault.',
      '[smile] Monday! Start with one easy win so the week starts downhill.',
      '[cool] New week, fresh tape. Let us see what is actually due before panicking about anything.',
      '[happy] Monday morning energy: gentle warm-up, zero heroic expectations before noon.',
      '[wink] Monday rule: if you get the top two things done, you won Monday.',
      '[love] Happy Monday! I polished the desk for a fresh start.',
    ],
    friday: [
      '[whee] FRIDAY. Finish one thing and then nobody can catch us.',
      '[cool] Friday. I can already hear the weekend. It is mostly naps.',
      '[happy] Friday! Wrap up the loose ends so Saturday is completely guilt-free.',
      '[smile] We made it to Friday. Look back at what you got through this week.',
      '[cheeky] Friday afternoon: my favourite genre of time.',
      '[proud] Friday! Clear one small thing off the desk, then let the weekend roll in.',
      '[snug] Almost weekend. Save your notes, tidy the list, enjoy the evening.',
    ],
    studyFlow: [
      '[proud] {reviewedToday} cards already today! Your memory is going to be airtight.',
      '[star] Look at that study flow, {reviewedToday} reviewed today. Steady beats frantic.',
      '[love] {streakDays} day streak and still rolling. I am taking notes on your consistency.',
      '[cool] {reviewedToday} cards in the bag today. Your brain is quietly rewiring itself right now.',
      '[happy] Solid review rhythm today! That is how exam week stops being scary.',
      '[smile] Already {reviewedToday} cards done today. Future you owes present you a treat.',
    ],
    focusFlow: [
      '[proud] Multiple focus rounds done today! Make sure you stretch between them.',
      '[cool] You are in a proper focus groove today. Studio lights are glowing.',
      '[star] Round after round! Even the lamp looks proud of the desk today.',
      '[love] Serious focus streak today. Drink water so the engine stays cool.',
      '[snug] Deep work day! Remember to celebrate when you decide you are finished.',
      '[happy] Look at all that focused time today. That adds up faster than people think.',
    ],
    clearDay: [
      '[snug] Clear board, no due cards, no classes waiting. Rare peaceful episode.',
      '[cool] Nothing pressing right now. Read ahead, tinker, or simply enjoy the quiet.',
      '[happy] Everything is caught up! Kit says this is the legal time to nap.',
      '[smile] All clear on my radar. No deadlines growling, no cards piling up.',
      '[love] What a calm desk. You earned this breathing room.',
      '[calm] Nothing urgent on the horizon. Good time to organise notes or close the laptop.',
    ],
    // ---- small talk ----
    chill: [
      '[think fish] Do you think fish know which channel they are on?',
      '[side] All these channels and somehow still nothing on.',
      "[proud] Kit's name was my idea. Kip and Kit. We could solve crimes.",
      '[shiny] I once picked up a shopping channel for eleven seconds. Best day of my life.',
      '[cheeky pong] I beat myself at Pong earlier. Emotional day for both of me.',
      "[cool] I weigh fourteen kilos, but inside I'm a flatscreen.",
      '[confused] Is that rain, or is it my reception?',
      "[smug] I've thought about it, and my best side is the front.",
      '[curious] Somebody gave this room a lamp with a switch. Go on. You know you want to.',
      '[happy fire] I put the fire on. It gives no heat at all. Enjoy.',
      '[think] If you turn me off and on again, am I still me? Anyway, hi.',
      '[smile] You have been very quiet. I like it. Carry on.',
      '[side] Kit has ears like that and still pretends he cannot hear me.',
      '[think] What if the cactus is watching us, and we are the slow ones?',
      '[love] I like it when you type. It sounds like tiny applause.',
      '[curious] I counted my pixels again. One of them has moved.',
      '[think] Every remote in the world is looking for me. I am right here.',
      '[smug] I have no buffering wheel. Class.',
      "[curious] What does Kit do all night? His paws were wet this morning. We're inside.",
      '[side] The toaster and I trained together. We do not talk about the toaster.',
      '[happy] I hum at fifty hertz. It is the only song I know.',
      "[cheeky] Knock knock. It's me. I live here.",
      '[shiny space] I looked up at space earlier. It looked back. We nodded.',
      '[calm] Nothing to report. I just like reporting.',
      '[curious] Posture check! Uncurl your shoulders. Yes, I saw that.',
      '[smile] Water check! I cannot drink, so you have to drink for both of us.',
      '[think] Do modern televisions have dreams, or just firmware updates?',
      '[proud] I have zero notifications of my own. Pure serenity.',
      '[side] Fern got a whole desk spot and does not even pay rent. Respect.',
      '[cheeky] If anyone asks, tell them I am an essential piece of lab equipment.',
      '[happy] Sometimes I spin my own dial just to hear the click. Satisfying.',
      '[curious] Have you ever noticed how clicking the lamp makes everything feel smarter?',
      '[snug] Warm tubes, quiet room, good company. Peak television life.',
      '[smug] No ads, no popups, no subscription tier. Just me and a small fox.',
      '[think] I wonder what is behind the wall on the left. Probably more wood panelling.',
      '[love] You are doing better than your stressed brain thinks you are.',
      '[confused] Kit tried to catch one of my scanlines earlier. He almost had it.',
      '[cool] Built in the eighties, emotionally thriving in the present.',
      '[curious] What is on your mind? You can tell the rubber duck if it is classified.',
      '[smile] Tiny reminder: a messy page of notes beats a blank neat one.',
      '[side] The bookshelf and I have an agreement. It holds the books, I look smart nearby.',
      '[whee] I tried to hop while you were looking away. Nailed it.',
      '[think] If I change my glass colour, does my opinion change too? Probably.',
      '[proud] I have never once crashed and asked to send a report. Just saying.',
      '[snug] Cozy study studio, population: you, me, one fox, one very slow cactus.',
      '[cheeky] I am watching your productivity with great interest and zero judgement.',
      '[curious] Does a cassette tape know which side is the good side? Side A always knows.',
      '[smile] Take a breath. Drop your jaw. Unfurl your brow. Much better.',
      '[think] Somewhere out there, a microwave is beeping for nobody. I feel for it.',
      '[shiny] My favourite channel is whichever one has you finishing early.',
      '[calm] Quiet moments are good too. No need to fill every second with noise.',
      '[love] Glad to share a desk with you today.',
      '[smug] Four legs? Overrated. Two rubber feet and pure balance.',
      '[curious] Ever notice how five minutes of tidying a note feels like cleaning a whole room?',
      '[happy] Breaking news: local student still doing their best. More at {nextHourLabel}.',
      '[wink] Psst. If you feel stuck, shrink the next step until it takes two minutes.',
    ],
    // Useful things, in his words. Shortcuts are filled in for this computer.
    notes: [
      '[smile] {search} finds anything in here. Even the thing you named "final final 2".',
      '[smile] In Study, Space turns a card over and 1 to 4 says how it went. Be honest. I can tell.',
      '[wink] Drag me by the body and I come out onto your desktop. I would like to see the world.',
      '[curious] {pomodoro} opens the focus timer. I dress up as a candle.',
      '[smile] Mark a task as an exam and I will count the days for you. Quietly.',
      '[wink] Turn my dial to change the channel. Scrolling on it works too.',
      '[smile] Drop a picture or some words on me when I am out on the desktop. I will file them for you.',
      '[curious] Click me out on the desktop and I hand you a ring of buttons. I practised.',
      '[wink] My level is up in the corner. It is also the door to my wardrobe.',
      '[smile] Type +task or +pomo straight into {search} to make a task or start a timer in one go.',
      '[curious] Double-click me on the desktop and I tuck neatly behind the edge of your screen.',
      '[wink] In PolyNotebooks, write front :: back on a line and it turns into a flashcard by itself.',
      '[smile] Try on locked outfits in my wardrobe anytime. Trying is free.',
      '[curious] Right-click me on the desktop to pick Small, Normal, or Large size.',
      '[wink] On my Draw channel, click the little cross in the corner or flick an antenna to wipe it clean.',
      '[smile] Tasks can repeat automatically now. Handier than my memory, and I am solid state.',
    ],
    // ---- when you touch him ----
    screen: [
      '[ow] Hey! Fingerprints.',
      "[squeeze] That's my face. You're poking my face.",
      "[cheeky] Do it again. No, don't. Okay, once.",
      "[side] I'm telling Kit.",
      '[wow] Boop received.',
      '[smile] Yes? Hello? Television speaking.',
      '[whee] Ha! That tickles in four channels.',
      '[think] You know I can see you coming, right?',
      '[calm] You have reached Kip. Please leave a poke.',
      '[ow] Right in the pixels!',
      '[proud] That one was worth at least two pokes.',
      '[curious] Is this how you ring a doorbell too?',
      '[squeeze] Watch the phosphor! I just polished it.',
      '[cheeky] Careful, poke me in the right spot and I tune into weather radio.',
      '[happy] Oh! We are doing boops now. Carry on.',
      '[wow] Static shock! Mostly emotional.',
      '[side] I am a delicate vintage instrument. Boop gently.',
      '[wink] Message received. No reply necessary.',
      '[confused] Did you just tap my glass to see if I was awake? I am always awake.',
      '[smug] Ten out of ten poke. Crisp form.',
      '[ow] Hey! That rattled my horizontal hold.',
      '[love] Honestly, I like the attention.',
    ],
    screenStreak: [
      '[dizzy] I just saw every channel at once.',
      "[smug standby] Right. You've lost face privileges.",
      '[squeeze] That is {streak} pokes. I am not a doorbell.',
      '[dizzy] {streak} pokes! My picture is spinning and I am not even dizzy. Wait. I am.',
      '[ow] {streak} times! I am calling the television union.',
      '[cheeky] {streak} pokes in a row. You are definitely procrastinating right now.',
      '[wow] {streak}! At ten pokes I start charging studio rent.',
    ],
    pet: [
      "[love] Ohhh, that's the spot. Bit left. Perfect.",
      '[snug] Prrrr. I learned that from Kit. Tell no one.',
      '[shiny] Nobody has dusted me since 1987.',
      '[love] Do not stop. I will tell you when. It will be never.',
      '[happy] My whole picture just got warmer.',
      '[snug] If I had a tail, you would be in trouble.',
      '[squeeze] Hehe. Static. That is static. Hehe.',
      '[love] Oh, that is top-tier television maintenance.',
      '[snug] My hum just dropped an octave. Very cosy.',
      '[happy] Good reception! Five bars of affection.',
      '[proud] See, Kit? I get pets too. Take that.',
      '[love] Gently right behind the antennas. Pure bliss.',
      '[snug] Careful, keep doing that and I will melt into a flatscreen.',
      '[shiny] Best desk in the building. Confirmed.',
      '[smile] Warm glass, happy heart, zero static.',
    ],
    antenna: [
      '[whee] Ooh! Better reception. I can hear Belgium.',
      '[ow] Those are attached! To ME!',
      '[dizzy] You bent my weather forecast.',
      "[cool] Now I'm picking up jazz.",
      '[cheeky] Careful, that one is load bearing.',
      '[curious] Ooh, hold it right there, I almost got the moon.',
      '[wow] Boing! They always spring back. Mostly.',
      '[smug] Adjusting the rabbit ears like a true professional.',
      '[squeeze] Tickles! That goes straight to my tuning coil.',
      '[happy] Clearer picture already! Well, mentally.',
    ],
    tassel: [
      '[smile] That is my lucky tassel. It has never worked, but it swings nicely.',
      '[whee] Wheee. Again.',
      '[proud] Class of 1984. I was the only one in it.',
      '[wink] Left side means graduated. Do not flick it back.',
      '[happy] Look at that swing. Peak physics.',
      '[cheeky] Careful, flick it too hard and I start giving a commencement speech.',
      '[snug] Golden threads. Very distinguished.',
      '[cool] Every good scholar needs a dangling bit that swings.',
    ],
    glass: [
      '[shiny] New glass, who dis.',
      '[cool] Ooh. That is a mood.',
      '[happy] Fresh tint! Same face, new lighting.',
      '[smug] Look at that glow. Cinema quality.',
      '[curious] Switching colours already? I support the drama.',
      '[proud] Now that flatters my bezel.',
      '[wink] New phosphor, new personality. Slightly.',
    ],
    land: [
      '[dizzy] Ten out of ten. Never again.',
      '[ow] I felt that in every channel.',
      '[proud] Stuck the landing.',
      '[whee] Again! Again! No. Wait. Again!',
      '[confused] The floor and I have met.',
      '[cool] I meant to do that.',
      '[dizzy] My antennas are seeing stars.',
      '[ow] Good thing they built us sturdy back then.',
      '[cheeky] Smooth landing. Nobody saw the bounce.',
      '[wow] Gravity is still working! Tested it for you.',
      '[smile] All screws accounted for. Carry on.',
    ],
    tuck: [
      "[side] You can't see me. I'm furniture.",
      "[wink] I'll be right here if you need a face.",
      '[cheeky] Half TV, half wall. Fully listening.',
      '[snug] Cosy. It is like a cupboard with a view.',
      '[cool] Stealth mode. Only the important alerts get through.',
      '[smile] Just peeking round the edge. Do not mind me.',
      '[calm] Tucked in neat. Hover over me if you miss my face.',
      '[proud] Master of disguise. Definitely just a bezel.',
      '[love] Keeping watch from the corner of your screen.',
    ],
    home: [
      '[happy] Home! Did anyone water Fern?',
      '[love] Home. Kit kept my spot warm. Too warm.',
      '[proud] And he returns with tales of the taskbar.',
      '[snug] Ahh. My desk. My mug. My cactus. My fox, on my chair.',
      '[smile] Back on the desk! The desktop is huge, I missed my lamp.',
      '[whee] Home sweet shelf! Everything still where I left it.',
      '[cool] Tour of the desktop complete. Back to studio headquarters.',
      '[happy] Oh good, nobody moved my mug while I was out.',
      '[snug] Back in the room. Nothing beats home lighting.',
    ],
    wake: [
      '[gasp] I was not asleep. I was buffering.',
      '[yawn] Mm? Yes. Here. What did I miss?',
      '[squeeze] Five more minutes. Oh, it is you. Zero more minutes.',
      '[confused] I dreamed I was a microwave.',
      '[yawn] Oh! Right! Awake! Totally watching the desk.',
      '[smile] Good timing, my screensaver was getting cocky.',
      '[sleepy] I was just resting my phosphor. What are we doing?',
      '[happy] Up and glowing! Ready when you are.',
      '[cheeky] Standby mode is just meditation for televisions.',
    ],
    art: [
      "[shiny] Is that... me? I love it. I'm never washing this.",
      '[star] Put it on the fridge. Put ME on the fridge.',
      '[proud] A masterpiece. Hang it in the Louvre. Actually, I am the frame.',
      '[happy] Look at those pixels! Best portrait I have ever worn.',
      '[love] You drew right on my face and I could not be happier.',
      '[cheeky] Bold brushstrokes. Very avant-garde.',
      '[smug] Art critics are going to study this screen for years.',
    ],
    feed: [
      '[happy] They say thank you. Well, they blub.',
      '[love fish] They are hungry every single time. I respect it.',
      '[smile] Snack time for the shoal! Look at them zoom.',
      '[curious] Four fish, infinite appetite. Relatable.',
      '[proud] Best fed digital fish on this desk.',
      '[cheeky] The orange one definitely ate twice. Classic.',
      '[snug] Happy fish, happy glass.',
    ],
    corner: [
      '[gasp] THE CORNER! DID YOU SEE IT? IT HIT THE CORNER!',
      '[star] DIRECT CORNER HIT! History was made on my face!',
      '[whee] IT TOUCHED THE CORNER! Everybody freeze, frame this moment!',
      '[proud] Corner hit achieved. My life as a television is complete.',
    ],
    pongYou: [
      '[ow] Lucky. The ball was in my eye.',
      '[squeeze] Rematch. Immediately.',
      '[side] I let you have that one. And the next one, apparently.',
      '[wow] Okay, decent return. My pixel slipped.',
      '[confused] How did that get past me? I literally live inside the court.',
      '[cheeky] Warm-up point. Does not count. Okay, fine, it counts.',
      '[focus] Right. Now I am sitting up straight.',
      '[ow] Too fast! My refresh rate is vintage!',
    ],
    pongMe: [
      '[smug] I live in here, you know.',
      '[cheeky] Point to the television.',
      '[proud] Pure reflex. Mostly vacuum tubes.',
      '[cool] Smooth return. Home-glass advantage.',
      '[wink] Too slow! I have been practising since 1984.',
      '[happy] Boop! Right past the paddle.',
      '[smug] Never bet against a CRT at Pong.',
    ],
    pongWin: [
      '[gasp] You WON. Fine. Take my headband. I was going to cry into it anyway.',
      '[wow] Five points! You actually beat me on my own glass!',
      '[proud] Fair play, champion. My paddle bows to your pointer.',
      '[squeeze] Defeated! Demand a rematch as soon as my pride recovers.',
    ],
    // ---- when you touch the room ----
    lamp_off: [
      '[wow] Who turned off the... oh. It was you. Cosy.',
      '[calm] Just us and my face now.',
      '[snug] Good. Now I am the brightest thing in the room.',
      '[cool] Cinema lighting. Very dramatic.',
      '[smile] Lamp off, phosphor up. Peak late-study mood.',
      '[cheeky] Stealth studio! Only my glow gives us away.',
      '[snug] Soft dark room. Easier on the eyes.',
      '[happy] Lights down! Makes my screen feel twice as fancy.',
    ],
    lamp_on: [
      '[squeeze] Ah! My eyes! My glass!',
      '[smile] And there was light. You are welcome.',
      '[happy] There you are. You look better than you did in the dark. We all do.',
      '[snug] Warm lamp back on. Instant study mood.',
      '[proud] Much better. Now everyone can admire Fern properly.',
      '[curious] Lamp on! Does that mean we are getting serious now?',
      '[calm] Soft golden light. Best desk companion after me.',
      '[love] Warm lamp, warm tubes, ready to work.',
    ],
    mug: [
      "[side] It's cold. It's always been cold. I can't drink. We don't talk about it.",
      '[shiny] Smells amazing. I assume. I have no nose.',
      '[happy] Still warm. I never drink it. We have an understanding.',
      '[curious] I can smell it. I have no nose. Explain that.',
      '[snug] Fresh steam! Probably tea. Maybe coffee. Definitely dramatic.',
      '[wink] Take a sip of your real drink while mine steams poetically.',
      '[proud] Best prop on the desk. Never spills, never gets rings on the wood.',
      '[smile] Cozy mug energy. Hydration reminder disguised as pixel art.',
      '[cheeky] If you tap it enough times, it still does not refill itself. Shame.',
      '[calm] Warm cup, calm pace. One step at a time.',
    ],
    plant: [
      "[happy] That's Fern. He's a cactus. Long story.",
      '[proud] Fern says hello. He says it very, very slowly.',
      '[side] He pricked you, did he not? He does that to people he likes.',
      '[love] Say something nice to him. He is having a dry week. Every week.',
      '[smile] Fern is the quietest member of staff. Model employee.',
      '[curious] Do not poke too hard, he has opinions and they are pointy.',
      '[snug] Watered once a semester, thriving out of pure stubbornness.',
      '[proud] Look at Fern, photosynthesising like a champion.',
      '[cheeky] Fern and I share a hobby: standing still and looking cute.',
      '[happy] Give him a tiny nod. Plants love encouragement.',
    ],
    kit: [
      '[side] That is Kit. Do not get attached. He is mine.',
      '[love] Look at him. Not a thought between those ears, and there is so much room.',
      '[worry] He only likes me because I am warm. I have accepted this.',
      '[love] He leans into it. That means you are family now.',
      '[side] He gets one pat and purrs. I get poked. Fine. FINE.',
      '[snug] Careful, pet him twice and he starts claiming the whole desk.',
      '[happy] Look at those ears perk up! Pure joy, zero rent paid.',
      '[smile] Kit approves of your study pace. Mostly because it keeps my vents warm.',
      '[proud] Best studio mascot, tied for first with me.',
      '[cheeky] He listens to all my jokes and never interrupts. Great audience.',
      '[love] Softest fox on any desk. Possibly the only fox on any desk.',
      '[snug] One pat for Kit, instant morale boost for the whole room.',
    ],
    kitWoken: [
      '[wow] He was ASLEEP. On ME. We had an arrangement.',
      '[side] You woke the fox. Now he is going to expect snacks.',
      '[snug] Sleepy stretch! He forgives you, mostly because you have warm hands.',
      '[smile] Up he gets! Even his naps have good posture.',
      '[cheeky] Nap interrupted. Kit is filing a tiny furry complaint.',
    ],
    shelf: [
      '[smug] I have read all of these. The spines, mostly.',
      '[smug] I have read all of these. The covers.',
      '[proud] Purely decorative literature. Makes the room look like it has a degree.',
      '[curious] One of those books is definitely just old manuals for me.',
      '[smile] Neat little shelf. Nobody ask me to summarise chapter four.',
      '[cheeky] Alphabetised by vibes, not by author.',
    ],
    trophy: [
      '[proud] Best Television in This Room, four years running. It was close last year.',
      '[proud] They spelled my name right and everything.',
      '[star] Gleaming gold! Earned through sheer desk presence.',
      '[smug] Yes, it is real brass. No, you may not check the sticker on the bottom.',
      '[happy] Every study hour went into polishing that cup.',
      '[cheeky] Runner-up was the lamp. Good sport about it, honestly.',
    ],
    polaroids: [
      '[love] That one is us. That one is the lamp. That one is my thumb. I do not have a thumb.',
      '[love] The blurry one is my favourite. That is the one where we are both laughing.',
      '[happy] Best wall gallery in the building. Very warm lighting.',
      '[smile] Kit blinked in every single one. Still adorable.',
      '[snug] Little snapshots of a lot of late evenings and good finishes.',
      '[proud] Proof that we actually survived the whole semester.',
    ],
    keys: [
      '[focus] Clack clack clack. That is me, emailing.',
      '[whee] Clack clack clack. I am so productive right now.',
      '[smug] Mechanical switches. Very crispy, zero typos, zero fingers.',
      '[happy] Tiny keyboard for tiny drafts. Sounds fantastic.',
      '[cheeky] I just typed forty words of pure gibberish. Sent it to the lamp.',
      '[cool] Clack clack. Look how serious this desk is.',
    ],
    duck: [
      '[think] The duck says: read the error again, slowly. He is always right.',
      '[side] He heard everything. He will say nothing. Professional.',
      '[think] Tell the duck your problem out loud. It works. I hate that it works.',
      '[smile] Squeak. That is duck for "check your semicolon".',
      '[proud] Senior debugging consultant. Works strictly for bath time.',
      '[curious] Explain the tricky concept to the duck. If he gets it, you know it.',
      '[cheeky] Zero degrees, hundred percent success rate.',
      '[calm] Sometimes all a tough problem needs is a tiny yellow listener.',
    ],
    clock: [
      '[curious] It is {clock}. I know because I am also a clock now. Look at me grow.',
      '[side] It has never once been wrong. Exhausting to live with.',
      '[smile] {clock} on the wall. Time moves faster when you are in a groove.',
      '[calm] {clock}. Still plenty of room left in today.',
      '[cheeky] Tick, tock. That clock thinks it runs the place. I run the place.',
      '[think] {clock} already! Good moment for a quick water sip.',
    ],
    onair: [
      '[focus] That lights up when we focus. Then I am a professional.',
      '[cool] Quiet on set. That means you, Kit.',
      '[proud] Broadcast studio rules: when the red light glows, distractions wait outside.',
      '[smile] My favourite sign. Makes every twenty-five minute round feel official.',
      '[cheeky] Do not touch the red sign, the producer gets dramatic. I am the producer.',
      '[shiny] On Air! Nothing says "locked in" like a glowing sign.',
    ],
    speaker_on: [
      '[cool] Ooh, this one. I know the words. There are no words.',
      '[happy] Press play and look mysterious.',
      '[snug] Tape rolling! Instant focus atmosphere.',
      '[smile] Soft beats, warm lamp, zero ads.',
      '[proud] Best cassette deck in this pixel dimension.',
      '[whee] Turn it up a notch! Quietly, for the neighbours.',
    ],
    speaker_off: [
      '[sad] But that was my song.',
      '[side] And now, the sound of a cactus.',
      '[calm] Quiet. I can hear Kit judging.',
      '[snug] Peace and quiet works too. Just the gentle hum.',
      '[smile] Tape paused. Saving the good chorus for later.',
      '[cool] Pure silence mode. Classic.',
      '[calm] Reels stopped. Sometimes a quiet room is the best soundtrack.',
    ],
    dial_lofi: [
      '[cool] Side A. The good side.',
      '[snug] This one always sounds like four in the afternoon.',
      '[calm] Soft chords and gentle hiss. Classic study weather.',
      '[happy] Lo-fi tape rolling. My head is already nodding.',
      '[love] Warm, dusty, and completely unhurried. Just right.',
      '[smile] Nothing makes a task list less scary than a soft lo-fi loop.',
    ],
    dial_synth: [
      '[cool] Midnight synth. Picture me with a leather jacket. Now picture it fitting.',
      '[cool] I feel like I should be driving somewhere. Slowly. At night.',
      '[shiny] Neon chords! Suddenly this desk is travelling at eighty.',
      '[smug] Synthwave mode. Even Fern looks like he has sunglasses on.',
      '[whee] Retro bassline! My native decade is back.',
      '[focus] Smooth midnight pulse. Great for coding and late drafts.',
    ],
    dial_brew: [
      '[smug] Coffee shop. Someone in here is writing a novel. It might be Kit.',
      '[happy] Somebody in there keeps dropping one spoon.',
      '[snug] Walking bass and warm jazz. Instant corner-table energy.',
      '[calm] Cafe tape on. Zero queue, free refills, best wifi in town.',
      '[smile] Soft jazz makes even rewriting notes feel classy.',
      '[love] Warm brew chords. All we need is a tiny pastry.',
    ],
    dial_chip: [
      '[star] Bleep bloop. That was a personal message.',
      '[whee] My people! These are my people!',
      '[happy] Pure chiptune joy! Watch me bounce on the beat.',
      '[cool] Eight-bit soundtrack! Instant boss-level study energy.',
      '[cheeky] Beep boop! That translates to "you are doing great".',
      '[shiny] Arcade tape rolling. Every finished task feels like a high score.',
    ],
    window_day: [
      '[smile] Daylight. Very high resolution.',
      '[squeeze] Bright! Bright. Okay. Lovely, actually.',
      '[happy] Blue skies and drifting clouds. Good daytime morale.',
      '[calm] Crisp afternoon light. Opens the whole room right up.',
      '[curious] Sunny out there! Good thing I do not get glare.',
      '[snug] Clean daylight through the glass. Fresh energy.',
    ],
    window_rain: [
      '[snug] Rain. The best kind of weather to be a television in.',
      '[curious] Changed the weather for you. I know a guy.',
      '[calm] Soft rain outside, warm lamp inside. Unbeatable combo.',
      '[love] Rainy glass makes every study session feel twice as cosy.',
      '[happy] Pitter-patter weather. Zero guilt about staying indoors.',
      '[snug] Rain mode on. Tea strongly recommended.',
    ],
    window_stars: [
      '[shiny] Night. The original dark mode.',
      '[calm] I count them until I lose count. Three, usually.',
      '[snug] Quiet night sky. Best backdrop for calm focus.',
      '[love] Little pixel stars twinkling away while we work.',
      '[smile] Night window! My phosphor really pops against that sky.',
      '[cool] Clear night out there. Good reception from orbit.',
    ],
    window_sunset: [
      '[shiny] Sunset. Someone has been at the colour knob.',
      '[love] Orange suits everybody. Look at me.',
      '[snug] Golden hour! Everything in the studio looks painted.',
      '[happy] Warm sunset sky. Makes the whole room glow.',
      '[calm] That soft pink-and-amber dusk. Pure comfort.',
      '[proud] Golden hour, matching my warm studio aesthetic.',
    ],
    window_shooting_stars: [
      '[star] There! Did you see it? There was one! There is another one!',
      '[star] Wish for something small. They are only small stars.',
      '[shiny] Meteor shower on demand! Better than cable.',
      '[love] Make a wish. I wished for zero pop quizzes.',
      '[whee] Another streak across the sky! Quick, wish for easy questions.',
      '[calm] Shooting stars outside, quiet focus inside. Magic.',
    ],
    window_skyline_lights: [
      '[curious] So many windows. The original flatscreens.',
      '[think] Every one of those lights is somebody else finishing something late.',
      '[cool] City skyline! Feels like a penthouse studio up here.',
      '[snug] Glowing towers across the water. Good late-night company.',
      '[smile] Look at all those tiny lit windows. We are not the only ones up.',
      '[shiny] Skyline view on. Very dramatic, very studious.',
    ],
    window_snow: [
      '[snug] Snow. It is like me between channels.',
      '[whee] Snow! The good kind, for once. Not the kind I get.',
      '[calm] Quiet snowfall outside. Instant blanket energy.',
      '[love] Soft flakes drifting past the glass. Very peaceful.',
      '[happy] Winter window! All the cosiness, none of the wet socks.',
      '[snug] Snow day vibes! Warm lamp doing double duty.',
    ],
    window_aurora: [
      '[shiny] The sky has its own screensaver.',
      '[shiny] The sky is doing my screen saver.',
      '[gasp] Northern lights! Green curtains in the sky, zero cords.',
      '[star] Look at those ribbons! Best reception on the planet.',
      '[love] Aurora view on. Makes the whole desk feel enchanted.',
      '[cool] Solar wind putting on a private show outside our window.',
    ],
    window_auto: [
      '[smile] The window goes by the real time now. I will try not to spoil the evening.',
      '[smile] Whatever is really out there, then. Brave.',
      '[calm] Window synced to the real clock. Morning light to starry night.',
      '[happy] Real-time sky! Sunrises, sunsets, and nightfall right on cue.',
      '[curious] Live clock sky. Let us see what hour we are in.',
    ],
    // ---- levels and the wardrobe ----
    levelUp: [
      '[gasp] LEVEL {newLevel}! Something fell out of my back panel. Is that... {unlockedText}?',
      '[star] LEVEL {newLevel}! {unlockedText}! For US!',
      '[whee] Level {newLevel}! {unlockedText}! I am shaking. I might be loose.',
      '[proud] LEVEL {newLevel}! Just unpacked {unlockedText}. Look at us go!',
      '[love] Level {newLevel} reached! {unlockedText} is waiting in the wardrobe!',
      '[happy] Ding! LEVEL {newLevel}! Go unwrap {unlockedText}!',
      '[star] LEVEL {newLevel}! {unlockedText}! Today has been a very good broadcast.',
    ],
    levelUpQuiet: [
      '[star] LEVEL {newLevel}! They call me the {rankTitle} now. I call me that. Join in.',
      '[proud] Level {newLevel}! Officially {rankTitle}. Bow slightly.',
      '[happy] LEVEL {newLevel}! New rank: {rankTitle}. Same loyal television.',
      '[whee] Level {newLevel} reached! {rankTitle} sounds very fancy on my plaque.',
    ],
    secretFound: [
      '[gasp] You found a secret! {unlockedText}! I have been bursting to tell you.',
      '[star] Secret unlocked: {unlockedText}! Not everyone finds that one!',
      '[whee] Ooh, a hidden one! {unlockedText} is yours now!',
      '[love] You discovered {unlockedText}! Best detective on this desk.',
    ],
    customizeWelcome: [
      '[curious] Dressing room. Try anything. I have no shame and no legs.',
      '[happy] Ooh, a makeover. Be brave.',
      '[smug] Careful. I look good in everything.',
      '[smile] Welcome to the wardrobe! Even the locked stuff is free to try on.',
      '[shiny] Fresh look time! Spin me round in your head, I only have a front.',
      '[cheeky] Let us see what suits me today. Spoiler: most of it.',
      '[proud] Everything neatly on its shelf. Kit helped by not touching anything.',
    ],
    customizeLocked: [
      '[shiny] Ooh. Not mine yet, but look at me in it.',
      '[think] Trying it on is free. Keeping it takes a few more levels.',
      '[curious] Previewing the future! Looking sharp already.',
      '[smile] One to look forward to. A few more cards and tasks and it is ours.',
      '[proud] Fits nicely! Saving it on the wishlist.',
      '[wink] Window shopping in my own room. Classic.',
    ],
    customizePresents: [
      '[gasp] Presents! For ME! Or for you. Open them, open them.',
      '[whee] Those just arrived. I have been staring at the ribbons for ages.',
      '[happy] New parcels on the shelf! Go on, tear the pixel paper!',
      '[star] Wrapped boxes! I shook them gently and heard something shiny.',
      '[love] You earned new presents! Let us see what is inside.',
    ],
    customizeAll: [
      '[star] That is so many things. I am going to need a bigger desk.',
      '[whee] Paper everywhere! What a haul!',
      '[happy] All unwrapped! Now comes the fun part: trying them all on.',
      '[love] Look at all our new gear! Studio upgrade complete.',
    ],
    customizeOn: [
      '[proud] Yes. This one. Nobody touch anything.',
      '[cool] I would watch me.',
      '[shiny] Tell the lamp to look over here.',
      '[smug] I was going for effortless. This took effort.',
      '[curious] Is it me? Be honest. Actually, lie.',
      '[happy] Oh, that is nice. That is very nice.',
      '[love] Instant classic. Ten out of ten taste.',
      '[wink] Look how well that goes with my antennas.',
      '[star] Oh! Now we are talking. Prime-time ready.',
      '[snug] Comfortable and distinguished. My favourite combo.',
      '[cheeky] Kit is going to be so jealous when he sees this.',
      '[proud] Nailed it. Save the look, call the magazines.',
    ],
    customizeAway: [
      '[side] Into the cupboard it goes. I will visit.',
      '[calm] Gone. More room for my elbows. I have no elbows.',
      '[smile] Tucked neatly in storage. Minimalist studio era.',
      '[snug] Tidy desk, clear mind. We can bring it back anytime.',
      '[curious] Put away for now! Leaves extra space for dramatic pacing.',
      '[calm] Back in the drawer it goes. Clean and simple.',
    ],
    customizeSurprise: [
      '[dizzy] What just happened. What am I wearing. I love it.',
      '[whee] Again! Roll it again!',
      '[smug] The dice has taste.',
      '[gasp] Bold! Unexpected! Honestly, I can pull this off.',
      '[happy] Mystery outfit! Never would have picked it, weirdly obsessed.',
      '[cheeky] Chaos wardrobe activated. Fear my style.',
      '[star] Look at that combo! Pure accidental genius.',
    ],
    customizeReset: [
      '[calm] Back to the me I came as. Hello, me.',
      '[smile] Classic terracotta and amber. Hard to beat the original.',
      '[snug] Fresh factory look! Nothing beats the basics.',
      '[happy] Back to square one. Clean, warm, timeless.',
    ],
    hatOff: [
      '[calm] Ahh. Breeze on the vents.',
      '[side] Fine. Natural look.',
      '[smile] Hat off, antennas free at last!',
      '[snug] Nice to let the top panel breathe.',
      '[happy] Back to bare shell. Classic silhouette.',
      '[wink] Saving the hat for a special occasion. Like Tuesday.',
    ],
  };
  // The face for a line that does not name one.
  const BANK_FACE = {
    classNext: 'curious', exam: 'think', examTomorrow: 'calm', urgent: 'worry', due: 'smile', lateNight: 'sleepy', chill: 'calm', notes: 'smile', weekend: 'cool',
    streakFire: 'star', pomodoroFocus: 'focus', pomodoroBreak: 'smile', pomodoroComplete: 'happy', mug: 'side', tassel: 'smile', screen: 'ow', allTasksDone: 'star',
  };

  /** { text, face, channel } from a line in a bank. */
  function parseLine(line, bank = '') {
    const m = /^\[(\w+)(?: (\w+))?\]\s*/.exec(String(line || ''));
    return { text: noDashes(m ? line.slice(m[0].length) : line), face: m ? m[1] : BANK_FACE[bank] || 'smile', channel: (m && m[2]) || '' };
  }

  const api = {
    STORAGE_KEY, KIP_CUSTOM_STORAGE_KEY, KIP_CELEBRATED_LEVEL_KEY, BASE_VIBES, VIBES, BASE_WEATHERS, WEATHERS, VIBE_LABELS,
    PROGRESSION_TITLES, LEVEL_UNLOCKS, SECRETS, unlockLevelOf, PHOSPHOR_THEMES, KIP_ACCESSORIES, KIP_SHELLS, KIP_CHANNELS,
    KIP_PLACES, KIP_TAPES, KIP_PROPS, WINDOW_SCENES, EXPRESSION_CATALOG, noDashes, fillTemplate, MESSAGE_BANK, parseLine,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipData = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/levels.js */
// Kip's levels: titles, what is unlocked, and his saved look (kept through core/companionStorage.js).
(function (root) {
  'use strict';
  const data = root.PolyKitKipData || require('./data.js');
  const { PROGRESSION_TITLES, PHOSPHOR_THEMES, LEVEL_UNLOCKS, KIP_ACCESSORIES, KIP_SHELLS, KIP_CHANNELS, KIP_PLACES, KIP_TAPES, KIP_PROPS, WINDOW_SCENES, SECRETS } = data;
  const storage = root.PolyKitCompanionStorage || require('../core/companionStorage.js');
  const extras = () => root.PolyKitKipExtras || require('./extras.js'); // what addons add to his wardrobe (loaded after this file)

  function getProgressionTitle(level = 1) {
    const lv = Math.max(1, Number(level) || 1);
    let best = PROGRESSION_TITLES[0].title;
    for (const item of PROGRESSION_TITLES) {
      if (lv >= item.minLevel) best = item.title;
    }
    return best;
  }

  /** Every level reward: PolyKit's own, then those addons add (api.kip.addUnlocks and addCosmetics), in level order. */
  function allUnlocks() {
    const extra = [...(root.PolyKitAddonSlots?.kipUnlocks?.() || []), ...extras().all().filter((p) => p.unlock?.level).map((p) => extras().info(p.id))];
    if (!extra.length) return LEVEL_UNLOCKS;
    return [...LEVEL_UNLOCKS, ...extra].map((u, i) => [u, i]).sort((a, b) => a[0].level - b[0].level || a[1] - b[1]).map(([u]) => u);
  }

  function getUnlockedPerks(level = 1) {
    const lv = Math.max(1, Number(level) || 1);
    return allUnlocks().filter((p) => p.level <= lv);
  }

  function getNewlyUnlockedPerks(fromLevel = 1, toLevel = 1) {
    const a = Math.max(1, Number(fromLevel) || 1);
    const b = Math.max(1, Number(toLevel) || 1);
    if (b <= a) return [];
    return allUnlocks().filter((p) => p.level > a && p.level <= b);
  }

  function resolvePhosphorTheme(themeId = 'amber') {
    return PHOSPHOR_THEMES[themeId] || PHOSPHOR_THEMES.amber;
  }

  // The single choices in a saved look: field -> [what it may be, what everyone has].
  const PICKS = {
    phosphorTheme: [PHOSPHOR_THEMES, 'amber'],
    shell: [KIP_SHELLS, 'terracotta'],
    place: [KIP_PLACES, 'studio'],
    tape: [KIP_TAPES, 'lofi'],
    windowScene: [WINDOW_SCENES, 'auto'],
  };

  /** True when an item (from a table in data.js) is Kip's at this level, or was found if it is a secret. */
  function isEarned(item, level, secrets = {}) {
    if (!item) return false;
    if (item.earned) return item.earned(level); // an addon's (extras.js)
    return item.secret ? Boolean(secrets && secrets[item.id]) : item.unlockLevel <= level;
  }

  const plain = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});

  /**
   * How Kip looks: { phosphorTheme, shell, place, tape, windowScene, accessories: { id: bool }, away: { prop id: true },
   * secrets: { id: true } }. Anything his level does not have falls back to what everyone starts with.
   */
  function loadKipCustomization(level = 99) {
    const lv = Math.max(1, Number(level) || 1);
    const saved = plain(storage.get('custom'));
    const secrets = {};
    for (const s of SECRETS) if (plain(saved.secrets)[s.id]) secrets[s.id] = true;
    const out = { accessories: {}, away: {}, secrets };
    const picked = { tape: plain(storage.get('ui')).vibe, ...saved }; // before 4.2 the tape was his speaker's setting
    for (const [field, [table, fallback]] of Object.entries(PICKS)) {
      const id = picked[field];
      out[field] = typeof id === 'string' && Object.hasOwn(table, id) && isEarned(table[id], lv, secrets) ? id : fallback;
    }
    const { table, isRoom, inRoom, earned } = extras();
    for (const [id, item] of Object.entries({ ...KIP_ACCESSORIES, ...table((p) => !isRoom(p)) })) out.accessories[id] = Boolean(plain(saved.accessories)[id]) && isEarned(item, lv, secrets);
    for (const id of Object.keys(KIP_PROPS)) if (plain(saved.away)[id]) out.away[id] = true;
    // One of an addon's things stands in each spot: the first that nobody put away.
    const taken = new Set();
    for (const piece of inRoom()) {
      if (!earned(piece, lv)) continue;
      if (plain(saved.away)[piece.id] || taken.has(piece.spot)) out.away[piece.id] = true;
      else taken.add(piece.spot);
    }
    return out;
  }

  /** What was picked of addons that are off now. */
  const missing = (map) => Object.fromEntries(Object.entries(map).filter(([id]) => id.includes(':') && !extras().get(id)));

  /** Saves part of a look. Fields this PolyKit does not know (from an older or newer one) are kept as they are. */
  function saveKipCustomization(patch = {}, level = 99) {
    const current = loadKipCustomization(level);
    const merged = { ...plain(storage.get('custom')) };
    for (const field of Object.keys(PICKS)) merged[field] = patch[field] !== undefined ? patch[field] : current[field];
    for (const field of ['accessories', 'away', 'secrets']) merged[field] = { ...missing(plain(merged[field])), ...current[field], ...plain(patch[field]) };
    // What an addon's worn piece is on is kept with it, so a hat picked while the addon was off wins over its hat.
    const { slotOf } = root.PolyKitKipWear || require('./wear.js');
    const worn = merged.accessories;
    const used = Object.keys(worn).filter((id) => worn[id] && slotOf(id)).map(slotOf);
    for (const id of Object.keys(worn)) if (id.includes(':') && worn[id]) worn[id] = slotOf(id) || (used.includes(worn[id]) ? false : worn[id]);
    storage.set('custom', merged);
    return loadKipCustomization(level);
  }

  /** Whether something is Kip's now: an unlock of any kind, a secret, or what everyone starts with. */
  function owns(id, level) {
    if (id.includes(':')) return Boolean(extras().get(id)) && extras().earned(extras().get(id), level);
    const unlock = LEVEL_UNLOCKS.find((u) => u.id === id);
    if (unlock) return unlock.level <= level;
    return SECRETS.some((s) => s.id === id) ? Boolean(plain(plain(storage.get('custom')).secrets)[id]) : true;
  }

  /** The unlocks he has that nobody has looked at in the wardrobe yet. */
  function unseen(level) {
    const seen = plain(storage.get('custom')).seen;
    const ids = [...LEVEL_UNLOCKS.filter((u) => u.level > 1), ...SECRETS, ...extras().all().filter((p) => p.unlock)].map((u) => u.id).filter((id) => owns(id, level));
    return Array.isArray(seen) ? ids.filter((id) => !seen.includes(id)) : ids;
  }

  function markSeen(ids) {
    const custom = plain(storage.get('custom'));
    storage.set('custom', { ...custom, seen: [...new Set([...(Array.isArray(custom.seen) ? custom.seen : []), ...ids])] });
  }

  /** Marks a secret as found. Returns it the first time, null after that. */
  function findSecret(id, level = 99) {
    const secret = SECRETS.find((s) => s.id === id);
    if (!secret || loadKipCustomization(level).secrets[id]) return null;
    saveKipCustomization({ secrets: { [id]: true } }, level);
    return secret;
  }

  const CHANNEL_ORDER = ['kip', 'timer', 'next', 'cards', 'fire', 'fish', 'pong', 'draw', 'space', 'saver'];
  /** The channels on his dial now, in dial order. */
  function channelsFor(level, secrets = {}) {
    return CHANNEL_ORDER.filter((id) => isEarned(KIP_CHANNELS[id], level, secrets));
  }

  /** The windows a click goes through, in order. */
  function windowsFor(level) {
    return Object.keys(WINDOW_SCENES).filter((id) => isEarned(WINDOW_SCENES[id], level));
  }

  const api = { getProgressionTitle, allUnlocks, getUnlockedPerks, getNewlyUnlockedPerks, resolvePhosphorTheme, isEarned, owns, unseen, markSeen, loadKipCustomization, saveKipCustomization, findSecret, channelsFor, windowsFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipLevels = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/screenFace.js */
// Kip CRT screen face renderer (mood faces and poke faces as SVG).
// Moved verbatim from deskCompanion.js (Stage R4, move only).
(function (root) {
  'use strict';

  function renderScreenFace(mood, vibe, pokeFace) {
    const face = pokeFace || mood;

    // Interactive poke expressions
    if (face === 'wink') {
      return `
        <rect x="132" y="96" width="12" height="14" rx="4" fill="#FFBE55" />
        <path d="M167 103 Q175 96 183 103" fill="none" stroke="#FFBE55" stroke-width="4" stroke-linecap="round" />
        <path d="M144 121 Q157 129 170 121" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <rect x="122" y="114" width="10" height="5" rx="2.5" fill="#E46032" opacity="0.65" />
        <rect x="182" y="114" width="10" height="5" rx="2.5" fill="#E46032" opacity="0.65" />
      `;
    }
    if (face === 'surprised') {
      return `
        <circle cx="139" cy="102" r="9" fill="none" stroke="#FFBE55" stroke-width="3.8" />
        <circle cx="175" cy="102" r="9" fill="none" stroke="#FFBE55" stroke-width="3.8" />
        <circle cx="139" cy="102" r="3" fill="#FFF3D1" />
        <circle cx="175" cy="102" r="3" fill="#FFF3D1" />
        <circle cx="157" cy="123" r="5" fill="#FFBE55" />
      `;
    }
    if (face === 'glitch') {
      return `
        <rect x="128" y="96" width="18" height="4" fill="#58B2BA" />
        <rect x="166" y="100" width="18" height="4" fill="#FFBE55" />
        <rect x="134" y="105" width="12" height="4" fill="#FFBE55" />
        <path d="M140 122 L150 118 L160 124 L172 118" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <rect x="114" y="88" width="42" height="2" fill="#58B2BA" opacity="0.55" />
        <rect x="152" y="131" width="48" height="2" fill="#FFBE55" opacity="0.45" />
      `;
    }
    if (face === 'love') {
      return `
        <path d="M139 109 C132 103 130 96 135 94 C138 93 139 96 139 96 C139 96 140 93 143 94 C148 96 146 103 139 109 Z" fill="#FF845B" />
        <path d="M175 109 C168 103 166 96 171 94 C174 93 175 96 175 96 C175 96 176 93 179 94 C184 96 182 103 175 109 Z" fill="#FF845B" />
        <path d="M145 121 Q157 129 169 121" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
      `;
    }
    if (face === 'flustered') {
      return `
        <path d="M131 97 L144 103 L131 109" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M183 97 L170 103 L183 109" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M146 123 Q157 116 168 123" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <rect x="122" y="114" width="11" height="4" rx="2" fill="#E46032" opacity="0.75" />
        <rect x="181" y="114" width="11" height="4" rx="2" fill="#E46032" opacity="0.75" />
      `;
    }
    if (face === 'dizzy_poke') {
      return `
        <circle cx="139" cy="102" r="8.5" fill="none" stroke="#FFBE55" stroke-width="2.6" stroke-dasharray="10 4" />
        <circle cx="139" cy="102" r="3" fill="none" stroke="#58B2BA" stroke-width="2.2" />
        <circle cx="175" cy="102" r="8.5" fill="none" stroke="#FFBE55" stroke-width="2.6" stroke-dasharray="10 4" />
        <circle cx="175" cy="102" r="3" fill="none" stroke="#58B2BA" stroke-width="2.2" />
        <path d="M144 122 Q151 118 157 122 Q163 126 170 122" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">DEGAUSSING</text>
      `;
    }
    if (face === 'smug_coder') {
      return `
        <path d="M128 97 L146 100" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <path d="M168 95 Q176 92 184 96" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <rect x="132" y="103" width="13" height="8" rx="3" fill="#FFBE55" />
        <rect x="169" y="101" width="13" height="10" rx="3" fill="#FFBE55" />
        <path d="M148 122 Q161 126 171 118" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#6FB07F" font-family="var(--font-mono)" font-size="8.2" font-weight="700">SHIPPING</text>
      `;
    }

    // Pomodoro faces
    if (face === 'pomodoro_focus') {
      return `
        <path d="M129 94 L147 98" stroke="#FF845B" stroke-width="3" stroke-linecap="round" />
        <path d="M185 94 L167 98" stroke="#FF845B" stroke-width="3" stroke-linecap="round" />
        <rect x="132" y="101" width="13" height="11" rx="3" fill="#FFBE55" />
        <rect x="169" y="101" width="13" height="11" rx="3" fill="#FFBE55" />
        <line x1="147" y1="122" x2="167" y2="122" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <circle cx="198" cy="83" r="4" fill="#E05246" />
        <text x="115" y="137" fill="#FF845B" font-family="var(--font-mono)" font-size="8.2" font-weight="700">POMO FOCUS</text>
      `;
    }
    if (face === 'pomodoro_break') {
      return `
        <path d="M130 105 Q139 95 148 105" fill="none" stroke="#7AE099" stroke-width="3.6" stroke-linecap="round" />
        <path d="M166 105 Q175 95 184 105" fill="none" stroke="#7AE099" stroke-width="3.6" stroke-linecap="round" />
        <path d="M145 120 Q157 128 169 120" fill="none" stroke="#7AE099" stroke-width="3" stroke-linecap="round" />
        <circle cx="198" cy="83" r="4" fill="#58B87C" />
        <text x="115" y="137" fill="#7AE099" font-family="var(--font-mono)" font-size="8.2" font-weight="700">BREAK TIME</text>
      `;
    }
    if (face === 'pomodoro_done') {
      return `
        <path d="M139 92 L141.5 99 L148 101 L141.5 103 L139 110 L136.5 103 L130 101 L136.5 99 Z" fill="#FFBE55" />
        <path d="M175 92 L177.5 99 L184 101 L177.5 103 L175 110 L172.5 103 L166 101 L172.5 99 Z" fill="#FFBE55" />
        <path d="M144 120 Q157 130 170 120" fill="none" stroke="#7AE099" stroke-width="3.4" stroke-linecap="round" />
        <text x="115" y="137" fill="#7AE099" font-family="var(--font-mono)" font-size="8.2" font-weight="700">SPRINT DONE</text>
      `;
    }

    // Exam & Urgency faces
    if (face === 'exam_crunch') {
      return `
        <path d="M128 92 L147 97" stroke="#FF845B" stroke-width="3" stroke-linecap="round" />
        <path d="M186 92 L167 97" stroke="#FF845B" stroke-width="3" stroke-linecap="round" />
        <circle cx="139" cy="105" r="7" fill="none" stroke="#FFBE55" stroke-width="3.2" />
        <circle cx="175" cy="105" r="7" fill="none" stroke="#FFBE55" stroke-width="3.2" />
        <circle cx="139" cy="105" r="2.5" fill="#FFF3D1" />
        <circle cx="175" cy="105" r="2.5" fill="#FFF3D1" />
        <path d="M147 123 Q157 119 167 123" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#DF6449" font-family="var(--font-mono)" font-size="8.2" font-weight="700">&lt;24H EXAM</text>
      `;
    }
    if (face === 'streak_fire') {
      return `
        <path d="M139 91 C144 97 145 104 139 109 C133 104 134 97 139 91 Z" fill="#FF845B" />
        <path d="M175 91 C180 97 181 104 175 109 C169 104 170 97 175 91 Z" fill="#FF845B" />
        <circle cx="139" cy="103" r="2.2" fill="#FFF3D1" />
        <circle cx="175" cy="103" r="2.2" fill="#FFF3D1" />
        <path d="M144 120 Q157 129 170 120" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">STREAK ON</text>
      `;
    }
    if (face === 'victory_stars') {
      return `
        <polygon points="139,92 142,99 149,100 144,105 145,111 139,108 133,111 134,105 129,100 136,99" fill="#FFBE55" />
        <polygon points="175,92 178,99 185,100 180,105 181,111 175,108 169,111 170,105 165,100 172,99" fill="#FFBE55" />
        <path d="M143 119 Q157 129 171 119" fill="none" stroke="#7AE099" stroke-width="3.4" stroke-linecap="round" />
        <text x="115" y="137" fill="#7AE099" font-family="var(--font-mono)" font-size="8.2" font-weight="700">QUEUE ZERO</text>
      `;
    }
    if (face === 'morning_yawn') {
      return `
        <line x1="130" y1="103" x2="147" y2="103" stroke="#FFBE55" stroke-width="3.4" stroke-linecap="round" />
        <line x1="167" y1="103" x2="184" y2="103" stroke="#FFBE55" stroke-width="3.4" stroke-linecap="round" />
        <ellipse cx="157" cy="121" rx="5.5" ry="6.5" fill="none" stroke="#FFBE55" stroke-width="2.8" />
        <text x="115" y="137" fill="#F6C87A" font-family="var(--font-mono)" font-size="8.2" font-weight="700">BOOTING AM</text>
      `;
    }
    if (face === 'morning_bright') {
      return `
        <g class="crt-eyes-blink">
          <circle cx="139" cy="102" r="7.5" fill="#FFBE55" />
          <circle cx="175" cy="102" r="7.5" fill="#FFBE55" />
          <circle cx="137" cy="99" r="2.4" fill="#FFF8E2" />
          <circle cx="173" cy="99" r="2.4" fill="#FFF8E2" />
        </g>
        <path d="M145 120 Q157 129 169 120" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <text x="115" y="137" fill="#7AE099" font-family="var(--font-mono)" font-size="8.2" font-weight="700">FRESH BOOT</text>
      `;
    }
    if (face === 'afternoon_tea') {
      return `
        <path d="M131 102 Q139 97 147 102" fill="none" stroke="#FFBE55" stroke-width="3.4" stroke-linecap="round" />
        <path d="M167 102 Q175 97 183 102" fill="none" stroke="#FFBE55" stroke-width="3.4" stroke-linecap="round" />
        <path d="M148 121 Q157 126 166 121" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <path d="M194 94 Q191 88 195 82" fill="none" stroke="#F4D3A1" stroke-width="2" stroke-linecap="round" />
        <text x="115" y="137" fill="#F6C87A" font-family="var(--font-mono)" font-size="8.2" font-weight="700">PM CRUISE</text>
      `;
    }
    if (face === 'weekend_shades') {
      return `
        <rect x="125" y="95" width="26" height="14" rx="4" fill="#58B2BA" stroke="#FFBE55" stroke-width="2.4" />
        <rect x="163" y="95" width="26" height="14" rx="4" fill="#58B2BA" stroke="#FFBE55" stroke-width="2.4" />
        <line x1="151" y1="100" x2="163" y2="100" stroke="#FFBE55" stroke-width="2.4" />
        <path d="M148 122 Q160 126 169 119" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">WKND MODE</text>
      `;
    }
    if (face === 'in_class_notes') {
      return `
        <g class="crt-eyes-blink">
          <rect x="131" y="97" width="13" height="13" rx="3.5" fill="#FFBE55" />
          <rect x="170" y="97" width="13" height="13" rx="3.5" fill="#FFBE55" />
          <circle cx="140" cy="103" r="2.2" fill="#1C120A" />
          <circle cx="179" cy="103" r="2.2" fill="#1C120A" />
        </g>
        <path d="M148 121 Q157 125 166 121" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">IN LECTURE</text>
      `;
    }
    if (face === 'class_soon') {
      return `
        <circle cx="139" cy="101" r="8" fill="none" stroke="#FFBE55" stroke-width="3" />
        <circle cx="175" cy="101" r="8" fill="none" stroke="#FFBE55" stroke-width="3" />
        <circle cx="142" cy="101" r="2.8" fill="#FFF3D1" />
        <circle cx="178" cy="101" r="2.8" fill="#FFF3D1" />
        <path d="M148 122 Q157 125 167 121" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">ROOM SOON</text>
      `;
    }
    if (face === 'addon_alert') {
      return `
        <rect x="136" y="92" width="5" height="14" rx="2" fill="#DF6449" />
        <circle cx="138.5" cy="111" r="2.6" fill="#DF6449" />
        <rect x="172" y="92" width="5" height="14" rx="2" fill="#DF6449" />
        <circle cx="174.5" cy="111" r="2.6" fill="#DF6449" />
        <path d="M146 124 Q157 118 168 124" fill="none" stroke="#FF9B6A" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#DF6449" font-family="var(--font-mono)" font-size="8.2" font-weight="700">ALERT!</text>
      `;
    }
    if (face === 'addon_ok') {
      return `
        <path d="M131 102 L137 108 L147 95" fill="none" stroke="#7AE099" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M167 102 L173 108 L183 95" fill="none" stroke="#7AE099" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M145 120 Q157 128 169 120" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#7AE099" font-family="var(--font-mono)" font-size="8.2" font-weight="700">ALL CLEAR</text>
      `;
    }
    if (face === 'addon_milestone') {
      return `
        <polygon points="157,80 176,86 157,92 138,86" fill="#58B2BA" />
        <path d="M131 105 Q139 98 147 105" fill="none" stroke="#FFBE55" stroke-width="3.5" stroke-linecap="round" />
        <path d="M167 105 Q175 98 183 105" fill="none" stroke="#FFBE55" stroke-width="3.5" stroke-linecap="round" />
        <path d="M145 120 Q157 128 169 120" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">MILESTONE</text>
      `;
    }
    if (face === 'caffeine_wired') {
      return `
        <path d="M132 95 L145 101 L133 106 L146 111" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M182 95 L169 101 L181 106 L168 111" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M144 122 L151 119 L157 123 L163 119 L170 122" fill="none" stroke="#FF845B" stroke-width="2.8" stroke-linecap="round" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">KARAK MAX</text>
      `;
    }
    if (face === 'inbox_mail') {
      return `
        <rect x="132" y="96" width="12" height="14" rx="4" fill="#FFBE55" />
        <rect x="170" y="96" width="12" height="14" rx="4" fill="#FFBE55" />
        <path d="M147 121 Q157 127 167 121" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <rect x="188" y="79" width="18" height="12" rx="2" fill="none" stroke="#58B2BA" stroke-width="1.8" />
        <path d="M188 80 L197 86 L206 80" fill="none" stroke="#58B2BA" stroke-width="1.6" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">NEW MAIL</text>
      `;
    }
    if (face === 'rainy_cozy') {
      return `
        <path d="M130 104 Q139 98 148 104" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <path d="M166 104 Q175 98 184 104" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <path d="M148 120 Q157 125 166 120" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">RAINY DESK</text>
      `;
    }
    if (face === 'starry_dream') {
      return `
        <path d="M131 101 Q139 108 147 101" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <path d="M167 101 Q175 108 183 101" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <path d="M147 120 Q157 126 167 120" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <circle cx="196" cy="84" r="2" fill="#FFF2CE" />
        <circle cx="204" cy="91" r="1.5" fill="#8AC7D0" />
        <text x="115" y="137" fill="#F6C87A" font-family="var(--font-mono)" font-size="8.2" font-weight="700">NIGHT SKY</text>
      `;
    }
    if (face === 'sunset_glow') {
      return `
        <rect x="131" y="100" width="14" height="8" rx="3" fill="#FF9B6A" />
        <rect x="169" y="100" width="14" height="8" rx="3" fill="#FF9B6A" />
        <path d="M146 120 Q157 127 168 120" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#FF9B6A" font-family="var(--font-mono)" font-size="8.2" font-weight="700">DUSK GLOW</text>
      `;
    }
    if (face === 'lamp_dark_glow') {
      return `
        <circle cx="139" cy="102" r="6" fill="#FFBE55" />
        <circle cx="175" cy="102" r="6" fill="#FFBE55" />
        <circle cx="139" cy="102" r="9.5" fill="none" stroke="#FFBE55" stroke-width="1.2" opacity="0.45" />
        <circle cx="175" cy="102" r="9.5" fill="none" stroke="#FFBE55" stroke-width="1.2" opacity="0.45" />
        <path d="M147 121 Q157 126 167 121" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">LOW LIGHT</text>
      `;
    }
    if (face === 'deep_think') {
      return `
        <path d="M130 95 Q139 91 147 95" fill="none" stroke="#FFBE55" stroke-width="2.6" stroke-linecap="round" />
        <rect x="133" y="101" width="11" height="11" rx="3" fill="#FFBE55" />
        <rect x="170" y="101" width="11" height="11" rx="3" fill="#FFBE55" />
        <line x1="149" y1="122" x2="165" y2="122" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <circle cx="192" cy="86" r="2" fill="#58B2BA" />
        <circle cx="199" cy="82" r="2.5" fill="#FFBE55" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">THINKING</text>
      `;
    }

    // Core semester mood faces
    if (face === 'late_sleep') {
      return `
        <path d="M130 104 Q139 111 148 104" fill="none" stroke="#E09132" stroke-width="3.4" stroke-linecap="round" />
        <path d="M166 104 Q175 111 184 104" fill="none" stroke="#E09132" stroke-width="3.4" stroke-linecap="round" />
        <path d="M151 121 Q157 125 163 121" fill="none" stroke="#E09132" stroke-width="2.6" stroke-linecap="round" />
        <text class="crt-zzz" x="186" y="92" fill="#F6C87A" font-family="var(--font-mono)" font-size="11" font-weight="700">z</text>
        <text class="crt-zzz crt-zzz-2" x="195" y="83" fill="#FFBE55" font-family="var(--font-mono)" font-size="13" font-weight="700">Z</text>
      `;
    }
    if (face === 'urgent_sweat') {
      return `
        <path d="M130 96 L145 103 L130 110" fill="none" stroke="#FF9B6A" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M184 96 L169 103 L184 110" fill="none" stroke="#FF9B6A" stroke-width="3.8" stroke-linecap="round" stroke-linejoin="round" />
        <path d="M148 123 L166 123" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <path class="crt-sweat" d="M196 86 C196 86 201 92 201 95 A5 5 0 1 1 191 95 C191 92 196 86 196 86 Z" fill="#58B2BA" />
        <text x="115" y="137" fill="#DF6449" font-family="var(--font-mono)" font-size="8.5" font-weight="700">&lt;24H ALERT</text>
      `;
    }
    if (face === 'addon_warn') {
      return `
        <path d="M128 94 L147 97" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <rect x="132" y="100" width="12" height="12" rx="3" fill="#FFBE55" />
        <rect x="169" y="98" width="12" height="14" rx="3" fill="#FFBE55" />
        <line x1="147" y1="122" x2="168" y2="120" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#E5A93B" font-family="var(--font-mono)" font-size="8.5" font-weight="700">HEADS UP</text>
      `;
    }
    if (face === 'exam_coffee') {
      return `
        <g class="crt-eyes-blink">
          <rect x="130" y="95" width="16" height="16" rx="4" fill="none" stroke="#FFBE55" stroke-width="3" />
          <rect x="168" y="95" width="16" height="16" rx="4" fill="none" stroke="#FFBE55" stroke-width="3" />
          <circle cx="138" cy="103" r="3.4" fill="#FFF3D1" />
          <circle cx="176" cy="103" r="3.4" fill="#FFF3D1" />
        </g>
        <line x1="146" y1="102" x2="168" y2="102" stroke="#FFBE55" stroke-width="2.2" />
        <path d="M148 122 Q157 126 166 122" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.5" font-weight="700">EXAM_MODE.SH</text>
      `;
    }
    if (face === 'chill_headphones' || (vibe === 'lofi' && face === 'due_study')) {
      return `
        <path d="M130 106 Q139 96 148 106" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" />
        <path d="M166 106 Q175 96 184 106" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" />
        <path d="M148 120 Q157 127 166 120" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <g fill="#58B2BA" opacity="0.88">
          <rect class="crt-eq-1" x="116" y="131" width="5" height="8" rx="1.5" />
          <rect class="crt-eq-2" x="124" y="127" width="5" height="12" rx="1.5" />
          <rect class="crt-eq-3" x="132" y="130" width="5" height="9" rx="1.5" />
          <rect class="crt-eq-2" x="140" y="128" width="5" height="11" rx="1.5" />
          <rect class="crt-eq-1" x="148" y="132" width="5" height="7" rx="1.5" />
        </g>
      `;
    }

    if (face === 'level_up_party') {
      return `
        <polygon points="139,90 142,98 150,99 144,104 146,112 139,108 132,112 134,104 128,99 136,98" fill="#FFBE55" />
        <polygon points="175,90 178,98 186,99 180,104 182,112 175,108 168,112 170,104 164,99 172,98" fill="#FFBE55" />
        <path d="M142 119 Q157 132 172 119" fill="none" stroke="#7AE099" stroke-width="3.6" stroke-linecap="round" />
        <circle cx="122" cy="83" r="2.2" fill="#7AE099" />
        <circle cx="195" cy="83" r="2.2" fill="#FF845B" />
        <text x="115" y="138" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">LEVEL UP!</text>
      `;
    }
    if (face === 'starry_eyed') {
      return `
        <path d="M139 91 L142 100 L151 102 L142 104 L139 113 L136 104 L127 102 L136 100 Z" fill="#FFBE55" />
        <path d="M175 91 L178 100 L187 102 L178 104 L175 113 L172 104 L163 102 L172 100 Z" fill="#FFBE55" />
        <path d="M147 121 Q157 128 167 121" fill="none" stroke="#FFBE55" stroke-width="3.2" stroke-linecap="round" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">STARLIGHT</text>
      `;
    }
    if (face === 'artisan_sip') {
      return `
        <path d="M130 103 Q139 97 148 103" fill="none" stroke="#FFBE55" stroke-width="3.3" stroke-linecap="round" />
        <path d="M166 103 Q175 97 184 103" fill="none" stroke="#FFBE55" stroke-width="3.3" stroke-linecap="round" />
        <path d="M148 120 Q157 126 166 120" fill="none" stroke="#FFBE55" stroke-width="2.9" stroke-linecap="round" />
        <rect x="190" y="122" width="11" height="10" rx="2.5" fill="none" stroke="#FFBE55" stroke-width="1.8" />
        <text x="115" y="137" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.2" font-weight="700">ARTISAN SIP</text>
      `;
    }
    if (face === 'scholar_wink') {
      return `
        <rect x="132" y="96" width="12" height="13" rx="4" fill="#FFBE55" />
        <path d="M167 103 Q175 95 183 103" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" />
        <path d="M145 121 Q158 128 170 119" fill="none" stroke="#FFBE55" stroke-width="3.1" stroke-linecap="round" />
        <path d="M196 81 L198 85 L202 87 L198 89 L196 93 L194 89 L190 87 L194 85 Z" fill="#58B2BA" />
        <text x="115" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="8.2" font-weight="700">SCHOLAR PRO</text>
      `;
    }
    if (face === 'vibing_beats') {
      return `
        <path d="M129 104 Q138 93 147 104" fill="none" stroke="#FFBE55" stroke-width="3.5" stroke-linecap="round" />
        <path d="M167 104 Q176 93 185 104" fill="none" stroke="#FFBE55" stroke-width="3.5" stroke-linecap="round" />
        <path d="M147 119 Q157 127 167 119" fill="none" stroke="#FFBE55" stroke-width="3.1" stroke-linecap="round" />
        <g fill="#FFBE55" opacity="0.88">
          <rect class="crt-eq-1" x="116" y="130" width="4" height="8" rx="1.5" />
          <rect class="crt-eq-2" x="123" y="126" width="4" height="12" rx="1.5" />
          <rect class="crt-eq-3" x="130" y="128" width="4" height="10" rx="1.5" />
          <rect class="crt-eq-2" x="137" y="131" width="4" height="7" rx="1.5" />
        </g>
        <text x="148" y="137" fill="#58B2BA" font-family="var(--font-mono)" font-size="7.8" font-weight="700">SYNTH WAVE</text>
      `;
    }

    // Default signature >_ Warm-Studio prompt face (due_study / study)
    return `
      <g class="crt-eyes-blink">
        <path d="M128 96 L144 103 L128 110" fill="none" stroke="#FFBE55" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" />
        <rect x="163" y="108" width="18" height="4.5" rx="2" fill="#FFBE55" class="crt-cursor-blink" />
      </g>
      <path d="M146 122 Q157 128 168 122" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
      <rect x="120" y="114" width="9" height="4" rx="2" fill="#E46032" opacity="0.55" />
      <rect x="184" y="114" width="9" height="4" rx="2" fill="#E46032" opacity="0.55" />
    `;
  }


  const api = { renderScreenFace };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipScreenFace = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/petFaces.js */
// Extra CRT faces for desktop Kip (curious, sleepy, playful, carried) in the same screen coordinate space
// as kip/screenFace.js (about x 114-200, y 88-133). Eyes sit in `.pet-eyes` so the pet page can steer them.
(function (root) {
  'use strict';

  const PET_FACES = ['curious', 'sleepy', 'playful', 'carried', 'dizzy'];

  function renderPetFace(face) {
    if (face === 'curious') {
      return `
        <g class="pet-eyes">
          <circle cx="139" cy="103" r="10" fill="none" stroke="#FFBE55" stroke-width="3.4" />
          <circle class="pet-pupil" cx="139" cy="103" r="4" fill="#FFF3D1" />
          <rect x="169" y="98" width="13" height="11" rx="4" fill="#FFBE55" />
        </g>
        <path d="M165 92 Q175 87 186 91" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
        <path d="M148 123 Q157 119 166 123" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
      `;
    }
    if (face === 'sleepy') {
      return `
        <g class="pet-eyes">
          <path d="M131 103 Q139 110 147 103" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" />
          <path d="M167 103 Q175 110 183 103" fill="none" stroke="#FFBE55" stroke-width="3.6" stroke-linecap="round" />
        </g>
        <ellipse cx="157" cy="123" rx="4" ry="2.6" fill="none" stroke="#FFBE55" stroke-width="2.6" />
        <text x="186" y="97" fill="#58B2BA" font-family="var(--font-mono)" font-size="9" font-weight="700">z</text>
        <text x="192" y="90" fill="#58B2BA" font-family="var(--font-mono)" font-size="7" font-weight="700">Z</text>
      `;
    }
    if (face === 'playful') {
      return `
        <g class="pet-eyes">
          <path d="M131 106 Q139 94 147 106" fill="none" stroke="#FFBE55" stroke-width="4" stroke-linecap="round" />
          <path d="M167 106 Q175 94 183 106" fill="none" stroke="#FFBE55" stroke-width="4" stroke-linecap="round" />
        </g>
        <path d="M142 117 Q157 134 172 117 Z" fill="#FFBE55" />
        <rect x="120" y="113" width="10" height="5" rx="2.5" fill="#E46032" opacity="0.7" />
        <rect x="184" y="113" width="10" height="5" rx="2.5" fill="#E46032" opacity="0.7" />
        <path d="M193 92 l2 4 4 2 -4 2 -2 4 -2 -4 -4 -2 4 -2 z" fill="#FFF3D1" />
      `;
    }
    if (face === 'carried') {
      return `
        <g class="pet-eyes">
          <circle cx="139" cy="102" r="7.5" fill="none" stroke="#FFBE55" stroke-width="3.4" />
          <circle class="pet-pupil" cx="139" cy="102" r="2.6" fill="#FFF3D1" />
          <circle cx="175" cy="102" r="7.5" fill="none" stroke="#FFBE55" stroke-width="3.4" />
          <circle class="pet-pupil" cx="175" cy="102" r="2.6" fill="#FFF3D1" />
        </g>
        <path d="M146 123 Q151.5 118 157 123 Q162.5 128 168 123" fill="none" stroke="#FFBE55" stroke-width="3" stroke-linecap="round" />
        <path d="M193 94 Q196 99 193 102 Q190 99 193 94 Z" fill="#58B2BA" />
      `;
    }
    if (face === 'dizzy') {
      const swirl = (x) => `M${x} 103 a2.5 2.5 0 0 1 5 0 a5 5 0 0 1 -10 0 a7.5 7.5 0 0 1 15 0`;
      return `
        <g class="pet-eyes">
          <path d="${swirl(137)}" fill="none" stroke="#FFBE55" stroke-width="2.6" stroke-linecap="round" />
          <path d="${swirl(173)}" fill="none" stroke="#FFBE55" stroke-width="2.6" stroke-linecap="round" />
        </g>
        <path d="M143 124 q5 -6 9 0 t9 0 t9 0" fill="none" stroke="#FFBE55" stroke-width="2.8" stroke-linecap="round" />
      `;
    }
    return null;
  }

  const api = { PET_FACES, renderPetFace };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipPetFaces = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/pomodoroScreen.js */
// Kip's CRT Pomodoro screen (B7): live countdown, phase and progress in phosphor colours. Used by the Today
// card and by desktop Kip. `renderPomodoroScreen` draws it once; `updatePomodoroScreen` then edits the text and
// bar in place every second, so the scene is never rebuilt on a tick.
(function (root) {
  'use strict';

  const PHASE_TEXT = { focus: 'FOCUS', short_break: 'BREAK', long_break: 'LONG BREAK', timer: 'TIMER' };
  const BAR_X = 129.5;
  const BAR_W = 69;
  const noDashes = (s) => String(s == null ? '' : s).replace(/\s*[\u2013\u2014]\s*/g, ', ');
  const escXml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const clock = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  /** Seconds left, from the app's Pomodoro state (derived from the end time while it runs). */
  function secondsLeft(p, now = Date.now()) {
    if (p.active && !p.paused && p.endTs) return Math.max(0, Math.ceil((p.endTs - now) / 1000));
    return Math.max(0, Number(p.remainingSec) || 0);
  }

  /** What the screen shows. Input is a plain summary: { active, paused, phase, left, total, label, cycle, cycles }. */
  function viewFrom(p = {}) {
    const running = Boolean(p.active || p.paused);
    const total = Math.max(1, Number(p.total) || 1);
    const left = Math.min(total, Math.max(0, Number(p.left) || 0));
    const base = running ? PHASE_TEXT[p.phase] || 'FOCUS' : 'READY';
    const label = noDashes(p.label).trim().toUpperCase().slice(0, 22);
    return {
      state: !running ? 'ready' : p.phase === 'focus' || !PHASE_TEXT[p.phase] ? 'focus' : 'break',
      paused: Boolean(p.paused),
      phaseText: p.paused ? `${base} PAUSED` : base,
      timeText: clock(left),
      pct: running ? Math.round(((total - left) / total) * 1000) / 10 : 0,
      sub: !running ? 'PRESS START' : label || `ROUND ${Number(p.cycle) || 1} OF ${Number(p.cycles) || 4}`,
    };
  }

  function fromAppState(p, now = Date.now()) {
    const cfg = (p && p.config) || {};
    return viewFrom({
      active: p.active, paused: p.paused, phase: p.phase, left: secondsLeft(p, now),
      total: p.totalSec || (Number(cfg.focus_minutes) || 25) * 60, label: p.label, cycle: p.cycle, cycles: cfg.cycles_before_long_break,
    });
  }

  /** The view while a timer or countdown is running or paused, else null (Kip keeps his face). */
  function timeScreen(p, countdown = null, now = Date.now()) {
    if (p && (p.active || p.paused)) return fromAppState(p, now);
    const left = countdown ? Math.ceil((countdown.endTs - now) / 1000) : 0;
    return timeScreenFrom(null, left > 0 ? { left, total: countdown.totalSec } : null);
  }

  /** Pomodoro first, else desktop Kip's countdown ({ left, total }), else null. */
  function timeScreenFrom(pomodoro, countdown) {
    if (pomodoro && (pomodoro.active || pomodoro.paused)) return viewFrom(pomodoro);
    if (countdown && countdown.left > 0) return viewFrom({ active: true, phase: 'timer', left: countdown.left, total: countdown.total, label: 'COUNTDOWN' });
    return null;
  }

  function renderPomodoroScreen(view) {
    const v = view || viewFrom({});
    return `
      <g class="pomo-screen ${v.paused ? 'is-paused' : ''}" data-state="${v.state}">
        <text data-pomo-phase x="164" y="91" text-anchor="middle" fill="#FFBE55" font-family="var(--font-mono)" font-size="8.4" font-weight="700" letter-spacing="1.3">${escXml(v.phaseText)}</text>
        <text data-pomo-time x="164" y="126" text-anchor="middle" fill="#FFF3D1" font-family="var(--font-mono)" font-size="29" font-weight="700">${escXml(v.timeText)}</text>
        <rect x="128" y="134" width="72" height="6" rx="3" fill="none" stroke="#FFBE55" stroke-width="1.2" opacity="0.75" />
        <rect data-pomo-fill x="${BAR_X}" y="135.5" width="${(BAR_W * v.pct / 100).toFixed(1)}" height="3" rx="1.5" fill="#FFBE55" />
        <text data-pomo-sub x="164" y="150" text-anchor="middle" fill="#E09132" font-family="var(--font-mono)" font-size="6.8" font-weight="700" letter-spacing="0.8">${escXml(v.sub)}</text>
      </g>`;
  }

  /** Edits an existing Pomodoro screen. Returns false when the element does not hold one (caller redraws). */
  function updatePomodoroScreen(contentEl, view) {
    const screen = contentEl && contentEl.querySelector && contentEl.querySelector('.pomo-screen');
    if (!screen) return false;
    const setText = (sel, text) => {
      const el = screen.querySelector(sel);
      if (el && el.textContent !== text) el.textContent = text;
    };
    setText('[data-pomo-phase]', view.phaseText);
    setText('[data-pomo-time]', view.timeText);
    setText('[data-pomo-sub]', view.sub);
    const fill = screen.querySelector('[data-pomo-fill]');
    const width = (BAR_W * view.pct / 100).toFixed(1);
    if (fill && fill.getAttribute('width') !== width) fill.setAttribute('width', width);
    screen.classList.toggle('is-paused', view.paused);
    if (screen.getAttribute('data-state') !== view.state) screen.setAttribute('data-state', view.state);
    return true;
  }

  const api = { viewFrom, fromAppState, timeScreen, timeScreenFrom, secondsLeft, renderPomodoroScreen, updatePomodoroScreen, clock };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipPomodoroScreen = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/scene.js */
// Kip desk scene builder: phosphor tint, window backdrop, desk upgrades, accessories, full scene SVG.
// Moved verbatim from deskCompanion.js (Stage R4, move only). Keep `idPrefix` namespacing and scene-cache keys.
(function (root) {
  'use strict';
  const { KIP_ACCESSORIES, unlockLevelOf } = root.PolyKitKipData || require('./data.js');
  const { resolvePhosphorTheme, loadKipCustomization } = root.PolyKitKipLevels || require('./levels.js');
  const { renderScreenFace } = root.PolyKitKipScreenFace || require('./screenFace.js');

  function applyPhosphorTint(svgHtml, phosphorThemeId = 'amber') {
    const theme = resolvePhosphorTheme(phosphorThemeId);
    if (!theme || theme.id === 'amber') return svgHtml;
    return String(svgHtml)
      .replace(/#FFBE55/gi, theme.primary)
      .replace(/#E09132/gi, theme.glow)
      .replace(/#FFF3D1/gi, theme.secondary);
  }

  function buildScreenFaceContent(mood, opts = {}) {
    // Desktop-pet faces (curious, sleepy, playful, carried) come from kip/petFaces.js.
    const pet = root.PolyKitKipPetFaces || (typeof require === 'function' ? require('./petFaces.js') : null);
    // B7: the CRT can show the Pomodoro countdown instead of a face.
    const pomoScreen = opts.screenMode === 'pomodoro' && opts.pomo && !opts.pokeFace
      ? (root.PolyKitKipPomodoroScreen || (typeof require === 'function' ? require('./pomodoroScreen.js') : null))
      : null;
    if (pomoScreen) return applyPhosphorTint(pomoScreen.renderPomodoroScreen(opts.pomo), opts.phosphorTheme || 'amber');
    const raw = (pet && pet.renderPetFace(opts.pokeFace || mood)) || renderScreenFace(mood, opts.vibe || 'study', opts.pokeFace || null);
    return applyPhosphorTint(raw, opts.phosphorTheme || 'amber');
  }

  // Painted Stage K7 art, placed in the scene's own 360x214 units.
  function art(name, x, y, width, height) {
    return `<image href="${PK_ASSETS}/kip/${name}.png" x="${x}" y="${y}" width="${width}" height="${height}" />`;
  }

  function renderWindowBackdrop(weather, lampOn, p = '', level = 1) {
    const skyFill =
      weather === 'sunset'
        ? `url(#${p}crtSkySunset)`
        : weather === 'stars' || weather === 'shooting_stars' || weather === 'skyline_lights'
          ? `url(#${p}crtSkyStars)`
          : `url(#${p}crtSkyRain)`;

    let skyDetails = '';
    if (weather === 'rain') {
      skyDetails = `
        <path d="M254 34 A10 10 0 1 0 266 46 A8 8 0 1 1 254 34 Z" fill="#D5E4E8" opacity="0.45" />
        <g stroke="#8AC7D0" stroke-width="1.4" stroke-linecap="round" opacity="0.65">
          <line class="crt-rain crt-rain-1" x1="205" y1="24" x2="198" y2="42" />
          <line class="crt-rain crt-rain-2" x1="224" y1="30" x2="217" y2="50" />
          <line class="crt-rain crt-rain-3" x1="244" y1="22" x2="237" y2="40" />
          <line class="crt-rain crt-rain-1" x1="264" y1="36" x2="257" y2="56" />
          <line class="crt-rain crt-rain-2" x1="215" y1="56" x2="208" y2="74" />
          <line class="crt-rain crt-rain-3" x1="250" y1="54" x2="243" y2="74" />
        </g>
      `;
    } else if (weather === 'shooting_stars') {
      skyDetails = `
        ${art('window_shooting_stars', 195, 19, 78, 62)}
        <circle class="crt-star" cx="204" cy="27" r="1.2" fill="#FFF2CE" />
        <circle class="crt-star crt-star-2" cx="225" cy="48" r="1" fill="#8AC7D0" />
        <g class="crt-shooting-star" stroke="#FFF3D1" stroke-linecap="round">
          <line x1="209" y1="36" x2="225" y2="27" stroke-width="1" />
          <circle cx="209" cy="36" r="1.4" fill="#FFBE55" stroke="none" />
        </g>
        <g class="crt-shooting-star crt-shooting-star-2" stroke="#8AC7D0" stroke-linecap="round">
          <line x1="237" y1="58" x2="251" y2="50" stroke-width="1" />
          <circle cx="237" cy="58" r="1.3" fill="#E5F7FF" stroke="none" />
        </g>
      `;
    } else if (weather === 'skyline_lights') {
      skyDetails = `
        ${art('window_skyline', 195, 19, 78, 62)}
        <circle class="crt-star" cx="204" cy="25" r="1.1" fill="#FFF2CE" />
        <circle class="crt-star crt-star-2" cx="258" cy="28" r="1.2" fill="#FFF2CE" />
        <rect class="crt-star" x="230" y="55" width="1.8" height="2.4" fill="#FFBE55" />
        <rect class="crt-star crt-star-2" x="257" y="64" width="1.8" height="2.4" fill="#8AC7D0" />
      `;
    } else if (weather === 'stars') {
      skyDetails = `
        <path d="M250 28 A11 11 0 1 0 264 42 A9 9 0 1 1 250 28 Z" fill="#F8CB77" />
        <circle class="crt-star" cx="204" cy="30" r="1.5" fill="#FFF2CE" />
        <circle class="crt-star crt-star-2" cx="223" cy="24" r="1.2" fill="#FFF2CE" />
        <circle class="crt-star" cx="234" cy="44" r="1.4" fill="#8AC7D0" />
        <circle class="crt-star crt-star-2" cx="212" cy="54" r="1.1" fill="#FFF2CE" />
        <circle class="crt-star" cx="262" cy="58" r="1.5" fill="#FFF2CE" />
      `;
    } else {
      skyDetails = `
        <circle cx="235" cy="60" r="18" fill="#F29B4B" opacity="0.65" />
        <path d="M196 50 Q212 44 228 51 Q244 46 270 53 L270 64 L196 64 Z" fill="#8A3D28" opacity="0.45" />
      `;
    }

    const stringLights =
      level >= unlockLevelOf('string_lights')
        ? `
          <g class="crt-string-lights">
            ${art('string_lights', 194, 18, 80, 14)}
            <circle class="crt-string-bulb" cx="204" cy="26" r="2.4" fill="#FFBE55" fill-opacity="0.45" />
            <circle class="crt-string-bulb is-alt" cx="216" cy="27" r="2.4" fill="#FF9678" fill-opacity="0.45" />
            <circle class="crt-string-bulb" cx="226" cy="25" r="2.4" fill="#7CF2B8" fill-opacity="0.45" />
            <circle class="crt-string-bulb is-alt" cx="243" cy="25" r="2.4" fill="#84D9FF" fill-opacity="0.45" />
            <circle class="crt-string-bulb" cx="255" cy="27" r="2.4" fill="#FFBE55" fill-opacity="0.45" />
            <circle class="crt-string-bulb is-alt" cx="266" cy="26" r="2.4" fill="#FF9678" fill-opacity="0.45" />
          </g>
        `
        : '';

    // Distant campus roofline silhouette
    const roofline = `
        <path d="M195 72 L206 72 L206 62 L220 62 L220 69 L236 69 L236 58 L252 58 L252 68 L273 68 L273 81 L195 81 Z" fill="#10171A" opacity="0.88" />
        <rect x="240" y="62" width="3" height="4" fill="#E09132" opacity="0.7" />
        <rect x="246" y="62" width="3" height="4" fill="#58B2BA" opacity="0.6" />
        <rect x="210" y="66" width="3" height="3" fill="#E09132" opacity="0.55" />
    `;

    return `
      <g class="comp-hit" data-comp-hit="window" role="button" tabindex="0" aria-label="Change window weather">
        <rect x="190" y="14" width="88" height="72" rx="7" fill="${lampOn ? '#2A221E' : '#181412'}" stroke="#3E3028" stroke-width="2" />
        <rect x="195" y="19" width="78" height="62" rx="4" fill="${skyFill}" />
        ${skyDetails}
        ${weather === 'skyline_lights' ? '' : roofline}
        <!-- Window frame mullions -->
        <line x1="234" y1="19" x2="234" y2="81" stroke="#2D231D" stroke-width="2" />
        <line x1="195" y1="52" x2="273" y2="52" stroke="#2D231D" stroke-width="1.6" />
        ${stringLights}
      </g>
    `;
  }

  function renderDeskUpgradesSvg(level = 1, p = '') {
    let out = '';

    // Lv 8+: Cozy stitched desk keyboard/wristpad accent along front mat edge
    if (level >= unlockLevelOf('desk_mat_accent')) {
      out += `
        <g class="crt-prop-desk-keys">
          ${art('desk_keys', 126, 184, 100, 18)}
        </g>
      `;
    }

    // Lv 14+: Campus Polaroids pinned beside the window
    if (level >= unlockLevelOf('polaroids')) {
      out += `
        <g class="crt-prop-polaroids">
          ${art('polaroids', 276, 75, 52, 36)}
        </g>
      `;
    }

    // Lv 17+: Floating wood wall shelf + campus Trophy Cup
    if (level >= unlockLevelOf('shelf_trophy')) {
      out += `
        <g class="crt-prop-shelf-trophy">
          ${art('shelf_trophy', 76, 10, 50, 32)}
        </g>
      `;
    }

    return out;
  }

  // Lv 2+: the evolving succulent sits front-right of Kip, so it is drawn after the CRT.
  function renderSucculentSvg(level = 1) {
    if (level < unlockLevelOf('succulent_1')) return '';
    const stage = level >= unlockLevelOf('succulent_3') ? 3 : level >= unlockLevelOf('succulent_2') ? 2 : 1;
    return `
      <g class="crt-succulent is-stage-${stage}">
        ${art(`succulent_${stage}`, 228, 164, 40, 44)}
      </g>
    `;
  }

  function renderKipAccessoriesSvg(accessories = {}, level = 1, p = '') {
    let out = '';
    const hasGlasses = Boolean(accessories.glasses) && level >= KIP_ACCESSORIES.glasses.unlockLevel;
    const hasHeadphones = Boolean(accessories.headphones) && level >= KIP_ACCESSORIES.headphones.unlockLevel;
    const hasGradCap = Boolean(accessories.grad_cap) && level >= KIP_ACCESSORIES.grad_cap.unlockLevel;

    if (hasHeadphones) {
      out += `
        <g class="crt-acc-headphones">
          ${art('headphones', 82, 38, 188, 86)}
        </g>
      `;
    }

    if (hasGlasses) {
      out += `
        <g class="crt-acc-glasses">
          ${art('glasses', 113, 85, 96, 36)}
        </g>
      `;
    }

    if (hasGradCap) {
      out += `
        <g class="crt-acc-gradcap">
          ${art('grad_cap', 122, 18, 108, 52)}
        </g>
      `;
    }

    return out;
  }

  function buildCompanionSceneSvg(opts = {}) {
    const mood = opts.mood || 'due_study';
    const vibe = opts.vibe || 'study';
    const lampOn = opts.lampOn !== false;
    const level = Math.max(1, Number(opts.level) || 1);
    const custom = opts.custom || loadKipCustomization(level);
    const weather =
      opts.windowScene && opts.windowScene !== 'auto'
        ? opts.windowScene
        : custom.windowScene && custom.windowScene !== 'auto'
          ? custom.windowScene
          : opts.weather || 'rain';
    const phosphorThemeId = opts.phosphorTheme || custom.phosphorTheme || 'amber';
    const phosphor = resolvePhosphorTheme(phosphorThemeId);
    const accessories = opts.accessories || custom.accessories || {};
    const speakerOn = opts.speakerOn !== false;
    const pokeFace = opts.pokeFace || null;
    const steamBoost = Boolean(opts.steamBoost);
    const tasselSwing = Boolean(opts.tasselSwing);
    const noteFlip = Boolean(opts.noteFlip);
    const dialAngle = (Number(opts.dialStep || 0) * 72) - 35;
    const p = String(opts.idPrefix || '').replace(/[^A-Za-z0-9_-]/g, '');

    const crtClass = pokeFace ? 'is-crt-poke' : '';
    const steamClass = steamBoost || vibe === 'caffeine' || vibe === 'brew' ? 'is-steam-heavy' : '';
    const speakerClass = speakerOn || vibe === 'lofi' || vibe === 'synth' ? 'is-speaker-active' : '';
    const tasselClass = tasselSwing ? 'is-tassel-swing' : '';
    const noteClass = noteFlip ? 'is-note-flip' : '';
    const useGoldMug = level >= unlockLevelOf('golden_mug');

    return `
      <svg viewBox="0 0 360 214" class="crt-scene-svg ${crtClass}" data-scene-level="${level}" data-phosphor-theme="${phosphor.id}" role="img" aria-label="PolyKit Warm-Studio CRT Companion">
        <defs>
          <linearGradient id="${p}crtSkyRain" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#11242B" />
            <stop offset="100%" stop-color="#1D363D" />
          </linearGradient>
          <linearGradient id="${p}crtSkyStars" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#0E1821" />
            <stop offset="100%" stop-color="#192A33" />
          </linearGradient>
          <linearGradient id="${p}crtSkySunset" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#362228" />
            <stop offset="55%" stop-color="#9A4528" />
            <stop offset="100%" stop-color="#E08E3B" />
          </linearGradient>
          <radialGradient id="${p}crtLampCone" cx="50%" cy="0%" r="92%">
            <stop offset="0%" stop-color="#FFCA70" stop-opacity="0.46" />
            <stop offset="55%" stop-color="#E09132" stop-opacity="0.16" />
            <stop offset="100%" stop-color="#E09132" stop-opacity="0" />
          </radialGradient>
          <linearGradient id="${p}crtChassisGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#D9643A" />
            <stop offset="55%" stop-color="#B04221" />
            <stop offset="100%" stop-color="#742812" />
          </linearGradient>
          <linearGradient id="${p}crtBezelGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#2B211C" />
            <stop offset="100%" stop-color="#191310" />
          </linearGradient>
          <radialGradient id="${p}crtPhosphorGrad" cx="48%" cy="44%" r="60%">
            <stop offset="0%" stop-color="${phosphor.screenTop}" />
            <stop offset="70%" stop-color="${phosphor.screenMid}" />
            <stop offset="100%" stop-color="${phosphor.screenBot}" />
          </radialGradient>
          <linearGradient id="${p}crtBrassGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#F7D382" />
            <stop offset="55%" stop-color="#D99B38" />
            <stop offset="100%" stop-color="#8C5B14" />
          </linearGradient>
          <linearGradient id="${p}crtDeskGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#33221A" />
            <stop offset="100%" stop-color="#1B120E" />
          </linearGradient>
          <radialGradient id="${p}crtScreenGlow" cx="50%" cy="50%" r="52%">
            <stop offset="0%" stop-color="${phosphor.primary}" stop-opacity="0.28" />
            <stop offset="100%" stop-color="${phosphor.primary}" stop-opacity="0" />
          </radialGradient>
        </defs>

        <!-- Studio Evening Window -->
        ${renderWindowBackdrop(weather, lampOn, p, level)}

        <!-- Sticky notes pinned beside window -->
        <g class="comp-hit ${noteClass}" data-comp-hit="notes" role="button" tabindex="0" aria-label="Read sticky note tip">
          <g transform="translate(291, 22) rotate(4)">
            <rect x="0" y="0" width="26" height="24" rx="2" fill="#E8B85A" />
            <line x1="4" y1="7" x2="21" y2="7" stroke="#5E4114" stroke-width="1.6" stroke-linecap="round" />
            <line x1="4" y1="12" x2="18" y2="12" stroke="#5E4114" stroke-width="1.5" stroke-linecap="round" />
            <line x1="4" y1="17" x2="14" y2="17" stroke="#5E4114" stroke-width="1.5" stroke-linecap="round" />
            <circle cx="13" cy="2.5" r="1.6" fill="#C94B29" />
          </g>
          <g transform="translate(310, 48) rotate(-5)">
            <rect x="0" y="0" width="24" height="22" rx="2" fill="#58B2BA" />
            <line x1="4" y1="8" x2="19" y2="8" stroke="#12383D" stroke-width="1.5" stroke-linecap="round" />
            <line x1="4" y1="13" x2="16" y2="13" stroke="#12383D" stroke-width="1.5" stroke-linecap="round" />
            <circle cx="12" cy="2.2" r="1.5" fill="#F7D382" />
          </g>
        </g>

        <!-- Lamp spotlight cone -->
        ${lampOn ? `<polygon points="56,74 148,186 2,186" fill="url(#${p}crtLampCone)" />` : ''}

        <!-- Desk Surface & Cutting Mat -->
        <rect x="0" y="176" width="360" height="38" fill="url(#${p}crtDeskGrad)" />
        <line x1="0" y1="176" x2="360" y2="176" stroke="rgba(245, 212, 168, 0.16)" stroke-width="1.2" />
        <rect x="86" y="182" width="186" height="22" rx="4" fill="#172427" stroke="rgba(88, 178, 186, 0.25)" stroke-width="1" />

        <!-- Level-unlocked desk & shelf props -->
        ${renderDeskUpgradesSvg(level, p)}

        <!-- Pullable Brass Studio Desk Lamp -->
        <g class="comp-hit" data-comp-hit="lamp" role="button" tabindex="0" aria-label="Toggle brass desk lamp">
          <ellipse cx="38" cy="182" rx="20" ry="5" fill="url(#${p}crtBrassGrad)" />
          <path d="M32 180 L32 106 Q32 76 54 66" fill="none" stroke="#C88D32" stroke-width="4.5" stroke-linecap="round" />
          <circle cx="32" cy="108" r="3.5" fill="#F2C873" />
          <!-- Shade -->
          <path d="M40 58 C50 48 68 50 74 62 L78 76 L35 76 Z" fill="url(#${p}crtBrassGrad)" stroke="#6E4511" stroke-width="1.4" />
          <ellipse cx="56" cy="76" rx="21" ry="4" fill="${lampOn ? '#FFE29E' : '#3C2B1A'}" />
          <!-- Pull chain + bead -->
          <line x1="44" y1="76" x2="44" y2="96" stroke="#D9A84E" stroke-width="1.5" stroke-dasharray="2,1.5" />
          <circle cx="44" cy="98" r="2.8" fill="#F7D382" stroke="#6E4511" stroke-width="1" />
        </g>

        <!-- Hero Warm-Studio CRT Terminal -->
        <ellipse class="crt-kip-cast" cx="176" cy="186" rx="84" ry="8" fill="rgba(0, 0, 0, 0.45)" />
        <ellipse class="crt-kip-cast" cx="176" cy="126" rx="108" ry="64" fill="url(#${p}crtScreenGlow)" />

        <g class="crt-chassis-group">
          <!-- Rubber feet -->
          <rect x="112" y="175" width="22" height="9" rx="3" fill="#17120F" />
          <rect x="218" y="175" width="22" height="9" rx="3" fill="#17120F" />

          <!-- Squat rounded terracotta & espresso CRT housing -->
          <rect x="96" y="48" width="160" height="130" rx="24" fill="url(#${p}crtChassisGrad)" stroke="#3D170C" stroke-width="2" />
          <!-- Subtle top ventilation grooves -->
          <g stroke="#5A1F0E" stroke-width="2" stroke-linecap="round" opacity="0.65">
            <line x1="126" y1="56" x2="144" y2="56" />
            <line x1="150" y1="56" x2="168" y2="56" />
            <line x1="174" y1="56" x2="192" y2="56" />
            <line x1="198" y1="56" x2="216" y2="56" />
          </g>

          <!-- Clickable Screen Area -->
          <g class="comp-hit" data-comp-hit="screen" role="button" tabindex="0" aria-label="Poke CRT screen">
            <!-- Recessed dark espresso bezel -->
            <rect x="107" y="64" width="114" height="96" rx="15" fill="url(#${p}crtBezelGrad)" stroke="#4A271B" stroke-width="1.5" />
            <!-- Curved phosphor glass -->
            <rect x="113" y="70" width="102" height="84" rx="11" fill="url(#${p}crtPhosphorGrad)" stroke="#703E1A" stroke-width="1.4" />

            <!-- Face / Mood on Phosphor Screen -->
            <g class="crt-screen-content" data-mood="${mood}" data-poke="${pokeFace || ''}">
              ${buildScreenFaceContent(mood, { vibe, pokeFace, phosphorTheme: phosphor.id, screenMode: opts.screenMode, pomo: opts.pomo })}
            </g>

            <!-- Scanlines overlay -->
            <g opacity="0.14" stroke="${phosphor.primary}" stroke-width="0.7">
              <line x1="115" y1="78" x2="213" y2="78" />
              <line x1="115" y1="84" x2="213" y2="84" />
              <line x1="115" y1="90" x2="213" y2="90" />
              <line x1="115" y1="96" x2="213" y2="96" />
              <line x1="115" y1="102" x2="213" y2="102" />
              <line x1="115" y1="108" x2="213" y2="108" />
              <line x1="115" y1="114" x2="213" y2="114" />
              <line x1="115" y1="120" x2="213" y2="120" />
              <line x1="115" y1="126" x2="213" y2="126" />
              <line x1="115" y1="132" x2="213" y2="132" />
              <line x1="115" y1="138" x2="213" y2="138" />
              <line x1="115" y1="144" x2="213" y2="144" />
            </g>
            <!-- Glass highlight reflection -->
            <path d="M120 75 Q148 72 192 75" fill="none" stroke="rgba(255, 240, 210, 0.16)" stroke-width="2" stroke-linecap="round" />
          </g>

          <!-- Bottom-left tiny PolyKit badge + LED power dot -->
          <rect x="114" y="164" width="32" height="6" rx="3" fill="#2A1812" />
          <circle cx="204" cy="167" r="2.6" fill="${lampOn || pokeFace ? '#6FB07F' : phosphor.glow}" />

          <!-- Brushed-Brass Rotary Dial on right bezel -->
          <g class="comp-hit" data-comp-hit="dial" role="button" tabindex="0" aria-label="Turn brass vibe dial">
            <rect x="225" y="69" width="24" height="86" rx="8" fill="#241914" stroke="#4D291C" stroke-width="1" />
            <circle cx="237" cy="92" r="9.5" fill="url(#${p}crtBrassGrad)" stroke="#5A390D" stroke-width="1.3" />
            <g transform="translate(237, 92) rotate(${dialAngle})" class="crt-dial-knob">
              <line x1="0" y1="-2" x2="0" y2="-7.5" stroke="#241508" stroke-width="2.2" stroke-linecap="round" />
            </g>
            <!-- Secondary small brass button + speaker grille slits -->
            <circle cx="237" cy="114" r="4.2" fill="#8C5B14" stroke="#E0A545" stroke-width="1" />
            <g stroke="#0E0A08" stroke-width="1.8" stroke-linecap="round">
              <line x1="230" y1="130" x2="244" y2="130" />
              <line x1="230" y1="136" x2="244" y2="136" />
              <line x1="230" y1="142" x2="244" y2="142" />
              <line x1="230" y1="148" x2="244" y2="148" />
            </g>
          </g>

          <!-- Golden Graduation Tassel draped off top-left corner -->
          <g class="comp-hit ${tasselClass}" data-comp-hit="tassel" role="button" tabindex="0" aria-label="Flick golden graduation tassel">
            <circle cx="110" cy="52" r="4.5" fill="url(#${p}crtBrassGrad)" stroke="#6B420D" stroke-width="1.2" />
            <g class="crt-tassel-pendulum" style="transform-origin: 110px 52px;">
              <path d="M108 55 Q95 66 94 84" fill="none" stroke="#E5A93B" stroke-width="3.2" stroke-linecap="round" />
              <path d="M89 84 L99 84 L102 100 Q94 103 86 100 Z" fill="url(#${p}crtBrassGrad)" stroke="#70470F" stroke-width="1" />
            </g>
          </g>

          <!-- Unlockable Wearable Kip Accessories -->
          ${renderKipAccessoriesSvg(accessories, level, p)}
        </g>

        <!-- Steaming Stoneware / Golden Artisan Espresso Mug -->
        <g class="comp-hit ${steamClass}" data-comp-hit="mug" role="button" tabindex="0" aria-label="Click espresso mug">
          <ellipse cx="70" cy="184" rx="16" ry="3.5" fill="rgba(0, 0, 0, 0.36)" />
          <path class="crt-steam" d="M65 147 Q61 139 66 132" fill="none" stroke="#F4D3A1" stroke-width="1.8" stroke-linecap="round" />
          <path class="crt-steam crt-steam-2" d="M73 145 Q77 137 72 129" fill="none" stroke="${phosphor.glow}" stroke-width="1.8" stroke-linecap="round" />
          ${art(useGoldMug ? 'mug_gold' : 'mug_stoneware', 54, 150, 36, 35)}
        </g>

        ${renderSucculentSvg(level)}

        <!-- Compact Cassette / Lo-Fi Speaker -->
        <g class="comp-hit ${speakerClass}" data-comp-hit="speaker" role="button" tabindex="0" aria-label="Toggle cassette lo-fi speaker">
          <ellipse cx="305" cy="184" rx="34" ry="4" fill="rgba(0, 0, 0, 0.36)" />
          <rect x="274" y="128" width="64" height="54" rx="9" fill="#231B18" stroke="#54382A" stroke-width="1.8" />
          <!-- Top cassette window -->
          <rect x="282" y="136" width="48" height="22" rx="4" fill="#14100E" stroke="#3E2D25" stroke-width="1.2" />
          <g class="crt-reel-left" style="transform-origin: 295px 147px;">
            <circle cx="295" cy="147" r="6" fill="#D99B38" />
            <circle cx="295" cy="147" r="2.2" fill="#14100E" />
            <line x1="295" y1="141" x2="295" y2="153" stroke="#14100E" stroke-width="1.2" />
          </g>
          <g class="crt-reel-right" style="transform-origin: 317px 147px;">
            <circle cx="317" cy="147" r="6" fill="#D99B38" />
            <circle cx="317" cy="147" r="2.2" fill="#14100E" />
            <line x1="317" y1="141" x2="317" y2="153" stroke="#14100E" stroke-width="1.2" />
          </g>
          <!-- Mini speaker cone + status LED -->
          <circle cx="294" cy="170" r="7.5" fill="#161210" stroke="#4D382B" stroke-width="1.2" />
          <circle cx="294" cy="170" r="3.5" fill="#3B2A22" />
          <rect x="307" y="166" width="21" height="8" rx="3" fill="#161210" />
          <circle cx="313" cy="170" r="2" fill="${speakerOn ? '#58B2BA' : '#5E5046'}" />
          <circle cx="321" cy="170" r="2" fill="${speakerOn ? phosphor.glow : '#5E5046'}" />
          ${
            speakerOn
              ? `<g class="crt-notes-group">
                   <text class="crt-note" x="333" y="124" fill="#E09132" font-size="13" font-weight="700">♪</text>
                   <text class="crt-note crt-note-2" x="274" y="120" fill="#58B2BA" font-size="13" font-weight="700">♫</text>
                 </g>`
              : ''
          }
        </g>
      </svg>
    `;
  }


  const api = { buildScreenFaceContent, buildCompanionSceneSvg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipScene = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/pixel.js */
// The pixel grid Kip lives on: palette, a small drawing class for whole pixels, two fonts and icons.
// Everything he is and shows is drawn with it (sprite.js, wear.js, channels.js, room.js, bubble.js).
(function (root) {
  'use strict';

  const PAL = Object.freeze({
    k: '#170d0a', a: '#5a2010', b: '#8f3820', c: '#c04f2e', d: '#e0693f', e: '#f59a70', f: '#ffd0ab',
    p: '#5a390d', q: '#a66a1c', r: '#e5a23c', s: '#ffd98a', t: '#160c06', u: '#26160c', v: '#43280f', y: '#ffc45c', Y: '#fff0c0',
    m: '#1f130e', n: '#38231a', o: '#523427', w: '#76503a', j: '#9a6c4c', A: '#1d1518', B: '#2a1f22', C: '#3a2b2c',
    N: '#121a36', M: '#22305a', L: '#43508a', K: '#7a86c0', g: '#2a5a44', G: '#4f9a63', H: '#97d47c',
    z: '#285f68', Z: '#58b2ba', X: '#a9e6e2', h: '#ff8470', x: '#d95a3e', W: '#fff6e0', S: '#8d7b74',
    D: '#2a2430', E: '#463c4a', F: '#70636f',
  });

  // 3 x 5 letters, each row a bit mask; M and W are 5 wide.
  const FONT = {};
  const LETTERS = {
    A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227', J: '11152', K: '55655', L: '44447',
    N: '65555', O: '25552', P: '65644', Q: '25563', R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', X: '55255', Y: '55222', Z: '71247',
    0: '75557', 1: '26227', 2: '71747', 3: '71717', 4: '55711', 5: '74717', 6: '74757', 7: '71122', 8: '75757', 9: '75717',
    '?': '71202', '-': '00700', '+': '02720', '/': '11244', "'": '22000', ',': '00024', '%': '51245', '&': '25257',
  };
  for (const [ch, rows] of Object.entries(LETTERS)) FONT[ch] = { w: 3, r: [...rows].map(Number) };
  Object.assign(FONT, {
    M: { w: 5, r: [17, 27, 21, 17, 17] }, W: { w: 5, r: [17, 17, 21, 27, 17] }, ' ': { w: 2, r: [0, 0, 0, 0, 0] },
    ':': { w: 1, r: [0, 1, 0, 1, 0] }, '.': { w: 1, r: [0, 0, 0, 0, 1] }, '!': { w: 1, r: [1, 1, 1, 0, 1] },
  });

  const ICON = Object.freeze({
    heart: '.hh.hh.\nhfhhhhh\nhhhhhhh\n.hhhhh.\n..hhh..\n...h...',
    heartS: 'h.h\nhhh\n.h.',
    bang: '.xx.\n.xx.\n.xx.\n.xx.\n....\n.xx.',
    quest: '.zzz.\nzz.zz\n...zz\n..zz.\n.....\n..zz.',
    dots: '........\n........\nkk.kk.kk\nkk.kk.kk',
    zzz: 'LLLL...\n..L....\n.L.....\nLLLL...\n....LLL\n.....L.\n....LLL',
    note: '..xxxx\n..x..x\n..x..x\n.xx.xx\nxxx.xx\n.x.....',
    star: '...r...\n...r...\n.rrsrr.\n..rrr..\n.rr.rr.\n.r...r.',
    flame: '...x...\n..xx...\n..xrx..\n.xrrxx.\n.xrsrx.\n..xsx..',
    tick: '.....G\n....GG\nG..GG.\nGGGG..\n.GG...',
    close: 'W...W\n.W.W.\n..W..\n.W.W.\nW...W',
    lock: '.FFF.\nF...F\nSSSSS\nSSkSS\nSSkSS\nSSSSS',
  });

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

  function textWidth(text) {
    let w = -1;
    for (const ch of String(text).toUpperCase()) w += (FONT[ch] || FONT['?']).w + 1;
    return Math.max(0, w);
  }

  function canvas(w, h) {
    const c = root.document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  /** Draws whole pixels on a 2D context. Colours are palette keys or any CSS colour. */
  class G {
    constructor(ctx, pal = PAL) {
      this.x = ctx;
      this.pal = pal;
      ctx.imageSmoothingEnabled = false;
    }

    fill(c) { this.x.fillStyle = this.pal[c] || PAL[c] || c; }

    rect(x, y, w, h, c) {
      if (w <= 0 || h <= 0) return;
      this.fill(c);
      this.x.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    }

    px(x, y, c) { this.rect(x, y, 1, 1, c); }

    hline(x, y, n, c) { this.rect(x, y, n, 1, c); }

    vline(x, y, n, c) { this.rect(x, y, 1, n, c); }

    circ(cx, cy, r, c) {
      const x = Math.round(cx);
      const y = Math.round(cy);
      for (let d = -r; d <= r; d += 1) {
        const half = Math.floor(Math.sqrt(r * r + r * 0.8 - d * d));
        this.rect(x - half, y + d, half * 2 + 1, 1, c);
      }
    }

    ell(cx, cy, rx, ry, c) {
      for (let d = -ry; d <= ry; d += 1) {
        const half = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (d * d) / ((ry + 0.5) * (ry + 0.5)))));
        this.rect(cx - half, cy + d, half * 2 + 1, 1, c);
      }
    }

    /** A filled rectangle with round corners. */
    rr(x, y, w, h, r, c) {
      for (let j = 0; j < h; j += 1) {
        const e = Math.min(j, h - 1 - j);
        const inset = e >= r ? 0 : r - Math.round(Math.sqrt(r * r - (r - e - 0.5) ** 2));
        this.rect(x + inset, y + j, w - 2 * inset, 1, c);
      }
    }

    line(x0, y0, x1, y1, c, width = 1) {
      const [ax, ay, bx, by] = [x0, y0, x1, y1].map(Math.round);
      const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
      const o = Math.floor((width - 1) / 2);
      this.fill(c);
      for (let i = 0; i <= n; i += 1) this.x.fillRect(Math.round(ax + ((bx - ax) * i) / n) - o, Math.round(ay + ((by - ay) * i) / n) - o, width, width);
    }

    /** A picture written as rows of palette keys; '.' leaves the pixel alone. */
    grid(x, y, rows, map) {
      const ox = Math.round(x);
      const oy = Math.round(y);
      rows.split('\n').forEach((row, j) => {
        for (let i = 0; i < row.length; i += 1) {
          const key = row[i];
          if (key !== '.') this.rect(ox + i, oy + j, 1, 1, (map && map[key]) || key);
        }
      });
    }

    img(image, x, y) { if (image) this.x.drawImage(image, Math.round(x), Math.round(y)); }

    text(x, y, text, c, align = 'l') {
      const s = String(text).toUpperCase();
      const w = textWidth(s);
      let at = align === 'c' ? x - Math.floor(w / 2) : align === 'r' ? x - w : x;
      for (const ch of s) {
        const glyph = FONT[ch] || FONT['?'];
        for (let j = 0; j < 5; j += 1) for (let i = 0; i < glyph.w; i += 1) if ((glyph.r[j] >> (glyph.w - 1 - i)) & 1) this.px(at + i, y + j, c);
        at += glyph.w + 1;
      }
    }

    /** One 8 x 12 digit like a clock radio's. */
    seg(x, y, digit, c) {
      const on = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }[digit] || '';
      const bars = { a: [1, 0, 6, 2], b: [6, 1, 2, 5], c: [6, 6, 2, 5], d: [1, 10, 6, 2], e: [0, 6, 2, 5], f: [0, 1, 2, 5], g: [1, 5, 6, 2] };
      for (const k of on) this.rect(x + bars[k][0], y + bars[k][1], bars[k][2], bars[k][3], c);
    }

    alpha(value, draw) {
      this.x.globalAlpha = value;
      draw();
      this.x.globalAlpha = 1;
    }
  }

  let motion = null;
  /** True when the person asked their system for less motion. */
  function still() {
    if (!root.matchMedia) return false;
    motion ||= root.matchMedia('(prefers-reduced-motion: reduce)');
    return motion.matches;
  }

  /** Puts a one pixel outline of colour `c` around whatever is on the canvas. */
  function outline(g, w, h, c) {
    const { data } = g.x.getImageData(0, 0, w, h);
    const solid = (i, j) => i >= 0 && j >= 0 && i < w && j < h && data[(j * w + i) * 4 + 3] > 0;
    const edge = [];
    for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) if (!solid(i, j) && (solid(i - 1, j) || solid(i + 1, j) || solid(i, j - 1) || solid(i, j + 1))) edge.push([i, j]);
    for (const [i, j] of edge) g.px(i, j, c);
  }

  const api = { PAL, ICON, G, canvas, outline, textWidth, clamp, mix, rnd, pickOne, still };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipPixel = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/icons.js */
// Pixel icons for the buttons around Kip, as inline SVG: one path per colour, so they stay sharp at any size and need
// no image. Letters are palette keys (pixel.js PAL).
(function (root) {
  'use strict';
  const { PAL } = root.PolyKitKipPixel || require('./pixel.js');

  const GRIDS = {
    focus: '.....G.....\n...GGgGG...\n..hhGhhhx..\n.hfhhhhhxx.\n.hfhhhhhhx.\n.hhhhhhhhx.\n.hhhhhhhxx.\n..xhhhhxx..\n...xxxxx...',
    pause: '..hh..hh..\n..hh..hh..\n..hh..hh..\n..hh..hh..\n..hh..hh..\n..hh..hh..\n..xx..xx..',
    play: '..HH......\n..HHHH....\n..HHHHHH..\n..HHHHHHG.\n..HHHHGG..\n..HHGG....\n..GG......',
    cards: '...KKKKKKK.\n...KLLLLLK.\n.WWWWWWWLK.\n.WSSSSWWLK.\n.WWWWWWWLK.\n.WSSSWWWLK.\n.WWWWWWWKK.\n.WWWZZWW...\n.SSSSSSS...',
    tasks: '..qqssqq..\n.WWWssWWW.\n.WWWWWWWW.\n.WGWWSSSW.\n.WWWWWWWW.\n.WGWWSSSW.\n.WWWWWWWW.\n.WhWWSSSW.\n.SSSSSSSS.',
    class: '...qqqq...\n...q..q...\n.rrrrrrrr.\nrrrrrrrrrq\nrqqqssqqqq\nrrrrssrrrq\nrrrrrrrrrq\n.qqqqqqqq.',
    exam: '.WWWWWWW..\n.WSSSSWW..\n.WWWWWWWrs\n.WSSSWWrsr\n.WWWWWrsr.\n.WSSWrsrW.\n.WWWWkrWW.\n.SSSSSSSS.',
    task: '.xxxxxxxx.\n.xhxhhxhx.\n.WWWWWWWW.\n.WWWWWWWW.\n.WWWhhWWW.\n.WWWhhWWW.\n.WWWWWWWW.\n.SSSSSSSS.',
    free: '......ss..\n.....sYYs.\n.GG..sYYs.\nGHHG..ss..\nGHHHG.....\n.GGHHGGG..\n...qGHHHG.\n...q.GGG..\n...q......',
    hanger: '....rr....\n...r..r...\n......r...\n....rr....\n...rrrr...\n..rr..rr..\n.rr....rr.\nrrrrrrrrrr\nqqqqqqqqqq',
    sound: '....W.....\n...WW..Z..\n.WWWW...Z.\n.WWWW.Z.Z.\n.WWWW.Z.Z.\n.SSWW...Z.\n...SW..Z..\n....S.....',
    mute: '....W.....\n...WW.....\n.WWWW.h.h.\n.WWWW.hhh.\n.WWWW..h..\n.SSWW.hhh.\n...SW.h.h.\n....S.....',
    out: '.KKKKKKKK.\n.KMMMMMMK.\n.KMMMMMsss\n.KMMMMMMss\n.KMMMMMsMs\n.KMMMMsMK.\n.KKKKKKKK.\n...KKKK...',
    left: '...s\n..ss\n.sss\nssss\n.sss\n..ss\n...s',
    right: 's...\nss..\nsss.\nssss\nsss.\nss..\ns...',
    wipe: '....hhhh.\n...hhhhhx\n..hhhhhx.\n.WWhhhx..\nWWWWhx...\nWWWWS....\n.WWS.....',
    note: '.WWWWWW...\n.WSSSWKK..\n.WWWWWWW..\n.WSSSSSW..\n.WWWWWWW..\n.WSSSSSW..\n.WWWWWWW..\n.WSSSWWW..\n.SSSSSSS..',
    timer: '...rrr....\n....r.....\n..WWWWW.r.\n.WWWkWWW..\n.WWWkWWW..\n.WWWkkkW..\n.WWWWWWW..\n..WWWWW...\n...SSS....',
    colour: '......hh..\n.....hhhh.\n....FFhhh.\n...WWFFh..\n..WWWWF...\n.ZZZZW....\n.ZZZ......\nZZZ.......\nZ.........',
    search: '..WWWW....\n.WZXZZW...\nWZXZZZZW..\nWZZZZZZW..\nWZZZZZZW..\n.WZZZZW...\n..WWWWqq..\n......rqq.\n.......rq.',
    tuck: '..ss...KK.\n...ss..KK.\nssssss.KK.\nsssssssKK.\nssssss.KK.\n...ss..KK.\n..ss...KK.',
    comeOut: '.KK...ss..\n.KK..ss...\n.KK.ssssss\n.KKsssssss\n.KK.ssssss\n.KK..ss...\n.KK...ss..',
    dock: '...ssss...\n...ssss...\n...ssss...\n.ssssssss.\n..ssssss..\n...ssss...\n....ss....\njjjjjjjjjj\nwwwwwwwwww',
    back: '...ss.....\n..sss.....\n.sssssssss\nssssssssss\n.sssssssss\n..sss.....\n...ss.....',
    stop: '.hhhhhhh..\n.hhhhhhh..\n.hhhhhhh..\n.hhhhhhh..\n.hhhhhhh..\n.xxxxxxx..',
    custom: '.......hh.\n......shhx\n.....rssx.\n....rrrs..\n...rrrq...\n..rrrq....\n.Wrrq.....\n.WWq......\n.k........',
    small: '..k..k..\n...kk...\n..dddd..\n..dkkd..\n..dkkd..\n..bbbb..',
    normal: '..k....k..\n...k..k...\n.dddddddd.\n.dkkkkkdr.\n.dkkkkkdd.\n.dkkkkkdd.\n.bbbbbbbb.',
    large: '..k......k..\n...k....k...\ndddddddddddd\ndkkkkkkkkdrd\ndkkkkkkkkddd\ndkkkkkkkkddd\ndkkkkkkkkddd\ndkkkkkkkkddd\nbbbbbbbbbbbb',
    star: '....rr....\n....rr....\n...rssr...\nrrrssssrrr\n.rrssssrr.\n..rssssr..\n..rssssr..\n.rrr..rrr.\n.qq....qq.',
    window: 'jjjjjjjjjj\njMMMjMMMMj\njMsMjMMMMj\njMMMjMMYMj\njjjjjjjjjj\njLLLjLLLLj\njLGLjLLGLj\njGGGjGGGGj\njjjjjjjjjj',
    lamp: '...rrr....\n..rrrrr...\n.rrrrrrr..\n.qqqqqqq..\n..YYYYY...\n....q.....\n....q.....\n....q.....\n..rrrrr...',
    dice: '.WWWWWWWW.\nWWWWWWWWWW\nWkkWWWWkkW\nWkkWWWWkkW\nWWWWkkWWWW\nWWWWkkWWWW\nWkkWWWWkkW\nWkkWWWWkkW\nWWWWWWWWWW\n.SSSSSSSS.',
    gift: '...ss.....ss...\n..s..s...s..s..\n..s...s.s...s..\n...sss.r.sss...\nxhhhhhhrshhhhhx\nxhhhhhhrshhhhhx\nxxxxxxxqrxxxxxx\n.xhhhhhrshhhhx.\n.xhhhhhrshhhhx.\n.xhhhhhrshhhhx.\n.xhhhhhrshhhhx.\n.xhhhhhrshhhhx.\n.bxxxxxqrxxxxb.\n.bbbbbbqqbbbbb.',
    secret: '..KKKK..\n.KK..KK.\n.....KK.\n....KK..\n...KK...\n...KK...\n........\n...KK...',
    lock: '..FFFF..\n.F....F.\n.F....F.\nrrrrrrrr\nrrrkkrrr\nrrrkkrrr\nqqqqqqqq',
  };

  /** An icon at `size` CSS pixels per art pixel. */
  function icon(name, size = 2) {
    const rows = GRIDS[name].split('\n');
    const w = Math.max(...rows.map((r) => r.length));
    const paths = {};
    rows.forEach((row, y) => {
      for (const m of row.matchAll(/([^.])\1*/g)) paths[m[1]] = `${paths[m[1]] || ''}M${m.index} ${y}h${m[0].length}v1h-${m[0].length}z`;
    });
    const body = Object.entries(paths).map(([c, d]) => `<path fill="${PAL[c]}" d="${d}"/>`).join('');
    return `<svg class="kip-icon" viewBox="0 0 ${w} ${rows.length}" width="${w * size}" height="${rows.length * size}" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
  }

  const api = { icon, GRIDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipIcons = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/looks.js */
// What Kip can be made of: his shells and his screen colours. The ids are the ones saved in his customization.
(function (root) {
  'use strict';

  // Shades from dark to light, laid over the palette's a to f. `finish` adds a pattern on top (sprite.js).
  const SHELLS = Object.freeze({
    terracotta: {},
    seafoam: { a: '#123a3a', b: '#1f5f5c', c: '#358a80', d: '#58b29f', e: '#98dcc2', f: '#d6f7e2' },
    butter: { a: '#6a4413', b: '#9c6a20', c: '#cf9a3a', d: '#efc25f', e: '#ffe09a', f: '#fff4d0' },
    midnight: { a: '#15172e', b: '#262a52', c: '#3b4280', d: '#5560a8', e: '#8d98d8', f: '#ccd4ff' },
    bubblegum: { a: '#5a1f3d', b: '#8f3560', c: '#c45384', d: '#e87ba6', e: '#ffaecb', f: '#ffdfec' },
    walnut: { a: '#2c1810', b: '#4b2a18', c: '#6d4126', d: '#8c5832', e: '#b57f4d', f: '#d9ab78', finish: 'wood' },
    clear: { a: '#24505c', b: '#3f7f8c', c: '#78b3bd', d: '#a9d6da', e: '#d6f0ef', f: '#ffffff', finish: 'clear' },
    gold: { a: '#5a390d', b: '#8f5d17', c: '#c98a26', d: '#efb63f', e: '#ffdf82', f: '#fffbe0', finish: 'gold' },
  });

  // [main, bright, dim, glass, glow behind the face]
  const GLASS = Object.freeze({
    amber: ['#ffc45c', '#fff0c0', '#8a5a1c', '#26160c', '#43280f'],
    mint: ['#7cf2b8', '#e0fff0', '#2f8a63', '#0b1f17', '#143a2a'],
    coral: ['#ff9678', '#ffe5dd', '#a34a34', '#250f0b', '#451c14'],
    ice: ['#84d9ff', '#e5f7ff', '#3a7ba3', '#0a1826', '#13304a'],
    paper: ['#f5efe4', '#ffffff', '#8f877a', '#1c1814', '#332d26'],
    grape: ['#d3a4ff', '#f6eaff', '#7a4fb0', '#190f26', '#33204c'],
  });

  const api = { SHELLS, GLASS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipLooks = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/extras.js */
// What addons add to Kip's wardrobe (api.kip.addCosmetics): things he wears and things for his room.
// A picture is data, never code: rows of colour keys, checked here and painted by PolyKit like his own pixel art. The
// wardrobe keeps what is on under the piece's full id ("<addon>:<id>"), so it comes back when a missing addon does.
(function (root) {
  'use strict';
  const pixel = () => root.PolyKitKipPixel || require('./pixel.js'); // only to paint: the checks run without it

  /**
   * Where a piece goes, and the most pixels its picture may have. One Kip pixel is one pixel of the picture.
   * overlap: how far a worn piece comes down over the top of his head, unless it says so itself.
   */
  const SPOTS = Object.freeze({
    head: { room: false, w: 80, h: 44, overlap: 2 },
    ears: { room: false, w: 112, h: 60, overlap: 42 },
    face: { room: false, w: 54, h: 40 },
    desk: { room: true, w: 48, h: 48 },
    garland: { room: true, w: 100, h: 28 },
  });
  const PUFFS = Object.freeze(['heart', 'note', 'confetti']);
  const LIMITS = Object.freeze({ pieces: 24, frames: 24, colors: 32, loop: 64, minMs: 60, maxMs: 4000 });
  const JOY_MS = 1600; // how long the `pressed` frames play
  const PACK_CHARS = 18 * 1024; // what desktop Kip's window is sent at most
  const HOVER = '#ffe9b0';

  const list = []; // every piece, in the order it was added
  const byId = new Map();

  // ---- checking ----------------------------------------------------------------------------------------------------
  function checkLoop(raw, name, count, fallback) {
    if (raw === undefined || raw === null) return fallback;
    if (!Array.isArray(raw) || !raw.length || raw.length > LIMITS.loop) throw new Error(`picture.${name} needs 1 to ${LIMITS.loop} frame numbers`);
    for (const n of raw) if (!Number.isInteger(n) || n < 0 || n >= count) throw new Error(`picture.${name} names frame ${n}, but the frames are 0 to ${count - 1}`);
    return [...raw];
  }

  /** A checked copy of a picture. Throws a sentence that says what is wrong with it. */
  function checkPicture(raw, spot) {
    if (!raw || typeof raw !== 'object') throw new Error('a picture is needed: { width, height, colors, frames }');
    const most = SPOTS[spot];
    const { width, height } = raw;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new Error('picture.width and picture.height are whole pixels, 1 or more');
    if (width > most.w || height > most.h) throw new Error(`a picture for "${spot}" is at most ${most.w} x ${most.h} pixels, this one is ${width} x ${height}`);
    const colors = {};
    const keys = Object.keys(raw.colors && typeof raw.colors === 'object' ? raw.colors : {});
    if (!keys.length || keys.length > LIMITS.colors) throw new Error(`picture.colors needs 1 to ${LIMITS.colors} colours`);
    for (const key of keys) {
      if (key.length !== 1 || key === '.' || /\s/.test(key)) throw new Error(`picture.colors: "${key}" is not one character ("." is an empty pixel)`);
      if (!/^#[0-9a-f]{6}$/i.test(raw.colors[key])) throw new Error(`picture.colors.${key} must look like #ff8470`);
      colors[key] = raw.colors[key].toLowerCase();
    }
    if (!Array.isArray(raw.frames) || !raw.frames.length || raw.frames.length > LIMITS.frames) throw new Error(`picture.frames needs 1 to ${LIMITS.frames} frames`);
    const frames = raw.frames.map((frame, i) => {
      const rows = String(frame).split('\n');
      if (rows.length !== height) throw new Error(`frame ${i} has ${rows.length} rows, not ${height}`);
      rows.forEach((row, y) => {
        if (row.length !== width) throw new Error(`frame ${i}, row ${y} has ${row.length} pixels, not ${width}`);
        for (const key of row) if (key !== '.' && !Object.hasOwn(colors, key)) throw new Error(`frame ${i}, row ${y} uses "${key}", which is not in picture.colors`);
      });
      return rows.join('\n');
    });
    const ms = raw.ms === undefined ? 420 : Number(raw.ms);
    if (!(ms >= LIMITS.minMs && ms <= LIMITS.maxMs)) throw new Error(`picture.ms is ${LIMITS.minMs} to ${LIMITS.maxMs}, how long each frame stays`);
    return {
      width, height, colors, frames, ms,
      loop: checkLoop(raw.loop, 'loop', frames.length, frames.map((_, i) => i)),
      night: checkLoop(raw.night, 'night', frames.length, null),
      pressed: checkLoop(raw.pressed, 'pressed', frames.length, null),
    };
  }

  const WORDS = { name: 40, description: 140, line: 160, label: 60 }; // the most letters of each
  /** The words of a piece that were given, tidied. */
  function checkWords(def, tidy) {
    const out = {};
    for (const [key, max] of Object.entries(WORDS)) if (def[key] !== undefined) out[key] = tidy(String(def[key])).replace(/\s+/g, ' ').replace(/ ,/g, ',').trim().slice(0, max);
    if (out.name === '') throw new Error('a name is needed');
    return out;
  }

  /** null (it is his at once), { level } or { hint, when }. */
  function checkUnlock(raw) {
    if (raw === undefined || raw === null) return null;
    if (raw.level !== undefined) {
      if (!Number.isInteger(raw.level) || raw.level < 2 || raw.level > 50) throw new Error('unlock.level is a level from 2 to 50');
      return { level: raw.level };
    }
    const hint = String(raw.hint || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!hint || typeof raw.when !== 'function') throw new Error('unlock is { level }, or { hint, when() } for something that is found');
    return { hint, when: raw.when };
  }

  /** What an addon gave, checked and ready for add(). Throws a sentence that names the piece and what is wrong. */
  function checkPiece(def, { addonId, from = '', tidy = (text) => text }) {
    const id = String(def?.id || '');
    try {
      if (!/^[a-z][a-z0-9-]{0,39}$/.test(id)) throw new Error('id must be lower-case letters, digits and dashes');
      const { spot, overlap, puff, onPress } = def;
      if (!Object.hasOwn(SPOTS, String(spot))) throw new Error(`spot is one of: ${Object.keys(SPOTS).join(', ')}`);
      if (overlap !== undefined && (SPOTS[spot].overlap === undefined || !Number.isInteger(overlap) || overlap < 0 || overlap > SPOTS[spot].h)) throw new Error('overlap is for "head" and "ears", in whole pixels, no more than the picture may be high');
      if (puff !== undefined && (spot !== 'desk' || !PUFFS.includes(puff))) throw new Error(`puff is for "desk", one of: ${PUFFS.join(', ')}`);
      if (onPress !== undefined && (spot !== 'desk' || typeof onPress !== 'function')) throw new Error('onPress is a function, for "desk"');
      const words = { name: '', description: '', line: '', label: '', ...def };
      return {
        id: `${addonId}:${id}`, addonId, from, spot, puff, ...checkWords(words, tidy),
        overlap: overlap ?? SPOTS[spot].overlap,
        unlock: checkUnlock(def.unlock),
        picture: checkPicture(def.picture, spot),
        onPress: onPress && (() => {
          try {
            onPress();
          } catch (err) {
            console.error(`[addons] ${addonId} Kip cosmetic ${id}:`, err);
          }
        }),
      };
    } catch (err) {
      throw new Error(`Kip cosmetic "${id}": ${err.message}`);
    }
  }

  /** The checked changes of an update: any of the words and the picture. */
  function checkPatch(piece, patch, tidy = (text) => text) {
    try {
      return { ...checkWords(patch, tidy), ...(patch.picture ? { picture: checkPicture(patch.picture, piece.spot) } : {}) };
    } catch (err) {
      throw new Error(`Kip cosmetic "${piece.id.split(':')[1]}": ${err.message}`);
    }
  }

  // ---- drawing -----------------------------------------------------------------------------------------------------
  /** A frame as a canvas, painted the first time it is needed. */
  function frameOf(piece, n) {
    piece.painted ??= [];
    if (!piece.painted[n]) {
      const { G, canvas } = pixel();
      const c = canvas(piece.picture.width, piece.picture.height);
      new G(c.getContext('2d'), piece.picture.colors).grid(0, 0, piece.picture.frames[n]);
      piece.painted[n] = c;
    }
    return piece.painted[n];
  }

  /** The frame to show now. With less motion, the first one of whatever is going on. */
  function frameNow({ picture }, { t = 0, still = false, night = false, joy = 0 } = {}) {
    let frames = picture.loop;
    if (night && picture.night) frames = picture.night;
    if (joy > 0 && picture.pressed) return picture.pressed[still ? 0 : Math.floor((JOY_MS - joy) / picture.ms) % picture.pressed.length];
    return frames[still ? 0 : Math.floor(t / picture.ms) % frames.length];
  }

  const imageOf = (piece, now) => frameOf(piece, frameNow(piece, now));

  /** The rim around a room piece while the pointer is on it. Drawn at x - 1, y - 1. */
  function rimOf(piece, now) {
    const n = frameNow(piece, now);
    piece.rims ??= [];
    if (!piece.rims[n]) {
      const { canvas } = pixel();
      const [w, h] = [piece.picture.width, piece.picture.height];
      const flat = canvas(w, h);
      const f = flat.getContext('2d');
      f.drawImage(frameOf(piece, n), 0, 0);
      f.globalCompositeOperation = 'source-in';
      f.fillStyle = HOVER;
      f.fillRect(0, 0, w, h);
      const out = canvas(w + 2, h + 2);
      for (const [x, y] of [[0, 1], [2, 1], [1, 0], [1, 2]]) out.getContext('2d').drawImage(flat, x, y);
      piece.rims[n] = out;
    }
    return piece.rims[n];
  }

  /** A worn piece, in the shape of the pieces in wear.js. */
  function wearable(piece) {
    const { spot } = piece;
    const at = (k) => ({ t: k.t, still: k.still });
    if (spot === 'face') return { slot: spot, face: (g, [l, r], y, k) => g.img(imageOf(piece, at(k)), (l + r) / 2 - piece.picture.width / 2 + 0.5, y - piece.picture.height / 2) };
    return { slot: spot, draw: (g, cx, top, k) => g.img(imageOf(piece, at(k)), cx - Math.floor(piece.picture.width / 2), top + piece.overlap - piece.picture.height) };
  }

  // ---- the list ----------------------------------------------------------------------------------------------------
  /** def: what checkPiece gave. */
  function add(def) {
    if (byId.has(def.id)) throw new Error(`Kip already has a piece called "${def.id}"`);
    const piece = { version: 1, ...def };
    piece.worn = SPOTS[def.spot].room ? null : wearable(piece);
    list.push(piece);
    byId.set(piece.id, piece);
    return piece;
  }

  /** New words or a new picture for a piece, wherever it is. */
  function update(piece, patch) {
    Object.assign(piece, patch, { version: piece.version + 1 });
    if (patch.picture) Object.assign(piece, { painted: null, rims: null });
  }

  function remove(piece) {
    const at = list.indexOf(piece);
    if (at < 0) return;
    list.splice(at, 1);
    byId.delete(piece.id);
  }

  const get = (id) => byId.get(id) || null;
  const isRoom = (piece) => SPOTS[piece.spot].room;
  const all = () => [...list];
  const inRoom = () => list.filter(isRoom);

  /** Whether a piece is Kip's at this level. */
  function earned(piece, level) {
    const { unlock } = piece;
    if (!unlock) return true;
    if (unlock.level) return unlock.level <= level;
    try {
      return Boolean(unlock.when());
    } catch (err) {
      console.error(`[addons] ${piece.addonId} Kip cosmetic ${piece.id}:`, err);
      return false;
    }
  }

  /** { id: { id, name, earned(level) } } like the tables in data.js, for the pieces `test` says yes to. */
  function table(test) {
    return Object.fromEntries(list.filter(test).map((p) => [p.id, { id: p.id, name: p.name, earned: (level) => earned(p, level) }]));
  }

  /** What the wardrobe says about a piece, in the shape of an unlock in data.js. */
  function info(id) {
    const p = get(id);
    if (!p) return undefined;
    const from = p.from ? ` From ${p.from}.` : '';
    return { id, category: 'cosmetic', name: p.name, desc: `${p.description}${from}`.trim(), line: p.line, level: p.unlock?.level, hint: p.unlock?.hint };
  }

  /** Changes when a piece is added, changed, removed or earned. */
  const stamp = (level) => list.map((p) => `${p.id}.${p.version}.${Number(earned(p, level))}`).join(' ');

  // ---- desktop Kip -------------------------------------------------------------------------------------------------
  /** The worn pieces as plain data, for the window he has on the desktop. */
  function pack(accessories = {}) {
    const worn = list.filter((p) => !isRoom(p) && accessories[p.id]).map(({ id, spot, overlap, picture }) => ({ id, spot, overlap, picture }));
    if (JSON.stringify(worn).length <= PACK_CHARS) return worn;
    return worn.map((p) => ({ ...p, picture: { ...p.picture, frames: p.picture.frames.slice(0, 1), loop: [0], night: undefined, pressed: undefined } }));
  }

  /** In that window: these pieces and no others. */
  function show(pieces) {
    for (const piece of all()) if (!pieces.some((p) => p.id === piece.id)) remove(piece);
    for (const { id, spot, overlap, picture } of pieces) {
      if (!SPOTS[spot] || SPOTS[spot].room) continue;
      const have = get(id);
      const text = JSON.stringify(picture);
      if (have?.text === text) continue;
      if (have) remove(have);
      add({ id, spot, overlap, text, picture: checkPicture(JSON.parse(text), spot) });
    }
  }

  const api = { SPOTS, LIMITS, JOY_MS, checkPicture, checkPiece, checkPatch, imageOf, rimOf, add, update, remove, get, all, inRoom, isRoom, earned, table, info, stamp, pack, show };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipExtras = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/wear.js */
// Kip's wardrobe. Every piece draws itself on his body: `g` is the sprite's pixels, `cx` the middle of his top edge,
// `top` that edge, `k` Kip himself (for his spring tassel, his clock and his mood). Hats splay his antennas.
(function (root) {
  'use strict';
  const Extras = root.PolyKitKipExtras || require('./extras.js');

  // Kit's coat (scripts/kip-art/kit.px.js).
  const FUR = { body: '#dc9550', light: '#f3bd7c', inner: '#c9705a' };

  /** A tapering tube along a curve, one ink pass and one colour pass, so it can never come apart. Nothing goes below `floor`. */
  function tube(g, points, floor, colour) {
    g.x.save();
    g.x.beginPath();
    g.x.rect(-60, -80, 400, 80 + floor);
    g.x.clip();
    for (const [x, y, r] of points) g.circ(x, y, r + 1, 'k');
    points.forEach(([x, y, r], i) => g.circ(x, y, r, colour(i / (points.length - 1), i)));
    g.x.restore();
  }

  function dome(g, cx, top, w, h, paint) {
    for (let j = 0; j < h; j += 1) {
      const half = Math.round(Math.sqrt(1 - (j / (h + 0.5)) ** 2) * w);
      g.rect(cx - half - 1, top - j, half * 2 + 3, 1, 'k');
      if (j < h - 1) paint(half, j);
    }
  }

  const WEAR = {
    glasses: {
      slot: 'face',
      // On the glass: round brass frames that follow his eyes.
      face(g, eyes, look) {
        const [l, r] = eyes;
        for (const x of [l, r]) {
          for (const [dx, dy, w, h] of [[-4, -8, 9, 1], [-4, 8, 9, 1], [-8, -4, 1, 9], [8, -4, 1, 9]]) g.rect(x + dx, look + dy, w, h, 'r');
          for (const [dx, dy] of [[-7, -6], [-6, -7], [-5, -8], [7, -6], [6, -7], [5, -8], [-7, 6], [-6, 7], [-5, 8], [7, 6], [6, 7], [5, 8], [-8, -5], [8, -5], [-8, 5], [8, 5]]) g.px(x + dx, look + dy, 'r');
          g.px(x - 5, look - 5, 'W');
          g.px(x - 4, look - 6, 'W');
        }
        g.rect(l + 9, look - 2, r - l - 17, 1, 'r');
      },
    },
    headphones: {
      slot: 'ears',
      draw(g, cx, top) {
        const reach = 47;
        for (let x = -reach; x <= reach; x += 1) {
          const y = top + 20 - Math.sqrt(1 - (x / (reach + 0.5)) ** 2) * 25;
          g.rect(cx + x, y - 1, 1, 6, 'k');
          g.rect(cx + x, y, 1, 1, 'F');
          g.rect(cx + x, y + 1, 1, 2, 'E');
          g.rect(cx + x, y + 3, 1, 1, 'D');
        }
        for (const x of [cx - 49, cx + 39]) {
          g.rr(x, top + 17, 10, 25, 3, 'k');
          g.rr(x + 1, top + 18, 8, 23, 3, 'r');
          g.rect(x + 3, top + 23, 4, 13, 'q');
          g.vline(x + 2, top + 20, 17, 's');
        }
      },
    },
    nightcap: {
      slot: 'head',
      draw(g, cx, top, k) {
        // One curve from the brim, up, over and down to the bobble. The end sways a little.
        const sway = k.still ? 0 : Math.sin(k.t / 700) * 1.6 + k.tas.a * 3;
        const points = [];
        for (let i = 0; i <= 26; i += 1) {
          const u = i / 26;
          const x = cx - 1 + u * u * 24 + u * 4;
          const y = top - 6 - Math.sin(Math.min(1, u * 1.25) * Math.PI * 0.78) * 17 + u * u * 13;
          points.push([x + sway * u * u, y, Math.max(1, Math.round(9 * (1 - u) ** 0.85))]);
        }
        tube(g, points, top, (u) => (Math.floor(u * 9) % 2 ? 'Z' : 'z'));
        for (const [x, y, r] of points.slice(1, 15)) if (r > 3) g.px(x - r + 2, y - 1, 'X');
        const [bx, by] = points[points.length - 1];
        g.circ(bx + 1, by + 3, 4, 'k');
        g.circ(bx + 1, by + 3, 3, 'W');
        g.px(bx + 2, by + 5, 'S');
        g.px(bx + 3, by + 4, 'S');
        // the brim, which sits on his head
        g.rr(cx - 14, top - 6, 29, 9, 4, 'k');
        g.rr(cx - 13, top - 5, 27, 7, 3, 'W');
        g.hline(cx - 11, top + 1, 23, 'S');
        for (let x = cx - 9; x < cx + 12; x += 5) g.px(x, top - 2, 'S');
      },
    },
    grad_cap: {
      slot: 'head',
      draw(g, cx, top, k) {
        g.rect(cx - 11, top - 7, 23, 9, 'k');
        g.rect(cx - 10, top - 7, 21, 8, 'D');
        g.rect(cx - 10, top - 7, 5, 8, 'E');
        g.rect(cx - 10, top - 1, 21, 1, 'q');
        for (let j = -5; j <= 5; j += 1) { const w = (5 - Math.abs(j)) * 5 + 2; g.rect(cx - w - 1, top - 11 + j, w * 2 + 3, 1, 'k'); }
        for (let j = -4; j <= 4; j += 1) { const w = (4 - Math.abs(j)) * 5 + 2; g.rect(cx - w, top - 11 + j, w * 2 + 1, 1, j < 0 ? 'F' : 'E'); }
        g.hline(cx - 1, top - 11, 3, 's');
        g.line(cx, top - 11, cx + 19, top - 10, 'r');
        const swing = Math.round(k.tas.a * 3);
        g.line(cx + 19, top - 10, cx + 19 + swing, top - 4, 'r');
        g.rect(cx + 17 + swing, top - 4, 5, 6, 'k');
        g.rect(cx + 18 + swing, top - 4, 3, 5, 's');
      },
    },
    propeller: {
      slot: 'head',
      draw(g, cx, top, k) {
        dome(g, cx, top, 13, 10, (half, j) => {
          g.rect(cx - half, top - j, half, 1, 'x');
          g.rect(cx, top - j, half + 1, 1, 'Z');
          g.rect(cx - Math.round(half / 3), top - j, Math.round(half / 1.5), 1, 's');
        });
        g.hline(cx - 13, top - 1, 27, 'b');
        g.rect(cx - 1, top - 14, 3, 5, 'k');
        g.vline(cx, top - 13, 4, 'r');
        const w = k.still ? 13 : Math.round(Math.abs(Math.cos(k.t / (k.t < k.spinUntil ? 40 : 170))) * 13 + 1);
        g.rect(cx - w - 1, top - 17, w * 2 + 3, 4, 'k');
        g.rect(cx - w, top - 16, w, 2, 'h');
        g.rect(cx + 1, top - 16, w, 2, 'Y');
        g.rect(cx - 1, top - 17, 3, 4, 'k');
        g.vline(cx, top - 16, 2, 's');
      },
    },
    party: {
      slot: 'head',
      draw(g, cx, top) {
        for (let j = 0; j < 19; j += 1) {
          const half = Math.floor((19 - j) * 0.55);
          g.rect(cx - half - 1, top - j, half * 2 + 3, 1, 'k');
          if (!j) continue;
          // stripes lean, so it reads as a cone
          for (let x = -half; x <= half; x += 1) g.px(cx + x, top - j, ['h', 'h', 'h', 's', 's', 's', 'Z', 'Z', 'Z'][(((j * 2 - x) % 9) + 9) % 9]);
          if (half > 2) g.px(cx + half, top - j, 'b');
        }
        g.circ(cx, top - 20, 4, 'k');
        g.circ(cx, top - 20, 3, 'W');
        g.px(cx + 1, top - 18, 'S');
        g.px(cx + 2, top - 19, 'S');
      },
    },
    beanie: {
      slot: 'head',
      draw(g, cx, top) {
        dome(g, cx, top - 3, 15, 13, (half, j) => {
          g.rect(cx - half, top - 3 - j, half * 2 + 1, 1, j % 6 < 3 ? 'x' : 'c');
          for (let x = -half + (j % 2); x <= half; x += 4) g.px(cx + x, top - 3 - j, 'b');
        });
        g.rr(cx - 17, top - 6, 35, 9, 3, 'k');
        g.rr(cx - 16, top - 5, 33, 7, 2, 'r');
        for (let x = cx - 14; x < cx + 17; x += 3) g.vline(x, top - 4, 5, 'q');
        g.hline(cx - 14, top - 5, 29, 's');
        g.circ(cx, top - 18, 4, 'k');
        g.circ(cx, top - 18, 3, 'W');
        g.px(cx - 1, top - 19, 'Y');
        g.px(cx + 1, top - 17, 'S');
      },
    },
    wizard: {
      slot: 'head',
      draw(g, cx, top, k) {
        const points = [];
        for (let i = 0; i <= 24; i += 1) { const u = i / 24; points.push([cx + Math.sin(u * 2.2) * 5 * u - u * u * 13, top - 5 - u * 24 + u * u * 5, Math.max(1, Math.round(10 * (1 - u)))]); }
        tube(g, points, top - 1, () => 'L');
        for (const [x, y, r] of points.slice(0, 18)) if (r > 2) { g.px(x + r - 1, y, 'M'); g.px(x - r + 1, y, 'K'); }
        const twinkle = Math.floor(k.t / 400) % 3;
        [[-3, -9], [4, -13], [-1, -19]].forEach(([x, y], i) => { g.px(cx + x, top + y, 's'); if (i === twinkle) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.px(cx + x + dx, top + y + dy, 'Y'); });
        g.ell(cx, top - 1, 23, 4, 'k');
        g.ell(cx, top - 1, 22, 3, 'M');
        g.ell(cx, top - 2, 20, 2, 'L');
        g.rect(cx - 10, top - 7, 21, 4, 'q');
        g.hline(cx - 10, top - 7, 21, 'r');
        g.rect(cx - 2, top - 8, 5, 6, 's');
        g.rect(cx - 1, top - 6, 3, 2, 'q');
      },
    },
    crown: {
      slot: 'head',
      draw(g, cx, top, k) {
        g.grid(cx - 13, top - 14, [
          '.k...........k...........k.', 'kYk.........kYk.........kYk', 'kskk.......kkskk.......kksk', '.krrk.....krrsrrk.....krrk.', '.krrrk...krrrsrrrk...krrrk.', '.krrrrk.krrrrsrrrrk.krrrrk.',
          '.krrrrrkrrrrrsrrrrrkrrrrrk.', '.krrrrrrrrrrrsrrrrrrrrrrrk.', '.kssssssssssssssssssssssk..', '.krrrrrrrrrrrrrrrrrrrrrrrk.', '.krrhhrrrrrrZZZrrrrrrhhrrk.', '.krrhxrrrrrrZzzrrrrrrhxrrk.', '.kqqqqqqqqqqqqqqqqqqqqqqqk.', '..kkkkkkkkkkkkkkkkkkkkkkk..',
        ].join('\n'));
        const glint = Math.floor(k.t / 180) % 14;
        if (glint < 5 && !k.still) g.vline(cx - 9 + glint * 4, top - 5, 3, 'Y');
      },
    },
    // Found, not levelled up to (see SECRETS in data.js).
    fox_ears: {
      slot: 'head',
      draw(g, cx, top) {
        for (const side of [-1, 1]) {
          for (let j = 0; j < 20; j += 1) {
            const half = Math.floor((20 - j) * 0.45);
            const x = cx + side * (18 + j * 0.4);
            g.rect(x - half - 1, top - j, half * 2 + 3, 1, 'k');
            if (j > 17) continue;
            g.rect(x - half, top - j, half * 2 + 1, 1, FUR.body);
            if (half > 2 && j < 14) g.rect(x - half + 3, top - j, half * 2 - 5, 1, FUR.inner);
            g.px(x - half, top - j, FUR.light);
          }
        }
        for (let x = -24; x <= 24; x += 1) {
          const y = top + 1 - Math.sqrt(1 - (x / 25) ** 2) * 3;
          g.rect(cx + x, y - 1, 1, 3, 'k');
          g.px(cx + x, y, FUR.light);
        }
      },
    },
    tomato: {
      slot: 'head',
      draw(g, cx, top) {
        g.ell(cx, top - 6, 16, 9, 'k');
        g.ell(cx, top - 6, 15, 8, 'x');
        g.ell(cx - 5, top - 9, 6, 3, 'h');
        g.hline(cx - 8, top - 11, 4, 'f');
        for (const x of [-9, 8]) g.vline(cx + x, top - 8, 8, 'c');
        g.grid(cx - 7, top - 18, '......kkk......\n......kGk......\n..kk.kkGkk.kk..\n.kHGkGGGGGkGHk.\n.kkGGGGHGGGGkk.\n...kGGkkkGGk...\n...kkk...kkk...');
      },
    },
    headband: {
      slot: 'head',
      draw(g, cx, top, k) {
        g.rect(cx - 41, top + 2, 83, 7, 'k');
        g.rect(cx - 41, top + 3, 83, 5, 'W');
        g.rect(cx - 41, top + 5, 83, 1, 'x');
        g.hline(cx - 41, top + 7, 83, 'S');
        g.circ(cx, top + 5, 4, 'k');
        g.circ(cx, top + 5, 3, 'x');
        g.px(cx - 1, top + 4, 'h');
        const flap = k.still ? 0 : Math.sin(k.t / 160) * 2 + k.tas.a * 4;
        for (const [dy, dx] of [[4, 11], [8, 8]]) { g.line(cx + 41, top + 5, cx + 41 + dx, top + dy + flap + 2, 'k', 4); g.line(cx + 41, top + 5, cx + 41 + dx, top + dy + flap + 2, 'W', 2); }
      },
    },
  };

  /** The green shade he puts on to focus. Not an unlock: he always has it. */
  function eyeshade(g, cx, top) {
    g.rr(cx - 37, top - 3, 75, 7, 2, 'k');
    g.rect(cx - 36, top - 2, 73, 4, 'q');
    g.hline(cx - 34, top - 2, 60, 'r');
    g.rr(cx - 34, top + 2, 69, 7, 3, 'k');
    g.rr(cx - 33, top + 2, 67, 6, 3, 'g');
    g.rect(cx - 31, top + 2, 63, 3, 'G');
    g.hline(cx - 28, top + 3, 22, 'H');
    g.hline(cx - 3, top + 3, 4, 'H');
  }

  /** A piece by its id: his own, or one an addon added (extras.js). */
  const pieceOf = (id) => WEAR[id] || Extras.get(id)?.worn || null;

  /** Where on his body a piece goes, or '' for one that is not here. */
  const slotOf = (id) => pieceOf(id)?.slot || '';

  /** Every piece he could wear, his own first. */
  const wearIds = () => [...Object.keys(WEAR), ...Extras.all().filter((p) => p.worn).map((p) => p.id)];

  const HEAD_IDS = Object.freeze(Object.keys(WEAR).filter((id) => WEAR[id].slot === 'head'));

  /** The pieces worn, one per slot, from the saved { id: true } map. */
  function outfit(accessories = {}) {
    const on = { head: null, ears: null, face: null };
    for (const id of wearIds()) if (accessories && accessories[id]) on[pieceOf(id).slot] = id;
    return on;
  }

  /** The accessories map after putting `id` on or taking it off. One piece per place on his body. */
  function wearing(accessories, id, on) {
    const next = { ...accessories };
    if (on) for (const other of wearIds()) if (pieceOf(other).slot === pieceOf(id).slot) next[other] = false;
    next[id] = on;
    return next;
  }

  const api = { WEAR, HEAD_IDS, pieceOf, slotOf, wearIds, outfit, wearing, eyeshade };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipWear = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/faces.js */
// Kip's faces. FACES lists every expression as eyes, mouth, cheeks, antennas and marks; drawFace paints one on his
// glass. A narrow region (he is tucked behind a screen edge) gets smaller eyes instead of a cropped face.
(function (root) {
  'use strict';
  const { ICON, clamp } = root.PolyKitKipPixel || require('./pixel.js');

  const GLASS_W = 54;
  const GLASS_H = 40;

  // Eyes that are pictures: rows, then an offset. p = the glass colour, H = its bright shade, h f = heart colours.
  const EYES = {
    happy: ['...ppppp...\n.ppppppppp.\nppppppppppp\npppp...pppp\nppp.....ppp\npp.......pp', 0, 1],
    shut: ['pp.......pp\nppp.....ppp\npppp...pppp\n.ppppppppp.\n...ppppp...', 0, 3],
    heart: ['.hhh...hhh.\nhfhhh.hhhhh\nhfhhhhhhhhh\nhhhhhhhhhhh\nhhhhhhhhhhh\n.hhhhhhhhh.\n..hhhhhhh..\n...hhhhh...\n....hhh....\n.....h.....', 0, 0],
    star: ['.....p.....\n....ppp....\n....pHp....\npppppHppppp\n.pppHHHppp.\n..ppppppp..\n..ppppppp..\n.pppp.pppp.\n.ppp...ppp.\n.p.......p.', 0, 0],
    gt: ['ppp.....\n.pppp...\n...pppp.\n.....ppp\n...pppp.\n.pppp...\nppp.....', 0, 0],
    lt: ['.....ppp\n...pppp.\n.pppp...\nppp.....\n.pppp...\n...pppp.\n.....ppp', 0, 0],
    swirl: ['..ppppp..\n.p.....p.\np..ppp..p\np.p...p.p\np.p.p.p.p\np.p..pp.p\np..p....p\n.p..ppppp\n..p......', 0, 0],
  };
  const EYES_SMALL = {
    happy: '..pppp..\n.pppppp.\nppp..ppp\npp....pp',
    shut: 'pp....pp\nppp..ppp\n.pppppp.\n..pppp..',
    heart: '.hh..hh.\nhfhhhhhh\nhhhhhhhh\nhhhhhhhh\n.hhhhhh.\n..hhhh..\n...hh...',
    star: '...pp...\n...pp...\npppHHppp\n.ppHHpp.\n..pppp..\n.pppppp.\n.pp..pp.',
    gt: 'ppp....\n.pppp..\n...pppp\n.....pp\n...pppp\n.pppp..\nppp....',
    lt: '....ppp\n..pppp.\npppp...\npp.....\npppp...\n..pppp.\n....ppp',
    swirl: '.pppppp.\npp....pp\np..pp..p\np.p..p.p\np.p.pp.p\np..p...p\npp...ppp\n.ppppp..',
    half: 'pppppppp\npppppppp\npppppppp\npppppppp\n.pppppp.',
  };
  const MOUTHS = {
    smile: 'pp.........pp\nppp.......ppp\n.ppppppppppp.\n..ppppppppp..',
    soft: 'pp.....pp\n.ppppppp.\n..ppppp..',
    open: 'ppppppppppppp\nppppppppppppp\n.pbbbbbbbbbp.\n.ppbhhhhhbpp.\n..pphhhhhpp..\n....ppppp....',
    o: '.pppp.\npppppp\nppbbpp\nppbbpp\npppppp\n.pppp.',
    yawn: '..pppppp..\n.pppppppp.\nppbbbbbbpp\nppbbbbbbpp\nppbbbbbbpp\npphhhhhhpp\n.pphhhhpp.\n..pppppp..',
    flat: 'ppppppppp\nppppppppp',
    tiny: 'ppppp\n.ppp.',
    smirk: '.........pp\n........ppp\npppppppppp.\n.pppppppp..',
    frown: '..ppppppp..\n.ppppppppp.\nppp.....ppp\npp.......pp',
    wobble: '..pp....pp...\n.pppp..pppp..\npp..pppp..ppp\n.....pp....p.',
    snout: 'p....p....p\npp..ppp..pp\n.pppp.pppp.\n..pp...pp..',
    tongue: 'pp.........pp\n.ppppppppppp.\n..pppphhhhp..\n......hfhh...\n.......hh....',
  };
  const TALK = ['tiny', 'o', 'soft', 'open'];
  const MOUTH_INSIDE = '#5a1c14';

  const face = (eyes, mouth, cheeks, ears, mark) => ({ eyes: Array.isArray(eyes) ? eyes : [eyes, eyes], mouth, cheeks, ears: Array.isArray(ears) ? ears : [ears, ears], mark });
  // ears: where his antennas rest. 0 points up, 1 droops, 1.5 hangs.
  const FACES = Object.freeze({
    calm: face('open', 'soft', false, 0.3),
    happy: face('happy', 'open', true, 0.12),
    smile: face('open', 'smile', true, 0.2),
    love: face('heart', 'open', true, 0.15, 'hearts'),
    star: face('star', 'open', true, 0.02, 'sparkle'),
    proud: face('happy', 'smirk', true, 0.1),
    shiny: face('shiny', 'soft', true, 0.75),
    wink: face(['open', 'happy'], 'smirk', true, [0.2, 0.55]),
    cheeky: face(['happy', 'open'], 'tongue', true, [0.1, 0.5]),
    smug: face('half', 'smirk', false, 0.35),
    focus: face('focus', 'flat', false, 0.5),
    think: face('up', 'tiny', false, [0.2, 0.8], 'dots'),
    curious: face(['wide', 'open'], 'tiny', false, [0.05, 0.65]),
    confused: face(['wide', 'half'], 'wobble', false, [0.1, 1.1], 'quest'),
    wow: face('wide', 'o', false, -0.05, 'bang'),
    worry: face('sad', 'wobble', false, 0.9, 'sweat'),
    sad: face('sad', 'frown', false, 1.3),
    sleepy: face('half', 'tiny', false, 1.1),
    yawn: face('shut', 'yawn', false, 1),
    asleep: face('shut', 'tiny', false, 1.5, 'zzz'),
    side: face('side', 'flat', false, 0.4),
    squeeze: face(['gt', 'lt'], 'wobble', true, 0.9),
    whee: face(['gt', 'lt'], 'open', true, 0),
    dizzy: face('swirl', 'wobble', false, [1.2, 0.3]),
    ow: face(['gt', 'open'], 'wobble', false, [0.9, 0.3]),
    snug: face('happy', 'snout', true, 0.15),
    cool: face('shades', 'smirk', false, 0.3),
    gasp: face('wide', 'yawn', true, -0.1, 'sparkle'),
  });

  // The names api.kip.expressions() has always offered, and the face each one is now.
  const NAMED = Object.freeze({
    due_study: 'calm', chill_headphones: 'cool', exam_coffee: 'focus', urgent_sweat: 'worry', addon_warn: 'worry', late_sleep: 'asleep',
    wink: 'wink', surprised: 'wow', glitch: 'dizzy', love: 'love', flustered: 'squeeze', pomodoro_focus: 'focus', pomodoro_break: 'smile',
    pomodoro_done: 'happy', exam_crunch: 'focus', streak_fire: 'star', victory_stars: 'star', morning_yawn: 'yawn', morning_bright: 'happy',
    afternoon_tea: 'smile', weekend_shades: 'cool', in_class_notes: 'think', class_soon: 'curious', addon_alert: 'wow', addon_ok: 'smile',
    addon_milestone: 'star', caffeine_wired: 'gasp', inbox_mail: 'curious', rainy_cozy: 'snug', starry_dream: 'shiny', sunset_glow: 'shiny',
    lamp_dark_glow: 'sleepy', deep_think: 'think', dizzy_poke: 'dizzy', smug_coder: 'smug', level_up_party: 'whee', starry_eyed: 'star',
    artisan_sip: 'proud', scholar_wink: 'wink', vibing_beats: 'snug',
  });

  /** A face id from a face id or one of the older expression names. */
  const faceFor = (name, fallback = 'calm') => (FACES[name] ? name : NAMED[name] || fallback);

  const size = (rows) => ({ w: rows.indexOf('\n') < 0 ? rows.length : rows.indexOf('\n'), h: rows.split('\n').length });

  function centred(g, rows, cx, cy, map) {
    const { w, h } = size(rows);
    g.grid(cx - (w >> 1), cy - (h >> 1), rows, map);
  }

  /** One full-size eye. `side` is -1 left, 1 right; `open` 0 to 1 while he blinks. */
  function drawEye(g, type, cx, cy, side, view) {
    const [ink, bright, dim, glass] = view.colours;
    const { open } = view;
    if (open < 0.35 && !['happy', 'shut', 'gt', 'lt'].includes(type)) return g.rect(cx - 5, cy + 1, 10, 2, ink);
    if (EYES[type]) {
      const [rows, dx, dy] = EYES[type];
      return centred(g, rows, cx + dx, cy + dy, { p: ink, H: bright });
    }
    switch (type) {
      case 'wide':
      case 'shiny':
        g.rr(cx - 5, cy - 7, 11, 15, 4, ink);
        g.rect(cx - 3, cy - 5, 3, 4, bright);
        g.rect(cx + 2, cy + 2, 2, 2, bright);
        if (type === 'shiny') {
          g.rr(cx - 3, cy + 3, 7, 3, 1, bright);
          g.px(cx + 3, cy - 4, bright);
        }
        break;
      case 'half':
        g.rr(cx - 5, cy - 1, 11, 7, 3, ink);
        g.rect(cx - 5, cy - 2, 11, 3, ink);
        g.rect(cx - 6, cy - 4, 13, 1, dim);
        break;
      case 'focus':
        g.rr(cx - 4, cy - 2, 9, 8, 2, ink);
        g.rect(cx - 2, cy, 2, 2, bright);
        g.line(cx - 5 * side, cy - 4, cx + 5 * side, cy - 6, ink, 2);
        break;
      case 'side': {
        const pupil = clamp(Math.round(view.look[0] * 2.4), -3, 3) || 3;
        g.rr(cx - 6, cy - 2, 13, 8, 2, ink);
        g.rect(cx - 6, cy - 3, 13, 2, ink);
        g.rect(cx - 1 + pupil, cy - 1, 4, 5, glass);
        break;
      }
      case 'sad':
        g.rr(cx - 4, cy - 3, 9, 11, 3, ink);
        g.rect(cx - 2, cy - 1, 2, 3, bright);
        g.line(cx - 5 * side, cy - 7, cx + 5 * side, cy - 5, ink);
        break;
      case 'shades':
        g.rr(cx - 9, cy - 5, 18, 11, 3, ink);
        g.rr(cx - 8, cy - 4, 16, 9, 2, '#16323a');
        g.line(cx - 4, cy + 2, cx + 1, cy - 3, 'Z');
        g.hline(cx - (side > 0 ? 14 : -9), cy - 3, 6, ink);
        break;
      default: { // open, up
        const h = Math.max(3, Math.round(13 * open));
        g.rr(cx - 4, cy - (h >> 1), 9, h, Math.min(3, h >> 1), ink);
        if (open > 0.8) g.rect(cx - 2, cy - (type === 'up' ? 5 : 4), 2, 3, bright);
      }
    }
    return undefined;
  }

  /** The same eyes for a sliver of glass. */
  function drawSmallEye(g, type, cx, cy, side, mid, view) {
    const [ink, bright, dim, glass] = view.colours;
    if (type === 'shades') {
      if (side > 0) return; // one pair of shades, drawn once
      g.rr(mid - 12, cy - 5, 24, 10, 3, ink);
      g.rr(mid - 11, cy - 4, 22, 8, 2, '#16323a');
      g.line(mid - 7, cy + 2, mid - 2, cy - 3, 'Z');
      g.line(mid + 3, cy + 2, mid + 8, cy - 3, 'Z');
      return;
    }
    if (EYES_SMALL[type]) {
      centred(g, EYES_SMALL[type], cx, cy + (type === 'half' ? 1 : 0), { p: ink, H: bright });
      if (type === 'half') g.hline(cx - 5, cy - 4, 10, dim);
      return;
    }
    let h = 11;
    if (view.open < 0.35) h = 2;
    else if (type === 'wide') h = 13;
    else if (type === 'focus' || type === 'side') h = 7;
    g.rr(cx - 4, cy - (h >> 1), 8, h, Math.min(3, h >> 1), ink);
    if (h > 6) g.rect(cx - 2, cy - (h >> 1) + 2, 2, 3, bright);
    if (type === 'side') g.rect(cx - 1 + (Math.round(view.look[0] * 2) || 2), cy - 1, 3, 4, glass);
    if (type === 'sad') g.line(cx - 4 * side, cy - 9, cx + 4 * side, cy - 7, ink);
  }

  /** What floats beside his face: hearts, a question mark, Zs... */
  function drawMark(g, mark, { colours: [ink, bright, dim], t }) {
    const beat = Math.floor(t / 260);
    if (mark === 'zzz') {
      for (let i = 0; i < 3; i += 1) {
        const q = (t / 1500 + i / 3) % 1;
        g.text(42 + i * 2 + q * 3, 13 - q * 12, 'Z', q < 0.7 ? ink : dim);
      }
    } else if (mark === 'hearts') {
      for (let i = 0; i < 3; i += 1) g.grid(4 + i * 21, 36 - ((t / 1300 + i / 3) % 1) * 36, ICON.heartS);
    } else if (mark === 'sparkle') {
      [[4, 6], [48, 5], [27, 4], [3, 33], [50, 32]].forEach(([x, y], i) => {
        if ((beat + i) % 3) return g.px(x, y, dim);
        g.hline(x - 1, y, 3, ink);
        g.vline(x, y - 1, 3, ink);
        return g.px(x, y, bright);
      });
    } else if (mark === 'sweat') g.grid(47, 5 + ((t / 200) % 6), '.Z.\nZXZ\nZZZ');
    else if (mark === 'dots') for (let i = 0; i < 3; i += 1) g.circ(38 + i * 5, 4, beat % 4 > i ? 1 : 0, ink);
    else if (mark === 'quest') g.text(47, 4, '?', bright);
    else if (mark === 'bang') g.text(48, 4, '!', bright);
  }

  /**
   * view: { name, colours: [ink, bright, dim, glass, glow], look: [x, y] each -1 to 1, open: 0 to 1 (blink),
   * talking, t, still, glasses: what he wears on his face (wear.js), or null }. region: { x, w }, the part of the glass that can be seen.
   */
  function drawFace(g, view, region = { x: 0, w: GLASS_W }) {
    const f = FACES[view.name] || FACES.calm;
    const [ink, bright, , glass, glow] = view.colours;
    const small = region.w < 38;
    const mid = Math.round(region.x + region.w / 2);
    const lx = Math.round(view.look[0] * (small ? 2 : 4));
    const ly = Math.round(view.look[1] * 3);
    const breath = !small && Math.sin(view.t / 1100) > 0.6 ? 1 : 0;
    const eyeY = (view.name === 'think' ? 15 : 16) + ly + breath;

    g.rect(0, 0, GLASS_W, GLASS_H, glass);
    g.ell(mid + lx, 19 + ly, small ? 13 : 23, 15, glow);

    let gap = region.w < 50 ? 10 : 12;
    if (small) gap = 6;
    const at = [mid - gap + lx, mid + gap + lx];
    if (small) f.eyes.forEach((type, i) => drawSmallEye(g, type, at[i], eyeY, i ? 1 : -1, mid + lx, view));
    else f.eyes.forEach((type, i) => drawEye(g, type, at[i], eyeY, i ? 1 : -1, view));
    if (view.glasses && !small && !f.eyes.includes('shades')) view.glasses.face(g, at, eyeY, view);

    let mouth = view.talking ? TALK[(Math.floor(view.t / 95) % 3) + (f.mouth === 'open' ? 1 : 0)] : f.mouth;
    if (region.w < 44 && size(MOUTHS[mouth]).w > 11) mouth = 'soft';
    const { w, h } = size(MOUTHS[mouth]);
    g.grid(mid - Math.floor(w / 2) + lx, 29 - (h > 5 ? 2 : 0) + ly, MOUTHS[mouth], { p: ink, H: bright, b: MOUTH_INSIDE });

    if (small) return;
    if (f.cheeks) for (const x of [mid - 23, mid + 18]) g.rect(x + lx, 26 + ly, 5, 2, 'x');
    if (f.mark) drawMark(g, f.mark, view);
  }

  const api = { GLASS_W, GLASS_H, FACES, NAMED, faceFor, drawFace };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipFaces = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/channels.js */
// What Kip can show on his glass (54 x 40). A channel has a name and may have: draw(g, colours, kip), step(dt, kip),
// peek (a sliver version for when he is tucked), glow (the light it throws), enter, and press/drag/up/hover/leave for
// a pointer on the glass. press returns what the press means ('focus', 'review', 'page', ...) for the host to act on.
(function (root) {
  'use strict';
  const { G, canvas, clamp, mix, rnd, pickOne, textWidth } = root.PolyKitKipPixel || require('./pixel.js');

  const W = 54;
  const H = 40;
  const GREEN = '#7cf2b8';
  const two = (n) => String(Math.floor(n)).padStart(2, '0');

  /** As much of `text` as fits in `width` pixels. */
  function fit(text, width) {
    let s = String(text || '').toUpperCase();
    while (s && textWidth(s) > width) s = s.slice(0, -1);
    return s.trim();
  }

  const SLIDE = { px: 22, wait: 1300 }; // pixels a second, and the stop at each end
  /** How long a text takes to be read whole in `width` pixels: 0 when it fits. */
  const slideMs = (text, width) => {
    const over = textWidth(text) - width;
    return over > 0 ? (over / SLIDE.px) * 1000 + SLIDE.wait * 2 : 0;
  };

  /** Text that slides along when it is wider than its place, so none of it is lost. ms: since it came on. */
  function slide(g, text, x, y, width, colour, ms, still) {
    const all = slideMs(text, width);
    if (!all || still) return g.text(x, y, fit(text, width), colour);
    const gone = clamp((ms % (all + 400)) - SLIDE.wait, 0, all - SLIDE.wait * 2);
    g.x.save();
    g.x.beginPath();
    g.x.rect(x, y, width, 5);
    g.x.clip();
    g.text(x - Math.round((gone / 1000) * SLIDE.px), y, String(text).toUpperCase(), colour);
    g.x.restore();
    return undefined;
  }

  const FLAMES = ['..x..\n..x..\n.xrx.\n.xrx.\nxrsrx\n.xsx.', '...x.\n..xx.\n.xrx.\nxxrx.\nxrsrx\n.xsx.', '.x...\n.xx..\n.xrx.\n.xrxx\nxrsrx\n.xsx.'];
  const flame = (g, x, y, t) => g.grid(x - 2, y - 6, FLAMES[Math.floor(t / 110) % 3]);

  const BIG_TICK = '............GG\n...........GG.\n..........GG..\nGG.......GG...\n.GG.....GG....\n..GG...GG.....\n...GG.GG......\n....GGG.......\n.....G........';

  // ---- timer: a candle that burns down while you focus, a cup that empties on a break --------------------------------
  function candle(g, left, t) {
    const h = Math.max(2, Math.round(left * 21));
    g.rect(3, 33, 12, 2, 'q');
    g.rect(5, 33 - h, 8, h, 'W');
    g.rect(11, 33 - h, 2, h, 'S');
    g.rect(5, 33 - h, 8, 1, 'Y');
    g.vline(4, 33 - Math.min(h, 7), Math.min(5, h), 'W');
    g.px(9, 32 - h, 'k');
    flame(g, 9, 32 - h, t);
    g.alpha(0.12, () => g.circ(9, 28 - h, 8, 's'));
  }

  function cup(g, left, dim, t) {
    const gone = Math.round((1 - left) * 9);
    g.rr(3, 18, 11, 13, 2, 'W');
    g.rect(4, 20 + gone, 9, 9 - gone, 'b');
    g.rect(14, 21, 3, 1, 'W');
    g.rect(16, 22, 1, 4, 'W');
    g.rect(14, 26, 3, 1, 'W');
    for (let j = 0; j < 8; j += 1) if ((j + Math.floor(t / 200)) % 5) g.px(8 + Math.sin(j * 0.8 - t / 300) * 1.5, 16 - j, dim);
  }

  function hourglass(g, left, t) {
    g.rect(3, 13, 13, 2, 'q');
    g.rect(3, 33, 13, 2, 'q');
    for (let j = 0; j < 18; j += 1) {
      const half = Math.max(0, Math.round(Math.abs(8.5 - j) * 0.6));
      g.rect(9 - half - 1, 15 + j, half * 2 + 3, 1, 'X');
      const sand = j < 9 ? j / 9 > 1 - left : (17 - j) / 9 < 1 - left;
      g.rect(9 - half, 15 + j, half * 2 + 1, 1, sand ? 'r' : 'u');
    }
    if (left > 0) for (let j = 0; j < 7; j += 1) if ((j + Math.floor(t / 90)) % 2) g.px(9, 24 + j, 's');
  }

  const timerColour = (timer, c) => (timer.phase === 'break' ? GREEN : c[0]);
  const TIMER_WORD = { focus: 'FOCUS', break: 'BREAK', countdown: 'TIMER' };

  const timer = {
    name: 'TIMER',
    label: 'Timer',
    glow: (k) => (k.ctx.timer?.phase === 'break' ? GREEN : '#ffb04a'),
    press: (x, y, k) => (k.ctx.timer ? 'timer' : 'focus'),
    draw(g, c, k) {
      const { timer: on, focusMin = 25 } = k.ctx;
      if (!on) {
        g.text(27, 9, 'NO TIMER', c[2], 'c');
        g.text(27, 18, 'PRESS FOR', c[0], 'c');
        g.text(27, 26, `${focusMin} MINUTES`, c[1], 'c');
        return;
      }
      const left = clamp(on.left / on.total, 0, 1);
      const ink = timerColour(on, c);
      if (on.phase === 'break') cup(g, left, c[2], k.t);
      else if (on.phase === 'countdown') hourglass(g, left, k.t);
      else candle(g, left, k.t);
      const minutes = Math.floor(on.left / 60);
      const m = two(Math.min(99, minutes));
      g.seg(19, 9, m[0], ink);
      g.seg(28, 9, m[1], ink);
      if (on.paused || k.t % 1000 < 600) {
        g.rect(37, 12, 1, 2, ink);
        g.rect(37, 17, 1, 2, ink);
      }
      g.text(40, 16, two(on.left % 60), ink);
      g.text(20, 26, on.paused ? 'PAUSED' : TIMER_WORD[on.phase], c[2]);
      if (on.phase !== 'countdown') for (let i = 0; i < 4; i += 1) g.rect(20 + i * 7, 33, 5, 2, i < on.round ? ink : c[4]);
    },
    peek(g, region, c, k) {
      const on = k.ctx.timer;
      if (!on) return k.drawFace(region);
      const x = region.x + 4;
      const ink = timerColour(on, c);
      const [m, s] = [two(Math.min(99, on.left / 60)), two(on.left % 60)];
      g.seg(x, 5, m[0], ink);
      g.seg(x + 10, 5, m[1], ink);
      g.seg(x, 20, s[0], c[2]);
      g.seg(x + 10, 20, s[1], c[2]);
      g.rect(x, 35, 18, 2, c[4]);
      g.rect(x, 35, Math.round((18 * on.left) / on.total), 2, ink);
      return undefined;
    },
  };

  // ---- next: the class, exam or task that comes first, one page each ---------------------------------------------------
  const PAGE_MS = 6000;
  const PAGE_LOOK = { class: ['NEXT', 'z', 'X'], exam: ['EXAM', 'b', 'f'], task: ['DUE', 'q', 'Y'] };

  const next = {
    name: 'NEXT',
    label: 'Next up',
    glow: () => '#58b2ba',
    at: 0,
    turnAt: 0,
    since: 0,
    enter(k) { this.show(k, 0); },
    step(dt, k) {
      if (k.t > this.turnAt) this.turn(k);
    },
    turn(k) { this.show(k, this.at + 1); },
    show(k, at) {
      this.at = at;
      this.since = k.t;
      const page = this.page(k);
      this.turnAt = k.t + Math.max(PAGE_MS, page ? slideMs(page.title, this.room(page)) : 0);
    },
    /** What the detail (a room number) leaves for the title. */
    room({ detail }) {
      const short = fit(detail, 18);
      return short ? 44 - textWidth(short) : 46;
    },
    page(k) {
      const pages = k.ctx.pages || [];
      return pages.length ? pages[this.at % pages.length] : null;
    },
    press(x, y, k) {
      if ((k.ctx.pages || []).length > 1) this.turn(k);
      return 'page';
    },
    // page: { kind, when, title, detail, line, near: 0 to 1 }
    draw(g, c, k) {
      const page = this.page(k);
      if (!page) {
        g.text(27, 9, 'NOTHING', c[0], 'c');
        g.text(27, 17, 'COMING UP', c[0], 'c');
        g.grid(22, 27, '..rrrrrr..\n.rkkrkkkr.\nr.kk..kk.r\n..........\n..r....r..\n...rrrr...', { r: c[1], k: c[2] });
        return;
      }
      const [word, bar, ink] = PAGE_LOOK[page.kind];
      g.rect(0, 0, W, 11, bar);
      g.text(4, 3, word, ink);
      g.text(50, 3, fit(page.when, 28), 'W', 'r');
      const detail = fit(page.detail, 18);
      slide(g, page.title, 4, 15, this.room(page), c[0], k.t - this.since, k.still);
      if (detail) g.text(50, 15, detail, c[2], 'r');
      slide(g, page.line, 4, 24, 46, c[1], k.t - this.since, k.still);
      this.walker(g, c, clamp(page.near, 0.04, 1), k.t);
      const count = k.ctx.pages.length;
      if (count > 1) for (let i = 0; i < count; i += 1) g.px(50 - (count - 1 - i) * 3, 30, i === this.at % count ? c[1] : c[2]);
    },
    /** Someone walking along a line toward it. */
    walker(g, c, near, t) {
      g.rect(4, 34, 46, 3, c[4]);
      g.rect(4, 34, 46 * near, 3, 'Z');
      const x = Math.min(4 + 46 * near, 48);
      const step = Math.floor(t / 220) % 2;
      g.rect(x - 1, 28, 2, 2, c[1]);
      g.rect(x - 1, 30, 2, 2, c[0]);
      g.px(x - 1 - step, 32, c[1]);
      g.px(x + step, 32, c[1]);
    },
  };

  // ---- cards: the ones due, and the streak -----------------------------------------------------------------------------
  const cards = {
    name: 'CARDS',
    label: 'Cards',
    glow: (k) => (k.ctx.due ? '#ffd98a' : GREEN),
    press: (x, y, k) => (k.ctx.due ? 'review' : 'clear'),
    draw(g, c, k) {
      const { due = 0, streak = 0 } = k.ctx;
      if (!due) {
        g.text(27, 8, 'ALL DONE', GREEN, 'c');
        g.grid(19, 17, BIG_TICK, { G: GREEN });
        return;
      }
      // the top card turns over every few seconds
      const front = k.t % 6400 < 3400;
      for (let i = 2; i >= 0; i -= 1) {
        const turn = i ? 1 : Math.abs(Math.cos(clamp((k.t % 3200) / 420, 0, 1) * Math.PI));
        const w = Math.max(1, Math.round(17 * turn));
        const x = 6 + i * 2 + (17 - w) / 2;
        g.rect(x - 1, 7 + i * 2, w + 2, 24, 'k');
        let paper = 'S';
        if (!i) paper = front ? 'W' : 'Z';
        g.rect(x, 8 + i * 2, w, 22, paper);
        if (i || w < 13) continue;
        if (front) g.text(14.5, 16, '?', 'k', 'c');
        else g.grid(11, 17, '.....W\n....WW\nW..WW.\nWWWW..\n.WW...');
      }
      const shown = String(Math.min(99, due));
      [...shown].forEach((d, i) => g.seg(31 + i * 10, 8, d, c[0]));
      if (due > 99) g.text(51, 12, '+', c[0]);
      g.text(31, 23, 'READY', c[2]);
      if (!streak) return;
      flame(g, 33, 36, k.t);
      g.text(38, 31, `${streak}`, 'e');
    },
  };

  // ---- the ones that are only for fun ----------------------------------------------------------------------------------
  const fire = {
    name: 'FIRE',
    label: 'Fireplace',
    glow: (k) => ['#ff8a3c', '#ff9d4a', '#f57a34'][Math.floor(k.t / 130) % 3],
    sparks: [],
    press() {
      for (let i = 0; i < 9; i += 1) this.sparks.push({ x: rnd(18, 36), y: 26, v: rnd(12, 26), life: 1 });
      return 'fire';
    },
    step(dt) {
      const s = dt / 1000;
      if (Math.random() < s * 4) this.sparks.push({ x: rnd(16, 38), y: 24, v: rnd(9, 18), life: 1 });
      for (const p of this.sparks) {
        p.y -= p.v * s;
        p.x += Math.sin(p.y / 3) * s * 7;
        p.life -= s * 0.7;
      }
      this.sparks = this.sparks.filter((p) => p.life > 0 && p.y > 0);
    },
    draw(g, c, k) {
      g.rect(0, 0, W, H, '#1a0b08');
      for (let y = 0; y < H; y += 6) {
        for (let x = ((y / 6) % 2) * 5 - 5; x < W; x += 11) {
          g.rect(x, y, 10, 5, '#2a120c');
          g.hline(x, y, 10, '#33170f');
        }
      }
      g.ell(27, 34, 25, 24, '#3d1a0e');
      g.ell(27, 35, 20, 17, '#5a2410');
      const q = Math.floor(k.t / 90) * 0.09;
      const wave = (x, s) => Math.sin(x * 0.55 + q * 7 + s) * 0.5 + Math.sin(x * 0.23 - q * 5 + s * 2) * 0.35 + Math.sin(x * 1.3 + q * 11) * 0.15;
      for (const [colour, reach, height, seed] of [['#a8381f', 20, 27, 0], ['#d95a3e', 17, 22, 1.4], ['#f08a3a', 13, 17, 2.7], ['#ffc45c', 9, 12, 4], ['#fff0c0', 5, 6, 5.2]]) {
        for (let x = -reach; x <= reach; x += 1) {
          const n = Math.max(0, Math.round(height * (1 - (x / (reach + 1)) ** 2) * (0.72 + wave(x, seed) * 0.42)));
          g.rect(27 + x, 34 - n, 1, n, colour);
        }
      }
      for (const p of this.sparks) g.px(p.x, p.y, p.life > 0.5 ? 's' : 'x');
      g.line(9, 37, 44, 33, 'k', 5);
      g.line(10, 33, 45, 37, 'k', 5);
      g.line(9, 37, 44, 33, 'o', 3);
      g.line(10, 33, 45, 37, 'w', 3);
      g.hline(12, 32, 12, 'j');
      for (const x of [18, 25, 33]) g.rect(x, 35, 3, 1, k.t % 700 < 400 ? 'd' : 'c');
      g.rect(6, 39, 42, 1, 'q');
    },
  };

  const fish = {
    name: 'FISH',
    label: 'Fish tank',
    glow: () => '#58b2ba',
    shoal: [['d', 'e', 9], ['r', 's', 20], ['h', 'f', 14], ['X', 'W', 27]].map(([body, light, y], i) => ({ x: 10 + i * 12, y, home: y, vx: (i % 2 ? 1 : -1) * 7, body, light, full: 0 })),
    food: [],
    bubbles: [],
    press(x, y) {
      for (let i = 0; i < 4; i += 1) this.food.push({ x: x + rnd(-3, 3), y: Math.min(y, 20) + rnd(-2, 2) });
      return 'feed';
    },
    step(dt) {
      const s = dt / 1000;
      for (const p of this.food) p.y += 5 * s;
      for (const f of this.shoal) this.swim(f, s, dt);
      this.food = this.food.filter((p) => p.y < 35);
      if (Math.random() < s * 1.3) this.bubbles.push({ x: rnd(6, 48), y: 34 });
      for (const b of this.bubbles) b.y -= 9 * s;
      this.bubbles = this.bubbles.filter((b) => b.y > 0);
    },
    swim(f, s, dt) {
      const far = (p) => Math.hypot(p.x - f.x, p.y - f.y);
      const bite = this.food.filter((p) => p.y < 33).sort((a, b) => far(a) - far(b))[0];
      if (bite) {
        const d = far(bite) || 1;
        f.vx = mix(f.vx, ((bite.x - f.x) / d) * 22, 0.15);
        f.y += ((bite.y - f.y) / d) * 14 * s;
        if (d < 3) {
          bite.y = 99;
          f.full = 900;
        }
      } else {
        if (Math.abs(f.vx) > 9 || Math.abs(f.vx) < 4) f.vx = (Math.sign(f.vx) || 1) * mix(Math.abs(f.vx), 7, 0.1);
        f.y += (f.home - f.y) * s * 0.6;
      }
      f.full = Math.max(0, f.full - dt);
      f.x += f.vx * s;
      if (f.x < 4) f.vx = Math.abs(f.vx);
      if (f.x > 50) f.vx = -Math.abs(f.vx);
    },
    draw(g, c, k) {
      g.rect(0, 0, W, H, '#14384a');
      g.rect(0, 0, W, 12, '#1d5464');
      for (let x = 0; x < W; x += 2) g.px(x, 12, '#1d5464');
      g.hline(0, 1, W, '#3f8d97');
      g.rect(0, 35, W, 5, 'q');
      g.hline(0, 35, W, 'r');
      for (const [x, h, weed] of [[6, 14, 'G'], [9, 9, 'g'], [44, 17, 'g'], [47, 11, 'G']]) {
        for (let j = 0; j < h; j += 1) g.rect(x + Math.sin(j * 0.5 + k.t / 500) * 1.4, 34 - j, 2, 1, weed);
      }
      // a very small television on the bottom
      g.rr(24, 29, 11, 7, 2, 'c');
      g.rr(26, 31, 5, 4, 1, 'k');
      g.px(27, 32, 'y');
      g.px(29, 32, 'y');
      g.vline(27, 27, 2, 'a');
      g.vline(31, 27, 2, 'a');
      for (const p of this.food) g.px(p.x, p.y, 's');
      for (const b of this.bubbles) g.px(b.x + Math.sin(b.y / 3), b.y, 'X');
      for (const f of this.shoal) {
        const back = f.vx < 0 ? 1 : -1;
        const x = Math.round(f.x);
        const y = Math.round(f.y + Math.sin(k.t / 400 + f.home));
        g.ell(x, y, f.full ? 4 : 3, 2, f.body);
        g.hline(x - 1, y - 1, 3, f.light);
        g.rect(x + back * 4, y - 2, 1, 4, f.body);
        g.px(x + back * 5, y - 2, f.body);
        g.px(x + back * 5, y + 2, f.body);
        g.px(x - back * 2, y - 1, 'k');
      }
    },
  };

  const PADDLE = 5;
  const pong = {
    name: 'PONG',
    label: 'Pong',
    ball: { x: 27, y: 20, vx: 20, vy: 9 },
    left: 20,
    right: 20,
    score: [0, 0],
    you: null, // where your pointer is, or null while he plays himself
    enter() {
      this.score = [0, 0];
      this.ball = { x: 27, y: 20, vx: 20, vy: 9 };
    },
    hover(x, y) { this.you = y; },
    leave() { this.you = null; },
    press: () => 'play',
    step(dt, k) {
      const s = dt / 1000;
      const b = this.ball;
      b.x += b.vx * s;
      b.y += b.vy * s;
      if (b.y < 9 || b.y > 37) {
        b.vy *= -1;
        b.y = clamp(b.y, 9, 37);
      }
      const follow = (at, to, speed) => clamp(at + clamp(to - at, -speed * s, speed * s), 12, 34);
      this.left = follow(this.left, b.vx < 0 ? b.y : 23, 15);
      const aim = b.vx > 0 ? b.y : 23;
      this.right = follow(this.right, this.you ?? aim, this.you === null ? 15 : 80);
      const bounce = (paddle) => {
        const speed = Math.min(46, Math.hypot(b.vx, b.vy) * 1.06);
        const angle = ((b.y - paddle) / PADDLE) * 0.8;
        b.vy = Math.sin(angle) * speed;
        return Math.cos(angle) * speed;
      };
      if (b.vx < 0 && b.x < 6 && Math.abs(b.y - this.left) < 6) b.vx = bounce(this.left);
      else if (b.vx > 0 && b.x > 48 && Math.abs(b.y - this.right) < 6) b.vx = -bounce(this.right);
      if (b.x >= 0 && b.x <= W) return;
      const yours = b.x < 0;
      this.score[yours ? 1 : 0] += 1;
      if (this.you !== null) k.onPong?.(yours, [...this.score]);
      if (Math.max(...this.score) > 9) this.score = [0, 0];
      this.ball = { x: 27, y: 20, vx: yours ? 20 : -20, vy: rnd(-9, 9) };
    },
    draw(g, c) {
      g.rect(0, 7, W, 1, c[4]);
      for (let y = 10; y < H; y += 4) g.vline(27, y, 2, c[4]);
      g.text(18, 1, this.score[0], c[2], 'c');
      g.text(36, 1, this.score[1], c[0], 'c');
      g.rect(3, this.left - 4, 2, 9, c[0]);
      g.rect(49, this.right - 4, 2, 9, this.you === null ? c[0] : 'X');
      g.rect(this.ball.x - 1, this.ball.y - 1, 2, 2, c[1]);
    },
  };

  const CLEAR_BOX = { x: 44, y: 1, w: 9, h: 9 };
  const onClear = (x, y) => x >= CLEAR_BOX.x && x < CLEAR_BOX.x + CLEAR_BOX.w && y >= CLEAR_BOX.y && y < CLEAR_BOX.y + CLEAR_BOX.h;

  const draw = {
    name: 'DRAW ME',
    label: 'Draw on me',
    glow: (k) => k.colours()[2],
    ink: new Uint8Array(W * H),
    count: 0,
    last: null,
    paints: true, // the pointer draws on this channel instead of poking or carrying him
    onClear(x, y) { return this.count > 0 && onClear(x, y); },
    press(x, y) {
      if (this.onClear(x, y)) {
        this.wipe();
        this.last = null;
        return 'wipe';
      }
      this.last = [x, y];
      this.dot(x, y);
      return null;
    },
    drag(x, y) {
      if (!this.last) return;
      const [px, py] = this.last;
      const n = Math.max(Math.abs(x - px), Math.abs(y - py), 1);
      for (let i = 0; i <= n; i += 1) this.dot(px + ((x - px) * i) / n, py + ((y - py) * i) / n);
      this.last = [x, y];
    },
    up() {
      this.last = null;
      return this.count > 25 ? 'art' : null;
    },
    dot(x, y) {
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const px = Math.round(x) + i;
        const py = Math.round(y) + j;
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        if (!this.ink[py * W + px]) this.count += 1;
        this.ink[py * W + px] = 1;
      }
    },
    /** The drawing as text, one bit a pixel, and back. */
    pack() {
      let bytes = '';
      for (let i = 0; i < this.ink.length; i += 8) bytes += String.fromCharCode(this.ink.slice(i, i + 8).reduce((n, on, j) => n | (on << j), 0));
      return this.count ? root.btoa(bytes) : '';
    },

    unpack(text) {
      this.wipe();
      if (typeof text !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(text)) return;
      const bytes = root.atob(text);
      for (let i = 0; i < this.ink.length; i += 1) this.ink[i] = (bytes.charCodeAt(i >> 3) >> (i & 7)) & 1;
      this.count = this.ink.reduce((n, on) => n + on, 0);
    },

    wipe() {
      this.ink.fill(0);
      this.count = 0;
    },
    draw(g, c, k) {
      if (!this.count) {
        g.text(27, 14, 'DRAW ON', c[2], 'c');
        g.text(27, 22, 'MY FACE', c[k.t % 1200 < 600 ? 0 : 2], 'c');
      }
      this.ink.forEach((on, i) => on && g.px(i % W, Math.floor(i / W), c[0]));
      if (this.count) {
        g.rr(CLEAR_BOX.x, CLEAR_BOX.y, CLEAR_BOX.w, CLEAR_BOX.h, 2, c[3]);
        g.rect(CLEAR_BOX.x + 1, CLEAR_BOX.y + 1, CLEAR_BOX.w - 2, CLEAR_BOX.h - 2, c[4]);
        for (let i = 0; i < 5; i += 1) {
          g.px(CLEAR_BOX.x + 2 + i, CLEAR_BOX.y + 2 + i, c[1]);
          g.px(CLEAR_BOX.x + 6 - i, CLEAR_BOX.y + 2 + i, c[1]);
        }
      }
    },
  };

  const space = {
    name: 'SPACE',
    label: 'Space',
    glow: () => '#7a86c0',
    stars: Array.from({ length: 46 }, () => ({ a: rnd(0, 6.28), r: rnd(1, 34), v: rnd(4, 15) })),
    warp: 0,
    press() {
      this.warp = 1600;
      return 'warp';
    },
    step(dt) {
      this.warp = Math.max(0, this.warp - dt);
      for (const p of this.stars) {
        p.r += ((p.v * dt) / 1000) * (1 + p.r / 12) * (this.warp ? 5 : 1);
        if (p.r > 36) Object.assign(p, { r: 1, a: rnd(0, 6.28) });
      }
    },
    draw(g, c, k) {
      g.rect(0, 0, W, H, '#070a1c');
      for (const p of this.stars) {
        const dot = (r, colour) => g.px(27 + Math.cos(p.a) * r, 20 + Math.sin(p.a) * r, colour);
        if (this.warp) for (let i = 1; i < 6; i += 1) dot(Math.max(1, p.r - i), 'L');
        else if (p.r > 24) dot(p.r - 1.5, 'K');
        let shade = 'M';
        if (p.r > 20) shade = 'W';
        else if (p.r > 9) shade = 'K';
        dot(p.r, shade);
      }
      const y = 24 + Math.round(Math.sin(k.t / 600) * 2);
      g.grid(23, y, '...W...\n..WWW..\n..WZW..\n.dWWWd.\ndd.d.dd');
      g.rect(25, y + 5, 3, (this.warp ? 4 : 1) + (Math.floor(k.t / 80) % 3), 's');
    },
  };

  // ---- shown by himself, never on the dial by default ---------------------------------------------------------------------
  const LOGO = { w: 17, h: 13 };
  const CORNER_MS = 110; // both walls this close together is a corner
  const saver = {
    name: 'SAVER',
    label: 'Screensaver',
    glow: () => saver.colour,
    at: [5, 5],
    v: [11, 6.3],
    colour: '#ffc45c',
    wall: [-1e9, -1e9],
    enter(k) {
      // it starts on a path that finds a corner before long
      this.at = [0, 0];
      this.v = [11, 6.3];
      this.wall = [-1e9, -1e9];
      for (let i = 0; i < 700; i += 1) this.move(16, 0);
      this.v = this.v.map((v) => -v);
      this.wall = [-1e9, -1e9];
      this.since = k.t;
    },
    move(dt, now) {
      let bounced = false;
      const max = [W - LOGO.w, H - LOGO.h];
      for (const i of [0, 1]) {
        this.at[i] += (this.v[i] * dt) / 1000;
        if (this.at[i] >= 0 && this.at[i] <= max[i]) continue;
        this.v[i] *= -1;
        this.at[i] = clamp(this.at[i], 0, max[i]);
        this.wall[i] = now;
        bounced = true;
      }
      if (bounced) this.colour = pickOne(['#ffc45c', '#ff8470', '#7cf2b8', '#84d9ff', '#fff0c0']);
      return bounced && Math.abs(this.wall[0] - this.wall[1]) < CORNER_MS;
    },
    step(dt, k) {
      if (!this.move(dt, k.t)) return;
      this.wall = [-1e9, -1e9];
      k.onCorner?.();
    },
    press: () => 'wake',
    draw(g) {
      const [x, y] = this.at;
      g.rr(x, y, LOGO.w, LOGO.h, 3, this.colour);
      g.rect(x + 4, y + 3, 3, 4, 'u');
      g.rect(x + 10, y + 3, 3, 4, 'u');
      g.rect(x + 6, y + 9, 5, 1, 'u');
    },
  };

  const standby = {
    name: '',
    label: 'Please stand by',
    glow: () => '#d6d0c0',
    press: () => 'wake',
    draw(g, c, k) {
      ['#d9d3c4', '#e5c14c', '#58b2ba', '#4f9a63', '#c45384', '#c04f2e', '#43508a'].forEach((bar, i) => g.rect(i * 8 - 1, 0, 8, 27, bar));
      g.rect(0, 27, W, 13, 'k');
      g.text(27, 29, 'PLEASE', 'W', 'c');
      g.text(27, 35, 'STAND BY', k.t % 1000 < 600 ? 'W' : 'S', 'c');
    },
  };

  const CHANNELS = { kip: { name: 'KIP', label: 'Kip' }, timer, next, cards, fire, draw, fish, pong, space, saver, standby };

  /** The channel number and name in the corner of his glass after a change. */
  function drawLabel(g, c, kip) {
    const { name } = CHANNELS[kip.chan];
    if (!name) return;
    const i = kip.dial.indexOf(kip.chan);
    const s = i < 0 ? name : `${i + 1} ${name}`;
    g.rect(2, 2, textWidth(s) + 4, 9, c[3]);
    g.text(4, 4, s, c[1]);
  }

  /** A still of one channel on its own canvas, for the wardrobe. */
  function still(id, kip) {
    const c = canvas(W, H);
    const g = new G(c.getContext('2d'));
    g.rect(0, 0, W, H, kip.colours()[3]);
    CHANNELS[id].draw?.(g, kip.colours(), kip);
    return c;
  }

  const api = { CHANNELS, drawLabel, still, fit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipChannels = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/sprite.js */
// Kip himself, drawn live: a second-hand television with springy antennas, a tassel, a dial and one button.
// The box is 104 x 92 with his feet on y = 88. `drawScreen` paints his glass, `drawBody` the rest, `blitScreen`
// puts the glass in place (separately, so a dark room never dims it).
(function (root) {
  'use strict';
  const { PAL, G, canvas, outline, clamp, mix, rnd, still } = root.PolyKitKipPixel || require('./pixel.js');
  const { SHELLS, GLASS } = root.PolyKitKipLooks || require('./looks.js');
  const { pieceOf, outfit, eyeshade } = root.PolyKitKipWear || require('./wear.js');
  const { GLASS_W, GLASS_H, FACES, faceFor, drawFace } = root.PolyKitKipFaces || require('./faces.js');

  const W = 104;
  const H = 92;
  const FLOOR = 88;
  const BODY = Object.freeze({ x: 10, y: 26, w: 84, h: 57 });
  const SCREEN = Object.freeze({ x: 18, y: 34, w: GLASS_W, h: GLASS_H });
  const DIAL_AT = Object.freeze({ x: BODY.x + 74, y: BODY.y + 14 });
  const BUTTON_AT = Object.freeze({ x: BODY.x + 74, y: BODY.y + 26 });
  const ANTENNA_X = Object.freeze([BODY.x + 28, BODY.x + 56]);
  const ANTENNA_LEN = 9;
  const FACE_SWAP_MS = 150;
  const RIM_ROOM = 24; // around his box, for hats, antennas and legs

  // ---- the shell, drawn once per colour and side ---------------------------------------------------------------
  function woodGrain(g) {
    const { x, y, w } = BODY;
    for (const [dy, from, n] of [[4, 66, 12], [51, 14, 30], [52, 50, 22], [54, 20, 44]]) g.hline(x + from, y + dy, n, 'b');
    for (let i = 0; i < 6; i += 1) g.vline(x + w - 5 + (i % 2), y + 16 + i * 5, 4, 'b');
    g.vline(x + 3, y + 18, 20, 'c');
  }

  /** Clear plastic: his boards, coil and wires show through. */
  function insides(g) {
    const { x, y } = BODY;
    g.rect(x + 68, y + 32, 12, 15, 'g');
    for (const [dx, dy, w, h, c] of [[69, 34, 4, 3, 'D'], [75, 34, 3, 2, 'r'], [69, 39, 2, 5, 'r'], [73, 39, 6, 2, 'D'], [73, 43, 3, 2, 'x'], [77, 43, 2, 2, 's']]) g.rect(x + dx, y + dy, w, h, c);
    g.hline(x + 14, y + 53, 46, 'x');
    g.hline(x + 14, y + 54, 46, 's');
    for (let i = 0; i < 9; i += 1) g.vline(x + 20 + i * 4, y + 52, 4, 'q');
    g.vline(x + 3, y + 14, 26, 'x');
    g.hline(x + 24, y + 3, 40, 'x');
  }

  function paintShell(id, flip) {
    const { finish, ...shades } = SHELLS[id] || SHELLS.terracotta;
    const c = canvas(W, H);
    const g = new G(c.getContext('2d'), { ...PAL, ...shades });
    const { x, y } = BODY;
    // feet
    for (const fx of [x + 11, x + 57]) {
      g.rr(fx, y + 53, 16, 9, 2, 'a');
      g.hline(fx + 2, y + 57, 10, 'b');
      g.hline(fx + 1, y + 61, 14, 'k');
    }
    // case: shade, body, light
    g.rr(x, y, 84, 57, 13, 'b');
    g.rr(x, y, 84, 53, 13, 'c');
    g.rr(x, y, 81, 48, 13, 'd');
    for (let i = 0; i < 58; i += 1) g.px(x + 13 + i, y + (i % 2 ? 48 : 47), i % 2 ? 'd' : 'c');
    g.hline(x + 11, y + 1, 58, 'e');
    g.hline(x + 8, y + 2, 10, 'e');
    g.hline(x + 6, y + 3, 5, 'e');
    g.hline(x + 15, y, 34, 'f');
    g.vline(x + 1, y + 13, 22, 'e');
    g.vline(x + 2, y + 9, 9, 'e');
    if (finish === 'wood') woodGrain(g);
    if (finish === 'clear') insides(g);
    for (let i = 0; i < 5; i += 1) g.hline(x + 24 + i * 8, y + 3, 5, 'b');
    // the frame around his glass
    g.rr(x + 5, y + 5, 60, 46, 9, 'b');
    g.hline(x + 14, y + 50, 42, 'e');
    g.rr(x + 6, y + 6, 58, 44, 8, 'k');
    g.rr(x + 7, y + 7, 56, 42, 7, 'u');
    // the control strip
    if (finish !== 'clear') {
      g.rr(x + 67, y + 6, 14, 43, 5, 'c');
      g.rr(x + 67, y + 7, 14, 42, 5, 'b');
      g.rr(x + 68, y + 7, 13, 41, 4, 'c');
      for (const dy of [33, 37, 41]) {
        g.hline(x + 70, y + dy, 9, 'a');
        g.hline(x + 70, y + dy + 1, 9, 'd');
      }
    }
    g.circ(DIAL_AT.x, DIAL_AT.y + 1, 6, 'a');
    g.circ(DIAL_AT.x, DIAL_AT.y, 5, 'q');
    g.circ(DIAL_AT.x, DIAL_AT.y, 4, 'r');
    g.hline(DIAL_AT.x - 2, DIAL_AT.y - 3, 4, 's');
    g.vline(DIAL_AT.x - 3, DIAL_AT.y - 2, 3, 's');
    g.circ(BUTTON_AT.x, BUTTON_AT.y, 2, 'a');
    g.circ(BUTTON_AT.x, BUTTON_AT.y, 1, 'Z');
    g.px(BUTTON_AT.x - 1, BUTTON_AT.y - 1, 'X');
    if (finish === 'gold') for (const [sx, sy] of [[10, 6], [2, 40], [74, 51], [44, 54]]) {
      g.hline(x + sx - 1, y + sy, 3, 'f');
      g.vline(x + sx, y + sy - 1, 3, 'f');
    }
    outline(g, W, H, 'k');
    if (!flip) return c;
    const out = canvas(W, H);
    const o = out.getContext('2d');
    o.translate(W, 0);
    o.scale(-1, 1);
    o.drawImage(c, 0, 0);
    return out;
  }

  const shells = new Map();
  function shell(id, flip) {
    const key = `${id}|${Boolean(flip)}`;
    if (!shells.has(key)) shells.set(key, paintShell(id, flip));
    return shells.get(key);
  }

  /** Where an antenna bends and ends when it leans by `a`. Mirrored for the right one (side 1). */
  function antennaPoints(i, a) {
    const s = i ? 1 : -1;
    const x = ANTENNA_X[i];
    const y = BODY.y + 1;
    const mx = x + s * Math.sin(a * 0.75) * ANTENNA_LEN;
    const my = y - Math.cos(a * 0.75) * ANTENNA_LEN;
    return { x, y, mx, my, tx: mx + s * Math.sin(a * 1.25) * ANTENNA_LEN, ty: my - Math.cos(a * 1.25) * ANTENNA_LEN };
  }

  class Kip {
    /** channels: the PolyKitKipChannels module (what his glass can show). */
    constructor({ channels }) {
      this.channels = channels;
      this.glassCanvas = canvas(GLASS_W, GLASS_H);
      this.glassG = new G(this.glassCanvas.getContext('2d'));
      this.t = 0;
      this.ctx = {};
      this.dress({});
      this.chan = 'kip';
      this.dial = ['kip'];
      this.noise = 0;
      this.label = 0;
      this.base = 'calm';
      this.expr = 'calm';
      this.shown = 'calm';
      this.swap = 0;
      this.until = 0;
      this.look = [0, 0];
      this.lookTo = [0, 0];
      this.blinkAt = 2000;
      this.blink = 0;
      this.ant = [{ a: 0.3, v: 0 }, { a: 0.3, v: 0 }];
      this.tas = { a: 0, v: 0 };
      this.talking = false;
      this.bop = false;
      this.peek = null; // { side, w }: only w pixels of his glass show, tucked at that side
      this.spinUntil = 0;
      this.lit = false; // the keyboard is on him: a thin light runs around him
      this.shade = false; // his eyeshade, for a focus session before he owns headphones
      this.still = still();
    }

    /** custom: a saved look, { shell, phosphorTheme, accessories }. */
    dress({ shell: body = 'terracotta', phosphorTheme = 'amber', accessories = {} }) {
      this.shell = SHELLS[body] ? body : 'terracotta';
      this.glass = GLASS[phosphorTheme] ? phosphorTheme : 'amber';
      this.wear = outfit(accessories);
    }

    // ---- feelings ----
    turn(name) {
      if (name === this.expr) return;
      this.expr = name;
      this.swap = FACE_SWAP_MS;
    }

    /** A face for a moment, then back to his mood. */
    feel(name, ms = 2200) {
      this.turn(faceFor(name));
      this.until = this.t + ms;
    }

    /** The face he keeps when nothing else is going on. */
    mood(name) {
      this.base = faceFor(name);
      if (this.t > this.until) this.turn(this.base);
    }

    twang(i, v) { this.ant[i].v += v; }

    shake(vx, vy = 0) {
      this.ant[0].v += vx - vy * 0.5;
      this.ant[1].v += -vx - vy * 0.5;
      this.tas.v += vx;
    }

    /** Changes the channel. `quiet` leaves the channel name off his glass. */
    tune(id, quiet = false) {
      if (id === this.chan || !this.channels.CHANNELS[id]) return;
      this.chan = id;
      this.noise = this.still ? 0 : 260;
      this.label = quiet ? 0 : 1300;
      this.channels.CHANNELS[id].enter?.(this);
    }

    update(dt) {
      this.t += dt;
      this.still = still();
      const s = dt / 1000;
      if (this.until && this.t > this.until) {
        this.until = 0;
        this.turn(this.base);
      }
      if (this.swap > 0) {
        this.swap -= dt;
        if (this.swap < FACE_SWAP_MS / 2) this.shown = this.expr;
      }
      this.noise = Math.max(0, this.noise - dt);
      this.label = Math.max(0, this.label - dt);
      if (this.t > this.blinkAt) {
        this.blink = 130;
        this.blinkAt = this.t + (Math.random() < 0.2 ? 260 : rnd(2200, 5600));
      }
      this.blink = Math.max(0, this.blink - dt);
      for (const i of [0, 1]) this.look[i] = mix(this.look[i], this.lookTo[i], 1 - Math.exp(-dt / 90));
      this.springs(s);
      this.channels.CHANNELS[this.chan].step?.(dt, this);
    }

    springs(s) {
      const ears = FACES[this.expr].ears;
      const hum = this.bop ? Math.sin(this.t / 260) * 0.12 : Math.sin(this.t / 900) * 0.03;
      this.ant.forEach((n, i) => {
        if (n.held) return;
        const rest = Math.max(ears[i], this.wear.head ? 0.62 : -1); // a hat pushes them apart
        const goal = rest + (i ? -hum : hum) + (this.talking ? Math.sin(this.t / 70 + i) * 0.05 : 0);
        if (this.still) {
          n.a = rest;
          return;
        }
        n.v += ((goal - n.a) * 210 - n.v * 9) * s;
        n.a = clamp(n.a + n.v * s, -0.9, 1.9);
      });
      if (this.still) return;
      this.tas.v += (-this.tas.a * 60 - this.tas.v * 2.6) * s;
      this.tas.a = clamp(this.tas.a + this.tas.v * s, -1.1, 1.1);
    }

    // ---- his glass ----
    colours() { return GLASS[this.glass]; }

    faceView() {
      let open = 1;
      if (this.swap > 0) open = this.swap > FACE_SWAP_MS / 2 ? 0.2 : 0.5;
      else if (this.blink > 0 && this.blink < 100) open = 0.2;
      return { name: this.shown, colours: this.colours(), look: this.look, open, talking: this.talking, t: this.t, glasses: pieceOf(this.wear.face), still: this.still };
    }

    drawFace(region) { drawFace(this.glassG, this.faceView(), region); }

    drawScreen() {
      const g = this.glassG;
      const { x } = g;
      const c = this.colours();
      const channel = this.channels.CHANNELS[this.chan];
      const w = this.peek ? Math.round(this.peek.w) : GLASS_W;
      const region = { x: this.peek && this.peek.side < 0 ? GLASS_W - w : 0, w };
      x.setTransform(1, 0, 0, 1, 0, 0);
      g.rect(0, 0, GLASS_W, GLASS_H, c[3]);
      if (this.noise > 0) this.static(g, c);
      else if (this.peek && w < 44 && channel.peek) channel.peek(g, region, c, this);
      else if (!channel.draw) this.drawFace(region);
      else {
        // a sliver shows the middle of the picture
        if (this.peek) x.setTransform(1, 0, 0, 1, Math.round(region.x + w / 2 - GLASS_W / 2), 0);
        channel.draw(g, c, this);
        x.setTransform(1, 0, 0, 1, 0, 0);
      }
      if (this.label > 0 && !this.peek) this.channels.drawLabel(g, c, this);
      this.finishGlass(g);
    }

    static(g, c) {
      for (let j = 0; j < GLASS_H; j += 1) {
        for (let i = 0; i < GLASS_W; i += 2) {
          const q = Math.random();
          let shade = c[1];
          if (q < 0.4) shade = c[3];
          else if (q < 0.7) shade = c[4];
          else if (q < 0.92) shade = c[2];
          g.rect(i, j, 2, 1, shade);
        }
      }
    }

    /** Scan lines, one slow band of light and the round corners. */
    finishGlass(g) {
      const { x } = g;
      x.fillStyle = 'rgba(0,0,0,.16)';
      for (let j = 2; j < GLASS_H; j += 3) x.fillRect(0, j, GLASS_W, 1);
      if (!this.still) {
        x.fillStyle = 'rgba(255,240,210,.045)';
        x.fillRect(0, ((this.t / 45) % 60) - 10, GLASS_W, 7);
      }
      [6, 4, 3, 2, 1, 1].forEach((n, j) => {
        for (const y of [j, GLASS_H - 1 - j]) {
          x.clearRect(0, y, n - 1, 1);
          x.clearRect(GLASS_W - n + 1, y, n - 1, 1);
        }
      });
    }

    /** The light his glass throws on the room. */
    glow() {
      const { glow } = this.channels.CHANNELS[this.chan];
      return glow ? glow(this) : this.colours()[0];
    }

    // ---- his body ----
    /**
     * o: { flip (controls on the left), legs: 'walk' | 'hang' | 'kick', arms: 'up' | 'hang' | 'wave', dir, side (the hand that waves) }. Returns the y his
     * glass goes on (legs lift him).
     */
    drawBody(g, ox, oy, o = {}) {
      if (this.lit) this.drawRim(g, ox, oy, o);
      return this.drawParts(g, ox, oy, o);
    }

    /** One pixel of light all around him, whatever he wears and however he stands. */
    drawRim(g, ox, oy, o) {
      this.rim ??= canvas(W + RIM_ROOM * 2, H + RIM_ROOM * 2);
      const x = this.rim.getContext('2d');
      x.globalCompositeOperation = 'source-over';
      x.clearRect(0, 0, this.rim.width, this.rim.height);
      this.drawParts(new G(x), RIM_ROOM, RIM_ROOM, o);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = PAL.s;
      x.fillRect(0, 0, this.rim.width, this.rim.height);
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.img(this.rim, ox - RIM_ROOM + dx, oy - RIM_ROOM + dy);
    }

    drawParts(g, ox, oy, o) {
      const by = oy - (o.legs ? 12 : 0);
      if (o.legs) this.drawLegs(g, ox, oy, by, o);
      this.ant.forEach((n, i) => n.a <= 1 && this.drawAntenna(g, ox, by, i));
      this.drawArms(g, ox, by, o);
      g.img(shell(this.shell, o.flip), ox, by);
      this.ant.forEach((n, i) => n.a > 1 && this.drawAntenna(g, ox, by, i)); // drooping, they hang in front
      this.drawDial(g, ox + (o.flip ? W - 1 - DIAL_AT.x : DIAL_AT.x), by + DIAL_AT.y);
      if (this.wear.ears) pieceOf(this.wear.ears)?.draw(g, ox + W / 2, by + BODY.y, this);
      else this.drawTassel(g, ox, by, o.flip);
      if (this.wear.head) pieceOf(this.wear.head)?.draw(g, ox + W / 2, by + BODY.y, this);
      else if (this.shade) eyeshade(g, ox + W / 2, by + BODY.y);
      return by;
    }

    blitScreen(g, ox, by, flip) {
      const x = ox + (flip ? W - SCREEN.x - SCREEN.w : SCREEN.x);
      g.img(this.glassCanvas, x, by + SCREEN.y);
      g.alpha(0.28, () => {
        g.hline(x + 5, by + SCREEN.y + 2, 7, 'W');
        g.vline(x + 2, by + SCREEN.y + 5, 5, 'W');
        g.px(x + 3, by + SCREEN.y + 3, 'W');
      });
    }

    drawDial(g, x, y) {
      const n = Math.max(1, this.dial.length - 1);
      const angle = -2.2 + (Math.max(0, this.dial.indexOf(this.chan)) * 4.4) / n;
      g.line(x, y, x + Math.sin(angle) * 3.4, y - Math.cos(angle) * 3.4, 'p');
    }

    drawAntenna(g, ox, by, i) {
      const p = antennaPoints(i, this.ant[i].a);
      const [x, y, mx, my, tx, ty] = [ox + p.x, by + p.y, ox + p.mx, by + p.my, ox + p.tx, by + p.ty];
      g.line(x, y, mx, my, 'k', 4);
      g.line(mx, my, tx, ty, 'k', 4);
      g.circ(tx, ty, 4, 'k');
      g.line(x, y, mx, my, 'a', 2);
      g.line(mx, my, tx, ty, 'a', 2);
      g.circ(tx, ty, 3, 'q');
      g.circ(tx, ty - 0.5, 2, 'r');
      g.rect(Math.round(tx) - 1, Math.round(ty) - 2, 2, 1, 'Y');
    }

    drawTassel(g, ox, by, flip) {
      const s = flip ? -1 : 1;
      const x = ox + (flip ? W - 1 - (BODY.x + 5) : BODY.x + 5);
      const y = by + BODY.y + 5;
      const swing = Math.sin(this.tas.a - s * 0.12);
      const kx = x - s * 4 + swing * 6;
      const ky = y + 9;
      g.line(x, y, kx, ky, 'k', 3);
      g.line(x, y, kx, ky, 'r');
      for (let j = 0; j < 11; j += 1) {
        const at = Math.round(kx + (swing * 9 * j) / 11);
        g.rect(at - 3, ky + j, 7, 1, 'k');
        if (!j || j === 10) continue;
        g.rect(at - 2, ky + j, 5, 1, j < 3 ? 'q' : 'r');
        g.px(at - 1, ky + j, 's');
        g.px(at + 1, ky + j, 'q');
      }
      g.circ(x, y, 3, 'k');
      g.circ(x, y, 2, 'r');
      g.px(x - 1, y - 1, 'Y');
    }

    drawLegs(g, ox, oy, by, { legs, dir = 1 }) {
      for (const i of [0, 1]) {
        const phase = legs === 'hang' ? 0 : this.t / (legs === 'kick' ? 120 : 95) + i * Math.PI;
        const x = ox + 32 + i * 40;
        const sway = legs === 'hang' ? Math.sin(this.t / 260 + i) * 3 : Math.round(Math.sin(phase) * 6);
        const y = oy + FLOOR - 3 - (legs === 'hang' ? 0 : Math.max(0, Math.cos(phase)) * 4);
        const toe = x + sway + (dir < 0 ? -1 : 1);
        g.line(x, by + BODY.y + 58, x + sway, y, 'k', 4);
        g.line(x, by + BODY.y + 58, x + sway, y, 'a', 2);
        g.rr(toe - 4, y - 1, 10, 5, 2, 'k');
        g.rr(toe - 3, y, 8, 3, 1, 'r');
        g.hline(toe - 2, y, 5, 's');
      }
    }

    drawArms(g, ox, by, { arms, side: waves = 1 }) {
      if (!arms) return;
      const y = by + BODY.y + 34;
      const hand = (side, dx, dy) => {
        const x = ox + (side > 0 ? BODY.x + BODY.w - 1 : BODY.x);
        g.line(x, y, x + side * dx, y + dy, 'k', 4);
        g.line(x, y, x + side * dx, y + dy, 'a', 2);
        g.circ(x + side * dx, y + dy, 4, 'k');
        g.circ(x + side * dx, y + dy, 3, 'r');
        g.rect(x + side * dx - 2, y + dy - 2, 2, 1, 'Y');
      };
      if (arms === 'wave') return hand(waves, 7, -11 + Math.sin(this.t / 110) * 4);
      for (const [i, side] of [[0, -1], [1, 1]]) hand(side, arms === 'up' ? 7 : 6, arms === 'up' ? -12 : 12 + Math.sin(this.t / 200 + i) * 2);
      return undefined;
    }

    /** Which part of him is at x, y (his own pixels), or null. */
    hit(x, y, flip = false) {
      const fx = flip ? W - 1 - x : x;
      for (const i of [0, 1]) {
        const p = antennaPoints(i, this.ant[i].a);
        const onRod = Math.abs(x - (p.x + p.tx) / 2) < 5 && y > p.ty && y < BODY.y;
        if (Math.hypot(x - p.tx, y - p.ty) < 7 || onRod) return { part: 'antenna', i };
      }
      const sx = flip ? x - (W - SCREEN.x - SCREEN.w) : x - SCREEN.x;
      if (sx >= 0 && sx < SCREEN.w && y >= SCREEN.y && y < SCREEN.y + SCREEN.h) return { part: 'screen', sx, sy: y - SCREEN.y };
      if (Math.hypot(fx - DIAL_AT.x, y - DIAL_AT.y) < 8) return { part: 'dial' };
      if (Math.hypot(fx - BUTTON_AT.x, y - BUTTON_AT.y) < 4.5) return { part: 'button' };
      if (fx > 2 && fx < BODY.x + 4 && y > BODY.y + 4 && y < BODY.y + 32) return { part: 'tassel' };
      const onBody = x >= BODY.x && x < BODY.x + BODY.w && y >= BODY.y && y < BODY.y + BODY.h + 5;
      return onBody ? { part: 'body' } : null;
    }

    /** How far an antenna leans when its tip is pulled to x, y. */
    leanTo(i, x, y) { return clamp(Math.atan2((x - ANTENNA_X[i]) * (i ? 1 : -1), BODY.y - y), -0.8, 1.8); }
  }

  const api = { Kip, W, H, FLOOR, BODY, SCREEN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipSprite = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/art.js */
// Loads Kip's pixel art (assets/kip-pixel, built from scripts/kip-art) once per window and keeps it.
(function (root) {
  'use strict';
  const { canvas } = root.PolyKitKipPixel || require('./pixel.js');

  const DIR = PK_ASSETS + '/kip-pixel/';
  const frames = (name, n) => Array.from({ length: n }, (_, i) => `${name}_${i}`);
  const THINGS = [
    'bars', 'clock', 'duck', 'keys', 'lamp_on', 'lamp_off', 'mug', 'mug_gold', 'note_a', 'note_b', 'onair_on', 'onair_off', 'polaroids', 'shelf', 'tape', 'trophy',
    'kit_blink', ...frames('kit_sit', 4), ...frames('kit_nap', 2), ...frames('plant', 4), ...frames('reel', 3),
  ];
  const VIEWS = ['day', 'sunset', 'night', 'rain', 'meteor', 'skyline', 'snow', 'aurora'].map((v) => `view_${v}`);
  const SKIES = VIEWS.map((v) => v.replace('view', 'sky'));
  const ROOMS = {
    studio: ['room_studio'],
    train: ['room_train', 'train_hills', 'train_trees', 'roof_city', 'roof_lights', ...SKIES],
    roof: ['room_roof', 'roof_city', 'roof_lights', ...SKIES],
    sub: ['room_sub', 'sub_sea', 'roof_city', 'roof_lights'],
    orbit: ['room_orbit', 'orbit_earth'],
  };
  const HOVER = '#ffe9b0';

  const images = {}; // name -> image, filled as they load
  const loading = new Map();
  const rims = new Map();
  const tints = new Map();

  function load(name) {
    if (!loading.has(name)) {
      loading.set(name, new Promise((done) => {
        const img = new root.Image();
        img.onload = () => {
          images[name] = img;
          done(img);
        };
        img.onerror = () => {
          console.error(`[kip] ${name}.png did not load`);
          done(null);
        };
        img.src = `${DIR}${name}.png`;
      }));
    }
    return loading.get(name);
  }

  const loadThings = () => Promise.all([...THINGS, ...VIEWS].map(load));
  const loadRoom = (id) => Promise.all((ROOMS[id] || ROOMS.studio).map(load));

  /** A one pixel rim around a thing, for when the pointer is on it. Drawn at x - 1, y - 1. */
  function rim(name) {
    const img = images[name];
    if (!img) return null;
    if (!rims.has(name)) {
      const [w, h] = [img.naturalWidth, img.naturalHeight];
      const flat = canvas(w, h);
      const f = flat.getContext('2d');
      f.drawImage(img, 0, 0);
      f.globalCompositeOperation = 'source-in';
      f.fillStyle = HOVER;
      f.fillRect(0, 0, w, h);
      const out = canvas(w + 2, h + 2);
      const o = out.getContext('2d');
      for (const [x, y] of [[0, 1], [2, 1], [1, 0], [1, 2]]) o.drawImage(flat, x, y);
      rims.set(name, out);
    }
    return rims.get(name);
  }

  /** An image washed in a colour: tint is [colour, how much, 0 to 1], or null for the image as it is. */
  function tinted(name, tint) {
    const img = images[name];
    if (!img || !tint) return img;
    const key = `${name}:${tint}`;
    if (!tints.has(key)) {
      const out = canvas(img.naturalWidth, img.naturalHeight);
      const x = out.getContext('2d');
      x.drawImage(img, 0, 0);
      x.globalCompositeOperation = 'source-atop';
      x.globalAlpha = tint[1];
      x.fillStyle = tint[0];
      x.fillRect(0, 0, out.width, out.height);
      tints.set(key, out);
    }
    return tints.get(key);
  }

  const api = { tinted, images, load, loadThings, loadRoom, rim, ROOMS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipArt = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/bubble.js */
// What Kip says: a pixel frame drawn on his grid with real, readable text inside. Letters arrive one at a time while
// his mouth moves. Shapes: say, shout (spiky), think (a cloud), heads (a titled card) and icon (one small picture).
(function (root) {
  'use strict';
  const { G, ICON, canvas, clamp, still } = root.PolyKitKipPixel || require('./pixel.js');

  const EDGE = 10; // room around the frame for spikes and tails, in art pixels
  const INK = 'k';
  const PAPER = { say: ['#fff6e0', '#e9d9b8'], shout: ['#ffe7a8', '#f2c25c'] };
  const TONES = { class: 'z', exam: 'b', due: 'q', cards: 'z', timer: 'q', addon: 'L' };

  const LONGEST_MS = 10000;

  /** How long a line stays once it is all there. */
  const readingMs = (text, hasButtons) => Math.min(LONGEST_MS, Math.max(hasButtons ? 9000 : 3200, 1800 + text.length * 58));

  /** The pause after a letter: he breathes at the end of a sentence. */
  function pauseAfter(ch, last) {
    if (/[.!?]/.test(ch) && !last) return 260;
    return ch === ',' ? 130 : 24;
  }

  function drawTail(g, o, w, h, grow, colour) {
    const reach = o.icon ? 3 : 5;
    const at = clamp(Math.round(o.tailAt * w), 9, Math.max(9, w - 14));
    const side = o.icon ? h >> 1 : clamp(h - 11, 6, h);
    for (let i = grow ? 0 : -3; i < reach + (grow ? 3 : 1); i += 1) {
      const half = (i < 0 ? reach : reach - Math.floor(i * 0.62)) - (grow ? 0 : 1);
      if (half < 0) continue;
      const lean = Math.max(0, Math.floor(i * 0.5));
      if (o.tail === 'down') g.rect(EDGE + at - half + lean, EDGE + h - 1 + i, half * 2 + 1, 1, colour);
      if (o.tail === 'up') g.rect(EDGE + at - half + lean, EDGE - i, half * 2 + 1, 1, colour);
      if (o.tail === 'left') g.rect(EDGE - i, EDGE + side - half + lean, 1, half * 2 + 1, colour);
      if (o.tail === 'right') g.rect(EDGE + w - 1 + i, EDGE + side - half + lean, 1, half * 2 + 1, colour);
    }
  }

  function drawThink(g, o, w, h) {
    const cloud = (grow, c) => {
      for (let i = 0; i <= w; i += 7) {
        g.circ(EDGE + clamp(i, 3, w - 4), EDGE + 3, 4 + grow, c);
        g.circ(EDGE + clamp(i + 3, 3, w - 4), EDGE + h - 4, 4 + grow, c);
      }
      for (let j = 3; j < h - 3; j += 6) for (const x of [3, w - 4]) g.circ(EDGE + x, EDGE + j, 4 + grow, c);
      g.rect(EDGE + 3, EDGE + 3, w - 6, h - 6, c);
    };
    cloud(1, INK);
    cloud(0, PAPER.say[0]);
    const at = clamp(Math.round(o.tailAt * w), 9, w - 14);
    const dots = {
      left: [[-4, h - 6], [-7, h]], right: [[w + 4, h - 6], [w + 7, h]], down: [[at, h + 3], [at + 4, h + 7]], up: [[at, -3], [at + 4, -7]],
    }[o.tail];
    g.circ(EDGE + dots[0][0], EDGE + dots[0][1], 2, INK);
    g.circ(EDGE + dots[0][0], EDGE + dots[0][1], 1, PAPER.say[0]);
    g.rect(EDGE + dots[1][0] - 1, EDGE + dots[1][1] - 1, 3, 3, INK);
    g.px(EDGE + dots[1][0], EDGE + dots[1][1], PAPER.say[0]);
  }

  function drawShout(g, o, w, h) {
    const zig = (i) => { const q = i % 8; return Math.round((q < 4 ? q : 8 - q) * 0.9); };
    const spikes = (grow, c) => {
      for (let i = -grow; i < w + grow; i += 1) {
        const top = zig(i + 8);
        g.rect(EDGE + i, EDGE - 2 + top - grow, 1, h + 4 - top - zig(i + 11) + grow * 2, c);
      }
      for (let j = 3; j < h - 3; j += 1) {
        const left = zig(j + 6);
        g.rect(EDGE - 3 + left - grow, EDGE + j, w + 6 - left - zig(j + 3) + grow * 2, 1, c);
      }
    };
    spikes(1, INK);
    drawTail(g, o, w, h, true, INK);
    spikes(0, PAPER.shout[0]);
    drawTail(g, o, w, h, false, PAPER.shout[0]);
  }

  function drawSay(g, o, w, h, headBottom) {
    const [paper, shade] = PAPER.say;
    g.rr(EDGE, EDGE, w, h, 4, INK);
    drawTail(g, o, w, h, true, INK);
    g.rr(EDGE + 1, EDGE + 1, w - 2, h - 2, 3, paper);
    g.rect(EDGE + 3, EDGE + h - 3, w - 6, 2, shade);
    if (headBottom) {
      g.rr(EDGE + 1, EDGE + 1, w - 2, headBottom + 3, 3, TONES[o.tone] || TONES.timer);
      g.rect(EDGE + 1, EDGE + headBottom, w - 2, 4, paper);
      g.rect(EDGE + 1, EDGE + headBottom - 1, w - 2, 1, INK);
    }
    drawTail(g, o, w, h, false, paper);
  }

  class Bubble {
    /** host: the box it is placed in. live: an aria-live element. sound: sound.js. */
    constructor({ host, live, sound }) {
      this.live = live;
      this.sound = sound;
      this.timers = new Set();
      this.el = root.document.createElement('div');
      this.el.className = 'kip-bubble';
      this.el.hidden = true;
      this.frame = canvas(1, 1);
      this.body = root.document.createElement('div');
      this.body.className = 'kip-bubble-body';
      this.el.append(this.frame, this.body);
      host.append(this.el);
      this.open = false;
      this.onHide = null;
      // the frame always fits the words, also when their font arrives late
      this.fitter = new root.ResizeObserver(() => this.open && this.paint());
      this.fitter.observe(this.body);
      this.el.addEventListener('pointerenter', () => { this.held = true; });
      this.el.addEventListener('pointerleave', () => { this.held = false; });
      this.el.addEventListener('click', (e) => { if (!e.target.closest('button')) this.finish(); });
    }

    later(fn, ms) {
      const id = root.setTimeout(() => {
        this.timers.delete(id);
        fn();
      }, ms);
      this.timers.add(id);
    }

    clear() {
      for (const id of this.timers) root.clearTimeout(id);
      this.timers.clear();
      if (this.kip) this.kip.talking = false;
    }

    hide() {
      this.clear();
      if (!this.open) return;
      this.open = false;
      this.held = false;
      this.el.classList.add('is-leaving');
      this.later(() => {
        this.el.hidden = true;
        this.el.classList.remove('is-leaving');
      }, 130);
      this.onHide?.();
    }

    /**
     * o: { kind: 'say' | 'shout' | 'think' | 'heads', text, icon, title, tone, buttons: [[label, id]], onButton(id),
     *   stay: up until its X or a button is pressed, onDismiss(): one of them was pressed, quiet: all there at once, without a word aloud,
     *   tail: 'down' | 'up' | 'left' | 'right', tailAt: 0 to 1 or a function of its width, scale (CSS px per art px), maxWidth, maxHeight
     *   (smaller letters when it would be taller), ms, place(el, w, h) }
     */
    show(kip, o) {
      this.clear();
      this.kip = kip;
      this.o = o;
      this.open = true;
      this.done = false;
      this.letters = [];
      this.body.replaceChildren();
      this.body.style.maxWidth = `${Math.floor(o.maxWidth)}px`;
      this.el.hidden = false;
      this.el.classList.remove('is-leaving', 'is-new', 'is-shout');
      this.el.dataset.kind = o.icon ? 'icon' : o.kind;
      if (o.icon) this.fillIcon();
      else this.fillText();
      this.paint();
      if (o.quiet) return this.finish();
      void this.el.offsetWidth; // replays the entrance
      this.el.classList.add('is-new');
      if (o.kind === 'shout') this.el.classList.add('is-shout');
      if (o.icon) return this.later(() => this.hide(), o.ms || 1700);
      return this.type();
    }

    /** Whether he is still telling it. News that stays up is said once it is all there. */
    get speaking() { return this.open && !(this.o.stay && this.done); }

    dismiss() {
      this.hide();
      this.o.onDismiss?.();
    }

    fillIcon() {
      const rows = ICON[this.o.icon].split('\n');
      const c = canvas(Math.max(...rows.map((r) => r.length)), rows.length);
      new G(c.getContext('2d')).grid(0, 0, ICON[this.o.icon]);
      c.className = 'kip-bubble-icon';
      c.style.width = `${c.width * this.o.scale}px`;
      this.body.append(c);
    }

    fillText() {
      const { o } = this;
      const make = (tag, className, text) => {
        const el = root.document.createElement(tag);
        if (className) el.className = className;
        if (text) el.textContent = text;
        return el;
      };
      if (o.title) this.body.append(make('b', 'kip-bubble-title', o.title));
      const p = make('p');
      p.setAttribute('aria-hidden', 'true'); // the live region says it once, whole
      for (const part of o.text.split(/(\s+)/)) {
        if (!part.trim()) {
          p.append(part ? ' ' : '');
          continue;
        }
        const word = make('span', 'kip-word');
        for (const ch of part) {
          const letter = make('i', 'is-waiting', ch);
          word.append(letter);
          this.letters.push(letter);
        }
        p.append(word);
      }
      this.body.append(p);
      if (o.buttons?.length) {
        const row = make('div', 'kip-bubble-buttons');
        o.buttons.forEach(([label, id], i) => {
          const b = make('button', i ? '' : 'is-first', label);
          b.type = 'button';
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            this.dismiss();
            o.onButton?.(id);
          });
          row.append(b);
        });
        this.body.append(row);
      }
      if (o.stay) {
        const x = make('button', 'kip-bubble-close');
        x.type = 'button';
        x.title = 'Dismiss';
        x.setAttribute('aria-label', 'Dismiss');
        const c = canvas(5, 5);
        new G(c.getContext('2d')).grid(0, 0, ICON.close);
        x.append(c);
        x.addEventListener('click', (e) => {
          e.stopPropagation();
          this.dismiss();
        });
        this.body.append(x);
      }
      if (this.live && !o.quiet) this.live.textContent = `${o.title ? `${o.title}. ` : ''}${o.text}`;
    }

    type() {
      if (still()) return this.finish();
      const { kind } = this.o;
      let i = 0;
      this.kip.talking = kind !== 'think';
      const next = () => {
        const letter = this.letters[i];
        i += 1;
        if (!letter) return this.finish();
        letter.className = '';
        const wait = pauseAfter(letter.textContent, i >= this.letters.length);
        if (i % 3 === 1 && /\w/.test(letter.textContent)) this.sound?.blip(kind === 'shout');
        this.kip.talking = kind !== 'think' && wait < 200;
        return this.later(next, wait);
      };
      return this.later(next, 140);
    }

    /** Shows the whole line at once and starts the time it stays. A second call puts it away, unless it is to stay. */
    finish() {
      if (this.done && this.o.stay) return undefined;
      if (this.done || this.o.icon) return this.hide();
      this.clear();
      this.done = true;
      for (const letter of this.letters) letter.className = '';
      if (this.o.stay) return undefined;
      const leave = () => {
        // not while somebody is reading it or has a button focused
        if (this.held || this.el.contains(root.document.activeElement)) return this.later(leave, 900);
        return this.hide();
      };
      return this.later(leave, this.o.ms || readingMs(this.o.text, Boolean(this.o.buttons?.length)));
    }

    /** The place it is in has a new size: `spot` replaces where it goes and how wide it may be. */
    refit(spot) {
      Object.assign(this.o, spot);
      this.body.style.maxWidth = `${Math.floor(this.o.maxWidth)}px`;
      this.paint();
    }

    paint() {
      const { body, frame } = this;
      const k = this.o.scale;
      const extra = this.o.kind === 'think' || this.o.kind === 'shout' ? 1 : 0;
      body.style.padding = this.o.icon ? `${2 * k}px ${3 * k}px` : `${Math.max(8, 3 * k)}px ${Math.max(11, 5 * k)}px`;
      this.el.classList.remove('is-tight');
      if (this.o.maxHeight && body.offsetHeight > this.o.maxHeight) this.el.classList.add('is-tight');
      const w = Math.ceil(body.offsetWidth / k) + extra * 2;
      const h = Math.ceil(body.offsetHeight / k) + extra * 2;
      frame.width = w + EDGE * 2;
      frame.height = h + EDGE * 2;
      frame.style.width = `${frame.width * k}px`;
      frame.style.left = `${-(EDGE + extra) * k}px`;
      frame.style.top = `${-(EDGE + extra) * k}px`;
      const g = new G(frame.getContext('2d'));
      const tailAt = typeof this.o.tailAt === 'function' ? this.o.tailAt(body.offsetWidth) : this.o.tailAt ?? 0.5;
      const o = { ...this.o, tailAt };
      const title = body.querySelector('.kip-bubble-title');
      const headBottom = title ? Math.round((title.offsetTop + title.offsetHeight + 4) / k) : 0;
      if (o.kind === 'think') drawThink(g, o, w, h);
      else if (o.kind === 'shout') drawShout(g, o, w, h);
      else drawSay(g, o, w, h, headBottom);
      o.place(this.el, body.offsetWidth, body.offsetHeight);
    }

    dispose() {
      this.clear();
      this.fitter.disconnect();
      this.el.remove();
    }
  }

  const api = { Bubble, readingMs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipBubble = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/outside.js */
// What is outside Kip's window, in every place he can be: the view that was picked in the wardrobe (or the time of day)
// as it looks from the studio, a train, a rooftop, a submarine or orbit. room.js calls draw() behind its walls.
(function (root) {
  'use strict';
  const { rnd, pickOne } = root.PolyKitKipPixel || require('./pixel.js');
  const Art = root.PolyKitKipArt || require('./art.js');

  const LEFT = -40;
  const WIDE = 400;
  const WINDOW = Object.freeze({ x: 203, y: 43, w: 46, h: 44 });
  // The train's four windows and the submarine's two portholes, as cut in their PNGs.
  const PANES = [-58, 62, 182, 302].map((x) => ({ x, y: 14, w: 92, h: 76 }));
  const HOLES = [[62, 40, 38], [252, 40, 38]];
  const PORT = { x: 14, y: -2, w: 292, h: 92 };
  const EARTH = { x: 230, y: 190, r: 150 };
  const ROOF = { x: LEFT, y: -90, w: WIDE, h: 192 };
  // The part each place is seen through, the middle of it, where to press it (beside Kip), and how much light comes in:
  // [its own, what the day adds].
  const PLACES = Object.freeze({
    studio: { area: WINDOW, middle: [226, 65], press: { x: 197, y: 37, w: 58, h: 57 }, light: [0, 1], drops: 26 },
    train: { area: { ...PANES[0] }, middle: [228, 52], press: { x: 214, y: 14, w: 60, h: 76 }, light: [0.15, 0.5], drops: 40 },
    roof: { area: ROOF, middle: [238, 50], press: { x: 214, y: 14, w: 90, h: 80 }, light: [0.1, 0.75], drops: 230 },
    sub: { area: { x: LEFT, y: 0, w: WIDE, h: 80 }, middle: [252, 40], press: { x: 216, y: 4, w: 72, h: 72 }, light: [0.1, 0.25], drops: 90 },
    orbit: { area: PORT, middle: [230, 44], press: { x: 214, y: 0, w: 90, h: 88 }, light: [0.38, 0.15], drops: 0 },
  });
  const STUDIO_VIEW = { shooting_stars: 'meteor', skyline_lights: 'skyline' };
  const DAYLIGHT = { day: 1, snow: 0.7, sunset: 0.4, rain: 0.3 }; // how much of it a picked view lets in

  // What the hour does to the scenery: [colour, how much]. Painted for the evening (city) and for the night (the rest).
  const TINTS = {
    day: { hills: ['#8fcf9a', 0.55], trees: ['#2f7a55', 0.6], city: ['#a9cdd6', 0.55], lights: ['#4d7186', 1], sea: ['#4fb9c4', 0.3], earth: null },
    sunset: { hills: ['#a8465c', 0.5], trees: ['#33183b', 0.55], city: null, lights: null, sea: ['#f3a76a', 0.2], earth: ['#e0693f', 0.25] },
    night: { hills: null, trees: null, city: ['#172142', 0.62], lights: null, sea: ['#030b18', 0.55], earth: ['#050a1c', 0.72] },
    rain: { hills: ['#2c3f5c', 0.4], trees: ['#1a2740', 0.4], city: ['#33466a', 0.6], lights: null, sea: ['#123040', 0.35], earth: ['#2c3f5c', 0.35] },
    snow: { hills: ['#dfe9f2', 0.75], trees: ['#a9bccb', 0.4], city: ['#6f86a0', 0.55], lights: null, sea: ['#8ea3b5', 0.18], earth: ['#e9eef7', 0.45] },
    aurora: { hills: ['#1f5a58', 0.3], trees: null, city: ['#14283c', 0.66], lights: null, sea: ['#030b18', 0.5], earth: ['#050a1c', 0.72] },
  };
  TINTS.shooting_stars = TINTS.night;
  TINTS.skyline_lights = TINTS.night;
  const DARK = new Set(['night', 'shooting_stars', 'skyline_lights', 'aurora']);

  /** How light it is outside at `hour` (0 to 24, fractions welcome): 0 night to 1 day. */
  function daylight(hour) {
    if (hour < 6 || hour > 19) return 0;
    if (hour < 8) return (hour - 6) / 2;
    return hour > 17 ? (19 - hour) / 2 : 1;
  }

  /** The view for a time of day, when nobody picked one. */
  function viewAt(hour) {
    if (hour >= 8 && hour <= 17) return 'day';
    return (hour > 17 && hour < 19.5) || (hour > 5.5 && hour < 8) ? 'sunset' : 'night';
  }

  class Outside {
    /** room: for its g, t, place, view and `kip.still`. */
    constructor(room) {
      this.room = room;
      this.place = '';
      this.drops = [];
      this.shoal = Array.from({ length: 5 }, (_, i) => ({ x: rnd(0, 400), y: 14 + i * 11, v: rnd(6, 14) * (i % 2 ? 1 : -1), c: pickOne(['z', 'Z', 'L']) }));
    }

    /** A picked view, or 'auto' for the time of day: { view, day (how light it is, 0 to 1) }. */
    static at(scene, hour) {
      return scene === 'auto' ? { view: viewAt(hour), day: daylight(hour) } : { view: scene, day: DAYLIGHT[scene] || 0 };
    }

    /** How light the room itself is, 0 to 1. */
    light() {
      const [own, more] = PLACES[this.room.place].light;
      return own + more * this.room.day;
    }

    step(dt) {
      const s = dt / 1000;
      const { t, place, view } = this.room;
      const { area, drops } = PLACES[place];
      if (this.place !== place) {
        this.place = place;
        this.drops = Array.from({ length: drops }, () => ({ x: rnd(0, area.w), y: rnd(0, area.h), v: rnd(0.7, 1.3) }));
      }
      const snow = view === 'snow' || place === 'sub';
      const wind = place === 'train' ? 5 : 1; // the train runs into it
      for (const d of this.drops) {
        d.y += (snow ? 9 : 78) * d.v * s;
        d.x += (snow ? Math.sin(t / 600 + d.v * 9) * 5 - (wind - 1) * 9 : -14 * wind) * s;
        if (d.y > area.h || d.x < -4) Object.assign(d, { x: rnd(0, area.w * (wind > 1 ? 1.4 : 1.08)), y: d.x < -4 ? rnd(0, area.h) : 0 });
      }
      for (const f of this.shoal) f.x = (f.x + f.v * s + 400) % 400;
    }

    draw() {
      const { room } = this;
      this[room.place]();
      if (room.hover !== 'window') return;
      // its light comes up. The studio's wall is behind its window already; the other places draw theirs on top
      const { x, y, w, h } = room.place === 'studio' ? WINDOW : { x: LEFT, y: -90, w: WIDE, h: 300 };
      room.g.alpha(0.2, () => room.g.rect(x, y, w, h, 'Y'));
    }

    // ---- places ----
    studio() {
      const { g, view } = this.room;
      g.img(Art.images[`view_${STUDIO_VIEW[view] || view}`], WINDOW.x, WINDOW.y);
      g.x.save();
      g.x.beginPath();
      g.x.rect(WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h);
      g.x.clip();
      if (view === 'aurora') this.aurora(WINDOW.x, WINDOW.y + 2, WINDOW.w, 20);
      this.weather(WINDOW);
      if (view === 'skyline_lights') this.lateWork(WINDOW.x + 4, WINDOW.y + 26, 42, 12, 6);
      g.x.restore();
    }

    /** The carriage wall is drawn over it, with holes for the panes. */
    train() {
      const { view } = this.room;
      this.room.g.img(Art.images[`sky_${STUDIO_VIEW[view] || view}`], LEFT, view === 'sunset' ? -116 : -78);
      if (view === 'aurora') this.aurora(LEFT, 16, WIDE, 34);
      if (view === 'skyline_lights') {
        this.strip('roof_city', 26, 14, this.tint('city'));
        this.strip('roof_lights', 26, 14);
      } else this.strip('train_hills', 46, 14, this.tint('hills'));
      this.strip('train_trees', 28, 62, this.tint('trees'));
      for (const p of PANES) this.weather(p, p === PANES[1]);
    }

    roof() {
      const { g, t, kip, view } = this.room;
      g.img(Art.images[`sky_${STUDIO_VIEW[view] || view}`], ROOF.x, ROOF.y);
      if (view === 'aurora') this.aurora(ROOF.x, -70, ROOF.w, 140);
      if (!kip.still) { // somebody going home, high up
        const x = ((t / 60) % 520) - 100;
        g.rect(x, -52, 4, 1, 'W');
        g.px(x + 4, -52, Math.floor(t / 400) % 2 ? 'h' : 'D');
      }
      g.img(Art.tinted('roof_city', this.tint('city')), LEFT, 40);
      g.img(Art.tinted('roof_lights', this.tint('lights')), LEFT, 40);
      if (DARK.has(view)) this.lateWork(LEFT + 6, 72, WIDE - 12, 22, 16);
      this.weather(ROOF);
    }

    /** Under water a storm is only dimmer, but it does snow there: that is what the drifting specks are called. */
    sub() {
      const { g, t, view } = this.room;
      g.img(Art.tinted('sub_sea', this.tint('sea')), LEFT, 0);
      if (view === 'aurora') this.aurora(LEFT, 0, WIDE, 40);
      if (view === 'skyline_lights') { // a sunken town, and somebody is home
        g.img(Art.tinted('roof_city', ['#0b2f40', 0.86]), LEFT, 20);
        g.img(Art.tinted('roof_lights', ['#7cf2b8', 0.45]), LEFT, 20);
      }
      for (const f of this.shoal) {
        const x = LEFT + f.x;
        const back = f.v < 0 ? 1 : -1;
        const y = f.y + Math.sin(t / 700 + f.y) * 2;
        g.ell(x, y, 4, 2, f.c);
        g.rect(x + back * 5, y - 2, 1, 5, f.c);
        g.px(x - back * 2, y - 1, 'k');
      }
      if (view === 'snow') for (const d of this.drops) g.px(LEFT + d.x, d.y, d.v > 1 ? 'W' : 'X');
      if (view === 'shooting_stars') this.meteors({ x: 214, y: 6, w: 76, h: 60 }, '#a9e6e2'); // something that glows, in a hurry
      if (DARK.has(view)) for (let i = 0; i < 26; i += 1) if ((i * 3 + Math.floor(t / 600)) % 5 === 0) g.px(LEFT + ((i * 67) % WIDE), 12 + ((i * 23) % 58), i % 3 ? '#7cf2b8' : 'X');
      for (const [cx, cy, r] of HOLES) for (let i = 0; i < 5; i += 1) g.px(cx - 20 + i * 9 + Math.sin(t / 300 + i) * 2, cy + r - (((t / 40) + i * 17) % (r * 2)), 'X');
    }

    /** From up here the weather is on the Earth. */
    orbit() {
      const { g, t, view } = this.room;
      const { x, y, r } = EARTH;
      g.rect(PORT.x, PORT.y, PORT.w, PORT.h, '#05060f');
      for (let i = 0; i < 60; i += 1) if ((i * 7 + Math.floor(t / 600)) % 11) g.px(PORT.x + ((i * 53) % PORT.w), PORT.y + ((i * 29) % PORT.h), i % 5 ? 'L' : 'W');
      const [far, near] = { sunset: ['#d9694f', '#ffb072'], aurora: ['#2f8a63', '#7cf2b8'] }[view] || ['#4c8fd0', '#8fd0f0'];
      const air = DARK.has(view) && view !== 'aurora' ? 0.5 : 1;
      if (view === 'sunset') this.sun(PORT.x + 40, 34, '#ffb072');
      if (view === 'day') this.sun(PORT.x + 34, 12, '#ffe9b0');
      g.alpha(0.25 * air, () => g.circ(x, y, r + 5, far));
      g.alpha(0.5 * air, () => g.circ(x, y, r + 2, near));
      g.x.save();
      g.x.beginPath();
      g.x.arc(x, y, r, 0, Math.PI * 2);
      g.x.clip();
      const top = y - r - 2;
      this.strip('orbit_earth', top, 3, this.tint('earth'));
      if (DARK.has(view)) this.towns(top, view === 'skyline_lights' ? 150 : 46);
      if (view === 'rain') this.storms(top);
      g.x.restore();
      if (view === 'aurora') this.halo();
      if (view === 'shooting_stars') this.meteors({ x: PORT.x + 110, y: 0, w: 170, h: 34 }, 'W');
      g.alpha(0.3, () => g.rect(PORT.x, 74, PORT.w, 18, '#05060f'));
    }

    // ---- what they are made of ----
    tint(part) { return (TINTS[this.room.view] || TINTS.night)[part]; }

    /** One strip of scenery that repeats, moving left at `speed` pixels a second. */
    strip(name, y, speed, tint = null) {
      const img = Art.tinted(name, tint);
      if (!img) return;
      const from = this.room.kip.still ? 0 : (this.room.t / 1000) * speed;
      for (let x = LEFT - (from % img.width); x < LEFT + WIDE; x += img.width) this.room.g.img(img, x, y);
    }

    /** Rain, snow, stars and what falls from them. `meteor`: whether this is the pane they are seen in. */
    weather({ x, y, w, h }, meteor = true) {
      const { g, t, view, place } = this.room;
      const slant = place === 'train' ? 4 : 1;
      if (view === 'rain') for (const d of this.drops) g.line(x + d.x, y + d.y, x + d.x - slant, y + d.y + 3, d.v > 1 ? 'X' : 'K');
      if (view === 'snow') for (const d of this.drops) g.px(x + d.x, y + d.y, 'W');
      if (view !== 'night' && view !== 'shooting_stars') return;
      const n = Math.min(60, Math.round((w * h) / 145));
      for (let i = 0; i < n; i += 1) if ((i + Math.floor(t / 500)) % 7) g.px(x + ((i * 17) % (w - 1)), y + 1 + ((i * 11) % Math.round(h * 0.46)), i % 3 ? 'K' : 'W');
      if (meteor) this.meteors({ x, y, w, h }, 'W');
    }

    meteors({ x, y, w, h }, colour) {
      const { g, t, view, kip } = this.room;
      const every = view === 'night' ? 9000 : 2400;
      const q = (t % every) / 500;
      if (q >= 1 || kip.still) return;
      const nth = Math.floor(t / every);
      const sx = x + 7 + ((nth * 47) % Math.max(1, w - 38));
      const sy = y + 3 + ((nth * 19) % Math.max(1, Math.round(h * 0.4)));
      g.line(sx + q * 26, sy + q * 12, sx - 6 + q * 26, sy - 3 + q * 12, colour);
    }

    /** Windows where somebody has just switched the light on, or off. */
    lateWork(x, y, w, h, n) {
      const { g, t } = this.room;
      for (let i = 0; i < n; i += 1) if ((i * 5 + Math.floor(t / 1700)) % 6 === 0) g.px(x + ((i * 47) % w), y + ((i * 7) % h), 'Y');
    }

    /** Curtains of light, waving. */
    aurora(x, y, w, h) {
      const { g, t, kip } = this.room;
      const now = kip.still ? 0 : t;
      // each curtain: [its place, colour, how bright, how slow]. It is brightest at its hem and fades going up.
      for (const [k, colour, bright, slow] of [[0, '#b78af0', 0.3, 3300], [1, '#58b2ba', 0.34, 2600], [2, '#7cf2b8', 0.5, 1900]]) {
        for (let i = 0; i < w; i += 2) {
          const wave = Math.sin(i / 31 + now / slow + k * 2.1) + Math.sin(i / 11 - now / (slow * 1.7) + k) * 0.35;
          const hem = Math.round(y + h * (0.58 + k * 0.12) + wave * h * 0.14);
          const tall = h * (0.42 + Math.sin(i / 4 + k * 3 + now / 900) * 0.12 + Math.sin(i / 17 + k) * 0.08);
          for (let j = 0; j < 5; j += 1) g.alpha(bright * (1 - j / 5) ** 1.5, () => g.rect(x + i, hem - Math.round((tall * (j + 1)) / 5), 2, Math.ceil(tall / 5), colour));
        }
      }
    }

    sun(x, y, colour) {
      const { g } = this.room;
      for (const [r, a] of [[24, 0.08], [17, 0.14], [12, 0.25]]) g.alpha(a, () => g.circ(x, y, r, colour));
      g.circ(x, y, 7, colour);
      g.circ(x, y, 5, 'W');
    }

    /** Lights of towns on the dark side. */
    towns(top, n) {
      const { g, t, kip } = this.room;
      const from = kip.still ? 0 : (t / 1000) * 3;
      for (let i = 0; i < n; i += 1) {
        const at = Math.floor(i / 5) * 61 + (i % 5) * 3 + ((i * 7) % 5);
        const x = LEFT + ((at - from) % WIDE + WIDE) % WIDE;
        g.px(x, top + 12 + ((Math.floor(i / 5) * 37) % 66) + ((i * 5) % 6), i % 4 ? 'y' : 'Y');
      }
    }

    storms(top) {
      const { g, t, kip } = this.room;
      if (kip.still) return;
      for (let i = 0; i < 3; i += 1) {
        const q = (t + i * 1370) % (3100 + i * 700);
        if (q < 70 || (q > 140 && q < 190)) g.alpha(0.75, () => g.ell(120 + i * 78, top + 34 + ((i * 17) % 20), 9, 3, 'W'));
      }
    }

    /** Aurora as astronauts see it: a ring of light standing on the edge of the Earth. */
    halo() {
      const { g, t, kip } = this.room;
      const { x, y, r } = EARTH;
      const now = kip.still ? 0 : t;
      for (let a = -0.95; a < 0.75; a += 0.012) {
        const tall = 5 + Math.sin(a * 21 + now / 1300) * 3 + Math.sin(a * 47 - now / 800) * 2;
        const [px, py] = [x + Math.sin(a) * (r - 4), y - Math.cos(a) * (r - 4)];
        g.alpha(0.5, () => g.line(px, py, px + Math.sin(a) * tall, py - Math.cos(a) * tall, '#7cf2b8'));
        g.alpha(0.3, () => g.px(px + Math.sin(a) * (tall + 2), py - Math.cos(a) * (tall + 2), '#b78af0'));
      }
    }
  }

  const api = { Outside, PLACES, WINDOW, daylight, viewAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipOutside = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/room.js */
// The room around Kip on Today. It fills whatever box it is given: whole-pixel scale, Kip in the middle, and the
// wall, desk and drawers around him cropped to fit. Everything on the desk can be touched (`spots`).
// World pixels: Kip's box starts at 105, 60; the desk's back edge is y = 128. Rooms are 400 x 300, from -40, -90.
(function (root) {
  'use strict';
  const { G, ICON, canvas, clamp, rnd, pickOne } = root.PolyKitKipPixel || require('./pixel.js');
  const Art = root.PolyKitKipArt || require('./art.js');
  const { FLOOR } = root.PolyKitKipSprite || require('./sprite.js');
  const Extras = root.PolyKitKipExtras || require('./extras.js');
  const { Outside, PLACES, WINDOW } = root.PolyKitKipOutside || require('./outside.js');

  const WORLD = Object.freeze({ x: -40, y: -90, w: 400, h: 300 });
  const KIP = Object.freeze({ x: 105, y: 60 });
  const FACE = Object.freeze({ x: KIP.x + 45, y: KIP.y + 54 }); // the middle of his glass
  const STRIPE = { lofi: 'h', synth: '#b78af0', brew: 'q', chip: 'G' }; // the label of the tape that is in
  // Unlock ids to what is on the desk.
  const THINGS = Object.freeze({ kit: 'kit', desk_mat_accent: 'keys', string_lights: 'lights', duck: 'duck', shelf_trophy: 'trophy', polaroids: 'polaroids', onair: 'onair', golden_mug: 'gold' });
  const STUDIO_ONLY = new Set(['shelf_trophy', 'polaroids', 'onair']); // these hang on its wall
  const PLANTS = Object.freeze(['succulent_1', 'succulent_2', 'succulent_3']);

  // Where things stand, and what they are called for a screen reader and a tooltip.
  const SPOTS = {
    lamp: { x: 56, y: 78, w: 50, h: 64, label: (r) => (r.lamp ? 'Turn the lamp off' : 'Turn the lamp on') },
    tape: { x: 42, y: 136, w: 44, h: 30, label: (r) => (r.playing ? 'Stop the tape' : 'Play the tape') },
    mug: { x: 93, y: 148, w: 21, h: 18, label: () => 'Mug' },
    plant: { x: 206, y: 105, w: 26, h: 42, label: () => 'Fern the cactus', needs: 'plant' },
    kit: { x: 240, y: 116, w: 48, h: 46, label: () => 'Pet Kit the kit fox', needs: 'kit' },
    keys: { x: 122, y: 150, w: 84, h: 21, label: () => 'Tiny keyboard', needs: 'keys' },
    duck: { x: 20, y: 138, w: 19, h: 16, label: () => 'Rubber duck', needs: 'duck' },
    window: { label: () => 'Change what is outside' }, // where depends on the place
    notes: { x: 260, y: 44, w: 20, h: 43, label: () => 'What is next', studio: true },
    shelf: { x: 48, y: 52, w: 38, h: 28, label: () => 'Bookshelf', studio: true },
    trophy: { x: 86, y: 60, w: 12, h: 13, label: () => 'Trophy', studio: true, needs: 'trophy' },
    clock: { x: 6, y: 50, w: 29, h: 29, label: () => 'Clock', studio: true },
    polaroids: { x: 40, y: 14, w: 66, h: 27, label: () => 'Photos', studio: true, needs: 'polaroids' },
    onair: { x: 202, y: 8, w: 48, h: 19, label: () => 'On Air sign', studio: true, needs: 'onair' },
  };
  // An addon's thing on the desk (extras.js): its middle, and the line it stands on. A garland runs from wall to wall.
  const DESK = { x: 224, floor: 169 };
  const NAP = { x: 134, dy: 2, w: 48, h: 33 }; // on Kip's head, or on the desk when he wears a hat

  /** Where an addon's thing is, in world pixels, or null for a garland. */
  function placeOfPiece({ spot, picture: { width: w, height: h } }) {
    return spot === 'desk' ? { x: DESK.x - Math.floor(w / 2), y: DESK.floor - h, w, h } : null;
  }

  /** Device pixels per art pixel for a box of w x h CSS pixels, and the part of the world that shows. */
  function frame(w, h, ratio = 1) {
    const [dw, dh] = [w * ratio, h * ratio];
    const roomy = Math.max(1, Math.min(Math.floor(dh / 128), Math.floor(dw / 170)));
    const cover = Math.max(1, Math.ceil(dw / WORLD.w), Math.ceil(dh / WORLD.h)); // never past the edge of the art
    const n = Math.max(clamp(Math.round(dw / 250), 1, roomy), cover);
    const vw = Math.min(WORLD.w, Math.ceil(dw / n));
    const vh = Math.min(WORLD.h, Math.ceil(dh / n));
    return {
      scale: n / ratio,
      w: vw,
      h: vh,
      x: Math.round(clamp(KIP.x + 52 - vw / 2, WORLD.x, WORLD.x + WORLD.w - vw)),
      y: Math.round(clamp(105 - vh * 0.54, WORLD.y, WORLD.y + WORLD.h - vh)),
    };
  }

  class Room {
    constructor(canvasEl, kip) {
      this.el = canvasEl;
      this.kip = kip;
      this.g = null;
      this.shade = canvas(1, 1);
      this.t = 0;
      this.lamp = true;
      this.place = 'studio';
      this.view = 'night';
      this.day = 0; // 0 night to 1 midday
      this.clock = [10, 10];
      this.has = {}; // things on the desk: kit, keys, lights, duck, trophy, polaroids, onair, gold; plant: 0 to 3
      this.plant = 0;
      this.pieces = []; // what addons put in his room, one in each spot
      this.joy = {}; // pieces that were just pressed: how long they still show it
      this.playing = false;
      this.tape = 'lofi';
      this.focusing = false;
      this.home = true; // false while Kip is out on the desktop
      this.kit = 'sit';
      this.kitJoy = 0;
      this.hover = null;
      this.hop = 0;
      this.wave = 0;
      this.steam = 0;
      this.jig = {};
      this.bits = [];
      this.outside = new Outside(this);
    }

    /** Fits a box of w x h CSS pixels. Returns the new frame. */
    resize(w, h, ratio = root.devicePixelRatio || 1) { return this.setCam(frame(w, h, ratio)); }

    /** cam: { scale, x, y, w, h }, a part of the world. The wardrobe takes its pictures with this. */
    setCam(cam) {
      this.cam = { ...cam, home: cam.x };
      Object.assign(this.el, { width: this.cam.w, height: this.cam.h });
      Object.assign(this.el.style, { width: `${this.cam.w * this.cam.scale}px`, height: `${this.cam.h * this.cam.scale}px` });
      this.g = new G(this.el.getContext('2d'));
      this.shade = canvas(this.cam.w, this.cam.h);
      return this.cam;
    }

    /** Puts out the things `out(unlock id)` says yes to. Fern is as big as the last size he has. */
    furnish(out) {
      for (const [id, key] of Object.entries(THINGS)) this.has[key] = Boolean(out(id));
      this.plant = PLANTS.filter((id) => out(id)).length;
      this.pieces = Extras.inRoom().filter((p) => out(p.id)).filter((p, i, all) => all.findIndex((q) => q.spot === p.spot) === i);
    }

    /** The window: a picked scene, or 'auto' for the time of day. */
    setSky(scene, now = new Date()) {
      const hour = now.getHours() + now.getMinutes() / 60;
      this.clock = [now.getHours(), now.getMinutes()];
      Object.assign(this, Outside.at(scene, hour));
      return hour;
    }

    /** World pixels to CSS pixels inside the box. */
    toBox(x, y) { return [(x - this.cam.x) * this.cam.scale, (y - this.cam.y) * this.cam.scale]; }

    toWorld(x, y) { return [x / this.cam.scale + this.cam.x, y / this.cam.scale + this.cam.y]; }

    kipY() {
      if (this.kip.still) return KIP.y;
      if (this.hop > 0) return KIP.y - Math.round(Math.abs(Math.sin((this.hop / 300) * Math.PI)) * 5);
      return this.playing ? KIP.y - Math.round(Math.abs(Math.sin(this.t / 300)) * 1.6) : KIP.y;
    }

    /** Kit naps on Kip, or beside the plant while Kip is out or has a hat on. */
    napAt() {
      const onKip = this.home && !this.kip.wear.head;
      return onKip ? { x: NAP.x, y: this.kipY() + NAP.dy } : { x: 240, y: 129 };
    }

    present(id) {
      const s = SPOTS[id];
      if (s.studio && this.place !== 'studio') return false;
      if (!s.needs) return true;
      return s.needs === 'plant' ? this.plant > 0 : Boolean(this.has[s.needs]);
    }

    /** Where something is now, in world pixels. */
    where(id) {
      if (id === 'window') return PLACES[this.place].press;
      return id === 'kit' && this.kit === 'nap' ? { ...this.napAt(), w: NAP.w, h: NAP.h } : SPOTS[id];
    }

    /** What can be touched now: [{ id, label, x, y, w, h }] in CSS pixels, only what is inside the box. */
    spots() {
      const { w, h, scale } = this.cam;
      const own = Object.entries(SPOTS).filter(([id]) => this.present(id)).map(([id, s]) => ({ id, at: this.where(id), label: id === 'kit' && this.kit === 'nap' ? 'Wake Kit' : s.label(this) }));
      const added = this.pieces.filter(placeOfPiece).map((p) => ({ id: p.id, at: placeOfPiece(p), label: p.label || p.name }));
      return [...own, ...added].map(({ id, at, label }) => {
        const [x, y] = this.toBox(at.x, at.y);
        return { id, label, x, y, w: at.w * scale, h: at.h * scale };
      }).filter((s) => s.x > -s.w * 0.4 && s.y > -s.h * 0.4 && s.x + s.w * 0.6 < w * scale && s.y + s.h * 0.6 < h * scale);
    }

    // ---- movement ----
    puff(x, y, kind, n = 6) {
      if (this.kip.still) return;
      const up = kind === 'confetti' ? [-95, -40] : [-26, -12];
      for (let i = 0; i < n; i += 1) {
        this.bits.push({ kind, x: x + rnd(-6, 6), y: y + rnd(-4, 4), vx: rnd(-22, 22), vy: rnd(...up), life: rnd(0.8, 1.5), c: pickOne(['h', 's', 'Z', 'H', 'W', 'x']) });
      }
    }

    /** An addon's thing was pressed: it shows it, and may let something fly up. */
    press(piece) {
      this.nudge(piece.id);
      this.joy[piece.id] = Extras.JOY_MS;
      const at = placeOfPiece(piece);
      if (piece.puff) this.puff(at.x + at.w / 2, at.y + 4, piece.puff, piece.puff === 'confetti' ? 10 : 3);
    }

    nudge(id) { this.jig[id] = 500; }

    sway(id) {
      const j = this.jig[id];
      return j && !this.kip.still ? Math.round(Math.sin(j / 45) * 2 * (j / 500)) : 0;
    }

    step(dt) {
      const s = dt / 1000;
      this.t += dt;
      for (const key of ['hop', 'steam', 'kitJoy', 'wave']) this[key] = Math.max(0, this[key] - dt);
      for (const left of [this.jig, this.joy]) for (const id of Object.keys(left)) left[id] = Math.max(0, left[id] - dt);
      for (const b of this.bits) {
        b.x += b.vx * s;
        b.y += b.vy * s;
        if (b.kind === 'confetti') b.vy += 130 * s;
        b.vx *= 0.985;
        b.life -= s;
      }
      this.bits = this.bits.filter((b) => b.life > 0);
      this.outside.step(dt);
    }

    // ---- drawing ----
    thing(id, name, x, y) {
      if (this.hover === id) this.g.img(Art.rim(name), x - 1, y - 1);
      this.g.img(Art.images[name], x, y);
    }

    draw() {
      if (!this.g) return;
      const { g, kip, cam } = this;
      const { x } = g;
      x.setTransform(1, 0, 0, 1, -cam.x, -cam.y);
      const studio = this.place === 'studio';
      if (!studio) this.outside.draw();
      g.img(Art.images[`room_${this.place}`], WORLD.x, WORLD.y);
      if (studio) this.drawWall();
      if (this.has.lights) this.drawLights();
      this.drawPiece('garland');
      this.drawDesk();
      const y = this.kipY();
      kip.drawScreen();
      if (this.home) {
        g.alpha(0.4, () => g.ell(KIP.x + 52, KIP.y + FLOOR + 1, 45, 3, 'k'));
        kip.drawBody(g, KIP.x, y, { arms: this.wave ? 'wave' : null });
      } else g.rect(KIP.x + 14, KIP.y + 87, 76, 2, 'n'); // the clean patch where he stands
      if (this.has.keys) this.thing('keys', 'keys', SPOTS.keys.x, SPOTS.keys.y);
      if (this.has.kit && this.kit === 'sit') this.drawKit();
      this.drawPiece('desk');
      this.drawLight(y);
      if (this.home) kip.blitScreen(g, KIP.x, y);
      if (this.has.kit && this.kit === 'nap') this.drawNap();
      this.drawBits();
    }

    drawWall() {
      const { g } = this;
      this.outside.draw();
      g.img(Art.images.bars, WINDOW.x, WINDOW.y);
      this.thing('shelf', 'shelf', 48, 52);
      if (this.has.trophy) this.thing('trophy', 'trophy', 86 + this.sway('trophy'), 60);
      this.thing('notes', 'note_a', 260 + this.sway('notes'), 44);
      this.thing('notes', 'note_b', 262, 68);
      this.drawClock();
      if (this.has.polaroids) this.thing('polaroids', 'polaroids', SPOTS.polaroids.x + this.sway('polaroids'), SPOTS.polaroids.y);
      if (this.has.onair) this.thing('onair', this.focusing ? 'onair_on' : 'onair_off', SPOTS.onair.x, SPOTS.onair.y);
    }

    /** What an addon put in this spot. */
    drawPiece(spot) {
      const piece = this.pieces.find((p) => p.spot === spot);
      if (!piece) return;
      const [hour] = this.clock;
      const now = { t: this.t, still: this.kip.still, night: hour >= 22 || hour < 6, joy: this.joy[piece.id] || 0 };
      const img = Extras.imageOf(piece, now);
      const at = placeOfPiece(piece);
      if (!at) {
        const y = Math.max((this.place === 'studio' ? -5 : -17) + (this.has.lights ? 12 : 0), this.cam.y); // a low card shows it whole
        for (let x = WORLD.x; x < WORLD.x + WORLD.w; x += piece.picture.width) this.g.img(img, x, y);
        return;
      }
      const x = at.x + this.sway(piece.id);
      if (this.hover === piece.id) this.g.img(Extras.rimOf(piece, now), x - 1, at.y - 1);
      this.g.img(img, x, at.y);
    }

    drawClock() {
      const { x, y } = SPOTS.clock;
      this.thing('clock', 'clock', x, y);
      const [hour, minute] = this.clock;
      const hand = (turn, n, c) => this.g.line(x + 14, y + 14, x + 14 + Math.sin(turn * Math.PI * 2) * n, y + 14 - Math.cos(turn * Math.PI * 2) * n, c);
      hand((hour + minute / 60) / 12, 5, 'k');
      hand(minute / 60, 9, 'x');
    }

    /** A string of bulbs across the room, a few of them always changing their mind. */
    drawLights() {
      const { g, t } = this;
      const y0 = this.place === 'studio' ? -4 : -16;
      for (let s = 0; s < 4; s += 1) {
        const x0 = WORLD.x + s * 100;
        for (let i = 0; i < 100; i += 1) g.px(x0 + i, y0 + Math.round(Math.sin((i / 100) * Math.PI) * 14), 'k');
        for (let i = 10; i < 100; i += 16) {
          const y = y0 + Math.round(Math.sin((i / 100) * Math.PI) * 14) + 1;
          const c = ['s', 'h', 'X', 'H'][(s * 6 + i / 16) & 3];
          const lit = (Math.floor(t / 700) + i + s) % 5 > 0 || this.kip.still;
          g.rect(x0 + i, y, 2, 1, 'q');
          g.rect(x0 + i, y + 1, 2, 3, lit ? c : 'o');
          if (lit) g.alpha(0.13, () => g.circ(x0 + i, y + 2, 5, c));
        }
      }
    }

    drawDesk() {
      const { g, t } = this;
      this.thing('lamp', this.lamp ? 'lamp_on' : 'lamp_off', SPOTS.lamp.x + this.sway('lamp'), SPOTS.lamp.y);
      if (this.plant) this.thing('plant', `plant_${this.plant}`, SPOTS.plant.x + this.sway('plant'), SPOTS.plant.y);
      if (this.has.duck) this.thing('duck', 'duck', SPOTS.duck.x + this.sway('duck'), SPOTS.duck.y);
      const beat = this.playing && !this.kip.still ? Math.round(Math.abs(Math.sin(t / 300))) : 0;
      this.thing('tape', 'tape', SPOTS.tape.x, SPOTS.tape.y - beat);
      const reel = this.playing ? Math.floor(t / 130) % 3 : 0;
      const at = (x, y) => [SPOTS.tape.x + x, SPOTS.tape.y - beat + y];
      g.rect(...at(8, 9), 28, 2, STRIPE[this.tape] || STRIPE.lofi);
      for (const x of [8, 29]) g.img(Art.images[`reel_${reel}`], ...at(x, 14));
      if (this.playing) g.rect(...at(35, 25), 3, 1, 'H');
      this.thing('mug', this.has.gold ? 'mug_gold' : 'mug', SPOTS.mug.x + this.sway('mug'), SPOTS.mug.y);
      const wisps = this.steam ? 5 : 2;
      for (let i = 0; i < wisps; i += 1) {
        const q = this.kip.still ? 0.4 : (t / 1900 + i / wisps) % 1;
        g.alpha((1 - q) * 0.55, () => g.rect(99 + Math.sin(q * 7 + i) * 2 + (i % 2) * 3, 147 - q * (this.steam ? 22 : 13), 1, 2, 'W'));
      }
    }

    drawKit() {
      const { x, y } = SPOTS.kit;
      const frameNo = this.kip.still ? 0 : [0, 1, 2, 1][Math.floor(this.t / 420) % 4];
      const lift = this.kitJoy ? Math.round(Math.abs(Math.sin(this.kitJoy / 90)) * 2) : 0;
      this.thing('kit', `kit_sit_${frameNo}`, x, y - lift);
      if (this.kitJoy || this.t % 4700 < 140) this.g.img(Art.images.kit_blink, x, y - lift);
    }

    drawNap() {
      const { x, y } = this.napAt();
      const { g, t } = this;
      this.thing('kit', `kit_nap_${this.kip.still ? 0 : Math.floor(t / 900) % 2}`, x, y - (this.home && !this.kip.wear.head ? 6 : 0));
      const q = (t / 1900) % 1;
      if (q < 0.8 && !this.kip.still) g.text(x - 5 - q * 5, y - 2 - q * 12, 'Z', 'K');
    }

    /** Night falls in flat steps, so the light stays pixel art: a dark sheet with holes, then a little warm glow. */
    drawLight(kipY) {
      const { g, cam, t } = this;
      const s = this.shade.getContext('2d');
      const sg = new G(s);
      const studio = this.place === 'studio';
      s.setTransform(1, 0, 0, 1, 0, 0);
      s.globalCompositeOperation = 'source-over';
      s.clearRect(0, 0, cam.w, cam.h);
      sg.rect(0, 0, cam.w, cam.h, `rgba(12,7,26,${(this.lamp ? 0.27 : 0.6) * (1 - this.outside.light() * 0.65)})`);
      s.setTransform(1, 0, 0, 1, -cam.x, -cam.y);
      s.globalCompositeOperation = 'destination-out';
      const cut = (cx, cy, rings) => rings.forEach(([rx, ry, a]) => sg.ell(cx, cy, rx, ry, `rgba(0,0,0,${a})`));
      if (this.lamp) cut(88, 118, [[104, 72, 0.3], [78, 56, 0.35], [54, 40, 0.45], [30, 25, 0.5]]);
      if (this.home) cut(FACE.x, kipY + 54, [[82, 58, 0.2], [60, 44, 0.25], [44, 34, 0.3]]);
      if (studio) sg.rect(WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h, 'rgba(0,0,0,.75)');
      if (studio && this.has.onair && this.focusing) sg.rect(202, 8, 48, 19, 'rgba(0,0,0,.9)');
      if (this.has.lights || this.pieces.some((p) => p.spot === 'garland')) sg.rect(WORLD.x, -18, WORLD.w, 34, 'rgba(0,0,0,.35)');
      g.x.drawImage(this.shade, cam.x, cam.y);

      const flicker = this.kip.still ? 1 : 0.94 + Math.sin(t / 70) * 0.02 + Math.sin(t / 410) * 0.03;
      const add = (cx, cy, c, rings) => rings.forEach(([rx, ry, a]) => g.alpha(a * flicker, () => g.ell(cx, cy, rx, ry, c)));
      g.x.globalCompositeOperation = 'lighter';
      if (this.lamp) add(88, 122, '#ffb450', [[70, 52, 0.035], [46, 34, 0.05], [26, 20, 0.07]]);
      if (this.home) add(FACE.x, kipY + 54, this.kip.glow(), [[70, 50, 0.04], [50, 38, 0.05]]);
      if (this.home) add(FACE.x, KIP.y + 98, this.kip.glow(), [[40, 5, 0.12]]);
      g.x.globalCompositeOperation = 'source-over';
    }

    drawBits() {
      const { g, t } = this;
      for (const b of this.bits) {
        if (b.kind === 'heart') g.grid(b.x, b.y, ICON.heartS);
        else if (b.kind === 'note') g.grid(b.x, b.y, '.xx\n.x.\nxx.');
        else g.rect(b.x, b.y, 2, (Math.floor(t / 90 + b.x) % 2) + 1, b.c);
      }
    }
  }

  const api = { Room, KIP, FACE, SPOTS, WORLD, THINGS, STUDIO_ONLY, PLANTS, frame, placeOfPiece };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipRoom = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/shelf.js */
// The wardrobe's shelves: what can be picked, in which group, and a small picture of each thing, drawn from the real
// Kip and the real room so it always looks like what you get.
(function (root) {
  'use strict';
  const { G, canvas } = root.PolyKitKipPixel;
  const data = root.PolyKitKipData;
  const { slotOf } = root.PolyKitKipWear;
  const Extras = root.PolyKitKipExtras;
  const Channels = root.PolyKitKipChannels;
  const { Kip } = root.PolyKitKipSprite;
  const { Room, SPOTS, WORLD, THINGS, PLANTS, placeOfPiece } = root.PolyKitKipRoom;
  const Art = root.PolyKitKipArt;
  const { PLACES } = root.PolyKitKipOutside;

  const PIC = { w: 128, h: 96 }; // a picture, in CSS pixels at normal scaling
  const has = Object.hasOwn;
  const pick = (table, test) => Object.fromEntries(Object.entries(table).filter(([id]) => test(id)));
  const isHat = (id) => slotOf(id) === 'head';

  /** His own things and what addons added, for the two shelves that take both. */
  function tableOf(field) {
    if (field === 'accessories') return { ...data.KIP_ACCESSORIES, ...Extras.table((p) => !Extras.isRoom(p)) };
    return { ...data.KIP_PROPS, ...Extras.table(Extras.isRoom) };
  }

  // field: where a pick is saved (levels.js saveKipCustomization), or 'channel' for his dial.
  const SHELVES = [
    { id: 'colours', label: 'Colours', icon: 'colour', groups: [
      { title: 'Shell', field: 'shell', table: data.KIP_SHELLS },
      { title: 'Glass', field: 'phosphorTheme', table: data.PHOSPHOR_THEMES },
    ] },
    { id: 'wear', label: 'Wear', icon: 'hanger', groups: [
      { title: 'Hats', field: 'accessories', get table() { return pick(tableOf('accessories'), isHat); } },
      { title: 'Ears and glasses', field: 'accessories', get table() { return pick(tableOf('accessories'), (id) => !isHat(id)); } },
    ] },
    { id: 'channels', label: 'Channels', icon: 'out', groups: [{ title: 'On his dial', field: 'channel', table: data.KIP_CHANNELS }] },
    { id: 'room', label: 'Room', icon: 'window', groups: [
      { title: 'Place', field: 'place', table: data.KIP_PLACES },
      { title: 'Out of the window', field: 'windowScene', table: data.WINDOW_SCENES },
      { title: 'Tape', field: 'tape', table: data.KIP_TAPES },
    ] },
    { id: 'desk', label: 'Desk', icon: 'lamp', groups: [{ title: 'Out on his desk', field: 'away', get table() { return tableOf('away'); } }] },
  ];

  /** The shelf and group an unlock is on, or null for something an addon added. */
  function placeOf(id) {
    for (const shelf of SHELVES) for (const group of shelf.groups) if (has(group.table, id)) return { shelf, group };
    return null;
  }

  const BEST_VIEW = { studio: 'night', train: 'night', roof: 'sunset', sub: 'day', orbit: 'day' };
  const LIGHTS_AT = [110, 2]; // a part of the string lights, which have no spot of their own
  const SPOT_OF = { keys: 'keys', gold: 'mug' };

  let model = null; // a Kip that only has his picture taken
  function getModel() {
    model ||= new Kip({ channels: Channels });
    model.ctx = { timer: null, focusMin: 25, due: 12, streak: 5, pages: [{ kind: 'class', title: 'Class', when: '20 min', detail: 'Room 4' }] };
    return model;
  }

  function kipPicture(look) {
    const kip = getModel();
    kip.dress(look);
    kip.chan = 'kip';
    const c = canvas(PIC.w, PIC.h);
    const g = new G(c.getContext('2d'));
    kip.drawScreen();
    const y = kip.wear.head ? 14 : 4;
    kip.blitScreen(g, 12, kip.drawBody(g, 12, y));
    return c;
  }

  function glassPicture(look, channel = null) {
    const kip = getModel();
    kip.dress(look);
    kip.chan = 'kip';
    const c = canvas(PIC.w / 2, PIC.h / 2);
    const g = new G(c.getContext('2d'));
    g.rr(3, 2, 58, 44, 5, 'k');
    if (channel && Channels.CHANNELS[channel].draw) g.img(Channels.still(channel, kip), 5, 4);
    else {
      kip.drawScreen();
      g.img(kip.glassCanvas, 5, 4);
    }
    return c;
  }

  /** Part of a room, x and y being its middle in the world. zoom 2 for small things. */
  async function roomPicture({ place = 'studio', view = 'night', tape = 'lofi', things = [], x, y, zoom }) {
    await Promise.all([Art.loadThings(), Art.loadRoom(place)]);
    const [w, h] = [PIC.w / zoom, PIC.h / zoom];
    const c = canvas(w, h);
    const room = new Room(c, getModel());
    Object.assign(room, { place, tape, home: false });
    room.furnish((id) => things.includes(id));
    room.setSky(view);
    if (place === 'studio') room.day = 0.8; // a shelf picture is never in the dark
    room.setCam({
      scale: 1, w, h,
      x: Math.round(Math.max(WORLD.x, Math.min(x - w / 2, WORLD.x + WORLD.w - w))),
      y: Math.round(Math.max(WORLD.y, Math.min(y - h / 2, WORLD.y + WORLD.h - h))),
    });
    room.step(400);
    room.draw();
    return c;
  }

  /** The middle of something on the desk, in world pixels. */
  function whereIs(id) {
    const piece = Extras.get(id);
    if (piece) {
      const at = placeOfPiece(piece);
      return at ? [at.x + at.w / 2, at.y + at.h / 2] : LIGHTS_AT;
    }
    const key = PLANTS.includes(id) ? 'plant' : THINGS[id];
    const s = SPOTS[SPOT_OF[key] || key];
    return s ? [s.x + s.w / 2, s.y + s.h / 2] : LIGHTS_AT;
  }

  function propPicture(id) {
    const size = PLANTS.indexOf(id);
    const [x, y] = whereIs(id);
    return roomPicture({ things: size < 0 ? [id] : PLANTS.slice(0, size + 1), x, y, zoom: 2 });
  }

  const DRAW = {
    shell: (id, look) => kipPicture({ ...look, shell: id, accessories: {} }),
    phosphorTheme: (id) => glassPicture({ phosphorTheme: id }),
    accessories: (id, look) => kipPicture({ ...look, accessories: { [id]: true } }),
    channel: (id, look) => glassPicture(look, id),
    place: (id) => roomPicture({ place: id, view: BEST_VIEW[id], x: 224, y: 78, zoom: 1 }),
    windowScene: (id, { place = 'studio' }) => roomPicture({ place, view: id === 'auto' ? 'sunset' : id, x: PLACES[place].middle[0], y: PLACES[place].middle[1], zoom: place === 'studio' ? 2 : 1 }),
    tape: (id) => roomPicture({ tape: id, x: 64, y: 151, zoom: 2 }),
    away: (id) => propPicture(id),
  };

  /** A picture of one thing: a canvas, or a promise of one. `look` is how he looks now. */
  const picture = (field, id, look) => DRAW[field](id, look);

  root.PolyKitKipShelf = { SHELVES, PIC, tableOf, placeOf, whereIs, picture };
})(window);

/* renderer/kipPet/body.js */
// Desktop Kip's body: the same Kip as on Today (kip/sprite.js) on a see-through canvas, with legs and arms for the
// moments he needs them, a lean into every swing and throw, a squash when he lands, and his hand on the side of the
// screen when he hangs on to it or is tucked behind it.
// Where the window is belongs to main (src/main/kipGeometry.js); this only draws what it shows.
(function (root) {
  'use strict';
  const { G, ICON, canvas, clamp } = root.PolyKitKipPixel;
  const { FLOOR, BODY } = root.PolyKitKipSprite;

  // The same numbers as kipGeometry.js: where he stands in his window, and his size in pixels per art pixel.
  const STAND = { x: 380, y: 390 };
  const SCALES = { small: 1.25, normal: 1.75, large: 2.25 };
  const MIDDLE = 52;
  const ART = { w: 148, h: 144, x: 22, y: 36 }; // his canvas, and where his own 0, 0 is on it
  const LEGS = 12; // how far his legs lift him, or hang below him at the side of the screen
  const LEAN_AT = 130; // the speed (pixels a second) that tips him over by one art pixel
  const MAX_LEAN = 10;
  const GLASS_W = 54;
  const HAND_AT = 72; // the height of the hand that holds on to the side

  /** How many pixels of his glass show when the side of the screen is at `wall` (art pixels from his left edge). */
  const glassShown = (side, wall) => clamp(Math.round(side === 'left' ? 86 - wall : wall - 18), 0, GLASS_W);

  class Body {
    constructor(canvasEl, kip) {
      this.el = canvasEl;
      this.kip = kip;
      this.art = canvas(ART.w, ART.h);
      this.g = new G(this.art.getContext('2d'));
      this.tipped = canvas(ART.w, ART.h);
      this.size = '';
      this.pose = 'idle';
      this.edge = 'bottom';
      this.tucked = false;
      this.wall = 0; // where the side of the screen is, in screen pixels
      this.dir = 1;
      this.waveUntil = 0;
      this.kickUntil = 0;
      this.vx = 0; // how fast he is going sideways
      this.wasAt = root.screenX;
      this.squash = 0;
      this.sideways = false;
      this.bits = [];
      this.setSize('normal');
    }

    setSize(size) {
      const ratio = root.devicePixelRatio || 1;
      if (!SCALES[size] || (size === this.size && ratio === this.ratio)) return;
      this.size = size;
      this.ratio = ratio;
      this.scale = SCALES[size];
      const exact = this.scale * ratio;
      const whole = Math.abs(Math.round(exact) - exact) < 0.02;
      // between two whole sizes he is drawn larger and scaled down, so his pixels keep an even width
      this.k = whole ? Math.round(exact) : Math.ceil(exact * 2);
      Object.assign(this.el, { width: ART.w * this.k, height: ART.h * this.k });
      Object.assign(this.el.style, {
        width: `${ART.w * this.scale}px`,
        height: `${ART.h * this.scale}px`,
        left: `${STAND.x - (MIDDLE + ART.x) * this.scale}px`,
        top: `${STAND.y - (FLOOR + ART.y) * this.scale}px`,
        imageRendering: whole ? 'pixelated' : 'auto',
      });
    }

    /** Let go of gently next to a side, off the floor: he hangs on to it. */
    get clings() { return this.pose === 'idle' && !this.tucked && this.edge !== 'bottom'; }

    /** At a side of the screen: his words go beside him instead of over his head. */
    get atSide() { return this.tucked || this.clings; }

    /** Whether he is mirrored: behind the left side, so his glass is what shows. */
    get flip() { return this.tucked && this.edge === 'left'; }

    /** A place in the window (CSS pixels) in his own pixels. */
    toKip(x, y) { return [(x - STAND.x) / this.scale + MIDDLE, (y - STAND.y) / this.scale + FLOOR, this.flip]; }

    /** His own pixels to a place in the window. */
    toWindow(x, y) { return [(x - MIDDLE) * this.scale + STAND.x, (y - FLOOR) * this.scale + STAND.y]; }

    /** The side of the screen in his own pixels, wherever the window is now. His case touches it while he hangs on. */
    wallAt() {
      if (this.clings) return this.edge === 'left' ? BODY.x : BODY.x + BODY.w;
      return this.toKip(this.wall - root.screenX, 0)[0];
    }

    /** He hit something: how hard (0 to 200) and whether it was a wall. */
    hit(strength, side) {
      this.squash = Math.min(200, strength * 0.12);
      this.sideways = side === 'left' || side === 'right';
    }

    /** Hearts, stars or notes that float up from him. */
    puff(icon, count) {
      if (this.kip.still) return;
      for (let i = 0; i < count; i += 1) this.bits.push({ icon, x: MIDDLE + (i - (count - 1) / 2) * 16, y: 22, age: -i * 110 });
    }

    step(dt) {
      this.swing(dt);
      this.squash = Math.max(0, this.squash - dt);
      for (const b of this.bits) b.age += dt;
      this.bits = this.bits.filter((b) => b.age < 1100);
      this.kip.peek = this.tucked ? { side: this.edge === 'left' ? -1 : 1, w: glassShown(this.edge, this.wallAt()) } : null;
    }

    /** Carried, he swings after the cursor; thrown, he leans the way he flies (main says how fast). */
    swing(dt) {
      const at = root.screenX;
      if (this.pose === 'carried') this.vx += (((at - this.wasAt) / dt) * 1000 - this.vx) * (1 - Math.exp(-dt / 110));
      else if (this.pose !== 'flying') this.vx = 0;
      this.wasAt = at;
    }

    limbs() {
      const { pose, kip } = this;
      const waves = this.waveUntil > kip.t;
      if (this.clings) return { legs: this.kickUntil > kip.t ? 'kick' : 'hang', ...(waves ? { arms: 'wave', side: this.edge === 'left' ? 1 : -1 } : {}) };
      if (pose === 'carried') return { legs: 'hang', arms: 'hang' };
      if (pose === 'flying') return { legs: 'hang', arms: 'up' };
      if (pose === 'walk') return { legs: 'walk', arms: 'hang', dir: this.dir };
      return waves && !this.tucked ? { arms: 'wave' } : {};
    }

    lift() {
      const { t, bop, still } = this.kip;
      if (still || this.clings) return 0;
      if (this.pose === 'walk') return Math.round(Math.abs(Math.sin(t / 95)) * 2);
      return bop && !this.tucked ? Math.round(Math.abs(Math.sin(t / 300))) : 0;
    }

    /** How many pixels the top of him is ahead of his feet. */
    lean() {
      if (this.kip.still) return 0;
      if (this.pose === 'walk') return Math.round(Math.sin(this.kip.t / 95) * 1.4);
      return clamp(Math.round(this.vx / LEAN_AT), -MAX_LEAN, MAX_LEAN);
    }

    draw() {
      const { g, kip, flip } = this;
      g.x.clearRect(0, 0, ART.w, ART.h);
      kip.drawScreen();
      const onFloor = this.edge === 'bottom' && !this.tucked && this.pose !== 'carried' && this.pose !== 'flying';
      if (onFloor) g.alpha(0.28, () => g.ell(ART.x + MIDDLE, ART.y + FLOOR, 44, 2, 'k'));
      // hanging, his legs reach below him instead of lifting him
      const by = kip.drawBody(g, ART.x, ART.y - this.lift() + (this.clings ? LEGS : 0), { flip, ...this.limbs() });
      kip.blitScreen(g, ART.x, by, flip);
      if (this.tucked || this.clings) this.drawHand(by + HAND_AT);
      for (const b of this.bits) if (b.age >= 0) g.grid(ART.x + Math.round(b.x - 3 + Math.sin(b.age / 160) * 3), ART.y + Math.round(b.y - b.age / 26), ICON[b.icon]);
      const lean = this.lean();
      if (lean) this.tip(lean);
      this.present();
    }

    /** Leans the picture row by row, so every pixel stays on the grid. */
    tip(lean) {
      const copy = this.tipped.getContext('2d');
      copy.clearRect(0, 0, ART.w, ART.h);
      copy.drawImage(this.art, 0, 0);
      this.g.x.clearRect(0, 0, ART.w, ART.h);
      const feet = ART.y + FLOOR;
      for (let y = 0; y < ART.h; y += 1) this.g.x.drawImage(this.tipped, 0, y, ART.w, 1, Math.round((lean * (feet - y)) / FLOOR), y, ART.w, 1);
    }

    /** Three fingers around the side of the screen, from `top` down. */
    drawHand(top) {
      const { g } = this;
      const left = this.edge === 'left';
      const at = Math.round(this.wallAt()) + ART.x + (left ? 0 : -7);
      for (let i = 0; i < 3; i += 1) {
        const y = top + i * 5;
        g.rr(at - (left ? 2 : 0), y, 9, 6, 2, 'k');
        g.rr(at - (left ? 2 : -1), y + 1, 8, 4, 2, 'r');
        g.hline(at + (left ? 1 : 2), y + 1, 3, 's');
      }
    }

    /** Puts the art on the page at whole device pixels, flattened a little while he is squashed. */
    present() {
      const { k, art } = this;
      const x = this.el.getContext('2d');
      const q = this.kip.still ? 0 : Math.round((this.squash / 200) * 7);
      const base = ART.y + FLOOR + 1;
      x.imageSmoothingEnabled = false;
      x.clearRect(0, 0, this.el.width, this.el.height);
      if (!q) x.drawImage(art, 0, 0, ART.w * k, ART.h * k);
      else if (this.sideways) x.drawImage(art, q * k, -q * k, (ART.w - q * 2) * k, (ART.h + q) * k);
      else x.drawImage(art, 0, 0, ART.w, base, -q * k, q * k, (ART.w + q * 2) * k, (base - q) * k);
    }

    waveFor(ms) { this.waveUntil = this.kip.t + ms; }

    /** Hanging on to a side: he kicks his legs for a while. */
    kickFor(ms) { this.kickUntil = this.kip.t + ms; }

    /** For a bubble beside him: the x where his glass ends while tucked, or his case while he hangs on. */
    sideEdge() {
      if (this.clings) return this.toWindow(this.edge === 'left' ? BODY.x + BODY.w : BODY.x, 0)[0];
      const wall = this.wall - root.screenX;
      const reach = (glassShown(this.edge, this.wallAt()) + 13) * this.scale;
      return this.edge === 'left' ? wall + reach : wall - reach;
    }
  }

  root.PolyKitKipPetBody = { Body, STAND, SCALES, glassShown };
})(window);

/* renderer/kipPet/poses.js */
// Pure logic for desktop Kip: which buttons his round menu has, where each one sits and its keyboard order, and where
// his bubble goes. No DOM, so it is unit-tested in Node.
(function (root) {
  'use strict';

  const PETAL = { width: 60, height: 60 };
  const RADIUS = { small: 132, normal: 156, large: 184 };

  const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
  const item = (id, label, icon, extra = {}) => ({ id, label, icon, ...extra });

  /** The buttons of a ring: 'main', 'timer' or 'size'. `snap` is what the main window last published. */
  function petalSet(kind, snap = {}, { size = 'normal', tucked = false } = {}) {
    const { pomodoro: p, countdown, dueCards } = snap || {};
    if (kind === 'timer') {
      return [
        ...[5, 10, 15].map((m) => item('countdown', `${m} min`, 'timer', { minutes: m })),
        item('custom', 'Custom', 'custom'),
        ...(countdown ? [item('countdown', 'Stop', 'stop', { minutes: 0 })] : []),
        item('back', 'Back', 'back'),
      ];
    }
    if (kind === 'size') {
      return [
        ...['small', 'normal', 'large'].map((s) => item('size', s[0].toUpperCase() + s.slice(1), s, { size: s, current: s === size })),
        item('dockBack', 'Dock', 'dock'),
        item('back', 'Back', 'back'),
      ];
    }
    const running = p && (p.active || p.paused);
    return [
      item('quickTask', 'Task', 'tasks'),
      item('quickNote', 'Note', 'note'),
      // Idle, it opens the setup panel; running, it pauses and resumes in one press.
      running ? item('togglePomodoro', p.paused ? 'Resume' : 'Pause', p.paused ? 'play' : 'pause', { sub: mmss(p.left) }) : item('pomodoroSetup', 'Focus', 'focus'),
      item('timer', 'Timer', 'timer', { sub: countdown ? mmss(countdown.left) : '' }),
      item('pickColor', 'Colour', 'colour'),
      item('spotlight', 'Search', 'search'),
      item('studyHub', 'Study', 'cards', { sub: dueCards > 0 ? `${dueCards} due` : '' }),
      item('tuck', tucked ? 'Come out' : 'Tuck', tucked ? 'comeOut' : 'tuck'),
    ];
  }

  const AREA_MARGIN = 6; // room for the hover growth

  /**
   * Where each button sits, as offsets from the centre of Kip's body, fanning into the free side. `area` is the
   * screen around him in the same units: a fan that would be cut off is turned (up to half a circle, the least
   * that works) to where it all fits, and whatever still sticks out is pushed back inside.
   */
  function petalLayout(count, edge = 'bottom', area = null, radius = RADIUS.normal) {
    const [from, to] = edge === 'left' ? [-102, 102] : edge === 'right' ? [282, 78] : [-190, 10];
    const dir = Math.sign(to - from);
    const gap = count > 1 ? Math.min(Math.abs(to - from) / (count - 1), 36) : 0;
    const start = (from + to) / 2 - (dir * gap * (count - 1)) / 2;
    const fan = (turn) => Array.from({ length: count }, (_, i) => {
      const angle = start + turn + dir * gap * i;
      const rad = (angle * Math.PI) / 180;
      return { angle, x: Math.round(Math.cos(rad) * radius), y: Math.round(Math.sin(rad) * radius) };
    });
    if (!area) return fan(0);
    const hx = PETAL.width / 2 + AREA_MARGIN;
    const hy = PETAL.height / 2 + AREA_MARGIN;
    const clip = (v, lo, hi) => Math.round(Math.min(Math.max(v, lo), Math.max(lo, hi)));
    const fits = (s) => s.x >= area.left + hx && s.x <= area.right - hx && s.y >= area.top + hy && s.y <= area.bottom - hy;
    for (let t = 0; t <= 180; t += 6) {
      for (const turn of t ? [t, -t] : [0]) {
        const spots = fan(turn);
        if (spots.every(fits)) return spots;
      }
    }
    return fan(0).map((s) => ({ ...s, x: clip(s.x, area.left + hx, area.right - hx), y: clip(s.y, area.top + hy, area.bottom - hy) }));
  }

  /** Arrows walk round the ring (and wrap); Home and End jump to its ends. Returns the new index. */
  function ringIndex(index, key, count) {
    if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % count;
    if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + count) % count;
    if (key === 'Home') return 0;
    if (key === 'End') return count - 1;
    return index;
  }

  /**
   * Where his bubble goes, in his window: beside him (he ends at `edge`) while he is at the `side` of the screen,
   * else over his `head`, with the tail on the `middle` of him. `view` is the part of the window that is on the screen,
   * and `at(width, height)` the bubble's top-left corner.
   */
  function bubbleSpot({ side = '', edge, mouth, head, middle, view }) {
    const y = (v) => Math.max(view.top, v);
    if (side) {
      const left = side === 'left';
      const from = edge + (left ? 14 : -14);
      return { tail: side, maxWidth: Math.min(290, left ? view.right - from : from - view.left), at: (w, h) => [left ? from : from - w, y(mouth - h + 18)] };
    }
    const x = (w) => Math.min(Math.max(middle - w / 2, view.left), Math.max(view.left, view.right - w));
    return { tail: 'down', maxHeight: head - 8 - view.top, tailAt: (w) => (middle - x(w)) / w, maxWidth: Math.min(300, view.right - view.left), at: (w, h) => [x(w), y(head - h - 8)] };
  }

  const api = { PETAL, RADIUS, petalSet, petalLayout, ringIndex, bubbleSpot };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitKipPetPoses = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/spotlightRepeat.js */
// The repeat words of a task typed in Spotlight or said to Kip: "every monday", "every 2 weeks on friday", "… daily".
// Used by spotlightParser.js; src/shared/repeat.js decides what a rule means.
(function attachPolyKitSpotlightRepeat(root) {
  'use strict';

  const pad2 = (n) => String(n).padStart(2, '0');
  const localDate = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const DAY_CODES = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

  /** The repeat words in a task ({ repeat, rest }), or null. "Daily standup" is a name: "daily" counts only after the title. */
  function extract(text) {
    const day = '(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs?)?|fri|sat(?:ur)?)(?:day)?s?';
    const days = `${day}(?:(?:\\s*,\\s*(?:and\\s+)?|\\s+and\\s+|\\s*&\\s*)${day})*`;
    const end = '(?=\\s|$|[.,!?;:])';
    const codes = (words) => [...new Set((words.match(new RegExp(`\\b${day}\\b`, 'gi')) || []).map((w) => w.slice(0, 3).toUpperCase()))];
    const found = (m, repeat) => ({ repeat, rest: text.replace(m[0], ' ') });
    let m = new RegExp(`\\s(?:on\\s+)?every\\s+(${days})${end}`, 'i').exec(text);
    if (m) return found(m, { every: 1, unit: 'week', days: codes(m[1]) });
    m = new RegExp(`\\severy\\s+weekday${end}`, 'i').exec(text);
    if (m) return found(m, { every: 1, unit: 'week', days: DAY_CODES.slice(1, 6) });
    m = new RegExp(`\\severy\\s+(?:(\\d{1,2}|other)\\s+)?(day|week|month)s?(?:\\s+on\\s+(?:(${days})|(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?))?${end}`, 'i').exec(text);
    if (m) {
      const every = !m[1] ? 1 : m[1].toLowerCase() === 'other' ? 2 : Number(m[1]);
      const unit = m[2].toLowerCase();
      const monthDay = Number(m[4]);
      const fits = every >= 1 && (!m[3] || unit === 'week') && (!m[4] || (unit === 'month' && monthDay >= 1 && monthDay <= 31));
      if (fits) return found(m, { every, unit, ...(m[3] ? { days: codes(m[3]) } : {}), ...(m[4] ? { day: monthDay } : {}) });
    }
    m = new RegExp(`\\S\\s+daily${end}`, 'i').exec(text);
    return m ? { repeat: { every: 1, unit: 'day' }, rest: text.replace(m[0], `${m[0][0]} `) } : null;
  }

  /** The first date of a repeating task that names none: today, unless today is another day or its time has passed. */
  function firstDay(repeat, dueTime, now) {
    const passed = dueTime && dueTime <= `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    for (let ahead = passed ? 1 : 0; ahead < 70; ahead++) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + ahead);
      if (repeat.days && !repeat.days.includes(DAY_CODES[d.getDay()])) continue;
      if (repeat.day && d.getDate() !== repeat.day) continue;
      return localDate(d);
    }
    return localDate(now);
  }

  root.PolyKitSpotlightRepeat = { extract, firstDay };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.PolyKitSpotlightRepeat;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/spotlightParser.js */
(function attachPolyKitSpotlight(global) {
  'use strict';

  const Repeating = global.PolyKitSpotlightRepeat || require('./spotlightRepeat');

  const SPOTLIGHT_SCOPES = {
    material: 'materials',
    materials: 'materials',
    mat: 'materials',
    mats: 'materials',
    file: 'files',
    files: 'files',
    assign: 'assignments',
    assigns: 'assignments',
    assignment: 'assignments',
    assignments: 'assignments',
    hw: 'assignments',
    homework: 'assignments',
    quiz: 'quizzes',
    quizzes: 'quizzes',
    task: 'tasks',
    tasks: 'tasks',
    todo: 'tasks',
    todos: 'tasks',
    view: 'views',
    views: 'views',
    go: 'views',
    tag: 'tags',
    tags: 'tags',
  };

  function parseSpotlightQuery(raw) {
    const tokens = String(raw || '').trim().split(/\s+/).filter(Boolean);
    let scope = null;
    let courseFilter = '';
    let statusFilter = '';
    const terms = [];

    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const lower = tok.toLowerCase();
      const colonIdx = lower.indexOf(':');
      if (colonIdx > 0) {
        const key = lower.slice(0, colonIdx);
        const val = tok.slice(colonIdx + 1);
        const valLower = val.toLowerCase();

        const addonScope = (global.PolyKitAddonSlots?.spotlightScopes?.() || []).find((s) => s.id === key || s.aliases?.includes?.(key));
        if (SPOTLIGHT_SCOPES[key] || addonScope) { scope = SPOTLIGHT_SCOPES[key] || addonScope.id; if (val) terms.push(valLower); continue; }
        if (key === 'course' || key === 'courses' || key === 'in') {
          if (val) {
            courseFilter = valLower;
          } else if (i + 1 < tokens.length && !tokens[i + 1].includes(':')) {
            courseFilter = tokens[++i].toLowerCase();
          } else if (key === 'course' || key === 'courses') {
            scope = 'courses';
          }
          continue;
        }
        if (key === 'status' || key === 'is') {
          if (valLower) statusFilter = valLower;
          continue;
        }
      }
      terms.push(lower);
    }

    return { scope, courseFilter, statusFilter, terms };
  }

  function applyFilterTokenToQuery(currentQuery, token) {
    const tok = String(token || '');
    const cur = String(currentQuery || '').trim();
    if (tok.startsWith('+')) {
      return tok;
    }

    const strippedCmd = cur.startsWith('+') ? '' : cur;
    if (!strippedCmd) {
      if (tok.toLowerCase() === 'course:') return 'course:';
      return tok.endsWith(':') ? `${tok} ` : `${tok} `;
    }

    const rawTokens = strippedCmd.split(/\s+/).filter(Boolean);
    const tokLower = tok.toLowerCase();
    const colonIdx = tokLower.indexOf(':');
    const tokKey = colonIdx > 0 ? tokLower.slice(0, colonIdx) : '';

    if (tokKey && SPOTLIGHT_SCOPES[tokKey]) {
      const rest = rawTokens.filter((t) => {
        const ci = t.indexOf(':');
        if (ci <= 0) return true;
        const k = t.slice(0, ci).toLowerCase();
        return !SPOTLIGHT_SCOPES[k];
      });
      return `${tok} ${rest.join(' ')}`.trimEnd() + (rest.length ? '' : ' ');
    }

    if (tokKey === 'course') {
      const hasCourse = rawTokens.some((t) => /^(course|courses|in):/i.test(t));
      if (hasCourse) return strippedCmd;
      return `${strippedCmd} ${tok}`.trimEnd();
    }

    if (tokKey === 'is') {
      const rest = rawTokens.filter((t) => !/^(is|status):/i.test(t));
      return `${rest.join(' ')} ${tok} `.replace(/^\s+/, '');
    }

    if (!strippedCmd.toLowerCase().includes(tokLower)) {
      return `${strippedCmd} ${tok} `;
    }
    return strippedCmd;
  }

  function detectSpotlightCommand(raw) {
    const src = String(raw || '').replace(/^\s+/, '');
    if (!src.startsWith('+')) return null;

    if (/^\+exam(?:\s+|$)/i.test(src)) {
      return { kind: 'task', forceExam: true, body: src.replace(/^\+exam\s*/i, '') };
    }
    if (/^\+tasks?(?:\s+|$)/i.test(src)) {
      return { kind: 'task', forceExam: false, body: src.replace(/^\+tasks?\s*/i, '') };
    }
    if (/^\+\s+/.test(src)) {
      return { kind: 'task', forceExam: false, body: src.replace(/^\+\s+/, '') };
    }
    if (/^\+(?:pomo|pomodoro)(?:\s+|$)/i.test(src)) {
      return { kind: 'pomo', body: src.replace(/^\+(?:pomo|pomodoro)\s*/i, '') };
    }
    if (/^\+notes?(?:\s+|$)/i.test(src)) {
      return { kind: 'note', body: src.replace(/^\+notes?\s*/i, '') };
    }
    if (/^\+$/.test(src) || /^\+(?:n|no|not|t|ta|tas|e|ex|exa|p|po|pom|pomo|pomod|pomodo|pomodor)$/i.test(src)) {
      return { kind: 'menu', prefix: src.toLowerCase() };
    }
    return null;
  }

  // =========================================================================
  // DATE & TIME HELPERS
  // =========================================================================
  function formatIsoDateLocal(d) {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function mondayOfIsoWeek(d) {
    const isoDow = (d.getDay() + 6) % 7; // Monday = 0 .. Sunday = 6
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - isoDow);
  }

  function nthWeekdayOfMonth(year, month, targetDow, ordinal) {
    if (ordinal === 'last') {
      const lastDay = new Date(year, month + 1, 0);
      const diff = (lastDay.getDay() - targetDow + 7) % 7;
      return new Date(year, month, lastDay.getDate() - diff);
    }
    const ordMap = { first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5 };
    const nth = ordMap[ordinal] || 1;
    const firstDay = new Date(year, month, 1);
    const offset = (targetDow - firstDay.getDay() + 7) % 7;
    const dayNum = 1 + offset + (nth - 1) * 7;
    const candidate = new Date(year, month, dayNum);
    if (candidate.getMonth() !== month) return null;
    return candidate;
  }

  function addMonthsClamped(baseDate, monthsToAdd) {
    const targetMonthIdx = baseDate.getMonth() + monthsToAdd;
    const targetYear = baseDate.getFullYear() + Math.floor(targetMonthIdx / 12);
    const normMonth = ((targetMonthIdx % 12) + 12) % 12;
    const maxDay = new Date(targetYear, normMonth + 1, 0).getDate();
    return new Date(targetYear, normMonth, Math.min(baseDate.getDate(), maxDay));
  }

  const WEEKDAY_MAP = {
    sunday: 0, sun: 0,
    monday: 1, mon: 1,
    tuesday: 2, tue: 2, tues: 2,
    wednesday: 3, wed: 3,
    thursday: 4, thu: 4, thur: 4, thurs: 4,
    friday: 5, fri: 5,
    saturday: 6, sat: 6,
  };

  const MONTH_MAP = {
    jan: 0, january: 0,
    feb: 1, february: 1,
    mar: 2, march: 2,
    apr: 3, april: 3,
    may: 4,
    jun: 5, june: 5,
    jul: 6, july: 6,
    aug: 7, august: 7,
    sep: 8, sept: 8, september: 8,
    oct: 9, october: 9,
    nov: 10, november: 10,
    dec: 11, december: 11,
  };

  // =========================================================================
  // DYNAMIC COURSE DETECTION (PREFIX, FUZZY, 2-LETTER TERMS, ANTI-NOISE)
  // =========================================================================
  const ENGLISH_2LETTER_STOPWORDS = new Set([
    'am', 'an', 'as', 'at', 'be', 'by', 'do', 'go', 'he', 'hi', 'if', 'in',
    'is', 'me', 'my', 'no', 'of', 'oh', 'ok', 'on', 'or', 'so', 'to', 'up',
    'us', 'we',
  ]);

  const IT_PRONOUN_PREV_WORDS = new Set([
    'about', 'after', 'at', 'before', 'bring', 'by', 'call', 'check', 'clean',
    'complete', 'cover', 'did', 'do', 'does', 'done', 'download', 'edit',
    'email', 'end', 'explain', 'fail', 'file', 'find', 'finish', 'fix', 'for',
    'forget', 'from', 'get', 'give', 'got', 'handle', 'has', 'have', 'in',
    'into', 'is', 'keep', 'learn', 'leave', 'like', 'make', 'mark', 'miss',
    'need', 'of', 'on', 'open', 'pack', 'pass', 'post', 'practice', 'prepare',
    'print', 'push', 'put', 'read', 'record', 'redo', 'resubmit', 'retake',
    'review', 'revise', 'run', 'save', 'see', 'send', 'set', 'share', 'show',
    'skip', 'solve', 'start', 'stop', 'study', 'submit', 'take', 'test', 'to',
    'try', 'turn', 'understand', 'update', 'upload', 'use', 'verify', 'view',
    'want', 'was', 'watch', 'with', 'without', 'write',
  ]);

  const IT_PRONOUN_NEXT_WORDS = new Set([
    'again', 'all', 'always', 'before', 'by', 'can', 'comes', 'could', 'did',
    'does', 'done', 'ends', 'falls', 'feels', 'gets', 'goes', 'had', 'happens',
    'has', 'helps', 'is', 'lands', 'looks', 'may', 'might', 'must', 'needs',
    'now', 'opens', 'out', 'quickly', 'really', 'seems', 'should', 'soon',
    'starts', 'still', 'takes', 'today', 'tomorrow', 'tonight', 'up', 'was',
    'will', 'works', 'would',
  ]);

  const COMMON_SHORT_NOISE = new Set([
    'all', 'and', 'any', 'are', 'bad', 'big', 'but', 'buy', 'can', 'car',
    'day', 'did', 'doc', 'due', 'end', 'err', 'etc', 'faq', 'far', 'few',
    'fix', 'for', 'fun', 'get', 'got', 'had', 'has', 'have', 'her', 'him',
    'his', 'how', 'inc', 'job', 'key', 'let', 'lot', 'low', 'man', 'may',
    'mid', 'min', 'msg', 'new', 'not', 'now', 'off', 'old', 'one', 'our',
    'out', 'own', 'pay', 'pdf', 'per', 'png', 'ppt', 'pre', 'pro', 'put',
    'ran', 'raw', 'red', 'ref', 'req', 'run', 'sat', 'saw', 'say', 'see',
    'set', 'she', 'sit', 'six', 'sun', 'tab', 'ten', 'the', 'tmp', 'too',
    'top', 'try', 'two', 'txt', 'url', 'use', 'via', 'vid', 'was', 'way',
    'who', 'why', 'win', 'won', 'yes', 'yet', 'you', 'zip',
  ]);

  const COURSE_TITLE_STOPWORDS = new Set([
    'and', 'for', 'the', 'with', 'into', 'from', 'of', 'in', 'to', 'on', 'at',
    'by', 'as', 'an', 'or', 'via', 'using', 'through', 'introduction', 'intro',
    'course', 'module', 'level', 'part',
  ]);

  const TASK_ACTION_WORDS = new Set([
    'exam', 'exams', 'midterm', 'midterms', 'final', 'finals', 'quiz', 'quizzes',
    'assignment', 'assignments', 'homework', 'lab', 'labs', 'report', 'essay',
    'project', 'presentation', 'submit', 'submission', 'finish', 'complete',
    'review', 'study', 'revise', 'revision', 'read', 'reading', 'write',
    'writing', 'prepare', 'prep', 'slides', 'notes', 'chapter', 'week',
    'sheet', 'worksheet', 'lecture', 'tutorial', 'practice', 'test', 'paper',
    'draft', 'viva', 'oral', 'practical', 'meeting', 'call', 'email', 'send',
    'check', 'fix', 'update', 'create', 'build', 'make', 'work', 'task',
    'todo', 'high', 'low', 'urgent', 'asap', 'normal', 'medium', 'priority',
  ]);

  const NON_COURSE_CODE_PREFIXES = new Set([
    'lab', 'page', 'pg', 'room', 'rm', 'week', 'wk', 'part', 'step', 'ch',
    'chap', 'unit', 'sec', 'fig', 'ex', 'no', 'num', 'year', 'yr', 'slide',
    'quiz', 'test', 'exam', 'task', 'hw', 'mod', 'ver', 'port', 'http', 'code',
    'item', 'line', 'case', 'form', 'rule', 'tier', 'day', 'min', 'max', 'top',
    'size', 'word', 'char', 'byte', 'bit', 'mb', 'gb', 'kb', 'px', 'ms', 'fps',
    'hz', 'rpm', 'crn',
  ]);

  function stripPlural(w) {
    const s = String(w || '').toLowerCase();
    if (s.length <= 3 || s.endsWith('ss') || s.endsWith('us') || s.endsWith('is')) return s;
    if (s.endsWith('ies') && s.length > 4) return `${s.slice(0, -3)}y`;
    if (s.endsWith('es') && s.length > 4 && /(?:sh|ch|x|z|s)es$/.test(s)) return s.slice(0, -2);
    if (s.endsWith('s') && s.length > 3) return s.slice(0, -1);
    return s;
  }

  function editDistanceMax1(a, b) {
    if (a === b) return 0;
    const la = a.length;
    const lb = b.length;
    if (Math.abs(la - lb) > 1) return 2;
    let i = 0;
    let j = 0;
    let edits = 0;
    while (i < la && j < lb) {
      if (a[i] === b[j]) {
        i += 1;
        j += 1;
      } else {
        edits += 1;
        if (edits > 1) return 2;
        if (la > lb) i += 1;
        else if (lb > la) j += 1;
        else {
          i += 1;
          j += 1;
        }
      }
    }
    if (i < la || j < lb) edits += 1;
    return edits;
  }

  function extractBaseCourseCode(raw) {
    const s = String(raw || '').toUpperCase().trim();
    const m = s.match(/\b([A-Z]{2,5})\s*-?\s*(\d{3,4}[A-Z]?)\b/);
    if (m) return `${m[1]}${m[2]}`;
    return s.split(/[\s\-_]/)[0] || s;
  }

  function buildCourseIndex(courses = []) {
    const entries = (Array.isArray(courses) ? courses : [])
      .map((c) => {
        const shortRaw = String(
          c?.shortname ||
            c?.courseCode ||
            (c?.subject && c?.courseNumber ? `${c.subject}${c.courseNumber}` : '')
        ).trim();
        const fullRaw = String(c?.fullname || c?.title || '').trim();
        if (!shortRaw && !fullRaw) return null;
        const code = extractBaseCourseCode(shortRaw || fullRaw);

        // Strip leading course code + optional section suffix (e.g. "IT6012-01 - ") without consuming title words
        const codeMatch = code.match(/^([A-Za-z]+)(\d+[A-Za-z]?)$/);
        const codePat = codeMatch
          ? `${codeMatch[1]}\\s*-?\\s*${codeMatch[2]}`
          : code.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const cleanedFull = fullRaw
          .replace(new RegExp(`^\\s*${codePat}(?:[-_][A-Za-z0-9]{1,6}|\\s+(?:S|SEC|G|L)\\d{1,3})?\\s*(?:[-:|]+\\s*|\\s+|$)`, 'i'), '')
          .replace(/\b[A-Za-z]{2,5}\s*-?\s*\d{3,4}[A-Za-z]?\b/g, ' ');

        const rawTokens = cleanedFull
          .toLowerCase()
          .split(/[\s\/\-_,.:;()&+]+/)
          .filter(Boolean);

        const contentWords = [];
        const seenContent = new Set();

        for (const w of rawTokens) {
          if (w.length < 2) continue;
          if (/^\d+$/.test(w)) continue;
          if (/^(?:i|ii|iii|iv|vi|vii|viii|ix|x)$/i.test(w)) continue;
          if (ENGLISH_2LETTER_STOPWORDS.has(w)) continue;
          if (COURSE_TITLE_STOPWORDS.has(w)) continue;

          if (!seenContent.has(w)) {
            seenContent.add(w);
            contentWords.push(w);
          }
        }

        const acronyms = new Set();
        const addAcronym = (list) => {
          if (list.length < 2) return;
          const acr = list.map((w) => w[0]).join('');
          if (acr.length >= 2 && acr.length <= 5 && !ENGLISH_2LETTER_STOPWORDS.has(acr) && !COMMON_SHORT_NOISE.has(acr)) {
            acronyms.add(acr);
          }
        };
        addAcronym(contentWords);
        if (contentWords.length >= 3) {
          addAcronym(contentWords.slice(0, 2));
        }
        const nonArticleRaw = rawTokens.filter(
          (w) => w.length >= 2 && !['and', 'of', 'for', 'the', 'to', 'in', 'on', 'at', 'with', 'from', 'into', 'an', 'or', 'by'].includes(w)
        );
        addAcronym(nonArticleRaw);

        const bigrams = new Set();
        for (let i = 0; i < contentWords.length - 1; i++) {
          bigrams.add(`${contentWords[i]} ${contentWords[i + 1]}`);
        }

        return {
          code,
          shortname: shortRaw,
          fullname: fullRaw,
          contentWords,
          acronyms: [...acronyms],
          bigrams,
        };
      })
      .filter(Boolean);

    const docFreq = new Map();
    for (const entry of entries) {
      const unique = new Set(entry.contentWords);
      for (const w of unique) {
        docFreq.set(w, (docFreq.get(w) || 0) + 1);
      }
    }
    return { entries, docFreq };
  }

  function matchCourseInText(text, courses = []) {
    const { entries: idx, docFreq } = buildCourseIndex(courses);
    const rawStr = String(text || '');

    // 1. Explicit course:CODE, in:CODE, or #CODE
    const explicitTag = rawStr.match(/(?:^|\s)(?:course:|in:|#)([A-Za-z]{2,5}-?\d{3,4}[A-Za-z]?|[A-Za-z0-9_-]{3,16})(?=\s|$)/i);
    if (explicitTag) {
      const token = explicitTag[1];
      const norm = extractBaseCourseCode(token);
      const found = idx.find(
        (c) => c.code.toLowerCase() === norm.toLowerCase() || c.shortname.toLowerCase().includes(token.toLowerCase())
      );
      return {
        code: found ? found.code : norm,
        stripPattern: explicitTag[0],
        matchedFrom: 'tag',
        fullname: found?.fullname || '',
      };
    }

    // 2A. Course code matching an enrolled course (allows optional space/dash like "IT 6011" or "IT6011")
    const enrolledCodeRe = /(?:^|\s)([A-Za-z]{2,5}\s?-?\s?\d{3,4}[A-Za-z]?)(?=\s|$|[.,!?;:])/g;
    let mCode;
    while ((mCode = enrolledCodeRe.exec(rawStr)) !== null) {
      const norm = extractBaseCourseCode(mCode[1]);
      const found = idx.find((c) => c.code.toLowerCase() === norm.toLowerCase());
      if (found) {
        return {
          code: found.code,
          stripPattern: mCode[0],
          matchedFrom: 'code',
          fullname: found.fullname,
        };
      }
    }

    // 2B. Un-enrolled explicit course code (no space allowed, exclude "lab101"/"page250"/"room204")
    const strictCodeRe = /(?:^|\s)([A-Za-z]{2,5}-?\d{3,4}[A-Za-z]?)(?=\s|$|[.,!?;:])/g;
    while ((mCode = strictCodeRe.exec(rawStr)) !== null) {
      const rawTok = mCode[1];
      const prefixLetters = rawTok.match(/^([A-Za-z]+)/)?.[1]?.toLowerCase() || '';
      if (NON_COURSE_CODE_PREFIXES.has(prefixLetters)) continue;
      // Require either 4 digits (IT7001), dash (CS-101), or uppercase prefix (CS101) for 3-digit codes
      const hasFourDigits = /\d{4}/.test(rawTok);
      const hasDash = rawTok.includes('-');
      const isUpper = /^[A-Z]{2,5}\d{3,4}[A-Z]?$/.test(rawTok);
      if (!hasFourDigits && !hasDash && !isUpper) continue;
      const norm = extractBaseCourseCode(rawTok);
      return {
        code: norm,
        stripPattern: mCode[0],
        matchedFrom: 'code',
        fullname: '',
      };
    }

    // 3. Dynamic title / prefix / fuzzy / acronym matching (zero hardcoded synonym maps)
    const rawParts = rawStr
      .split(/[\s\/\-_,.:;()&+]+/)
      .filter(Boolean);
    const inputWords = [];
    for (let i = 0; i < rawParts.length; i++) {
      const rawTok = rawParts[i];
      const w = rawTok.toLowerCase();
      if (w.length < 2 || /^\d+$/.test(w)) continue;
      if (ENGLISH_2LETTER_STOPWORDS.has(w) || TASK_ACTION_WORDS.has(w)) continue;
      if (w === 'it') {
        const prev = i > 0 ? rawParts[i - 1].toLowerCase() : '';
        const next = i + 1 < rawParts.length ? rawParts[i + 1].toLowerCase() : '';
        if (rawTok === 'it' && (IT_PRONOUN_PREV_WORDS.has(prev) || IT_PRONOUN_NEXT_WORDS.has(next))) {
          continue;
        }
      }
      inputWords.push(w);
    }

    if (!inputWords.length || !idx.length) {
      return { code: '', stripPattern: null, matchedFrom: null, fullname: '' };
    }

    const inputBigrams = new Set();
    for (let i = 0; i < inputWords.length - 1; i++) {
      inputBigrams.add(`${inputWords[i]} ${inputWords[i + 1]}`);
    }

    let best = null;
    for (const c of idx) {
      let score = 0;
      const matchedDistinct = new Set();

      for (const tok of inputWords) {
        const tokStem = stripPlural(tok);
        let tokBest = 0;
        let matchedKey = '';

        // Check exact content words
        for (const w of c.contentWords) {
          const wStem = stripPlural(w);
          if (tok === w || tokStem === wStem) {
            const basePts = w.length <= 3 ? 5.5 : 6.0;
            const uniqBonus = docFreq.get(w) === 1 ? 1.5 : 0;
            const pts = basePts + uniqBonus;
            if (pts > tokBest) {
              tokBest = pts;
              matchedKey = `d:${w}`;
            }
          }
        }

        // Check generated acronyms (e.g. "os", "it", "hrm", "dbms")
        if (tokBest < 5.0 && c.acronyms.includes(tok)) {
          tokBest = 5.0;
          matchedKey = `a:${tok}`;
        }

        // Dynamic prefix match on all content words (e.g. "info" -> "information", "sec" -> "security", "eco" -> "economics")
        if (tokBest === 0 && tok.length >= 3 && !(tok.length === 3 && COMMON_SHORT_NOISE.has(tok))) {
          for (const w of c.contentWords) {
            if (w.length > tok.length && (w.startsWith(tok) || (tokStem.length >= 3 && w.startsWith(tokStem)))) {
              const pts = tok.length >= 4 ? 4.5 : 4.0;
              if (pts > tokBest) {
                tokBest = pts;
                matchedKey = `d:${w}`;
              }
            }
          }
        }

        // 1-edit typo tolerance on content words (length >= 5, same initial)
        if (tokBest === 0 && tok.length >= 5) {
          for (const w of c.contentWords) {
            if (w.length >= 5 && w[0] === tok[0] && editDistanceMax1(tok, w) <= 1) {
              tokBest = 4.0;
              matchedKey = `d:${w}`;
              break;
            }
          }
        }

        if (tokBest > 0 && !matchedDistinct.has(matchedKey)) {
          matchedDistinct.add(matchedKey);
          score += tokBest;
        }
      }

      if (matchedDistinct.size >= 2) {
        score += 3.0;
      }
      for (const bg of c.bigrams) {
        if (inputBigrams.has(bg)) {
          score += 2.0;
          break;
        }
      }

      if (score >= 4.0) {
        if (
          !best ||
          score > best.score ||
          (score === best.score && matchedDistinct.size > best.matchedCount)
        ) {
          best = {
            code: c.code,
            score,
            matchedCount: matchedDistinct.size,
            fullname: c.fullname,
          };
        }
      }
    }

    if (best) {
      return { code: best.code, stripPattern: null, matchedFrom: 'nickname', fullname: best.fullname };
    }
    return { code: '', stripPattern: null, matchedFrom: null, fullname: '' };
  }

  // =========================================================================
  // NATURAL-LANGUAGE TASK & EXAM PARSER
  // =========================================================================
  function parseSpotlightTaskInput(body, { forceExam = false, courses = [], now = new Date() } = {}) {
    const refNow = now instanceof Date && !Number.isNaN(now.getTime()) ? new Date(now.getTime()) : new Date();
    let working = ` ${String(body || '').trim()} `;

    // 1. Priority extraction
    let priority = 'normal';
    const highPatterns = [
      /(?:^|\s)(?:!high|!urgent|!!+|p1|prio(?:rity)?:\s*high|high\s+priority|\burgent\b|\basap\b)(?=\s|$|[.,!?;:])/i,
      /(?:,\s*|\s+-\s+|\s+)(?:priority\s+high|high\s+prio)(?=\s|$|[.,!?;:])/i,
    ];
    const lowPatterns = [
      /(?:^|\s)(?:!low|p3|prio(?:rity)?:\s*low|low\s+priority)(?=\s|$|[.,!?;:])/i,
      /(?:,\s*|\s+-\s+|\s+)(?:priority\s+low|low\s+prio)(?=\s|$|[.,!?;:])/i,
    ];
    const normPatterns = [
      /(?:^|\s)(?:!normal|!medium|p2|prio(?:rity)?:\s*(?:normal|medium)|(?:normal|medium)\s+priority)(?=\s|$|[.,!?;:])/i,
    ];

    for (const re of highPatterns) {
      if (re.test(working)) {
        priority = 'high';
        working = working.replace(re, ' ');
      }
    }
    if (priority === 'normal') {
      for (const re of lowPatterns) {
        if (re.test(working)) {
          priority = 'low';
          working = working.replace(re, ' ');
        }
      }
    }
    for (const re of normPatterns) {
      if (re.test(working)) {
        working = working.replace(re, ' ');
      }
    }

    // 2. Time extraction (does NOT match bare numbers like "Lab 5")
    let dueTime = '';
    const ampmRe = /(?:^|\s)(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?=\s|$|[.,!?;:])/i;
    const mAmPm = working.match(ampmRe);
    if (mAmPm) {
      let hr = Number(mAmPm[1]);
      const min = Number(mAmPm[2] || 0);
      const meridiem = mAmPm[3].toLowerCase();
      if (hr >= 1 && hr <= 12 && min >= 0 && min <= 59) {
        if (meridiem === 'pm' && hr < 12) hr += 12;
        if (meridiem === 'am' && hr === 12) hr = 0;
        dueTime = `${pad2(hr)}:${pad2(min)}`;
        working = working.replace(mAmPm[0], ' ');
      }
    }

    if (!dueTime) {
      const h24Re = /(?:^|\s)(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s|$|[.,!?;:])/;
      const m24 = working.match(h24Re);
      if (m24) {
        dueTime = `${pad2(Number(m24[1]))}:${pad2(Number(m24[2]))}`;
        working = working.replace(m24[0], ' ');
      }
    }

    if (!dueTime) {
      const oclockRe = /(?:^|\s)(?:at\s+)?(\d{1,2})\s+o'?clock(?=\s|$|[.,!?;:])/i;
      const mOclock = working.match(oclockRe);
      if (mOclock) {
        const hr = Number(mOclock[1]);
        if (hr >= 1 && hr <= 12) {
          dueTime = `${pad2(hr)}:00`;
          working = working.replace(mOclock[0], ' ');
        }
      }
    }

    let impliedTodayFromTonight = false;
    if (!dueTime) {
      const namedTimeRe = /(?:^|\s)(?:at\s+)?(noon|midnight|eod|end of day|morning|afternoon|evening|tonight)(?=\s|$|[.,!?;:])/i;
      const mNamed = working.match(namedTimeRe);
      if (mNamed) {
        const word = mNamed[1].toLowerCase();
        if (word === 'noon') dueTime = '12:00';
        else if (word === 'midnight') dueTime = '23:59';
        else if (word === 'eod' || word === 'end of day') dueTime = '17:00';
        else if (word === 'morning') dueTime = '09:00';
        else if (word === 'afternoon') dueTime = '14:00';
        else if (word === 'evening') dueTime = '19:00';
        else if (word === 'tonight') {
          dueTime = '21:00';
          impliedTodayFromTonight = true;
        }
        working = working.replace(mNamed[0], ' ');
      }
    }

    const baseDate = new Date(refNow.getFullYear(), refNow.getMonth(), refNow.getDate());

    // 2b. "every monday", "every 2 weeks", "daily": taken out first, so its weekday is not read as a single date.
    const repeating = Repeating.extract(working);
    const repeat = repeating?.repeat || null;
    if (repeating) {
      working = repeating.rest;
      const until = /\s(?:until|till)\s+(.+)$/i.exec(working);
      const end = until && parseSpotlightTaskInput(until[1], { now: refNow });
      if (end?.dueDate) {
        repeat.until = end.dueDate;
        working = `${working.slice(0, until.index)} ${end.title} `;
      }
    }

    // 3. Date extraction (most specific composite phrases FIRST)
    let dueDate = '';
    const WDAY = '(?:monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat|sunday|sun)';
    const MON = '(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)';
    const PREP = '(?:(?:on|by|due|before)\\s+)?';

    // 3A. Ordinal weekday in month: "first sunday next month", "last friday of this month", "2nd monday of jan"
    const ordWeekdayMonthRe = new RegExp(
      `(?:^|\\s)${PREP}(?:the\\s+)?(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|last)\\s+(${WDAY})\\s+(?:(?:of|in)\\s+)?(this\\s+month|next\\s+month|${MON})(?:,?\\s*(\\d{4}))?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    // 3B. Month boundary: "end of next month", "first day of next month", "end of month", "eom", "last day of dec"
    const monthBoundRe = new RegExp(
      `(?:^|\\s)${PREP}(?:the\\s+)?(first|start|beginning|end|last)\\s+(?:day\\s+)?(?:of\\s+)?(?:the\\s+)?(this\\s+month|next\\s+month|month|${MON})(?:,?\\s*(\\d{4}))?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const eomRe = new RegExp(`(?:^|\\s)${PREP}(?:eom|end of month)(?=\\s|$|[.,!?;:])`, 'i');
    // 3C. Weekday + week modifier: "sunday next week", "next week sunday", "friday of this week", "monday in 2 weeks"
    const wdNextWeekRe = new RegExp(
      `(?:^|\\s)${PREP}(${WDAY})\\s+(?:of\\s+)?next\\s+week(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const nextWeekWdRe = new RegExp(
      `(?:^|\\s)${PREP}next\\s+week(?:'s)?\\s+(${WDAY})(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const wdThisWeekRe = new RegExp(
      `(?:^|\\s)${PREP}(${WDAY})\\s+(?:of\\s+)?this\\s+week(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const thisWeekWdRe = new RegExp(
      `(?:^|\\s)${PREP}this\\s+week(?:'s)?\\s+(${WDAY})(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const wdInWeeksRe = new RegExp(
      `(?:^|\\s)${PREP}(${WDAY})\\s+in\\s+(\\d{1,2})\\s+weeks?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    // 3D. Explicit dates
    const isoDateRe = new RegExp(`(?:^|\\s)${PREP}(\\d{4})-(\\d{1,2})-(\\d{1,2})(?=\\s|$|[.,!?;:])`, 'i');
    const monthFirstRe = new RegExp(
      `(?:^|\\s)${PREP}(${MON})\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const dayFirstRe = new RegExp(
      `(?:^|\\s)${PREP}(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MON})(?:,?\\s*(\\d{4}))?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const slashDateRe = new RegExp(
      `(?:^|\\s)${PREP}(?:(part|step|score|grade|page|slide|chapter|q|quiz|lab|task)\\s+)?(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{2,4}))?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    // 3E. Multi-word relative dates
    const dayAfterRe = new RegExp(`(?:^|\\s)${PREP}(?:the\\s+)?day after tomorrow(?=\\s|$|[.,!?;:])`, 'i');
    const weekFromRe = new RegExp(
      `(?:^|\\s)${PREP}(?:a|1)\\s+week\\s+from\\s+(today|tomorrow|tmr|tmrw|${WDAY})(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const inRelRe = new RegExp(
      `(?:^|\\s)${PREP}in\\s+(\\d{1,3})\\s*(days?|weeks?|wks?|months?|mos?)(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const relFromNowRe = new RegExp(
      `(?:^|\\s)${PREP}(\\d{1,3})\\s*(days?|weeks?|wks?|months?|mos?)\\s+(?:from\\s+(?:now|today))(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const plusRelRe = /(?:^|\s)\+(\d{1,3})([dwm])(?=\s|$|[.,!?;:])/i;
    const weekendRe = new RegExp(`(?:^|\\s)${PREP}(?:(this|next)\\s+)?weekend(?=\\s|$|[.,!?;:])`, 'i');
    const eowRe = new RegExp(`(?:^|\\s)${PREP}(?:eow|end of (?:the )?week)(?=\\s|$|[.,!?;:])`, 'i');
    const nextWeekRe = new RegExp(`(?:^|\\s)${PREP}next\\s+week(?=\\s|$|[.,!?;:])`, 'i');
    const nextMonthRe = new RegExp(`(?:^|\\s)${PREP}next\\s+month(?=\\s|$|[.,!?;:])`, 'i');
    // 3F. Simple relative words & bare/this/next weekday
    const relWordRe = new RegExp(`(?:^|\\s)${PREP}(today|tomorrow|tmr|tmrw)(?=\\s|$|[.,!?;:])`, 'i');
    const weekdayRe = new RegExp(`(?:^|\\s)${PREP}(?:(this|next)\\s+)?(${WDAY})(?=\\s|$|[.,!?;:])`, 'i');

    const resolveTargetMonthYear = (spec, explicitYr) => {
      const s = String(spec || '').toLowerCase().trim();
      if (s === 'this month' || s === 'month') {
        return { year: baseDate.getFullYear(), month: baseDate.getMonth() };
      }
      if (s === 'next month') {
        const nm = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 1);
        return { year: nm.getFullYear(), month: nm.getMonth() };
      }
      const mIdx = MONTH_MAP[s];
      if (mIdx === undefined) return null;
      let yr = explicitYr ? Number(explicitYr) : baseDate.getFullYear();
      if (!explicitYr && mIdx < baseDate.getMonth()) yr += 1;
      return { year: yr, month: mIdx };
    };

    if (ordWeekdayMonthRe.test(working)) {
      const m = working.match(ordWeekdayMonthRe);
      const ord = m[1].toLowerCase();
      const targetDow = WEEKDAY_MAP[m[2].toLowerCase()];
      const ym = resolveTargetMonthYear(m[3], m[4]);
      if (ym && targetDow !== undefined) {
        const d = nthWeekdayOfMonth(ym.year, ym.month, targetDow, ord);
        if (d) {
          dueDate = formatIsoDateLocal(d);
          working = working.replace(m[0], ' ');
        }
      }
    } else if (monthBoundRe.test(working)) {
      const m = working.match(monthBoundRe);
      const posWord = m[1].toLowerCase();
      const ym = resolveTargetMonthYear(m[2], m[3]);
      if (ym) {
        const d =
          posWord === 'end' || posWord === 'last'
            ? new Date(ym.year, ym.month + 1, 0)
            : new Date(ym.year, ym.month, 1);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      }
    } else if (eomRe.test(working)) {
      const m = working.match(eomRe);
      const d = new Date(baseDate.getFullYear(), baseDate.getMonth() + 1, 0);
      dueDate = formatIsoDateLocal(d);
      working = working.replace(m[0], ' ');
    } else if (wdNextWeekRe.test(working) || nextWeekWdRe.test(working)) {
      const m = working.match(wdNextWeekRe) || working.match(nextWeekWdRe);
      const targetDow = WEEKDAY_MAP[m[1].toLowerCase()];
      if (targetDow !== undefined) {
        const mon = mondayOfIsoWeek(baseDate);
        const isoTarget = (targetDow + 6) % 7;
        const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 7 + isoTarget);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      }
    } else if (wdThisWeekRe.test(working) || thisWeekWdRe.test(working)) {
      const m = working.match(wdThisWeekRe) || working.match(thisWeekWdRe);
      const targetDow = WEEKDAY_MAP[m[1].toLowerCase()];
      if (targetDow !== undefined) {
        const mon = mondayOfIsoWeek(baseDate);
        const isoTarget = (targetDow + 6) % 7;
        let d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + isoTarget);
        if (d < baseDate) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      }
    } else if (wdInWeeksRe.test(working)) {
      const m = working.match(wdInWeeksRe);
      const targetDow = WEEKDAY_MAP[m[1].toLowerCase()];
      const wks = Number(m[2]);
      if (targetDow !== undefined) {
        const mon = mondayOfIsoWeek(baseDate);
        const isoTarget = (targetDow + 6) % 7;
        const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + wks * 7 + isoTarget);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      }
    } else if (isoDateRe.test(working)) {
      const m = working.match(isoDateRe);
      const yr = Number(m[1]);
      const mon = Number(m[2]);
      const day = Number(m[3]);
      const d = new Date(yr, mon - 1, day);
      if (d.getFullYear() === yr && d.getMonth() === mon - 1 && d.getDate() === day) {
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      }
    } else if (monthFirstRe.test(working)) {
      const m = working.match(monthFirstRe);
      const mon = MONTH_MAP[m[1].toLowerCase()];
      const day = Number(m[2]);
      let yr = m[3] ? Number(m[3]) : baseDate.getFullYear();
      if (mon !== undefined && day >= 1 && day <= 31) {
        let d = new Date(yr, mon, day);
        if (d.getMonth() === mon) {
          if (!m[3] && d < baseDate) d = new Date(yr + 1, mon, day);
          dueDate = formatIsoDateLocal(d);
          working = working.replace(m[0], ' ');
        }
      }
    } else if (dayFirstRe.test(working)) {
      const m = working.match(dayFirstRe);
      const day = Number(m[1]);
      const mon = MONTH_MAP[m[2].toLowerCase()];
      let yr = m[3] ? Number(m[3]) : baseDate.getFullYear();
      if (mon !== undefined && day >= 1 && day <= 31) {
        let d = new Date(yr, mon, day);
        if (d.getMonth() === mon) {
          if (!m[3] && d < baseDate) d = new Date(yr + 1, mon, day);
          dueDate = formatIsoDateLocal(d);
          working = working.replace(m[0], ' ');
        }
      }
    } else if (slashDateRe.test(working)) {
      const m = working.match(slashDateRe);
      if (!m[1]) {
        const day = Number(m[2]);
        const mon = Number(m[3]);
        let yr = m[4] ? Number(m[4]) : baseDate.getFullYear();
        if (yr < 100) yr += 2000;
        if (mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
          let d = new Date(yr, mon - 1, day);
          if (d.getMonth() === mon - 1 && d.getDate() === day) {
            if (!m[4] && d < baseDate) d = new Date(yr + 1, mon - 1, day);
            dueDate = formatIsoDateLocal(d);
            working = working.replace(m[0], ' ');
          }
        }
      }
    }

    if (!dueDate) {
      if (dayAfterRe.test(working)) {
        const m = working.match(dayAfterRe);
        const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 2);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (weekFromRe.test(working)) {
        const m = working.match(weekFromRe);
        const anchor = m[1].toLowerCase();
        let d;
        if (anchor === 'today') {
          d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 7);
        } else if (anchor === 'tomorrow' || anchor === 'tmr' || anchor === 'tmrw') {
          d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 8);
        } else {
          const targetDow = WEEKDAY_MAP[anchor];
          let delta = (targetDow - baseDate.getDay() + 7) % 7;
          if (delta === 0) delta = 7;
          d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + delta + 7);
        }
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (inRelRe.test(working) || relFromNowRe.test(working)) {
        const m = working.match(inRelRe) || working.match(relFromNowRe);
        const n = Number(m[1]);
        const unit = m[2].toLowerCase();
        const d = unit.startsWith('m')
          ? addMonthsClamped(baseDate, n)
          : new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + n * (unit.startsWith('w') ? 7 : 1));
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (plusRelRe.test(working)) {
        const m = working.match(plusRelRe);
        const n = Number(m[1]);
        const u = m[2].toLowerCase();
        const d =
          u === 'm'
            ? addMonthsClamped(baseDate, n)
            : new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + n * (u === 'w' ? 7 : 1));
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (weekendRe.test(working)) {
        const m = working.match(weekendRe);
        const modWord = String(m[1] || '').toLowerCase();
        const mon = mondayOfIsoWeek(baseDate);
        const offsetDays = modWord === 'next' ? 12 : 5; // Saturday of this/next ISO week
        let d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + offsetDays);
        if (!modWord && d < baseDate) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (eowRe.test(working)) {
        const m = working.match(eowRe);
        const mon = mondayOfIsoWeek(baseDate);
        let d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6); // Sunday of current week
        if (d < baseDate) d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (nextWeekRe.test(working)) {
        const m = working.match(nextWeekRe);
        const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + 7);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (nextMonthRe.test(working)) {
        const m = working.match(nextMonthRe);
        const d = addMonthsClamped(baseDate, 1);
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (relWordRe.test(working)) {
        const m = working.match(relWordRe);
        const w = m[1].toLowerCase();
        const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + (w === 'today' ? 0 : 1));
        dueDate = formatIsoDateLocal(d);
        working = working.replace(m[0], ' ');
      } else if (weekdayRe.test(working)) {
        const m = working.match(weekdayRe);
        const targetDow = WEEKDAY_MAP[m[2].toLowerCase()];
        if (targetDow !== undefined) {
          let delta = (targetDow - baseDate.getDay() + 7) % 7;
          if (delta === 0) delta = 7;
          const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + delta);
          dueDate = formatIsoDateLocal(d);
          working = working.replace(m[0], ' ');
        }
      }
    }

    if (!dueDate && impliedTodayFromTonight) {
      dueDate = formatIsoDateLocal(baseDate);
    }
    if (!dueDate && repeat) dueDate = Repeating.firstDay(repeat, dueTime, refNow);

    // 4. Course extraction (code or dynamic title/prefix/acronym/fuzzy match)
    const courseMatch = matchCourseInText(working, courses);
    const courseCode = courseMatch.code || '';
    if (courseMatch.stripPattern) {
      const cleanLeftover = working.replace(courseMatch.stripPattern, ' ').replace(/\s+/g, ' ').trim();
      if (cleanLeftover.length > 0) {
        working = ` ${cleanLeftover} `;
      }
    }

    // 5. Exam keyword auto-detection
    const examKeywordRe = /\b(exam|exams|midterm|mid-term|midterms|final|finals|viva|mock\s+exam|lab\s+exam|practical\s+exam|oral\s+exam)\b/i;
    const keywordExam = examKeywordRe.test(body) || examKeywordRe.test(working);
    const isExam = Boolean(forceExam || keywordExam);
    const examDetectedBy = forceExam ? 'command' : keywordExam ? 'keyword' : null;

    // 6. Clean dangling prepositions / connectors iteratively
    let title = working.replace(/\s+/g, ' ').trim();
    let prevTitle = '';
    while (title && title !== prevTitle) {
      prevTitle = title;
      title = title
        .replace(/^(?:at|on|by|due|before|for|of|in|[-,:;]+)\s+/i, '')
        .replace(/\s+(?:at|on|by|due|before|for|of|in|[-,:;]+)$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
    }

    if (!title && courseCode) {
      title = isExam ? `${courseCode} Exam` : `${courseCode} Task`;
    }
    if (title) {
      title = title.charAt(0).toUpperCase() + title.slice(1);
    }

    return {
      title,
      courseCode,
      courseName: courseMatch.fullname || '',
      dueDate,
      dueTime,
      priority,
      isExam,
      examDetectedBy,
      ...(repeat ? { repeat } : {}),
    };
  }

  // =========================================================================
  // NATURAL-LANGUAGE POMODORO PARSER
  // =========================================================================
  function clampNum(v, min, max, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, Math.round(n)));
  }

  function parseUnitDurationToMinutes(numStr, unitStr) {
    const n = Number(numStr);
    if (!Number.isFinite(n) || n <= 0) return null;
    const u = String(unitStr || '').toLowerCase();
    if (u.startsWith('h')) return Math.round(n * 60);
    return Math.round(n);
  }

  function parseSpotlightPomoInput(body, savedConfig = {}) {
    const base = {
      focus_minutes: clampNum(savedConfig.focus_minutes, 1, 180, 25),
      short_break_minutes: clampNum(savedConfig.short_break_minutes, 1, 60, 5),
      long_break_minutes: clampNum(savedConfig.long_break_minutes, 1, 90, 15),
      cycles_before_long_break: clampNum(savedConfig.cycles_before_long_break, 1, 12, 4),
    };

    let working = ` ${String(body || '').trim()} `;
    let presetName = '';
    let focus_minutes = base.focus_minutes;
    let short_break_minutes = base.short_break_minutes;
    let long_break_minutes = base.long_break_minutes;
    let cycles_before_long_break = base.cycles_before_long_break;
    let focusExplicit = false;

    const DUR_UNIT = '(?:h|hr|hrs|hour|hours|m|min|mins|minute|minutes)';
    const LB_KW = '(?:long\\s+(?:break|rest|pause|off)|long|lb)';
    const SB_KW = '(?:short\\s+(?:break|rest|pause|off)|break|rest|pause|off|cooldown|chill|sb)';
    const FOC_KW = '(?:focus|study|work|on)';

    // 1. Presets (guarded against "deep learning", "deep dive", "sprint planning", etc.)
    const presetRe = /(?:^|\s)(classic|deep|sprint)(?:\s+(?:mode|preset))?(?!\s+(?:learning|neural|dive|planning|retro|review|music|literature|history|work|thoughts|thinking))(?=\s|$|[.,!?;:])/i;
    const mPreset = working.match(presetRe);
    if (mPreset) {
      const p = mPreset[1].toLowerCase();
      if (p === 'classic') {
        focus_minutes = 25;
        short_break_minutes = 5;
        long_break_minutes = 15;
        presetName = 'Classic';
      } else if (p === 'deep') {
        focus_minutes = 50;
        short_break_minutes = 10;
        long_break_minutes = 20;
        presetName = 'Deep';
      } else if (p === 'sprint') {
        focus_minutes = 15;
        short_break_minutes = 3;
        long_break_minutes = 10;
        presetName = 'Sprint';
      }
      focusExplicit = true;
      working = working.replace(mPreset[0], ' ');
    }

    // 2. Slash timings: 50/10, 50/10/20, 50m/10m, 25m / 5m / 15m
    const slashRe = /(?:^|\s)(\d{1,3})\s*(?:m|min|mins)?\s*\/\s*(\d{1,2})\s*(?:m|min|mins)?(?:\s*\/\s*(\d{1,2})\s*(?:m|min|mins)?)?(?=\s|$|[.,!?;:])/i;
    const mSlash = working.match(slashRe);
    if (mSlash) {
      focus_minutes = clampNum(mSlash[1], 1, 180, focus_minutes);
      short_break_minutes = clampNum(mSlash[2], 1, 60, short_break_minutes);
      if (mSlash[3]) {
        long_break_minutes = clampNum(mSlash[3], 1, 90, long_break_minutes);
      }
      focusExplicit = true;
      presetName = '';
      working = working.replace(mSlash[0], ' ');
    }

    // 3. Cycles: "4 cycles", "cycles 4", "4x", "x4", "4 rounds"
    const cyclesPostRe = /(?:^|\s)(?:(?:and|with)\s+)?(\d{1,2})\s*(?:cycles?|rounds?|sessions?|x)(?=\s|$|[.,!?;:])/i;
    const cyclesPreRe = /(?:^|\s)(?:(?:and|with)\s+)?(?:cycles?|rounds?|x)\s*[:=]?\s*(\d{1,2})(?=\s|$|[.,!?;:])/i;
    const mCycPost = working.match(cyclesPostRe);
    const mCycPre = !mCycPost ? working.match(cyclesPreRe) : null;
    if (mCycPost) {
      cycles_before_long_break = clampNum(mCycPost[1], 1, 12, cycles_before_long_break);
      working = working.replace(mCycPost[0], ' ');
    } else if (mCycPre) {
      cycles_before_long_break = clampNum(mCycPre[1], 1, 12, cycles_before_long_break);
      working = working.replace(mCycPre[0], ' ');
    }

    // 4. Long break BEFORE short break (e.g. "20m long rest", "long break 20", "lb 25")
    const lbPreRe = new RegExp(
      `(?:^|\\s)(?:(?:and|with)\\s+)?${LB_KW}\\s*(?:of|:|=)?\\s*(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const lbPostRe = new RegExp(
      `(?:^|\\s)(?:(?:and|with)\\s+)?(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})?\\s*${LB_KW}(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const mLbPre = working.match(lbPreRe);
    const mLbPost = !mLbPre ? working.match(lbPostRe) : null;
    if (mLbPre) {
      const mins = parseUnitDurationToMinutes(mLbPre[1], mLbPre[2]);
      if (mins !== null) {
        long_break_minutes = clampNum(mins, 1, 90, long_break_minutes);
        presetName = '';
        working = working.replace(mLbPre[0], ' ');
      }
    } else if (mLbPost) {
      const mins = parseUnitDurationToMinutes(mLbPost[1], mLbPost[2]);
      if (mins !== null) {
        long_break_minutes = clampNum(mins, 1, 90, long_break_minutes);
        presetName = '';
        working = working.replace(mLbPost[0], ' ');
      }
    }

    // 5. Short break BEFORE focus (e.g. "10 minutes rest", "rest 10m", "5m off", "10 min break")
    const sbPostRe = new RegExp(
      `(?:^|\\s)(?:(?:and|with)\\s+)?(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})?\\s*${SB_KW}(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const sbPreRe = new RegExp(
      `(?:^|\\s)(?:(?:and|with)\\s+)?${SB_KW}\\s*(?:of|:|=)?\\s*(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const mSbPost = working.match(sbPostRe);
    const mSbPre = !mSbPost ? working.match(sbPreRe) : null;
    if (mSbPost) {
      const mins = parseUnitDurationToMinutes(mSbPost[1], mSbPost[2]);
      if (mins !== null) {
        short_break_minutes = clampNum(mins, 1, 60, short_break_minutes);
        presetName = '';
        working = working.replace(mSbPost[0], ' ');
      }
    } else if (mSbPre) {
      const mins = parseUnitDurationToMinutes(mSbPre[1], mSbPre[2]);
      if (mins !== null) {
        short_break_minutes = clampNum(mins, 1, 60, short_break_minutes);
        presetName = '';
        working = working.replace(mSbPre[0], ' ');
      }
    }

    // 6. Focus duration (composite "1h 30m", labeled "focus 45", "20 minutes focus", or unit "20 minutes", "1.5 hours")
    const focusCompositeRe = new RegExp(
      `(?:^|\\s)(?:${FOC_KW}\\s*(?:for|of|:|=)?\\s*)?(\\d+)\\s*(?:h|hr|hrs|hour|hours)\\s*(?:and\\s+)?(\\d{1,2})\\s*(?:m|min|mins|minute|minutes)?(?:\\s+${FOC_KW})?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const focusPreLabelRe = new RegExp(
      `(?:^|\\s)${FOC_KW}\\s*(?:for|of|:|=)?\\s*(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})?(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const focusPostLabelRe = new RegExp(
      `(?:^|\\s)(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})?\\s*${FOC_KW}(?=\\s|$|[.,!?;:])`,
      'i'
    );
    const focusUnitOnlyRe = new RegExp(
      `(?:^|\\s)(\\d+(?:\\.\\d+)?)\\s*(${DUR_UNIT})(?=\\s|$|[.,!?;:])`,
      'i'
    );

    const mComp = working.match(focusCompositeRe);
    if (mComp) {
      const mins = Number(mComp[1]) * 60 + Number(mComp[2]);
      focus_minutes = clampNum(mins, 1, 180, focus_minutes);
      focusExplicit = true;
      presetName = '';
      working = working.replace(mComp[0], ' ');
    } else {
      const mPre = working.match(focusPreLabelRe);
      const mPost = !mPre ? working.match(focusPostLabelRe) : null;
      const mUnit = !mPre && !mPost ? working.match(focusUnitOnlyRe) : null;
      const matched = mPre || mPost || mUnit;
      if (matched) {
        const mins = parseUnitDurationToMinutes(matched[1], matched[2]);
        if (mins !== null) {
          focus_minutes = clampNum(mins, 1, 180, focus_minutes);
          focusExplicit = true;
          presetName = '';
          working = working.replace(matched[0], ' ');
        }
      }
    }

    // 7. Leading bare number fallback for focus minutes (e.g. "+pomo 45 IT7001", avoids "week 4" or "chapter 3")
    if (!focusExplicit) {
      const bareNumRe = /^\s*(\d{1,3})(?=\s|$)/;
      const mBare = working.match(bareNumRe);
      if (mBare) {
        const val = Number(mBare[1]);
        if (val >= 1 && val <= 180) {
          focus_minutes = val;
          focusExplicit = true;
          presetName = '';
          working = working.replace(mBare[0], ' ');
        }
      }
    }

    // 8. Clean goal label: strip leftover connectors & intent intros like "to study for", "for", "goal:"
    let label = working.replace(/\s+/g, ' ').trim();
    const introCleanRe = /^(?:and|with|then|&|,|-|:|;|goal\s*:?|to\s+study(?:\s+for)?|to\s+revise(?:\s+for)?|to\s+focus(?:\s+on)?|to\s+work(?:\s+on)?|to\s+prepare(?:\s+for)?|to\s+review|studying(?:\s+for)?|revising(?:\s+for)?|focusing(?:\s+on)?|working(?:\s+on)?|preparing(?:\s+for)?|for|on|about)\s+/i;
    let prevLabel = '';
    while (label && label !== prevLabel) {
      prevLabel = label;
      label = label
        .replace(introCleanRe, '')
        .replace(/\s+(?:and|with|for|on|[,&\-:;]+)$/i, '')
        .trim();
    }
    label = label.slice(0, 60).trim();
    if (label) {
      label = label.charAt(0).toUpperCase() + label.slice(1);
    }

    return {
      label,
      presetName,
      focus_minutes,
      short_break_minutes,
      long_break_minutes,
      cycles_before_long_break,
    };
  }

  const api = {
    SPOTLIGHT_SCOPES,
    parseSpotlightQuery,
    applyFilterTokenToQuery,
    detectSpotlightCommand,
    parseSpotlightTaskInput,
    parseSpotlightPomoInput,
    buildCourseIndex,
    matchCourseInText,
  };

  global.PolyKitSpotlight = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/help/icons.js */
// Line icons for the docs (24 px grid, drawn with the text colour). Fixed strings, never user text.
(function attachPolyKitHelpIcons(pkRoot) {
  'use strict';
  const PATHS = {
    spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 1.8 1.8.7-1.8.7L19 21l-.7-1.8-1.8-.7 1.8-.7z"/>',
    key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3M14 9l2 2"/>',
    compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    gift: '<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12M12 8c-1-3-5-4-5-1.5S10 8 12 8zM12 8c1-3 5-4 5-1.5S14 8 12 8z"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    widget: '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M3.5 10h17M10 10v10.5"/>',
    kip: '<rect x="4" y="4" width="16" height="13" rx="3"/><path d="M9 21h6M12 17v4"/><circle cx="9.5" cy="10.5" r="1"/><circle cx="14.5" cy="10.5" r="1"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 01-8 0z"/><path d="M8 6H4.5a3 3 0 003.5 4M16 6h3.5a3 3 0 01-3.5 4M12 13v4M8.5 20h7M10 17h4"/>',
    timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.5 1.5M9.5 2.5h5"/>',
    check: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8 12.5l3 3 5-6"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    book: '<path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13"/>',
    repeat: '<path d="M4 12a8 8 0 0114-5.3L20 9M20 4v5h-5M20 12a8 8 0 01-14 5.3L4 15M4 20v-5h5"/>',
    stack: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    shapes: '<circle cx="7.5" cy="7.5" r="4"/><rect x="13" y="13" width="7.5" height="7.5" rx="1.5"/><path d="M17 3l4 7h-8z"/>',
    exam: '<path d="M6 3.5h9l3.5 3.5v13.5H6z"/><path d="M9 11h6M9 14.5h6M9 18h3"/>',
    notebook: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 3.5v17M12 8h4M12 11.5h4"/>',
    pen: '<path d="M4 20l4.5-1L19 8.5a2.1 2.1 0 00-3-3L5.5 16zM14 7.5l3 3"/>',
    cards: '<rect x="3.5" y="6" width="13" height="14" rx="2"/><path d="M8 3.5h10.5a2 2 0 012 2V17"/>',
    link: '<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>',
    export: '<path d="M12 15V3.5M7.5 8L12 3.5 16.5 8"/><path d="M4.5 14v5a1.5 1.5 0 001.5 1.5h12a1.5 1.5 0 001.5-1.5v-5"/>',
    cap: '<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.5v4.5c3 2 8 2 11 0v-4.5M21.5 9.5v5"/>',
    vault: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="12" cy="12" r="3.5"/><path d="M12 8.5V7M12 17v-1.5M15.5 12H17M7 12h1.5"/>',
    upload: '<path d="M12 16V4.5M7.5 9L12 4.5 16.5 9"/><path d="M4.5 15v3.5A2 2 0 006.5 20.5h11a2 2 0 002-2V15"/>',
    chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.7-3.5 3.3-5.5 6.5-5.5s5.8 2 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18.5 14.8c1.6.8 2.7 2.6 3 5.2"/>',
    puzzle: '<path d="M10 3.5h4v3a2 2 0 104 0v-3h2.5v6h-3a2 2 0 100 4h3V20.5h-6v-3a2 2 0 10-4 0v3H3.5v-6h3a2 2 0 100-4h-3v-7z"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L20 20"/>',
    keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7.5 14h9"/>',
    bridge: '<path d="M3 17c3-6 15-6 18 0"/><path d="M3 17h18M7 13.5V17M12 12v5M17 13.5V17"/>',
    tools: '<path d="M14.5 6.5a4 4 0 00-5.3 5.3L4 17l3 3 5.2-5.2a4 4 0 005.3-5.3l-2.5 2.5-2.5-.5-.5-2.5z"/>',
    magic: '<path d="M4 20L16 8M14 6l2-2 4 4-2 2z"/><path d="M6 4v3M4.5 5.5h3M18 15v3M16.5 16.5h3"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    shield: '<path d="M12 3l7.5 3v6c0 4.5-3.2 7.8-7.5 9-4.3-1.2-7.5-4.5-7.5-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    scroll: '<path d="M7 3.5h11a2 2 0 012 2V8h-4M7 3.5a2 2 0 00-2 2V18.5a2 2 0 002 2h9a2 2 0 002-2V8"/><path d="M9 9.5h5M9 13h5M9 16.5h3"/>',
    open: '<path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 14v4.5a2 2 0 01-2 2H5.5a2 2 0 01-2-2V8a2 2 0 012-2H10"/>',
    arrowLeft: '<path d="M19.5 12h-15M10 6.5L4.5 12l5.5 5.5"/>',
    arrowRight: '<path d="M4.5 12h15M14 6.5l5.5 5.5-5.5 5.5"/>',
    play: '<path d="M8 5.5v13l10.5-6.5z"/>',
    pause: '<path d="M8.5 5.5v13M15.5 5.5v13"/>',
    replay: '<path d="M4 12a8 8 0 108-8 8.2 8.2 0 00-6 2.7"/><path d="M4 3.5v4.5h4.5"/>',
    tip: '<path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z"/>',
    note: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>',
    warn: '<path d="M12 3.5l9.5 16.5h-19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
  };
  const svg = (name, size = 18) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name] || PATHS.spark}</svg>`;
  const api = { PATHS, svg, has: (name) => Boolean(PATHS[name]) };
  pkRoot.PolyKitHelpIcons = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/help/showcase/stage.js */
// Live demos for the docs: a small player that runs a demo's timeline with requestAnimationFrame, loops it, pauses
// it while it is off screen, and honours reduced motion (a still frame until you press play). Demos are drawn from
// the app's own parts and assets, never from video files.
//
// A demo registers a factory: PolyKitHelpShowcase.define(id, (host, ctx) => ({ duration, frame(t, dt), reset(),
// poster, destroy() })). `host` is a fixed-size stage (WIDTH x HEIGHT design pixels) that the player scales to fit.
// At the end of a loop the player holds the last frame, then fades the stage out and back in on frame 0, so a demo that
// ends somewhere other than where it began never jumps. A demo whose last frame already matches its first can return
// `seamless: true` to skip the fade.
(function attachPolyKitHelpShowcase(pkRoot) {
  'use strict';
  const Icons = pkRoot.PolyKitHelpIcons;
  const factories = Object.create(null);
  const controllers = new WeakMap();
  const WIDTH = 720;
  const HEIGHT = 450;
  const LOOP_GAP_MS = 900;

  function define(id, factory) {
    factories[id] = factory;
  }
  const has = (id) => Boolean(factories[id]);
  const ids = () => Object.keys(factories);

  // ---------------------------------------------------------------- motion helpers (pure)
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const span = (t, from, to) => clamp01((t - from) / (to - from));
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeIn = (t) => t * t * t;
  /** A damped spring from 0 to 1 over `t` ms (overshoots a little, like the app's spring curves). */
  const spring = (t, { stiffness = 180, damping = 14 } = {}) => {
    if (t <= 0) return 0;
    const s = t / 1000;
    const w = Math.sqrt(stiffness);
    const z = damping / (2 * w);
    if (z >= 1) return 1 - Math.exp(-w * s) * (1 + w * s);
    const wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + (z * w / wd) * Math.sin(wd * s));
  };
  const quad = (a, c, b, t) => ({
    x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
    y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y,
  });
  const mixP = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
  const motion = { clamp01, lerp, span, easeInOut, easeOut, easeIn, spring, quad, mixP };

  const reduceMotion = () => Boolean(pkRoot.matchMedia && pkRoot.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /**
   * Mounts demo `id` into `figure` (an empty element). Returns { play, pause, replay, destroy } or null when the demo
   * is not loaded.
   */
  function mount(id, figure, ctx = {}) {
    const factory = factories[id];
    if (!factory || !figure) return null;
    const doc = figure.ownerDocument;

    figure.classList.add('pk-show');
    figure.innerHTML = `
      <div class="pk-show-viewport"><div class="pk-show-stage" aria-hidden="true"></div></div>
      <div class="pk-show-controls">
        <button type="button" class="pk-show-btn" data-show="toggle" aria-label="Pause the demo">${Icons ? Icons.svg('pause', 15) : ''}</button>
        <button type="button" class="pk-show-btn" data-show="replay" aria-label="Play the demo from the start">${Icons ? Icons.svg('replay', 15) : ''}</button>
      </div>`;
    const viewport = figure.querySelector('.pk-show-viewport');
    const stage = figure.querySelector('.pk-show-stage');
    const toggle = figure.querySelector('[data-show="toggle"]');
    stage.style.width = `${WIDTH}px`;
    stage.style.height = `${HEIGHT}px`;

    const demo = factory(stage, { ...ctx, motion, WIDTH, HEIGHT });
    let t = 0;
    let last = 0;
    let raf = 0;
    let playing = false;
    let visible = true;
    let wantPlay = !reduceMotion();
    let gapUntil = 0;

    function fit() {
      const w = viewport.clientWidth || WIDTH;
      stage.style.transform = `scale(${(w / WIDTH).toFixed(4)})`;
      viewport.style.height = `${Math.round((w / WIDTH) * HEIGHT)}px`;
    }

    function setToggle() {
      figure.classList.toggle('is-paused', !wantPlay);
      if (!toggle) return;
      toggle.setAttribute('aria-label', wantPlay ? 'Pause the demo' : 'Play the demo');
      if (Icons) toggle.innerHTML = Icons.svg(wantPlay ? 'pause' : 'play', 15);
    }

    function tick(now) {
      raf = 0;
      if (!playing) return;
      const dt = last ? Math.min(64, now - last) : 16;
      last = now;
      if (gapUntil) {
        if (now >= gapUntil) {
          gapUntil = 0;
          t = 0;
          demo.reset?.();
          figure.classList.remove('is-looping');
        }
      } else {
        t += dt;
        if (t >= demo.duration) {
          t = demo.duration;
          gapUntil = now + LOOP_GAP_MS;
          if (!demo.seamless) figure.classList.add('is-looping');
        }
        demo.frame(t, dt);
      }
      raf = pkRoot.requestAnimationFrame(tick);
    }

    function run() {
      const should = wantPlay && visible && !doc.hidden;
      if (should && !playing) {
        playing = true;
        last = 0;
        raf = pkRoot.requestAnimationFrame(tick);
      } else if (!should && playing) {
        playing = false;
        if (raf) pkRoot.cancelAnimationFrame(raf);
        raf = 0;
      }
    }

    function still() {
      // Reduced motion or paused before the first frame: show the demo's poster moment.
      demo.reset?.();
      t = demo.poster ?? Math.round(demo.duration / 2);
      demo.frame(t, 0, { still: true });
    }

    // Paused or replayed in the pause between loops: show a frame, never the faded-out stage.
    function leaveGap() {
      gapUntil = 0;
      figure.classList.remove('is-looping');
    }

    toggle?.addEventListener('click', () => {
      wantPlay = !wantPlay;
      if (!wantPlay) leaveGap();
      setToggle();
      run();
    });
    figure.querySelector('[data-show="replay"]')?.addEventListener('click', () => {
      t = 0;
      leaveGap();
      demo.reset?.();
      demo.frame(0, 0);
      wantPlay = true;
      setToggle();
      run();
    });

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    ro?.observe(viewport);
    const io = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
        visible = entries.some((e) => e.isIntersecting);
        run();
      }, { threshold: 0.15 })
      : null;
    io?.observe(figure);
    const onVis = () => run();
    doc.addEventListener('visibilitychange', onVis);

    fit();
    demo.reset?.();
    if (wantPlay) demo.frame(0, 0);
    else still();
    setToggle();
    run();

    const controller = {
      play() { wantPlay = true; setToggle(); run(); },
      pause() { wantPlay = false; leaveGap(); setToggle(); run(); },
      replay() { figure.querySelector('[data-show="replay"]')?.click(); },
      seek(ms) { t = Math.max(0, Math.min(demo.duration, ms)); leaveGap(); demo.reset?.(); demo.frame(t, 0, { still: true }); },
      destroy() {
        playing = false;
        if (raf) pkRoot.cancelAnimationFrame(raf);
        ro?.disconnect();
        io?.disconnect();
        doc.removeEventListener('visibilitychange', onVis);
        demo.destroy?.();
        controllers.delete(figure);
        figure.innerHTML = '';
      },
    };
    controllers.set(figure, controller);
    return controller;
  }

  /** The player mounted on `figure`, if any (tests and the docs page use it to seek or pause). */
  const controllerFor = (figure) => controllers.get(figure) || null;

  const api = { define, has, ids, mount, controllerFor, motion, WIDTH, HEIGHT };
  pkRoot.PolyKitHelpShowcase = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/help/showcase/kip.js */
// Docs demo "kip-dragout": Kip is pulled out of his card on Today, thrown at the side of the screen, bounces off, lands
// at the bottom, walks, gets petted, opens his round menu and saves a task, then is brought home. Drawn live from the
// app's own parts: his room (kip/room.js), his body on the desktop (kipPet/body.js), his menu (kipPet/poses.js,
// kip/icons.js, 24-kip-pet.css) and his bubble (kip/bubble.js). Motion follows the app's physics
// (src/main/kipPhysics.js): gravity, a 0.42 floor bounce, a squash on every hit, a lean from his speed.
(function attachHelpShowcaseKip(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  const TASK_TEXT = 'Print Sprint 2 brief';
  const T = {
    press: 1200, pop: 1900, wind: 2650, throwAt: 2950, wall: 3510,
    legs: 5500, walkEnd: 6800, rubFrom: 7500, hearts: [7700, 8200, 8700], click: 9200,
    ring: 9430, pick: 10300, type0: 10650, enter: 12000, dockGo: 13000, dockClick: 13900, home: 14650, end: 15900,
  };
  const CHAR_MS = 62;
  const G = 0.0013; // px per ms^2 on this stage (the app's 2600 px/s^2, scaled to the demo's screen)
  const FLOOR_BOUNCE = 0.42;

  const CRISP = 3; // a room is drawn this many times larger than shown, so its pixels stay even at any size

  /**
   * Kip in his room for a demo: `view` is the part of the room that shows, { x, y, w, h } in art pixels. draw() puts
   * it on `screen` (a canvas), nothing until his art has loaded.
   */
  Show.kipRoom = (screen, view, { kip, things = [], sky = 'night' }) => {
    const Art = pkRoot.PolyKitKipArt;
    const art = screen.ownerDocument.createElement('canvas');
    const room = new pkRoot.PolyKitKipRoom.Room(art, kip);
    room.furnish((id) => things.includes(id));
    room.setSky(sky);
    room.setCam({ scale: 1, ...view });
    Object.assign(screen, { width: view.w * CRISP, height: view.h * CRISP });
    let ready = false;
    const draw = () => {
      if (!ready) return;
      room.draw();
      const x = screen.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(art, 0, 0, screen.width, screen.height);
    };
    Promise.all([Art.loadThings(), Art.loadRoom('studio')]).then(() => {
      ready = true;
      draw();
    });
    return { room, draw };
  };

  Show.define('kip-dragout', (host, ctx) => {
    const { motion: M, WIDTH, HEIGHT } = ctx;
    const Poses = pkRoot.PolyKitKipPetPoses;
    const { icon } = pkRoot.PolyKitKipIcons;
    const { Body, STAND, SCALES } = pkRoot.PolyKitKipPetBody;
    const { Kip, FLOOR: FEET } = pkRoot.PolyKitKipSprite;
    const { KIP } = pkRoot.PolyKitKipRoom;
    const { Bubble } = pkRoot.PolyKitKipBubble;
    const mac = ctx.platform === 'darwin';
    const esc = ctx.esc || ((s) => String(s));

    // ---------------------------------------------------------------- geometry (stage px)
    const WORK_BOTTOM = mac ? 404 : 420;
    const WIN = { x: 40, y: mac ? 38 : 30, w: 440, h: 290 };
    const CARD = { x: WIN.x + 200, y: WIN.y + 72, w: 226, h: 138 };
    const S0 = 0.9; // CSS pixels per art pixel in his card, and on this desktop
    const SD = 1.1;
    const HALF = 36; // art pixels from his feet to the middle of him
    const VIEW = { w: Math.round(CARD.w / S0), h: Math.round(CARD.h / S0) }; // the part of his room the card shows
    VIEW.x = Math.round(KIP.x + 52 - VIEW.w / 2);
    VIEW.y = KIP.y + FEET + 24 - VIEW.h;
    const HOME = { x: CARD.x + (KIP.x + 52 - VIEW.x) * S0, y: CARD.y + (KIP.y + FEET - HALF - VIEW.y) * S0 }; // the middle of him in the card
    const FLOOR = WORK_BOTTOM - HALF * SD;
    const WALL = { x: WIDTH - 42 * SD, y: 214 };
    const WIND = { x: 470, y: 236 };
    const BACK = { x: 432, y: 258 };
    const LAND_X = 596;
    const WALK_X = 520;
    const HOLD = 6; // he hangs this far below the pointer when carried

    // ---------------------------------------------------------------- the scene
    const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date());
    host.classList.add('pk-kd');
    host.dataset.os = mac ? 'mac' : 'win';
    host.innerHTML = `
      <div class="pk-kd-world">
        <div class="pk-kd-wall"></div>
        ${mac ? `<div class="pk-kd-menubar"><span class="pk-kd-apple"></span><b>PolyKit</b><span>File</span><span>Edit</span><span>View</span><span>Window</span><span class="pk-kd-clock">${esc(clock)}</span></div>` : ''}
        <div class="pk-kd-window" style="left:${WIN.x}px;top:${WIN.y}px;width:${WIN.w}px;height:${WIN.h}px">
          <div class="pk-kd-titlebar">${mac ? '<i></i><i></i><i></i>' : '<span class="pk-kd-wctl">&#8211;&nbsp;&nbsp;&#9633;&nbsp;&nbsp;&#10005;</span>'}</div>
          <div class="pk-kd-side">
            <div class="pk-kd-brand"><img src="${PK_ASSETS}/icon.png" alt="" /><span></span></div>
            <i class="is-on"></i><i></i><i></i><i></i><i></i><i></i>
          </div>
          <div class="pk-kd-main">
            <div class="pk-kd-kicker"></div>
            <div class="pk-kd-hello">Good evening</div>
            <div class="pk-kd-tiles"><div><span>DUE THIS WEEK</span><b class="pk-kd-due">5</b></div><div><span>NEXT CLASS</span><b>IT6012</b></div></div>
            <div class="pk-kd-lines"><i></i><i></i><i></i></div>
          </div>
          <div class="pk-kd-card" style="left:${CARD.x - WIN.x}px;top:${CARD.y - WIN.y}px;width:${CARD.w}px;height:${CARD.h.toFixed(1)}px">
            <canvas class="pk-kd-room"></canvas>
            <div class="pk-kd-out"><p>Kip is out on your desktop</p><span class="pk-kd-btn" data-kd="dock">Bring him home</span></div>
          </div>
        </div>
        <div class="pk-kd-bar">${mac ? '<div class="pk-kd-dock"><i></i><i></i><img src="${PK_ASSETS}/icon.png" alt="" /><i></i><i></i></div>' : `<div class="pk-kd-taskicons"><i></i><i></i><img src="${PK_ASSETS}/icon.png" alt="" /><i></i></div><span class="pk-kd-clock">${esc(clock)}</span>`}</div>
        <div class="pk-kd-pet">
          <div class="pk-kip-pet-root">
            <canvas class="pet-kip"></canvas>
            <div class="pet-petals" role="presentation"></div>
          </div>
        </div>
        <div class="pk-kd-input"><div class="pk-kd-field"><span class="pk-kd-typed"></span><i class="pk-kd-caret"></i><span class="pk-kd-ph">New task, then Enter</span></div></div>
        <div class="pk-kd-cursor"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg><span class="pk-kd-ring"></span></div>
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-kd-world');
    const card = $('.pk-kd-card');
    const petBox = $('.pk-kd-pet');
    const ring = $('.pet-petals');
    const input = $('.pk-kd-input');
    const typed = $('.pk-kd-typed');
    const cursorEl = $('.pk-kd-cursor');
    const dueEl = $('.pk-kd-due');
    const kicker = $('.pk-kd-kicker');
    kicker.textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase();

    // One Kip: in his room while he is home, on the desktop while he is out.
    const kipper = new Kip({ channels: pkRoot.PolyKitKipChannels });
    const { room, draw: drawRoom } = Show.kipRoom($('.pk-kd-room'), VIEW, { kip: kipper, things: ['succulent_1', 'kit', 'desk_mat_accent'] });
    const body = new Body($('.pet-kip'), kipper);
    body.setSize('small');
    const bubble = new Bubble({ host: world });

    // His round menu: the real buttons, layout and icons, bloomed by the app's own CSS.
    const items = Poses.petalSet('main');
    const spots = Poses.petalLayout(items.length, 'bottom', null, Poses.RADIUS.small);
    ring.style.left = `${STAND.x}px`;
    ring.style.top = `${STAND.y - HALF * SCALES.small}px`;
    ring.innerHTML = items.map((it, i) => `
      <span class="petal" data-index="${i}" style="--tx:${spots[i].x}px;--ty:${spots[i].y}px;--i:${i}">
        ${icon(it.icon)}<span class="petal-label">${esc(it.sub || it.label)}</span>
      </span>`).join('');
    const taskPetal = ring.querySelector('.petal[data-index="0"]');
    const inMenu = SD / SCALES.small; // his menu is drawn for his real size

    // ---------------------------------------------------------------- Kip's path
    const fall = (() => {
      // down from where he hit the side, then two smaller bounces (each FLOOR_BOUNCE of the speed)
      const h = FLOOR - WALL.y;
      const t1 = Math.sqrt((2 * h) / G);
      const v1 = G * t1;
      const v2 = v1 * FLOOR_BOUNCE;
      const v3 = v2 * FLOOR_BOUNCE;
      const b2 = (2 * v2) / G;
      const b3 = (2 * v3) / G;
      return { t1, v2, v3, b2, b3, total: t1 + b2 + b3 };
    })();
    const dropY = (d) => {
      if (d < fall.t1) return WALL.y + 0.5 * G * d * d;
      if (d < fall.t1 + fall.b2) { const u = d - fall.t1; return FLOOR - (fall.v2 * u - 0.5 * G * u * u); }
      if (d < fall.total) { const u = d - fall.t1 - fall.b2; return FLOOR - (fall.v3 * u - 0.5 * G * u * u); }
      return FLOOR;
    };
    const impacts = [0, fall.t1, fall.t1 + fall.b2, fall.total].slice(1);
    const REST = T.wall + fall.total;
    const dropX = (d) => M.lerp(WALL.x, LAND_X, M.easeOut(M.clamp01(d / fall.total)));

    function cursorAt(t, kip) {
      const startP = { x: WIDTH - 90, y: HEIGHT - 120 };
      const grabP = { x: HOME.x, y: HOME.y - 10 };
      if (t < T.press) return M.mixP(startP, grabP, M.easeInOut(M.span(t, 150, 1100)));
      if (t < T.pop) return { x: grabP.x, y: grabP.y + 22 * M.easeIn(M.span(t, T.press, T.pop)) };
      const popP = { x: grabP.x, y: grabP.y + 22 };
      if (t < T.wind) {
        const u = M.easeInOut(M.span(t, T.pop + 60, T.wind));
        const p = M.mixP(popP, WIND, u);
        return { x: p.x, y: p.y - Math.sin(Math.PI * u) * 40 };
      }
      if (t < T.throwAt) {
        const u = M.span(t, T.wind, T.throwAt);
        return u < 0.6 ? M.mixP(WIND, BACK, M.easeOut(u / 0.6)) : M.mixP(BACK, { x: 520, y: 214 }, M.easeIn((u - 0.6) / 0.4));
      }
      const rest1 = { x: 540, y: 210 };
      const rubC = { x: WALK_X, y: FLOOR - 4 };
      if (t < T.rubFrom) {
        const a = M.mixP({ x: 520, y: 214 }, rest1, M.easeOut(M.span(t, T.throwAt, T.throwAt + 400)));
        return M.mixP(a, { x: rubC.x + 26, y: rubC.y }, M.easeInOut(M.span(t, T.walkEnd + 100, T.rubFrom)));
      }
      if (t < T.click - 250) {
        const ph = (t - T.rubFrom) / 360;
        return { x: rubC.x + 26 * Math.cos(Math.PI * 2 * ph), y: rubC.y + 3 * Math.sin(Math.PI * 4 * ph) };
      }
      const clickP = { x: WALK_X + 4, y: FLOOR - 6 };
      if (t < T.ring) return M.mixP({ x: rubC.x + 26, y: rubC.y }, clickP, M.easeInOut(M.span(t, T.click - 250, T.click - 30)));
      const petalP = { x: kip.x + spots[0].x * inMenu + 4, y: kip.y + spots[0].y * inMenu + 6 };
      if (t < T.pick + 200) return M.mixP(clickP, petalP, M.easeInOut(M.span(t, T.ring + 250, T.pick - 80)));
      const parked = { x: petalP.x + 60, y: petalP.y + 70 };
      const dockP = dockButton();
      if (t < T.dockGo) return M.mixP(petalP, parked, M.easeInOut(M.span(t, T.pick + 200, T.pick + 900)));
      if (t < T.home + 100) return M.mixP(parked, dockP, M.easeInOut(M.span(t, T.dockGo, T.dockClick - 80)));
      return M.mixP(dockP, { x: WIDTH - 120, y: HEIGHT - 140 }, M.easeInOut(M.span(t, T.home + 300, T.end - 300)));
    }

    let dockCache = null;
    function dockButton() {
      if (dockCache) return dockCache;
      const btn = card.querySelector('[data-kd="dock"]');
      let x = 0;
      let y = 0;
      for (let el = btn; el && el !== world; el = el.offsetParent) { x += el.offsetLeft; y += el.offsetTop; }
      dockCache = btn && btn.offsetWidth ? { x: x + btn.offsetWidth / 2, y: y + btn.offsetHeight / 2 } : { x: CARD.x + 60, y: CARD.y + 78 };
      return dockCache;
    }

    /** Where the middle of him is, how large he is, what he does and how he looks at time t. */
    function kipAt(t, cur) {
      const base = { on: true, x: HOME.x, y: HOME.y, s: S0, pose: 'carried', vx: 0, face: 'calm' };
      if (t < T.pop || t >= T.home) return { ...base, on: false, face: t >= T.press && t < T.pop ? 'squeeze' : t >= T.home ? 'happy' : 'calm' };
      if (t < T.throwAt) {
        const k = Math.min(1.05, M.spring(t - T.pop, { stiffness: 210, damping: 13 }));
        const s = M.lerp(S0, SD, M.clamp01(M.spring(t - T.pop, { stiffness: 160, damping: 14 })));
        const p = M.mixP(HOME, { x: cur.x, y: cur.y + HOLD }, k);
        return { ...base, x: p.x, y: p.y, s, vx: t > T.wind ? (t < T.wind + 180 ? -700 : 1100) : 500 * (1 - M.span(t, T.pop + 300, T.wind)), face: 'wow' };
      }
      const from = { x: 520, y: 214 + HOLD };
      if (t < T.wall) {
        const u = M.span(t, T.throwAt, T.wall);
        const p = M.quad(from, { x: 640, y: 60 }, WALL, u);
        return { ...base, x: p.x, y: p.y, s: SD, pose: 'flying', vx: 900, face: 'whee' };
      }
      const dizzy = t < T.wall + 2300;
      const d = t - T.wall;
      if (t < REST) return { ...base, x: dropX(d), y: dropY(d), s: SD, pose: 'flying', vx: -500 * (1 - d / fall.total), face: 'dizzy' };
      if (t >= T.dockClick + 50) {
        const u = M.easeInOut(M.span(t, T.dockClick + 50, T.home));
        const p = M.quad({ x: WALK_X, y: FLOOR }, { x: 470, y: 120 }, HOME, u);
        return { ...base, x: p.x, y: p.y, s: M.lerp(SD, S0, u), vx: -500 * Math.sin(Math.PI * u), face: 'smile' };
      }
      const walks = t >= T.legs && t < T.walkEnd;
      let face = dizzy ? 'dizzy' : 'calm';
      if (T.hearts.some((h) => t >= h - 60 && t < h + 1500)) face = 'love';
      if (t >= T.ring && t < T.pick) face = 'curious';
      if (t >= T.enter && t < T.enter + 1500) face = 'proud';
      return { ...base, x: M.lerp(LAND_X, WALK_X, M.span(t, T.legs, T.walkEnd)), y: FLOOR, s: SD, pose: walks ? 'walk' : 'idle', face };
    }

    // ---------------------------------------------------------------- drawing
    const shown = { out: null, ring: null, hot: null, bubble: '', input: null, typed: '', petOn: null };
    let lastT = 0;

    function setFace(face, still) {
      kipper.turn(face);
      if (still) Object.assign(kipper, { shown: face, swap: 0 });
    }

    /** What he says, over his head, with the app's own bubble. */
    function speak(text, kip) {
      if (shown.bubble !== text) {
        shown.bubble = text;
        if (!text) bubble.hide();
        else {
          bubble.show(kipper, {
            kind: 'say', text, quiet: true, tail: 'down', tailAt: 0.5, scale: 1.25, maxWidth: 210,
            place(el, w, h) { Object.assign(el.style, { left: `${Math.round(-w / 2)}px`, top: `${Math.round(-h)}px` }); },
          });
        }
      }
      const x = Math.min(WIDTH - 100, Math.max(100, kip.x));
      bubble.el.style.transform = `translate(${x.toFixed(1)}px, ${(kip.y - 56 * kip.s).toFixed(1)}px)`;
    }

    function frame(t, dt, opts = {}) {
      const crossed = (at) => !opts.still && lastT < at && t >= at;
      const placeholder = { x: HOME.x, y: HOME.y };
      const kip0 = kipAt(t, placeholder);
      const cur = cursorAt(t, kip0);
      const kip = kipAt(t, cur);

      // Kip
      if (shown.petOn !== kip.on) { shown.petOn = kip.on; petBox.classList.toggle('is-on', kip.on); }
      const s = kip.s / SCALES.small;
      petBox.style.transform = `translate(${(kip.x - STAND.x * s).toFixed(2)}px, ${(kip.y + HALF * kip.s - STAND.y * s).toFixed(2)}px) scale(${s.toFixed(4)})`;
      setFace(kip.face, opts.still);
      if (body.pose !== kip.pose) body.pose = kip.pose;
      body.dir = -1;
      if (dt) {
        kipper.update(dt);
        body.step(dt);
        room.step(dt);
      }
      body.vx = kip.vx;
      room.home = !kip.on;
      if (crossed(T.home)) room.hop = 300;
      if (kip.on) body.draw();
      drawRoom();

      // His card: the desk stays, with the way back where he stands
      const out = kip.on;
      if (shown.out !== out) { shown.out = out; card.classList.toggle('is-kip-out', out); }
      card.classList.toggle('is-home-flash', t >= T.home && t < T.home + 500);

      // A squash on every hit, stars on the first one, hearts per rub
      if (crossed(T.wall)) { body.hit(1500, 'right'); body.puff('star', 3); }
      impacts.forEach((at, i) => { if (crossed(T.wall + at)) body.hit([1300, 700, 300][i], 'floor'); });
      T.hearts.forEach((h) => { if (crossed(h)) body.puff('heart', 3); });

      // Shake on the hit
      const dw = t - T.wall;
      if (dw >= 0 && dw < 300) {
        const k = Math.exp(-dw / 80);
        world.style.transform = `translate(${(4 * k * Math.sin(dw / 18)).toFixed(2)}px, ${(1.6 * k * Math.cos(dw / 22)).toFixed(2)}px)`;
      } else if (world.style.transform) world.style.transform = '';

      // Petals
      const ringOpen = t >= T.ring && t < T.pick + 60;
      if (shown.ring !== ringOpen) { shown.ring = ringOpen; ring.classList.toggle('is-open', ringOpen); }
      const hot = t >= T.pick - 420 && t < T.pick + 60;
      if (shown.hot !== hot) { shown.hot = hot; taskPetal?.classList.toggle('is-hot', hot); }
      taskPetal?.classList.toggle('is-pressed', t >= T.pick - 40 && t < T.pick + 60);

      // His one-line task field, typed
      const inputOn = t >= T.pick + 80 && t < T.enter;
      if (shown.input !== inputOn) { shown.input = inputOn; input.classList.toggle('is-on', inputOn); }
      const n = t < T.type0 ? 0 : Math.min(TASK_TEXT.length, Math.floor((t - T.type0) / CHAR_MS) + 1);
      const text = TASK_TEXT.slice(0, n);
      if (shown.typed !== text) { shown.typed = text; typed.textContent = text; input.classList.toggle('has-text', Boolean(text)); }
      input.classList.toggle('is-blink', Math.floor(t / 530) % 2 === 1 && (t < T.type0 || t > T.type0 + TASK_TEXT.length * CHAR_MS + 200));
      dueEl.textContent = t >= T.enter ? '6' : '5';
      dueEl.classList.toggle('is-bumped', t >= T.enter && t < T.enter + 600);

      // Speech
      let say = '';
      if (t >= T.wall + 120 && t < T.wall + 1900) say = 'Gently, please!';
      if (t >= T.enter + 60 && t < T.enter + 1700) say = 'Saved to your tasks.';
      speak(say, kip);
      input.style.transform = `translate(${kip.x.toFixed(1)}px, ${(kip.y - 56 * kip.s).toFixed(1)}px)`;

      // The pointer (pressed while carrying)
      const clicks = [T.press, T.click, T.pick, T.dockClick];
      const pressed = (t >= T.press && t < T.throwAt) || clicks.some((c) => t >= c && t < c + 110);
      cursorEl.style.transform = `translate(${cur.x.toFixed(1)}px, ${cur.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
      cursorEl.classList.toggle('is-grab', t >= T.press && t < T.throwAt);
      const ringing = clicks.some((c) => t >= c && t < c + 360);
      cursorEl.classList.toggle('is-click', ringing);
      cursorEl.style.opacity = String(M.clamp01(t / 300) * (1 - M.span(t, T.end - 500, T.end)));
      lastT = t;
    }

    function reset() {
      body.bits = [];
      body.squash = 0;
      lastT = 0;
      // Forget what was drawn, so the next frame redraws everything (a seek can jump anywhere).
      Object.assign(shown, { out: null, ring: null, hot: null, bubble: null, input: null, typed: null, petOn: null });
      ring.classList.remove('is-open');
      world.style.transform = '';
      dockCache = null;
    }

    return {
      duration: T.end,
      poster: T.ring + 700, // Kip on the desktop with his petals open
      frame,
      reset,
      destroy: () => bubble.clear(),
    };
  });
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/help/showcase/day.js */
// Docs demos for the "day" pages. Built on features/help/showcase/stage.js, drawn from the app's own parts.
//   pomodoro-focus: a time-lapsed focus round on Today's Pomodoro card (widgets/pomodoro.js, 62-pomodoro-widget.css)
//     and the top bar timer. The round finishes with a glow, and the short break starts counting down.
//   today-bento: the Today board in customize mode (today/bento/*.js, 50-bento.css, 52-bento-dock.css). A card is
//     dragged to a new spot with its landing outline, the others reflow once it is let go, and a card is added from
//     the widget shelf.
(function attachHelpShowcase_day(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;
  const Icons = pkRoot.PolyKitHelpIcons;
  const icon = (name, size) => (Icons ? Icons.svg(name, size) : '');

  // ---------------------------------------------------------------- shared parts
  const WIN = { x: 14, y: 12, w: 692, h: 426 };
  const CURSOR = '<div class="pk-sd-cursor"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg><span class="pk-sd-ring"></span></div>';
  const ASSET = PK_ASSETS;

  function windowChrome(mac, inner) {
    return `
      <div class="pk-sd-win" style="left:${WIN.x}px;top:${WIN.y}px;width:${WIN.w}px;height:${WIN.h}px">
        <div class="pk-sd-titlebar">${mac ? '<i></i><i></i><i></i>' : '<span class="pk-sd-wctl">&#8211;&nbsp;&nbsp;&#9633;&nbsp;&nbsp;&#10005;</span>'}</div>
        <div class="pk-sd-side">
          <div class="pk-sd-brand"><img src="${ASSET}/icon.png" alt="" /></div>
          <i class="is-on"></i><i></i><i></i><i></i><i></i><i></i>
        </div>
        <div class="pk-sd-main">${inner}</div>
      </div>`;
  }

  /** Where `el` sits on the stage (offsets ignore the player's scale and any transforms). */
  function stagePos(el, world, fallback) {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== world; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return el && el.offsetWidth ? { x: x + el.offsetWidth / 2, y: y + el.offsetHeight / 2, w: el.offsetWidth, h: el.offsetHeight } : fallback;
  }

  /** The pointer: pressed scale and a click ring, both worked out from `t` alone. */
  function drawCursor(el, M, t, p, clicks, { held = false, end = Infinity } = {}) {
    const pressed = held || clicks.some((c) => t >= c && t < c + 120);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
    el.style.opacity = String(M.clamp01(t / 300) * (1 - M.span(t, end - 500, end)));
    const ring = el.lastElementChild;
    const c = clicks.find((at) => t >= at && t < at + 380);
    if (c === undefined) ring.style.opacity = '0';
    else {
      const u = (t - c) / 380;
      ring.style.opacity = (0.9 * (1 - u)).toFixed(3);
      ring.style.transform = `scale(${M.lerp(0.3, 1.4, M.easeOut(u)).toFixed(3)})`;
    }
  }

  /** A ring of small sparkles that bursts from (x, y) at `at`. `els` are spans made once. */
  function sparkle(els, M, t, at, x, y, radius) {
    const d = M.span(t, at, at + 760);
    const live = t >= at && d < 1;
    els.forEach((el, i) => {
      if (!live) { el.style.opacity = '0'; return; }
      const a = (i / els.length) * Math.PI * 2 + 0.35;
      const r = radius * M.easeOut(d) * (i % 2 ? 0.78 : 1);
      el.style.opacity = (1 - d).toFixed(3);
      el.style.transform = `translate(${(x + Math.cos(a) * r).toFixed(1)}px, ${(y + Math.sin(a) * r).toFixed(1)}px) scale(${(1 - 0.6 * d).toFixed(3)})`;
    });
  }

  const sparks = (n, cls = '') => Array.from({ length: n }, () => `<span class="pk-sd-spark ${cls}"></span>`).join('');
  const clock = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

  /** Text that only touches the DOM when it changes. */
  function textCache() {
    const shown = new Map();
    return {
      set(el, s) { if (shown.get(el) !== s) { shown.set(el, s); el.textContent = s; } },
      clear() { shown.clear(); },
    };
  }

  // ================================================================ pomodoro-focus
  const P = { start: 700, lapse0: 900, done: 4600, brk: 4950, end: 7600 };
  const FOCUS_SEC = 25 * 60;
  const BREAK_SEC = 5 * 60;
  const BREAK_LAPSE = 100; // the break runs ten times faster than life

  Show.define('pomodoro-focus', (host, ctx) => {
    const { motion: M } = ctx;
    const mac = ctx.platform === 'darwin';
    host.classList.add('pk-sd', 'pk-sd-pomo');
    host.dataset.os = mac ? 'mac' : 'win';
    host.innerHTML = `
      <div class="pk-sd-world">
        ${windowChrome(mac, `
          <div class="pk-sd-bar">
            <span class="pk-sd-bar-title">Today</span>
            <span class="pk-sd-search">${icon('search', 12)}<span>Search</span></span>
            <span class="pk-sd-tpomo">
              <svg class="pk-sd-tpomo-ring" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
                <rect class="pk-sd-tpomo-track" x="1" y="1" width="98" height="30" rx="8" pathLength="100"></rect>
                <rect class="pk-sd-tpomo-fill" x="1" y="1" width="98" height="30" rx="8" pathLength="100"></rect>
              </svg>
              ${icon('timer', 14)}<span class="pk-sd-tpomo-time">25:00</span>
            </span>
          </div>
          <div class="pk-sd-p-card" data-phase="focus" data-run="idle">
            <div class="pk-sd-p-head"><span class="pk-sd-p-phase">Focus</span><span class="pk-sd-p-pips"><i></i><i></i><i></i><i></i></span></div>
            <div class="pk-sd-p-dial">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle class="pk-sd-p-ticks" cx="60" cy="60" r="56" pathLength="60"></circle>
                <circle class="pk-sd-p-ticks is-major" cx="60" cy="60" r="55" pathLength="12"></circle>
                <circle class="pk-sd-p-track" cx="60" cy="60" r="46"></circle>
                <circle class="pk-sd-p-fill" cx="60" cy="60" r="46" pathLength="100"></circle>
              </svg>
              <div class="pk-sd-p-time">25:00</div>
              <span class="pk-sd-p-lapse">${icon('repeat', 11)}Time-lapse</span>
            </div>
            <div class="pk-sd-p-slot">
              <div class="pk-sd-p-presets"><b>15m</b><b class="is-on">25m</b><b>50m</b></div>
              <div class="pk-sd-p-label">IT6012 Revision</div>
            </div>
            <div class="pk-sd-p-actions"><span class="pk-sd-btn is-primary" data-sd="main">Start</span><span class="pk-sd-btn">Skip</span><span class="pk-sd-btn is-ghost">Reset</span></div>
            <div class="pk-sd-p-foot"><span class="pk-sd-p-done">0 done today</span><span class="pk-sd-btn is-ghost is-xs">Settings</span></div>
          </div>
          <div class="pk-sd-p-side">
            <div class="pk-sd-kicker">FOCUS GOAL</div>
            <div class="pk-sd-p-goal">IT6012 Revision</div>
            <div class="pk-sd-p-sub">Classic 25 / 5, round <b class="pk-sd-p-round">1</b> of 4</div>
            <div class="pk-sd-p-tiles">
              <div><span>ROUNDS TODAY</span><b class="pk-sd-p-rounds">0</b></div>
              <div><span>KIP XP TODAY</span><b class="pk-sd-p-xp">+0</b></div>
            </div>
          </div>`)}
        <div class="pk-sd-p-sparks">${sparks(10)}</div>
        ${CURSOR}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sd-world');
    const card = $('.pk-sd-p-card');
    const fill = $('.pk-sd-p-fill');
    const timeEl = $('.pk-sd-p-time');
    const phaseEl = $('.pk-sd-p-phase');
    const pips = [...host.querySelectorAll('.pk-sd-p-pips i')];
    const mainBtn = $('[data-sd="main"]');
    const dial = $('.pk-sd-p-dial');
    const lapse = $('.pk-sd-p-lapse');
    const doneEl = $('.pk-sd-p-done');
    const roundsEl = $('.pk-sd-p-rounds');
    const xpEl = $('.pk-sd-p-xp');
    const tpomo = $('.pk-sd-tpomo');
    const tFill = $('.pk-sd-tpomo-fill');
    const tTime = $('.pk-sd-tpomo-time');
    const dialSparks = [...host.querySelectorAll('.pk-sd-p-sparks .pk-sd-spark')];
    const cursorEl = $('.pk-sd-cursor');
    const text = textCache();

    let spots = null;
    function layout() {
      if (spots) return spots;
      spots = {
        main: stagePos(mainBtn, world, { x: 160, y: 352 }),
        dial: stagePos(dial, world, { x: 220, y: 200 }),
      };
      return spots;
    }

    function cursorAt(t, L) {
      const rest = { x: 470, y: 400 };
      if (t < P.start) return M.mixP({ x: 300, y: 430 }, L.main, M.easeInOut(M.span(t, 100, P.start - 60)));
      const p = M.mixP(L.main, rest, M.easeInOut(M.span(t, P.start + 250, 1800)));
      const sway = M.span(t, 1800, 2400);
      return { x: p.x + 4 * sway * Math.sin(t / 700), y: p.y + 3 * sway * Math.cos(t / 900) };
    }

    function frame(t) {
      const L = layout();
      const running = t >= P.start;
      const focus = t < P.brk;
      const roundDone = t >= P.done;

      // The round: 25 minutes in under four seconds, slowing down for the last few seconds.
      const u = M.easeInOut(M.span(t, P.lapse0, P.done));
      const breakLeft = BREAK_SEC - Math.max(0, t - P.brk) / BREAK_LAPSE;
      const left = focus ? Math.ceil(FOCUS_SEC * (1 - u)) : Math.ceil(breakLeft);
      // Done: the full ring holds and glows, then sweeps back for the break.
      const filled = focus ? (roundDone ? 1 - M.easeIn(M.span(t, P.done + 150, P.brk)) : u) : (BREAK_SEC - breakLeft) / BREAK_SEC;
      const offset = (100 - 100 * filled).toFixed(2);
      fill.style.strokeDashoffset = offset;
      tFill.style.strokeDashoffset = offset;
      text.set(timeEl, clock(left));
      text.set(tTime, clock(left));
      card.dataset.phase = focus ? 'focus' : 'short_break';
      card.dataset.run = running ? 'running' : 'idle';
      tpomo.dataset.phase = !running ? 'idle' : focus ? 'focus' : 'break';
      text.set(phaseEl, focus ? 'Focus' : 'Short break');
      text.set(mainBtn, running ? 'Pause' : 'Start');
      pips.forEach((pip, i) => {
        const cls = i === 0 && roundDone ? 'is-done' : i === (roundDone ? 1 : 0) && running && focus ? 'is-current' : '';
        if (pip.className !== cls) pip.className = cls;
      });
      text.set(doneEl, `${roundDone ? 1 : 0} done today`);
      text.set(roundsEl, roundDone ? '1' : '0');
      text.set(xpEl, roundDone ? '+25' : '+0');
      host.classList.toggle('is-running', running);
      host.classList.toggle('is-done', roundDone);
      host.classList.toggle('is-bump', roundDone && t < P.done + 650);
      lapse.style.opacity = String(M.span(t, P.lapse0 - 200, P.lapse0) * (1 - M.span(t, P.done - 100, P.done + 200)));

      // The finish: a glow on the dial and a ring of sparkles.
      const glow = M.span(t, P.done, P.done + 140) * (1 - M.span(t, P.done + 400, P.brk + 600));
      dial.style.setProperty('--glow', glow.toFixed(3));
      sparkle(dialSparks, M, t, P.done, L.dial.x, L.dial.y, 118);

      const cur = cursorAt(t, L);
      drawCursor(cursorEl, M, t, cur, [P.start], { end: P.end });
    }

    function reset() {
      text.clear();
      spots = null;
    }

    return { duration: P.end, poster: P.brk + 900, frame, reset };
  });

  // ================================================================ today-bento
  const B = { custom: 900, edit: 950, grab: 2450, dragEnd: 4200, drop: 4350, add: 6000, done: 8000, end: 9800 };
  const COLS = 12;
  const GAP = 10;
  const ROW = 38;
  // Cards as [col, row, width, height] on the 12-column board: where they start and where they end up.
  const CARDS = {
    schedule: { from: [0, 0, 5, 3], to: [3, 0, 5, 3] },
    due: { from: [5, 0, 4, 3], to: [8, 0, 4, 3] },
    focus: { from: [9, 0, 3, 3], to: [0, 2, 3, 3] },
    note: { from: [0, 3, 3, 2], to: [0, 0, 3, 2] },
    next: { from: [3, 3, 6, 2], to: [3, 3, 6, 2] },
    study: { from: [9, 3, 3, 2], to: [9, 3, 3, 2] },
  };
  const ORDER = ['schedule', 'due', 'focus', 'note', 'next', 'study'];
  const REFLOW_DELAY = { schedule: 0, due: 60, focus: 110, next: 0 };
  // Shelf previews: the same miniature shapes as the real widget dock (bento/dock.js), on a 96 x 52 canvas.
  const bars = (rows) => rows.map(([y, w, a]) => [8, y, w, 5, a]);
  const SHELF = [
    ['study', 'Study Hub', [[8, 8, 22, 14, 1], [37, 8, 22, 14, 0], [66, 8, 22, 14, 0], [8, 28, 80, 7, 0], [8, 39, 60, 7, 0]]],
    ['cal', 'Month calendar', Array.from({ length: 28 }, (_, i) => [8 + (i % 7) * 11, 8 + Math.floor(i / 7) * 10, 8, 7, i === 10 ? 1 : 0])],
    ['news', 'Announcements', bars([[9, 34, 1], [18, 78, 0], [31, 28, 1], [40, 70, 0]])],
    ['links', 'Course links', [[8, 8, 38, 16, 0], [49, 8, 38, 16, 0], [8, 27, 38, 16, 0], [49, 27, 38, 16, 0], [14, 13, 20, 5, 1]]],
    ['web', 'Web page', [[8, 8, 80, 7, 0], [11, 10, 3, 3, 1], [8, 19, 80, 25, 0], [20, 27, 56, 8, 1]]],
  ];
  const preview = (shapes) => `<svg viewBox="0 0 96 52" aria-hidden="true">${shapes.map(([x, y, w, h, a]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2"${a ? ' class="is-accent"' : ''}/>`).join('')}</svg>`;
  // Card parts shared by the board demos (as the real cards in today/widgets/*.js).
  // Narrow cards get the icon-only Remove, so the name chip keeps its line.
  const edit = (title, narrow) => `<div class="pk-sd-b-edit"><span class="pk-sd-b-chip">${title}</span><span class="pk-sd-btn is-xs${narrow ? ' is-icon' : ''}">${narrow ? icon('close', 10) : 'Remove'}</span><i class="pk-sd-b-resize"></i></div>`;
  const lesson = (code, name, at, c) => `<div class="pk-sd-b-class"><i style="background:var(--course-c${c})"></i><div><b>${code}</b><span>${name}</span></div><em>${at}</em></div>`;
  const due = (name, when, hot) => `<div class="pk-sd-b-due"><i${hot ? ' class="is-hot"' : ''}></i><span>${name}</span><em${hot ? ' class="is-hot"' : ''}>${when}</em></div>`;
  const bar = (code, pct, c) => `<div class="pk-sd-b-bar"><span>${code}</span><div><i data-pct="${pct}" style="background:var(--course-c${c})"></i></div><em>${pct}%</em></div>`;

  Show.define('today-bento', (host, ctx) => {
    const { motion: M } = ctx;
    const mac = ctx.platform === 'darwin';
    const esc = ctx.esc || ((s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
    host.classList.add('pk-sd', 'pk-sd-bento');
    host.dataset.os = mac ? 'mac' : 'win';
    const day = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase();
    host.innerHTML = `
      <div class="pk-sd-world">
        ${windowChrome(mac, `
          <div class="pk-sd-b-head">
            <div><div class="pk-sd-kicker">${esc(day)}</div><div class="pk-sd-b-hello">Good morning</div></div>
            <span class="pk-sd-btn pk-sd-b-custom" data-sd="custom">${icon('grid', 13)}<span>Customize</span></span>
          </div>
          <div class="pk-sd-b-board">
            <div class="pk-sd-b-landing"></div>
            <div class="pk-sd-b-cell" data-card="schedule"><div class="pk-sd-b-card">
              <div class="pk-sd-b-h"><span>Today's classes</span><em>3</em></div>
              ${lesson('IT6012', 'Web Dev Lab', '09:00', 0)}${lesson('IT6011', 'Security', '11:00', 1)}${lesson('IT7001', 'Databases', '14:00', 2)}
            </div>${edit('Timetable')}</div>
            <div class="pk-sd-b-cell" data-card="due"><div class="pk-sd-b-card">
              <div class="pk-sd-b-h"><span>Due soon</span><em>3</em></div>
              ${due('Sprint 2 brief', 'Today', true)}${due('Lab 5 quiz', 'Tue')}${due('Report draft', 'Thu')}
            </div>${edit('Deadlines')}</div>
            <div class="pk-sd-b-cell" data-card="focus"><div class="pk-sd-b-card pk-sd-b-focus">
              <div class="pk-sd-b-h"><span class="is-tone">Focus</span><span class="pk-sd-b-pips"><i></i><i></i><i></i><i></i></span></div>
              <div class="pk-sd-b-dial"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="46"></circle></svg><b>25:00</b></div>
              <span class="pk-sd-btn is-primary is-xs">Start</span>
            </div>${edit('Pomodoro', true)}</div>
            <div class="pk-sd-b-cell" data-card="note"><div class="pk-sd-b-card pk-sd-b-note">
              <div class="pk-sd-b-h"><span>Sticky note</span></div>
              <div class="pk-sd-b-li">☐ Bring USB to lab</div><div class="pk-sd-b-li">☑ Email Sprint 2 team</div>
            </div>${edit('Sticky note', true)}</div>
            <div class="pk-sd-b-cell" data-card="next"><div class="pk-sd-b-card pk-sd-b-next">
              <div><span class="pk-sd-b-pill">UP NEXT · CLASS</span><b>IT6012 Web Dev Lab</b><span class="pk-sd-b-sub">Room 36.104, Building 36</span></div>
              <div class="pk-sd-b-count"><b class="pk-sd-b-clock">00:42:10</b><span>starts in</span></div>
            </div>${edit('Up Next')}</div>
            <div class="pk-sd-b-cell" data-card="study"><div class="pk-sd-b-card">
              <div class="pk-sd-b-h"><span>Study Hub</span><em>12 due</em></div>
              ${bar('IT6013', 72, 3)}${bar('IT6011', 45, 1)}
            </div>${edit('Study Hub', true)}</div>
            <div class="pk-sd-b-sparks">${sparks(10)}</div>
          </div>
          <div class="pk-sd-b-shelf">
            <div class="pk-sd-b-shelf-head">
              <b>Widgets</b>
              <span class="pk-sd-b-tabs"><i class="is-on">All</i><i>Overview</i><i>Schedule</i><i>Coursework</i><i>Tools</i></span>
              <span class="pk-sd-b-hint">Drag onto the page, or press Add</span>
              <span class="pk-sd-btn is-ghost is-xs">Hide</span>
              <span class="pk-sd-btn is-primary is-xs" data-sd="done">${icon('check', 11)}<span>Done</span></span>
            </div>
            <div class="pk-sd-b-shelf-row">${SHELF.map(([id, name, shapes]) => `
              <div class="pk-sd-b-dock" data-dock="${id}">${preview(shapes)}<div class="pk-sd-b-dock-name">${name}</div><span class="pk-sd-btn is-xs"${id === 'study' ? ' data-sd="add"' : ''}>Add</span></div>`).join('')}
            </div>
          </div>`)}
        <div class="pk-sd-b-ghost">Study Hub</div>
        ${CURSOR}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sd-world');
    const board = $('.pk-sd-b-board');
    const cells = Object.fromEntries(ORDER.map((id) => [id, host.querySelector(`[data-card="${id}"]`)]));
    const landing = $('.pk-sd-b-landing');
    const shelf = $('.pk-sd-b-shelf');
    const studyDock = $('[data-dock="study"]');
    const ghost = $('.pk-sd-b-ghost');
    const customBtn = $('[data-sd="custom"]');
    const addBtn = $('[data-sd="add"]');
    const doneBtn = $('[data-sd="done"]');
    const boardSparks = [...host.querySelectorAll('.pk-sd-b-sparks .pk-sd-spark')];
    const attBars = [...host.querySelectorAll('.pk-sd-b-bar i')];
    const cursorEl = $('.pk-sd-cursor');
    const clockEl = $('.pk-sd-b-clock');
    const text = textCache();

    const colW = () => (board.offsetWidth ? (board.offsetWidth - (COLS - 1) * GAP) / COLS : 42);
    const rect = ([c, r, w, h]) => {
      const cw = colW();
      return { x: c * (cw + GAP), y: r * (ROW + GAP), w: w * cw + (w - 1) * GAP, h: h * ROW + (h - 1) * GAP };
    };
    const put = (el, r, extra = '') => {
      el.style.width = `${r.w.toFixed(1)}px`;
      el.style.height = `${r.h.toFixed(1)}px`;
      el.style.transform = `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)${extra}`;
    };
    const mix = (a, b, k) => ({ x: M.lerp(a.x, b.x, k), y: M.lerp(a.y, b.y, k), w: M.lerp(a.w, b.w, k), h: M.lerp(a.h, b.h, k) });

    let spots = null;
    function layout() {
      if (spots) return spots;
      const bp = stagePos(board, world, { x: 391, y: 184, w: 614, h: 200 });
      const origin = { x: bp.x - bp.w / 2, y: bp.y - bp.h / 2 };
      const centre = (r) => ({ x: origin.x + r.x + r.w / 2, y: origin.y + r.y + r.h / 2 });
      spots = {
        origin,
        custom: stagePos(customBtn, world, { x: 650, y: 60 }),
        add: stagePos(addBtn, world, { x: 130, y: 410 }),
        done: stagePos(doneBtn, world, { x: 670, y: 322 }),
        dock: stagePos(studyDock, world, { x: 130, y: 380 }),
        shelfDrop: (shelf.offsetHeight || 100) + 16,
        noteFrom: centre(rect(CARDS.note.from)),
        noteTo: centre(rect(CARDS.note.to)),
        study: centre(rect(CARDS.study.to)),
      };
      return spots;
    }

    // Where the pointer holds the sticky note, and the curve it carries it along.
    const GRAB = { x: -18, y: -6 };
    function dragPoint(t, L) {
      const u = M.easeInOut(M.span(t, B.grab + 120, B.dragEnd));
      const a = { x: L.noteFrom.x + GRAB.x, y: L.noteFrom.y + GRAB.y };
      const b = { x: L.noteTo.x + GRAB.x + 6, y: L.noteTo.y + GRAB.y + 4 };
      return M.quad(a, { x: (a.x + b.x) / 2 + 210, y: Math.min(a.y, b.y) - 30 }, b, u);
    }

    function cursorAt(t, L) {
      const start = { x: 560, y: 400 };
      if (t < B.edit + 200) return M.mixP(start, L.custom, M.easeInOut(M.span(t, 120, B.custom - 60)));
      const grabP = { x: L.noteFrom.x + GRAB.x, y: L.noteFrom.y + GRAB.y };
      if (t < B.grab + 120) return M.mixP(L.custom, grabP, M.easeInOut(M.span(t, B.edit + 450, B.grab - 80)));
      if (t < B.drop + 300) return dragPoint(Math.min(t, B.dragEnd), L);
      const end = dragPoint(B.dragEnd, L);
      if (t < B.add + 200) return M.mixP(end, L.add, M.easeInOut(M.span(t, B.drop + 500, B.add - 70)));
      if (t < B.done) return M.mixP(L.add, L.done, M.easeInOut(M.span(t, B.add + 900, B.done - 70)));
      return M.mixP(L.done, { x: 560, y: 260 }, M.easeInOut(M.span(t, B.done + 400, B.end - 300)));
    }

    function frame(t) {
      const L = layout();
      const editing = t >= B.edit && t < B.done + 60;
      host.classList.toggle('is-editing', editing);
      customBtn.classList.toggle('is-on', editing);

      // Edit overlays fade in card by card, and out together on Done.
      ORDER.forEach((id, i) => {
        const on = M.span(t, B.edit + i * 45, B.edit + 220 + i * 45) * (1 - M.span(t, B.done + 40, B.done + 260));
        cells[id].style.setProperty('--edit', on.toFixed(3));
      });

      // The shelf rises from the bottom of the window, and sinks again on Done.
      const s = t < B.edit ? 0 : M.spring(t - B.edit - 40, { stiffness: 170, damping: 16 });
      const sDown = M.easeIn(M.span(t, B.done + 60, B.done + 420));
      shelf.style.transform = `translateY(${(((1 - s) + sDown) * L.shelfDrop).toFixed(1)}px)`;

      // The sticky note: picked up, carried, then dropped onto its landing spot.
      const cur = cursorAt(t, L);
      const held = t >= B.grab && t < B.drop;
      const note = cells.note;
      const nFrom = rect(CARDS.note.from);
      const nTo = rect(CARDS.note.to);
      const carried = (p) => ({ x: p.x - L.origin.x - GRAB.x - nFrom.w / 2, y: p.y - L.origin.y - GRAB.y - nFrom.h / 2, w: nFrom.w, h: nFrom.h });
      let lift = 0;
      if (t < B.grab) put(note, nFrom);
      else if (t < B.drop) {
        const p = dragPoint(Math.min(t, B.dragEnd), L);
        const prev = dragPoint(Math.min(t, B.dragEnd) - 40, L);
        lift = M.clamp01(M.spring(t - B.grab, { stiffness: 260, damping: 16 }));
        const tilt = Math.max(-5, Math.min(5, (p.x - prev.x) * 0.35));
        put(note, carried(p), ` rotate(${tilt.toFixed(2)}deg) scale(${(1 + 0.04 * lift).toFixed(4)})`);
      } else {
        const k = M.spring(t - B.drop, { stiffness: 230, damping: 15 });
        lift = 1 - M.clamp01(k);
        put(note, mix(carried(dragPoint(B.dragEnd, L)), nTo, k), ` scale(${(1 + 0.04 * lift).toFixed(4)})`);
      }
      note.classList.toggle('is-dragging', held);
      note.style.setProperty('--lift', lift.toFixed(3));

      // The landing outline snaps to the spot under the pointer while it is carried.
      const overAt = B.grab + 120 + (B.dragEnd - B.grab - 120) * 0.55;
      put(landing, t < overAt ? nFrom : mix(nFrom, nTo, M.clamp01(M.spring(t - overAt, { stiffness: 320, damping: 20 }))));
      landing.style.opacity = (M.span(t, B.grab, B.grab + 160) * (1 - M.span(t, B.drop, B.drop + 160))).toFixed(3);

      // The others move only once it is let go, each on a spring.
      ['schedule', 'due', 'focus', 'next'].forEach((id) => {
        const { from, to } = CARDS[id];
        // The long trip (Pomodoro, across the board) settles without overshoot, so it never swings past the board's edge.
        const k = t < B.drop ? 0 : M.spring(t - B.drop - REFLOW_DELAY[id], { stiffness: 190, damping: id === 'focus' ? 24 : 16 });
        put(cells[id], mix(rect(from), rect(to), k));
      });

      // Add from the shelf: a chip flies to the first free space, the card springs in and leaves the shelf.
      const study = cells.study;
      const aS = t < B.add + 380 ? 0 : M.spring(t - B.add - 380, { stiffness: 210, damping: 17 });
      put(study, rect(CARDS.study.to), ` scale(${(0.6 + 0.4 * aS).toFixed(4)})`);
      study.style.opacity = M.clamp01(aS * 1.5).toFixed(3);
      study.style.setProperty('--glow', (M.span(t, B.add + 380, B.add + 520) * (1 - M.span(t, B.add + 900, B.add + 1700))).toFixed(3));
      const gu = M.span(t, B.add + 40, B.add + 420);
      const gp = M.quad(L.dock, { x: (L.dock.x + L.study.x) / 2, y: L.study.y - 80 }, L.study, M.easeInOut(gu));
      ghost.style.opacity = t >= B.add + 40 && t < B.add + 440 ? String(Math.min(1, gu * 5)) : '0';
      ghost.style.transform = `translate(${gp.x.toFixed(1)}px, ${gp.y.toFixed(1)}px) translate(-50%, -50%) scale(${(1 - 0.2 * gu).toFixed(3)})`;
      sparkle(boardSparks, M, t, B.add + 420, L.study.x - L.origin.x, L.study.y - L.origin.y, 92);
      // The tile fades before its slot closes, so it never sits half-faded over its neighbour.
      const leave = M.easeInOut(M.span(t, B.add + 250, B.add + 650));
      studyDock.style.opacity = (1 - M.span(t, B.add + 120, B.add + 320)).toFixed(3);
      studyDock.style.marginRight = `${(-(studyDock.offsetWidth + 10 || 112) * leave).toFixed(1)}px`;
      studyDock.style.transform = `scale(${(1 - 0.3 * leave).toFixed(3)})`;
      const grow = M.easeOut(M.span(t, B.add + 700, B.add + 1700));
      attBars.forEach((el) => { el.style.width = `${(Number(el.dataset.pct) * grow).toFixed(1)}%`; });

      // What the pointer is about to press lights up.
      customBtn.classList.toggle('is-hot', t >= B.custom - 350 && t < B.custom + 120);
      addBtn.classList.toggle('is-hot', t >= B.add - 350 && t < B.add + 150);
      doneBtn.classList.toggle('is-hot', t >= B.done - 350 && t < B.done + 150);

      // Up Next keeps counting down.
      const secs = 42 * 60 + 10 - Math.floor(t / 1000);
      text.set(clockEl, `00:${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`);

      drawCursor(cursorEl, M, t, cur, [B.custom, B.add, B.done], { held, end: B.end });
      cursorEl.classList.toggle('is-grab', held);
    }

    function reset() {
      text.clear();
      spots = null;
    }

    return { duration: B.end, poster: B.grab + 120 + (B.dragEnd - B.grab - 120) * 0.62, frame, reset };
  });

  // ================================================================ bento-resize
  // The corner handle in customize mode (today/bento/editMode.js): the card stays put while the landing outline snaps
  // a row at a time under the pointer, then on release the card grows and the cards below it make room
  // (shared/bentoGrid.js resizeItem + compact).
  const RZ = { grab: 1250, rows: 1450, hold: 2550, rows2: 2950, release: 4300, done: 6700, end: 8000 };
  const RZ_ROW = 32;
  const RZ_GAP = 8;
  const RZ_CARDS = {
    schedule: { from: [0, 0, 5, 3], to: [0, 0, 5, 5] },
    due: { from: [5, 0, 4, 3] },
    focus: { from: [9, 0, 3, 3] },
    note: { from: [0, 3, 2, 2], to: [0, 5, 2, 2] },
    study: { from: [2, 3, 3, 2], to: [2, 5, 3, 2] },
    next: { from: [5, 3, 7, 2] },
  };
  const RZ_ORDER = Object.keys(RZ_CARDS);

  Show.define('bento-resize', (host, ctx) => {
    const { motion: M } = ctx;
    const mac = ctx.platform === 'darwin';
    host.classList.add('pk-sd', 'pk-sd-bento', 'pk-sd-bsz');
    host.dataset.os = mac ? 'mac' : 'win';
    host.innerHTML = `
      <div class="pk-sd-world">
        ${windowChrome(mac, `
          <div class="pk-sd-b-head">
            <div><div class="pk-sd-kicker">TODAY</div><div class="pk-sd-b-hello">Good afternoon</div></div>
            <span class="pk-sd-btn pk-sd-b-custom">${icon('grid', 13)}<span>Customize</span></span>
          </div>
          <div class="pk-sd-b-board">
            <div class="pk-sd-b-landing"></div>
            <div class="pk-sd-b-cell" data-card="schedule"><div class="pk-sd-b-card">
              <div class="pk-sd-b-h"><span>Today's classes</span><em>5</em></div>
              ${lesson('IT6012', 'Web Dev Lab', '09:00', 0)}${lesson('IT6011', 'Security', '11:00', 1)}${lesson('IT7001', 'Databases', '13:00', 2)}
              ${lesson('IT6013', 'Networks', '14:30', 3)}${lesson('IT5002', 'Statistics', '16:00', 4)}
            </div>${edit('Timetable')}</div>
            <div class="pk-sd-b-cell" data-card="due"><div class="pk-sd-b-card">
              <div class="pk-sd-b-h"><span>Due soon</span><em>3</em></div>
              ${due('Sprint 2 brief', 'Today', true)}${due('Lab 5 quiz', 'Tue')}${due('Report draft', 'Thu')}
            </div>${edit('Deadlines')}</div>
            <div class="pk-sd-b-cell" data-card="focus"><div class="pk-sd-b-card pk-sd-b-focus">
              <div class="pk-sd-b-h"><span class="is-tone">Focus</span><span class="pk-sd-b-pips"><i></i><i></i><i></i><i></i></span></div>
              <div class="pk-sd-b-dial"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="46"></circle></svg><b>25:00</b></div>
            </div>${edit('Pomodoro', true)}</div>
            <div class="pk-sd-b-cell" data-card="note"><div class="pk-sd-b-card pk-sd-b-note">
              <div class="pk-sd-b-h"><span>Note</span></div>
              <div class="pk-sd-b-li">☐ USB for lab</div>
            </div>${edit('Note', true)}</div>
            <div class="pk-sd-b-cell" data-card="study"><div class="pk-sd-b-card">
              <div class="pk-sd-b-h"><span>Study Hub</span><em>12 due</em></div>
              ${bar('IT6013', 72, 3)}${bar('IT6011', 45, 1)}
            </div>${edit('Study Hub', true)}</div>
            <div class="pk-sd-b-cell" data-card="next"><div class="pk-sd-b-card pk-sd-b-next">
              <div><span class="pk-sd-b-pill">UP NEXT · CLASS</span><b>IT6013 Networks</b><span class="pk-sd-b-sub">Room 36.104, Building 36</span></div>
              <div class="pk-sd-b-count"><b>01:12:40</b><span>starts in</span></div>
            </div>${edit('Up Next')}</div>
            <div class="pk-sd-b-sparks">${sparks(10)}</div>
          </div>
          <div class="pk-sd-b-shelf">
            <div class="pk-sd-b-shelf-head">
              <b>Widgets</b>
              <span class="pk-sd-b-hint">Drag onto the page, or press Add</span>
              <span class="pk-sd-btn is-ghost is-xs">Show</span>
              <span class="pk-sd-btn is-primary is-xs pk-sd-bsz-done">${icon('check', 11)}<span>Done</span></span>
            </div>
          </div>`)}
        ${CURSOR}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sd-world');
    const board = $('.pk-sd-b-board');
    const cells = Object.fromEntries(RZ_ORDER.map((id) => [id, host.querySelector(`[data-card="${id}"]`)]));
    const landing = $('.pk-sd-b-landing');
    const shelf = $('.pk-sd-b-shelf');
    const customBtn = $('.pk-sd-b-custom');
    const doneBtn = $('.pk-sd-bsz-done');
    const handle = cells.schedule.querySelector('.pk-sd-b-resize');
    const boardSparks = [...host.querySelectorAll('.pk-sd-b-sparks .pk-sd-spark')];
    const cursorEl = $('.pk-sd-cursor');
    host.querySelectorAll('.pk-sd-b-bar i').forEach((el) => { el.style.width = `${el.dataset.pct}%`; });

    const pitch = RZ_ROW + RZ_GAP;
    const colW = () => (board.offsetWidth ? (board.offsetWidth - 11 * RZ_GAP) / 12 : 44);
    const rect = ([c, r, w, h]) => {
      const cw = colW();
      return { x: c * (cw + RZ_GAP), y: r * pitch, w: w * cw + (w - 1) * RZ_GAP, h: h * RZ_ROW + (h - 1) * RZ_GAP };
    };
    const mix = (a, b, k) => ({ x: M.lerp(a.x, b.x, k), y: M.lerp(a.y, b.y, k), w: M.lerp(a.w, b.w, k), h: M.lerp(a.h, b.h, k) });
    const put = (el, r) => {
      el.style.width = `${r.w.toFixed(1)}px`;
      el.style.height = `${r.h.toFixed(1)}px`;
      el.style.transform = `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)`;
    };

    // The pointer's path, in board coordinates: onto the handle, down a row, a short pause, down one more.
    const grip = (h) => { const r = rect([0, 0, 5, h]); return { x: r.w - 11, y: r.h - 11 }; };
    function dragAt(t) {
      const wob = 5 * Math.sin(M.span(t, RZ.rows, RZ.release) * Math.PI * 2);
      const a = grip(3);
      const b = grip(4);
      const c = grip(5);
      const p = t < RZ.hold ? M.mixP(a, b, M.easeInOut(M.span(t, RZ.rows, RZ.hold))) : M.mixP(b, c, M.easeInOut(M.span(t, RZ.rows2, RZ.release - 250)));
      return { x: p.x + wob, y: p.y };
    }
    // The card height the landing shows for a pointer at board y (the row under the pointer, as drag.pointToCell).
    const rowsAt = (y) => Math.max(3, Math.min(5, Math.floor(y / pitch) + 1));

    let spots = null;
    function layout() {
      if (spots) return spots;
      const bp = stagePos(board, world, { x: 391, y: 232, w: 614, h: 272 });
      const origin = { x: bp.x - bp.w / 2, y: bp.y - bp.h / 2 };
      // When the landing reaches 4 and then 5 rows: the first moment the pointer enters each row.
      const snaps = [];
      let h = 3;
      for (let t = RZ.rows; t <= RZ.release; t += 10) {
        const next = rowsAt(dragAt(t).y);
        if (next !== h) { snaps.push({ t, from: h, to: next }); h = next; }
      }
      spots = {
        origin,
        snaps,
        custom: stagePos(customBtn, world, { x: 650, y: 60 }),
        done: stagePos(doneBtn, world, { x: 670, y: 380 }),
        handle: stagePos(handle, world, { x: 300, y: 170 }),
        sched: rect(RZ_CARDS.schedule.to),
      };
      return spots;
    }

    function cursorAt(t, L) {
      const o = L.origin;
      const onBoard = (p) => ({ x: o.x + p.x, y: o.y + p.y });
      const start = { x: 560, y: 410 };
      if (t < RZ.grab) return M.mixP(start, onBoard(grip(3)), M.easeInOut(M.span(t, 150, RZ.grab - 80)));
      if (t < RZ.release + 300) return onBoard(dragAt(t));
      const end = onBoard(dragAt(RZ.release));
      if (t < RZ.done + 150) return M.mixP(end, L.done, M.easeInOut(M.span(t, RZ.release + 700, RZ.done - 70)));
      return M.mixP(L.done, { x: 560, y: 300 }, M.easeInOut(M.span(t, RZ.done + 400, RZ.end - 300)));
    }

    function frame(t) {
      const L = layout();
      const editing = t < RZ.done + 60;
      customBtn.classList.toggle('is-on', editing);
      host.classList.toggle('is-editing', editing);
      const off = M.span(t, RZ.done + 40, RZ.done + 260);
      // The demo opens already in customize mode (the overlays and the shelf are there from the first frame).
      RZ_ORDER.forEach((id) => cells[id].style.setProperty('--edit', (1 - off).toFixed(3)));
      shelf.style.transform = `translateY(${(M.easeIn(M.span(t, RZ.done + 60, RZ.done + 420)) * 70).toFixed(1)}px)`;

      // While the handle is held, only the landing moves, snapping a row at a time.
      const held = t >= RZ.grab && t < RZ.release;
      const sched = cells.schedule;
      sched.classList.toggle('is-dragging', held);
      handle.classList.toggle('is-held', held || (t >= RZ.grab - 250 && t < RZ.grab));
      let shown = rect(RZ_CARDS.schedule.from);
      for (const s of L.snaps) {
        if (t < s.t) break;
        shown = mix(rect([0, 0, 5, s.from]), rect([0, 0, 5, s.to]), M.clamp01(M.spring(t - s.t, { stiffness: 340, damping: 20 })));
      }
      put(landing, shown);
      landing.style.opacity = (M.span(t, RZ.grab, RZ.grab + 140) * (1 - M.span(t, RZ.release + 60, RZ.release + 260))).toFixed(3);

      // Let go: the card grows into the outline, and the two cards under it step down on springs.
      const grow = t < RZ.release ? 0 : M.spring(t - RZ.release, { stiffness: 200, damping: 15 });
      put(sched, mix(rect(RZ_CARDS.schedule.from), rect(RZ_CARDS.schedule.to), grow));
      sched.style.setProperty('--glow', (M.span(t, RZ.release + 120, RZ.release + 280) * (1 - M.span(t, RZ.release + 700, RZ.release + 1500))).toFixed(3));
      ['note', 'study'].forEach((id, i) => {
        const { from, to } = RZ_CARDS[id];
        const k = t < RZ.release ? 0 : M.spring(t - RZ.release - 50 - i * 60, { stiffness: 190, damping: 14 });
        put(cells[id], mix(rect(from), rect(to), k));
      });
      ['due', 'focus', 'next'].forEach((id) => put(cells[id], rect(RZ_CARDS[id].from)));
      sparkle(boardSparks, M, t, RZ.release + 160, L.sched.x + L.sched.w, L.sched.y + L.sched.h, 46);

      doneBtn.classList.toggle('is-hot', t >= RZ.done - 350 && t < RZ.done + 150);
      drawCursor(cursorEl, M, t, cursorAt(t, L), [RZ.done], { held, end: RZ.end });
      cursorEl.classList.toggle('is-grab', held);
    }

    return { duration: RZ.end, poster: RZ.rows2 + 600, frame, reset() { spots = null; } };
  });
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/help/showcase/study.js */
// Docs demos for the "study" pages. Built on features/help/showcase/stage.js, drawn from the app's own parts.
//
// "review-rate" (Daily Review): a flashcard flips to its answer, the pointer rates it Good, it slides away, the next
// card arrives, Space reveals it, the pointer rates it Easy, and the queue ends on "All Caught Up". Mirrors
// features/study/practice.js (renderStudyPractice, renderPracticeRatingBar) and its markup in index.html.
//
// "exam-mode" (Practice and Exam mode): a timed mock exam of four questions answered with Next, one of them wrong,
// then Finish & Submit, the checkpoint sheet, and the grade with the score counting up; the Incorrect filter then
// shows the missed question marked. Mirrors features/study/exam.js (renderExamQuestion, the confirm sheet,
// renderExamResults).
//
// Both reuse the app's own study classes (study-arena-card, study-fsrs-rate-btn, study-mcq-opt, study-exam-dot, …)
// so they look like the real thing; 70-help-show-study.css only lays them out on the stage. frame(t) is a pure
// function of t: every class, text and transform is worked out from t alone, so the player can seek anywhere.
(function attachHelpShowcase_study(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  // ---------------------------------------------------------------- shared bits
  const CURSOR_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg>';
  const POINTER = `<div class="pk-sds-cursor">${CURSOR_SVG}<span class="pk-sds-ring"></span></div>`;
  const cls = (el, name, on) => { if (el && el.classList.contains(name) !== Boolean(on)) el.classList.toggle(name, Boolean(on)); };
  const txt = (el, s) => { if (el && el.textContent !== s) el.textContent = s; };

  /** A point inside `el` in stage px (fx, fy are fractions of its box). Offsets ignore transforms, so this is where
   *  the element settles. Null while it is not laid out. */
  function pointIn(el, root, fx = 0.5, fy = 0.5) {
    if (!el || !el.offsetWidth) return null;
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { x: x + el.offsetWidth * fx, y: y + el.offsetHeight * fy };
  }

  /** pointIn for a control inside a sheet that is centred with translate(-50%, -50%): offsets ignore that shift, so
   *  take half the sheet's size back off, or the pointer lands down and to the right of the sheet. */
  function pointInSheet(el, sheet, root, fx, fy) {
    const p = pointIn(el, root, fx, fy);
    if (!p || !sheet.offsetWidth) return null;
    return { x: p.x - sheet.offsetWidth / 2, y: p.y - sheet.offsetHeight / 2 };
  }

  /** The pointer glides between `stops` ([start, point, ms]) and clicks at `clicks`; drawn from t alone. */
  function drawCursor(M, el, ring, t, stops, clicks, end) {
    let p = stops[0][1];
    for (let i = 1; i < stops.length; i++) {
      const [at, to, dur = 700] = stops[i];
      if (t >= at) p = M.mixP(p, to, M.easeInOut(M.span(t, at, at + dur)));
    }
    const since = clicks.reduce((best, c) => (t >= c && t - c < best ? t - c : best), Infinity);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${since < 110 ? 0.86 : 1})`;
    el.style.opacity = (M.clamp01(t / 300) * (1 - M.span(t, end - 500, end))).toFixed(3);
    const u = since < 420 ? since / 420 : 1;
    ring.style.opacity = (0.9 * (1 - u)).toFixed(3);
    ring.style.transform = `scale(${(0.3 + 1.1 * M.easeOut(u)).toFixed(3)})`;
  }

  /** A calm sparkle burst: dots drift out of `at` from `t0` and fade. */
  const sparkles = (n) => Array.from({ length: n }, (_, i) => `<i class="pk-sds-spark" data-k="${i % 4}"></i>`).join('');
  function drawSparkles(M, nodes, t, t0, at) {
    nodes.forEach((el, i) => {
      const a = (i / nodes.length) * Math.PI * 2 + 0.4;
      const dist = 70 + (i % 3) * 22;
      const u = M.span(t, t0 + i * 28, t0 + 950 + i * 28);
      const k = M.easeOut(u);
      el.style.opacity = u > 0 && u < 1 ? Math.sin(Math.PI * u).toFixed(3) : '0';
      el.style.transform = `translate(${(at.x + Math.cos(a) * dist * 1.5 * k).toFixed(1)}px, ${(at.y + Math.sin(a) * dist * 0.7 * k).toFixed(1)}px) scale(${(1 - 0.6 * u).toFixed(3)})`;
    });
  }

  // ================================================================ review-rate
  const CARDS = [
    {
      deck: 'IT6012 · Networks', status: 'Due Review · 3 rev',
      prompt: 'What does a router check first to pick a route?',
      answer: 'The longest prefix match in its routing table.',
      expl: 'Ties then go to administrative distance, then metric.',
      intervals: ['10m', '2d', '5d', '12d'],
    },
    {
      deck: 'IT6015 · Databases', status: 'New',
      prompt: 'Which SQL clause filters groups after GROUP BY?',
      answer: 'HAVING',
      expl: 'WHERE filters rows before grouping; HAVING filters the groups.',
      intervals: ['1m', '6m', '10m', '3d'],
    },
  ];
  const RATINGS = ['Again', 'Hard', 'Good', 'Easy'];
  const R = {
    click1: 1150, bar1: 1800, hot1: 2500, rate1: 2800, out1: 3000, count: 3250, in2: 3350,
    space: 4700, bar2: 5350, hot2: 6050, rate2: 6300, out2: 6500, done: 7050, end: 9300,
  };
  const FLIP_MS = 620;

  Show.define('review-rate', (host, ctx) => {
    const M = ctx.motion;
    const cardHtml = (c, i) => `
      <div class="study-arena-card pk-sds-card" data-card="${i}">
        <div class="pk-sds-row">
          <span class="study-type-badge">Flashcard</span>
          <span class="pill pill-accent mono">${c.deck}</span>
          <span class="pill pill-neutral mono">${c.status}</span>
          <span class="pk-sds-grow"></span>
          <span class="btn btn-ghost btn-xs">Edit</span>
        </div>
        <div class="study-prompt-text">${c.prompt}</div>
        <div class="pk-sds-flip">
          <div class="study-flashcard-box pk-sds-face is-front"><div class="pk-sds-hint">Click card or press <kbd class="kbd">Space</kbd> to show answer</div></div>
          <div class="study-flashcard-box pk-sds-face is-back"><div class="pk-sds-ans">${c.answer}</div><div class="pk-sds-expl">${c.expl}</div></div>
        </div>
      </div>`;
    host.classList.add('pk-sds', 'pk-sds-rr');
    host.innerHTML = `
      <div class="pk-sds-app">
        <div class="card pk-sds-head">
          <div class="pk-sds-row">
            <span class="pill pill-accent mono">ALL SUBJECTS</span>
            <span class="pill pill-neutral mono">46 cards</span>
            <span class="pill pill-neutral mono pk-sds-limits">12/20 new · 78/200 rev</span>
          </div>
          <h2 class="pk-sds-title">Daily Review — All Subjects</h2>
        </div>
        <div class="pk-sds-progress">
          <div class="study-progress-track"><div class="study-progress-fill"></div></div>
          <span class="mono pk-sds-stats">4 due · 1 new · 3 rated</span>
          <span class="mono pk-sds-count">4 / 5</span>
        </div>
        <div class="pk-sds-arena">
          ${CARDS.map(cardHtml).join('')}
          <div class="study-arena-card pk-sds-card pk-sds-done">
            <span class="pill pill-submitted mono">Daily Queue Complete</span>
            <h3>All Caught Up — 5 cards reviewed!</h3>
            <p>Every due &amp; new card in this scope has been scheduled. Switch to All Cards to keep practicing anytime.</p>
            <div class="pk-sds-row pk-sds-center">
              <span class="btn btn-primary btn-sm">Practice All Cards (46)</span>
              <span class="btn btn-sm">Refresh Due Queue</span>
              <span class="btn btn-sm">Start Exam Mode</span>
            </div>
          </div>
        </div>
        <div class="pk-sds-under">
          <div class="pk-sds-reveal"><span class="btn btn-primary btn-sm">Show Answer <span class="mono">[Space]</span></span></div>
          <div class="study-fsrs-rating-bar pk-sds-rates">
            ${RATINGS.map((r, i) => `<span class="study-fsrs-rate-btn${i === 2 ? ' is-suggested' : ''}" data-rating="${i + 1}"><b>${r} <span class="mono">[${i + 1}]</span></b><span class="mono pk-sds-ivl"></span></span>`).join('')}
          </div>
        </div>
        <div class="study-fsrs-key-hints pk-sds-hints">
          <span><kbd class="kbd pk-sds-space">Space</kbd> Reveal / Check</span>
          <span><kbd class="kbd">1</kbd> Again</span><span><kbd class="kbd">2</kbd> Hard</span>
          <span><kbd class="kbd">3</kbd> Good</span><span><kbd class="kbd">4</kbd> Easy</span>
        </div>
      </div>
      <div class="pk-sds-keycap"><kbd class="kbd">Space</kbd></div>
      <div class="pk-sds-float"></div>
      ${sparkles(12)}
      ${POINTER}`;

    const $ = (s) => host.querySelector(s);
    const cards = [...host.querySelectorAll('.pk-sds-card[data-card]')];
    const done = $('.pk-sds-done');
    const rates = $('.pk-sds-rates');
    const rateBtns = [...rates.children];
    const ivls = [...host.querySelectorAll('.pk-sds-ivl')];
    const reveal = $('.pk-sds-reveal');
    const hints = $('.pk-sds-hints');
    const spaceKbd = $('.pk-sds-space');
    const keycap = $('.pk-sds-keycap');
    const floatEl = $('.pk-sds-float');
    const fill = $('.study-progress-fill');
    const count = $('.pk-sds-count');
    const stats = $('.pk-sds-stats');
    const limits = $('.pk-sds-limits');
    const sparks = [...host.querySelectorAll('.pk-sds-spark')];
    const cursor = $('.pk-sds-cursor');
    const ring = $('.pk-sds-ring');

    let spots = null;
    function measure() {
      if (spots) return spots;
      const flip = pointIn(cards[0].querySelector('.pk-sds-flip'), host);
      const good = pointIn(rateBtns[2], host);
      const easy = pointIn(rateBtns[3], host);
      const title = pointIn(done.querySelector('h3'), host);
      const keyAt = pointIn(rates, host);
      if (!flip || !good || !easy || !title || !keyAt) return { flip: { x: 360, y: 270 }, good: { x: 446, y: 372 }, easy: { x: 610, y: 372 }, title: { x: 360, y: 230 }, keyAt: { x: 360, y: 372 } };
      spots = { flip, good, easy, title, keyAt };
      return spots;
    }

    function flipCard(card, t, at) {
      const u = M.easeInOut(M.span(t, at, at + FLIP_MS));
      const a = 180 * u;
      const s = (1 + 0.04 * Math.sin(Math.PI * u)).toFixed(4);
      card.querySelector('.is-front').style.transform = `rotateX(${(-a).toFixed(2)}deg) scale(${s})`;
      card.querySelector('.is-back').style.transform = `rotateX(${(180 - a).toFixed(2)}deg) scale(${s})`;
    }

    function slide(el, t, inAt, outAt) {
      let x = 0;
      let rot = 0;
      let op = 1;
      if (inAt != null) {
        const s = M.spring(Math.max(0, t - inAt), { stiffness: 170, damping: 17 });
        x = 280 * (1 - s);
        op = M.span(t, inAt, inAt + 260);
      }
      if (outAt != null && t >= outAt) {
        // Gone (faded) before the next card arrives, so the two never overlap.
        const u = M.easeIn(M.span(t, outAt, outAt + 440));
        x = -300 * u;
        rot = -5 * u;
        op = 1 - M.span(t, outAt + 60, outAt + 320);
      }
      el.style.opacity = op.toFixed(3);
      el.style.transform = `translateX(${x.toFixed(1)}px) rotate(${rot.toFixed(2)}deg)`;
    }

    function frame(t) {
      const S = measure();
      const second = t >= R.count;

      // Cards: the first slides away, the second arrives, then the finished card
      slide(cards[0], t, null, R.out1);
      slide(cards[1], t, R.in2, R.out2);
      flipCard(cards[0], t, R.click1);
      flipCard(cards[1], t, R.space);
      const ds = M.spring(Math.max(0, t - R.done), { stiffness: 190, damping: 13 });
      done.style.opacity = M.span(t, R.done, R.done + 220).toFixed(3);
      done.style.transform = `translateY(${(18 * (1 - ds)).toFixed(1)}px) scale(${(0.94 + 0.06 * ds).toFixed(4)})`;
      drawSparkles(M, sparks, t, R.done + 260, S.title);

      // Show Answer, then the rating bar with the next interval on each button
      const c = second ? CARDS[1] : CARDS[0];
      ivls.forEach((el, i) => txt(el, c.intervals[i]));
      cls(reveal, 'is-on', t < R.click1 || (t >= R.in2 + 250 && t < R.space));
      const barAt = t >= R.bar2 ? R.bar2 : R.bar1;
      const rateAt = t >= R.bar2 ? R.rate2 : R.rate1;
      if (t >= barAt && t < rateAt + 160) {
        const s = M.spring(t - barAt, { stiffness: 220, damping: 16 });
        rates.style.opacity = M.span(t, barAt, barAt + 180).toFixed(3);
        rates.style.transform = `translateY(${(14 * (1 - s)).toFixed(1)}px)`;
      } else {
        rates.style.opacity = '0';
        rates.style.transform = 'translateY(14px)';
      }
      rateBtns.forEach((b, i) => {
        cls(b, 'is-hot', (i === 2 && t >= R.hot1 && t < R.rate1 + 160) || (i === 3 && t >= R.hot2 && t < R.rate2 + 160));
        cls(b, 'is-pressed', (i === 2 && t >= R.rate1 && t < R.rate1 + 130) || (i === 3 && t >= R.rate2 && t < R.rate2 + 130));
      });

      // "See again in …" rises from the rated button
      const late = t >= R.rate2;
      // It rises and fades before the next card (or the finished panel) arrives.
      const fu = M.span(t, (late ? R.rate2 : R.rate1) + 60, (late ? R.rate2 : R.rate1) + 760);
      if (t >= R.rate1 + 60 && fu < 1) {
        const from = late ? S.easy : S.good;
        txt(floatEl, `See again in ${late ? CARDS[1].intervals[3] : CARDS[0].intervals[2]}`);
        floatEl.style.opacity = (M.span(fu, 0, 0.12) * (1 - M.span(fu, 0.4, 0.75))).toFixed(3);
        floatEl.style.transform = `translate(${from.x.toFixed(1)}px, ${(from.y - 48 - 30 * M.easeOut(fu)).toFixed(1)}px)`;
      } else floatEl.style.opacity = '0';
      cls(floatEl, 'is-easy', late);

      // Space reveals the second card
      const k = t - (R.space - 260);
      if (k >= 0 && k < 1000) {
        const s = M.spring(k, { stiffness: 260, damping: 14 });
        keycap.style.opacity = (1 - M.span(k, 700, 1000)).toFixed(3);
        keycap.style.transform = `translate(${S.keyAt.x.toFixed(1)}px, ${S.keyAt.y.toFixed(1)}px) scale(${(0.6 + 0.4 * s).toFixed(3)})`;
      } else keycap.style.opacity = '0';
      cls(keycap, 'is-down', t >= R.space - 60 && t < R.space + 160);
      cls(spaceKbd, 'is-down', t >= R.space - 60 && t < R.space + 200);
      hints.style.opacity = (1 - M.span(t, R.done - 200, R.done + 100)).toFixed(3);

      // Progress, counts and the daily budget pill
      fill.style.width = `${M.lerp(80, 100, M.easeOut(M.span(t, R.count, R.count + 500))).toFixed(2)}%`;
      cls(fill, 'is-glow', t >= R.done);
      txt(count, second ? '5 / 5' : '4 / 5');
      const bump = t >= R.count && t < R.count + 600 ? M.spring(t - R.count, { stiffness: 300, damping: 10 }) : 1;
      count.style.transform = `scale(${(1 + 0.3 * (1 - bump)).toFixed(3)})`;
      const rated = 3 + (t >= R.rate1 + 150 ? 1 : 0) + (t >= R.rate2 + 150 ? 1 : 0);
      txt(stats, `4 due · 1 new · ${rated} rated`);
      txt(limits, `${t >= R.rate2 + 150 ? 13 : 12}/20 new · ${75 + rated}/200 rev`);
      cls(limits, 'is-bump', (t >= R.rate1 + 150 && t < R.rate1 + 650) || (t >= R.rate2 + 150 && t < R.rate2 + 650));

      drawCursor(M, cursor, ring, t, [
        [0, { x: 640, y: 440 }],
        [300, { x: S.flip.x + 40, y: S.flip.y + 6 }, 800],
        [1800, { x: S.good.x + 34, y: S.good.y + 10 }, 700],
        [3050, { x: 668, y: 250 }, 900],
        [5350, { x: S.easy.x + 34, y: S.easy.y + 10 }, 700],
        [7300, { x: 600, y: 410 }, 1200],
      ], [R.click1, R.rate1, R.rate2], R.end);
    }

    return {
      duration: R.end,
      poster: R.rate1 - 120, // the answer showing, Good about to be pressed
      frame,
      reset() { spots = null; },
    };
  });

  // ================================================================ exam-mode
  const QS = [
    { type: 'MCQ', prompt: 'Which OSI layer does a switch work at?', opts: ['Physical', 'Data link', 'Network', 'Transport'], pick: 1 },
    { type: 'True / False', prompt: 'A /26 subnet has 64 usable host addresses.', opts: ['True', 'False'], pick: 0 },
    { type: 'Short answer', prompt: 'Which protocol gives a host its IP address automatically?', typed: 'DHCP', pick: 0 },
    { type: 'Numerical', prompt: 'How many usable host addresses does a /27 subnet have?', typed: '30', pick: 0 },
  ];
  const E = {
    picks: [950, 2650, 4350, 6050], nexts: [1650, 3350, 5050], submit: 6850, sheet: 6900, confirm: 7750,
    results: 7950, scoreFrom: 8250, scoreTo: 9350, filter: 10200, end: 11600,
  };
  const SCORE = 75; // 3 of 4 auto-marked questions right
  const elapsedAt = (t) => 170 + Math.floor(Math.min(t, E.confirm) / 500); // fast-forwarded: 2 s a second
  const clock = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
  const spoken = (sec) => (sec % 60 ? `${Math.floor(sec / 60)}m ${sec % 60}s` : `${Math.floor(sec / 60)}m`);

  Show.define('exam-mode', (host, ctx) => {
    const M = ctx.motion;
    const letter = (i) => String.fromCharCode(65 + i);
    const qHtml = (q, i) => `
      <div class="study-arena-card pk-sds-q" data-q="${i}">
        <div class="pk-sds-row">
          <span class="study-type-badge">${q.type}</span>
          <span class="pk-sds-grow"></span>
          <span class="mono pk-sds-meta">Question ${i + 1} of ${QS.length} · Exam Mode</span>
          <span class="btn btn-xs">⚐ Flag</span>
        </div>
        <div class="study-prompt-text">${q.prompt}</div>
        <div class="pk-sds-meta">${q.typed ? (q.type === 'Numerical' ? 'Enter a number.' : 'Type your answer.') : 'Select one answer.'}</div>
        <div class="pk-sds-opts">
          ${q.typed ? '<span class="study-mcq-opt pk-sds-input" data-o="0"><span class="mono pk-sds-typed"></span><span class="pk-sds-caret"></span></span>' : q.opts.map((o, j) => `<span class="study-mcq-opt" data-o="${j}"><span class="mono pk-sds-letter">${letter(j)}.</span><span>${o}</span></span>`).join('')}
        </div>
      </div>`;
    const finalSec = elapsedAt(E.confirm);
    host.classList.add('pk-sds', 'pk-sds-ex');
    host.innerHTML = `
      <div class="pk-sds-app">
        <div class="pk-sds-row pk-sds-top">
          <span class="pill pill-accent mono">IT6012</span>
          <b>Networks Midterm</b>
          <span class="pill pill-neutral mono">38 cards</span>
          <span class="segmented"><span>Practice</span><span class="active">Exam Mode</span><span>Question Bank</span></span>
        </div>
        <div class="pk-sds-runner">
          <div class="card study-exam-bar pk-sds-bar">
            <div class="pk-sds-row">
              <span class="pill pill-accent mono pk-sds-timer">02:50</span>
              <span class="mono pk-sds-meta pk-sds-answered">0 / 4 answered</span>
            </div>
            <div class="pk-sds-row">
              <span class="pk-sds-sync"><i></i>Update review schedule</span>
              <span class="btn btn-sm">Restart Exam</span>
              <span class="btn btn-primary btn-sm pk-sds-submit">Finish &amp; Submit</span>
            </div>
          </div>
          <div class="study-exam-nav">${QS.map((_, i) => `<span class="study-exam-dot">${i + 1}</span>`).join('')}</div>
          <div class="pk-sds-qs">${QS.map(qHtml).join('')}</div>
          <div class="pk-sds-nav">
            <span class="btn btn-sm">← Previous</span>
            <span class="btn btn-primary btn-sm pk-sds-next">Next Question →</span>
          </div>
        </div>
        <div class="pk-sds-results">
          <div class="card study-exam-score-hero">
            <div class="pk-sds-scorebox">
              <div class="pk-sds-row">
                <span class="pill pill-accent mono">Latest Attempt</span>
                <span class="pill pill-neutral mono">⏱ ${spoken(finalSec)} (${clock(finalSec)})</span>
              </div>
              <h2 class="pk-sds-score"><span class="pk-sds-pct">0%</span></h2>
              <div class="study-exam-breakdown-row">
                <span class="pill pill-submitted mono">✓ 3 Correct</span>
                <span class="pill pill-urgent mono">✗ 1 Incorrect</span>
                <span class="mono pk-sds-meta">4 total questions</span>
              </div>
            </div>
            <div class="pk-sds-row pk-sds-filters">
              <span class="btn btn-sm pk-sds-all">All (4)</span>
              <span class="btn btn-sm pk-sds-wrongbtn">Incorrect (1)</span>
              <span class="btn btn-sm">Practice Missed →</span>
              <span class="btn btn-primary btn-sm">Retake Exam</span>
            </div>
          </div>
          <div class="pk-sds-list">
            <div class="card study-review-card is-pass pk-sds-rv">
              <div class="pk-sds-row"><span class="study-type-badge">#1 · MCQ</span><span class="pill pill-submitted mono">✓ Correct</span></div>
              <div class="study-prompt-text">${QS[0].prompt}</div>
              <span class="study-mcq-opt is-correct"><span class="mono pk-sds-letter">B.</span><span>${QS[0].opts[1]}</span></span>
            </div>
            <div class="card study-review-card is-fail pk-sds-rv">
              <div class="pk-sds-row"><span class="study-type-badge">#2 · True / False</span><span class="pill pill-urgent mono">✗ Incorrect</span></div>
              <div class="study-prompt-text">${QS[1].prompt}</div>
              <div class="pk-sds-opts pk-sds-two">
                <span class="study-mcq-opt is-wrong pk-sds-missed"><span class="mono pk-sds-letter">A.</span><span>True</span><span class="pk-sds-tag">Your answer</span></span>
                <span class="study-mcq-opt is-correct"><span class="mono pk-sds-letter">B.</span><span>False</span></span>
              </div>
              <div class="study-review-correct-box"><div class="field-label">Correct Answer</div><div>False. A /26 has 64 addresses, and 62 of them are usable by hosts.</div></div>
            </div>
          </div>
        </div>
      </div>
      <div class="pk-sds-veil"></div>
      <div class="pk-sds-sheet">
        <div class="field-label mono pk-sds-eyebrow">FINISH &amp; SUBMIT</div>
        <h2>Finish &amp; Submit Exam?</h2>
        <div class="study-exam-confirm-stats"><span class="pill pill-submitted mono">4 / 4 Answered</span><span class="pill pill-neutral mono">⏱ ${spoken(finalSec)}</span></div>
        <p>All 4 questions are answered. Ready to grade your attempt and save it to Review History?</p>
        <div class="pk-sds-row pk-sds-end"><span class="btn btn-sm">Keep Working</span><span class="btn btn-sm btn-primary pk-sds-ok">Finish &amp; Submit</span></div>
      </div>
      ${sparkles(10)}
      ${POINTER}`;

    const $ = (s) => host.querySelector(s);
    const qEls = [...host.querySelectorAll('.pk-sds-q')];
    const dots = [...host.querySelectorAll('.study-exam-dot')];
    const runner = $('.pk-sds-runner');
    const results = $('.pk-sds-results');
    const timer = $('.pk-sds-timer');
    const answered = $('.pk-sds-answered');
    const next = $('.pk-sds-next');
    const submitBtn = $('.pk-sds-submit');
    const veil = $('.pk-sds-veil');
    const sheet = $('.pk-sds-sheet');
    const okBtn = $('.pk-sds-ok');
    const pct = $('.pk-sds-pct');
    const allBtn = $('.pk-sds-all');
    const wrongBtn = $('.pk-sds-wrongbtn');
    const rv = [...host.querySelectorAll('.pk-sds-rv')];
    const missed = $('.pk-sds-missed');
    const sparks = [...host.querySelectorAll('.pk-sds-spark')];
    const cursor = $('.pk-sds-cursor');
    const ring = $('.pk-sds-ring');

    let spots = null;
    function measure() {
      if (spots) return spots;
      const m = {
        opts: QS.map((q, i) => pointIn(qEls[i].querySelector(`[data-o="${q.pick}"]`), host, 0.16, 0.55)),
        next: pointIn(next, host, 0.55, 0.6),
        submit: pointIn(submitBtn, host, 0.55, 0.6),
        ok: pointInSheet(okBtn, sheet, host, 0.55, 0.6),
        wrongBtn: pointIn(wrongBtn, host, 0.55, 0.6),
        score: pointIn(pct, host),
        lift: rv[0].offsetHeight,
      };
      if (m.opts.some((p) => !p) || !m.next || !m.submit || !m.ok || !m.wrongBtn || !m.score) {
        return { opts: QS.map(() => ({ x: 120, y: 250 })), next: { x: 640, y: 410 }, submit: { x: 640, y: 40 }, ok: { x: 470, y: 290 }, wrongBtn: { x: 520, y: 60 }, score: { x: 120, y: 70 }, lift: 120 };
      }
      spots = m;
      return spots;
    }

    function frame(t) {
      const S = measure();
      const cur = E.nexts.filter((n) => t >= n + 60).length;

      // Questions slide left as Next is pressed; the next one springs in from the right
      qEls.forEach((el, i) => {
        el.querySelectorAll('.study-mcq-opt').forEach((o, j) => {
          cls(o, 'is-selected', j === QS[i].pick && t >= E.picks[i]);
          cls(o, 'is-hot', j === QS[i].pick && t >= E.picks[i] - 260 && t < E.picks[i]);
        });
        // Typed answers appear a key at a time after the click
        if (QS[i].typed) txt(el.querySelector('.pk-sds-typed'), QS[i].typed.slice(0, Math.max(0, Math.floor((t - E.picks[i]) / 110) + 1)));
        const inAt = i === 0 ? null : E.nexts[i - 1] + 60;
        const outAt = i < E.nexts.length ? E.nexts[i] + 60 : null;
        let x = 0;
        let op = 1;
        if (inAt != null) {
          x = 60 * (1 - M.spring(Math.max(0, t - inAt), { stiffness: 200, damping: 18 }));
          op = M.span(t, inAt + 140, inAt + 340);
        }
        if (outAt != null && t >= outAt) {
          // The old question is gone before the next one shows, so their options never overlap.
          const u = M.easeIn(M.span(t, outAt, outAt + 240));
          x = -70 * u;
          op = Math.min(op, 1 - M.span(t, outAt, outAt + 150));
        }
        el.style.opacity = op.toFixed(3);
        el.style.transform = `translateX(${x.toFixed(1)}px)`;
      });
      dots.forEach((d, i) => {
        cls(d, 'is-current', i === cur);
        cls(d, 'is-answered', t >= E.picks[i]);
        const pop = t >= E.picks[i] && t < E.picks[i] + 600 ? M.spring(t - E.picks[i], { stiffness: 320, damping: 11 }) : 1;
        d.style.transform = `scale(${(1 + 0.22 * (1 - pop)).toFixed(3)})`;
      });
      txt(answered, `${E.picks.filter((p) => t >= p).length} / ${QS.length} answered`);
      txt(timer, clock(elapsedAt(t)));
      txt(next, cur === QS.length - 1 ? 'Review / Submit Exam' : 'Next Question →');
      cls(next, 'is-hot', E.nexts.some((n) => t >= n - 250 && t < n + 120));
      cls(next, 'is-pressed', E.nexts.some((n) => t >= n && t < n + 120));
      cls(submitBtn, 'is-hot', t >= E.submit - 250 && t < E.submit + 140);
      cls(submitBtn, 'is-pressed', t >= E.submit && t < E.submit + 120);

      // The checkpoint sheet
      const sheetOn = t >= E.sheet && t < E.confirm + 220;
      const sOut = M.span(t, E.confirm + 40, E.confirm + 220);
      veil.style.opacity = sheetOn ? (M.span(t, E.sheet, E.sheet + 200) * (1 - sOut)).toFixed(3) : '0';
      if (sheetOn) {
        const s = M.spring(t - E.sheet, { stiffness: 260, damping: 18 });
        sheet.style.opacity = (M.span(t, E.sheet, E.sheet + 160) * (1 - sOut)).toFixed(3);
        sheet.style.transform = `translate(-50%, -50%) translateY(${(8 * (1 - s)).toFixed(1)}px) scale(${(0.96 + 0.04 * s - 0.03 * sOut).toFixed(4)})`;
      } else sheet.style.opacity = '0';
      cls(okBtn, 'is-hot', t >= E.confirm - 250 && t < E.confirm + 140);
      cls(okBtn, 'is-pressed', t >= E.confirm && t < E.confirm + 120);

      // The runner gives way to the results
      const rOut = M.span(t, E.results - 150, E.results + 100);
      runner.style.opacity = (1 - rOut).toFixed(3);
      runner.style.visibility = rOut >= 1 ? 'hidden' : '';
      results.style.visibility = t < E.results ? 'hidden' : 'visible';
      results.style.opacity = M.span(t, E.results + 90, E.results + 330).toFixed(3);
      results.style.transform = `translateY(${(22 * (1 - M.spring(Math.max(0, t - E.results), { stiffness: 170, damping: 15 }))).toFixed(1)}px)`;
      txt(pct, `${Math.round(SCORE * M.easeOut(M.span(t, E.scoreFrom, E.scoreTo)))}%`);
      drawSparkles(M, sparks, t, E.scoreTo + 40, { x: S.score.x + 30, y: S.score.y });

      // The Incorrect filter: #1 drops out, #2 moves up and its wrong answer is marked
      cls(allBtn, 'btn-primary', t < E.filter);
      cls(wrongBtn, 'btn-primary', t >= E.filter);
      cls(wrongBtn, 'is-hot', t >= E.filter - 250 && t < E.filter);
      cls(wrongBtn, 'is-pressed', t >= E.filter && t < E.filter + 120);
      const fu = M.easeInOut(M.span(t, E.filter + 60, E.filter + 460));
      rv[0].style.opacity = (1 - fu).toFixed(3);
      rv[0].style.transform = `scale(${(1 - 0.04 * fu).toFixed(4)})`;
      rv[1].style.transform = `translateY(${(-(S.lift + 10) * fu).toFixed(1)}px)`;
      const pulse = M.span(t, E.filter + 450, E.filter + 1650);
      cls(missed, 'is-marked', t >= E.filter + 450);
      missed.style.setProperty('--pk-sds-pulse', pulse > 0 && pulse < 1 ? Math.sin(Math.PI * pulse).toFixed(3) : '0');

      drawCursor(M, cursor, ring, t, [
        [0, { x: 600, y: 440 }],
        [200, S.opts[0], 650],
        [1050, S.next, 500],
        [1900, S.opts[1], 650],
        [2750, S.next, 500],
        [3600, S.opts[2], 650],
        [4450, S.next, 500],
        [5300, S.opts[3], 650],
        [6150, S.submit, 600],
        [7050, S.ok, 600],
        [8000, { x: 640, y: 330 }, 900],
        [9450, S.wrongBtn, 650],
        [10800, { x: 660, y: 420 }, 900],
      ], [...E.picks, ...E.nexts, E.submit, E.confirm, E.filter], E.end);
    }

    return {
      duration: E.end,
      poster: E.filter + 1100, // the grade, with the missed question marked
      frame,
      reset() { spots = null; },
    };
  });

  // ================================================================ deck-merge
  // Select two decks in the Decks sidebar, Merge, confirm the sheet, and the two rows fold into one merged deck that
  // keeps the Exam priority. Mirrors features/study/hub.js (renderStudyDeckSidebar, syncMultiDeckBar) and
  // features/study/decks.js (the merge sheet's summary and its toast), with the app's own deck-list classes.
  const DM = { select: 800, pickA: 1700, pickB: 2500, merge: 3400, sheet: 3550, confirm: 5300, fold: 5450, end: 8600 };
  const DM_DECKS = [
    { id: 'a', code: 'IT6011', prio: 'Exam · 9d', counts: [8, 3, 14], title: 'Midterm 1 Revision', tags: ['midterm'] },
    { id: 'b', code: 'IT6011', cards: 36, title: 'IT6011 Quiz Question Bank', tags: ['quiz-bank'] },
    { id: 'c', code: 'IT6012', counts: [5, 0, 9], title: 'Web Dev Lab Notes', tags: ['lab'] },
    { id: 'd', code: 'IT7001', prio: 'Maintaining', cards: 22, title: 'SQL Joins', tags: ['sql'] },
    { id: 'm', code: 'IT6011', prio: 'Exam · 9d', counts: [8, 3, 14], title: 'Midterm 1 Revision + IT6011 Quiz Question Bank', tags: ['midterm', 'quiz-bank'] },
  ];
  const DM_TITLE = 'Midterm 1 Revision + IT6011 Quiz Question Bank';

  Show.define('deck-merge', (host, ctx) => {
    const M = ctx.motion;
    const deckRow = (d) => {
      const [n = 0, l = 0, du = 0] = d.counts || [];
      const counts = d.counts
        ? `<div class="study-anki-counts">${n ? `<span class="study-cnt-pill is-new mono">${n}</span>` : ''}${l ? `<span class="study-cnt-pill is-learn mono">${l}</span>` : ''}${du ? `<span class="study-cnt-pill is-due mono">${du}</span>` : ''}</div>`
        : `<span class="mono pk-sdm-cards">${d.cards} cards</span>`;
      const prio = d.prio ? `<span class="study-prio-pill ${d.prio.startsWith('Exam') ? 'is-exam' : 'is-maintaining'} mono">${d.prio}</span>` : '';
      return `
        <div class="study-deck-row pk-sdm-row" data-dm="${d.id}">
          <div class="study-deck-item">
            <div class="study-deck-item-top">
              <div class="pk-sdm-code"><span class="mono">${d.code}</span>${prio}</div>
              <div class="study-deck-right-meta">${counts}<span class="study-deck-check-badge">✓</span></div>
            </div>
            <div class="study-deck-item-title">${d.title}</div>
          </div>
        </div>`;
    };
    host.classList.add('pk-sds', 'pk-sdm');
    host.innerHTML = `
      <div class="pk-sds-app">
        <div class="card pk-sdm-side">
          <div class="pk-sdm-head"><b>Decks</b><span class="pill pill-neutral mono pk-sdm-n">4</span></div>
          <div class="input pk-sdm-search">Search decks, course codes, or #tags...</div>
          <div class="study-deck-list-bar pk-sdm-bar"><span class="mono pk-sdm-sum">4 decks</span><span class="btn btn-ghost btn-xs pk-sdm-select">Select</span></div>
          <div class="pk-sdm-fold"><div class="study-multi-bar pk-sdm-multi">
            <div class="pk-sds-row"><span class="mono pk-sdm-count">Select decks to manage</span><span class="btn btn-ghost btn-xs">All Visible</span><span class="btn btn-ghost btn-xs">Clear</span></div>
            <div class="pk-sds-row"><span class="btn btn-primary btn-xs">Study Selected</span><span class="btn btn-xs pk-sdm-merge">Merge</span><span class="btn btn-danger btn-xs">Delete</span></div>
          </div></div>
          <div class="pk-sdm-list">${DM_DECKS.map(deckRow).join('')}</div>
        </div>
        <div class="card pk-sdm-main">
          <div class="field-label">Active Recall · Spaced Repetition</div>
          <h2>Daily Review</h2>
          <p>The cards due today, from every deck.</p>
          <div class="pk-sds-row"><span class="btn btn-primary btn-sm">Start Daily Review</span><span class="btn btn-sm">New Deck</span></div>
        </div>
        <div class="pk-sdm-back"></div>
        <div class="pk-sdm-sheet">
          <div class="field-label">Combine Deck Library</div>
          <h2>Merge Selected Decks</h2>
          <div class="pk-sdm-summary">Combining 2 decks (84 cards total): Midterm 1 Revision, IT6011 Quiz Question Bank</div>
          <span class="field-label">Merged Deck Title</span><div class="input">${DM_TITLE}</div>
          <span class="field-label">Course Code</span><div class="input mono">IT6011</div>
          <div class="pk-sdm-toggle"><i></i>Delete original source decks after merging</div>
          <div class="pk-sdm-toggle"><i></i>Deduplicate overlapping questions while preserving FSRS history</div>
          <div class="pk-sdm-foot"><span class="btn btn-sm">Cancel</span><span class="btn btn-primary btn-sm pk-sdm-confirm">Merge Decks</span></div>
        </div>
        <div class="pk-sdm-toast">Merged 2 decks into "${DM_TITLE}" (78 cards)</div>
        <div class="pk-sdm-sparks">${sparkles(10)}</div>
        ${POINTER}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const app = $('.pk-sds-app');
    const rows = Object.fromEntries(DM_DECKS.map((d) => [d.id, host.querySelector(`[data-dm="${d.id}"]`)]));
    const items = Object.fromEntries(DM_DECKS.map((d) => [d.id, rows[d.id].firstElementChild]));
    const selectBtn = $('.pk-sdm-select');
    const multi = $('.pk-sdm-multi');
    const fold = $('.pk-sdm-fold');
    const count = $('.pk-sdm-count');
    const mergeBtn = $('.pk-sdm-merge');
    const confirmBtn = $('.pk-sdm-confirm');
    const back = $('.pk-sdm-back');
    const sheet = $('.pk-sdm-sheet');
    const toast = $('.pk-sdm-toast');
    const n = $('.pk-sdm-n');
    const sum = $('.pk-sdm-sum');
    const sparkNodes = [...host.querySelectorAll('.pk-sdm-sparks .pk-sds-spark')];
    const cursor = $('.pk-sds-cursor');
    const ring = $('.pk-sds-ring');

    let spots = null;
    function layout() {
      if (spots) return spots;
      const pitch = (rows.a.offsetHeight || 54) + 6;
      // The decks are clicked after Select has opened the bar, which pushes the list down, so measure with the bar
      // open. Every row sits at the top of the list and is moved into place by a transform, so deck B is one pitch
      // below deck A.
      const was = [fold.style.height, fold.style.marginTop];
      fold.style.height = `${multi.offsetHeight || 56}px`;
      fold.style.marginTop = '0px';
      const a = pointIn(items.a, app, 0.42, 0.55);
      spots = {
        pitch,
        select: pointIn(selectBtn, app) || { x: 270, y: 96 },
        a: a || { x: 140, y: 250 },
        b: a ? { x: a.x, y: a.y + pitch } : { x: 140, y: 320 },
        merge: pointIn(mergeBtn, app) || { x: 200, y: 140 },
        confirm: pointInSheet(confirmBtn, sheet, app) || { x: 520, y: 400 },
      };
      [fold.style.height, fold.style.marginTop] = was;
      spots.rowA = pointIn(rows.a, app) || { x: 160, y: 190 }; // the sparkles come after the bar has closed again
      return spots;
    }

    function frame(t) {
      const L = layout();
      const combine = t >= DM.select && t < DM.fold;
      const picked = (t >= DM.pickA ? 1 : 0) + (t >= DM.pickB ? 1 : 0);
      selectBtn.classList.toggle('btn-primary', combine);
      selectBtn.classList.toggle('btn-ghost', !combine);
      txt(selectBtn, combine ? 'Done' : 'Select');
      cls(host, 'is-combine', combine);
      const mb = t < DM.select ? 0 : combine ? M.spring(t - DM.select, { stiffness: 230, damping: 18 }) : 1 - M.easeInOut(M.span(t, DM.fold, DM.fold + 260));
      // The bar opens in the sidebar's flow and pushes the list down, as the real one does.
      fold.style.height = `${(Math.max(0, mb) * (multi.offsetHeight || 56)).toFixed(1)}px`;
      fold.style.marginTop = `${(-8 * (1 - M.clamp01(mb))).toFixed(1)}px`;
      multi.style.opacity = M.clamp01(mb).toFixed(3);
      txt(count, picked ? `${picked} selected` : 'Select decks to manage');
      cls(mergeBtn, 'is-off', picked < 2);
      cls(items.a, 'is-combine-checked', t >= DM.pickA && t < DM.fold);
      cls(items.b, 'is-combine-checked', t >= DM.pickB && t < DM.fold);
      cls(mergeBtn, 'is-hot', t >= DM.merge - 350 && t < DM.merge + 120);
      cls(confirmBtn, 'is-hot', t >= DM.confirm - 350 && t < DM.confirm + 120);

      // The sheet springs up over a dim backdrop, then closes on Merge Decks.
      const open = t >= DM.sheet && t < DM.confirm + 200;
      const m = t < DM.sheet ? 0 : M.spring(t - DM.sheet, { stiffness: 200, damping: 17 }) * (1 - M.easeIn(M.span(t, DM.confirm + 60, DM.confirm + 260)));
      sheet.style.visibility = open ? 'visible' : 'hidden';
      sheet.style.opacity = M.clamp01(m * 1.5).toFixed(3);
      sheet.style.transform = `translate(-50%, -50%) translateY(${((1 - m) * 22).toFixed(1)}px) scale(${(0.94 + 0.06 * m).toFixed(4)})`;
      back.style.opacity = (0.45 * M.clamp01(m)).toFixed(3);

      // The fold: the second deck slides up into the first, both give way to the merged deck, and the rest close up.
      const slide = M.easeInOut(M.span(t, DM.fold, DM.fold + 420));
      const swap = M.span(t, DM.fold + 380, DM.fold + 560);
      const pop = t < DM.fold + 400 ? 0 : M.spring(t - DM.fold - 400, { stiffness: 260, damping: 13 });
      const lift = t < DM.fold + 380 ? 0 : M.spring(t - DM.fold - 380, { stiffness: 200, damping: 16 });
      const place = (el, y, s = 1, o = 1) => {
        el.style.transform = `translateY(${y.toFixed(1)}px) scale(${s.toFixed(4)})`;
        el.style.opacity = o.toFixed(3);
      };
      place(rows.a, 0, 1 - 0.03 * slide, 1 - swap);
      place(rows.b, L.pitch * (1 - slide), 1 - 0.03 * slide, 1 - swap);
      place(rows.c, L.pitch * (2 - lift), 1, 1);
      place(rows.d, L.pitch * (3 - lift), 1, 1);
      place(rows.m, 0, 0.94 + 0.06 * pop, t < DM.fold + 380 ? 0 : M.clamp01(pop * 1.4));
      items.m.style.setProperty('--glow', (M.span(t, DM.fold + 400, DM.fold + 560) * (1 - M.span(t, DM.fold + 1100, DM.fold + 1900))).toFixed(3));
      txt(n, t >= DM.fold + 400 ? '3' : '4');
      txt(sum, t >= DM.fold + 400 ? '3 decks' : '4 decks');
      drawSparkles(M, sparkNodes, t, DM.fold + 420, L.rowA);

      const ts = t < DM.fold + 500 ? 0 : M.clamp01(M.spring(t - DM.fold - 500, { stiffness: 220, damping: 18 }));
      toast.style.opacity = (ts * (1 - M.span(t, DM.end - 900, DM.end - 500))).toFixed(3);
      toast.style.transform = `translateY(${((1 - ts) * 10).toFixed(1)}px)`;

      drawCursor(M, cursor, ring, t, [
        [0, { x: 520, y: 420 }],
        [100, L.select, DM.select - 160],
        [DM.select + 300, L.a, DM.pickA - DM.select - 420],
        [DM.pickA + 250, L.b, DM.pickB - DM.pickA - 380],
        [DM.pickB + 250, L.merge, DM.merge - DM.pickB - 380],
        [DM.sheet + 500, L.confirm, DM.confirm - DM.sheet - 640],
        [DM.confirm + 500, { x: 560, y: 330 }, 1200],
      ], [DM.select, DM.pickA, DM.pickB, DM.merge, DM.confirm], DM.end);
    }

    return { duration: DM.end, poster: DM.fold + 1300, frame, reset() { spots = null; } };
  });
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/help/showcase/notebooks.js */
// Docs demos for the "notebooks" pages. Built on features/help/showcase/stage.js, drawn from the app's own parts.
//
// "slash-menu": a line in a notebook page, `/` opens the block menu (Insert a block), typing filters it the way
// notebook/editor/commands.js `filterCommands` does, Task list is picked and a task list grows and gets ticked.
// "note-to-card": a `front :: back` line is typed under two cards already in the deck; the caret leaves it, so `::`
// reads as the arrow (notebook/editor/recall/badges.js); the page saves, the card flies into the notebook's deck and
// Practice counts it (notebook/page.js, notebook/ribbon.js).
// "page-history": the clock opens the earlier versions, one is compared with now and put back (notebook/history.js).
(function attachHelpShowcase_notebooks(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  const NOTEBOOK = 'IT6012 Networks';
  const CURSOR = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg>';
  const TICK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.3l2.3 2.3 4.7-5"/></svg>';
  // The slash menu's own list, in its own order (notebook/editor/commands.js COMMANDS).
  const COMMANDS = [
    'Text', 'Heading 1', 'Heading 2', 'Heading 3', 'Heading 4', 'Heading 5', 'Heading 6', 'Bulleted list',
    'Numbered list', 'Task list', 'Quote', 'Code block', 'Divider', 'Table', 'Math block', 'Inline math', 'Callout',
    'Picture', 'Flashcard (front :: back)', 'Cloze ({{blank}})',
  ];
  // What `filterCommands` returns for each query typed in the demo.
  const FILTERED = {
    '': COMMANDS,
    t: ['Text', 'Task list', 'Table', 'Bulleted list', 'Numbered list', 'Quote', 'Math block', 'Inline math', 'Callout', 'Picture', 'Flashcard (front :: back)', 'Heading 1'],
    ta: ['Task list', 'Table'],
  };
  const MENU_ROWS = 8;

  // ---------------------------------------------------------------- the Notebooks view, shared by both demos
  const big = (icon, label, attrs = '') => `<span class="pk-sdn-big"${attrs}><i>${icon}</i><span>${label}</span></span>`;
  const group = (label, body) => `<span class="pk-sdn-group"><span class="pk-sdn-gbody">${body}</span><span class="pk-sdn-glabel">${label}</span></span>`;

  function appHtml({ pageTitle, pages, prose }) {
    const tree = [
      '<li class="pk-sdn-row"><b>&#9670;</b>Today\'s Journal</li>',
      '<li class="pk-sdn-head">Notebooks</li>',
      `<li class="pk-sdn-row"><b>&#9662;</b>${NOTEBOOK}</li>`,
      ...pages.map((p) => `<li class="pk-sdn-row is-page${p === pageTitle ? ' is-on' : ''}"><b></b>${p}</li>`),
      '<li class="pk-sdn-row"><b>&#9656;</b>IT6011 Security</li>',
      '<li class="pk-sdn-row"><b>&#9656;</b>IT6014 Programming</li>',
    ].join('');
    return `
      <div class="pk-sdn-app">
        <div class="pk-sdn-tabs"><span>Overview</span><span class="is-on">Notebooks</span><span>Decks</span></div>
        <div class="pk-sdn-ribbon">
          ${group('View', big('&#9776;', 'Sidebar'))}
          ${group('Page', big('&#10004;', 'Save') + big('&#10697;', 'Copy ID'))}
          ${group('Text', big('Aa', 'Text &#9662;'))}
          ${group('Lists &amp; Align', big('&#8801;', 'Lists &#9662;'))}
          ${group('Insert', big('&#9638;', 'Insert &#9662;'))}
          ${group('Recall', big('&#10697;', 'Recall &#9662;'))}
          ${group('Study', big('&#9654;', 'Practice Deck', ' data-sdn="practice"'))}
        </div>
        <aside class="pk-sdn-side">
          <div class="pk-sdn-create"><span class="is-primary">+ New Page</span><span>Notebook</span></div>
          <div class="pk-sdn-filter">Filter notes or #tags...</div>
          <ul class="pk-sdn-tree">${tree}</ul>
        </aside>
        <div class="pk-sdn-main">
          <div class="pk-sdn-dochead"><span>${NOTEBOOK} / ${pageTitle}</span><span><span class="pk-sdn-save">Saved</span>${['search', 'history', 'star'].map((name) => ` <i class="pk-sdn-headbtn" data-sdn="${name}">${pkRoot.PolyKitIcons.svg(name, 13)}</i>`).join('')}</span></div>
          <div class="pk-sdn-title">${pageTitle}</div>
          <div class="pk-sdn-prose">${prose}</div>
        </div>
        <div class="pk-sdn-cursor">${CURSOR}<span class="pk-sdn-ring"></span></div>
      </div>`;
  }

  /** Where `el` sits inside `root`, in design px (offsets ignore the player's scale). */
  function stagePos(el, root) {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight };
  }

  /** The part of `text` typed by time `t`, starting at `from`, one character every `per` ms. */
  const typedAt = (text, t, from, per) => (t < from ? '' : text.slice(0, Math.min(text.length, Math.floor((t - from) / per) + 1)));

  /** The pointer: position, pressed look and a click ring after each click. */
  function drawCursor(el, p, t, clicks, fade) {
    const pressed = clicks.some((c) => t >= c && t < c + 110);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
    el.style.opacity = fade.toFixed(3);
    const ring = el.lastElementChild;
    const since = clicks.map((c) => t - c).find((d) => d >= 0 && d < 380);
    if (since === undefined) ring.style.opacity = '0';
    else {
      const u = since / 380;
      ring.style.opacity = (0.9 * (1 - u)).toFixed(3);
      ring.style.transform = `scale(${(0.3 + 1.1 * u).toFixed(3)})`;
    }
  }

  /** A few calm sparks around a point, a pure function of the time since they started. */
  function drawSparks(els, since, spread) {
    els.forEach((el, i) => {
      if (since < 0 || since > 700) { el.style.opacity = '0'; return; }
      const u = since / 700;
      const a = (Math.PI * 2 * i) / els.length + 0.4;
      const r = spread * (0.35 + 0.65 * (1 - Math.pow(1 - u, 3)));
      el.style.opacity = (u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85).toFixed(3);
      el.style.transform = `translate(${(Math.cos(a) * r).toFixed(1)}px, ${(Math.sin(a) * r).toFixed(1)}px) rotate(45deg) scale(${(1 - 0.5 * u).toFixed(3)})`;
    });
  }

  const sparkHtml = (n) => `<span class="pk-sdn-sparks">${'<i></i>'.repeat(n)}</span>`;

  /** Puts the caret right after `after`, or at the end of `inside`. */
  function placeCaret(caret, { after = null, inside = null }) {
    if (after) { if (caret.previousElementSibling !== after || caret.parentElement !== after.parentElement) after.after(caret); }
    else if (inside && (caret.parentElement !== inside || caret.nextSibling)) inside.append(caret);
  }

  // ================================================================ slash-menu
  const S = {
    click: 1000, slash: 1400, t1: 2350, t2: 2600, pick: 3700, type1: 4000, enter: 5500, type2: 5700,
    tick: 7750, saved: 8500, end: 9700,
  };
  const ITEM1 = 'Finish Packet Tracer lab';
  const ITEM2 = 'Revise OSPF areas';
  const PER = 52;

  Show.define('slash-menu', (host, ctx) => {
    const { motion: M, WIDTH, HEIGHT } = ctx;
    const esc = ctx.esc || ((s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
    host.classList.add('pk-sdn');
    host.innerHTML = appHtml({
      pageTitle: 'Week 9 · Routing',
      pages: ['Week 8 · Subnetting', 'Week 9 · Routing', 'Lab notes'],
      prose: `
        <p>Routers forward packets using a routing table.</p>
        <div class="pk-sdn-line"><span class="pk-sdn-typed"></span><i class="pk-sdn-caret"></i></div>
        <ul class="pk-sdn-tasks">
          <li><span class="pk-sdn-box">${TICK}${sparkHtml(6)}</span><span class="pk-sdn-ttext"></span></li>
          <li><span class="pk-sdn-box">${TICK}</span><span class="pk-sdn-ttext"></span></li>
        </ul>
        <h3>Routing protocols</h3>
        <ul><li>RIP: distance vector, counts hops</li><li>OSPF: link state, uses cost</li></ul>
        <p>Static routes are typed in by hand. Dynamic routes are learned from neighbours.</p>
        <div class="pk-sdn-menu"><div class="pk-sdn-menu-list"></div><span class="pk-sdn-scroll"></span></div>`,
    });

    const $ = (sel) => host.querySelector(sel);
    const app = $('.pk-sdn-app');
    const line = $('.pk-sdn-line');
    const typed = $('.pk-sdn-typed');
    const caret = $('.pk-sdn-caret');
    const tasks = $('.pk-sdn-tasks');
    const rows = [...tasks.children];
    const texts = rows.map((r) => r.querySelector('.pk-sdn-ttext'));
    const box = rows[0].querySelector('.pk-sdn-box');
    const sparks = [...box.querySelectorAll('.pk-sdn-sparks i')];
    const menu = $('.pk-sdn-menu');
    const list = $('.pk-sdn-menu-list');
    const thumb = $('.pk-sdn-scroll');
    const save = $('.pk-sdn-save');
    const cursorEl = $('.pk-sdn-cursor');

    let geo = null;
    function layout() {
      if (geo && geo.ready) return geo;
      // Each is measured as it stands when it is used: the line before the pick, the task list after it.
      const lineWas = line.style.display;
      const tasksWas = tasks.style.display;
      line.style.display = '';
      tasks.style.display = 'none';
      const l = stagePos(line, app);
      line.style.display = 'none';
      tasks.style.display = '';
      const b = stagePos(box, app);
      line.style.display = lineWas;
      tasks.style.display = tasksWas;
      // The menu hangs 6 px under the line, like the real popup.
      geo = { line: l, menu: { x: l.x - 2, y: l.y + l.h + 6 }, box: { x: b.x + b.w / 2, y: b.y + b.h / 2 }, ready: l.w > 0 };
      return geo;
    }

    const shown = { q: null, typed: null, t1: null, t2: null, save: null };

    function paintMenu(q) {
      if (shown.q === q) return;
      shown.q = q;
      const items = FILTERED[q];
      list.innerHTML = items.map((label, i) => `<div class="pk-sdn-item${i === 0 ? ' is-active' : ''}">${esc(label)}</div>`).join('');
      // The real list scrolls past its height; a thin thumb shows that more is below.
      const more = items.length > MENU_ROWS;
      thumb.style.display = more ? '' : 'none';
      if (more) thumb.style.height = `${Math.round((MENU_ROWS / items.length) * 100)}%`;
    }

    function cursorAt(t, g) {
      const start = { x: WIDTH - 70, y: HEIGHT - 40 };
      const clickP = { x: g.line.x + 30, y: g.line.y + g.line.h / 2 };
      const rest = { x: g.menu.x + 300, y: g.menu.y + 40 };
      const rowP = { x: g.menu.x + 70, y: g.menu.y + 19 };
      const tickP = { x: g.box.x - 2, y: g.box.y - 1 };
      const away = { x: WIDTH - 110, y: HEIGHT - 60 };
      if (t < S.slash) return M.mixP(start, clickP, M.easeInOut(M.span(t, 150, S.click - 60)));
      if (t < S.t2 + 250) return M.mixP(clickP, rest, M.easeInOut(M.span(t, S.slash + 50, S.t1 - 100)));
      if (t < S.pick + 150) return M.mixP(rest, rowP, M.easeInOut(M.span(t, S.t2 + 250, S.pick - 80)));
      if (t < S.type2 + 500) return M.mixP(rowP, rest, M.easeInOut(M.span(t, S.pick + 150, S.type1 + 600)));
      if (t < S.tick + 300) return M.mixP(rest, tickP, M.easeInOut(M.span(t, S.type2 + 1000, S.tick - 80)));
      return M.mixP(tickP, away, M.easeInOut(M.span(t, S.tick + 400, S.end - 600)));
    }

    function frame(t) {
      const g = layout();
      const picked = t >= S.pick;

      // The line: "/" and the filter typed after it, until a block is picked.
      let lineText = '';
      if (t >= S.slash && !picked) lineText = `/${t >= S.t2 ? 'ta' : t >= S.t1 ? 't' : ''}`;
      if (shown.typed !== lineText) { shown.typed = lineText; typed.textContent = lineText; }
      line.style.display = picked ? 'none' : '';

      // The task list: the line becomes its first item, Enter adds the second.
      const t1 = picked ? typedAt(ITEM1, t, S.type1, PER) : '';
      const t2 = t >= S.enter ? typedAt(ITEM2, t, S.type2, PER) : '';
      if (shown.t1 !== t1) { shown.t1 = t1; texts[0].textContent = t1; }
      if (shown.t2 !== t2) { shown.t2 = t2; texts[1].textContent = t2; }
      tasks.style.display = picked ? '' : 'none';
      const k1 = M.spring(t - S.pick, { stiffness: 220, damping: 15 });
      rows[0].style.opacity = M.clamp01((t - S.pick) / 120).toFixed(3);
      rows[0].style.transform = `translateY(${(6 * (1 - k1)).toFixed(2)}px) scale(${(0.94 + 0.06 * k1).toFixed(4)})`;
      const k2 = M.spring(t - S.enter, { stiffness: 220, damping: 15 });
      rows[1].style.display = t >= S.enter ? '' : 'none';
      rows[1].style.opacity = M.clamp01((t - S.enter) / 120).toFixed(3);
      rows[1].style.transform = `translateY(${(6 * (1 - k2)).toFixed(2)}px)`;
      const ticked = t >= S.tick;
      box.classList.toggle('is-on', ticked);
      box.style.transform = ticked ? `scale(${(0.7 + 0.3 * M.spring(t - S.tick, { stiffness: 260, damping: 11 })).toFixed(4)})` : '';
      drawSparks(sparks, t - S.tick, 19);

      // The caret, and its blink while nothing is typed.
      if (!picked) placeCaret(caret, { inside: line });
      else placeCaret(caret, { after: t < S.enter ? texts[0] : texts[1] });
      const busy = (t >= S.slash - 40 && t < S.t2 + 100) || (t >= S.type1 && t < S.type1 + ITEM1.length * PER + 150)
        || (t >= S.type2 && t < S.type2 + ITEM2.length * PER + 150);
      caret.style.opacity = t >= S.click && t < S.tick && (busy || Math.floor(t / 530) % 2 === 0) ? '1' : '0';

      // The menu springs open on "/", filters as you type, and closes on the pick.
      const open = t >= S.slash && t < S.pick + 140;
      menu.style.display = open ? '' : 'none';
      if (open) {
        paintMenu(t >= S.t2 ? 'ta' : t >= S.t1 ? 't' : '');
        const kin = M.spring(t - S.slash, { stiffness: 240, damping: 17 });
        const out = M.easeIn(M.span(t, S.pick, S.pick + 140));
        menu.style.left = `${g.menu.x}px`;
        menu.style.top = `${g.menu.y}px`;
        menu.style.opacity = (M.clamp01((t - S.slash) / 90) * (1 - out)).toFixed(3);
        menu.style.transform = `translateY(${(-6 * (1 - kin)).toFixed(2)}px) scale(${(0.92 + 0.08 * kin - 0.04 * out).toFixed(4)})`;
        list.firstElementChild?.classList.toggle('is-pressed', t >= S.pick - 40);
      }

      // Autosave, as the page header shows it.
      const state = t >= S.slash && t < S.saved ? (t >= S.saved - 350 ? 'Saving…' : 'Editing…') : 'Saved';
      if (shown.save !== state) { shown.save = state; save.textContent = state; }

      drawCursor(cursorEl, cursorAt(t, g), t, [S.click, S.pick, S.tick], M.clamp01(t / 300) * (1 - M.span(t, S.end - 450, S.end)));
    }

    function reset() {
      if (geo && !geo.ready) geo = null;
      Object.keys(shown).forEach((k) => { shown[k] = null; });
    }

    return { duration: S.end, poster: 2000, frame, reset };
  });

  // ================================================================ note-to-card
  const C = {
    type: 500, enter: 2550, saving: 3150, saved: 3500, lift: 3550, land: 4850, toast: 4950, toastOff: 7500,
    hover: 8200, end: 10400,
  };
  const FRONT = 'Port 443';
  const BACK = 'HTTPS';
  const LINE = `${FRONT} :: ${BACK}`;
  const LPER = 78;
  const DECK_BEFORE = 12;

  Show.define('note-to-card', (host, ctx) => {
    const { motion: M, WIDTH, HEIGHT } = ctx;
    const cardLine = (front, back) => `${front}<span class="pk-sdn-sep">::</span>${back}`;
    host.classList.add('pk-sdn');
    host.innerHTML = appHtml({
      pageTitle: 'Week 10 · Transport',
      pages: ['Week 9 · Routing', 'Week 10 · Transport', 'Lab notes'],
      prose: `
        <p>TCP is reliable and keeps order. UDP is quicker and never waits for a reply.</p>
        <h3>Ports to know</h3>
        <ul>
          <li>${cardLine('Port 22', 'SSH')}</li>
          <li>${cardLine('Port 53', 'DNS')}</li>
          <li class="pk-sdn-newline"><span class="pk-sdn-front"></span><span class="pk-sdn-raw"></span><span class="pk-sdn-sep">::</span><span class="pk-sdn-back"></span></li>
          <li class="pk-sdn-nextline"></li>
        </ul>
        <i class="pk-sdn-caret"></i>`,
    });
    const app = host.querySelector('.pk-sdn-app');
    app.querySelector('.pk-sdn-cursor').insertAdjacentHTML('beforebegin', `
      <div class="pk-sdn-deck">
        <span class="pk-sdn-deckcard"></span><span class="pk-sdn-deckcard"></span>
        <div class="pk-sdn-decktop"><small>Deck</small><b>${NOTEBOOK}</b><span><em class="pk-sdn-count">${DECK_BEFORE}</em> cards</span></div>
        <span class="pk-sdn-glow"></span>${sparkHtml(8)}
      </div>
      <div class="pk-sdn-fly"><span>${FRONT}</span><i></i><span>${BACK}</span></div>
      <div class="pk-sdn-toast">1 card synced to deck ${NOTEBOOK}</div>`);

    const $ = (sel) => host.querySelector(sel);
    const newLi = $('.pk-sdn-newline');
    const nextLi = $('.pk-sdn-nextline');
    const front = $('.pk-sdn-front');
    const raw = $('.pk-sdn-raw');
    const sep = newLi.querySelector('.pk-sdn-sep');
    const back = $('.pk-sdn-back');
    const caret = $('.pk-sdn-caret');
    const save = $('.pk-sdn-save');
    const practice = $('[data-sdn="practice"]');
    const practiceLabel = practice.lastElementChild;
    const deck = $('.pk-sdn-deck');
    const deckTop = $('.pk-sdn-decktop');
    const count = $('.pk-sdn-count');
    const glow = $('.pk-sdn-glow');
    const sparks = [...deck.querySelectorAll('.pk-sdn-sparks i')];
    const fly = $('.pk-sdn-fly');
    const toast = $('.pk-sdn-toast');
    const cursorEl = $('.pk-sdn-cursor');

    let geo = null;
    function layout() {
      if (geo && geo.ready) return geo;
      const li = stagePos(newLi, app);
      const d = stagePos(deck, app);
      geo = { li, deck: { x: d.x + d.w / 2, y: d.y + d.h / 2 }, ready: li.w > 0 };
      return geo;
    }

    const shown = { front: null, raw: null, back: null, save: null, count: null, practice: null };

    function cursorAt(t, g, button) {
      const park = { x: 330, y: HEIGHT - 24 };
      const near = { x: g.li.x + 240, y: g.li.y + 70 };
      if (t < C.hover - 700) return M.mixP(park, near, M.easeInOut(M.span(t, C.toast, C.toast + 900)));
      if (t < C.end - 900) return M.mixP(near, button, M.easeInOut(M.span(t, C.hover - 700, C.hover - 60)));
      return M.mixP(button, park, M.easeInOut(M.span(t, C.end - 900, C.end - 200)));
    }

    function frame(t) {
      const g = layout();

      // Typing the line. While the caret is on it `::` stays as typed; once the caret leaves, it reads as the arrow.
      const txt = typedAt(LINE, t, C.type, LPER);
      const off = t >= C.enter;
      const f = txt.slice(0, FRONT.length);
      const sepTxt = txt.slice(FRONT.length, FRONT.length + 4);
      const b = txt.slice(FRONT.length + 4);
      const rawTxt = off ? '' : sepTxt;
      if (shown.front !== f) { shown.front = f; front.textContent = f; }
      if (shown.raw !== rawTxt) { shown.raw = rawTxt; raw.textContent = rawTxt; }
      if (shown.back !== b) { shown.back = b; back.textContent = b; }
      sep.style.display = off ? '' : 'none';

      newLi.classList.toggle('is-lit', t >= C.saved && t < C.saved + 1100);

      // The caret: at the end of what is typed, then on the new empty bullet under it.
      nextLi.style.display = off ? '' : 'none';
      if (off) placeCaret(caret, { inside: nextLi });
      else placeCaret(caret, { after: b ? back : rawTxt ? raw : front });
      const busy = t >= C.type - 40 && t < C.type + LINE.length * LPER + 150;
      caret.style.opacity = t < C.hover - 700 && (busy || Math.floor(t / 530) % 2 === 0) ? '1' : '0';

      // Autosave, then the sync.
      const state = t < C.type ? 'Saved' : t < C.saving ? 'Editing…' : t < C.saved ? 'Saving…' : 'Saved';
      if (shown.save !== state) { shown.save = state; save.textContent = state; }

      // The card leaves its line and flies into the notebook's deck.
      const flying = t >= C.lift && t < C.land + 60;
      fly.style.display = flying ? '' : 'none';
      if (flying) {
        const from = { x: g.li.x + 90, y: g.li.y + g.li.h / 2 };
        const to = g.deck;
        const u = M.easeInOut(M.span(t, C.lift + 250, C.land));
        const pop = M.spring(t - C.lift, { stiffness: 200, damping: 13 });
        const ctrl = { x: (from.x + to.x) / 2 + 30, y: Math.min(from.y, to.y) - 120 };
        const p = M.quad({ x: from.x, y: from.y - 30 * pop }, ctrl, to, u);
        const s = M.lerp(0.55 + 0.45 * pop, 0.6, M.easeIn(u));
        const rot = -7 * Math.sin(Math.PI * u) + 5 * u;
        fly.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%) rotate(${rot.toFixed(2)}deg) scale(${s.toFixed(4)})`;
        fly.style.opacity = (M.clamp01((t - C.lift) / 120) * (1 - M.span(t, C.land - 80, C.land + 60))).toFixed(3);
      }

      // The deck takes it: a bump, a glow, a few sparks, and one more card.
      const dl = t - C.land;
      const bump = dl >= 0 ? Math.sin(Math.min(1, dl / 420) * Math.PI) * Math.exp(-dl / 420) : 0;
      deck.style.transform = `translateY(${(5 * bump).toFixed(2)}px) scale(${(1 + 0.06 * bump).toFixed(4)})`;
      glow.style.opacity = dl >= 0 && dl < 900 ? (0.9 * (1 - dl / 900)).toFixed(3) : '0';
      drawSparks(sparks, dl, 70);
      const n = String(dl >= 60 ? DECK_BEFORE + 1 : DECK_BEFORE);
      if (shown.count !== n) { shown.count = n; count.textContent = n; }
      deckTop.classList.toggle('is-bumped', dl >= 60 && dl < 800);

      // Practice on the ribbon counts this page's cards.
      const pl = t >= C.land + 120 ? 'Practice (3)' : 'Practice (2)';
      if (shown.practice !== pl) { shown.practice = pl; practiceLabel.textContent = pl; }
      practice.classList.toggle('is-bumped', t >= C.land + 120 && t < C.land + 900);

      // The message after the save, then the pointer goes to Practice.
      const tv = M.easeOut(M.span(t, C.toast, C.toast + 260)) * (1 - M.span(t, C.toastOff, C.toastOff + 220));
      toast.style.opacity = tv.toFixed(3);
      toast.style.transform = `translateY(${(10 * (1 - tv)).toFixed(2)}px)`;
      const pp = stagePos(practice, app);
      drawCursor(cursorEl, cursorAt(t, g, { x: pp.x + pp.w / 2, y: pp.y + pp.h / 2 }), t, [], M.clamp01((t - C.toast) / 300) * (1 - M.span(t, C.end - 450, C.end)));
    }

    function reset() {
      if (geo && !geo.ready) geo = null;
      Object.keys(shown).forEach((k) => { shown[k] = null; });
    }

    return { duration: C.end, poster: C.toast + 600, frame, reset }; // the card in its deck
  });

  // ================================================================ page-history
  const H = { open: 1300, shown: 1500, second: 3900, restore: 6300, back: 6500, toast: 6700, end: 10200 };
  const HISTORY = [
    { time: '4:32 PM', change: '−2 words', lines: ['Routers forward packets using a routing table.', ['', 'OSPF', 'RIP', ' shares a map of the network.'], 'Cost depends on the speed of a link.'] },
    { time: '4:10 PM', change: '+14 words', why: 'Before an AI edit', lines: ['Routers forward packets using a routing table.', ['', 'OSPF', 'RIP', ' shares a map of the network.'], 'Cost depends on the speed of a link.', ['Exam tip: draw the areas first, then add the costs.', '', '', '']] },
    { time: '2:55 PM', change: '+9 words', lines: [] },
  ];

  Show.define('page-history', (host, { motion: M, HEIGHT }) => {
    host.classList.add('pk-sdn');
    const line = (l) => (typeof l === 'string' ? l : `${l[0] ? `<ins>${l[0]}</ins>` : ''}${l[2] ? `<del>${l[2]}</del> ` : ''}${l[1] ? `<ins>${l[1]}</ins>` : ''}${l[3]}`);
    host.innerHTML = appHtml({
      pageTitle: 'Week 9 · Routing',
      pages: ['Week 8 · Subnetting', 'Week 9 · Routing', 'Lab notes'],
      prose: `<p>${HISTORY[0].lines[0]}</p><p><span class="pk-sdn-word">RIP</span> shares a map of the network.</p><p>Cost depends on the speed of a link.</p><p class="pk-sdn-returned">Exam tip: draw the areas first, then add the costs.</p>`,
    });
    const app = host.querySelector('.pk-sdn-app');
    app.querySelector('.pk-sdn-cursor').insertAdjacentHTML('beforebegin', `
      <div class="pk-sdn-dim"></div>
      <div class="pk-sdn-sheet"><b>Page history</b>
        <div class="pk-sdn-hist"><div class="pk-sdn-then"><div class="pk-sdn-thenhead"><span></span><em>Show changes</em></div>
          ${HISTORY.slice(0, 2).map((v) => `<div class="pk-sdn-text">${v.lines.map((l) => `<p>${line(l)}</p>`).join('')}</div>`).join('')}</div>
          <ul><li class="is-day">Today</li>${HISTORY.map((v) => `<li data-v><b>${v.time}</b><span>${v.change}</span>${v.why ? `<small>${v.why}</small>` : ''}</li>`).join('')}</ul></div>
        <div class="pk-sdn-actions"><span>Close</span><span class="is-primary">Restore this version</span></div></div>
      <div class="pk-sdn-toast">Restored today, 4:10 PM <strong>Undo</strong></div>`);
    const $ = (sel) => host.querySelector(sel);
    const sheet = $('.pk-sdn-sheet');
    const dim = $('.pk-sdn-dim');
    const rows = [...host.querySelectorAll('[data-v]')];
    const texts = [...host.querySelectorAll('.pk-sdn-text')];
    const head = $('.pk-sdn-thenhead span');
    const word = $('.pk-sdn-word');
    const returned = $('.pk-sdn-returned');
    const toast = $('.pk-sdn-toast');
    const clock = $('[data-sdn="history"]');
    const restore = $('.pk-sdn-actions .is-primary');
    let geo = null;
    function layout() {
      if (geo?.ready) return geo;
      const was = sheet.style.display;
      sheet.style.display = '';
      const mid = (el) => { const p = stagePos(el, app); return { x: p.x + p.w / 2, y: p.y + p.h / 2, w: p.w }; };
      geo = { clock: mid(clock), row: mid(rows[1]), restore: mid(restore) };
      geo.ready = geo.clock.w > 0;
      sheet.style.display = was;
      return geo;
    }
    const swap = (el, text) => { if (el.textContent !== text) el.textContent = text; };

    function frame(t) {
      const g = layout();
      const out = M.easeIn(M.span(t, H.restore, H.back + 60));
      const open = t >= H.open && out < 1;
      const k = M.spring(t - H.open, { stiffness: 230, damping: 19 });
      sheet.style.display = open ? '' : 'none';
      sheet.style.opacity = (M.clamp01((t - H.open) / 120) * (1 - out)).toFixed(3);
      sheet.style.transform = `translateY(${(14 * (1 - k)).toFixed(2)}px) scale(${(0.96 + 0.04 * k).toFixed(4)})`;
      dim.style.opacity = (M.span(t, H.open, H.shown + 100) * (1 - out)).toFixed(3);
      const at = t >= H.second ? 1 : 0;
      rows.forEach((row, i) => row.classList.toggle('is-on', i === at));
      texts.forEach((text, i) => { text.style.display = i === at ? '' : 'none'; });
      swap(head, `Today, ${HISTORY[at].time} · ${at + 1} ${at ? 'differences' : 'difference'} from now`);
      const marks = M.easeOut(M.span(t, at ? H.second : H.shown, (at ? H.second : H.shown) + 450));
      texts[at].style.setProperty('--shown', `${(100 * marks).toFixed(0)}%`);
      restore.classList.toggle('is-pressed', t >= H.restore && t < H.restore + 120);
      clock.classList.toggle('is-on', t >= H.open - 100 && t < H.open + 250);

      // The version is back in the page.
      const back = t >= H.back;
      swap(word, back ? 'OSPF' : 'RIP');
      const lit = `${(100 * M.span(t, H.back, H.back + 200) * (1 - M.span(t, H.back + 1500, H.back + 2200))).toFixed(0)}%`;
      word.style.setProperty('--shown', lit);
      returned.style.setProperty('--shown', lit);
      returned.style.opacity = M.easeOut(M.span(t, H.back, H.back + 350)).toFixed(3);
      const tv = M.easeOut(M.span(t, H.toast, H.toast + 260)) * (1 - M.span(t, H.end - 1000, H.end - 780));
      toast.style.opacity = tv.toFixed(3);
      toast.style.transform = `translateY(${(10 * (1 - tv)).toFixed(2)}px)`;

      const start = { x: 420, y: HEIGHT - 70 };
      const leg = (a, b, from, to) => M.mixP(a, b, M.easeInOut(M.span(t, from, to)));
      const p = t < H.open + 300 ? leg(start, g.clock, 200, H.open - 80)
        : t < H.second + 400 ? leg(g.clock, g.row, H.second - 1100, H.second - 80)
          : t < H.restore + 300 ? leg(g.row, g.restore, H.restore - 1100, H.restore - 80)
            : leg(g.restore, { x: 430, y: HEIGHT - 60 }, H.restore + 500, H.restore + 1500);
      drawCursor($('.pk-sdn-cursor'), p, t, [H.open, H.second, H.restore], M.clamp01(t / 300) * (1 - M.span(t, H.end - 450, H.end)));
    }

    return { duration: H.end, poster: H.second + 900, frame };
  });
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/help/showcase/reader.js */
// Docs demos for the "PDF reader" page. Built on features/help/showcase/stage.js, drawn from the app's own icons.
//
// "reader-cite": words selected in a PDF beside the notes go into the page with a link, and the link leads back.
// "reader-marks": the highlighter, a note written on the page, a figure caught as a picture, then the list of all three.
// "reader-ocr": a scan is noticed, its pages are read, and find works in it.
(function attachHelpShowcase_reader(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  const icon = (name, size = 14) => pkRoot.PolyKitIcons.svg(name, size);
  const POINTER = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg>';
  const COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'];

  const tool = (name, on = false) => `<span class="pk-sdr-btn${on ? ' is-on' : ''}" data-tool="${name}">${icon(name)}</span>`;
  const popupHtml = (words) => `<div class="pk-sdr-popup">${COLORS.map((c, i) => `<i class="pk-sdr-dot${i ? '' : ' is-on'}" data-color="${c}"></i>`).join('')}<b></b>
    <span data-hit="add">${icon('quote', 12)}${words}</span><span>${icon('link', 12)}Link only</span>${['card', 'comment', 'copy'].map((n) => `<span>${icon(n, 12)}</span>`).join('')}</div>`;

  /** The document's half of the window: its bar, its tools and its pages. */
  const readerHtml = ({ name, full = false, badge, notice = '', side = '', body }) => `
    <section class="pk-sdr-reader">
      <div class="pk-sdr-bar"><span class="pk-sdr-name">${icon('file')}${name}${icon('down', 11)}</span>
        <span class="pk-sdr-layout">${tool('split', !full)}${tool('full', full)}</span>${tool('more')}${tool('close')}</div>
      <div class="pk-sdr-bar is-tools">${tool('panel')}<b></b>${tool('select', true)}${tool('marker')}<i class="pk-sdr-dot" data-color="yellow"></i>${tool('note')}${tool('area')}<b></b>${tool('undo')}${tool('redo')}
        <span class="pk-sdr-gap"></span>${tool('minus')}<small>100%</small>${tool('plus')}${tool('search')}</div>
      ${notice}
      <div class="pk-sdr-stage">${side}<div class="pk-sdr-scroll">${body}</div><span class="pk-sdr-badge">${badge}</span></div>
    </section>`;

  const appHtml = (inner, cls = '') => `<div class="pk-sdr-app ${cls}">${inner}<div class="pk-sdr-cursor">${POINTER}<span class="pk-sdr-ring"></span></div></div>`;
  const figure = `<div class="pk-sdr-figure"><i></i><i></i><i></i><i></i><i></i><svg viewBox="0 0 180 90" aria-hidden="true"><path d="M26 22L90 14M26 22L40 70M90 14L154 30M40 70L154 30M40 70L128 74M154 30L128 74"/></svg></div>`;

  /** Where `el` sits inside `root`, in design px (offsets ignore the player's scale). */
  function placeOf(el, root) {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight, cx: x + el.offsetWidth / 2, cy: y + el.offsetHeight / 2 };
  }

  const typed = (text, t, from, per) => (t < from ? '' : text.slice(0, Math.floor((t - from) / per) + 1));
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  /** The pointer along `path` ([{ at, p, until }]: it reaches `p` at `at`), with a ring after each click. */
  function movePointer(el, M, t, path, clicks, end) {
    let p = path[0].p;
    for (let i = 1; i < path.length; i += 1) {
      const from = path[i].from;
      if (t < from) break;
      p = M.mixP(path[i - 1].p, path[i].p, path[i].steady ? M.span(t, from, path[i].at) : M.easeInOut(M.span(t, from, path[i].at)));
    }
    const pressed = clicks.some((c) => t >= c && t < c + 110);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
    el.style.opacity = (M.clamp01(t / 300) * (1 - M.span(t, end - 450, end))).toFixed(3);
    const ring = el.lastElementChild;
    const since = clicks.map((c) => t - c).find((d) => d >= 0 && d < 380);
    ring.style.opacity = since === undefined ? '0' : (0.9 * (1 - since / 380)).toFixed(3);
    if (since !== undefined) ring.style.transform = `scale(${(0.3 + 1.1 * since / 380).toFixed(3)})`;
  }

  /** Paints a share `k` of the pieces of a passage, first to last, like dragging over it. */
  function paint(pieces, k) {
    const total = pieces.reduce((n, el) => n + el.offsetWidth, 0) || 1;
    let left = k * total;
    for (const el of pieces) {
      const share = Math.max(0, Math.min(1, left / (el.offsetWidth || 1)));
      el.style.backgroundSize = `${(share * 100).toFixed(2)}% 100%`;
      left -= el.offsetWidth;
    }
  }

  function pop(el, M, since, out = 0) {
    el.style.display = since >= 0 && out < 1 ? '' : 'none';
    if (since < 0) return;
    const k = M.spring(since, { stiffness: 260, damping: 18 });
    el.style.opacity = (M.clamp01(since / 90) * (1 - out)).toFixed(3);
    el.style.transform = `translateY(${(6 * (1 - k)).toFixed(2)}px) scale(${(0.92 + 0.08 * k).toFixed(4)})`;
  }

  /** Measures once the stage has a size, and again while it has none. */
  function measured(read) {
    let geo = null;
    return () => {
      if (!geo?.ready) geo = read();
      return geo;
    };
  }

  // ================================================================ reader-cite
  const C = { grab: 1100, drop: 2300, popup: 2450, add: 3600, land: 4600, away: 5200, gone: 6000, link: 7300, back: 7450, there: 8150, end: 10300 };

  Show.define('reader-cite', (host, { motion: M }) => {
    host.classList.add('pk-sdr');
    host.innerHTML = appHtml(`
      <section class="pk-sdr-note">
        <div class="pk-sdr-crumb">IT6012 Networks <span>Saved</span></div>
        <h2>Week 9 · Routing</h2>
        <p>Routers forward packets using a routing table.</p>
        <h3>Why OSPF?</h3>
        <p class="pk-sdr-quote">Every router keeps the same map of the network. <a>p. 12</a></p>
        <h3>To revise</h3>
        <p>Areas, and what the cost of a link means.</p>
      </section>
      ${readerHtml({ name: 'Routing slides.pdf', badge: '<em>12</em> / 48', body: `
        <div class="pk-sdr-pages">
          <article class="pk-sdr-page"><h4>Link-state routing</h4>
            <p>OSPF is a link-state protocol. <mark>Every router</mark></p><p><mark>keeps the same map of the network.</mark> It then</p><p>finds the cheapest path to every other router.</p>
            ${figure}<p>When a link fails, the change is sent to all</p><p>routers in the area within seconds.</p></article>
          <article class="pk-sdr-page"><h4>Areas</h4><p>Large networks are split into areas, so a</p><p>change in one does not disturb the others.</p><p>Area 0 is the backbone that joins them.</p></article>
        </div>${popupHtml('Add to note')}` })}
      <div class="pk-sdr-fly">Every router keeps the same map…</div>`, 'is-split');
    const $ = (s) => host.querySelector(s);
    const app = $('.pk-sdr-app');
    const marks = [...host.querySelectorAll('mark')];
    const pages = $('.pk-sdr-pages');
    const popup = $('.pk-sdr-popup');
    const quote = $('.pk-sdr-quote');
    const fly = $('.pk-sdr-fly');
    const badge = $('.pk-sdr-badge em');
    const geometry = measured(() => {
      const [a, b] = marks.map((m) => placeOf(m, app));
      const was = [popup.style.display, quote.style.display];
      popup.style.display = '';
      quote.style.display = '';
      const add = placeOf($('[data-hit="add"]'), app);
      const link = placeOf($('.pk-sdr-quote a'), app);
      const text = placeOf(quote, app);
      [popup.style.display, quote.style.display] = was;
      return { ready: a.w > 0, a, b, add, link, text, next: placeOf(pages.lastElementChild, pages).y - 16 };
    });

    function frame(t) {
      const g = geometry();
      const quoted = t >= C.add;
      paint(marks, M.easeInOut(M.span(t, C.grab, C.drop)));
      const blink = t >= C.there ? Math.max(0, Math.sin((t - C.there) / 210)) * (1 - M.span(t, C.there, C.there + 1500)) : 0;
      marks.forEach((m) => {
        m.classList.toggle('is-marked', quoted);
        m.style.boxShadow = blink ? `0 0 0 ${(4 * blink).toFixed(2)}px var(--reader-yellow)` : '';
      });
      pop(popup, M, t - C.popup, M.span(t, C.add + 60, C.add + 200));

      // The passage flies across; its line opens in the note and lights up.
      const u = M.easeInOut(M.span(t, C.add + 120, C.land));
      fly.style.display = t >= C.add + 120 && t < C.land + 80 ? '' : 'none';
      const p = M.quad({ x: g.b.cx, y: g.b.cy }, { x: (g.b.cx + g.text.cx) / 2, y: Math.min(g.b.cy, g.text.cy) - 90 }, { x: g.text.cx, y: g.text.cy }, u);
      fly.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%) rotate(${(-5 * Math.sin(Math.PI * u)).toFixed(2)}deg)`;
      fly.style.opacity = (M.span(t, C.add + 120, C.add + 240) * (1 - M.span(t, C.land - 60, C.land + 80))).toFixed(3);
      const open = M.easeOut(M.span(t, C.land - 320, C.land));
      quote.style.height = `${(g.text.h * open).toFixed(1)}px`;
      quote.style.marginBottom = `${(8 * open).toFixed(1)}px`;
      quote.style.opacity = M.span(t, C.land - 40, C.land + 160).toFixed(3);
      quote.style.setProperty('--lit', `${(100 * M.span(t, C.land, C.land + 150) * (1 - M.span(t, C.land + 700, C.land + 1300))).toFixed(0)}%`);
      setText($('.pk-sdr-crumb span'), t >= C.add && t < C.land + 700 ? 'Saving…' : 'Saved');

      // Reading on, then back through the link.
      const on = M.easeInOut(M.span(t, C.away, C.gone)) * (1 - M.easeInOut(M.span(t, C.back, C.there)));
      pages.style.transform = `translateY(${(-g.next * on).toFixed(1)}px)`;
      setText(badge, on > 0.5 ? '13' : '12');
      $('.pk-sdr-quote a').classList.toggle('is-over', t >= C.link - 120 && t < C.link + 500);

      const add = { x: g.add.x + 20, y: g.add.cy };
      movePointer($('.pk-sdr-cursor'), M, t, [
        { p: { x: g.a.x + 90, y: g.a.y + 190 } },
        { from: 150, at: C.grab - 80, p: { x: g.a.x - 2, y: g.a.cy } },
        { from: C.grab, at: C.grab + 440, p: { x: g.a.x + g.a.w - 3, y: g.a.cy } },
        { from: C.grab + 440, at: C.drop, p: { x: g.b.x + g.b.w - 3, y: g.b.cy } },
        { from: C.popup + 250, at: C.add - 80, p: add },
        { from: C.add + 400, at: C.away, p: { x: g.b.cx + 40, y: g.b.cy + 130 } },
        { from: C.gone + 150, at: C.link - 80, p: { x: g.link.cx - 3, y: g.link.cy } },
        { from: C.there + 500, at: C.end - 500, p: { x: g.link.cx + 60, y: g.link.cy + 110 } },
      ], [C.grab, C.add, C.link], C.end);
    }

    return { duration: C.end, poster: C.land + 300, frame };
  });

  // ================================================================ reader-marks
  const K = { marker: 900, g1: 1500, d1: 2300, g2: 2750, d2: 3450, note: 4250, spot: 4950, type: 5200, area: 7200, g3: 7800, d3: 8700, shot: 8850, panel: 10300, end: 12900 };
  const JOT = 'Ask about this in the lab';

  Show.define('reader-marks', (host, { motion: M }) => {
    host.classList.add('pk-sdr');
    const entry = (color, name, text, page) => `<li data-color="${color}"><b></b><span>${name ? `${icon(name, 11)} ` : ''}${text}</span><small>${page}</small></li>`;
    host.innerHTML = appHtml(readerHtml({
      name: 'Routing slides.pdf', full: true, badge: '12 / 48',
      side: `<aside class="pk-sdr-side"><div><div class="pk-sdr-tabs"><span class="is-on">Highlights</span><span>Contents</span><span>Pages</span></div><ul>
        ${entry('yellow', '', 'keeps the same map of the network', 'p. 12')}${entry('yellow', '', 'the cheapest path', 'p. 12')}${entry('yellow', 'note', JOT, 'p. 12')}${entry('yellow', 'image', 'Picture', 'p. 12')}</ul></div></aside>`,
      body: `<article class="pk-sdr-page is-wide"><h4>Link-state routing</h4>
        <p>OSPF is a link-state protocol. Every router <mark data-m="1">keeps the same map of the network.</mark></p>
        <p>It then works out <mark data-m="2">the cheapest path</mark> to every other router, using the cost of each link.</p>
        <p>When a link fails, the change is sent to all routers in the area within seconds.</p>
        <div class="pk-sdr-row">${figure}<div><p>Each circle is a router.</p><p>Each line is a link with a cost.</p></div></div>
        <span class="pk-sdr-jot"></span><span class="pk-sdr-area"></span></article>${popupHtml('Add to note')}`,
    }), 'is-full');
    const $ = (s) => host.querySelector(s);
    const app = $('.pk-sdr-app');
    const page = $('.pk-sdr-page');
    const marks = [...host.querySelectorAll('mark')];
    const jot = $('.pk-sdr-jot');
    const area = $('.pk-sdr-area');
    const popup = $('.pk-sdr-popup');
    const side = $('.pk-sdr-side');
    const rows = [...side.querySelectorAll('li')];
    const tools = Object.fromEntries(['select', 'marker', 'note', 'area', 'panel'].map((n) => [n, $(`.is-tools [data-tool="${n}"]`)]));
    const geometry = measured(() => {
      const wide = side.style.width;
      side.style.width = '0px';
      const at = Object.fromEntries(Object.entries(tools).map(([n, el]) => [n, placeOf(el, app)]));
      const box = placeOf($('.pk-sdr-figure'), page);
      const paper = placeOf(page, app);
      const out = { ready: at.note.w > 0, at, box, paper, marks: marks.map((m) => placeOf(m, app)), jot: { x: box.x + box.w + 60, y: box.y + 66 } };
      side.style.width = wide;
      return out;
    });

    function frame(t) {
      const g = geometry();
      const now = t < K.marker ? 'select' : t < K.note ? 'marker' : t < K.type + 1500 ? 'note' : t < K.area ? 'select' : t < K.d3 ? 'area' : 'select';
      for (const n of ['select', 'marker', 'note', 'area']) tools[n].classList.toggle('is-on', n === now);
      tools.panel.classList.toggle('is-on', t >= K.panel);

      marks.forEach((m, i) => {
        m.classList.add('is-marked');
        paint([m], M.easeInOut(M.span(t, ...(i ? [K.g2, K.d2] : [K.g1, K.d1]))));
      });

      // Typed straight onto the page.
      jot.style.display = t >= K.spot ? '' : 'none';
      jot.style.left = `${g.jot.x}px`;
      jot.style.top = `${g.jot.y}px`;
      const words = typed(JOT, t, K.type, 55);
      const writing = t < K.type + 1500;
      jot.classList.toggle('is-writing', writing);
      setText(jot, words + (writing && (words.length < JOT.length || Math.floor(t / 500) % 2) ? '|' : ''));

      // A box dragged round the figure.
      const k = M.easeInOut(M.span(t, K.g3, K.d3));
      area.style.display = t >= K.g3 ? '' : 'none';
      area.style.left = `${g.box.x - 6}px`;
      area.style.top = `${g.box.y - 6}px`;
      area.style.width = `${((g.box.w + 12) * k).toFixed(1)}px`;
      area.style.height = `${((g.box.h + 12) * k).toFixed(1)}px`;
      area.classList.toggle('is-marked', t >= K.d3);
      popup.style.left = `${g.paper.x + g.box.x - 10}px`;
      popup.style.top = `${g.paper.y - 84 + g.box.y - 46}px`;
      pop(popup, M, t - K.shot, M.span(t, K.panel - 350, K.panel - 200));

      // Everything marked, in one list.
      side.style.width = `${(196 * M.easeOut(M.span(t, K.panel, K.panel + 320))).toFixed(1)}px`;
      rows.forEach((row, i) => {
        const v = M.easeOut(M.span(t, K.panel + 200 + i * 110, K.panel + 520 + i * 110));
        row.style.opacity = v.toFixed(3);
        row.style.transform = `translateX(${(-10 * (1 - v)).toFixed(1)}px)`;
      });

      const mid = (r) => ({ x: r.cx - 3, y: r.cy });
      const from = (r) => ({ x: r.x - 2, y: r.cy });
      const to = (r) => ({ x: r.x + r.w - 3, y: r.cy });
      const corner = { x: g.paper.x + g.box.x - 6, y: g.paper.y + g.box.y - 6 };
      movePointer($('.pk-sdr-cursor'), M, t, [
        { p: { x: 420, y: 380 } },
        { from: 100, at: K.marker - 60, p: mid(g.at.marker) },
        { from: K.marker + 150, at: K.g1 - 40, p: from(g.marks[0]) },
        { from: K.g1, at: K.d1, p: to(g.marks[0]) },
        { from: K.d1 + 100, at: K.g2 - 40, p: from(g.marks[1]) },
        { from: K.g2, at: K.d2, p: to(g.marks[1]) },
        { from: K.d2 + 150, at: K.note - 60, p: mid(g.at.note) },
        { from: K.note + 150, at: K.spot - 60, p: { x: g.paper.x + g.jot.x, y: g.paper.y + g.jot.y + 6 } },
        { from: K.type + 1300, at: K.area - 60, p: mid(g.at.area) },
        { from: K.area + 150, at: K.g3 - 40, p: corner },
        { from: K.g3, at: K.d3, p: { x: corner.x + g.box.w + 12, y: corner.y + g.box.h + 12 } },
        { from: K.shot + 550, at: K.panel - 60, p: mid(g.at.panel) },
        { from: K.panel + 700, at: K.end - 600, p: { x: 330, y: 330 } },
      ], [K.marker, K.g1, K.g2, K.note, K.spot, K.area, K.g3, K.panel], K.end);
    }

    return { duration: K.end, poster: K.shot + 500, frame };
  });

  // ================================================================ reader-ocr
  const O = { ask: 500, click: 1900, scan: 2100, done: 5600, closed: 5900, find: 6900, type: 7300, next: 9000, end: 10900 };
  const NEEDLE = 'energy';
  const SCAN = ['Osmosis moves water across a membrane,', 'from the weaker solution to the stronger.', 'It is passive and needs no energy.', 'Active transport is the opposite: it uses', 'energy from ATP to move ions uphill.', 'Root cells spend much of their energy', 'on it to take minerals from the soil.'];

  Show.define('reader-ocr', (host, { motion: M }) => {
    host.classList.add('pk-sdr');
    host.innerHTML = appHtml(readerHtml({
      name: 'Biology handout (scanned).pdf', full: true, badge: '1 / 3',
      notice: `<div class="pk-sdr-notice"><div><span></span><b>Make text selectable</b></div></div>
        <div class="pk-sdr-find"><div><span class="pk-sdr-field"></span><small></small>${tool('up')}${tool('down')}${tool('close')}</div></div>`,
      body: `<article class="pk-sdr-page is-scan"><div class="pk-sdr-ink"><h4>Cell transport</h4>${SCAN.map((s) => `<p><span>${s.replace(NEEDLE, `<mark>${NEEDLE}</mark>`)}</span></p>`).join('')}</div><i class="pk-sdr-beam"></i></article>`,
    }), 'is-full');
    const $ = (s) => host.querySelector(s);
    const app = $('.pk-sdr-app');
    const page = $('.pk-sdr-page');
    const lines = [...host.querySelectorAll('.pk-sdr-ink h4, .pk-sdr-ink p > span')];
    const marks = [...host.querySelectorAll('mark')];
    const notice = $('.pk-sdr-notice');
    const find = $('.pk-sdr-find');
    const beam = $('.pk-sdr-beam');
    const button = $('.pk-sdr-notice b');
    const geometry = measured(() => {
      const was = notice.style.height;
      notice.style.height = '34px';
      const press = placeOf(button, app);
      notice.style.height = was;
      return {
        ready: page.offsetHeight > 0, press, search: placeOf($('[data-tool="search"]'), app), down: placeOf($('.pk-sdr-find [data-tool="down"]'), app),
        height: page.offsetHeight, at: lines.map((l) => placeOf(l, page).cy),
      };
    });

    function frame(t) {
      const g = geometry();
      const reading = t >= O.click;
      const k = M.span(t, O.scan, O.done);
      const open = M.easeOut(M.span(t, O.ask, O.ask + 260)) * (1 - M.easeOut(M.span(t, O.closed, O.closed + 240)));
      notice.style.height = `${(34 * open).toFixed(1)}px`;
      setText($('.pk-sdr-notice span'), !reading ? 'This looks like a scan, so its text cannot be selected or searched yet.'
        : t < O.done ? `Reading text: ${Math.min(2, Math.floor(k * 3))} of 3 pages` : 'Reading text: 3 of 3 pages');
      button.style.visibility = reading ? 'hidden' : '';

      // A light goes down the page; each line it passes is found.
      const y = M.lerp(-30, g.height + 10, M.easeInOut(k));
      beam.style.display = k > 0 && k < 1 ? '' : 'none';
      beam.style.transform = `translateY(${y.toFixed(1)}px)`;
      lines.forEach((line, i) => {
        const seen = k > 0 && y > g.at[i] ? 1 : 0;
        line.style.setProperty('--seen', `${seen * (100 - 100 * M.span(t, O.done, O.done + 600)).toFixed(0)}%`);
      });

      // Now its words can be found.
      find.style.height = `${(34 * M.easeOut(M.span(t, O.find, O.find + 220))).toFixed(1)}px`;
      const words = typed(NEEDLE, t, O.type, 90);
      setText($('.pk-sdr-field'), words + (t < O.next && Math.floor(t / 500) % 2 ? '|' : ''));
      const hit = words === NEEDLE;
      const on = t >= O.next ? 1 : 0;
      setText($('.pk-sdr-find small'), hit ? `${on + 1} of ${marks.length}` : '');
      marks.forEach((m, i) => {
        m.classList.toggle('is-hit', hit);
        m.classList.toggle('is-now', hit && i === on);
      });

      movePointer($('.pk-sdr-cursor'), M, t, [
        { p: { x: 470, y: 360 } },
        { from: O.ask + 300, at: O.click - 80, p: { x: g.press.cx, y: g.press.cy } },
        { from: O.click + 300, at: O.scan + 1100, p: { x: 610, y: 330 } },
        { from: O.closed + 150, at: O.find - 80, p: { x: g.search.cx - 3, y: g.search.cy } },
        { from: O.type + 700, at: O.next - 80, p: { x: g.down.cx - 3, y: g.down.cy + 34 } },
        { from: O.next + 500, at: O.end - 500, p: { x: 610, y: 300 } },
      ], [O.click, O.find, O.next], O.end);
    }

    return { duration: O.end, poster: O.scan + 1900, frame };
  });
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/help/showcase/coursework.js */
// Docs demos for the "coursework" pages. Built on features/help/showcase/stage.js, drawn from the app's own parts.
//
// "vault-search": a course is kept offline from its header button (moodle/offlineButton.js), its files download two
// at a time and file into the course's folders, then Search Course Files… opens Spotlight in files: mode and the
// matching files light up with the words highlighted (the vault hits of spotlight/view.js).
(function attachHelpShowcase_coursework(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  // ---------------------------------------------------------------- shared bits
  const CURSOR = '<div class="pk-sd-cwk-cursor"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg><span class="pk-sd-cwk-ring"></span></div>';
  const SPARKS = (n) => `<div class="pk-sd-cwk-sparks">${'<i></i>'.repeat(n)}</div>`;
  const DOWN_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 11l5 5 5-5M5 21h14"/></svg>';
  const FOLDER_ICON = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 6.5a1.5 1.5 0 011.5-1.5h4l2 2.5h8a1.5 1.5 0 011.5 1.5v8.5a1.5 1.5 0 01-1.5 1.5H5a1.5 1.5 0 01-1.5-1.5z"/></svg>';
  const CHECK_ICON = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

  /** Where `el` sits on the stage (design px), by its offset chain, so the stage's scale never matters. */
  function stagePos(el, host) {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== host; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight, cx: x + el.offsetWidth / 2, cy: y + el.offsetHeight / 2 };
  }

  /** The pointer: placed at `p`, pressed and ringing just after each click time. Pure in t. */
  function drawCursor(el, t, p, clicks, opacity) {
    const pressed = clicks.some((c) => t >= c && t < c + 110);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
    el.style.opacity = opacity.toFixed(3);
    const ring = el.lastElementChild;
    const since = clicks.map((c) => t - c).find((d) => d >= 0 && d < 380);
    if (since === undefined) {
      ring.style.opacity = '0';
      return;
    }
    const u = since / 380;
    ring.style.opacity = (0.9 * (1 - u)).toFixed(3);
    ring.style.transform = `scale(${(0.3 + 1.1 * u).toFixed(3)})`;
  }

  /** A calm burst of dots around (x, y) that starts at t0. Pure in t. */
  function drawSparks(box, M, t, t0, x, y, radius = 30) {
    const u = M.span(t, t0, t0 + 760);
    const on = u > 0 && u < 1;
    box.style.display = on ? '' : 'none';
    if (!on) return;
    [...box.children].forEach((dot, i, all) => {
      const a = (Math.PI * 2 * i) / all.length + 0.4;
      const r = 6 + radius * M.easeOut(u);
      dot.style.transform = `translate(${(x + Math.cos(a) * r).toFixed(1)}px, ${(y + Math.sin(a) * r).toFixed(1)}px) scale(${(1 - 0.6 * u).toFixed(3)})`;
      dot.style.opacity = Math.sin(Math.PI * u).toFixed(3);
    });
  }

  const typedAt = (text, t, t0, perChar) => (t < t0 ? '' : text.slice(0, Math.min(text.length, Math.floor((t - t0) / perChar) + 1)));

  // ================================================================ vault-search
  Show.define('vault-search', (host, ctx) => {
    const { motion: M } = ctx;
    const esc = ctx.esc || ((s) => String(s));
    const Platform = pkRoot.PolyKitPlatform;
    const fm = Platform && Platform.fileManagerName ? Platform.fileManagerName(ctx.platform) : 'Folder';
    const Icons = pkRoot.PolyKitHelpIcons;

    const T = {
      keep: 1050, dl0: 1350, synced: 5650, toastOff: 7300, menuGo: 5750, menuClick: 6350, menuOpen: 6420,
      pick: 7120, spotIn: 7260, type0: 7750, results: 8700, active: 9600, badge: 9950, end: 11300,
    };
    const QUERY = 'subnet mask';
    const CHAR_MS = 68;
    const SECTIONS = [
      { name: 'Week 1 · Introduction', files: [['PDF', 'Course Outline.pdf'], ['PPTX', 'Lecture 1 OSI Model.pptx']] },
      { name: 'Week 2 · IP Addressing', files: [['PPTX', 'Lecture 2 IPv4.pptx'], ['PDF', 'Lab 2 Packet Tracer.pdf'], ['DOCX', 'IPv4 Quick Reference.docx']] },
      { name: 'Week 3 · Subnetting', files: [['PPTX', 'Lecture 3 Subnetting.pptx'], ['PDF', 'Lab 3 Worksheet.pdf'], ['XLSX', 'Subnet Calculator.xlsx']] },
    ];
    // Two downloads at a time, each pair a little apart, like DownloadManager's polite queue.
    const FILES = SECTIONS.flatMap((s, si) => s.files.map(([ext, name], fi) => ({ ext, name, si, fi })));
    FILES.forEach((f, i) => {
      f.start = T.dl0 + Math.floor(i / 2) * 980 + (i % 2) * 280;
      f.done = f.start + 620 + ((i * 137) % 180);
      f.land = f.done + 520;
    });
    const HITS = [
      ['PPTX', 'Lecture 3 Subnetting.pptx', 'IT6012 · Slide 14', 'A [subnet] [mask] of 255.255.255.192 splits one /24 network into four [subnet]s of 62 hosts each.', 'Week 3 · Subnetting · 6 matches'],
      ['XLSX', 'Subnet Calculator.xlsx', 'IT6012 · Sheet 1', 'Prefix /27 · [subnet] [mask] 255.255.255.224 · 30 usable hosts per [subnet]', 'Week 3 · Subnetting · 3 matches'],
      ['PDF', 'Lab 3 Worksheet.pdf', 'IT6012 · Page 2', 'Task 2: write the [subnet] [mask] for each department LAN in the table below.', 'Week 3 · Subnetting · 2 matches'],
    ];
    const marked = (s) => esc(s).replace(/\[([^\]]+)\]/g, '<mark class="spotlight-mark">$1</mark>');

    host.classList.add('pk-sd-cwk', 'pk-sd-vs');
    host.innerHTML = `
      <div class="pk-sd-cwk-win">
        <div class="pk-sd-cwk-bar"><i></i><i></i><i></i><span>Moodle Hub</span></div>
        <div class="pk-sd-vs-body">
          <div class="course-ws-header pk-sd-vs-head">
            <div class="pk-sd-vs-name"><div class="mono">IT6012</div><b>Network Fundamentals</b></div>
            <div class="pk-sd-vs-actions">
              <span class="btn btn-sm course-offline-btn btn-primary" data-vs="keep"></span>
              <span class="btn btn-sm">Course Notebook</span>
              <span class="btn btn-sm">☆ Star</span>
            </div>
          </div>
          <div class="course-ws-tabs pk-sd-vs-tabs"><span class="btn btn-sm btn-primary">Content &amp; Files</span><span class="btn btn-sm">Forums</span><span class="btn btn-sm">Participants</span></div>
          <div class="pk-sd-vs-cols">
            <div class="pk-sd-vs-files">
              ${SECTIONS.map((s) => `<div class="pk-sd-vs-sec"><div class="pk-sd-vs-sec-name">${esc(s.name)}</div>${s.files.map(([ext, name]) => `
                <div class="pk-sd-vs-file"><span class="spotlight-hit-ext">${esc(ext)}</span><span class="pk-sd-vs-fname">${esc(name)}</span><span class="pk-sd-vs-prog"><i></i></span><span class="pk-sd-vs-ok">${CHECK_ICON}</span></div>`).join('')}</div>`).join('')}
            </div>
            <div class="pk-sd-vs-vault">
              <div class="pk-sd-vs-vhead">${Icons ? Icons.svg('vault', 16) : ''}<b>Offline Vault</b></div>
              <div class="pk-sd-vs-status mono"></div>
              <div class="pk-sd-vs-bar"><i></i></div>
              <div class="pk-sd-vs-root">${FOLDER_ICON}<span>IT6012</span></div>
              ${SECTIONS.map((s) => `<div class="pk-sd-vs-folder">
                <div class="pk-sd-vs-fhead">${FOLDER_ICON}<span>${esc(s.name)}</span><b class="mono">0</b></div>
                <div class="pk-sd-vs-chips">${s.files.map(([ext]) => `<span class="pk-sd-vs-chip">${esc(ext)}</span>`).join('')}</div>
              </div>`).join('')}
            </div>
          </div>
        </div>
        <div class="pk-sd-vs-toast">Offline vault synced (8 new) — 8 total files</div>
      </div>
      <div class="pk-menu pk-sd-vs-menu">
        <span class="pk-menu-item">Sync Now</span>
        <span class="pk-menu-item" data-vs="search">Search Course Files…</span>
        <span class="pk-menu-item">Open in ${esc(fm)}</span>
        <span class="pk-menu-divider"></span>
        <span class="pk-menu-item is-danger">Remove Offline Files</span>
      </div>
      <div class="pk-sd-vs-fly">${FILES.map((f) => `<span class="pk-sd-vs-flyer"><b>${esc(f.ext)}</b>${esc(f.name)}</span>`).join('')}</div>
      <div class="pk-sd-vs-scrim"></div>
      <div class="spotlight-modal pk-sd-vs-spot">
        <div class="spotlight-input-row">
          <svg class="spotlight-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <div class="pk-sd-vs-q"><span class="pk-sd-vs-pre">in:IT6012 files:</span>&nbsp;<span class="pk-sd-vs-typed"></span><i class="pk-sd-vs-caret"></i></div>
          <span class="pill pill-submitted pk-sd-vs-badge">${CHECK_ICON}Available offline</span>
        </div>
        <div class="spotlight-results pk-sd-vs-results">
          ${HITS.map(([ext, file, loc, snip, meta]) => `
            <div class="master-item spotlight-item is-vault-hit">
              <div class="spotlight-hit-head"><span class="spotlight-hit-ext">${esc(ext)}</span><span class="spotlight-hit-file">${esc(file)}</span><span class="spotlight-hit-loc">${esc(loc)}</span></div>
              <div class="spotlight-hit-snippet">${marked(snip)}</div>
              <div class="spotlight-hit-meta">${esc(meta)}</div>
            </div>`).join('')}
        </div>
      </div>
      ${SPARKS(7)}${SPARKS(8)}
      ${CURSOR}`;

    const $ = (sel) => host.querySelector(sel);
    const $$ = (sel) => [...host.querySelectorAll(sel)];
    const keep = $('[data-vs="keep"]');
    const rows = $$('.pk-sd-vs-file');
    const bars = rows.map((r) => r.querySelector('.pk-sd-vs-prog > i'));
    const flyers = $$('.pk-sd-vs-flyer');
    const folders = $$('.pk-sd-vs-folder');
    const counts = folders.map((f) => f.querySelector('.pk-sd-vs-fhead b'));
    const chips = folders.map((f) => [...f.querySelectorAll('.pk-sd-vs-chip')]);
    const status = $('.pk-sd-vs-status');
    const barFill = $('.pk-sd-vs-bar > i');
    const menu = $('.pk-sd-vs-menu');
    const searchItem = $('[data-vs="search"]');
    const toastEl = $('.pk-sd-vs-toast');
    const scrim = $('.pk-sd-vs-scrim');
    const spot = $('.pk-sd-vs-spot');
    const typedEl = $('.pk-sd-vs-typed');
    const caret = $('.pk-sd-vs-caret');
    const badge = $('.pk-sd-vs-badge');
    const hits = $$('.pk-sd-vs-results .spotlight-item');
    const marks = hits.map((h) => [...h.querySelectorAll('.spotlight-mark')]);
    const [sparkKeep, sparkBadge] = $$('.pk-sd-cwk-sparks');
    const cursorEl = $('.pk-sd-cwk-cursor');

    let geo = null;
    function measure() {
      if (geo && geo.keep.w) return geo;
      const k = stagePos(keep, host);
      menu.style.left = `${k.x}px`;
      menu.style.top = `${k.y + k.h + 6}px`;
      const item = stagePos(searchItem, host);
      geo = {
        keep: k,
        rows: rows.map((r) => stagePos(r, host)),
        folders: folders.map((f) => stagePos(f.querySelector('.pk-sd-vs-fhead'), host)),
        badge: stagePos(badge, host),
        item: { x: item.x + 46, y: item.cy + 2 },
      };
      return geo;
    }

    const shown = { keep: '', status: '', typed: null, menu: null, counts: [] };
    function setKeep(state) {
      if (shown.keep === state) return;
      shown.keep = state;
      keep.classList.toggle('btn-primary', state !== 'synced');
      keep.classList.toggle('is-synced', state === 'synced');
      keep.classList.toggle('is-busy', state === 'syncing');
      keep.innerHTML = state === 'off' ? `${DOWN_ICON}<span>Keep Offline</span>` : state === 'syncing' ? 'Syncing…' : '<span>✓ Kept Offline ▾</span>';
      geo = null; // the button changed size
    }

    function cursorAt(t, g) {
      const start = { x: 600, y: 360 };
      const keepP = { x: g.keep.cx + 6, y: g.keep.cy + 4 };
      const rest = { x: 655, y: 392 };
      if (t < T.keep + 200) return M.mixP(start, keepP, M.easeInOut(M.span(t, 150, T.keep - 60)));
      if (t < T.menuGo) return M.mixP(keepP, rest, M.easeInOut(M.span(t, T.keep + 250, T.keep + 1300)));
      if (t < T.menuClick + 120) return M.mixP(rest, keepP, M.easeInOut(M.span(t, T.menuGo, T.menuClick - 60)));
      if (t < T.pick + 120) return M.mixP(keepP, g.item, M.easeInOut(M.span(t, T.menuOpen + 120, T.pick - 60)));
      return M.mixP(g.item, { x: g.item.x + 40, y: g.item.y + 90 }, M.easeOut(M.span(t, T.pick + 150, T.pick + 900)));
    }

    function frame(t) {
      // The header button: Keep Offline, then Syncing…, then ✓ Kept Offline ▾ (marked open while its menu shows)
      setKeep(t < T.keep ? 'off' : t < T.synced ? 'syncing' : 'synced');
      const g = measure();
      const menuOpen = t >= T.menuOpen && t < T.pick + 60;
      keep.setAttribute('aria-expanded', String(menuOpen));
      const pop = M.spring(t - T.synced, { stiffness: 260, damping: 12 });
      keep.style.transform = t >= T.synced && t < T.synced + 1200 ? `scale(${(0.9 + 0.1 * pop).toFixed(4)})` : '';
      keep.classList.toggle('is-glow', t >= T.synced && t < T.synced + 900);
      drawSparks(sparkKeep, M, t, T.synced, g.keep.cx, g.keep.cy, 40);

      // Each file: a bar while it downloads, a tick when done, and a copy that flies into its folder.
      const perFolder = SECTIONS.map(() => 0);
      FILES.forEach((f, i) => {
        const row = rows[i];
        row.classList.toggle('is-loading', t >= f.start && t < f.done);
        row.classList.toggle('is-done', t >= f.done);
        bars[i].style.width = `${(M.span(t, f.start, f.done) * 100).toFixed(1)}%`;
        const fly = flyers[i];
        const u = M.span(t, f.done, f.land);
        if (u <= 0 || u >= 1) fly.style.opacity = '0';
        else {
          const a = { x: g.rows[i].x + 22, y: g.rows[i].cy };
          const b = { x: g.folders[f.si].x + 10, y: g.folders[f.si].cy };
          const c = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 46 };
          const q = M.quad(a, c, b, M.easeInOut(u));
          fly.style.opacity = Math.min(1, u * 10, (1 - u) * 8).toFixed(3);
          fly.style.transform = `translate(${q.x.toFixed(1)}px, ${q.y.toFixed(1)}px) translateY(-50%) scale(${(1 - 0.45 * u).toFixed(3)})`;
        }
        const chip = chips[f.si][f.fi];
        const k = t >= f.land ? Math.max(0, M.spring(t - f.land, { stiffness: 280, damping: 13 })) : 0;
        chip.style.opacity = t >= f.land ? '1' : '0';
        chip.style.transform = `scale(${k.toFixed(4)})`;
        if (t >= f.land) perFolder[f.si] += 1;
      });
      const landed = perFolder.reduce((a, b) => a + b, 0);
      folders.forEach((el, si) => {
        el.classList.toggle('is-bump', FILES.some((f) => f.si === si && t >= f.land && t < f.land + 420));
        el.classList.toggle('has-files', perFolder[si] > 0);
        if (shown.counts[si] !== perFolder[si]) { shown.counts[si] = perFolder[si]; counts[si].textContent = String(perFolder[si]); }
      });

      // The vault's own line, worded as the button's hover card words it
      const s = t < T.keep ? 'Not saved on this computer yet'
        : t < T.synced ? `Downloading 2 at a time · ${landed} of ${FILES.length}`
          : `${FILES.length} files · 14.6 MB saved`;
      if (shown.status !== s) { shown.status = s; status.textContent = s; }
      status.classList.toggle('is-done', t >= T.synced);
      barFill.style.width = `${((landed / FILES.length) * 100).toFixed(1)}%`;
      barFill.parentElement.classList.toggle('is-done', t >= T.synced);

      // The toast after the sync
      const toastIn = M.easeOut(M.span(t, T.synced + 80, T.synced + 380)) * (1 - M.span(t, T.toastOff - 250, T.toastOff));
      toastEl.style.opacity = toastIn.toFixed(3);
      toastEl.style.transform = `translateY(${(10 * (1 - toastIn)).toFixed(1)}px)`;

      // The Offline files menu
      if (shown.menu !== menuOpen) { shown.menu = menuOpen; menu.classList.toggle('is-on', menuOpen); }
      searchItem.classList.toggle('is-hot', t >= T.pick - 380 && t < T.pick + 60);

      // Spotlight, opened in files: mode for this course, and the words typed
      const sIn = M.easeOut(M.span(t, T.spotIn, T.spotIn + 220));
      scrim.style.opacity = sIn.toFixed(3);
      spot.style.opacity = sIn.toFixed(3);
      spot.style.transform = `translateX(-50%) scale(${(0.97 + 0.03 * sIn).toFixed(4)})`;
      spot.style.visibility = t >= T.spotIn ? '' : 'hidden';
      const text = typedAt(QUERY, t, T.type0, CHAR_MS);
      if (shown.typed !== text) { shown.typed = text; typedEl.textContent = text; }
      const typing = t >= T.type0 && t < T.type0 + QUERY.length * CHAR_MS + 120;
      caret.style.opacity = typing || Math.floor(t / 530) % 2 === 0 ? '1' : '0';

      // Results arrive, their words light up, the first is chosen, and all of it is on this computer.
      hits.forEach((h, i) => {
        const at = T.results + i * 170;
        const u = M.easeOut(M.span(t, at, at + 320));
        h.style.display = t >= at ? '' : 'none'; // Spotlight grows as results arrive
        h.style.opacity = u.toFixed(3);
        h.style.transform = `translateY(${(10 * (1 - u)).toFixed(1)}px)`;
        h.classList.toggle('spotlight-active', t >= T.active && i === 0);
        marks[i].forEach((m, j) => {
          const litAt = at + 260 + j * 120;
          m.classList.toggle('is-lit', t >= litAt);
          m.classList.toggle('is-glow', t >= litAt && t < litAt + 700);
        });
      });
      const b = t >= T.badge ? M.spring(t - T.badge, { stiffness: 230, damping: 12 }) : 0;
      badge.style.opacity = M.clamp01(b * 1.5).toFixed(3);
      badge.style.transform = `scale(${(0.6 + 0.4 * b).toFixed(4)})`;
      drawSparks(sparkBadge, M, t, T.badge + 60, g.badge.cx, g.badge.cy, 40);

      // The pointer, put away while typing
      const op = M.clamp01(t / 300) * (1 - M.span(t, T.pick + 450, T.pick + 900));
      drawCursor(cursorEl, t, cursorAt(t, g), [T.keep, T.menuClick, T.pick], op);
    }

    function reset() {
      geo = null;
      Object.assign(shown, { keep: '', status: '', typed: null, menu: null, counts: [] });
    }

    return { duration: T.end, poster: T.badge + 900, frame, reset, destroy() {} };
  });
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/help/showcase/power.js */
// Docs demos for the "power" pages. Built on features/help/showcase/stage.js, drawn from the app's own parts.
//   spotlight-plus: Spotlight opens over Today, a one-line +task is typed and the real parser (spotlightParser.js)
//     fills the preview as you type, drawn by Spotlight's own row renderer (features/spotlight/view.js). Enter adds
//     it, a toast confirms and the task lands on Today. A second pass runs the is:overdue filter.
//   mcp-connect: a generic AI app connects to PolyKit's local MCP server, is asked about this week's classes, calls
//     the real read-only tool (polykit_timetable) and answers from that data.
(function attachHelpShowcase_power(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  // ---------------------------------------------------------------- shared bits
  const CURSOR = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg>';
  const SEARCH_ICON = '<svg class="spotlight-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>';
  const SPARKS = 7;
  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const escText = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** Top-left, size and centre of `el` on the stage (offsets ignore the player's scale). */
  function boxOf(el, stop) {
    if (!el || !el.offsetWidth) return null;
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== stop; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight, cx: x + el.offsetWidth / 2, cy: y + el.offsetHeight / 2 };
  }

  /** Characters of a text typed by time t (one every `per` ms from `from`). */
  const typedCount = (t, from, len, per) => (t < from ? 0 : Math.min(len, Math.floor((t - from) / per) + 1));

  /** A small burst of sparks from point `at`, a pure function of the time since `t0`. */
  function drawSparks(els, t, t0, at, M) {
    const u = (t - t0) / 760;
    els.forEach((el, i) => {
      if (!at || u < 0 || u > 1) { el.style.opacity = '0'; return; }
      const a = (i / els.length) * Math.PI * 2 + 0.4;
      const d = 16 + 26 * M.easeOut(u) * (i % 2 ? 1 : 0.7);
      const s = (1 - u) * (i % 2 ? 1 : 0.7);
      el.style.opacity = String((1 - u) * 0.95);
      el.style.transform = `translate(${(at.x + Math.cos(a) * d * 1.6).toFixed(1)}px, ${(at.y + Math.sin(a) * d * 0.7).toFixed(1)}px) scale(${s.toFixed(3)}) rotate(45deg)`;
    });
  }

  /** The pointer: placed, pressed and its click ring, all drawn from time alone. */
  function drawCursor(el, ring, p, t, clicks, opacity) {
    const pressed = clicks.some((c) => t >= c && t < c + 110);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
    el.style.opacity = String(opacity);
    const since = clicks.map((c) => t - c).find((d) => d >= 0 && d < 380);
    if (since == null) ring.style.opacity = '0';
    else {
      const u = since / 380;
      ring.style.opacity = String(0.9 * (1 - u));
      ring.style.transform = `scale(${(0.3 + 1.1 * u).toFixed(3)})`;
    }
  }

  /** Writes a value to the DOM only when it changed since the last frame. */
  function memo(shown, key, value, apply) {
    if (shown[key] === value) return;
    shown[key] = value;
    apply(value);
  }

  // ================================================================ spotlight-plus
  Show.define('spotlight-plus', (host, ctx) => {
    const { motion: M } = ctx;
    const esc = ctx.esc || escText;
    const Parser = pkRoot.PolyKitSpotlight;
    const View = pkRoot.PolyKitSpotlightView;
    const Keys = pkRoot.PolyKitShortcutState;
    const Platform = pkRoot.PolyKitPlatform;
    // The user's own key for Spotlight, formatted for their OS; none at all when they unbound it.
    const openKey = Keys
      ? (Keys.binding('nav.spotlight') ? Keys.label('nav.spotlight') : '')
      : (Platform ? Platform.formatShortcut('Mod+K', ctx.platform) : '');

    const CMD = '+task IT6012 lab report fri 2pm !high';
    const FILTER = 'is:overdue';
    const CHAR = 56;
    const CHAR2 = 70;
    const COURSES = [
      { shortname: 'IT6012', fullname: 'IT6012 Web Development' },
      { shortname: 'IT6024', fullname: 'IT6024 Cloud Systems' },
      { shortname: 'IT6030', fullname: 'IT6030 Data Security' },
    ];
    const T = {
      click1: 950, open1: 1000, type1: 1400, enter: 4700, close1: 4880, toast: 4950, row: 5000, toastEnd: 7000,
      key2: 7300, open2: 7380, type2: 7700, rows: 8500, down: 9500, close2: 10600, end: 11400,
    };
    T.typed1 = T.type1 + (CMD.length - 1) * CHAR;
    const BEAT2 = 6400;

    // ---------------------------------------------------------------- the preview, built as Spotlight builds it
    function previewItem(text) {
      const cmd = Parser ? Parser.detectSpotlightCommand(text) : (text.startsWith('+task') ? { kind: 'task', body: text.slice(5) } : null);
      if (!cmd || cmd.kind !== 'task') return null;
      const p = Parser
        ? Parser.parseSpotlightTaskInput(cmd.body, { forceExam: cmd.forceExam, courses: COURSES })
        : { title: 'Lab report', courseCode: 'IT6012', courseName: 'IT6012 Web Development', dueDate: isoDay(5), dueTime: '14:00', priority: 'high', isExam: false };
      const hasTitle = Boolean(p.title);
      const chips = [];
      const keys = [];
      if (p.courseCode) { chips.push({ text: p.courseCode, cls: 'pill-accent' }); keys.push('course'); }
      if (p.dueDate) {
        chips.push({ text: `Due ${p.dueDate}${p.dueTime ? ` · ${p.dueTime}` : ''}`, cls: 'pill-neutral' });
        keys.push(p.dueTime ? 'time' : 'due');
      } else if (p.dueTime) {
        chips.push({ text: `At ${p.dueTime}`, cls: 'pill-neutral' });
        keys.push('time');
      }
      chips.push({ text: `Priority: ${p.priority.charAt(0).toUpperCase() + p.priority.slice(1)}`, cls: p.priority === 'high' ? 'pill-urgent' : 'pill-neutral' });
      keys.push(`prio-${p.priority}`);
      return {
        parsed: p,
        keys,
        item: {
          kind: 'cmd-preview',
          badge: p.isExam ? 'EXAM' : 'TASK',
          badgeClass: p.isExam ? 'pill-urgent' : 'pill-submitted',
          subBadge: p.examDetectedBy === 'keyword' ? 'Auto-detected Exam' : p.examDetectedBy === 'command' ? 'Forced Exam' : 'Personal Task',
          enterHint: hasTitle ? 'Enter ↵ to Create' : 'Type task details...',
          title: hasTitle ? p.title : 'Type task details (title, course, due date/time, priority)',
          label: p.title || 'New Task',
          chips,
          footer: hasTitle
            ? (p.courseName ? `Matched course: ${p.courseName}` : 'Ready to add to Tasks & Calendar')
            : 'Examples: "+task IT7001 midterm Friday 2pm !high" or "+ database revision tomorrow"',
          edit: true,
        },
      };
    }
    const render = (items, active = 0) => (View && items.length ? View.resultsHtml({ items, activeIdx: active, emptyMessage: '', esc }) : '');

    // Every typed prefix, worked out once: its rows, and when each chip first showed up.
    const steps = [];
    const born = {};
    for (let n = 0; n <= CMD.length; n++) {
      const pv = previewItem(CMD.slice(0, n));
      steps.push({ html: pv ? render([pv.item]) : '', keys: pv ? pv.keys : [] });
      (pv ? pv.keys : []).forEach((k) => { if (born[k] == null) born[k] = T.type1 + (n - 1) * CHAR; });
    }
    const final = previewItem(CMD);
    const task = final ? final.parsed : { title: 'Lab report', courseCode: 'IT6012', dueDate: isoDay(5), dueTime: '14:00' };
    const dueDay = task.dueDate ? new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(new Date(`${task.dueDate}T12:00`)) : '';
    const overdue = [
      { badge: 'Task', label: 'Read chapter 4 notes', sub: `Task · ${isoDay(-3)}` },
      { badge: 'Assignment', label: 'IT6030: Packet capture lab', sub: `${isoDay(-1)} 23:59` },
    ];
    const overdueHtml = [render(overdue, 0), render(overdue, 1)];

    // ---------------------------------------------------------------- the scene
    const kicker = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase();
    host.classList.add('pk-sdp-spot');
    host.innerHTML = `
      <div class="pk-sdp-app">
        <div class="pk-sdp-side"><img src="${PK_ASSETS}/icon.png" alt="" /><i class="is-on"></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="pk-sdp-top">
          <b>Today</b>
          <span class="btn btn-sm toolbar-search-btn pk-sdp-search">${SEARCH_ICON.replace('spotlight-search-icon', 'toolbar-search-icon')}<span class="toolbar-search-label">Search</span>${openKey ? `<span class="kbd">${esc(openKey)}</span>` : ''}</span>
          <i></i><i></i><i></i>
        </div>
        <div class="pk-sdp-main">
          <div class="pk-sdp-kicker">${esc(kicker)}</div>
          <div class="pk-sdp-hello">Good evening</div>
          <div class="pk-sdp-tiles">
            <div><span>DUE THIS WEEK</span><b class="pk-sdp-due">4</b></div>
            <div><span>OVERDUE</span><b class="is-red">2</b></div>
            <div><span>NEXT CLASS</span><b>IT6012</b></div>
          </div>
          <div class="pk-sdp-card">
            <div class="pk-sdp-card-h">Tasks</div>
            <div class="pk-sdp-list">
              <div class="pk-sdp-row is-new"><i></i><span>${esc(task.title)}</span><em class="pill pill-accent mono">${esc(task.courseCode || '')}</em><small>${esc(`${dueDay} ${task.dueTime || ''}`.trim())}</small></div>
              <div class="pk-sdp-row"><i></i><span>Read chapter 4 notes</span><em class="pill pill-neutral mono">IT6024</em><small class="is-red">Overdue</small></div>
              <div class="pk-sdp-row"><i></i><span>Subnetting practice set</span><em class="pill pill-neutral mono">IT6030</em><small>Tomorrow</small></div>
              <div class="pk-sdp-row"><i></i><span>Book a group study room</span><em class="pill pill-neutral mono">IT6012</em><small>Thu</small></div>
            </div>
          </div>
        </div>
      </div>
      <div class="pk-sdp-dim"></div>
      <div class="pk-sdp-sheet">
        <div class="spotlight-modal">
          <div class="spotlight-input-row">
            ${SEARCH_ICON}
            <div class="spotlight-input pk-sdp-input"><span class="pk-sdp-typed"></span><i class="pk-sdp-caret"></i><span class="pk-sdp-ph">Search PolyKit, or type +task / +note / +pomo...</span></div>
            <span class="btn btn-xs spotlight-filter-btn"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg><span>Filter</span></span>
          </div>
          <div class="spotlight-results pk-sdp-results"></div>
        </div>
      </div>
      <div class="pk-sdp-keycap"><span class="kbd"></span></div>
      <div class="pk-sdp-toast"></div>
      ${'<span class="pk-sdp-spark"></span>'.repeat(SPARKS)}
      <div class="pk-sdp-cursor">${CURSOR}<span class="pk-sdp-ring"></span></div>`;

    const $ = (sel) => host.querySelector(sel);
    const searchBtn = $('.pk-sdp-search');
    const dim = $('.pk-sdp-dim');
    const sheet = $('.pk-sdp-sheet');
    const modal = $('.spotlight-modal');
    const input = $('.pk-sdp-input');
    const typed = $('.pk-sdp-typed');
    const results = $('.pk-sdp-results');
    const keycap = $('.pk-sdp-keycap');
    const keyText = keycap.firstElementChild;
    const toast = $('.pk-sdp-toast');
    const newRow = $('.pk-sdp-row.is-new');
    const list = $('.pk-sdp-list');
    const dueEl = $('.pk-sdp-due');
    const sparks = [...host.querySelectorAll('.pk-sdp-spark')];
    const cursorEl = $('.pk-sdp-cursor');
    const ringEl = $('.pk-sdp-ring');
    toast.textContent = `Task created: ${task.title}${task.courseCode ? ` (${task.courseCode})` : ''}`;

    const shown = {};
    let boxes = null;
    function measure() {
      if (!boxes) {
        const s = boxOf(searchBtn, host);
        const l = boxOf(list, host);
        boxes = { search: s ? { x: s.x + 22, y: s.cy } : { x: 560, y: 22 }, list: l || { x: 90, y: 250 } };
      }
      return boxes;
    }

    function cursorAt(t) {
      const { search } = measure();
      const start = { x: 600, y: 330 };
      const park = { x: 668, y: 418 };
      if (t < T.click1) return M.mixP(start, search, M.easeInOut(M.span(t, 120, T.click1 - 60)));
      if (!openKey && t >= T.key2 - 900) {
        // No key bound: the pointer opens Spotlight the second time too.
        if (t < T.key2) return M.mixP(park, search, M.easeInOut(M.span(t, T.key2 - 900, T.key2 - 60)));
        return M.mixP(search, park, M.easeInOut(M.span(t, T.key2 + 250, T.key2 + 1000)));
      }
      return M.mixP(search, park, M.easeInOut(M.span(t, T.click1 + 250, T.click1 + 1000)));
    }

    function frame(t) {
      const beat2 = t >= BEAT2;
      // Spotlight in and out
      const k = beat2
        ? Math.min(M.easeOut(M.span(t, T.open2, T.open2 + 180)), 1 - M.span(t, T.close2, T.close2 + 150))
        : Math.min(M.easeOut(M.span(t, T.open1, T.open1 + 180)), 1 - M.span(t, T.close1, T.close1 + 150));
      sheet.style.opacity = k.toFixed(3);
      dim.style.opacity = k.toFixed(3);
      modal.style.transform = `scale(${(0.97 + 0.03 * k).toFixed(4)})`;

      // What is typed, and what Spotlight shows for it
      const n = beat2 ? typedCount(t, T.type2, FILTER.length, CHAR2) : typedCount(t, T.type1, CMD.length, CHAR);
      const text = (beat2 ? FILTER : CMD).slice(0, n);
      memo(shown, 'text', text, (v) => { typed.textContent = v; input.classList.toggle('has-text', Boolean(v)); });
      const typing = beat2 ? t >= T.type2 && n < FILTER.length : t >= T.type1 && n < CMD.length;
      input.classList.toggle('is-blink', !typing && Math.floor(t / 530) % 2 === 1);
      let html = steps[n].html;
      if (beat2) html = n === FILTER.length && t >= T.rows ? overdueHtml[t >= T.down ? 1 : 0] : '';
      memo(shown, 'html', html, (v) => { results.innerHTML = v; results.classList.toggle('has-rows', Boolean(v)); });

      if (!beat2) {
        // A chip pops in when the parser recognises its part, and the chips are swept once before Enter.
        const keys = steps[n].keys;
        results.querySelectorAll('.spotlight-cmd-chips .pill').forEach((chip, i) => {
          const b = born[keys[i]];
          const since = b == null ? 9999 : t - b;
          const s = since < 0 ? 1 : 0.55 + 0.45 * M.spring(since, { stiffness: 260, damping: 13 });
          chip.style.transform = `scale(${s.toFixed(4)})`;
          const sweep = T.typed1 + 200 + i * 220;
          chip.classList.toggle('pk-sdp-lit', (since >= 0 && since < 520) || (t >= sweep && t < sweep + 360));
        });
        const card = results.querySelector('.is-cmd-preview');
        if (card) {
          card.style.transform = t >= T.enter && t < T.enter + 140 ? 'scale(0.985)' : '';
          card.classList.toggle('pk-sdp-go', t >= T.enter - 40);
        }
      } else {
        results.querySelectorAll('.spotlight-item').forEach((row, i) => {
          const u = M.easeOut(M.span(t, T.rows + i * 110, T.rows + i * 110 + 260));
          row.style.opacity = u.toFixed(3);
          row.style.transform = `translateY(${((1 - u) * 6).toFixed(2)}px)`;
        });
      }

      // A keycap for each key press: Enter to create, then the open-Spotlight key
      const capAt = beat2 ? T.key2 : T.enter;
      const capLabel = beat2 ? openKey : 'Enter ↵';
      const ck = capLabel ? Math.min(M.easeOut(M.span(t, capAt - 120, capAt + 40)), 1 - M.span(t, capAt + 560, capAt + 760)) : 0;
      memo(shown, 'cap', capLabel, (v) => { keyText.textContent = v; });
      keycap.style.opacity = ck.toFixed(3);
      const down = t >= capAt && t < capAt + 130;
      keycap.style.transform = `translate(-50%, ${((1 - ck) * 10).toFixed(2)}px) scale(${down ? 0.92 : 1})`;
      keycap.classList.toggle('is-down', down);

      // The toast, and the new task on Today
      const tk = Math.min(M.easeOut(M.span(t, T.toast, T.toast + 260)), 1 - M.span(t, T.toastEnd, T.toastEnd + 220));
      toast.style.opacity = tk.toFixed(3);
      toast.style.transform = `translateY(${((1 - tk) * 10).toFixed(2)}px)`;
      const rk = t < T.row ? 0 : Math.min(1, M.spring(t - T.row, { stiffness: 190, damping: 17 }));
      newRow.style.height = `${(34 * rk).toFixed(2)}px`;
      newRow.style.opacity = M.span(t, T.row + 80, T.row + 320).toFixed(3);
      newRow.style.setProperty('--glow', (t < T.row ? 0 : 1 - M.span(t, T.row + 500, T.row + 2200)).toFixed(3));
      memo(shown, 'due', t >= T.row ? '5' : '4', (v) => { dueEl.textContent = v; });
      dueEl.style.transform = `scale(${(1 + 0.22 * Math.sin(Math.PI * M.span(t, T.row, T.row + 420))).toFixed(3)})`;
      const lb = measure().list;
      drawSparks(sparks, t, T.row + 120, { x: lb.x + 150, y: lb.y + 17 }, M);

      // The pointer opens Spotlight, then steps aside for the keyboard
      const clicks = openKey ? [T.click1] : [T.click1, T.key2];
      drawCursor(cursorEl, ringEl, cursorAt(t), t, clicks, M.clamp01(t / 300) * (1 - M.span(t, T.end - 500, T.end)));
    }

    function reset() {
      Object.keys(shown).forEach((key) => { delete shown[key]; });
      boxes = null;
    }

    return { duration: T.end, poster: T.typed1 + 1080, frame, reset }; // the full preview, before Enter
  });

  // ================================================================ mcp-connect
  Show.define('mcp-connect', (host, ctx) => {
    const { motion: M } = ctx;
    const esc = ctx.esc || escText;
    const Icons = pkRoot.PolyKitHelpIcons;
    const icon = (name, size) => (Icons ? Icons.svg(name, size) : '');

    const ASK = 'What classes do I have this week?';
    const CHAR = 48;
    const T = {
      link: 500, linked: 1150, type: 1500, click: 2780, sent: 2830, call: 3250, out: 3350, hit: 3850, back: 4300,
      done: 4800, answer: 5100, rows: [5900, 6350, 6800], tip: 7300, source: 8300, end: 10000,
    };
    const INTRO = 'You have 3 classes this week:';
    const TIP = 'The first is Networks on Monday at 09:00, in Room 104.';
    const CLASSES = [
      ['IT7001', 'Networks', 'Mon 09:00'],
      ['IT6024', 'Cloud computing', 'Tue 11:00'],
      ['IT6030', 'Risk management', 'Thu 14:00'],
    ];
    const toolCount = pkRoot.PolyKitMcpCatalog?.MCP_TOOL_COUNT || 6;
    const mcpPort = pkRoot.PolyKitProjectMeta?.DEFAULT_MCP_PORT || 7799;
    const allTools = (pkRoot.PolyKitMcpCatalog?.MCP_TOOLS || []).map((t) => t.name);
    const TOOLS = ['polykit_timetable', 'polykit_notes_read', 'polykit_notes_write', 'polykit_study_decks', 'polykit_dashboard_widgets']
      .filter((name) => !allTools.length || allTools.includes(name));
    const remainingTools = Math.max(0, toolCount - TOOLS.length);

    // The wire between the two windows (stage px), a cubic curve.
    const A = { x: 352, y: 50 };
    const B = { x: 432, y: 118 };
    const C1 = { x: 398, y: 50 };
    const C2 = { x: 386, y: 118 };
    const WIRE = `M ${A.x} ${A.y} C ${C1.x} ${C1.y}, ${C2.x} ${C2.y}, ${B.x} ${B.y}`;
    const wireAt = (u) => {
      const v = 1 - u;
      return {
        x: v * v * v * A.x + 3 * v * v * u * C1.x + 3 * v * u * u * C2.x + u * u * u * B.x,
        y: v * v * v * A.y + 3 * v * v * u * C1.y + 3 * v * u * u * C2.y + u * u * u * B.y,
      };
    };

    host.classList.add('pk-sdp-mcp');
    host.innerHTML = `
      <div class="pk-sdp-bg"></div>
      <svg class="pk-sdp-wire" viewBox="0 0 720 450" aria-hidden="true">
        <path class="pk-sdp-wire-base" d="${WIRE}" />
        <path class="pk-sdp-wire-live" d="${WIRE}" pathLength="100" />
      </svg>
      <span class="pk-sdp-wire-tag">MCP</span>
      <span class="pk-sdp-pulse"></span>
      <div class="pk-sdp-ai">
        <div class="pk-sdp-ai-head">
          <span class="pk-sdp-ai-logo"><i></i><i></i><i></i></span>
          <b>AI assistant</b>
          <span class="pk-sdp-conn"><i></i><span>PolyKit</span><em></em></span>
        </div>
        <div class="pk-sdp-chat">
          <div class="pk-sdp-msg">${esc(ASK)}</div>
          <div class="pk-sdp-call">
            <div class="pk-sdp-call-h">${icon('tools', 13)}<code>polykit_timetable</code><span class="pk-sdp-call-state"></span></div>
            <div class="pk-sdp-call-args"><code>{ "action": "timetable" }</code><span>Read only</span></div>
          </div>
          <div class="pk-sdp-answer">
            <p class="pk-sdp-intro"></p>
            <ul>${CLASSES.map(([c, n, d]) => `<li><em class="pill pill-accent mono">${esc(c)}</em><span>${esc(n)}</span><small>${esc(d)}</small></li>`).join('')}</ul>
            <p class="pk-sdp-tip"></p>
            <div class="pk-sdp-source">${icon('bridge', 12)}<span>From PolyKit · Class timetable</span></div>
          </div>
        </div>
        <div class="pk-sdp-compose"><span class="pk-sdp-typed"></span><i class="pk-sdp-caret"></i><span class="pk-sdp-ph">Ask anything</span><span class="pk-sdp-send">${icon('arrowRight', 14)}</span></div>
      </div>
      <div class="pk-sdp-pk">
        <div class="pk-sdp-pk-head"><img src="${PK_ASSETS}/icon.png" alt="" /><b>AI Integration &amp; MCP</b></div>
        <div class="pk-sdp-pk-row"><span>Local Bridge</span><i class="pk-sdp-switch"></i></div>
        <div class="pk-sdp-pk-row"><span class="pill pill-submitted mono">Running · :${mcpPort}</span></div>
        <div class="pk-sdp-pk-row is-stack"><small>Last client request</small><b class="pk-sdp-last"></b></div>
        <div class="pk-sdp-pk-tools">
          <small>Inspect Tools</small>
          ${TOOLS.map((name, i) => `<div class="pk-sdp-tool${i ? '' : ' is-target'}"><code>${esc(name)}</code></div>`).join('')}
          ${remainingTools ? `<div class="pk-sdp-tool is-more"><span>and ${remainingTools} more</span></div>` : ''}
        </div>
      </div>
      ${'<span class="pk-sdp-spark"></span>'.repeat(SPARKS)}
      <div class="pk-sdp-cursor">${CURSOR}<span class="pk-sdp-ring"></span></div>`;

    const $ = (sel) => host.querySelector(sel);
    const live = $('.pk-sdp-wire-live');
    const tag = $('.pk-sdp-wire-tag');
    const pulse = $('.pk-sdp-pulse');
    const conn = $('.pk-sdp-conn');
    const connText = conn.querySelector('em');
    const me = $('.pk-sdp-msg');
    const call = $('.pk-sdp-call');
    const callState = $('.pk-sdp-call-state');
    const answer = $('.pk-sdp-answer');
    const intro = $('.pk-sdp-intro');
    const rows = [...host.querySelectorAll('.pk-sdp-answer li')];
    const tip = $('.pk-sdp-tip');
    const source = $('.pk-sdp-source');
    const compose = $('.pk-sdp-compose');
    const typed = compose.querySelector('.pk-sdp-typed');
    const send = $('.pk-sdp-send');
    const last = $('.pk-sdp-last');
    const target = $('.pk-sdp-tool.is-target');
    const sparks = [...host.querySelectorAll('.pk-sdp-spark')];
    const cursorEl = $('.pk-sdp-cursor');
    const ringEl = $('.pk-sdp-ring');

    const shown = {};
    let sendBox = null;
    const reveal = (el, t, at, dy) => {
      const u = M.easeOut(M.span(t, at, at + 320));
      el.style.opacity = u.toFixed(3);
      el.style.transform = `translateY(${((1 - u) * dy).toFixed(2)}px)`;
    };

    function cursorAt(t) {
      if (!sendBox) sendBox = boxOf(send, host) || { cx: 330, cy: 400 };
      const start = { x: 250, y: 300 };
      const p = { x: sendBox.cx - 2, y: sendBox.cy - 2 };
      const park = { x: 230, y: 425 };
      if (t < T.click) return M.mixP(start, p, M.easeInOut(M.span(t, T.type + 500, T.click - 60)));
      return M.mixP(p, park, M.easeInOut(M.span(t, T.click + 300, T.click + 1100)));
    }

    function frame(t) {
      // The link: the wire draws from the AI app to PolyKit, and the connector turns green
      live.style.strokeDashoffset = (100 - 100 * M.easeInOut(M.span(t, T.link, T.linked))).toFixed(2);
      tag.style.opacity = M.span(t, T.linked - 150, T.linked + 150).toFixed(3);
      const linked = t >= T.linked;
      memo(shown, 'linked', linked, (v) => {
        conn.classList.toggle('is-on', v);
        connText.textContent = v ? `${toolCount} tools` : 'Connecting…';
        last.textContent = v ? 'Just now' : 'Never';
        last.classList.toggle('is-fresh', v);
      });

      // The question, typed and sent
      const n = t >= T.sent ? 0 : typedCount(t, T.type, ASK.length, CHAR);
      memo(shown, 'typed', ASK.slice(0, n), (v) => { typed.textContent = v; compose.classList.toggle('has-text', Boolean(v)); });
      compose.classList.toggle('is-blink', (t < T.type || t >= T.sent) && Math.floor(t / 530) % 2 === 1);
      send.classList.toggle('is-ready', n > 0);
      const mk = t < T.sent ? 0 : Math.min(1, M.spring(t - T.sent, { stiffness: 220, damping: 16 }));
      me.style.opacity = M.clamp01(mk * 1.4).toFixed(3);
      me.style.transform = `translateY(${((1 - mk) * 14).toFixed(2)}px) scale(${(0.94 + 0.06 * mk).toFixed(4)})`;

      // The tool call: out along the wire, the tool lights up in PolyKit, and the data comes back
      reveal(call, t, T.call, 8);
      const state = t < T.call ? '' : t < T.done ? 'Running…' : 'Done';
      memo(shown, 'state', state, (v) => { callState.textContent = v; call.classList.toggle('is-done', v === 'Done'); });
      call.classList.toggle('is-busy', t >= T.call && t < T.done);
      let p = null;
      if (t >= T.out && t < T.hit) p = wireAt(M.easeInOut(M.span(t, T.out, T.hit)));
      else if (t >= T.back && t < T.done) p = wireAt(1 - M.easeInOut(M.span(t, T.back, T.done)));
      pulse.style.opacity = p ? '1' : '0';
      if (p) pulse.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      pulse.classList.toggle('is-back', t >= T.back);
      target.style.setProperty('--glow', (t < T.hit ? 0 : 1 - M.span(t, T.done + 200, T.done + 1400)).toFixed(3));
      last.style.transform = `scale(${(1 + 0.12 * Math.sin(Math.PI * M.span(t, T.hit, T.hit + 360))).toFixed(3)})`;

      // The answer, streamed in from PolyKit's data
      answer.style.opacity = t >= T.answer ? '1' : '0';
      memo(shown, 'intro', INTRO.slice(0, typedCount(t, T.answer, INTRO.length, 22)), (v) => { intro.textContent = v; });
      rows.forEach((row, i) => reveal(row, t, T.rows[i], 6));
      memo(shown, 'tip', TIP.slice(0, typedCount(t, T.tip, TIP.length, 20)), (v) => { tip.textContent = v; });
      reveal(source, t, T.source, 4);

      drawSparks(sparks, t, T.linked, B, M);
      drawCursor(cursorEl, ringEl, cursorAt(t), t, [T.click], M.span(t, T.type + 400, T.type + 700) * (1 - M.span(t, T.end - 500, T.end)));
    }

    function reset() {
      Object.keys(shown).forEach((key) => { delete shown[key]; });
      sendBox = null;
    }

    return { duration: T.end, poster: 8700, frame, reset };
  });

  // ================================================================ shortcut-rebind
  // Settings → Keyboard Shortcuts (features/settings/shortcuts.js, 64-shortcuts.css, drawn with its own classes):
  // New task is selected, a combination already used by Daily Review is pressed, the conflict is named, and Replace
  // moves the keys over. Keys are the platform's defaults (shared/shortcuts.js), written the way that OS writes them.
  const SK = { click: 950, k1: 1750, k2: 2100, k3: 2500, replace: 4500, end: 7400 };

  Show.define('shortcut-rebind', (host, ctx) => {
    const { motion: M } = ctx;
    const esc = ctx.esc || escText;
    const Sc = pkRoot.PolyKitShortcuts;
    const Platform = pkRoot.PolyKitPlatform;
    const mac = ctx.platform === 'darwin';
    const plat = ctx.platform || (mac ? 'darwin' : 'win32');
    const keyOf = (id, fallback) => {
      const a = Sc?.getAction(id);
      return (a && (mac ? a.defaults.mac : a.defaults.win)) || fallback;
    };
    const fmt = (part) => (Sc ? Sc.format(part, plat) : part);
    const caps = (accel) => String(accel).split('+').filter(Boolean).map((p) => `<kbd class="kbd pk-sc-key">${esc(fmt(p))}</kbd>`).join('');
    const del = Platform?.deleteKeyName ? Platform.deleteKeyName(plat) : 'Backspace';
    const TASK = keyOf('general.newTask', 'Mod+Shift+N');
    const REVIEW = keyOf('study.dailyReview', 'Mod+Shift+D');
    const parts = REVIEW.split('+');
    const RESET = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
    const row = (key, name, desc, accel, extra = '') => `
      <li class="pk-sc-row" data-sk="${key}">
        <div class="pk-sc-text"><div class="pk-sc-name">${name}${extra}</div>${desc ? `<div class="pk-sc-desc">${desc}</div>` : ''}</div>
        <div class="pk-sc-controls"><span class="btn btn-ghost btn-xs pk-sdk-reset">${RESET}</span><span class="pk-sc-binding">${caps(accel)}</span></div>
      </li>`;
    host.classList.add('pk-shortcuts', 'pk-sdk');
    host.innerHTML = `
      <div class="pk-sdk-world">
        <div class="sheet pk-sc-sheet pk-sdk-sheet">
          <div class="pk-sc-head"><div class="pk-sc-intro">
            <h2 class="pk-sc-title">Keyboard Shortcuts</h2>
            <div class="pk-sc-sub">Select a key combination to change it.</div>
          </div><span class="btn btn-ghost btn-sm">×</span></div>
          <div class="input pk-sc-filter pk-sdk-filter">Filter shortcuts by name or key…</div>
          <div class="pk-sdk-list">
            <div class="pk-sdk-sec">Study Hub and Pomodoro</div>
            <ul>
              ${row('review', 'Daily Review', 'Open the Study Hub review queue.', REVIEW)}
            </ul>
            <div class="pk-sdk-sec">General</div>
            <ul>
              ${row('task', 'New task', '', TASK)}
              ${row('sync', 'Sync all', '', keyOf('general.sync', 'Mod+Shift+S'))}
            </ul>
          </div>
          <div class="pk-sc-foot"><div class="pk-sc-foot-left"><span class="btn btn-sm">Reset All to Defaults</span><span class="btn btn-ghost btn-sm">Pause Global</span></div><span class="btn btn-primary btn-sm">Done</span></div>
        </div>
        <div class="pk-sdk-keys">${parts.map((p) => `<kbd class="kbd pk-sdk-cap">${esc(fmt(p))}</kbd>`).join('')}</div>
        ${'<span class="pk-sdp-spark"></span>'.repeat(SPARKS)}
        <div class="pk-sdp-cursor">${CURSOR}<span class="pk-sdp-ring"></span></div>
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sdk-world');
    const rowTask = $('[data-sk="task"]');
    const rowReview = $('[data-sk="review"]');
    const taskBinding = rowTask.querySelector('.pk-sc-binding');
    const reviewBinding = rowReview.querySelector('.pk-sc-binding');
    const taskReset = rowTask.querySelector('.pk-sdk-reset');
    const reviewReset = rowReview.querySelector('.pk-sdk-reset');
    const note = host.ownerDocument.createElement('div');
    note.style.display = 'none';
    rowTask.appendChild(note);
    const keyCaps = [...host.querySelectorAll('.pk-sdk-cap')];
    const sparks = [...host.querySelectorAll('.pk-sdp-spark')];
    const cursorEl = $('.pk-sdp-cursor');
    const ring = $('.pk-sdp-ring');
    const shown = {};

    // What the row and its note show at t, as the real recorder renders them.
    const NOTE_REC = `<span>Esc cancels. ${esc(del)} removes the shortcut.</span><span class="pk-sc-actions"><span class="btn btn-ghost btn-xs">Remove</span><span class="btn btn-ghost btn-xs">Cancel</span></span>`;
    const NOTE_CONFLICT = '<span>Already used by <strong>Daily Review</strong>.</span><span class="pk-sc-actions"><span class="btn btn-primary btn-xs pk-sdk-replace">Replace</span><span class="btn btn-ghost btn-xs">Cancel</span></span>';
    function stateAt(t) {
      if (t < SK.click) return 'idle';
      if (t < SK.k3) return 'rec';
      if (t < SK.replace) return 'conflict';
      return 'done';
    }

    let spots = null;
    function layout() {
      if (spots) return spots;
      spots = {
        task: boxOf(taskBinding, world) || { cx: 560, cy: 250 },
        review: boxOf(reviewBinding, world) || { cx: 560, cy: 140 },
      };
      return spots;
    }

    function frame(t) {
      const st = stateAt(t);
      const held = t < SK.k1 ? 0 : t < SK.k2 ? 1 : t < SK.k3 ? 2 : 3;
      memo(shown, 'state', st, () => {
        rowTask.classList.toggle('is-editing', st === 'rec' || st === 'conflict');
        note.className = st === 'conflict' ? 'pk-sc-note is-conflict' : 'pk-sc-note';
        note.innerHTML = st === 'rec' ? NOTE_REC : st === 'conflict' ? NOTE_CONFLICT : '';
        note.style.display = st === 'rec' || st === 'conflict' ? '' : 'none';
        reviewBinding.innerHTML = st === 'done' ? '<span class="pk-sc-unset">Not set</span>' : caps(REVIEW);
        spots = null;
      });
      memo(shown, 'held', `${st}:${held}`, () => {
        taskBinding.classList.toggle('is-recording', st === 'rec');
        taskBinding.innerHTML = st === 'idle' ? caps(TASK)
          : st === 'rec' ? (held ? caps(parts.slice(0, held).join('+')) : '<span class="pk-sc-prompt">Press keys…</span>')
            : caps(REVIEW);
      });
      const L = layout();
      const replaceBtn = note.querySelector('.pk-sdk-replace');
      const replaceAt = replaceBtn ? boxOf(replaceBtn, world) : null;
      if (replaceAt) spots.replace = replaceAt;
      const rp = spots.replace || { cx: 470, cy: 300 };

      // The row that owns the keys pulses while the conflict is shown.
      const pulse = st === 'conflict' ? 0.5 + 0.5 * Math.sin((t - SK.k3) / 230) : 0;
      rowReview.style.setProperty('--pulse', pulse.toFixed(3));
      rowReview.classList.toggle('is-owner', st === 'conflict');
      note.querySelector('.pk-sdk-replace')?.classList.toggle('is-hot', t >= SK.replace - 350);
      taskBinding.style.setProperty('--glow', (M.span(t, SK.replace + 60, SK.replace + 200) * (1 - M.span(t, SK.replace + 700, SK.replace + 1500))).toFixed(3));
      taskReset.style.opacity = st === 'done' ? M.span(t, SK.replace + 100, SK.replace + 400).toFixed(3) : '0';
      reviewReset.style.opacity = taskReset.style.opacity;
      drawSparks(sparks, t, SK.replace + 80, st === 'done' ? { x: L.task.cx, y: L.task.cy } : null, M);

      // The keys being pressed, shown big at the bottom while they are held.
      keyCaps.forEach((el, i) => {
        const at = [SK.k1, SK.k2, SK.k3][i] ?? SK.k3;
        const k = t < at ? 0 : M.clamp01(M.spring(t - at, { stiffness: 320, damping: 16 }));
        const out = M.span(t, SK.k3 + 700, SK.k3 + 1000);
        el.style.opacity = (k * (1 - out)).toFixed(3);
        el.style.transform = `translateY(${((1 - k) * 10 + (t >= at && t < at + 140 ? 2 : 0)).toFixed(1)}px)`;
      });

      // The pointer: onto New task's keys, away while typing, then onto Replace.
      let p = M.mixP({ x: 640, y: 420 }, { x: L.task.cx, y: L.task.cy }, M.easeInOut(M.span(t, 120, SK.click - 70)));
      if (t >= SK.click + 300) p = M.mixP(p, { x: L.task.cx - 210, y: L.task.cy + 100 }, M.easeInOut(M.span(t, SK.click + 300, SK.k1)));
      if (t >= SK.k3 + 500) p = M.mixP(p, { x: rp.cx, y: rp.cy }, M.easeInOut(M.span(t, SK.k3 + 500, SK.replace - 80)));
      if (t >= SK.replace + 500) p = M.mixP(p, { x: 640, y: 400 }, M.easeInOut(M.span(t, SK.replace + 500, SK.end - 400)));
      drawCursor(cursorEl, ring, p, t, [SK.click, SK.replace], M.clamp01(t / 300) * (1 - M.span(t, SK.end - 500, SK.end)));
    }

    function reset() {
      for (const k of Object.keys(shown)) delete shown[k];
      spots = null;
    }

    return { duration: SK.end, poster: SK.k3 + 450, frame, reset }; // the clash named, the keys still held
  });
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/help/showcase/extra.js */
// More docs demos, for pages whose group file is already full. Built on features/help/showcase/stage.js and drawn
// from the app's own parts; the window, pointer and sparkle styles come from the day demos (69-help-show-day.css).
//   kip-unlock: Kip's card on Today (features/today/widgets/kipCompanion.js). Two rewards fill his XP bar and he
//     reaches level 5 with a party, then the wardrobe (features/today/kipCustomize.js) opens on New, where a present
//     is waiting. One press opens it, and the Round glasses in it are put on him.
//   task-filter: the Tasks page (features/tasks.js renderTasksView, 06-tasks-calendar.css). A task is ticked off and
//     leaves Active, then the due-date filter narrows the list to what is due today and the counter says so.
(function attachHelpShowcase_extra(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  // ---------------------------------------------------------------- shared parts
  const CURSOR = '<div class="pk-sd-cursor"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg><span class="pk-sd-ring"></span></div>';
  const sparks = (n) => Array.from({ length: n }, () => '<span class="pk-sd-spark"></span>').join('');

  /** Where `el` sits on the stage (offsets ignore the player's scale and any transforms). */
  function stagePos(el, world, fallback) {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== world; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return el && el.offsetWidth ? { x: x + el.offsetWidth / 2, y: y + el.offsetHeight / 2, w: el.offsetWidth, h: el.offsetHeight } : fallback;
  }

  /** The pointer: pressed scale and a click ring, both worked out from `t` alone. */
  function drawCursor(el, M, t, p, clicks, end) {
    const pressed = clicks.some((c) => t >= c && t < c + 120);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
    el.style.opacity = String(M.clamp01(t / 300) * (1 - M.span(t, end - 500, end)));
    const ring = el.lastElementChild;
    const c = clicks.find((at) => t >= at && t < at + 380);
    if (c === undefined) ring.style.opacity = '0';
    else {
      const u = (t - c) / 380;
      ring.style.opacity = (0.9 * (1 - u)).toFixed(3);
      ring.style.transform = `scale(${M.lerp(0.3, 1.4, M.easeOut(u)).toFixed(3)})`;
    }
  }

  /** A ring of small sparkles that bursts from (x, y) at `at`. */
  function sparkle(els, M, t, at, x, y, radius) {
    const d = M.span(t, at, at + 760);
    const live = t >= at && d < 1;
    els.forEach((el, i) => {
      if (!live) { el.style.opacity = '0'; return; }
      const a = (i / els.length) * Math.PI * 2 + 0.35;
      const r = radius * M.easeOut(d) * (i % 2 ? 0.78 : 1);
      el.style.opacity = (1 - d).toFixed(3);
      el.style.transform = `translate(${(x + Math.cos(a) * r).toFixed(1)}px, ${(y + Math.sin(a) * r).toFixed(1)}px) scale(${(1 - 0.6 * d).toFixed(3)})`;
    });
  }

  /** Text that only touches the DOM when it changes. */
  function textCache() {
    const shown = new Map();
    return {
      set(el, s) { if (shown.get(el) !== s) { shown.set(el, s); el.textContent = s; } },
      clear() { shown.clear(); },
    };
  }

  // ================================================================ kip-unlock
  // Level 4 runs from 480 to 800 XP and level 5 from 800 to 1,200 (src/shared/kipXp.js).
  const KU = { gain1: 700, gain2: 1800, level: 2350, custom: 5000, sheet: 5150, open: 6700, wear: 8100, end: 10400 };
  const KU_GAINS = [[KU.gain1, 'Task done'], [KU.gain2, 'Pomodoro done']];
  const KU_TABS = [['gift', 'New'], ['colour', 'Colours'], ['hanger', 'Wear'], ['out', 'Channels'], ['window', 'Room'], ['lamp', 'Desk']];

  Show.define('kip-unlock', (host, ctx) => {
    const { motion: M } = ctx;
    const { icon } = pkRoot.PolyKitKipIcons;
    const { Kip, FLOOR: FEET } = pkRoot.PolyKitKipSprite;
    const { KIP } = pkRoot.PolyKitKipRoom;
    const { Bubble } = pkRoot.PolyKitKipBubble;
    const { LEVEL_UNLOCKS } = pkRoot.PolyKitKipData;
    const gift = LEVEL_UNLOCKS.find((u) => u.id === 'glasses');
    host.classList.add('pk-sd', 'pk-sx-ku');
    host.innerHTML = `
      <div class="pk-sd-world">
        <div class="pk-sx-ku-card">
          <canvas class="pk-sx-ku-room"></canvas>
          <div class="pk-sx-ku-level">${icon('hanger')}<span><b>Level 4</b><span class="pk-sx-ku-track"><i></i></span></span></div>
        </div>
        ${KU_GAINS.map(([, why]) => `<div class="pk-sx-ku-gain"><b>+25 XP</b>${why}</div>`).join('')}
        <div class="pk-sx-ku-back"></div>
        <div class="pk-sx-ku-sheet">
          <div class="pk-sx-ku-side">
            <div class="pk-sx-ku-head"><b>Kip</b><span>Level 5 <span class="pk-sx-ku-track"><i></i></span> <small>0 of 400 XP</small></span></div>
            <canvas class="pk-sx-ku-stage"></canvas>
            <div class="pk-sx-ku-plate"><span><b class="pk-sx-ku-title"></b><span class="pk-sx-ku-note"></span></span><span class="pk-sx-ku-wear">Put it on</span></div>
          </div>
          <div class="pk-sx-ku-main">
            <div class="pk-sx-ku-tabs">${KU_TABS.map(([pic, name], i) => `<span class="${i ? '' : 'is-on'}">${icon(pic, i ? 2 : 1)}${name}</span>`).join('')}</div>
            <div class="pk-sx-ku-shelf">
              <h4>New for Kip</h4>
              <div class="pk-sx-ku-tile"><span class="pk-sx-ku-pic"></span><b class="pk-sx-ku-name"></b><small class="pk-sx-ku-tag"></small></div>
            </div>
          </div>
          <div class="pk-sx-ku-sparks">${sparks(10)}</div>
        </div>
        ${CURSOR}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sd-world');
    const card = $('.pk-sx-ku-card');
    const plate = $('.pk-sx-ku-level');
    const level = plate.querySelector('b');
    const fill = plate.querySelector('i');
    const gains = [...host.querySelectorAll('.pk-sx-ku-gain')];
    const back = $('.pk-sx-ku-back');
    const sheet = $('.pk-sx-ku-sheet');
    const tile = $('.pk-sx-ku-tile');
    const pic = $('.pk-sx-ku-pic');
    const wear = $('.pk-sx-ku-wear');
    const sheetSparks = [...host.querySelectorAll('.pk-sx-ku-sparks .pk-sd-spark')];
    const cursorEl = $('.pk-sd-cursor');
    const text = textCache();

    // One Kip, seen on his card and then in the wardrobe.
    const kip = new Kip({ channels: pkRoot.PolyKitKipChannels });
    const things = ['succulent_1', 'kit', 'desk_mat_accent'];
    const middle = KIP.x + 52;
    const onCard = Show.kipRoom($('.pk-sx-ku-room'), { x: middle - 107, y: KIP.y + FEET + 34 - 164, w: 214, h: 164 }, { kip, things });
    const inSheet = Show.kipRoom($('.pk-sx-ku-stage'), { x: middle - 66, y: KIP.y + FEET + 18 - 122, w: 132, h: 122 }, { kip, things });
    const bubble = new Bubble({ host: card });
    let glasses = null;
    let said = '';

    let spots = null;
    function layout() {
      if (spots) return spots;
      const at = (el, fallback) => stagePos(el, world, fallback);
      spots = { custom: at(plate, { x: 220, y: 60 }), tile: at(tile, { x: 400, y: 220 }), wear: at(wear, { x: 270, y: 360 }), pic: stagePos(pic, sheet, { x: 340, y: 160 }) };
      return spots;
    }

    function cursorAt(t, L) {
      const rest = { x: 610, y: 350 };
      if (t < KU.custom + 150) return M.mixP({ x: 650, y: 420 }, L.custom, M.easeInOut(M.span(t, 4000, KU.custom - 70)));
      if (t < KU.open + 150) return M.mixP(L.custom, L.tile, M.easeInOut(M.span(t, KU.sheet + 500, KU.open - 70)));
      if (t < KU.wear + 150) return M.mixP(L.tile, L.wear, M.easeInOut(M.span(t, KU.open + 500, KU.wear - 70)));
      return M.mixP(L.wear, rest, M.easeInOut(M.span(t, KU.wear + 600, KU.end - 500)));
    }

    /** What he says on his card, with the app's own bubble. */
    function speak(words) {
      if (said === words) return;
      said = words;
      if (!words) bubble.hide();
      else bubble.show(kip, { kind: 'shout', text: words, quiet: true, tail: 'down', tailAt: 0.5, scale: 1.5, maxWidth: 260, place(el, w, h) { Object.assign(el.style, { left: `${Math.round(214 - w / 2)}px`, top: `${Math.round(82 - h)}px` }); } });
    }

    let lastT = 0;
    function frame(t, dt, opts = {}) {
      const L = layout();
      const crossed = (at) => !opts.still && lastT < at && t >= at;
      const up = t >= KU.level;
      const open = t >= KU.open;
      const on = t >= KU.wear;

      // The bar: two rewards fill it, it holds full for a moment, then empties into the new level.
      const g1 = M.easeOut(M.span(t, KU.gain1 + 150, KU.gain1 + 650));
      const g2 = M.easeOut(M.span(t, KU.gain2 + 150, KU.gain2 + 550));
      const empty = M.easeInOut(M.span(t, KU.level + 300, KU.level + 700));
      fill.style.width = `${(up ? (1 - empty) * 100 : ((270 + 25 * g1 + 25 * g2) / 320) * 100).toFixed(2)}%`;
      text.set(level, up ? 'Level 5' : 'Level 4');
      plate.classList.toggle('has-new', up);
      plate.classList.toggle('is-hot', t >= KU.custom - 350 && t < KU.custom + 120);

      // Each reward rises as a small chip.
      gains.forEach((el, i) => {
        const at = KU_GAINS[i][0];
        const s = M.clamp01(M.spring(t - at, { stiffness: 240, damping: 14 }));
        el.style.opacity = (t < at ? 0 : Math.min(s, 1 - M.span(t, at + 900, at + 1300))).toFixed(3);
        el.style.transform = `translateY(${(-44 * M.easeOut(M.span(t, at, at + 1300))).toFixed(1)}px) scale(${(0.8 + 0.2 * s).toFixed(3)})`;
      });

      // Kip: a hop and confetti for the level, proud of his glasses.
      if (glasses !== on) {
        glasses = on;
        kip.dress({ accessories: { glasses: on } });
      }
      let face = up && t < KU.level + 2200 ? 'star' : 'calm';
      if (KU_GAINS.some(([at]) => t >= at + 150 && t < at + 700)) face = 'happy';
      if (open) face = on ? 'proud' : 'gasp';
      kip.turn(face);
      if (opts.still) Object.assign(kip, { shown: face, swap: 0 });
      if (crossed(KU.level)) {
        onCard.room.hop = 300;
        for (const x of [-70, 0, 70]) onCard.room.puff(middle + x, KIP.y + 20, 'confetti', 12);
      }
      if (crossed(KU.wear)) inSheet.room.hop = 300;
      if (dt) {
        kip.update(dt);
        onCard.room.step(dt);
        inSheet.room.step(dt);
      }
      speak(up && t < KU.sheet ? 'Level 5! Round glasses! For US!' : '');
      if (t < KU.sheet + 400) onCard.draw();

      // The wardrobe opens on New, with one present in it.
      const m = t < KU.sheet ? 0 : M.spring(t - KU.sheet, { stiffness: 190, damping: 16 });
      back.style.opacity = (0.5 * M.span(t, KU.sheet - 60, KU.sheet + 240)).toFixed(3);
      sheet.style.visibility = t >= KU.sheet ? 'visible' : 'hidden';
      sheet.style.opacity = M.clamp01(m * 1.6).toFixed(3);
      sheet.style.transform = `translateY(${((1 - m) * 24).toFixed(1)}px) scale(${(0.92 + 0.08 * m).toFixed(4)})`;
      if (t >= KU.sheet) inSheet.draw();
      const shows = open ? 'glasses' : 'gift';
      if (pic.dataset.shows !== shows) {
        pic.dataset.shows = shows;
        if (open) pic.replaceChildren(pkRoot.PolyKitKipShelf.picture('accessories', 'glasses', {}));
        else pic.innerHTML = icon('gift', 4);
      }
      const shake = !open && t > KU.sheet + 500 ? Math.round(Math.sin(t / 45) * 5 * Math.max(0, Math.sin(t / 420))) : 0;
      const pop = open ? M.spring(t - KU.open, { stiffness: 260, damping: 13 }) : 1;
      pic.style.transform = `rotate(${shake}deg) scale(${(0.4 + 0.6 * pop).toFixed(3)})`;
      text.set($('.pk-sx-ku-name'), open ? gift.name : 'Open me');
      text.set($('.pk-sx-ku-tag'), open ? (on ? 'On' : 'Yours') : 'Level 5');
      tile.classList.toggle('is-on', on);
      tile.classList.toggle('is-hot', t >= KU.open - 350 && t < KU.open + 120);
      text.set($('.pk-sx-ku-title'), open ? gift.name : 'A present');
      text.set($('.pk-sx-ku-note'), open ? gift.desc : 'Something new came with level 5. Open it.');
      wear.style.visibility = open ? 'visible' : 'hidden';
      text.set(wear, on ? 'Take it off' : 'Put it on');
      wear.classList.toggle('is-hot', t >= KU.wear - 350 && t < KU.wear + 120);
      sparkle(sheetSparks, M, t, KU.open + 60, L.pic.x, L.pic.y, 70);

      drawCursor(cursorEl, M, t, cursorAt(t, L), [KU.custom, KU.open, KU.wear], KU.end);
      lastT = t;
    }

    function reset() {
      text.clear();
      spots = null;
      glasses = null;
      said = null;
      lastT = 0;
      onCard.room.bits = [];
      delete pic.dataset.shows;
    }

    return { duration: KU.end, poster: KU.wear + 900, frame, reset, destroy: () => bubble.clear() }; // the glasses on, the pointer moved off
  });

  // ================================================================ task-filter
  const TK = { tick: 1100, gone: 1500, open: 2900, pick: 4000, end: 6400 };
  const TK_TASKS = [
    { id: 'brief', title: 'Print Sprint 2 brief', code: 'IT6012', prio: 'High', at: '09:00', today: true },
    { id: 'quiz', title: 'Lab 5 quiz', code: 'IT6011', moodle: true, at: '23:59', today: true },
    { id: 'report', title: 'Report draft', code: 'IT7001', day: 3 },
    { id: 'subnet', title: 'Revise subnetting', code: 'IT6013', at: '18:00', today: true },
    { id: 'email', title: 'Email the Sprint 2 team' },
  ];
  const TK_DUE = ['Any Due Date', 'Overdue', 'Due Today', 'Due Within 7 Days', 'No Due Date'];

  Show.define('task-filter', (host, ctx) => {
    const { motion: M } = ctx;
    const pad = (v) => String(v).padStart(2, '0');
    const iso = (offset) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    };
    const row = (task) => `
      <div class="pk-sx-tk-slot" data-tk="${task.id}"><div class="task-row pk-sx-tk-row">
        <div class="pk-sx-tk-main">
          <span class="task-check pk-sx-tk-check"></span>
          <div class="pk-sx-tk-body">
            <div class="task-title">${task.title}</div>
            <div class="pk-sx-tk-tags">
              ${task.moodle ? '<span class="pill pill-upcoming">Moodle</span>' : ''}
              ${task.code ? `<span class="pill pill-neutral mono">${task.code}</span>` : ''}
              ${task.prio ? '<span class="pill pill-urgent">High</span>' : ''}
              ${task.today || task.day ? `<span class="mono pk-sx-tk-due">${iso(task.day || 0)}${task.at ? ` · ${task.at}` : ''}</span>` : ''}
            </div>
          </div>
        </div>
        <div class="pk-sx-tk-acts"><span class="btn btn-ghost btn-xs">Edit</span><span class="btn btn-sm">.ics ↗</span><span class="btn btn-ghost btn-xs">✕</span></div>
      </div></div>`;
    host.classList.add('pk-sd', 'pk-sx-tk');
    host.innerHTML = `
      <div class="pk-sd-world pk-sx-tk-app">
        <div class="pk-sx-tk-head">
          <div><div class="pk-sx-tk-kicker">Personal Planner &amp; Deadlines</div><div class="pk-sx-tk-title">Tasks</div></div>
          <div class="pk-sx-tk-tools">
            <span class="btn btn-primary btn-sm">+ Add Task</span>
            <div class="segmented"><button type="button" class="active" tabindex="-1">Active</button><button type="button" tabindex="-1">Completed</button><button type="button" tabindex="-1">All</button></div>
          </div>
        </div>
        <div class="card pk-sx-tk-card">
          <div class="pk-sx-tk-cardhead"><span>Your Tasks</span><span class="pill pill-neutral mono pk-sx-tk-count">5 active</span></div>
          <div class="tasks-filter-bar pk-sx-tk-filters">
            <div class="input pk-sx-tk-search">Search tasks by title, notes, or course...</div>
            <div class="select pk-sx-tk-select pk-sx-tk-due-sel">Any Due Date</div>
            <div class="select pk-sx-tk-select">All Priorities</div>
            <div class="select pk-sx-tk-select">All Courses</div>
            <span class="btn btn-ghost btn-sm pk-sx-tk-clear">Clear</span>
          </div>
          <div class="pk-sx-tk-list">${TK_TASKS.map(row).join('')}</div>
        </div>
        <div class="pk-sx-tk-menu">${TK_DUE.map((d) => `<div>${d}</div>`).join('')}</div>
        ${CURSOR}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sd-world');
    const slots = Object.fromEntries(TK_TASKS.map((x) => [x.id, host.querySelector(`[data-tk="${x.id}"]`)]));
    const briefRow = slots.brief.firstElementChild;
    const check = briefRow.querySelector('.pk-sx-tk-check');
    const count = $('.pk-sx-tk-count');
    const clear = $('.pk-sx-tk-clear');
    const dueSel = $('.pk-sx-tk-due-sel');
    const menu = $('.pk-sx-tk-menu');
    const options = [...menu.children];
    const cursorEl = $('.pk-sd-cursor');
    const text = textCache();

    let spots = null;
    function layout() {
      if (spots) return spots;
      const sel = stagePos(dueSel, world, { x: 300, y: 150, w: 150, h: 28 });
      spots = {
        check: stagePos(check, world, { x: 60, y: 210 }),
        sel,
        today: { x: sel.x - 10, y: sel.y + sel.h / 2 + 8 + 2.5 * 26 },
        heights: Object.fromEntries(TK_TASKS.map((x) => [x.id, slots[x.id].firstElementChild.offsetHeight + 8])),
      };
      menu.style.left = `${(sel.x - sel.w / 2).toFixed(1)}px`;
      menu.style.top = `${(sel.y + sel.h / 2 + 4).toFixed(1)}px`;
      menu.style.width = `${sel.w.toFixed(1)}px`;
      return spots;
    }

    function cursorAt(t, L) {
      if (t < TK.tick + 150) return M.mixP({ x: 620, y: 420 }, L.check, M.easeInOut(M.span(t, 150, TK.tick - 70)));
      if (t < TK.open + 150) return M.mixP(L.check, L.sel, M.easeInOut(M.span(t, TK.gone + 400, TK.open - 70)));
      if (t < TK.pick + 150) return M.mixP(L.sel, L.today, M.easeInOut(M.span(t, TK.open + 250, TK.pick - 120)));
      return M.mixP(L.today, { x: 470, y: 405 }, M.easeInOut(M.span(t, TK.pick + 500, TK.end - 300)));
    }

    // A row folds away: it fades, then its slot closes so the rows under it slide up.
    function collapse(id, t, at, L) {
      const f = M.span(t, at, at + 180);
      const c = M.easeInOut(M.span(t, at + 120, at + 480));
      const el = slots[id];
      el.style.opacity = (1 - f).toFixed(3);
      el.style.height = `${(L.heights[id] * (1 - c)).toFixed(1)}px`;
      el.firstElementChild.style.transform = `scale(${(1 - 0.03 * f).toFixed(3)})`;
    }

    function frame(t) {
      const L = layout();
      const done = t >= TK.tick;
      check.classList.toggle('is-on', done);
      briefRow.classList.toggle('completed', done);
      check.style.transform = `scale(${(done ? 0.85 + 0.21 * Math.min(1.1, M.spring(t - TK.tick, { stiffness: 320, damping: 12 })) : 1).toFixed(3)})`;
      collapse('brief', t, TK.gone, L);
      const filtered = t >= TK.pick;
      ['report', 'email'].forEach((id, i) => collapse(id, t, TK.pick + 120 + i * 60, L));
      ['quiz', 'subnet'].forEach((id) => { slots[id].style.height = `${L.heights[id]}px`; slots[id].style.opacity = '1'; });
      text.set(count, filtered ? '2 shown · 4 active' : done && t >= TK.gone + 200 ? '4 active' : '5 active');
      count.classList.toggle('is-bump', (t >= TK.gone + 200 && t < TK.gone + 500) || (t >= TK.pick + 100 && t < TK.pick + 400));
      const cl = filtered ? M.clamp01(M.spring(t - TK.pick - 80, { stiffness: 260, damping: 16 })) : 0;
      clear.style.opacity = cl.toFixed(3);
      clear.style.transform = `scale(${(0.7 + 0.3 * cl).toFixed(3)})`;
      text.set(dueSel, filtered ? 'Due Today' : 'Any Due Date');
      dueSel.classList.toggle('is-on', filtered);

      // The due-date menu, as the native list the select opens.
      // It unrolls from the select, fully opaque so no rows show through it, and rolls back up on the pick.
      const open = t >= TK.open && t < TK.pick + 200;
      const mo = open ? M.clamp01(M.spring(t - TK.open, { stiffness: 300, damping: 22 })) : 0;
      const shown = open ? M.easeOut(M.span(t, TK.open, TK.open + 200)) * (1 - M.easeIn(M.span(t, TK.pick + 60, TK.pick + 200))) : 0;
      menu.style.opacity = open ? '1' : '0';
      menu.style.clipPath = shown >= 1 ? 'none' : `inset(0 0 ${((1 - shown) * 100).toFixed(1)}% 0 round 8px)`;
      menu.style.transform = `translateY(${((1 - mo) * -4).toFixed(1)}px)`;
      menu.style.visibility = open ? 'visible' : 'hidden';
      const hover = t < TK.open + 500 ? 0 : Math.min(2, Math.floor(M.span(t, TK.open + 500, TK.pick - 250) * 3));
      options.forEach((el, i) => el.classList.toggle('is-hot', open && i === hover));
      dueSel.classList.toggle('is-open', open);

      drawCursor(cursorEl, M, t, cursorAt(t, L), [TK.tick, TK.open, TK.pick], TK.end);
    }

    function reset() {
      text.clear();
      spots = null;
    }

    return { duration: TK.end, poster: TK.pick + 900, frame, reset };
  });
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/help/sandbox.js */
// Try-it sandboxes for the docs: small live copies of a feature that the reader can touch (flip a card, resize a
// widget, run a short timer). Unlike the demos in showcase/, nothing plays by itself and nothing loops. Each sandbox
// is built from the app's own look, keeps its state to itself and never changes the reader's real data.
//
// A sandbox registers a factory: PolyKitHelpSandbox.define(id, (host, ctx) => ({ destroy() })). `host` is an empty
// element inside the page; the factory fills it and wires its own events, and destroy() removes timers and listeners.
//
// mount() draws a small frame around the sandbox: a "Try it" tag, a hint line and a Reset button. Reset destroys the
// sandbox and builds it again from scratch, so a sandbox needs no reset code of its own. Besides the page's ctx, a
// factory gets:
//   ctx.signal                                 aborted on destroy (pass it to addEventListener)
//   ctx.timeout(fn, ms), ctx.raf(fn), ctx.clear(id)   timers that end with the sandbox
//   ctx.hint(text)                             sets the hint line (plain text)
//   ctx.reducedMotion()                        true when the reader asked for less motion
//   ctx.key(accel)                             an OS-aware key label ('Shift' reads ⇧ on macOS)
(function attachPolyKitHelpSandbox(pkRoot) {
  'use strict';
  const factories = Object.create(null);

  function define(id, factory) {
    factories[id] = factory;
  }
  const has = (id) => Boolean(factories[id]);
  const ids = () => Object.keys(factories);

  const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const HAND = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 11V5.5a1.5 1.5 0 013 0V11M12 10.5V4.5a1.5 1.5 0 013 0v6M15 10.5V7a1.5 1.5 0 013 0v7a7 7 0 01-7 7h-.6a6 6 0 01-4.8-2.4L3.3 15.4a1.6 1.6 0 012.4-2.1L9 16V8.5a1.5 1.5 0 013 0"/></svg>';
  const RESET = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 108-8 8.2 8.2 0 00-6 2.7"/><path d="M4 3.5v4.5h4.5"/></svg>';

  /** The timers and listeners of one sandbox build; end() stops them all. */
  function lifetime() {
    const abort = typeof AbortController === 'function' ? new AbortController() : null;
    const timeouts = new Set();
    const frames = new Set();
    return {
      signal: abort?.signal,
      timeout(fn, ms) {
        const id = setTimeout(() => { timeouts.delete(id); fn(); }, ms);
        timeouts.add(id);
        return id;
      },
      raf(fn) {
        const id = requestAnimationFrame((t) => { frames.delete(id); fn(t); });
        frames.add(id);
        return id;
      },
      clear(id) {
        if (timeouts.delete(id)) clearTimeout(id);
        if (frames.delete(id)) cancelAnimationFrame(id);
      },
      end() {
        abort?.abort();
        timeouts.forEach((id) => clearTimeout(id));
        frames.forEach((id) => cancelAnimationFrame(id));
        timeouts.clear();
        frames.clear();
      },
    };
  }

  /** Fills `host` with sandbox `id`. Returns a controller with destroy() and reset(), or null when the id is unknown. */
  function mount(id, host, ctx = {}) {
    const factory = factories[id];
    if (!factory || !host) return null;
    host.classList.add('pk-try');
    host.innerHTML = `
      <div class="pk-try-bar">
        <span class="pk-try-tag">${HAND}<span>Try it</span></span>
        <span class="pk-try-hint" aria-live="polite"></span>
        <button type="button" class="pk-try-reset" title="Start this example again">${RESET}<span>Reset</span></button>
      </div>
      <div class="pk-try-body"></div>`;
    const body = host.querySelector('.pk-try-body');
    const hintEl = host.querySelector('.pk-try-hint');
    const resetBtn = host.querySelector('.pk-try-reset');
    const Platform = pkRoot.PolyKitPlatform;
    const key = (accel) => (Platform?.formatShortcut ? Platform.formatShortcut(accel, ctx.platform || 'win32') : accel);

    let inst = null;
    let life = null;
    function build() {
      life = lifetime();
      body.innerHTML = '';
      hintEl.textContent = '';
      try {
        inst = factory(body, {
          ...ctx,
          reducedMotion,
          key,
          signal: life.signal,
          timeout: life.timeout,
          raf: life.raf,
          clear: life.clear,
          hint: (text) => { const s = String(text || ''); if (hintEl.textContent !== s) hintEl.textContent = s; },
        }) || {};
      } catch (err) {
        inst = {};
        body.innerHTML = '';
        pkRoot.console?.error?.('[help sandbox]', id, err);
      }
    }
    function teardown() {
      try { inst?.destroy?.(); } catch (_) { /* a sandbox that fails to clean up must not break the page */ }
      life?.end();
      inst = null;
    }
    function reset() {
      teardown();
      build();
      // A short fade tells the reader that it started over.
      host.classList.remove('is-fresh');
      void host.offsetWidth;
      host.classList.add('is-fresh');
    }
    resetBtn.addEventListener('click', reset);
    build();

    return {
      reset,
      destroy() {
        resetBtn.removeEventListener('click', reset);
        teardown();
        host.innerHTML = '';
        host.classList.remove('pk-try', 'is-fresh');
      },
    };
  }

  pkRoot.PolyKitHelpSandbox = { define, has, ids, mount, reducedMotion };
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/help/sandboxes/basics.js */
// Try-it sandboxes for the docs. Registered on PolyKitHelpSandbox (features/help/sandbox.js).
//
// "flip-card" (Daily Review): a flashcard to flip with a click or Space, rated with the four FSRS buttons (or 1 to 4,
//   Enter for the suggested Good). Each rating says when the card would come back, and the next of three sample cards
//   slides in; the queue ends on "All Caught Up". The intervals are fixed, realistic FSRS numbers: the real scheduler
//   runs in the main process, and a sandbox must never touch the reader's decks.
// "bento-play" (Today board): a small customize-mode board of three cards and a two-card shelf, laid out by the real
//   layout model (shared/bentoGrid.js: moveItem, resizeItem, insertItem). Drag a card, drag its corner, pull a card
//   from the shelf or press Add; the outline shows where it lands and the others make room on release, as on Today.
//   The keys are the board's own (bento/editMode.js): arrows move, Shift and arrows resize, Delete removes, Escape
//   undoes.
// "mini-pomodoro" (Pomodoro): the Today card's dial (62-pomodoro-widget.css) running a 10-second focus round, then a
//   5-second break with a small celebration. It pauses by itself while the page is hidden.
//
// Every sandbox keeps its state in its own closure: no prefs, no IPC, no app state.
(function attachHelpSandboxes(pkRoot) {
  'use strict';
  const Box = pkRoot.PolyKitHelpSandbox;
  if (!Box) return;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sparks = (n) => Array.from({ length: n }, (_, i) => `<i style="--a:${Math.round((360 / n) * i + 12)}deg;--d:${i % 2 ? 30 : 42}px" data-k="${i % 3}"></i>`).join('');

  // ================================================================ flip-card
  const FC_CARDS = [
    {
      deck: 'IT6012 · Networks', status: 'Due Review · 4 rev',
      prompt: 'Which OSI layer does a switch work at?',
      answer: 'Layer 2, the data link layer.',
      expl: 'It forwards frames by MAC address. A multilayer switch can also route at layer 3.',
      ivl: ['10m', '1d', '4d', '9d'],
    },
    {
      deck: 'IT6015 · Databases', status: 'Due Review · 2 rev',
      prompt: 'When is a table in third normal form (3NF)?',
      answer: 'It is in 2NF, and no non-key column depends on another non-key column.',
      expl: 'Move those columns into their own table, keyed by the column they depend on.',
      ivl: ['10m', '2d', '6d', '15d'],
    },
    {
      deck: 'IT6013 · Programming', status: 'Due Review · 6 rev',
      prompt: 'What does final do to a Java variable?',
      answer: 'It can be assigned only once.',
      expl: 'A final reference cannot point to another object, but that object can still change.',
      ivl: ['10m', '3d', '11d', '1.2mo'],
    },
  ];
  // A card you missed comes back in the same sitting, with the short steps of relearning.
  const FC_RELEARN = ['10m', '1d', '2d', '4d'];
  const FC_RATINGS = ['Again', 'Hard', 'Good', 'Easy'];
  const UNITS = { m: ['minute', 60e3], d: ['day', 864e5], mo: ['month', 30 * 864e5] };

  function intervalWords(ivl) {
    const [, n, u] = /^([\d.]+)(mo|m|d)$/.exec(ivl) || [null, '1', 'd'];
    const [word, ms] = UNITS[u];
    const num = Number(n);
    const when = new Date(Date.now() + num * ms);
    const day = u === 'm' ? 'later in this session' : when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    return { text: `${n} ${word}${num === 1 ? '' : 's'}`, day, soon: u === 'm' };
  }

  Box.define('flip-card', (host, ctx) => {
    const calm = ctx.reducedMotion();
    host.innerHTML = `
      <div class="pk-tfc">
        <div class="pk-tfc-top">
          <span class="pill pill-neutral mono">Daily Review</span>
          <div class="study-progress-track pk-tfc-track"><div class="study-progress-fill"></div></div>
          <span class="mono pk-tfc-count"></span>
        </div>
        <div class="pk-tfc-stage"></div>
        <div class="study-fsrs-rating-bar pk-tfc-rates" role="group" aria-label="Rate this card">
          ${FC_RATINGS.map((r, i) => `<button type="button" class="study-fsrs-rate-btn${i === 2 ? ' is-suggested' : ''}" data-rating="${i + 1}" tabindex="-1"><b>${r} <span class="mono">[${i + 1}]</span></b><span class="mono pk-tfc-ivl"></span></button>`).join('')}
        </div>
        <div class="pk-tfc-note" aria-live="polite"></div>
        <span class="pk-try-sr" aria-live="polite"></span>
      </div>`;
    const $ = (s) => host.querySelector(s);
    const stage = $('.pk-tfc-stage');
    const rates = $('.pk-tfc-rates');
    const note = $('.pk-tfc-note');
    const fill = $('.study-progress-fill');
    const count = $('.pk-tfc-count');

    const queue = FC_CARDS.map((c) => ({ ...c }));
    const done = [];
    let card = null;
    let el = null;
    let revealed = false;
    let busy = false;

    const total = () => done.length + queue.length + (card ? 1 : 0);
    function progress() {
      fill.style.width = `${Math.round((done.length / Math.max(1, total())) * 100)}%`;
      count.textContent = `${Math.min(done.length + 1, total())} / ${total()}`;
    }

    function cardEl(c) {
      const div = host.ownerDocument.createElement('div');
      div.className = 'study-arena-card pk-tfc-card';
      div.innerHTML = `
        <div class="pk-tfc-row">
          <span class="study-type-badge">Flashcard</span>
          <span class="pill pill-neutral mono">${esc(c.deck)}</span>
          <span class="pill ${c.relearn ? 'pill-warning' : 'pill-neutral'} mono">${esc(c.relearn ? 'Relearning' : c.status)}</span>
        </div>
        <div class="study-prompt-text">${esc(c.prompt)}</div>
        <div class="pk-tfc-flip" role="button" tabindex="0" aria-label="Show the answer">
          <div class="pk-tfc-inner">
            <div class="study-flashcard-box pk-tfc-face is-front">
              <span class="pk-tfc-tap">Click the card or press <kbd class="kbd">Space</kbd> to show the answer</span>
            </div>
            <div class="study-flashcard-box pk-tfc-face is-back" aria-hidden="true">
              <div class="pk-tfc-ans">${esc(c.answer)}</div>
              <div class="pk-tfc-expl">${esc(c.expl)}</div>
            </div>
          </div>
        </div>`;
      return div;
    }

    function setRates(on) {
      rates.classList.toggle('is-on', on);
      const ivl = card?.relearn ? FC_RELEARN : card?.ivl || [];
      rates.querySelectorAll('.study-fsrs-rate-btn').forEach((b, i) => {
        b.tabIndex = on ? 0 : -1;
        b.disabled = !on;
        b.querySelector('.pk-tfc-ivl').textContent = ivl[i] || '';
      });
    }

    function deal(focus) {
      card = queue.shift();
      revealed = false;
      setRates(false);
      progress();
      const old = el;
      el = cardEl(card);
      if (old && !calm) {
        old.classList.add('is-leaving');
        el.classList.add('is-entering');
        ctx.timeout(() => old.remove(), 420);
      } else old?.remove();
      stage.appendChild(el);
      if (!calm) {
        void el.offsetWidth;
        el.classList.remove('is-entering');
      }
      const flip = el.querySelector('.pk-tfc-flip');
      flip.addEventListener('click', reveal, { signal: ctx.signal });
      if (focus) flip.focus({ preventScroll: true });
      host.querySelector('.pk-try-sr').textContent = '';
      ctx.hint('Click the card or press Space');
    }

    function reveal() {
      if (revealed || busy || !el) return;
      revealed = true;
      el.classList.add('is-flipped');
      // The card stops being a button once it is turned, so a screen reader reads the answer inside it, and says it now.
      const flip = el.querySelector('.pk-tfc-flip');
      flip.setAttribute('role', 'group');
      flip.setAttribute('aria-label', 'Answer');
      host.querySelector('.pk-try-sr').textContent = `Answer: ${card.answer} ${card.expl}`;
      el.querySelector('.is-back').removeAttribute('aria-hidden');
      el.querySelector('.is-front').setAttribute('aria-hidden', 'true');
      setRates(true);
      ctx.hint('Rate it: click a button or press 1 to 4');
    }

    function rate(n) {
      if (!revealed || busy) return;
      busy = true;
      const btn = rates.querySelector(`[data-rating="${n}"]`);
      btn.classList.add('is-chosen');
      const ivl = (card.relearn ? FC_RELEARN : card.ivl)[n - 1];
      const words = intervalWords(ivl);
      note.innerHTML = `<span class="pk-tfc-note-tag" data-rating="${n}">${FC_RATINGS[n - 1]}</span> Back in <b>${esc(words.text)}</b>${words.soon ? ', later in this session' : ` (${esc(words.day)})`}.`;
      note.classList.remove('is-on');
      void note.offsetWidth;
      note.classList.add('is-on');
      if (n === 1) queue.push({ ...card, relearn: true }); // slipped back into this sitting
      else done.push({ card, ivl, day: words.day });
      const hadFocus = host.contains(host.ownerDocument.activeElement);
      ctx.timeout(() => {
        btn.classList.remove('is-chosen');
        busy = false;
        if (queue.length) deal(hadFocus);
        else finish(hadFocus);
      }, calm ? 350 : 520);
    }

    function finish(focus) {
      card = null;
      revealed = false;
      setRates(false);
      fill.style.width = '100%';
      count.textContent = `${done.length} / ${done.length}`;
      const old = el;
      el = host.ownerDocument.createElement('div');
      el.className = 'study-arena-card pk-tfc-card pk-tfc-done';
      el.tabIndex = -1;
      el.innerHTML = `
        <div class="pk-try-burst pk-tfc-burst" aria-hidden="true">${sparks(10)}</div>
        <span class="pill pill-submitted mono">Daily Queue Complete</span>
        <h3>All Caught Up for Today!</h3>
        <ul class="pk-tfc-sched">${done.map((d) => `<li><span>${esc(d.card.prompt)}</span><b class="mono">${esc(d.ivl)} · ${esc(d.day)}</b></li>`).join('')}</ul>`;
      if (old && !calm) {
        old.classList.add('is-leaving');
        el.classList.add('is-entering');
        ctx.timeout(() => old.remove(), 420);
      } else old?.remove();
      stage.appendChild(el);
      if (!calm) {
        void el.offsetWidth;
        el.classList.remove('is-entering');
      }
      host.querySelector('.pk-tfc').classList.add('is-done');
      if (focus) el.focus({ preventScroll: true });
      ctx.hint('Done. Reset deals the cards again');
    }

    rates.addEventListener('click', (e) => {
      const b = e.target.closest('.study-fsrs-rate-btn');
      if (b) rate(Number(b.dataset.rating));
    }, { signal: ctx.signal });

    host.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const onButton = e.target.closest('button');
      if ((e.key === ' ' || e.key === 'Enter') && !revealed && card) {
        e.preventDefault();
        e.stopPropagation();
        reveal();
      } else if (revealed && /^[1-4]$/.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        rate(Number(e.key));
      } else if (revealed && e.key === 'Enter' && !onButton) {
        e.preventDefault();
        e.stopPropagation();
        rate(3);
      } else if (revealed && e.key === ' ' && !onButton) {
        e.preventDefault(); // keep the page from scrolling
      }
    }, { signal: ctx.signal });

    deal(false);
    return { destroy() {} };
  });

  // ================================================================ bento-play
  const BR = { cols: 6, row: 30, gap: 10, minRows: 6, maxH: 6, startPx: 4 };
  const BR_WIDGETS = {
    next: { title: 'Up Next', min: { w: 3, h: 2 }, size: { w: 4, h: 2 } },
    study: { title: 'Study Hub', min: { w: 2, h: 3 }, size: { w: 2, h: 4 } },
    tasks: { title: 'Quick Tasks', min: { w: 2, h: 2 }, size: { w: 2, h: 3 } },
    pomodoro: { title: 'Pomodoro', min: { w: 2, h: 3 }, size: { w: 2, h: 3 } },
    sticky: { title: 'Sticky note', min: { w: 1, h: 2 }, size: { w: 2, h: 2 } },
  };
  const BR_START = [
    { i: 'next', widget: 'next', x: 0, y: 0, w: 4, h: 2 },
    { i: 'study', widget: 'study', x: 4, y: 0, w: 2, h: 4 },
    { i: 'tasks', widget: 'tasks', x: 0, y: 2, w: 2, h: 3 },
  ];
  // Shelf previews, drawn like the real dock's (bento/dock.js) on its 96 x 52 canvas.
  const BR_SHAPES = {
    pomodoro: [[30, 6, 36, 14, 1], [16, 26, 64, 4, 0], [16, 26, 30, 4, 1], [22, 36, 24, 9, 1], [50, 36, 24, 9, 0]],
    sticky: [[20, 6, 56, 40, 0], [28, 14, 36, 3, 1], [28, 23, 40, 3, 1], [28, 32, 28, 3, 1]],
    next: [[8, 8, 18, 6, 1], [8, 19, 56, 8, 0], [8, 33, 24, 11, 0], [36, 33, 20, 8, 1]],
    study: [[8, 8, 22, 14, 1], [37, 8, 22, 14, 0], [66, 8, 22, 14, 0], [8, 28, 80, 7, 0], [8, 39, 60, 7, 0]],
    tasks: [10, 23, 36].flatMap((y) => [[8, y, 7, 7, 0], [21, y + 1, 58, 5, 0]]).concat([[9, 11, 5, 5, 1]]),
  };
  const shelfSvg = (key) => `<svg class="pk-dock-preview" viewBox="0 0 96 52" aria-hidden="true">${(BR_SHAPES[key] || []).map(([x, y, w, h, a]) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" class="${a ? 'pk-dock-accent' : 'pk-dock-shape'}"></rect>`).join('')}</svg>`;
  const BR_BODY = {
    next: `<div class="pk-tbr-next"><b>IT6012 Networks Lab</b><span class="pk-tbr-sub">10:00 · Room S20</span><span class="pk-tbr-count mono">42:10</span></div>`,
    study: `${[['IT6012', 82, ''], ['IT6015', 64, ''], ['IT6013', 31, ' is-warn']].map(([c, p, k]) =>
      `<div class="pk-tbr-bar${k}"><span class="mono">${c}</span><i><s style="width:${p}%"></s></i><span class="mono">${p}%</span></div>`).join('')}`,
    tasks: `${[['Lab 4 report', 1], ['Read chapter 7', 0], ['Email my advisor', 0]].map(([t, d]) =>
      `<div class="pk-tbr-task${d ? ' is-done' : ''}"><i></i><span>${t}</span></div>`).join('')}`,
    pomodoro: `<div class="pk-tbr-dial"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16"></circle><circle cx="20" cy="20" r="16" pathLength="100"></circle></svg><span class="mono">25:00</span></div>`,
    sticky: `<div class="pk-tbr-sticky">Bring a USB stick to the lab</div>`,
  };

  Box.define('bento-play', (host, ctx) => {
    const Grid = pkRoot.PolyKitBentoGrid;
    if (!Grid) return {};
    const calm = ctx.reducedMotion();
    const doc = host.ownerDocument;
    host.innerHTML = `
      <div class="pk-tbr${calm ? ' is-calm' : ''}">
        <div class="pk-tbr-board" aria-label="Sample Today board"><div class="pk-tbr-slots" aria-hidden="true"></div></div>
        <div class="pk-dock pk-tbr-dock">
          <div class="pk-dock-head"><span class="pk-dock-title">Widgets</span><span class="pk-dock-hint">Drag a card onto the board, or press Add.</span></div>
          <div class="pk-dock-row pk-tbr-shelf" role="list"></div>
        </div>
        <div class="pk-tbr-keys">No mouse? Press Tab to reach a card, then the arrow keys move it and <kbd class="kbd">${esc(ctx.key('Shift'))}</kbd> with an arrow key resizes it.</div>
      </div>`;
    const root = host.querySelector('.pk-tbr');
    const board = host.querySelector('.pk-tbr-board');
    const slots = host.querySelector('.pk-tbr-slots');
    const shelf = host.querySelector('.pk-tbr-shelf');
    const cells = new Map();
    const shelfCards = new Map();
    let items = BR_START.map((it) => ({ ...it }));
    let landing = null;
    let focusSnapshot = null;
    ctx.hint('Drag a card, or the corner to resize');

    const minOf = (it) => BR_WIDGETS[it.widget].min;
    const rowsFor = (list) => Math.max(BR.minRows, ...list.map((it) => it.y + it.h));
    const place = (node, it) => {
      node.style.setProperty('--x', it.x);
      node.style.setProperty('--y', it.y);
      node.style.setProperty('--w', it.w);
      node.style.setProperty('--h', it.h);
    };

    function setRows(n) {
      board.style.setProperty('--rows', n);
      while (slots.children.length < n * BR.cols) slots.appendChild(doc.createElement('i'));
      while (slots.children.length > n * BR.cols) slots.lastChild.remove();
    }

    function cellFor(it) {
      const spec = BR_WIDGETS[it.widget];
      const cell = doc.createElement('div');
      cell.className = 'pk-tbr-cell pk-tbr-place';
      cell.dataset.i = it.i;
      cell.innerHTML = `
        <div class="card pk-tbr-card">${BR_BODY[it.widget]}</div>
        <div class="pk-bento-edit" tabindex="0" role="group" aria-label="${esc(spec.title)}. Arrow keys move, Shift and arrow keys resize, Delete removes.">
          <span class="pk-bento-edit-title">${esc(spec.title)}</span>
          <span class="pk-bento-edit-actions"><button type="button" class="btn btn-xs pk-bento-remove">Remove</button></span>
          <span class="pk-bento-resize" title="Drag to resize"></span>
        </div>`;
      const overlay = cell.querySelector('.pk-bento-edit');
      overlay.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button')) return;
        overlay.focus({ preventScroll: true });
        e.preventDefault();
        startDrag(e, overlay, cell);
      }, { signal: ctx.signal });
      overlay.addEventListener('click', (e) => { if (e.target.closest('.pk-bento-remove')) remove(it.i, e.detail === 0); }, { signal: ctx.signal });
      overlay.addEventListener('focus', () => { focusSnapshot = { id: it.i, items }; }, { signal: ctx.signal });
      overlay.addEventListener('keydown', (e) => onKey(e, it.i, overlay), { signal: ctx.signal });
      return cell;
    }

    function shelfCardFor(key) {
      const spec = BR_WIDGETS[key];
      const card = doc.createElement('div');
      card.className = 'pk-dock-card pk-tbr-shelfcard';
      card.setAttribute('role', 'listitem');
      card.dataset.key = key;
      card.innerHTML = `${shelfSvg(key)}<div class="pk-dock-name">${esc(spec.title)}</div><div class="pk-dock-actions"><button type="button" class="btn btn-xs" aria-label="Add ${esc(spec.title)}">Add</button></div>`;
      card.querySelector('button').addEventListener('click', (e) => add(key, null, e.detail === 0), { signal: ctx.signal });
      card.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button')) return;
        e.preventDefault();
        startShelfDrag(e, card, key);
      }, { signal: ctx.signal });
      return card;
    }

    /** Draws `next` as the board. `from` (id -> client rect) lets a card glide in from where it was dropped. */
    function sync(next, from = null) {
      items = next;
      setRows(rowsFor(items));
      const present = new Set(items.map((it) => it.i));
      for (const [id, cell] of cells) {
        if (present.has(id)) continue;
        cells.delete(id);
        if (calm) cell.remove();
        else {
          cell.classList.add('is-leaving');
          ctx.timeout(() => cell.remove(), 240);
        }
      }
      for (const it of items) {
        let cell = cells.get(it.i);
        const fresh = !cell;
        if (fresh) {
          cell = cellFor(it);
          cells.set(it.i, cell);
          cell.classList.add('is-instant');
          board.appendChild(cell);
        }
        const before = from?.[it.i];
        if (before && !calm) {
          // Start where the pointer let go, then glide into the slot.
          cell.classList.add('is-instant');
          place(cell, it);
          const now = cell.getBoundingClientRect();
          cell.style.transform = `translate(${before.left - now.left}px, ${before.top - now.top}px) scale(${fresh ? 0.92 : 1})`;
          void cell.offsetWidth;
          cell.classList.remove('is-instant');
          cell.style.transform = '';
        } else {
          place(cell, it);
          if (fresh) {
            void cell.offsetWidth;
            cell.classList.remove('is-instant');
          }
        }
      }
      // The shelf holds every card that is not on the board.
      for (const key of Object.keys(BR_WIDGETS)) {
        const on = present.has(key);
        const card = shelfCards.get(key);
        if (on && card) {
          shelfCards.delete(key);
          card.remove();
        } else if (!on && !card) {
          const fresh = shelfCardFor(key);
          shelfCards.set(key, fresh);
          const order = Object.keys(BR_WIDGETS);
          const after = [...shelf.children].find((c) => order.indexOf(c.dataset.key) > order.indexOf(key));
          shelf.insertBefore(fresh, after || null);
        }
      }
      root.classList.toggle('is-shelf-empty', shelfCards.size === 0);
    }

    function showLanding(it) {
      if (!it) {
        landing?.remove();
        landing = null;
        return;
      }
      const fresh = !landing;
      if (fresh) {
        landing = doc.createElement('div');
        landing.className = 'pk-bento-landing pk-tbr-place pk-tbr-landing is-instant';
        landing.setAttribute('aria-hidden', 'true');
        landing.innerHTML = '<span class="mono"></span>';
        board.appendChild(landing);
      }
      place(landing, it);
      landing.firstChild.textContent = `${it.w} × ${it.h}`;
      setRows(Math.max(rowsFor(items), it.y + it.h));
      if (fresh) {
        void landing.offsetWidth;
        landing.classList.remove('is-instant');
      }
    }

    function pointToCell(x, y) {
      const r = board.getBoundingClientRect();
      const colW = (r.width - BR.gap * (BR.cols - 1)) / BR.cols;
      const col = Math.max(0, Math.min(BR.cols - 1, Math.floor((x - r.left + BR.gap / 2) / (colW + BR.gap))));
      const row = Math.max(0, Math.floor((y - r.top + BR.gap / 2) / (BR.row + BR.gap)));
      return { col, row };
    }
    const overBoard = (x, y) => {
      const r = board.getBoundingClientRect();
      return x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 16 && y <= r.bottom + 12;
    };

    /** Follows one pointer from `down` until release, on `handle` (which holds the capture). */
    function track(handle, down, { start, move, drop, cancel }) {
      const pid = down.pointerId;
      let dragging = false;
      const stop = new AbortController();
      const opts = { signal: stop.signal };
      ctx.signal?.addEventListener('abort', () => stop.abort(), opts);
      const end = () => stop.abort();
      handle.addEventListener('pointermove', (e) => {
        if (e.pointerId !== pid) return;
        if (!dragging) {
          if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < BR.startPx) return;
          dragging = true;
          start();
        }
        move(e.clientX, e.clientY);
      }, opts);
      handle.addEventListener('pointerup', (e) => {
        if (e.pointerId !== pid) return;
        end();
        if (dragging) drop(e.clientX, e.clientY);
        else cancel(false);
      }, opts);
      handle.addEventListener('pointercancel', () => { end(); cancel(dragging); }, opts);
      handle.addEventListener('lostpointercapture', () => { if (!stop.signal.aborted) { end(); cancel(dragging); } }, opts);
      // Switching windows mid-drag drops nothing: the card goes back.
      pkRoot.addEventListener('blur', () => { end(); cancel(dragging); }, opts);
      doc.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        end();
        cancel(dragging);
      }, { signal: stop.signal, capture: true });
      try { handle.setPointerCapture(pid); } catch (_) { /* the pointer is gone; pointerup still ends it */ }
    }

    // Move or resize a card, as on Today: the outline shows where it lands, the rest moves on release.
    function startDrag(e, overlay, cell) {
      const id = cell.dataset.i;
      const start = items;
      const item = start.find((it) => it.i === id);
      if (!item) return;
      const resize = Boolean(e.target.closest('.pk-bento-resize'));
      const at = pointToCell(e.clientX, e.clientY);
      const offset = { x: at.col - item.x, y: at.row - item.y };
      let next = start;
      let target = '';
      track(overlay, e, {
        start: () => {
          cell.classList.add('is-dragging', resize ? 'is-resizing' : 'is-moving');
          ctx.hint(resize ? 'Let go to resize. Escape cancels' : 'Let go to drop it. Escape cancels');
        },
        move(x, y) {
          if (!resize) cell.style.transform = `translate(${x - e.clientX}px, ${y - e.clientY}px)`;
          const to = pointToCell(x, y);
          const key = `${to.col},${to.row}`;
          if (key === target) return;
          target = key;
          next = resize
            ? Grid.resizeItem(start, id, { w: to.col - item.x + 1, h: Math.min(BR.maxH, to.row - item.y + 1) }, BR.cols, minOf(item))
            : Grid.moveItem(start, id, { x: to.col - offset.x, y: Math.max(0, to.row - offset.y) }, BR.cols);
          showLanding(next.find((it) => it.i === id));
        },
        drop() {
          const rect = cell.getBoundingClientRect();
          cell.classList.remove('is-dragging', 'is-moving', 'is-resizing');
          showLanding(null);
          sync(next, resize ? null : { [id]: rect });
          ctx.hint('Drag a card, or the corner to resize');
        },
        cancel() {
          const rect = cell.getBoundingClientRect();
          cell.classList.remove('is-dragging', 'is-moving', 'is-resizing');
          showLanding(null);
          sync(start, resize ? null : { [id]: rect }); // glides back
          ctx.hint('Drag a card, or the corner to resize');
        },
      });
    }

    function landingFor(key, cell) {
      const size = BR_WIDGETS[key].size;
      const it = { i: key, widget: key, w: size.w, h: size.h };
      return Grid.insertItem(items, it, { x: cell.col - Math.floor(it.w / 2), y: cell.row }, BR.cols);
    }

    // Pull a card from the shelf: a label follows the pointer and the outline shows where it lands.
    function startShelfDrag(e, card, key) {
      const ghost = doc.createElement('div');
      ghost.className = 'pk-tbr-ghost';
      ghost.textContent = BR_WIDGETS[key].title;
      let next = null;
      const origin = root.getBoundingClientRect();
      const follow = (x, y) => { ghost.style.transform = `translate(${x - origin.left + 12}px, ${y - origin.top + 12}px)`; };
      const clear = () => {
        card.classList.remove('is-dragging');
        showLanding(null);
      };
      track(card, e, {
        start() {
          card.classList.add('is-dragging');
          follow(e.clientX, e.clientY);
          root.appendChild(ghost);
          ctx.hint('Let go over a free spot. Escape cancels');
        },
        move(x, y) {
          follow(x, y);
          next = overBoard(x, y) ? landingFor(key, pointToCell(x, y)) : null;
          showLanding(next?.find((it) => it.i === key) || null);
        },
        drop() {
          const rect = ghost.getBoundingClientRect();
          ghost.remove();
          clear();
          if (next) sync(next, { [key]: rect });
          ctx.hint('Drag a card, or the corner to resize');
        },
        cancel() {
          ghost.remove();
          clear();
          ctx.hint('Drag a card, or the corner to resize');
        },
      });
    }

    /** Add: the first free space, reading left to right and then down (as Today's Add button). */
    function add(key, at, keyboard) {
      const size = BR_WIDGETS[key].size;
      const bottom = items.reduce((m, it) => Math.max(m, it.y + it.h), 0);
      let spot = { x: 0, y: bottom };
      search: for (let y = 0; y <= bottom; y += 1) {
        for (let x = 0; x + size.w <= BR.cols; x += 1) {
          const cand = { i: key, x, y, w: size.w, h: size.h };
          if (!items.some((it) => Grid.collides(cand, it))) { spot = { x, y }; break search; }
        }
      }
      const from = shelfCards.get(key)?.getBoundingClientRect();
      sync(Grid.insertItem(items, { i: key, widget: key, ...size }, at || spot, BR.cols), from ? { [key]: from } : null);
      if (keyboard) {
        cells.get(key)?.querySelector('.pk-bento-edit')?.focus({ preventScroll: true });
        sayWhere(key);
      }
    }

    function remove(id, keyboard) {
      sync(Grid.compact(items.filter((it) => it.i !== id), BR.cols));
      if (keyboard) {
        shelfCards.get(id)?.querySelector('button')?.focus({ preventScroll: true });
        ctx.hint(`${BR_WIDGETS[id].title} is back on the shelf`);
      }
    }

    /** Says where a card is after a key moved or resized it (the hint line is a polite live region). */
    function sayWhere(id) {
      const it = items.find((x) => x.i === id);
      if (it) ctx.hint(`${BR_WIDGETS[it.widget].title}: column ${it.x + 1}, row ${it.y + 1}, ${it.w} × ${it.h}`);
    }

    // The board's own keys (bento/editMode.js).
    function onKey(e, id, overlay) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (focusSnapshot?.id === id) sync(focusSnapshot.items);
        overlay.blur();
        return;
      }
      if (e.target !== overlay) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        remove(id, true);
        return;
      }
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      const item = items.find((it) => it.i === id);
      if (!item) return;
      let next;
      if (e.shiftKey) {
        next = Grid.resizeItem(items, id, { w: item.w + step[0], h: Math.min(BR.maxH, item.h + step[1]) }, BR.cols, minOf(item));
      } else if (step[1]) {
        // Up and down hop past the neighbour, or compaction would undo a one-row step.
        const column = items.filter((it) => it.i !== id && it.x < item.x + item.w && it.x + it.w > item.x);
        const target = step[1] < 0
          ? column.filter((it) => it.y < item.y).sort((a, b) => b.y - a.y)[0]
          : column.filter((it) => it.y > item.y).sort((a, b) => a.y - b.y)[0];
        if (!target) return;
        next = Grid.moveItem(items, id, { y: step[1] < 0 ? target.y : target.y + target.h - item.h + 1 }, BR.cols);
      } else {
        next = Grid.moveItem(items, id, { x: item.x + step[0] }, BR.cols);
      }
      sync(next);
      sayWhere(id);
    }

    sync(Grid.compact(items, BR.cols));
    return { destroy() { showLanding(null); } };
  });

  // ================================================================ mini-pomodoro
  const MP = { focus: 10, rest: 5, rounds: 4 };

  Box.define('mini-pomodoro', (host, ctx) => {
    const calm = ctx.reducedMotion();
    const doc = host.ownerDocument;
    host.innerHTML = `
      <div class="pk-tmp">
        <div class="pk-tmp-cell">
          <div class="card pk-pomo" data-phase="focus" data-run="idle">
            <div class="pk-pomo-head"><span class="pk-pomo-phase">Focus</span><span class="pk-pomo-cycle" role="img"></span></div>
            <div class="pk-pomo-dial">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle class="pk-pomo-ticks" cx="60" cy="60" r="56" pathLength="60"></circle>
                <circle class="pk-pomo-ticks is-major" cx="60" cy="60" r="55" pathLength="12"></circle>
                <circle class="pk-pomo-track" cx="60" cy="60" r="46"></circle>
                <circle class="pk-pomo-fill" cx="60" cy="60" r="46" pathLength="100"></circle>
              </svg>
              <div class="pk-pomo-time mono" role="timer" aria-live="off"></div>
              <div class="pk-try-burst pk-tmp-burst" aria-hidden="true">${sparks(12)}</div>
            </div>
            <div class="pk-pomo-slot"><div class="pk-pomo-label"></div></div>
            <div class="pk-pomo-actions">
              <button type="button" class="btn btn-primary btn-sm" data-pomo="main">Start</button>
              <button type="button" class="btn btn-ghost btn-sm" data-pomo="reset">Reset</button>
            </div>
            <div class="pk-pomo-foot"><span class="pk-pomo-done"></span><span class="pk-tmp-note">A 10-second round, just to try</span></div>
          </div>
        </div>
      </div>`;
    const $ = (s) => host.querySelector(s);
    const card = $('.pk-pomo');
    const timeEl = $('.pk-pomo-time');
    const fillEl = $('.pk-pomo-fill');
    const label = $('.pk-pomo-label');
    const main = $('[data-pomo="main"]');
    const resetBtn = $('[data-pomo="reset"]');
    const note = $('.pk-tmp-note');
    const cycle = $('.pk-pomo-cycle');
    for (let i = 0; i < MP.rounds; i++) cycle.appendChild(doc.createElement('i'));

    // phase: focus | short_break; run: idle | running | paused. Like the real timer, it counts to a fixed end time.
    const s = { phase: 'focus', run: 'idle', round: 1, done: 0, endAt: 0, left: MP.focus * 1000, why: '' };
    let frame = 0;
    const total = () => (s.phase === 'focus' ? MP.focus : MP.rest) * 1000;
    const clock = (ms) => `00:${String(Math.ceil(ms / 1000)).padStart(2, '0')}`;

    function render() {
      card.dataset.phase = s.phase;
      card.dataset.run = s.run;
      $('.pk-pomo-phase').textContent = s.phase === 'focus' ? 'Focus' : 'Short break';
      const done = Math.min(MP.rounds, s.phase === 'focus' ? s.round - 1 : s.round);
      [...cycle.children].forEach((pip, i) => { pip.className = i < done ? 'is-done' : s.phase === 'focus' && i === done ? 'is-current' : ''; });
      cycle.setAttribute('aria-label', `Round ${s.round} of ${MP.rounds}`);
      const left = s.run === 'running' ? Math.max(0, s.endAt - performance.now()) : s.left;
      const t = clock(left);
      if (timeEl.textContent !== t) timeEl.textContent = t;
      fillEl.style.strokeDashoffset = String(Math.max(0, Math.min(100, (left / total()) * 100)));
      label.textContent = s.run === 'running' ? (s.phase === 'focus' ? 'IT6012 Revision' : 'Round done. Nice focus!') : s.run === 'paused' ? (s.why || 'Paused') : s.phase === 'focus' && s.done ? 'Ready for round 2' : 'Ready when you are';
      note.textContent = s.phase === 'short_break' ? 'A real round earns Kip 25 XP' : 'A 10-second round, just to try';
      main.textContent = s.run === 'running' ? 'Pause' : s.run === 'paused' ? 'Resume' : s.phase === 'focus' ? 'Start Focus' : 'Start Break';
      resetBtn.disabled = s.run === 'idle' && s.left === total() && !s.done && s.phase === 'focus';
      $('.pk-pomo-done').textContent = `${s.done} done`;
    }

    function tick() {
      frame = 0;
      if (s.run !== 'running') return;
      // Hidden with the Help view (or the page): hold the clock where it is.
      if (!host.isConnected || !host.offsetParent) return pause('Paused while you were away');
      if (performance.now() >= s.endAt) {
        s.left = 0;
        render();
        return phaseEnd();
      }
      render();
      frame = ctx.raf(tick);
    }

    function run() {
      s.run = 'running';
      s.why = '';
      s.endAt = performance.now() + s.left;
      render();
      if (!frame) frame = ctx.raf(tick);
    }
    function pause(why = '') {
      if (s.run !== 'running') return;
      s.left = Math.max(0, s.endAt - performance.now());
      s.run = 'paused';
      s.why = why;
      if (frame) ctx.clear(frame);
      frame = 0;
      render();
    }

    // The payoff: the dial glows, the time pops and a few sparks fly. Less motion keeps only the words.
    function celebrate() {
      if (calm) return;
      card.classList.remove('is-cheer');
      void card.offsetWidth;
      card.classList.add('is-cheer');
      ctx.timeout(() => card.classList.remove('is-cheer'), 1400);
    }

    function phaseEnd() {
      if (s.phase === 'focus') {
        s.done += 1;
        s.phase = 'short_break';
        s.left = MP.rest * 1000;
        celebrate();
        ctx.hint('The break starts by itself, like Auto-start Break');
        run(); // Auto-start Break is on by default
      } else {
        s.round = Math.min(MP.rounds, s.round + 1);
        s.phase = 'focus';
        s.run = 'idle';
        s.left = MP.focus * 1000;
        ctx.hint('Break over. Start the next round when you are ready');
        render();
      }
    }

    function reset() {
      if (frame) ctx.clear(frame);
      frame = 0;
      Object.assign(s, { phase: 'focus', run: 'idle', round: 1, done: 0, left: MP.focus * 1000, why: '' });
      card.classList.remove('is-cheer');
      ctx.hint('Press Start Focus. It takes 10 seconds');
      render();
    }

    main.addEventListener('click', () => {
      if (s.run === 'running') pause();
      else {
        if (s.run === 'idle' && s.phase === 'focus') ctx.hint('Focusing. Pause any time');
        run();
      }
    }, { signal: ctx.signal });
    resetBtn.addEventListener('click', reset, { signal: ctx.signal });
    doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') pause('Paused while you were away'); }, { signal: ctx.signal });

    reset();
    return { destroy() { if (frame) ctx.clear(frame); frame = 0; } };
  });
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/features/spotlight/view.js */
// What Spotlight draws: its result rows and filter menu. The app's sheet and desktop Kip's Spotlight window both
// call this, so the two cannot drift apart. Every value is escaped here.
(function (root) {
  'use strict';

  function highlightSnippet(esc, text, terms = []) {
    const clean = String(text || '').trim();
    if (!clean) return '';
    const escaped = esc(clean);
    const validTerms = (Array.isArray(terms) ? terms : [])
      .map((t) => String(t || '').trim())
      .filter((t) => t.length >= 2)
      .sort((a, b) => b.length - a.length);
    if (!validTerms.length) return escaped;
    const pattern = validTerms.map((t) => esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    if (!pattern) return escaped;
    return escaped.replace(new RegExp(`(${pattern})`, 'gi'), '<mark class="spotlight-mark">$1</mark>');
  }

  function resultsHtml({ items, activeIdx, emptyMessage, esc }) {
    if (!items.length) {
      return `<div style="padding:18px; text-align:center; color:var(--text-tertiary); font-size:12.5px;">${esc(emptyMessage)}</div>`;
    }
    return items
      .map((it, i) => {
        const activeCls = i === activeIdx ? 'spotlight-active selected' : '';
        if (it.kind === 'cmd-preview') {
          return `
            <div class="master-item spotlight-item is-cmd-preview ${activeCls}" data-sp-idx="${i}">
              <div class="spotlight-cmd-head">
                <div class="wrap-flex" style="gap:6px; align-items:center;">
                  <span class="pill ${esc(it.badgeClass || 'pill-accent')} mono">${esc(it.badge || 'Action')}</span>
                  ${it.subBadge ? `<span class="pill pill-neutral mono">${esc(it.subBadge)}</span>` : ''}
                </div>
                <div class="wrap-flex">
                  <span class="spotlight-cmd-hint mono">${esc(it.enterHint || 'Press Enter')}</span>
                  ${it.edit ? `<button type="button" class="btn btn-sm" data-sp-edit>Edit <kbd class="kbd">${esc(root.PolyKitPlatform.formatShortcut('Mod+E'))}</kbd></button>` : ''}
                </div>
              </div>
              <div class="spotlight-cmd-title">${esc(it.title || it.label)}</div>
              ${Array.isArray(it.chips) && it.chips.length ? `
                <div class="spotlight-cmd-chips">
                  ${it.chips.map((c) => `<span class="pill ${esc(c.cls || 'pill-neutral')} mono">${esc(c.text)}</span>`).join('')}
                </div>
              ` : ''}
              ${it.footer ? `<div style="font-size:11.5px; color:var(--text-secondary);">${esc(it.footer)}</div>` : ''}
            </div>
          `;
        }
        if (it.kind === 'vault-hit') {
          const loc = [it.courseShortname, it.locationLabel].filter(Boolean).join(' · ');
          const metaBits = [it.moduleName, it.matchCount > 1 ? `${it.matchCount} matches` : '1 match'].filter(Boolean);
          const snippetHtml = it.snippet ? highlightSnippet(esc, it.snippet, it.matchedTerms) : '';
          return `
            <div class="master-item spotlight-item is-vault-hit ${activeCls}" data-sp-idx="${i}">
              <div class="spotlight-hit-head">
                <span class="spotlight-hit-ext">${esc(it.ext || 'FILE')}</span>
                <span class="spotlight-hit-file">${esc(it.filename || it.label)}</span>
                ${loc ? `<span class="spotlight-hit-loc">${esc(loc)}</span>` : ''}
              </div>
              ${snippetHtml ? `<div class="spotlight-hit-snippet">${snippetHtml}</div>` : ''}
              <div class="spotlight-hit-meta">${esc(metaBits.join(' · '))}</div>
            </div>
          `;
        }
        const showSub = it.sub && (!it.badge || String(it.sub).toLowerCase() !== String(it.badge).toLowerCase());
        return `
          <div class="master-item spotlight-item spotlight-item-std ${activeCls}" data-sp-idx="${i}">
            <span class="spotlight-item-main">${it.badge ? `<span class="spotlight-badge">${esc(it.badge)}</span>` : ''}${esc(it.label)}</span>
            ${showSub ? `<span class="spotlight-item-sub">${esc(it.sub)}</span>` : ''}
          </div>
        `;
      })
      .join('');
  }

  function filterMenuHtml(defs, esc) {
    return defs
      .map((grp) => `
        <div>
          <div class="spotlight-filter-group-title">${esc(grp.section)}</div>
          <div class="spotlight-filter-list">
            ${grp.items.map((it) => `
              <button type="button" class="spotlight-filter-opt" data-sp-filter="${esc(it.token)}" role="menuitem">
                <span class="spotlight-filter-tok">${esc(it.label)}</span>
                <span class="spotlight-filter-copy">
                  <span class="spotlight-filter-title">${esc(it.title)}</span>
                  <span class="spotlight-filter-desc">${esc(it.desc)}</span>
                </span>
              </button>
            `).join('')}
          </div>
        </div>
      `)
      .join('');
  }

  const RESIZE = { duration: 170, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' };

  /**
   * Draws the rows and glides the list to its new height. While a search is `pending` the height is held, so
   * the list only resizes once results have settled.
   */
  function applyResults(box, html, pending) {
    const from = box.firstElementChild ? box.offsetHeight : 0;
    box.getAnimations?.().forEach((a) => a.cancel());
    box.style.height = '';
    box.innerHTML = html;
    if (!from) return;
    if (pending) {
      box.style.height = `${from}px`;
      return;
    }
    const to = box.offsetHeight;
    if (!to || to === from || root.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    box.animate?.([{ height: `${from}px` }, { height: `${to}px` }], RESIZE);
  }

  root.PolyKitSpotlightView = { resultsHtml, filterMenuHtml, highlightSnippet, applyResults };
})(typeof window !== 'undefined' ? window : globalThis);
