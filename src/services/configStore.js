const fs = require('fs');
const os = require('os');
const path = require('path');

const { sanitizeOverrides } = require('../shared/shortcuts');
const { DEFAULT_MCP_PORT } = require('../shared/projectMeta');
const { writeJsonAtomic } = require('./storage/atomicJson');
const { withLock } = require('./storage/revisionedFile');
const { normalizeAddonCategories } = require('./addonNotifyCategories');

// No campus is assumed: the user enters their Moodle site's address when they sign in.
const DEFAULT_MOODLE_URL = '';
const ADDON_ID_RE = /^[a-z][a-z0-9-]{1,39}$/;
const MAX_ADDON_CONFIG_BYTES = 256 * 1024;
const DEFAULT_THRESHOLDS = [48, 24, 6, 2];
// Matches PolyKitAlarmSynth.IDS in the renderer (a unit test keeps them together).
const POMODORO_SOUNDS = ['marimba', 'crystal', 'rhodes', 'chime', 'gong', 'bowl', 'none'];
const DEFAULT_POMODORO = {
  focus_minutes: 25,
  short_break_minutes: 5,
  long_break_minutes: 15,
  cycles_before_long_break: 4,
  alert_sound: 'marimba',
  alert_volume: 80,
  desktop_notification: true,
  auto_start_break: true,
  auto_start_focus: false,
};

function getUserDataDir(env = process.env, platform = process.platform, homedir = os.homedir()) {
  const dataDir = env && typeof env.POLYKIT_DATA_DIR === 'string' ? env.POLYKIT_DATA_DIR.trim() : '';
  if (dataDir) {
    return path.resolve(dataDir);
  }

  const cfgPath = env && typeof env.POLYKIT_CONFIG_PATH === 'string' ? env.POLYKIT_CONFIG_PATH.trim() : '';
  if (cfgPath) {
    return path.dirname(path.resolve(cfgPath));
  }

  if (platform === 'win32') {
    const appData = (env && env.APPDATA && env.APPDATA.trim()) || path.join(homedir, 'AppData', 'Roaming');
    return path.join(appData, 'PolyKit');
  }

  if (platform === 'darwin') {
    return path.join(homedir, 'Library', 'Application Support', 'PolyKit');
  }

  const xdgConfig = (env && env.XDG_CONFIG_HOME && env.XDG_CONFIG_HOME.trim()) || path.join(homedir, '.config');
  return path.join(xdgConfig, 'PolyKit');
}

function getConfigPath(env = process.env, platform = process.platform, homedir = os.homedir()) {
  const cfgPath = env && typeof env.POLYKIT_CONFIG_PATH === 'string' ? env.POLYKIT_CONFIG_PATH.trim() : '';
  if (cfgPath) {
    return path.resolve(cfgPath);
  }
  return path.join(getUserDataDir(env, platform, homedir), 'config.json');
}

function getNotifiedPath(env = process.env, platform = process.platform, homedir = os.homedir()) {
  return path.join(getUserDataDir(env, platform, homedir), 'notified.json');
}

function getDefaultDownloadsDir(env = process.env, platform = process.platform, homedir = os.homedir()) {
  return path.join(getUserDataDir(env, platform, homedir), 'downloads');
}

function normalizeThresholds(list) {
  if (!Array.isArray(list)) return [...DEFAULT_THRESHOLDS];
  const seen = new Set();
  const valid = [];
  for (const item of list) {
    const n = Number(item);
    if (Number.isFinite(n) && n > 0 && !seen.has(n)) {
      seen.add(n);
      valid.push(n);
    }
  }
  if (!valid.length) return [...DEFAULT_THRESHOLDS];
  return valid.sort((a, b) => a - b);
}

function getDefaultConfig() {
  return {
    theme: 'system',
    autostart: true,
    close_to_tray: true,
    auto_update: true,
    pdf_credit: true,
    // Which page opens first ('' is Today, 'last' the one left open), and whether a login start stays out of sight.
    start_view: '',
    start_hidden: false,
    moodle: {
      base_url: DEFAULT_MOODLE_URL,
      token: '',
      user_info: null,
    },
    // Each installed addon keeps its own settings here, under its id (see src/main/addonHost.js).
    addons: {},
    notifier: {
      enabled: true,
      interval_minutes: 45,
      thresholds_hours: [...DEFAULT_THRESHOLDS],
      class_lead_minutes: 15,
      task_lead_hours: 24,
      categories: {
        tasks: true,
        classes: true,
        assignments: false,
        quizzes: false,
      },
      addon_categories: {},
    },
    topbar: {
      enabled: true,
      show_next_event: true,
    },
    mcp: {
      enabled: true,
      port: DEFAULT_MCP_PORT,
      token: '',
      turbo_mode: false,
    },
    study: {
      fsrs: {
        request_retention: 0.9,
        maximum_interval: 36500,
        enable_fuzz: true,
        enable_short_term: true,
        w: [],
      },
      daily_new_limit: 20,
      daily_review_limit: 200,
      default_scope: 'all',
      default_course: '',
      default_deck_ids: [],
      default_mode: 'practice',
      default_queue: 'due',
      quiz_import_mode: 'existing_or_new',
      quiz_import_dedupe: true,
    },
    offline_vault: {
      custom_dir: '',
    },
    dashboard: {
      iframe_origins: [],
    },
    pomodoro: { ...DEFAULT_POMODORO },
    userShortcuts: {},
  };
}

// A page id (built in or from an addon), 'last', or '' for Today.
function normalizeStartView(raw) {
  return typeof raw === 'string' && /^[a-zA-Z0-9:_-]{1,64}$/.test(raw) ? raw : '';
}

// Web origins the user allowed as Today widgets (only ever added through the native confirmation).
function normalizeDashboardConfig(raw) {
  const origins = Array.isArray(raw?.iframe_origins) ? raw.iframe_origins : [];
  const clean = origins.filter((o) => typeof o === 'string' && /^https:\/\/[^/\s]+$/.test(o));
  return { iframe_origins: [...new Set(clean)].slice(0, 50) };
}

function normalizeNotifierConfig(rawNotifier = {}, fallbackNotifier = null) {
  const base = fallbackNotifier || {
    enabled: true,
    interval_minutes: 45,
    thresholds_hours: [...DEFAULT_THRESHOLDS],
    class_lead_minutes: 15,
    task_lead_hours: 24,
    categories: {
      tasks: true,
      classes: true,
      assignments: false,
      quizzes: false,
    },
    addon_categories: {},
  };
  const src = rawNotifier && typeof rawNotifier === 'object' ? rawNotifier : {};
  const intervalRaw = Number(src.interval_minutes);
  const classLeadRaw = Number(src.class_lead_minutes);
  const taskLeadRaw = Number(src.task_lead_hours);
  const rawCats = src.categories && typeof src.categories === 'object' ? src.categories : {};
  const baseCats = base.categories || {};
  return {
    enabled: src.enabled !== undefined ? Boolean(src.enabled) : Boolean(base.enabled),
    interval_minutes: Number.isFinite(intervalRaw) ? Math.max(15, intervalRaw) : base.interval_minutes,
    thresholds_hours:
      src.thresholds_hours !== undefined
        ? normalizeThresholds(src.thresholds_hours)
        : [...(Array.isArray(base.thresholds_hours) && base.thresholds_hours.length ? base.thresholds_hours : DEFAULT_THRESHOLDS)],
    class_lead_minutes: Number.isFinite(classLeadRaw)
      ? Math.max(5, Math.min(60, Math.round(classLeadRaw)))
      : (base.class_lead_minutes || 15),
    task_lead_hours: Number.isFinite(taskLeadRaw)
      ? Math.max(1, Math.min(168, Math.round(taskLeadRaw)))
      : (base.task_lead_hours || 24),
    categories: {
      tasks: rawCats.tasks !== undefined ? Boolean(rawCats.tasks) : (baseCats.tasks !== false),
      classes: rawCats.classes !== undefined ? Boolean(rawCats.classes) : (baseCats.classes !== false),
      assignments: rawCats.assignments !== undefined ? Boolean(rawCats.assignments) : Boolean(baseCats.assignments),
      quizzes: rawCats.quizzes !== undefined ? Boolean(rawCats.quizzes) : Boolean(baseCats.quizzes),
    },
    addon_categories: normalizeAddonCategories(src.addon_categories !== undefined ? src.addon_categories : base.addon_categories),
  };
}

function normalizeStudyConfig(rawStudy = {}, fallbackStudy = null) {
  const base = fallbackStudy || {
    fsrs: {
      request_retention: 0.9,
      maximum_interval: 36500,
      enable_fuzz: true,
      enable_short_term: true,
      w: [],
    },
    daily_new_limit: 20,
    daily_review_limit: 200,
    default_scope: 'all',
    default_course: '',
    default_deck_ids: [],
    default_mode: 'practice',
    default_queue: 'due',
    quiz_import_mode: 'existing_or_new',
    quiz_import_dedupe: true,
  };
  const src = rawStudy && typeof rawStudy === 'object' ? rawStudy : {};
  const rawFsrs = src.fsrs && typeof src.fsrs === 'object' ? src.fsrs : {};
  const ret = Number(rawFsrs.request_retention);
  const maxInt = Number(rawFsrs.maximum_interval);
  const validWeightLen = (arr) => arr.length === 17 || arr.length === 19 || arr.length === 21;
  const rawWeights = Array.isArray(rawFsrs.w)
    ? rawFsrs.w.map((v) => Number(v)).filter((v) => Number.isFinite(v))
    : Array.isArray(base.fsrs?.w)
      ? base.fsrs.w.map((v) => Number(v)).filter((v) => Number.isFinite(v))
      : [];

  const newLim = Number(src.daily_new_limit);
  const revLim = Number(src.daily_review_limit);
  const validScopes = new Set(['all', 'course', 'decks']);
  const validModes = new Set(['fsrs', 'practice', 'exam']);
  const validQueues = new Set(['due', 'all']);
  const validImportModes = new Set(['existing', 'new', 'existing_or_new']);
  const rawDeckIds = Array.isArray(src.default_deck_ids)
    ? src.default_deck_ids
    : Array.isArray(base.default_deck_ids)
      ? base.default_deck_ids
      : [];
  const defaultDeckIds = [...new Set(rawDeckIds.map((id) => String(id || '').trim()).filter(Boolean))];

  return {
    fsrs: {
      request_retention: Number.isFinite(ret) ? Math.min(0.99, Math.max(0.7, ret)) : base.fsrs.request_retention,
      maximum_interval: Number.isFinite(maxInt)
        ? Math.min(36500, Math.max(1, Math.round(maxInt)))
        : base.fsrs.maximum_interval,
      enable_fuzz: rawFsrs.enable_fuzz !== undefined ? Boolean(rawFsrs.enable_fuzz) : base.fsrs.enable_fuzz,
      enable_short_term:
        rawFsrs.enable_short_term !== undefined ? Boolean(rawFsrs.enable_short_term) : base.fsrs.enable_short_term,
      w: validWeightLen(rawWeights) ? rawWeights : [],
    },
    daily_new_limit: Number.isFinite(newLim)
      ? Math.min(500, Math.max(0, Math.round(newLim)))
      : base.daily_new_limit,
    daily_review_limit: Number.isFinite(revLim)
      ? Math.min(2000, Math.max(1, Math.round(revLim)))
      : base.daily_review_limit,
    default_scope: validScopes.has(src.default_scope) ? src.default_scope : base.default_scope,
    default_course:
      src.default_course !== undefined ? String(src.default_course || '').trim().toUpperCase() : base.default_course,
    default_deck_ids: defaultDeckIds,
    default_mode: validModes.has(src.default_mode) ? src.default_mode : base.default_mode,
    default_queue: validQueues.has(src.default_queue) ? src.default_queue : (base.default_queue || 'due'),
    quiz_import_mode: validImportModes.has(src.quiz_import_mode) ? src.quiz_import_mode : base.quiz_import_mode,
    quiz_import_dedupe:
      src.quiz_import_dedupe !== undefined ? Boolean(src.quiz_import_dedupe) : base.quiz_import_dedupe,
  };
}

function normalizeOfflineVaultConfig(rawVault = {}, fallbackVault = null) {
  const base = fallbackVault || { custom_dir: '' };
  const src = rawVault && typeof rawVault === 'object' ? rawVault : {};
  let customDir = base.custom_dir || '';
  if (src.custom_dir !== undefined) {
    const trimmed = String(src.custom_dir || '').trim();
    customDir = trimmed ? path.resolve(trimmed) : '';
  }
  return { custom_dir: customDir };
}

function normalizePomodoroConfig(rawPomodoro = {}, fallbackPomodoro = null) {
  const base = fallbackPomodoro || DEFAULT_POMODORO;
  const src = rawPomodoro && typeof rawPomodoro === 'object' ? rawPomodoro : {};
  const focusMin = Number(src.focus_minutes);
  const shortBreakMin = Number(src.short_break_minutes);
  const longBreakMin = Number(src.long_break_minutes);
  const cycles = Number(src.cycles_before_long_break);
  const validSounds = new Set(POMODORO_SOUNDS);
  let sound = typeof src.alert_sound === 'string' ? src.alert_sound.trim().toLowerCase() : '';
  if (sound === 'bell') sound = 'marimba'; // the old "Soft Bell"
  const volume = src.alert_volume === null || src.alert_volume === '' ? NaN : Number(src.alert_volume);
  const baseSound = base.alert_sound === 'bell' ? 'marimba' : base.alert_sound;

  return {
    focus_minutes: Number.isFinite(focusMin)
      ? Math.min(180, Math.max(1, Math.round(focusMin)))
      : base.focus_minutes,
    short_break_minutes: Number.isFinite(shortBreakMin)
      ? Math.min(60, Math.max(1, Math.round(shortBreakMin)))
      : base.short_break_minutes,
    long_break_minutes: Number.isFinite(longBreakMin)
      ? Math.min(90, Math.max(1, Math.round(longBreakMin)))
      : base.long_break_minutes,
    cycles_before_long_break: Number.isFinite(cycles)
      ? Math.min(12, Math.max(1, Math.round(cycles)))
      : base.cycles_before_long_break,
    alert_sound: validSounds.has(sound) ? sound : baseSound,
    alert_volume: Number.isFinite(volume)
      ? Math.min(100, Math.max(0, Math.round(volume)))
      : base.alert_volume ?? DEFAULT_POMODORO.alert_volume,
    desktop_notification:
      src.desktop_notification !== undefined ? Boolean(src.desktop_notification) : Boolean(base.desktop_notification),
    auto_start_break:
      src.auto_start_break !== undefined ? Boolean(src.auto_start_break) : Boolean(base.auto_start_break),
    auto_start_focus:
      src.auto_start_focus !== undefined ? Boolean(src.auto_start_focus) : Boolean(base.auto_start_focus),
  };
}

function resolveSafeStorage(overrideSafeStorage) {
  if (overrideSafeStorage !== undefined) {
    return overrideSafeStorage && typeof overrideSafeStorage === 'object' ? overrideSafeStorage : null;
  }
  if (!process.versions || !process.versions.electron) {
    return null;
  }
  try {
    const electron = require('electron');
    if (electron && typeof electron === 'object' && electron.safeStorage) {
      return electron.safeStorage;
    }
  } catch {
    // ignore when electron runtime is not available
  }
  return null;
}

function canEncryptWithSafeStorage(safeStorage) {
  try {
    return Boolean(
      safeStorage &&
      typeof safeStorage.isEncryptionAvailable === 'function' &&
      safeStorage.isEncryptionAvailable() &&
      typeof safeStorage.encryptString === 'function' &&
      typeof safeStorage.decryptString === 'function'
    );
  } catch {
    return false;
  }
}

function encryptSecret(plain, safeStorage) {
  if (plain === null || plain === undefined) return '';
  const str = String(plain);
  if (!str) return '';
  if (str.startsWith('enc:')) return str;
  if (canEncryptWithSafeStorage(safeStorage)) {
    const buf = safeStorage.encryptString(str);
    return `enc:${Buffer.from(buf).toString('base64')}`;
  }
  return str;
}

function decryptSecret(stored, safeStorage) {
  if (stored === null || stored === undefined) return '';
  const str = String(stored);
  if (!str) return '';
  if (str.startsWith('enc:')) {
    if (!canEncryptWithSafeStorage(safeStorage)) {
      return '';
    }
    try {
      const buf = Buffer.from(str.slice(4), 'base64');
      return String(safeStorage.decryptString(buf) || '');
    } catch {
      return '';
    }
  }
  return str;
}

function readRawJson(configPath) {
  try {
    if (!fs.existsSync(configPath)) return {};
    const text = fs.readFileSync(configPath, 'utf8');
    if (!text.trim()) return {};
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function normalizeRawConfig(raw = {}) {
  const def = getDefaultConfig();
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};

  const legacyUrl = typeof src.moodle_url === 'string' && src.moodle_url.trim() ? src.moodle_url.trim() : '';
  const legacyToken = typeof src.token === 'string' ? src.token : '';
  const legacyUserInfo =
    src.user_info && typeof src.user_info === 'object' && Object.keys(src.user_info).length > 0
      ? src.user_info
      : null;

  const rawMoodle = src.moodle && typeof src.moodle === 'object' ? src.moodle : {};
  const moodleBaseUrl = String(rawMoodle.base_url || legacyUrl || def.moodle.base_url).replace(/\/+$/, '');
  const moodleToken =
    rawMoodle.token === undefined
      ? legacyToken.trim()
      : typeof rawMoodle.token === 'string'
        ? rawMoodle.token.trim()
        : '';
  const moodleUserInfo =
    rawMoodle.user_info !== undefined
      ? (rawMoodle.user_info && typeof rawMoodle.user_info === 'object' && Object.keys(rawMoodle.user_info).length > 0
          ? { ...rawMoodle.user_info }
          : null)
      : legacyUserInfo
        ? { ...legacyUserInfo }
        : null;

  const addons = normalizeAddonsConfig(src.addons);

  const rawNotifier = src.notifier && typeof src.notifier === 'object' ? src.notifier : {};
  const notifier = normalizeNotifierConfig(rawNotifier, def.notifier);

  const rawTopbar = src.topbar && typeof src.topbar === 'object' ? src.topbar : {};
  const topbar = {
    enabled: rawTopbar.enabled !== undefined ? Boolean(rawTopbar.enabled) : def.topbar.enabled,
    show_next_event:
      rawTopbar.show_next_event !== undefined ? Boolean(rawTopbar.show_next_event) : def.topbar.show_next_event,
  };

  const rawMcp = src.mcp && typeof src.mcp === 'object' ? src.mcp : {};
  const rawMcpPort = Number(rawMcp.port);
  const mcp = {
    enabled: rawMcp.enabled !== undefined ? Boolean(rawMcp.enabled) : def.mcp.enabled,
    port:
      Number.isInteger(rawMcpPort) && rawMcpPort >= 1024 && rawMcpPort <= 65535
        ? rawMcpPort
        : def.mcp.port,
    token: typeof rawMcp.token === 'string' ? rawMcp.token.trim() : def.mcp.token,
    turbo_mode: rawMcp.turbo_mode !== undefined ? Boolean(rawMcp.turbo_mode) : def.mcp.turbo_mode,
  };

  const theme = src.theme === 'light' || src.theme === 'dark' || src.theme === 'system' ? src.theme : def.theme;
  const autostart = src.autostart !== undefined ? Boolean(src.autostart) : Boolean(def.autostart);
  const closeToTray = src.close_to_tray !== undefined ? Boolean(src.close_to_tray) : Boolean(def.close_to_tray);
  const autoUpdate = src.auto_update !== undefined ? Boolean(src.auto_update) : Boolean(def.auto_update);
  const pdfCredit = src.pdf_credit !== undefined ? Boolean(src.pdf_credit) : Boolean(def.pdf_credit);
  const startView = normalizeStartView(src.start_view);
  const startHidden = Boolean(src.start_hidden);
  const study = normalizeStudyConfig(src.study, def.study);
  const offlineVault = normalizeOfflineVaultConfig(src.offline_vault, def.offline_vault);
  const pomodoro = normalizePomodoroConfig(src.pomodoro, def.pomodoro);

  return {
    theme,
    autostart,
    close_to_tray: closeToTray,
    auto_update: autoUpdate,
    pdf_credit: pdfCredit,
    start_view: startView,
    start_hidden: startHidden,
    moodle: {
      base_url: moodleBaseUrl || def.moodle.base_url,
      token: moodleToken,
      user_info: moodleUserInfo,
    },
    addons,
    notifier,
    topbar,
    mcp,
    study,
    offline_vault: offlineVault,
    dashboard: normalizeDashboardConfig(src.dashboard),
    pomodoro,
    userShortcuts: sanitizeOverrides(src.userShortcuts),
  };
}

/** Addon settings: `{ [addonId]: plainJsonObject }`. Anything that is not plain JSON, or too large, is dropped. */
function normalizeAddonsConfig(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [id, value] of Object.entries(raw)) {
    if (!ADDON_ID_RE.test(id) || !value || typeof value !== 'object' || Array.isArray(value)) continue;
    try {
      const text = JSON.stringify(value);
      if (text.length > MAX_ADDON_CONFIG_BYTES) continue;
      out[id] = JSON.parse(text);
    } catch {
      // not plain JSON
    }
  }
  return out;
}

// Every top-level key PolyKit reads or writes, including the flat 1.x Moodle fields it still upgrades.
const CORE_CONFIG_KEYS = new Set([...Object.keys(normalizeRawConfig({})), 'moodle_url', 'token', 'user_info']);

function writeConfigFile(configPath, payload) {
  const resolved = path.resolve(configPath);
  writeJsonAtomic(resolved, payload, { mode: 0o600, pretty: true });
}

function createConfigStore({ configPath = null, dataDir = null, safeStorage = undefined } = {}) {
  const fixedConfigPath = configPath
    ? path.resolve(configPath)
    : dataDir
      ? path.join(path.resolve(dataDir), 'config.json')
      : null;

  const fixedDataDir = dataDir
    ? path.resolve(dataDir)
    : configPath
      ? path.dirname(path.resolve(configPath))
      : null;

  const configCache = new Map();

  const store = {
    getUserDataDir() {
      return fixedDataDir || getUserDataDir();
    },

    getConfigPath() {
      return fixedConfigPath || getConfigPath();
    },

    getNotifiedPath() {
      return fixedDataDir ? path.join(fixedDataDir, 'notified.json') : getNotifiedPath();
    },

    getDefaultDownloadsDir() {
      return fixedDataDir ? path.join(fixedDataDir, 'downloads') : getDefaultDownloadsDir();
    },

    getDefaultConfig,

    loadConfig(opts = {}) {
      const targetPath = opts.configPath ? path.resolve(opts.configPath) : store.getConfigPath();
      const ss = resolveSafeStorage(opts.safeStorage !== undefined ? opts.safeStorage : safeStorage);
      // Hot-path cache: only re-read / re-decrypt when the file on disk changed (mtime, ctime, size, inode),
      // so writes from another process (stdio MCP) are still observed.
      let signature = null;
      try {
        const st = fs.statSync(targetPath);
        signature = `${st.mtimeMs}:${st.ctimeMs}:${st.size}:${st.ino}:${canEncryptWithSafeStorage(ss) ? 1 : 0}`;
      } catch {
        signature = null; // missing file: defaults are cheap, never cached
      }
      const cached = signature ? configCache.get(targetPath) : null;
      if (cached && cached.signature === signature) return structuredClone(cached.value);
      const raw = readRawJson(targetPath);
      const normalized = normalizeRawConfig(raw);
      const value = normalized;
      if (signature) configCache.set(targetPath, { signature, value: structuredClone(value) });
      return value;
    },

    saveConfig(partialOrFull = {}, opts = {}) {
      const targetPath = opts.configPath ? path.resolve(opts.configPath) : store.getConfigPath();
      const ss = resolveSafeStorage(opts.safeStorage !== undefined ? opts.safeStorage : safeStorage);
      const canEncrypt = canEncryptWithSafeStorage(ss);
      return withLock(targetPath, () => {
        const existingDisk = normalizeRawConfig(readRawJson(targetPath));
      const incoming = partialOrFull && typeof partialOrFull === 'object' ? partialOrFull : {};

      const next = {
        theme: existingDisk.theme,
        autostart: Boolean(existingDisk.autostart),
        close_to_tray: existingDisk.close_to_tray !== false,
        auto_update: existingDisk.auto_update !== false,
        pdf_credit: existingDisk.pdf_credit !== false,
        start_view: existingDisk.start_view,
        start_hidden: existingDisk.start_hidden,
        moodle: { ...existingDisk.moodle },
        addons: normalizeAddonsConfig(existingDisk.addons),
        notifier: {
          ...existingDisk.notifier,
          thresholds_hours: [...existingDisk.notifier.thresholds_hours],
        },
        topbar: { ...existingDisk.topbar },
        mcp: { ...existingDisk.mcp },
        study: normalizeStudyConfig(existingDisk.study),
        offline_vault: normalizeOfflineVaultConfig(existingDisk.offline_vault),
        dashboard: normalizeDashboardConfig(existingDisk.dashboard),
        pomodoro: normalizePomodoroConfig(existingDisk.pomodoro),
        userShortcuts: { ...existingDisk.userShortcuts },
      };

      // Replaced as a whole, not merged, so that resetting a shortcut can remove its entry.
      if (incoming.userShortcuts && typeof incoming.userShortcuts === 'object') {
        next.userShortcuts = sanitizeOverrides(incoming.userShortcuts);
      }

      if (incoming.theme === 'dark' || incoming.theme === 'light' || incoming.theme === 'system') {
        next.theme = incoming.theme;
      }

      // Support optional legacy flat fields if passed directly
      if (typeof incoming.moodle_url === 'string' && incoming.moodle_url.trim()) {
        next.moodle.base_url = incoming.moodle_url.trim().replace(/\/+$/, '');
      }
      if (incoming.token !== undefined) {
        next.moodle.token = String(incoming.token || '').trim();
      }
      if (incoming.user_info !== undefined) {
        next.moodle.user_info =
          incoming.user_info && typeof incoming.user_info === 'object' && Object.keys(incoming.user_info).length > 0
            ? { ...incoming.user_info }
            : null;
      }

      if (incoming.moodle && typeof incoming.moodle === 'object') {
        if (incoming.moodle.base_url !== undefined) {
          const url = String(incoming.moodle.base_url || '').trim().replace(/\/+$/, '');
          next.moodle.base_url = /^https?:\/\//i.test(url) ? url : DEFAULT_MOODLE_URL;
        }
        if (incoming.moodle.token !== undefined) {
          next.moodle.token = String(incoming.moodle.token || '').trim();
        }
        if (incoming.moodle.user_info !== undefined) {
          next.moodle.user_info =
            incoming.moodle.user_info &&
            typeof incoming.moodle.user_info === 'object' &&
            Object.keys(incoming.moodle.user_info).length > 0
              ? { ...incoming.moodle.user_info }
              : null;
        }
      }

      // An addon's settings are replaced as a whole, one addon at a time; `null` removes them.
      if (incoming.addons && typeof incoming.addons === 'object' && !Array.isArray(incoming.addons)) {
        for (const [id, value] of Object.entries(incoming.addons)) {
          if (!ADDON_ID_RE.test(id)) continue;
          if (value === null) delete next.addons[id];
          else Object.assign(next.addons, normalizeAddonsConfig({ [id]: value }));
        }
      }

      if (incoming.autostart !== undefined) {
        next.autostart = Boolean(incoming.autostart);
      }

      if (incoming.close_to_tray !== undefined) {
        next.close_to_tray = Boolean(incoming.close_to_tray);
      }

      if (incoming.pdf_credit !== undefined) {
        next.pdf_credit = Boolean(incoming.pdf_credit);
      }

      if (incoming.start_view !== undefined) next.start_view = normalizeStartView(incoming.start_view);
      if (incoming.start_hidden !== undefined) next.start_hidden = Boolean(incoming.start_hidden);

      if (incoming.auto_update !== undefined) {
        next.auto_update = Boolean(incoming.auto_update);
      }

      if (incoming.notifier && typeof incoming.notifier === 'object') {
        next.notifier = normalizeNotifierConfig(incoming.notifier, next.notifier);
      }

      if (incoming.topbar && typeof incoming.topbar === 'object') {
        if (incoming.topbar.enabled !== undefined) {
          next.topbar.enabled = Boolean(incoming.topbar.enabled);
        }
        if (incoming.topbar.show_next_event !== undefined) {
          next.topbar.show_next_event = Boolean(incoming.topbar.show_next_event);
        }
      }

      if (incoming.mcp && typeof incoming.mcp === 'object') {
        if (incoming.mcp.enabled !== undefined) {
          next.mcp.enabled = Boolean(incoming.mcp.enabled);
        }
        if (incoming.mcp.port !== undefined) {
          const mp = Number(incoming.mcp.port);
          if (Number.isInteger(mp) && mp >= 1024 && mp <= 65535) {
            next.mcp.port = mp;
          }
        }
        if (incoming.mcp.token !== undefined) {
          next.mcp.token = typeof incoming.mcp.token === 'string' ? incoming.mcp.token.trim() : '';
        }
        if (incoming.mcp.turbo_mode !== undefined) {
          next.mcp.turbo_mode = Boolean(incoming.mcp.turbo_mode);
        }
      }

      if (incoming.study && typeof incoming.study === 'object') {
        const mergedStudy = {
          ...(existingDisk.study || {}),
          ...incoming.study,
          fsrs: {
            ...(existingDisk.study?.fsrs || {}),
            ...(incoming.study.fsrs && typeof incoming.study.fsrs === 'object' ? incoming.study.fsrs : {}),
          },
        };
        next.study = normalizeStudyConfig(mergedStudy, existingDisk.study);
      }

      if (incoming.offline_vault && typeof incoming.offline_vault === 'object') {
        next.offline_vault = normalizeOfflineVaultConfig(incoming.offline_vault, existingDisk.offline_vault);
      }

      if (incoming.dashboard && typeof incoming.dashboard === 'object') {
        next.dashboard = normalizeDashboardConfig(incoming.dashboard);
      }

      if (incoming.pomodoro && typeof incoming.pomodoro === 'object') {
        const mergedPomodoro = {
          ...(existingDisk.pomodoro || {}),
          ...incoming.pomodoro,
        };
        next.pomodoro = normalizePomodoroConfig(mergedPomodoro, existingDisk.pomodoro);
      }

      // Keys PolyKit does not use (left by an older build) stay in the file until an addon takes them over through
      // api.store.legacyConfig and clearLegacyConfig. They are never returned, and a save never adds new ones.
      const rawDisk = readRawJson(targetPath);
      const foreign = {};
      for (const k of Object.keys(rawDisk)) {
        if (!CORE_CONFIG_KEYS.has(k) && !Object.prototype.hasOwnProperty.call(next, k)) foreign[k] = rawDisk[k];
      }

      configCache.delete(targetPath);
      writeConfigFile(targetPath, { ...next, ...foreign });
      configCache.delete(targetPath);

      return structuredClone(next);
      });
    },

    /**
     * Top-level config.json keys PolyKit does not use (settings an older build, a fork or another tool left
     * behind). Addons read them through api.store.legacyConfig(key) to move them into their own storage.
     */
    foreignConfigKeys(opts = {}) {
      const targetPath = opts.configPath ? path.resolve(opts.configPath) : store.getConfigPath();
      return Object.keys(readRawJson(targetPath)).filter((k) => !CORE_CONFIG_KEYS.has(k));
    },

    /** A deep copy of one key from foreignConfigKeys(), or null. Throws for a key PolyKit owns. */
    readForeignConfig(key, opts = {}) {
      const name = String(key || '');
      if (!name || CORE_CONFIG_KEYS.has(name)) throw new Error(`"${name}" is not a legacy config key`);
      const targetPath = opts.configPath ? path.resolve(opts.configPath) : store.getConfigPath();
      const raw = readRawJson(targetPath);
      return Object.prototype.hasOwnProperty.call(raw, name) ? structuredClone(raw[name]) : null;
    },

    /**
     * Removes the named foreign keys from config.json (locked, atomic, owner-only) and returns the ones it removed.
     * Other keys stay; PolyKit's own settings are never touched. Throws for a key PolyKit owns.
     */
    dropForeignConfig(keys, opts = {}) {
      const names = [...new Set((Array.isArray(keys) ? keys : [keys]).map((k) => String(k || '')))];
      if (!names.length) return [];
      for (const name of names) {
        if (!name || CORE_CONFIG_KEYS.has(name)) throw new Error(`"${name}" is not a legacy config key`);
      }
      const targetPath = opts.configPath ? path.resolve(opts.configPath) : store.getConfigPath();
      return withLock(targetPath, () => {
        const raw = readRawJson(targetPath);
        const dropped = names.filter((n) => Object.prototype.hasOwnProperty.call(raw, n));
        if (!dropped.length) return [];
        for (const n of dropped) delete raw[n];
        writeConfigFile(targetPath, raw);
        return dropped;
      });
    },

    clearCredentials(target = 'all', opts = {}) {
      const mode = String(target || 'all').toLowerCase();
      const addonId = mode.startsWith('addon:') ? mode.slice(6) : '';
      if (!['all', 'moodle'].includes(mode) && !ADDON_ID_RE.test(addonId)) {
        throw new Error(`Invalid clearCredentials target: ${target}`);
      }
      const current = store.loadConfig(opts);
      const patch = {};
      if (mode === 'all' || mode === 'moodle') {
        patch.moodle = {
          base_url: current.moodle.base_url || DEFAULT_MOODLE_URL,
          token: '',
          user_info: null,
        };
      }
      // Addons keep their sign-in details under `secrets`; signing out of everything clears them too.
      for (const [id, value] of Object.entries(current.addons || {})) {
        if (mode !== 'all' && id !== addonId) continue;
        if (value && value.secrets) {
          patch.addons = patch.addons || {};
          patch.addons[id] = { ...value, secrets: {} };
        }
      }
      if (mode === 'all') {
        patch.mcp = {
          token: '',
        };
      }
      return store.saveConfig(patch, opts);
    },
  };

  return store;
}

const defaultStore = createConfigStore();

module.exports = {
  DEFAULT_MOODLE_URL,
  getUserDataDir,
  getConfigPath,
  getNotifiedPath,
  getDefaultDownloadsDir,
  getDefaultConfig,
  normalizeThresholds,
  normalizeAddonsConfig,
  encryptSecret,
  decryptSecret,
  resolveSafeStorage,
  ADDON_ID_RE,
  CORE_CONFIG_KEYS,
  loadConfig: (opts) => defaultStore.loadConfig(opts),
  saveConfig: (partialOrFull, opts) => defaultStore.saveConfig(partialOrFull, opts),
  clearCredentials: (target, opts) => defaultStore.clearCredentials(target, opts),
  createConfigStore,
};
