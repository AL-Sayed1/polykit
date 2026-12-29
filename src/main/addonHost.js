'use strict';

// Addon host (main process).
//
// Addons are single .pkaddon files (src/services/addonPackage.js). Installing one *stages* it, and applyNow() then
// unpacks it into <userData>/addons/<id>/ and starts it while PolyKit runs; removing one and switching one off work the
// same way. An addon that cannot be stopped cleanly waits for the next start, where applyPending() does the same before
// any window opens. The store (src/main/addonStore.js) decides what to install. An addon can bring:
//   • main  — a Node module run in the main process: `activate(api)` / optional `deactivate()`
//   • renderer.scripts / renderer.styles — loaded into the app page after boot, served from
//     polykit-addon://<id>/<path> (see addonProtocol below and src/renderer/core/addons.js)
//   • mcp   — a module that adds tools to PolyKit's MCP server: `register({ server, z, addon, data, … })`
//     (the full list is in scripts/addon-skill/apiCatalog.js)
// Addons run with the same rights as PolyKit itself, so the Settings page tells the user to install
// only addons they trust. Set POLYKIT_ADDONS=off to start without loading any addon.
const fs = require('fs');
const path = require('path');
const { parsePackage, extractPackage, normalizeManifest, safeRelPath, ADDON_ID_RE, ADDON_WINDOWS, unmetRequirement } = require('../services/addonPackage');
const { linksAllowed, forgetLinks } = require('./deepLinks');
const { describeError, registerSecret } = require('./log');
const { createFileSources } = require('./fileSources');
const { createNetHeaderRules } = require('./netHeaderRules');
const { parseRange } = require('./assetProtocol');
const { createAddonOrigins } = require('./addonOrigins');
const { describeAddon, factsOf, logoFromFolder } = require('../services/addonSummary');
const { encryptSecret, decryptSecret, resolveSafeStorage } = require('../services/configStore');
const { writeJsonAtomic, writeFileAtomic } = require('../services/storage/atomicJson');

const { ADDON_PRIVILEGE } = require('./assetProtocol');
const { createTodoStore } = require('../services/todoStore');
const StudyQueue = require('../shared/studyQueue');
const shortcutRegistry = require('../shared/shortcuts');
const { normalizeClassSchedule } = require('../shared/classSchedule');
const { createAddonContent } = require('./addonContent');
const { todayStores } = require('../services/content/today');
const { createSharedData } = require('./sharedData');
const { createAddonTransfers } = require('./addonTransfers');
const { installedAddonsApi } = require('./installedAddons');
const { joinData } = require('./addonJoin');
const { createAddonArrivals } = require('./addonArrivals');
const { StudyDeckStore } = require('../services/studyDeckStore');
const { NotebookStore } = require('../services/notebookStore');
const { createNotebookCardSync } = require('../services/notes/cardSync');

const DECK_SUMMARY_KEYS = ['id', 'title', 'courseCode', 'description', 'tags', 'priority', 'cardCount', 'dueCount', 'newCount', 'learningCount', 'masteredCount', 'typeCounts', 'createdAt', 'updatedAt'];
const CARD_DROP_KEYS = new Set(['fsrs', 'stats']);
const MAX_ADDON_CONFIG_BYTES = 256 * 1024;
const ACTIVATE_TIMEOUT_MS = 8000;
const STOP_TIMEOUT_MS = 3000;
const FIRST_START_MS = 20000; // for what another addon brings a new one
const SHARED_SECTION_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_.-]{0,47}$/;

function validateSharedSection(addonId, section) {
  const s = String(section || '');
  if (s === 'schedule') return s;
  const prefix = `${addonId}:`;
  if (s.startsWith(prefix) && SHARED_SECTION_NAME_RE.test(s.slice(prefix.length))) return s;
  throw new Error(`sharedData section "${s}" must be "schedule" or start with "${addonId}:" (for example "${addonId}:attendance").`);
}

function deckStoreFor(getUserDataDir, injected = null) {
  if (injected && typeof injected.listDecks === 'function') return injected;
  const { StudyDeckStore } = require('../services/studyDeckStore');
  return new StudyDeckStore({ dataDir: getUserDataDir() });
}

/** Read-only summaries of the person's Study Hub decks (study_decks.json), for an addon's main or MCP module. */
function readDecks(getUserDataDir, injected = null) {
  try {
    const list = deckStoreFor(getUserDataDir, injected).listDecks();
    return (Array.isArray(list) ? list : []).map((d) => JSON.parse(JSON.stringify(Object.fromEntries(DECK_SUMMARY_KEYS.map((k) => [k, d[k]])))));
  } catch {
    return [];
  }
}

/** One deck with its cards (scheduling data left out), or null. */
function readDeck(getUserDataDir, deckId, injected = null) {
  try {
    const d = deckStoreFor(getUserDataDir, injected).getDeck(String(deckId || ''));
    if (!d) return null;
    const cards = (d.cards || []).map((c) => Object.fromEntries(Object.entries(c).filter(([k]) => !CARD_DROP_KEYS.has(k))));
    return JSON.parse(JSON.stringify({ id: d.id, title: d.title, courseCode: d.courseCode || 'GENERAL', description: d.description || '', tags: d.tags || [], priority: d.priority, cards }));
  } catch {
    return null;
  }
}

/** Read-only copies of the person's tasks (todos.json), for an addon's main or MCP module. */
function readTasks(getUserDataDir, injected = null) {
  try {
    const store = injected && typeof injected.listTodos === 'function' ? injected : createTodoStore({ configStore: { getUserDataDir } });
    const list = store.listTodos();
    return JSON.parse(JSON.stringify(Array.isArray(list) ? list : []));
  } catch {
    return [];
  }
}

/** Confines a relative filename strictly inside an addon's own data directory. */
function confinedDataPath(dataDir, relFile) {
  const rel = safeRelPath(relFile);
  if (!rel) throw new Error(`Invalid addon data path: ${relFile}`);
  const root = path.resolve(dataDir);
  const abs = path.resolve(root, ...rel.split('/'));
  if (!abs.startsWith(root + path.sep)) throw new Error(`Path escapes addon data directory: ${relFile}`);
  return abs;
}

function readAddonDataJson(dataDir, relFile, fallback = null) {
  try {
    const abs = confinedDataPath(dataDir, relFile);
    return JSON.parse(fs.readFileSync(abs, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeAddonDataJson(dataDir, relFile, value) {
  const abs = confinedDataPath(dataDir, relFile);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  writeJsonAtomic(abs, value, { mode: 0o600, pretty: true });
  return true;
}

function deleteAddonDataFile(dataDir, relFile) {
  const abs = confinedDataPath(dataDir, relFile);
  if (fs.existsSync(abs)) fs.rmSync(abs, { force: true });
  return true;
}

/** api.cache: things an addon can fetch again. It stays on this computer, in no backup and on no other computer. */
function addonCache(userDataDir, id) {
  const dir = path.join(userDataDir, 'addon-cache', id);
  return {
    dir,
    readJson: (file, fallback = null) => readAddonDataJson(dir, file, fallback),
    writeJson: (file, value) => writeAddonDataJson(dir, file, value),
    deleteFile: (file) => deleteAddonDataFile(dir, file),
  };
}

/**
 * Folders linked for development by the addon skill's `pkaddon dev` (<userData>/addons/.dev.json:
 * { links: [{ dir }] }). A linked folder is loaded in place of an installed addon with the same id, so its
 * author can edit files and see the change without packing and installing each time.
 */
function readDevLinks(addonsDir) {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(addonsDir, '.dev.json'), 'utf8'));
    const links = Array.isArray(raw?.links) ? raw.links : [];
    return links
      .map((l) => String(l?.dir || ''))
      .filter((dir) => path.isAbsolute(dir) && fs.existsSync(path.join(dir, 'addon.json')));
  } catch {
    return [];
  }
}

/** "<addon id>:<name>": the id of a question type an addon adds (see Help → Addons). */
function questionTypeId(addonId, name) {
  const n = String(name || '').trim();
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(n)) throw new Error('A question type name must be lower-case letters, digits and dashes');
  return `${addonId}:${n}`;
}

const ADDON_SCHEME = ADDON_PRIVILEGE.scheme;

const NAME_RE = /^[a-zA-Z][a-zA-Z0-9:._-]{0,63}$/;
const MIME = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.otf': 'font/otf',
};

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

const NEWEST_MS = 2000; // how long an addon that opens waits for newer data (api.data.newest)
const CLOSED_LOAD_MS = 20 * 1000; // someone who closed the window by mistake opens it again before that

function createAddonHost({
  store,
  appVersion = '0.0.0',
  electron = {},
  downloadManager = null,
  offlineVault = null,
  toAssetUrl = null,
  todoStore = null,
  studyDeckStore = null,
  sharedData = null,
  notify = null,
  getMainWindow = () => null,
  isClosedToTray = () => false,
  relaunch = null,
  log = null,
  env = process.env,
  onMenuChanged = null,
  content = null,
  getNotifier = () => null,
  netHeaderRules = createNetHeaderRules(),
  fileSources = createFileSources(),
} = {}) {
  const addonsDir = path.join(store.getUserDataDir(), 'addons');
  /** Every open PolyKit window (none outside Electron, e.g. in unit tests). */
  const allWindows = () => electron?.BrowserWindow?.getAllWindows?.() || [];
  const stagedDir = path.join(addonsDir, '.staged');
  const pendingPath = path.join(addonsDir, '.pending.json');
  const origins = createAddonOrigins(addonsDir);
  const disabled = String(env.POLYKIT_ADDONS || '').toLowerCase() === 'off';

  /** id → { manifest, dir, status, error, module, handlers } */
  const entries = new Map();
  const menu = []; // { addonId, label, view?, url?, where }
  const signOutHandlers = new Map(); // addon id → [fn] run by Clear All Credentials
  const capabilities = new Map(); // capability name → { addonId, impl }
  const capabilityWatchers = new Set(); // { addonId, name, fn } from api.capabilities.when
  // One addon's handler failing must not stop the addon that is providing.
  const tellWatcher = (w, rec) => {
    const failed = (err) => logLine('error', `[addon ${w.addonId}] capabilities.when('${w.name}') failed:`, err);
    try {
      Promise.resolve(w.fn(rec.impl, { addonId: rec.addonId })).catch(failed);
    } catch (err) {
      failed(err);
    }
  };
  const importSources = new Map(); // "<addonId>:<id>" → import source def
  const questionParsers = new Map(); // "<format>:<qtype>" → { addonId, parser }
  let updates = null; // src/main/updates.js, set by main.js
  const updateListeners = []; // { addonId, fn } until updates is set
  const logLine = (level, ...args) => {
    try {
      // The logger takes one message: every argument goes into it.
      log?.[level]?.('addons', args.map((a) => (typeof a === 'string' ? a : describeError(a))).join(' '));
    } catch {
      // logging is best-effort
    }
  };

  function readPending() {
    const p = readJson(pendingPath, {});
    return { remove: Array.isArray(p.remove) ? p.remove.filter((id) => ADDON_ID_RE.test(id)) : [] };
  }
  function writePending(p) {
    fs.mkdirSync(addonsDir, { recursive: true });
    writeJsonAtomic(pendingPath, { remove: [...new Set(p.remove)] }, { mode: 0o600, pretty: true });
  }
  // Removed addons whose page storage (api.storage, kept in the window's localStorage) the app window still has to forget.
  const forgetFile = () => path.join(addonsDir, '.forget-storage.json');
  const readForget = () => {
    const ids = readJson(forgetFile(), []);
    return Array.isArray(ids) ? ids.filter((id) => ADDON_ID_RE.test(String(id))) : [];
  };
  function stagedFile(id) {
    return path.join(stagedDir, `${id}.pkaddon`);
  }

  /** Runs before any window opens: unpacks staged addons and deletes the ones marked for removal. */
  // Addons the user switched off: still installed, but nothing of theirs is loaded from the next start on.
  const disabledFile = () => path.join(addonsDir, '.disabled.json');
  const readDisabled = () => new Set(readDisabledIds(addonsDir));

  function setEnabled(id, enabled) {
    if (!entries.has(id)) return { success: false, message: 'That addon is not installed.' };
    const off = readDisabled();
    if (enabled) off.delete(id);
    else off.add(id);
    fs.mkdirSync(addonsDir, { recursive: true });
    writeJsonAtomic(disabledFile(), [...off].sort(), { mode: 0o600 });
    return { success: true, addons: list() };
  }

  const failedInstalls = new Map(); // id -> why the version staged before this start could not be unpacked

  /** Deletes an addon with everything it kept: its files, data, settings, switches, keys and permissions. */
  function deleteAddon(id) {
    fs.rmSync(path.join(addonsDir, id), { recursive: true, force: true });
    fs.rmSync(stagedFile(id), { force: true });
    for (const folder of ['addon-data', 'addon-cache']) fs.rmSync(path.join(store.getUserDataDir(), folder, id), { recursive: true, force: true });
    arrivals.forget(id);
    try {
      sharedData?.clearAddonSections?.(id);
      store.saveConfig?.({ addons: { [id]: null } });
      const cfg = store.loadConfig?.() || {};
      const cats = cfg.notifier?.addon_categories;
      if (cats && typeof cats === 'object') {
        const nextCats = Object.fromEntries(Object.entries(cats).filter(([k]) => !k.startsWith(`${id}:`)));
        if (Object.keys(nextCats).length !== Object.keys(cats).length) {
          store.saveConfig?.({ notifier: { addon_categories: nextCats } });
        }
      }
      // Keys the person set for this addon's shortcuts ("addon.<id>.<name>").
      const keys = cfg.userShortcuts;
      if (keys && typeof keys === 'object') {
        const nextKeys = Object.fromEntries(Object.entries(keys).filter(([k]) => !k.startsWith(`addon.${id}.`)));
        if (Object.keys(nextKeys).length !== Object.keys(keys).length) store.saveConfig?.({ userShortcuts: nextKeys });
      }
    } catch {
      // best-effort config cleanup
    }
    origins.set(id);
    forgetLinks(store.getUserDataDir(), id);
    const off = readDisabled();
    if (off.delete(id)) writeJsonAtomic(disabledFile(), [...off].sort(), { mode: 0o600 });
    writeJsonAtomic(forgetFile(), [...new Set([...readForget(), id])].sort(), { mode: 0o600 });
    const pending = readPending();
    if (pending.remove.includes(id)) writePending({ remove: pending.remove.filter((x) => x !== id) });
  }

  /** Unpacks one staged file over the installed copy. */
  function unpack(name) {
    const file = path.join(stagedDir, name);
    const id = name.replace(/\.pkaddon$/, '');
    let result;
    try {
      const pkg = parsePackage(fs.readFileSync(file), { appVersion, platform: process.platform });
      extractPackage(pkg, path.join(addonsDir, pkg.manifest.id));
      failedInstalls.delete(id);
      result = { id: pkg.manifest.id, action: 'installed' };
    } catch (err) {
      logLine('error', 'install failed', name, err?.message || err);
      failedInstalls.set(id, err?.message || String(err));
      result = { id, action: 'failed', error: failedInstalls.get(id) };
    }
    fs.rmSync(file, { force: true });
    return result;
  }

  function applyPending() {
    const results = [];
    try {
      for (const id of readPending().remove) {
        deleteAddon(id);
        results.push({ id, action: 'removed' });
      }
      if (fs.existsSync(stagedDir)) {
        for (const name of fs.readdirSync(stagedDir)) if (name.endsWith('.pkaddon')) results.push(unpack(name));
      }
    } catch (err) {
      logLine('error', 'applyPending', err?.message || err);
    }
    return results;
  }

  function addonConfig(id) {
    const cfg = store.loadConfig();
    const raw = cfg.addons && cfg.addons[id] && typeof cfg.addons[id] === 'object' ? cfg.addons[id] : {};
    return raw;
  }
  function saveAddonConfig(id, value) {
    store.saveConfig({ addons: { [id]: value } });
  }

  // Saved data brought to an addon from elsewhere (main/addonArrivals.js).
  const arrivals = createAddonArrivals({
    dir: path.join(addonsDir, '.arriving'),
    fileOf: (id, rel) => confinedDataPath(path.join(store.getUserDataDir(), 'addon-data', id), rel),
    settings: {
      get: (id) => { const { secrets: _secrets, ...rest } = addonConfig(id); return rest; },
      set: (id, value) => saveAddonConfig(id, { ...value, secrets: addonConfig(id).secrets || {} }),
    },
    sendStorage(id, storage) {
      const win = getMainWindow();
      if (!pageStarted || !win || win.isDestroyed?.()) return false;
      win.webContents.send('addons:storage-arrived', { [id]: storage });
      return true;
    },
  });
  let pageStarted = false;
  const takesStorage = new Set(); // addons whose page scripts hear of new storage (api.storage.onArrive)

  /** Chromium writes page storage to the disk every few seconds. What matters now does not wait for that. */
  function pageToDisk() {
    const win = getMainWindow();
    if (win && !win.isDestroyed?.()) win.webContents.session?.flushStorageData?.();
  }

  // What fills the window now (api.stage): whoever brings saved data waits until it is closed, and sends it on then.
  const use = { open: new Set(), listeners: new Set(), wanted: new Set() };
  function setInUse(id, open) {
    if ((open && !entries.has(id)) || use.open.has(id) === open) return;
    if (open) use.open.add(id); else use.open.delete(id);
    if (!open) pageToDisk();
    for (const fn of [...use.listeners]) Promise.resolve({ id, open }).then(fn).catch((err) => log?.warn?.('addons', 'addons.onUse', err));
  }
  /** An addon is about to read its data. Whoever can bring newer data does, and nobody waits for long. */
  async function newest(entry, { within = NEWEST_MS } = {}) {
    if (!use.wanted.size) return true;
    entry.asks = (entry.asks || 0) + 1;
    let timer = null;
    const all = Promise.all([...use.wanted].map(async (fn) => fn(entry.manifest.id))).then(() => true, (err) => { logLine('warn', entry.manifest.id, 'newest data', err?.message || err); return false; });
    try {
      return await Promise.race([all, new Promise((resolve) => { timer = setTimeout(() => resolve(false), Math.min(Math.max(Number(within) || 0, 0), 10000)); })]);
    } finally {
      clearTimeout(timer);
      entry.asks -= 1;
    }
  }
  async function putData(id, change) {
    const entry = entries.get(String(id));
    if (!entry) throw new Error(`addons.putData: "${id}" is not installed here`);
    const running = entry.status === 'active';
    const stops = running && !entry.dev && !pageFiles(entry.manifest) && !windowFiles(entry.manifest) && canStop(entry);
    const when = await arrivals.put(entry.manifest.id, change, {
      running,
      onArrive: entry.onArrive || (entry.asks ? () => undefined : null), // it waits to read what comes (data.newest)
      takesStorage: takesStorage.has(entry.manifest.id),
      pause: stops ? (fn) => paused(entry.manifest.id, fn) : null,
    });
    if (when === 'later') loadDataWhenClosed();
    return when;
  }
  /** The addon on this computer says how two versions of its data become one, whether it runs or not. */
  function joinSaved(id, items) {
    const entry = entries.get(id);
    if (!entry) throw new Error(`addons.joinData: "${id}" is not installed here`);
    return joinData(entry.dir, Array.isArray(items) ? items : []);
  }
  /** Whether data waits that goes in place when the app page loads again. */
  const dataWaiting = () => arrivals.ids().some((id) => entries.has(id) && (arrivals.hasStorage(id) || (arrivals.hasFiles(id) && settles(entries.get(id)))));
  /** What waits for an addon that cannot stop goes in place when PolyKit starts again. */
  const startWaiting = () => arrivals.ids().some((id) => entries.has(id) && arrivals.hasFiles(id) && !settles(entries.get(id)));
  /**
   * Loads the app page again for it. The page comes back to where the person was, and says no while an exam runs. When
   * only a new start would help, the page offers one.
   */
  function loadData() {
    const win = getMainWindow();
    const page = dataWaiting();
    if (!pageStarted || !win || win.isDestroyed?.() || !(page || startWaiting())) return false;
    win.webContents.send('addons:load-data', page ? 'page' : 'restart');
    return true;
  }
  // PolyKit can stay open in the tray for weeks. Closed to it, the page loads again without anybody seeing it.
  let closedTimer = null;
  function loadDataWhenClosed() {
    clearTimeout(closedTimer);
    if (!isClosedToTray()) return;
    closedTimer = setTimeout(() => { if (isClosedToTray() && dataWaiting()) loadData(); }, CLOSED_LOAD_MS);
    closedTimer.unref?.();
  }
  /** Runs fn while the addon's main module is stopped, and starts it again. */
  function paused(id, fn) {
    const run = async () => {
      const entry = entries.get(id);
      const was = entry?.status === 'active';
      if (was) await stop(entry);
      try {
        fn();
      } finally {
        if (was) {
          entries.delete(id);
          const next = loadEntry(id);
          registerShortcuts();
          if (next) await activate(next);
        }
      }
    };
    const next = changing.then(run, run);
    changing = next.catch(() => {});
    return next;
  }
  const settles = (entry) => entry.status !== 'active' || !entry.module || canStop(entry);
  /**
   * The app page is loading and no addon script runs in it: data that waited for that goes in place. With `only`, the
   * page starts that one addon and the others run on, so theirs keeps waiting.
   */
  async function settleArrivals(only = '') {
    for (const id of arrivals.ids()) {
      if ((only && id !== only) || !entries.has(id) || !arrivals.hasFiles(id)) continue;
      const entry = entries.get(id);
      if (!settles(entry)) continue; // at the next start
      await paused(id, () => arrivals.settle(id)).catch((err) => logLine('error', id, 'arriving data', err?.message || err));
    }
    return arrivals.takeStorage(only);
  }

  // The content platform: main.js passes the app's own; without it (tests) it is built on this data folder.
  let contentPlatform = content;
  function platform() {
    if (contentPlatform) return contentPlatform;
    const dataDir = store.getUserDataDir();
    let study = studyDeckStore;
    let todos = todoStore;
    let notebook = null;
    let cards = null;
    const stores = {
      study: () => (study = study || new StudyDeckStore({ dataDir })),
      tasks: () => (todos = todos || createTodoStore({ dataDir })),
      notebook: () => (notebook = notebook || new NotebookStore({ dataDir })),
      cardSync: () => (cards = cards || createNotebookCardSync({ notebookStore: stores.notebook(), studyDeckStore: stores.study() })),
      today: todayStores(dataDir),
      timetable: () => sharedData || createSharedData({ store }),
    };
    contentPlatform = createAddonContent({ dataDir, stores, getMainWindow, getWindows: allWindows, log, onNotice: addNotice });
    return contentPlatform;
  }

  function addNotice(addonId, message) {
    const entry = entries.get(addonId);
    if (entry) entry.notices = [...(entry.notices || []), message];
  }

  const transfers = createAddonTransfers({
    getMainWindow,
    dialog: electron?.dialog,
    // The window keeps the Export menu's list: tell it when an addon adds or drops an entry.
    onChange: () => {
      const win = getMainWindow();
      if (win && !win.isDestroyed?.() && win.webContents?.send) win.webContents.send('addons:transfers-changed');
    },
  });
  const linkHandlers = new Map(); // addonId -> handle, for polykit://addon/<id>/… (main/deepLinks.js)
  const linkHandler = (id) => (linkHandlers.has(id) && entries.get(id)?.status === 'active'
    ? { name: entries.get(id).manifest.name, handle: linkHandlers.get(id) }
    : null);

  // The addon store's part of api.addons, once there is a store (main/addonStore.js).
  let storeSide = null;
  const addonsChanged = new Set();
  const connectStore = (side) => { storeSide = side; };
  const tellAddonsChanged = () => {
    for (const fn of [...addonsChanged]) Promise.resolve().then(fn).catch((err) => log?.warn?.('addons', 'addons.onChange', err));
  };

  function createApi(entry) {
    const { manifest, dir } = entry;
    const id = manifest.id;
    const dataDir = path.join(store.getUserDataDir(), 'addon-data', id);
    const prefix = `[${id}]`;
    /** What a click on one of its alerts runs: never after the addon stopped, and never into PolyKit's face. */
    const whenClicked = (fn) => (typeof fn !== 'function' ? undefined : () => {
      if (entry.revoked) return;
      Promise.resolve().then(fn).catch((err) => logLine('warn', prefix, 'a click on an alert failed:', err?.message || err));
    });
    const askSource = (check) => async (ctx) => {
      const alerts = await check(ctx);
      return Array.isArray(alerts) ? alerts.map((a) => (a ? { ...a, onClick: whenClicked(a.onClick) } : a)) : alerts;
    };
    const api = {
      id,
      manifest: { ...manifest },
      dir,
      dataDir,
      appVersion,
      log: {
        info: (...a) => logLine('info', prefix, ...a),
        warn: (...a) => logLine('warn', prefix, ...a),
        error: (...a) => logLine('error', prefix, ...a),
        redact: (secret) => registerSecret(secret),
      },
      /** Renderer code calls these with `addon.invoke(name, ...args)`. */
      ipc: {
        handle(name, fn) {
          if (!NAME_RE.test(String(name)) || typeof fn !== 'function') throw new Error(`ipc.handle(${name}): bad name or handler`);
          entry.handlers.set(String(name), fn);
        },
      },
      /** Sends an event to this addon's code in the app page and in PolyKit's other windows (`api.on(name, cb)`). */
      emit(name, payload) {
        const msg = { id, name: String(name), payload };
        const main = getMainWindow();
        const all = new Set([main, ...allWindows()]);
        for (const win of all) {
          if (win && !win.isDestroyed?.() && win.webContents && !win.webContents.isDestroyed?.()) win.webContents.send('addons:event', msg);
        }
      },
      /** Plain JSON settings, kept in PolyKit's config under this addon's id. */
      settings: {
        get() {
          const { secrets: _secrets, ...rest } = addonConfig(id);
          return rest;
        },
        set(value) {
          const cur = addonConfig(id);
          const next = { ...(value && typeof value === 'object' && !Array.isArray(value) ? value : {}), secrets: cur.secrets || {} };
          let serialized = '';
          try {
            serialized = JSON.stringify(next);
          } catch {
            throw new Error('Addon settings must be plain JSON');
          }
          if (serialized.length > MAX_ADDON_CONFIG_BYTES) {
            throw new Error(`Addon settings exceed the ${MAX_ADDON_CONFIG_BYTES / 1024} KB limit; use api.data.writeJson for larger data`);
          }
          saveAddonConfig(id, next);
          return api.settings.get();
        },
      },
      /** Atomic JSON file helpers strictly confined to api.dataDir. */
      data: {
        readJson(file, fallback = null) {
          return readAddonDataJson(dataDir, file, fallback);
        },
        writeJson(file, value) {
          return writeAddonDataJson(dataDir, file, value);
        },
        deleteFile(file) {
          return deleteAddonDataFile(dataDir, file);
        },
        /** Asks for the newest saved data from the person's other computers, and gives up after a moment. */
        newest: (options) => newest(entry, options),
        /** fn({ files, settings, storage }) runs when saved data is brought from elsewhere (api.addons.putData). */
        onArrive(fn) {
          if (typeof fn !== 'function') throw new Error('data.onArrive needs a function');
          entry.onArrive = fn;
          const off = () => { if (entry.onArrive === fn) entry.onArrive = null; };
          entry.cleanups.push(off);
          return off;
        },
      },
      cache: addonCache(store.getUserDataDir(), id),
      /** HTML parser backed by PolyKit's bundled cheerio, so addons never need to bundle or probe for cheerio. */
      html: {
        parse(markup) {
          const cheerio = require('cheerio');
          return cheerio.load(String(markup || ''));
        },
        parseFragment(markup) {
          const cheerio = require('cheerio');
          return cheerio.load(String(markup || ''), null, false);
        },
      },
      /** Confined download & preview helpers routed through DownloadManager and fileConfinement (I-3b, I-5). */
      downloads: {
        available: () => Boolean(downloadManager),
        toAssetUrl(localPath) {
          return typeof toAssetUrl === 'function' ? toAssetUrl(localPath) : null;
        },
        async fetchToCache({ sourceId = '', fileUrl = '', url = '', filename = 'file', courseId = null, timemodified = 0, filesize = 0, timeoutMs = 45000, stallTimeoutMs = 45000, bypassCache = false } = {}) {
          if (!downloadManager) throw new Error('DownloadManager is not available');
          const targetUrl = String(fileUrl || url || '').trim();
          const source = fileSources.get(sourceId || id) || fileSources.findForUrl(targetUrl);
          if (!source) throw new Error(`No file source registered for "${sourceId || id}"`);
          const cached = await downloadManager.fetchToCache(source, {
            fileurl: targetUrl,
            filename,
            courseId,
            timemodified,
            filesize,
            timeoutMs,
            stallTimeoutMs,
            bypassCache,
          });
          const localPath = cached?.localPath || '';
          return {
            ...cached,
            localPath,
            assetUrl: localPath && typeof toAssetUrl === 'function' ? toAssetUrl(localPath) : null,
          };
        },
        async downloadToPath({ sourceId = '', fileUrl = '', url = '', destPath = '', timeoutMs = 60000, stallTimeoutMs = 45000 } = {}) {
          if (!downloadManager) throw new Error('DownloadManager is not available');
          const targetUrl = String(fileUrl || url || '').trim();
          const source = fileSources.get(sourceId || id) || fileSources.findForUrl(targetUrl);
          if (!source) throw new Error(`No file source registered for "${sourceId || id}"`);
          if (!destPath) throw new Error('destPath is required');
          return downloadManager.downloadToPath(source, targetUrl, destPath, { timeoutMs, stallTimeoutMs });
        },
        async saveWithDialog({ sourceId = '', fileUrl = '', url = '', defaultFilename = 'download', timeoutMs = 60000, stallTimeoutMs = 45000 } = {}) {
          if (!downloadManager) throw new Error('DownloadManager is not available');
          const dlg = electron?.dialog;
          if (!dlg?.showSaveDialog) throw new Error('Save dialog is not available');
          const win = getMainWindow?.();
          const safeName = path.basename(String(defaultFilename || 'download').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')) || 'download';
          const pick = await dlg.showSaveDialog(win && !win.isDestroyed?.() ? win : undefined, {
            title: 'Save Course File',
            defaultPath: safeName,
          });
          if (pick.canceled || !pick.filePath) return { success: false, canceled: true };
          const targetUrl = String(fileUrl || url || '').trim();
          const source = fileSources.get(sourceId || id) || fileSources.findForUrl(targetUrl);
          if (!source) return { success: false, message: `No file source registered for "${sourceId || id}"` };
          const res = await downloadManager.downloadToPath(source, targetUrl, pick.filePath, { timeoutMs, stallTimeoutMs });
          return { success: true, filePath: pick.filePath, ...(res || {}) };
        },
        offlineVaultAvailable: () => Boolean(offlineVault),
      },
      /**
       * Runs when the person signs out of everything (Clear All Credentials in Settings → Storage & Data), after
       * PolyKit has wiped this addon's secrets. Clear anything else you keep for a sign-in: a user name in settings,
       * a cookie session, cached data from that account.
       */
      onSignOut(fn) {
        if (typeof fn !== 'function') throw new Error('onSignOut needs a function');
        if (!signOutHandlers.has(id)) signOutHandlers.set(id, []);
        signOutHandlers.get(id).push(fn);
      },
      /**
       * PolyKit's own update checks: status() is { status, current, latest, mode, ... } (see the guide),
       * check() looks now, onStatus(fn) runs fn on every change and returns a function that stops it.
       */
      updates: {
        status: () => updates?.status?.() || null,
        check: () => (updates ? updates.check({ manual: true }) : Promise.resolve(null)),
        onStatus(fn) {
          if (typeof fn !== 'function') throw new Error('onStatus needs a function');
          const safe = (snap) => {
            if (entries.get(id)?.status === 'active') fn(snap);
          };
          if (updates) return updates.onStatus(safe);
          const entry = { addonId: id, fn: safe, off: null };
          updateListeners.push(entry);
          return () => {
            if (entry.off) return entry.off();
            const at = updateListeners.indexOf(entry);
            if (at >= 0) updateListeners.splice(at, 1);
            return true;
          };
        },
      },
      /** The person's tasks, read-only copies (add buttons and change tasks from app scripts). */
      tasks: {
        list: () => readTasks(() => store.getUserDataDir(), todoStore),
      },
      /** Small secrets (passwords, tokens), encrypted with the OS keychain when it is available. */
      secrets: {
        get(key) {
          const v = addonConfig(id).secrets?.[String(key)];
          return v ? decryptSecret(v, resolveSafeStorage()) : '';
        },
        set(key, value) {
          const cur = addonConfig(id);
          const secrets = { ...(cur.secrets || {}) };
          if (value === null || value === undefined || value === '') delete secrets[String(key)];
          else secrets[String(key)] = encryptSecret(String(value), resolveSafeStorage());
          saveAddonConfig(id, { ...cur, secrets });
        },
        clear() {
          const cur = addonConfig(id);
          saveAddonConfig(id, { ...cur, secrets: {} });
        },
      },
      /** Study Hub: question types made by this addon are named "<addon id>:<name>". */
      study: {
        typeId: (name) => questionTypeId(id, name),
        /** The person's decks (summaries) and one deck with its cards, read-only. */
        decks: () => readDecks(() => store.getUserDataDir(), studyDeckStore),
        deck: (deckId) => readDeck(() => store.getUserDataDir(), deckId, studyDeckStore),
        /** The cards the scheduler wants now, in its order, within the daily limits (shared/studyQueue.js). */
        queue: (opts) => StudyQueue.shape(deckStoreFor(() => store.getUserDataDir(), studyDeckStore).buildStudyQueue(StudyQueue.toStoreOptions(opts)), opts),
        /** Registers a generic assessment/question-bank importer for Study Hub. */
        addImportSource(def = {}) {
          const sid = String(def.id || '').trim();
          if (!/^[a-z][a-z0-9-]{0,39}$/.test(sid)) throw new Error('study.addImportSource: id must be lower-case letters, digits and dashes');
          if (typeof def.importSelection !== 'function') throw new Error('study.addImportSource needs importSelection(payload)');
          const key = `${id}:${sid}`;
          if (importSources.has(key)) throw new Error(`Study import source "${key}" already exists`);
          const rec = {
            key,
            id: sid,
            addonId: id,
            label: String(def.label || sid).slice(0, 60),
            description: String(def.description || '').slice(0, 200),
            listCourses: typeof def.listCourses === 'function' ? def.listCourses : async () => [],
            listAssessments: typeof def.listAssessments === 'function' ? def.listAssessments : async () => [],
            importSelection: def.importSelection,
          };
          importSources.set(key, rec);
          const off = () => { if (importSources.get(key) === rec) importSources.delete(key); };
          entry.cleanups.push(off);
          return off;
        },
        /** Registers a question parser for any import format (e.g. 'moodle', 'qti', 'canvas'). */
        registerQuestionParser(format, qtype, parser) {
          const fmt = String(format || '').trim().toLowerCase();
          const qt = String(qtype || '').trim().toLowerCase();
          if (!fmt || !qt || typeof parser !== 'function') throw new Error('study.registerQuestionParser needs (format, qtype, fn)');
          const key = `${fmt}:${qt}`;
          const prev = questionParsers.get(key);
          if (prev && prev.addonId !== id) {
            entry.notices = [...(entry.notices || []), `Question parser "${key}" is already provided by "${prev.addonId}".`];
            return null;
          }
          const rec = { addonId: id, format: fmt, qtype: qt, parser };
          questionParsers.set(key, rec);
          const off = () => { if (questionParsers.get(key) === rec) questionParsers.delete(key); };
          entry.cleanups.push(off);
          return off;
        },
        /** The parser an addon registered for this format and question type, or null. */
        getQuestionParser: (format, qtype) => questionParsers.get(`${String(format || '').trim().toLowerCase()}:${String(qtype || '').trim().toLowerCase()}`)?.parser || null,
      },
      /** Generic remote course-file sources backing OfflineVault, DownloadManager and note materials. */
      fileSources: {
        register(def = {}) {
          const off = fileSources.register(id, def);
          entry.cleanups.push(off);
          return off;
        },
        list: () => fileSources.list(),
      },
      /** Scoped https Referer header rules for embedded media frames. */
      net: {
        addHeaderRule(def = {}) {
          const off = netHeaderRules.addRule(id, def);
          entry.cleanups.push(off);
          return off;
        },
      },
      /** Scheduled deadline/alert sources polled by DeadlineNotifier on its shared interval & thresholds. */
      notifier: {
        addSource(def = {}) {
          const notifier = getNotifier();
          const sid = String(def.id || '').trim();
          const type = (manifest.notifications || []).find((n) => n.id === sid);
          if (!sid || !type) throw new Error(`"${sid}" is not in this addon's manifest notifications`);
          if (typeof def.check !== 'function') throw new Error('notifier.addSource needs check(ctx)');
          if (!notifier?.registerSource) return () => {};
          const off = notifier.registerSource({ addonId: id, id: sid, defaultOn: type.default !== false, check: askSource(def.check) });
          entry.cleanups.push(off);
          return off;
        },
      },
      /** Generic main-process capability bus for clean addon-to-addon composition. */
      capabilities: {
        provide(name, impl) {
          const key = String(name || '').trim();
          if (!/^[a-z][a-zA-Z0-9._-]{1,63}$/.test(key)) throw new Error('capabilities.provide: invalid capability name');
          let list = capabilities.get(key);
          if (!Array.isArray(list)) {
            list = list ? [list] : [];
            capabilities.set(key, list);
          }
          const rec = { addonId: id, impl };
          const prevIdx = list.findIndex((x) => x.addonId === id);
          if (prevIdx >= 0) list[prevIdx] = rec;
          else list.push(rec);
          for (const w of capabilityWatchers) if (w.name === key) tellWatcher(w, rec);
          const off = () => {
            const cur = capabilities.get(key);
            if (!Array.isArray(cur)) return;
            const idx = cur.indexOf(rec);
            if (idx >= 0) {
              cur.splice(idx, 1);
              if (!cur.length) capabilities.delete(key);
            }
          };
          entry.cleanups.push(off);
          return off;
        },
        get: (name) => {
          const list = capabilities.get(String(name || ''));
          if (!list) return null;
          const arr = Array.isArray(list) ? list : [list];
          if (!arr.length) return null;
          const connected = arr.find((r) => {
            try { return Boolean(r.impl?.isConnected?.()); } catch { return false; }
          });
          return (connected || arr[0]).impl ?? null;
        },
        list: (name) => {
          if (name !== undefined && name !== null && String(name).trim() !== '') {
            const list = capabilities.get(String(name));
            const arr = Array.isArray(list) ? list : (list ? [list] : []);
            return arr.map((rec) => ({ addonId: rec.addonId, impl: rec.impl }));
          }
          const out = [];
          for (const [k, v] of capabilities.entries()) {
            const arr = Array.isArray(v) ? v : (v ? [v] : []);
            for (const rec of arr) out.push({ name: k, addonId: rec.addonId });
          }
          return out;
        },
        when(name, fn) {
          if (typeof fn !== 'function') throw new Error('capabilities.when needs a function');
          const watcher = { addonId: id, name: String(name || '').trim(), fn };
          capabilityWatchers.add(watcher);
          const now = capabilities.get(watcher.name);
          for (const rec of [].concat(now || [])) tellWatcher(watcher, rec);
          const off = () => capabilityWatchers.delete(watcher);
          entry.cleanups.push(off);
          return off;
        },
      },
      /** Timetable and other data shared with Today, Calendar and the notifier. */
      sharedData: {
        /** A copy of shared_data.json: changing it changes nothing in PolyKit (use update()). */
        read: () => {
          const snap = sharedData?.readSnapshot?.();
          return snap ? structuredClone(snap) : null;
        },
        update(section, data) {
          const key = validateSharedSection(id, section);
          if (data === null || data === undefined) return api.sharedData.clear(key);
          if (key === 'schedule') {
            // Takes the place of a typed timetable (sharedData keeps it aside and brings it back when this addon clears its
            // timetable or is removed), never another addon's.
            const owner = sharedData?.readSnapshot?.()?.scheduleSource;
            if (owner && owner !== 'manual' && owner !== id) {
              logLine('warn', id, `sharedData.update("schedule"): the timetable belongs to "${owner}"`);
              return false;
            }
            // Core reads only the shape in src/shared/classSchedule.js; keep extra fields in your own data.
            data = normalizeClassSchedule(data, { source: id });
          }
          // Only PolyKit writes snapshot metadata: an addon names one section, and it is recorded as that section's source.
          return Boolean(sharedData?.updateSection?.(key, data, { [`${key}Source`]: id }));
        },
        clear(section) {
          const key = validateSharedSection(id, section);
          if (key === 'schedule') {
            const snap = sharedData?.readSnapshot?.();
            if (snap?.schedule !== undefined && snap.scheduleSource !== id) {
              throw new Error(`Cannot clear "schedule": it belongs to "${snap.scheduleSource || 'manual'}", not "${id}".`);
            }
          }
          return Boolean(sharedData?.updateSection?.(key, null));
        },
      },
      /**
       * Shows a desktop alert. opts.category: one of your manifest `notifications`, so the alert follows its switch
       * in Settings → Notifications (and PolyKit's own alerts switch). opts.once: a short key; an alert with a key
       * that was already used is not shown again. opts.onClick runs when the person clicks it, once PolyKit is in
       * front. Returns true when the alert went out.
       */
      notify(title, body, opts = {}) {
        try {
          const category = opts?.category ? String(opts.category) : '';
          const type = category ? (manifest.notifications || []).find((n) => n.id === category) : null;
          if (category && !type) throw new Error(`"${category}" is not in this addon's manifest notifications`);
          const once = opts?.once ? String(opts.once).slice(0, 120) : '';
          const res = notify?.(String(title || manifest.name), String(body || ''), {
            addonId: id,
            category,
            defaultOn: type ? type.default !== false : true,
            once,
            onClick: whenClicked(opts?.onClick),
          });
          return res !== false;
        } catch (err) {
          if (/manifest notifications/.test(err?.message || '')) throw err;
          return false;
        }
      },
      /** Adds an item to the macOS menu bar menu ('tray'), the View menu ('view') or both. */
      menu: {
        add({ label, view = '', url = '', where = 'tray', after = '' } = {}) {
          const item = { addonId: id, label: String(label || '').slice(0, 60), view: String(view || ''), url: String(url || ''), where };
          if (/^[a-z][a-z0-9-]{0,40}$/.test(String(after || ''))) item.after = String(after);
          if (!item.label || (!/^[a-z][a-z0-9-]{0,40}$/.test(item.view) && !/^https:\/\//i.test(item.url))) {
            throw new Error('menu.add needs a label and a view id or an https:// link');
          }
          if (!item.view) item.view = undefined;
          if (!item.url) item.url = undefined;
          menu.push(item);
          onMenuChanged?.();
          return () => {
            const at = menu.indexOf(item);
            if (at < 0) return;
            menu.splice(at, 1);
            onMenuChanged?.();
          };
        },
      },
      /** Electron objects for addons that need their own sessions or windows (for example single sign-on). */
      electron,
      store: {
        getUserDataDir: () => store.getUserDataDir(),
        /** A copy of a top-level config.json key PolyKit does not use (left by an older build or a fork), or null. */
        legacyConfig: (key) => (typeof store.readForeignConfig === 'function' ? store.readForeignConfig(key) : null),
        /** Rewrites config.json through PolyKit's own store, dropping every key it does not use. Returns the dropped keys. */
        clearLegacyConfig: (keys) => (typeof store.dropForeignConfig === 'function' ? store.dropForeignConfig(keys) : []),
      },
    };
    // Notes, decks, cards, review history, attachments, imported calendars and tasks: read, write and observe
    // (src/services/content/api.js). tasks.list and study.decks/deck stay as they were.
    const platformApi = platform().apiFor(id, entry.cleanups);
    // Entries in the Import and Export menus (main/addonTransfers.js).
    api.content = {
      addImporter: (def) => {
        const off = transfers.addImporter(id, def);
        entry.cleanups.push(off);
        return off;
      },
      addExporter: (def) => {
        const off = transfers.addExporter(id, def);
        entry.cleanups.push(off);
        return off;
      },
    };
    api.links = {
      /** fn({ path, query }) runs for polykit://addon/<id>/<path>?<query>, once the person agrees. */
      handle(fn) {
        if (typeof fn !== 'function') throw new Error('links.handle needs a function');
        linkHandlers.set(id, fn);
        const off = () => {
          if (linkHandlers.get(id) === fn) linkHandlers.delete(id);
        };
        entry.cleanups.push(off);
        return off;
      },
    };
    api.addons = installedAddonsApi({ list, side: () => storeSide, listeners: addonsChanged, cleanups: entry.cleanups, putData, placed: arrivals.placed, loadData, joinData: joinSaved, newcomers, use });
    api.backup = platform().backupFor(id, (file) => confinedDataPath(api.dataDir, file), entry.manifest.name);
    const { tasks: taskContent, ...rest } = platformApi;
    Object.assign(api, rest);
    Object.assign(api.tasks, taskContent);
    return api;
  }

  /** Reads one installed addon's folder into `entries`. */
  function loadEntry(name, switchedOff = readDisabled()) {
    const dir = path.join(addonsDir, name);
    if (name.startsWith('.') || !ADDON_ID_RE.test(name) || !fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return null;
    const entry = { manifest: null, dir, status: 'error', error: '', module: null, handlers: new Map(), cleanups: [], api: null };
    try {
      const manifest = normalizeManifest(readJson(path.join(dir, 'addon.json'), null));
      if (manifest.id !== name) throw new Error('The addon folder does not match its id.');
      entry.manifest = manifest;
      const unmet = unmetRequirement(manifest, { appVersion, platform: process.platform });
      if (unmet) throw new Error(unmet);
      entry.status = disabled || switchedOff.has(manifest.id) ? 'off' : 'active';
    } catch (err) {
      entry.error = err?.message || String(err);
      entry.manifest = entry.manifest || { id: name, name, version: '', description: '', renderer: { scripts: [], styles: [] } };
    }
    entries.set(name, entry);
    return entry;
  }

  function loadAll() {
    entries.clear();
    const switchedOff = readDisabled();
    if (!fs.existsSync(addonsDir)) return [];
    for (const name of fs.readdirSync(addonsDir).sort()) loadEntry(name, switchedOff);
    for (const dir of readDevLinks(addonsDir)) {
      const entry = { manifest: null, dir, dev: true, status: 'error', error: '', module: null, handlers: new Map(), cleanups: [], api: null };
      let id = '';
      try {
        const manifest = normalizeManifest(readJson(path.join(dir, 'addon.json'), null));
        id = manifest.id;
        entry.manifest = manifest;
        const unmet = unmetRequirement(manifest, { appVersion, platform: process.platform });
        if (unmet) throw new Error(unmet);
        entry.status = disabled || switchedOff.has(manifest.id) ? 'off' : 'active';
      } catch (err) {
        entry.error = err?.message || String(err);
        id = id || path.basename(dir).toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/^[^a-z]+/, '') || 'dev-addon';
        entry.manifest = entry.manifest || { id, name: path.basename(dir), version: '', description: '', renderer: { scripts: [], styles: [] } };
      }
      if (ADDON_ID_RE.test(id)) entries.set(id, entry);
    }
    registerShortcuts();
    return list();
  }

  // Running addons' shortcuts join the one shortcut list before the shortcut service starts (src/shared/shortcuts.js).
  function registerShortcuts() {
    const running = [...entries.values()].filter((e) => e.status === 'active').map((e) => ({
      id: e.manifest.id,
      name: e.manifest.name,
      shortcuts: e.manifest.shortcuts || [],
    }));
    for (const e of entries.values()) e.notices = [];
    for (const problem of shortcutRegistry.setAddonActions(running)) {
      const e = entries.get(problem.addonId);
      if (e) e.notices.push(problem.message);
    }
    return running;
  }

  // A failed start can leave an addon's activate() running. From rollback on, every api member it calls throws, so
  // late code cannot register hooks or write data for an addon that is not running. Electron objects pass as they are.
  function revocableApi(api, entry) {
    const proxies = new WeakMap();
    const guard = (value, owner) => {
      if (typeof value === 'function') {
        return function revocableMember(...args) {
          if (entry.revoked) throw new Error(`Addon "${entry.manifest.id}" is not running`);
          return value.apply(owner === undefined ? this : owner, args);
        };
      }
      if (!value || typeof value !== 'object') return value;
      if (!proxies.has(value)) {
        proxies.set(value, new Proxy(value, {
          get: (target, prop) => (target === api && prop === 'electron' ? target[prop] : guard(target[prop], target)),
        }));
      }
      return proxies.get(value);
    };
    return guard(api);
  }

  function rollbackEntry(entry) {
    entry.revoked = true;
    entry.handlers.clear();
    for (const off of (entry.cleanups || []).splice(0)) {
      try { off(); } catch { /* best-effort rollback */ }
    }
  }

  async function activate(entry) {
    if (entry.status !== 'active' || !entry.manifest.main) return;
    let timer = null;
    try {
      const file = path.join(entry.dir, ...entry.manifest.main.split('/'));
      const mod = require(file);
      entry.module = mod;
      entry.api = revocableApi(createApi(entry), entry);
      if (typeof mod.activate === 'function') {
        await Promise.race([
          Promise.resolve(mod.activate(entry.api)),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error('activate timed out')), ACTIVATE_TIMEOUT_MS);
          }),
        ]);
      }
    } catch (err) {
      rollbackEntry(entry);
      entry.status = 'error';
      entry.error = `Could not start: ${err?.message || err}`;
      logLine('error', entry.manifest.id, 'activate failed', err?.stack || err);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function activateAll() {
    for (const id of arrivals.ids()) if (entries.has(id)) arrivals.settle(id); // nothing runs yet
    for (const entry of [...entries.values()]) await activate(entry);
  }

  /** Whether an addon can stop while PolyKit runs. Only its own deactivate() can end timers or windows it made itself. */
  const canStop = (entry) => !entry || entry.status !== 'active' || !entry.module || typeof entry.module.deactivate === 'function';

  /** Stops one addon and takes back all it registered. False when it did not stop properly. */
  async function stop(entry) {
    const id = entry.manifest.id;
    let timer = null;
    let clean = true;
    if (entry.status === 'active' && entry.module) {
      try {
        await Promise.race([
          Promise.resolve(entry.module.deactivate?.()),
          new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('deactivate timed out')), STOP_TIMEOUT_MS); }),
        ]);
      } catch (err) {
        clean = false;
        logLine('warn', id, 'deactivate failed', err?.message || err);
      }
      clearTimeout(timer);
    }
    rollbackEntry(entry);
    entry.status = 'off';
    signOutHandlers.delete(id);
    if (menu.some((it) => it.addonId === id)) {
      for (let i = menu.length - 1; i >= 0; i -= 1) if (menu[i].addonId === id) menu.splice(i, 1);
      onMenuChanged?.();
    }
    // The next version's files are read from disk again.
    let root = entry.dir;
    try { root = fs.realpathSync(entry.dir); } catch { /* already gone */ }
    for (const file of Object.keys(require.cache)) if (file.startsWith(root + path.sep) || file.startsWith(entry.dir + path.sep)) delete require.cache[file];
    return clean;
  }

  const windowFiles = (m) => Object.values(m?.windows || {}).some((w) => w?.scripts?.length || w?.styles?.length);
  const pageFiles = (m) => Boolean(m?.renderer?.scripts?.length || m?.renderer?.styles?.length || m?.shortcuts?.length || m?.notifications?.length);
  let changing = Promise.resolve();

  /** Addons that want a word before a new one starts for the first time (api.addons.beforeFirstStart). */
  const newcomers = new Set();
  async function greet(id) {
    let timer = null;
    const all = [...newcomers].map(async (fn) => fn(id));
    await Promise.race([
      Promise.allSettled(all).then((done) => { for (const d of done) if (d.status === 'rejected') logLine('error', id, 'beforeFirstStart', d.reason?.message || d.reason); }),
      new Promise((resolve) => { timer = setTimeout(resolve, FIRST_START_MS); }),
    ]);
    clearTimeout(timer);
  }

  /**
   * Puts what is waiting for one addon (an install, update, removal or switch) into effect now. Resolves to
   * { live, page }: `live` is false when it has to wait for the next start; `page` says what the app page should do:
   * 'load' (an addon it has not run yet), 'reload' (one it has) or ''.
   */
  function applyNow(id) {
    const run = async () => {
      const old = entries.get(id);
      if (disabled || old?.dev || !canStop(old)) return { live: false, page: '' };
      const wasRunning = old?.status === 'active';
      if (old && !(await stop(old))) return { live: false, page: 'reload' };
      if (readPending().remove.includes(id)) deleteAddon(id);
      let failed = '';
      if (fs.existsSync(stagedFile(id))) failed = unpack(`${id}.pkaddon`).error || '';
      entries.delete(id);
      const entry = loadEntry(id);
      registerShortcuts();
      if (!old && entry) await greet(id);
      if (entry) await activate(entry);
      const running = entry?.status === 'active';
      if ((wasRunning && windowFiles(old.manifest)) || (running && windowFiles(entry.manifest))) {
        const main = getMainWindow();
        // Desktop Kip and his panel run addon files of their own.
        for (const win of allWindows()) if (win !== main && !win.isDestroyed?.() && /\/kipP(?:et|anel)\.html/.test(win.webContents?.getURL?.() || '')) win.webContents.reload();
      }
      const page = wasRunning && pageFiles(old.manifest) ? 'reload' : running && pageFiles(entry.manifest) ? 'load' : '';
      return { live: true, page, ...(failed || entry?.error ? { error: failed || entry.error } : {}) };
    };
    // One change at a time.
    const next = changing.then(run, run);
    changing = next.catch(() => {});
    return next;
  }

  /** Whether quitting has an addon to wait for. */
  const needsStopping = () => [...entries.values()].some((entry) => typeof entry.module?.deactivate === 'function');

  async function deactivateAll(limitMs = 3000) {
    const stops = [...entries.values()].map(async (entry) => entry.module?.deactivate?.());
    let timer = null;
    await Promise.race([Promise.allSettled(stops), new Promise((resolve) => { timer = setTimeout(resolve, limitMs); })]);
    clearTimeout(timer);
  }

  function list() {
    const pending = readPending();
    const byId = [...entries.values()].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));
    const staged = fs.existsSync(stagedDir) ? fs.readdirSync(stagedDir).filter((n) => n.endsWith('.pkaddon')) : [];
    const out = [];
    const off = readDisabled();
    const from = origins.all();
    const links = linksAllowed(store.getUserDataDir());
    for (const entry of byId) {
      const m = entry.manifest;
      const enabled = !off.has(m.id);
      out.push({
        id: m.id,
        name: m.name,
        version: m.version,
        description: m.description,
        author: m.author || '',
        homepage: m.homepage || '',
        logo: logoFromFolder(entry.dir, m),
        // Compared with an update's, so PolyKit asks before one that adds or reaches more.
        facts: factsOf(m),
        source: from[m.id] || '',
        status: entry.status,
        enabled,
        pendingToggle: !disabled && entry.status !== 'error' && enabled !== (entry.status === 'active'),
        error: entry.error,
        notices: [...(failedInstalls.has(m.id) ? [`The new version could not be installed: ${failedInstalls.get(m.id)}`] : []), ...(entry.notices || [])],
        provides: fileSources.list().filter((x) => x.addonId === m.id).map((x) => x.id),
        pendingRemoval: pending.remove.includes(m.id),
        pendingUpdate: staged.includes(`${m.id}.pkaddon`),
        // Whether a change can happen now, or has to wait for PolyKit's next start.
        stops: !disabled && !entry.dev && canStop(entry),
        linksAllowed: links.includes(m.id),
        dev: Boolean(entry.dev),
        ...(entry.dev ? { dir: entry.dir } : {}),
      });
    }
    for (const [id, error] of failedInstalls) {
      if (entries.has(id) || staged.includes(`${id}.pkaddon`)) continue;
      out.push({ id, name: id, version: '', description: '', author: '', homepage: '', logo: '', source: from[id] || '', status: 'error', error: `Could not be installed: ${error}`, notices: [] });
    }
    for (const name of staged) {
      const id = name.replace(/\.pkaddon$/, '');
      if (entries.has(id)) continue;
      let manifest = null;
      let logo = '';
      try {
        const pkg = parsePackage(fs.readFileSync(path.join(stagedDir, name)), { appVersion, platform: process.platform });
        manifest = pkg.manifest;
        logo = describeAddon(pkg).logo;
      } catch {
        // shown as a pending install without details
      }
      out.push({
        id,
        name: manifest?.name || id,
        version: manifest?.version || '',
        description: manifest?.description || '',
        author: manifest?.author || '',
        homepage: manifest?.homepage || '',
        logo,
        source: from[id] || '',
        status: 'pending',
        error: '',
        pendingRemoval: false,
        pendingUpdate: false,
        pendingInstall: true,
      });
    }
    return out;
  }

  const toBuffer = (bytes) => (Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes || []));
  /** What an uploaded .pkaddon is, for the install sheet. Nothing is written. */
  function describe(bytes) {
    return { success: true, addon: describeAddon(parsePackage(toBuffer(bytes), { appVersion, platform: process.platform })) };
  }

  /**
   * Checks a .pkaddon and stages it for applyNow() or the next start. `expectId` refuses a file that is another addon; `source` is the
   * list it came from ('' for a file the person picked).
   */
  function stage(bytes, { expectId = '', source = '' } = {}) {
    const buf = toBuffer(bytes);
    const pkg = parsePackage(buf, { appVersion, platform: process.platform });
    if (expectId && pkg.manifest.id !== expectId) throw new Error('The downloaded file is a different addon.');
    fs.mkdirSync(stagedDir, { recursive: true });
    writeFileAtomic(stagedFile(pkg.manifest.id), buf);
    origins.set(pkg.manifest.id, source);
    const pending = readPending();
    if (pending.remove.includes(pkg.manifest.id)) writePending({ remove: pending.remove.filter((x) => x !== pkg.manifest.id) });
    const existing = entries.get(pkg.manifest.id);
    return {
      success: true,
      restartRequired: true,
      update: Boolean(existing),
      addon: { id: pkg.manifest.id, name: pkg.manifest.name, version: pkg.manifest.version, description: pkg.manifest.description },
    };
  }

  function markRemove(id) {
    if (!ADDON_ID_RE.test(String(id))) return { success: false, message: 'Unknown addon.' };
    failedInstalls.delete(id);
    fs.rmSync(stagedFile(id), { force: true });
    if (entries.has(id)) {
      const pending = readPending();
      pending.remove.push(id);
      writePending(pending);
    } else {
      origins.set(id);
    }
    return { success: true, restartRequired: entries.has(id) };
  }

  function cancelRemove(id) {
    const pending = readPending();
    writePending({ remove: pending.remove.filter((x) => x !== id) });
    return { success: true };
  }

  /**
   * What each running addon brings to a page. No window name: the app page. 'kipPet' or 'kipPanel': that window's
   * scripts and styles from the manifest's `windows` (only addons that bring something to it are listed).
   */
  function rendererAddons(windowName = '') {
    const out = [];
    for (const entry of entries.values()) {
      if (entry.status !== 'active') continue;
      const m = entry.manifest;
      const url = (rel) => `${ADDON_SCHEME}://${m.id}/${rel.split('/').map(encodeURIComponent).join('/')}`;
      if (windowName) {
        const w = m.windows?.[windowName];
        if (w && (w.scripts.length || w.styles.length)) out.push({ id: m.id, name: m.name, version: m.version, scripts: w.scripts.map(url), styles: w.styles.map(url) });
        continue;
      }
      // Every running addon is listed, so the window's shortcut list matches this one even for an addon with no page files.
      out.push({
        id: m.id,
        name: m.name,
        version: m.version,
        scripts: m.renderer.scripts.map(url),
        styles: m.renderer.styles.map(url),
        shortcuts: m.shortcuts || [],
        notifications: m.notifications || [],
      });
    }
    return out;
  }

  async function invoke(id, name, args) {
    const entry = entries.get(String(id));
    if (!entry || entry.status !== 'active') return { success: false, message: 'This addon is not running.' };
    const fn = entry.handlers.get(String(name));
    if (!fn) return { success: false, message: `The addon has no "${name}" action.` };
    return fn(...(Array.isArray(args) ? args : []));
  }

  function registerIpc(ipcMain) {
    ipcMain.handle('addons:list', () => {
      return { success: true, addons: list(), safeMode: disabled };
    });
    ipcMain.handle('addons:revokeLinks', (_e, id) => {
      forgetLinks(store.getUserDataDir(), String(id || ''));
      return { success: true };
    });
    ipcMain.handle('addons:describe', (_e, bytes) => {
      try {
        return describe(bytes);
      } catch (err) {
        return { success: false, message: err?.message || String(err) };
      }
    });
    ipcMain.handle('addons:cancelRemove', (_e, id) => cancelRemove(String(id || '')));
    ipcMain.handle('addons:restart', () => {
      if (typeof relaunch === 'function') relaunch();
      return { success: true };
    });
    ipcMain.handle('addons:renderer', async (_e, windowName, only = '') => {
      const name = ADDON_WINDOWS.includes(String(windowName || '')) ? String(windowName) : '';
      if (name) return { success: true, addons: rendererAddons(name) };
      // The app window forgets removed addons' page storage before any addon script runs; it asks once per start.
      const forgetStorage = readForget();
      if (forgetStorage.length) fs.rmSync(forgetFile(), { force: true });
      if (!only) {
        pageStarted = false;
        takesStorage.clear();
        for (const id of [...use.open]) setInUse(id, false);
      }
      const arrivedStorage = await settleArrivals(String(only || ''));
      pageStarted = true;
      return { success: true, addons: rendererAddons(''), forgetStorage, arrivedStorage };
    });
    ipcMain.handle('addons:inUse', (_e, id, open) => setInUse(String(id || ''), Boolean(open)));
    ipcMain.handle('addons:storagePlaced', (_e, placed) => { arrivals.storagePlaced(placed); pageToDisk(); });
    ipcMain.handle('addons:takesStorage', (_e, id) => { takesStorage.add(String(id || '')); });
    ipcMain.handle('addons:transfers', () => transfers.list());
    const transfer = (run) => async (_e, id, name, ids) => {
      try {
        return await run(String(id || ''), String(name || ''), ids);
      } catch (err) {
        logLine('error', String(id || ''), name, err?.message || err);
        return { success: false, message: err?.message || String(err) };
      }
    };
    ipcMain.handle('addons:runImport', transfer(transfers.runImport));
    ipcMain.handle('addons:runExport', transfer(transfers.runExport));
    // The same content API for app scripts, which reach it only through here.
    ipcMain.handle('addons:content', async (_e, id, group, method, args) => {
      try {
        const addonId = String(id || '');
        if (entries.get(addonId)?.status !== 'active') throw new Error(`Addon "${addonId}" is not running`);
        return { success: true, result: await platform().invoke(addonId, String(group || ''), String(method || ''), args) };
      } catch (err) {
        return { success: false, message: err?.message || String(err), ...(err?.code ? { code: err.code } : {}) };
      }
    });
    ipcMain.handle('addons:invoke', async (_e, id, name, args) => {
      try {
        const res = await invoke(id, name, args);
        return res === undefined ? null : res;
      } catch (err) {
        logLine('error', id, name, err?.message || err);
        return { success: false, message: err?.message || String(err) };
      }
    });
  }

  /** polykit-addon://<id>/<path> → a file inside that active addon's folder. */
  function resolveAddonUrl(rawUrl) {
    let u;
    try {
      u = new URL(rawUrl);
    } catch {
      return null;
    }
    if (u.protocol !== `${ADDON_SCHEME}:`) return null;
    const entry = entries.get(u.hostname);
    if (!entry || entry.status !== 'active') return null;
    let rel;
    try {
      rel = safeRelPath(decodeURIComponent(u.pathname.replace(/^\/+/, '')));
    } catch {
      return null;
    }
    if (!rel || rel === 'addon.json' || rel === entry.manifest.main || rel === entry.manifest.mcp) return null;
    const mainDir = entry.manifest.main && entry.manifest.main.includes('/') ? `${entry.manifest.main.split('/')[0]}/` : '';
    const mcpDir = entry.manifest.mcp && entry.manifest.mcp.includes('/') ? `${entry.manifest.mcp.split('/')[0]}/` : '';
    if ((mainDir && rel.startsWith(mainDir)) || (mcpDir && rel.startsWith(mcpDir))) return null;
    const root = path.resolve(entry.dir);
    const file = path.resolve(root, ...rel.split('/'));
    if (!file.startsWith(root + path.sep)) return null;
    try {
      const realRoot = fs.realpathSync(root);
      const realFile = fs.realpathSync(file);
      if (!realFile.startsWith(realRoot + path.sep)) return null;
      return realFile;
    } catch {
      return null;
    }
  }

  function handleProtocol(protocol) {
    protocol?.handle?.(ADDON_SCHEME, async (request) => {
      const deny = (status) => new Response('Not found', { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
      const from = request.headers?.get?.('origin') || request.headers?.get?.('referer') || '';
      if (/^https?:/i.test(from)) return deny(403);
      const file = resolveAddonUrl(request.url);
      const type = file && MIME[path.extname(file).toLowerCase()];
      if (!type) return deny(404);
      try {
        const whole = fs.readFileSync(file);
        const range = parseRange(request.headers?.get?.('range'), whole.length);
        if (range === false) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${whole.length}` } });
        const body = range ? whole.subarray(range[0], range[1] + 1) : whole;
        return new Response(body, {
          status: range ? 206 : 200,
          headers: {
            'content-type': type,
            'x-content-type-options': 'nosniff',
            'cache-control': 'no-store',
            'accept-ranges': 'bytes', // so sounds can be seeked
            'access-control-allow-origin': '*', // fonts are loaded across origins
            ...(range ? { 'content-range': `bytes ${range[0]}-${range[1]}/${whole.length}` } : {}),
          },
        });
      } catch {
        return deny(404);
      }
    });
  }

  /** MCP modules of active addons (for the embedded and the stand-alone MCP server). */
  /**
   * `pkaddon dev` writes <userData>/addons/.dev-reload ({ id, kind }) after each saved change to a linked folder:
   * 'renderer' reloads the app page, 'restart' restarts PolyKit (needed for main and MCP modules). A folder
   * PolyKit has not loaded yet is only loaded after the person agrees.
   */
  function watchDev() {
    let watcher = null;
    let timer = null;
    let lastAt = 0;
    const reloadPath = path.join(addonsDir, '.dev-reload');
    const act = async () => {
      let req = null;
      try {
        req = JSON.parse(fs.readFileSync(reloadPath, 'utf8'));
      } catch {
        return;
      }
      if (!req || Number(req.at) <= lastAt) return;
      lastAt = Number(req.at) || Date.now();
      const entry = entries.get(String(req.id || ''));
      const win = getMainWindow();
      if (req.kind === 'unlink') {
        // Back to the installed copy (if any) only when PolyKit had loaded the folder.
        if (entry?.dev && typeof relaunch === 'function') relaunch();
        return;
      }
      if (entry?.dev && req.kind === 'renderer' && win && !win.isDestroyed?.()) {
        logLine('info', 'dev reload', entry.manifest.id);
        win.webContents.reloadIgnoringCache();
        return;
      }
      if (entry?.dev && typeof relaunch === 'function') {
        logLine('info', 'dev restart', entry.manifest.id);
        relaunch();
        return;
      }
      // A new link (or a link to a folder that replaced an installed addon): ask first.
      const dialog = electron?.dialog;
      if (!dialog || typeof relaunch !== 'function') return;
      const res = await dialog.showMessageBox(win && !win.isDestroyed?.() ? win : undefined, {
        type: 'question',
        buttons: ['Restart PolyKit', 'Not now'],
        defaultId: 0,
        cancelId: 1,
        message: `Load the addon "${String(req.id || 'addon')}" from its folder?`,
        detail: `pkaddon dev linked ${String(req.dir || 'a folder')} for development. PolyKit restarts to load it, then reloads by itself each time you save a change.`,
      }).catch(() => ({ response: 1 }));
      if (res.response === 0) relaunch();
    };
    try {
      fs.mkdirSync(addonsDir, { recursive: true });
      watcher = fs.watch(addonsDir, (_event, file) => {
        if (file && String(file) !== '.dev-reload') return;
        clearTimeout(timer);
        timer = setTimeout(() => act().catch(() => {}), 150);
      });
      watcher.on('error', () => {});
    } catch (err) {
      logLine('warn', 'dev watch', err?.message || err);
    }
    return () => {
      clearTimeout(timer);
      watcher?.close();
    };
  }

  function mcpModules() {
    const out = [];
    for (const entry of entries.values()) {
      if (entry.status === 'active' && entry.manifest.mcp) {
        out.push({ id: entry.manifest.id, name: entry.manifest.name, file: path.join(entry.dir, ...entry.manifest.mcp.split('/')) });
      }
    }
    return out;
  }

  /** Settings → Clear All Credentials ('all') or one addon's sign-ins ('addon:<id>'): runs the addons' onSignOut. */
  async function signedOut(target = 'all') {
    const mode = String(target || 'all').toLowerCase();
    for (const [addonId, fns] of signOutHandlers) {
      if (entries.get(addonId)?.status !== 'active') continue;
      if (mode !== 'all' && mode !== `addon:${addonId}`) continue;
      const scope = mode === 'all' ? 'all' : 'account';
      for (const fn of fns) {
        try {
          await fn({ scope, addonId });
        } catch (err) {
          logLine('warn', `[addon:${addonId}]`, `onSignOut failed: ${err?.message || err}`);
        }
      }
    }
  }

  function setUpdates(next) {
    updates = next;
    for (const entry of updateListeners.splice(0)) entry.off = updates.onStatus(entry.fn);
  }

  return {
    addonsDir,
    setUpdates,
    disabled,
    signedOut,
    connectStore,
    tellAddonsChanged,
    loadDataWhenClosed,
    applyPending,
    loadAll,
    activateAll,
    deactivateAll,
    needsStopping,
    list,
    describe,
    stage,
    applyNow,
    origins,
    markRemove,
    cancelRemove,
    setEnabled,
    rendererAddons,
    invoke,
    registerIpc,
    resolveAddonUrl,
    handleProtocol,
    mcpModules,
    watchDev,
    addNotice,
    linkHandler,
    menuItems: () => menu.filter((it) => entries.get(it.addonId)?.status === 'active').map((it) => ({ ...it })),
    fileSources,
    netHeaderRules,
    importSources: () => [...importSources.values()].map(({ key, id, addonId, label, description }) => ({ key, id, addonId, label, description })),
    getQuestionParser: (format, qtype) => questionParsers.get(`${String(format || '').toLowerCase()}:${String(qtype || '').toLowerCase()}`)?.parser || null,
    /** Started without addons, for one session. */
    isOff: () => disabled,
    _entries: entries,
  };
}

/** Reads active addons' MCP modules straight from disk (used by the stand-alone MCP server). */
function readDisabledIds(addonsDir) {
  try {
    const ids = JSON.parse(fs.readFileSync(path.join(addonsDir, '.disabled.json'), 'utf8'));
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string' && ADDON_ID_RE.test(id)) : [];
  } catch {
    return [];
  }
}

function listActiveAddonManifests(userDataDir, { appVersion = '999.0.0', env = process.env } = {}) {
  if (String(env.POLYKIT_ADDONS || '').toLowerCase() === 'off') return [];
  const dir = path.join(userDataDir, 'addons');
  const out = [];
  if (!fs.existsSync(dir)) return out;
  const off = new Set(readDisabledIds(dir));
  for (const name of fs.readdirSync(dir).sort()) {
    if (name.startsWith('.') || !ADDON_ID_RE.test(name)) continue;
    try {
      const root = path.join(dir, name);
      const manifest = normalizeManifest(readJson(path.join(root, 'addon.json'), null));
      if (manifest.id !== name || unmetRequirement(manifest, { appVersion, platform: process.platform })) continue;
      out.push({ manifest, root });
    } catch {
      // skip broken addons
    }
  }
  for (const linked of readDevLinks(dir)) {
    try {
      const manifest = normalizeManifest(readJson(path.join(linked, 'addon.json'), null));
      if (unmetRequirement(manifest, { appVersion, platform: process.platform })) continue;
      const i = out.findIndex((m) => m.manifest.id === manifest.id);
      if (i >= 0) out.splice(i, 1);
      out.push({ manifest, root: linked });
    } catch {
      // skip broken links
    }
  }
  return out.filter((m) => !off.has(m.manifest.id));
}

function listAddonMcpModules(userDataDir, opts = {}) {
  return listActiveAddonManifests(userDataDir, opts)
    .filter(({ manifest }) => Boolean(manifest.mcp))
    .map(({ manifest, root }) => ({ id: manifest.id, name: manifest.name, file: path.join(root, ...manifest.mcp.split('/')) }));
}

function listAddonQuestionTypes(userDataDir, opts = {}) {
  const out = [];
  const seen = new Set();
  for (const { manifest } of listActiveAddonManifests(userDataDir, opts)) {
    for (const qt of manifest.questionTypes || []) {
      if (seen.has(qt.type)) continue;
      seen.add(qt.type);
      out.push({ ...qt, addonId: manifest.id, addonName: manifest.name });
    }
  }
  return out;
}

module.exports = { createAddonHost, listAddonMcpModules, listAddonQuestionTypes, readTasks, readDecks, readDeck, readAddonDataJson, writeAddonDataJson, deleteAddonDataFile, addonCache, ADDON_SCHEME, ADDON_PRIVILEGE };
