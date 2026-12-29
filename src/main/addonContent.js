'use strict';

// The content platform in the desktop app: the data API each addon gets, beforeSave checks for every save the app
// makes, and the watcher that turns new journal records (from any process) into onChange calls and window refreshes.
const fs = require('fs');
const { createChangeJournal } = require('../services/content/journal');
const { createSaveGateway, checkedPatch } = require('../services/content/gateway');
const { createContentApi } = require('../services/content/api');
const context = require('../services/content/context');
const { createContentSnapshot, WHOLE_ITEMS } = require('../services/content/snapshot');
const backups = require('../services/backupService');

/** Which journal entities each api.<name>.onChange hears. */
const ENTITIES = Object.freeze({
  notes: ['page', 'notebook', 'journal'],
  decks: ['deck'],
  cards: ['card'],
  progress: ['progress', 'review'],
  tasks: ['task'],
  reviews: ['review', 'exam'],
  documents: ['document'],
  exams: ['exam'],
  stars: ['star'],
  calendars: ['calendar'],
  today: ['today'],
  timetable: ['timetable'],
  kip: ['kip'],
});
const BEFORE_SAVE = Object.freeze({ notes: 'page', decks: 'deck', cards: 'card', tasks: 'task' });
// What app scripts may call over IPC: <group>.<method>.
const RENDERER_METHODS = Object.freeze({
  notes: ['tree', 'journalDays', 'read', 'readJournal', 'create', 'createAs', 'write', 'writeJournal', 'update', 'place', 'materials', 'setMaterials', 'remove', 'restore'],
  decks: ['read', 'create', 'createAs', 'importCards', 'update', 'remove', 'restore'],
  cards: ['read', 'create', 'createAs', 'update', 'remove'],
  tasks: ['read', 'create', 'createAs', 'update', 'remove'],
  progress: ['read', 'write'],
  reviews: ['list', 'append'],
  attachments: ['read', 'add'],
  documents: ['list', 'read', 'write', 'readFile', 'hasFile', 'addFile'],
  calendar: ['events'],
  exams: ['read', 'write'],
  stars: ['list', 'set'],
  calendars: ['list', 'write', 'remove'],
  today: ['read', 'write', 'readNote', 'writeNote', 'removeNote', 'widgets', 'writeWidget', 'removeWidget'],
  timetable: ['read', 'write'],
  changes: ['cursor', 'since'],
});
const WATCH_DEBOUNCE_MS = 120;
const CHECK_LIMIT = 200; // items checked after one batch of changes, so a large import stays quick
const CHECK_KINDS = Object.freeze({ card: 'card', deck: 'deck', task: 'task', page: 'page', journal: 'page' });

function createAddonContent({ dataDir, stores, getMainWindow = () => null, getWindows = () => [], preferences = null, log = null, onNotice = null, appVersion = '' }) {
  const journal = createChangeJournal({ dataDir });
  const listeners = new Set(); // { addonId, entities, fn }
  const gateway = createSaveGateway({
    log: (message) => log?.warn?.('addons', message),
    onDisabled: (addonId, message) => onNotice?.(addonId, message),
  });
  const snapshot = createContentSnapshot({ dataDir, appVersion, log });
  const contentFor = (addonId) => createContentApi({ addonId, stores, gateway, journal, snapshot });

  /** api.backup for one addon: paths are relative to its data folder (`resolve` keeps them there). */
  function backupFor(addonId, resolve, addonName) {
    return {
      /** Writes a content-only backup into the addon's data folder. */
      async create(name = 'backup.pkbackup') {
        const file = resolve(name);
        await snapshot.write(file);
        return { file: String(name), bytes: fs.statSync(file).size };
      },
      /** Offers a backup from the addon's data folder to the person, who decides whether to restore it. */
      async stage(name) {
        return offerBackup(resolve(name), backups.CONTENT_ITEMS, addonName || addonId);
      },
      /** Keeps a copy of everything but the addons themselves, and answers its id. */
      async saveAll() {
        return { id: await snapshot.saveAll(addonId) };
      },
      /** Offers such a copy to the person, who decides whether everything goes back to it. */
      async restoreAll(id) {
        const file = snapshot.wholeFile(addonId, id);
        if (!fs.existsSync(file)) throw new Error('That backup is gone');
        return offerBackup(file, WHOLE_ITEMS, addonName || addonId);
      },
    };
  }
  async function offerBackup(file, allowed, addonName) {
    if (backups.readHeader(file).header.encrypted) throw new Error('Encrypted backups are opened by the person in Settings');
    const win = alive([getMainWindow()])[0];
    if (!win) throw new Error('PolyKit has no window to ask the person in');
    // Never over a restore the person is deciding about, or one already due at the next start.
    if (backups.hasStagedImport({ dataDir })) throw new Error('A restore is already waiting in PolyKit');
    const info = await backups.stageImport({ dataDir, file, allowed });
    win.webContents.send('backup:staged', { addon: addonName, info });
    return { staged: true };
  }

  /** The content members of one main module's api. `cleanups` collects what to undo when the addon stops. */
  function apiFor(addonId, cleanups) {
    const content = contentFor(addonId);
    const api = {};
    for (const [name, group] of Object.entries(content)) api[name] = { ...group };
    if (preferences) api.preferences = preferences.apiFor(cleanups);
    for (const [name, entities] of Object.entries(ENTITIES)) {
      if (!api[name]) continue;
      api[name].onChange = (fn) => {
        if (typeof fn !== 'function') throw new Error('onChange needs a function');
        const listener = { addonId, entities: new Set(entities), fn };
        listeners.add(listener);
        const off = () => listeners.delete(listener);
        cleanups.push(off);
        return off;
      };
    }
    for (const [name, kind] of Object.entries(BEFORE_SAVE)) {
      api[name].beforeSave = (filter, fn) => {
        const off = typeof filter === 'function'
          ? gateway.register(addonId, kind, null, filter)
          : gateway.register(addonId, kind, filter, fn);
        cleanups.push(off);
        return off;
      };
    }
    return api;
  }

  /** One call from an app script: { group, method, args }. */
  async function invoke(addonId, group, method, args = []) {
    if (!Object.hasOwn(RENDERER_METHODS, group) || !RENDERER_METHODS[group].includes(method)) throw new Error(`There is no api.${group}.${method}`);
    const result = await contentFor(addonId)[group][method](...(Array.isArray(args) ? args : []));
    return result === undefined ? null : result;
  }

  /** For PolyKit's own saves: runs the checks and tells the window about any problems. Never refuses the person. */
  async function beforeUserSave(kind, item, { transform = true, origin = 'user' } = {}) {
    const res = await gateway.run(kind, item, { origin, transform });
    if (res.problems.length) {
      for (const win of alive([getMainWindow()])) win.webContents.send('content:problems', { kind, problems: res.problems });
    }
    return res.item;
  }

  const alive = (windows) => windows.filter((win) => win && !win.isDestroyed?.() && win.webContents && !win.webContents.isDestroyed?.());

  /** Tells open windows what changed, unless the person did it in that window. */
  function refreshWindows(records) {
    // What the person did in the window (typing, importing) is already on screen.
    const outside = records.filter((r) => !['user', 'import', 'notes-sync', 'system'].includes(r.origin));
    if (!outside.length) return;
    for (const win of alive([getMainWindow()])) {
      const tasks = outside.filter((r) => ['task', 'star', 'calendar'].includes(r.entity));
      if (tasks.length) win.webContents.send('tasks:changed', { ids: tasks.filter((r) => r.entity === 'task').map((r) => r.id) });
      if (outside.some((r) => ['deck', 'card', 'review', 'progress', 'exam'].includes(r.entity))) win.webContents.send('study:changed', { action: 'content' });
      if (outside.some((r) => r.entity === 'notebook' || (r.entity === 'page' && r.kind !== 'updated'))) win.webContents.send('notebook:changed', { kind: 'tree', id: null });
      if (outside.some((r) => r.entity === 'timetable')) win.webContents.send('schedule:changed');
      if (outside.some((r) => r.entity === 'kip')) win.webContents.send('companion:changed', stores.companion().get().state);
      // Widgets are not here: main/dashboardWatch.js already tells the window about their files.
      for (const r of outside) if (r.entity === 'today' && r.type !== 'widget') win.webContents.send('dashboard:changed', { type: r.type, id: r.id });
      for (const r of outside) if (r.entity === 'document') win.webContents.send('notebook:changed', { kind: 'source', id: r.id, outside: true });
      for (const r of outside) {
        if (r.type === 'materials') win.webContents.send('notebook:changed', { kind: 'materials', id: r.id });
        else if ((r.entity === 'page' && r.kind === 'updated') || r.entity === 'journal') {
          win.webContents.send('notebook:changed', { kind: r.entity, id: r.id, revision: r.revision });
        }
      }
    }
  }

  function dispatch(records) {
    if (!records.length) return;
    refreshWindows(records);
    for (const win of alive(getWindows())) win.webContents.send('addons:change', records);
    for (const listener of listeners) {
      for (const record of records) {
        if (!listener.entities.has(record.entity)) continue;
        try {
          Promise.resolve(listener.fn(structuredClone(record))).catch((err) => log?.warn?.('addons', `${listener.addonId}: onChange failed`, err));
        } catch (err) {
          log?.warn?.('addons', `${listener.addonId}: onChange failed`, err);
        }
      }
    }
  }

  /** The saved item a change record is about, as the checks expect it. */
  function savedItem({ entity, id, deckId }) {
    try {
      if (entity === 'card') return stores.study().getDeck(deckId)?.cards.find((c) => c.id === id);
      if (entity === 'deck') return stores.study().getDeck(id);
      if (entity === 'task') return stores.tasks().listTodos().find((t) => t.id === id);
      const doc = entity === 'page' ? stores.notebook().readPage({ id }) : stores.notebook().readJournal({ date: id });
      return doc && { id, markdown: doc.markdown };
    } catch {
      return null; // gone again
    }
  }

  /**
   * What was saved without passing the checks first (imports, cards made from note text, bulk edits, the stand-alone
   * MCP server) is checked now. Problems are shown; nothing is refused or rewritten.
   */
  async function checkSaved(records) {
    const due = records
      .filter((r) => !r.checked && ['created', 'updated'].includes(r.kind) && CHECK_KINDS[r.entity] && r.type !== 'materials' && gateway.has(CHECK_KINDS[r.entity]))
      .slice(0, CHECK_LIMIT);
    const found = new Map(); // kind -> problems
    for (const record of due) {
      const kind = CHECK_KINDS[record.entity];
      const item = savedItem(record);
      if (!item) continue;
      const res = await gateway.run(kind, item, { origin: record.origin, transform: false, refusable: false });
      if (res.problems.length) found.set(kind, [...(found.get(kind) || []), ...res.problems]);
    }
    for (const [kind, problems] of found) {
      for (const win of alive([getMainWindow()])) win.webContents.send('content:problems', { kind, problems: [...new Set(problems)].slice(0, 10) });
    }
  }

  let seen = null;
  let watcher = null;
  let timer = null;

  /** Hands on every record written since the last check. Resolves once the late checks have run. */
  function check() {
    const unchecked = [];
    try {
      if (seen === null) seen = journal.cursor();
      for (let more = true; more;) {
        const page = journal.since(seen, { limit: 2000 });
        seen = page.cursor;
        more = page.more;
        dispatch(page.changes);
        unchecked.push(...page.changes.filter((r) => !r.checked));
      }
    } catch (err) {
      if (err.code !== 'CURSOR_EXPIRED') log?.warn?.('addons', 'change watch', err);
      seen = journal.cursor();
    }
    return checkSaved(unchecked).catch((err) => log?.warn?.('addons', 'late checks', err));
  }

  function start() {
    if (watcher) return;
    seen = journal.cursor(); // what happened before PolyKit started is read with changes.since()
    try {
      fs.mkdirSync(journal.dir, { recursive: true });
      watcher = fs.watch(journal.dir, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(check, WATCH_DEBOUNCE_MS);
        timer.unref?.();
      });
      watcher.unref?.();
      watcher.on?.('error', () => stop());
    } catch (err) {
      log?.warn?.('addons', 'Could not watch for changes', err);
    }
  }

  function stop() {
    if (timer) clearTimeout(timer);
    timer = null;
    watcher?.close();
    watcher = null;
  }

  return { journal, gateway, snapshot, backupFor, apiFor, invoke, beforeUserSave, check, start, stop, context };
}

/**
 * Runs `next(item)` after the addons' checks. With no checks registered it stays synchronous, so IPC handlers
 * behave exactly as they did without addons.
 */
function withBeforeSave(ctx, kind, item, next, options) {
  const content = ctx.addonContent;
  if (!content) return next(item);
  const save = (checked) => context.run({ checked: true }, () => next(checked));
  if (!content.gateway.has(kind)) return save(item);
  return content.beforeUserSave(kind, item, options).then(save);
}

/** Each card run through the checks, in order. */
async function checkCards(ctx, cards, options) {
  const out = [];
  for (const card of cards) out.push(await ctx.addonContent.beforeUserSave('card', card, options));
  return out;
}

module.exports = { createAddonContent, withBeforeSave, checkedPatch, checkCards, ENTITIES, RENDERER_METHODS };
