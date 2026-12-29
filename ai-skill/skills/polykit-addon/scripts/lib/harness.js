'use strict';

// Runs an addon outside PolyKit: its main module, app scripts, Kip window scripts and MCP module, against
// stand-ins of PolyKit's APIs that check every call the way PolyKit does (same errors, same limits) and
// throw a precise message for any member that does not exist. No other addon is installed here.
//
//   const { loadAddon } = require('<skill>/scripts/lib/harness');
//   const h = await loadAddon(__dirname + '/..');
//   const res = await h.invoke('my-addon:hello', { from: 'test' });
//   const page = h.app.view('my-addon');            // the element api.views.add returned
//   page.querySelector('[data-action=refresh]').click();
//   await h.settle();
//   const report = await h.smoke();                 // opens every view, card, tab, shortcut, tool…
//   await h.close();
//
// It is no browser: no layout, no CSS. For how things look, run the addon in PolyKit (`pkaddon dev`).

const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { createDocument, Event, CustomEvent } = require('./dom');
const { standIns } = require('./browser');
const Catalog = require('./catalog');
const { normalizeManifest, validateAddonCardData } = require('./addonPackage');
const ClassSchedule = require('./shared/classSchedule');
const AddonStorage = require('./shared/addonStorage');
const AnswerCheck = require('./shared/answerCheck');
const StudyQueue = require('./shared/studyQueue');
const { contentMembers } = require('./content');
const { NAMES: preferenceNames } = require('./shared/preferences');
const { joinTables } = require('./shared/kipXp');
const { AsyncLocalStorage } = require('async_hooks');
const KIP = () => require('./shared/kipData');
const KIP_EXTRAS = () => require('./shared/kipExtras');
const { SKILL_DIR, shortcuts: Shortcuts } = require('./paths');

const REF = (f) => path.join(SKILL_DIR, 'references', f);
const BUILTINS = require(REF('builtins.json'));
const NAME_RE = /^[a-zA-Z][a-zA-Z0-9:._-]{0,63}$/;
const OWN_ID = /^[a-z][a-z0-9-]{0,39}$/;
const SAMPLE_NOW = Date.UTC(2026, 8, 7, 9, 0, 0);

class AddonApiError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AddonApiError';
  }
}

// ------------------------------------------------------------------ helpers

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const isPlain = (v) => v && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

/** Electron sends invoke arguments and results with the structured clone algorithm: functions, DOM nodes and class instances fail. */
function ipcClone(value, what) {
  try {
    return value === undefined ? undefined : structuredClone(value);
  } catch (err) {
    throw new AddonApiError(`${what} cannot be sent between the window and the main module: ${String(err.message).replace(/\.$/, '')}. Send plain data (objects, arrays, strings, numbers, booleans, null).`);
  }
}

/** Option keys each API call accepts, read from polykit-addon.d.ts, for "unknown option" warnings. */
const INTERFACE_KEYS = (() => {
  let raw;
  try { raw = fs.readFileSync(REF('polykit-addon.d.ts'), 'utf8'); } catch { return {}; } // optional: no warnings without the .d.ts
  const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const out = {};
  for (const m of src.matchAll(/^interface (\w+)[^{\n]*\{/gm)) {
    let i = m.index + m[0].length;
    let depth = 1;
    let cur = '';
    const members = [];
    for (; i < src.length && depth > 0; i += 1) {
      const c = src[i];
      if ('{(<['.includes(c)) depth += 1;
      if ('})]'.includes(c) || (c === '>' && src[i - 1] !== '=')) depth -= 1;
      if (depth === 0) break;
      if (depth === 1 && (c === ';' || c === '\n')) { members.push(cur.trim()); cur = ''; continue; }
      cur += c;
    }
    members.push(cur.trim());
    if (members.some((x) => /^\[key: string\]/.test(x))) continue; // open shape
    out[m[1]] = members.map((x) => (x.match(/^(?:readonly\s+)?(\w+)\??\s*[:(]/) || [])[1]).filter(Boolean);
  }
  return out;
})();

/** Wraps an API object so that reading a member that does not exist throws a message naming the right one. */
function strict(obj, ctx, chain, { frozen = true } = {}) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Catalog.OPEN[ctx].includes(chain)) return obj;
  const cache = new Map();
  return new Proxy(obj, {
    get(target, prop, receiver) {
      if (typeof prop === 'symbol') return Reflect.get(target, prop, receiver);
      if (prop in target) {
        const v = Reflect.get(target, prop, receiver);
        if (isPlain(v) && !Object.isFrozen(v)) {
          if (!cache.has(prop)) cache.set(prop, strict(v, ctx, `${chain}.${prop}`, { frozen }));
          return cache.get(prop);
        }
        return v;
      }
      // Things JavaScript itself looks up (await, JSON.stringify, util.inspect, String()).
      if (['then', 'toJSON', 'constructor', 'inspect', 'asymmetricMatch', '$$typeof', 'nodeType', 'toString', 'valueOf'].includes(prop)) return undefined;
      throw new AddonApiError(missingMessage(ctx, `${chain}.${prop}`));
    },
    set(target, prop, value) {
      if (frozen) throw new AddonApiError(`Cannot set ${chain}.${String(prop)}: PolyKit's api object is frozen. Keep your own state in your own variables.`);
      target[prop] = value;
      return true;
    },
    has: (target, prop) => prop in target,
    defineProperty(target, prop, desc) {
      if (frozen) throw new AddonApiError(`Cannot define ${chain}.${String(prop)}: PolyKit's api object is frozen.`);
      return Reflect.defineProperty(target, prop, desc);
    },
    deleteProperty(target, prop) {
      if (frozen) throw new AddonApiError(`Cannot delete ${chain}.${String(prop)}: PolyKit's api object is frozen.`);
      return Reflect.deleteProperty(target, prop);
    },
  });
}

function missingMessage(ctx, fullChain) {
  const chain = fullChain.replace(/^[^.]+/, ctx === 'mcp' ? 'opts' : 'api');
  const res = Catalog.lookup(ctx, chain) || { message: `${chain} does not exist`, suggestions: [] };
  if (!res.suggestions || !res.suggestions.length) {
    // Compare with the members at the same depth ("api.widget" → "api.widgets").
    const depth = chain.split('.').length;
    const same = [...new Set(Catalog.paths(ctx).map((p) => p.split('.').slice(0, depth).join('.')).filter((p) => p.split('.').length === depth))];
    res.suggestions = Catalog.suggest(chain, same, 2);
  }
  const parts = [`${res.message}.`];
  if (res.suggestions && res.suggestions.length) parts.push(`Did you mean ${res.suggestions.join(' or ')}?`);
  if (res.otherContext && res.otherContext.length) {
    parts.push(`It exists only in ${res.otherContext.map((o) => Catalog.CONTEXT_FILE[o]).join(' and ')}${res.otherContext.includes('main') ? ': do that work in your main module and call it with api.invoke' : ''}.`);
  }
  parts.push(`Every member: references/api-${ctx}.md.`);
  return parts.join(' ');
}

/** Menus, the note editor, viewers and navigation: kept on `app` for tests to inspect and run. */
function addSurfaces(api, app, addonId) {
  const list = (name, item) => {
    app[name].push(item);
    return () => { app[name] = app[name].filter((x) => x !== item); };
  };
  const own = (value, label) => {
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(String(value || ''))) throw new AddonApiError(`${label} id must be lower-case letters, digits and dashes`);
    return `${addonId}:${value}`;
  };
  const ACTION_KINDS = ['page', 'notebook', 'deck', 'card', 'task', 'selection'];
  api.content = {
    addBlock(def = {}) {
      const key = own(def.lang, 'content.addBlock: lang');
      if (typeof def.render !== 'function') throw new AddonApiError('content.addBlock needs render(el, source)');
      if (app.blocks.has(key)) throw new AddonApiError(`content.addBlock: "${def.lang}" is already added`);
      app.blocks.set(key, def);
      return () => app.blocks.delete(key);
    },
    addAction(def = {}) {
      const on = (Array.isArray(def.on) ? def.on : [def.on]).map(String);
      if (on.some((k) => !ACTION_KINDS.includes(k))) throw new AddonApiError(`content.addAction: on is one or more of ${ACTION_KINDS.join(', ')}`);
      if (typeof def.run !== 'function') throw new AddonApiError('content.addAction needs run({ kind, ids, text })');
      return list('actions', { ...def, on, key: own(def.id, 'content.addAction') });
    },
  };
  api.editor = {
    addSuggestion(def = {}) {
      const char = String(def.char || '');
      if (!char || char.length > 3 || /\s/.test(char)) throw new AddonApiError('editor.addSuggestion: char is 1 to 3 characters without spaces');
      if (['/', '[[', '@', '#'].includes(char)) throw new AddonApiError(`editor.addSuggestion: "${char}" opens one of PolyKit's own menus`);
      if (typeof def.items !== 'function') throw new AddonApiError('editor.addSuggestion needs items(query)');
      return list('suggestions', def);
    },
    addExtension(factory) {
      if (typeof factory !== 'function') throw new AddonApiError('editor.addExtension needs a function (Kit) => Kit.Extension.create(...)');
      return list('editorExtensions', factory);
    },
  };
  // What the reader keeps (api.documents.list, read, write) is part of the content API (content.js).
  const DOCUMENTS = /\.(pdf|pptx?|docx?|odt|odp|rtf|txt|md)$/i;
  api.documents = {
    ...api.documents,
    canOpen: (file = {}) => DOCUMENTS.test(String(file.name || '')) || /^application\/pdf|(?:presentation|wordprocessing)ml/.test(String(file.mimetype || '')),
    async open(file = {}) {
      if (!String(file.name || '').trim()) throw new AddonApiError("documents.open needs name, the file's name");
      if (!/^https?:\/\//i.test(String(file.fileurl || ''))) throw new AddonApiError("documents.open needs fileurl, the file's http or https address");
      const ok = api.documents.canOpen(file);
      if (ok) app.documents.push({ sourceId: addonId, ...file });
      return ok;
    },
  };
  api.navigate = {
    async open(target = {}) {
      const ok = ['page', 'journal', 'notebook', 'deck', 'card', 'task', 'view'].includes(target.kind) && Boolean(target.id);
      if (ok) app.navigations.push({ ...target });
      return ok;
    },
  };
  api.app = {
    on(event, fn) {
      if (!['ready', 'quit'].includes(event)) throw new AddonApiError('app.on: the events are ready and quit');
      if (typeof fn !== 'function') throw new AddonApiError('app needs a function');
      if (event === 'ready') queueMicrotask(fn);
      return list('appListeners', { event, fn });
    },
  };
  api.views.addViewer = (def = {}) => {
    if (!Array.isArray(def.extensions) || !def.extensions.length) throw new AddonApiError('views.addViewer needs extensions, like ["epub"]');
    if (typeof def.open !== 'function') throw new AddonApiError('views.addViewer needs open(el, { url, name, ext })');
    return list('viewers', def);
  };
}

/** Adds the content groups to an api, keeping what tasks, calendar and study already have. */
function addContent(api, groups) {
  for (const [name, members] of Object.entries(groups)) api[name] = { ...members, ...(api[name] || {}) };
}
const contentOptions = (h) => ({ onError: (err) => h.uncaught('an onChange callback', err) });

/** Warns about option keys an API call ignores (usually a typo: "onshow", "lable"). */
function optionKeys(h, where, iface, def) {
  const allowed = INTERFACE_KEYS[iface];
  if (!allowed || !def || typeof def !== 'object') return;
  for (const k of Object.keys(def)) {
    if (!allowed.includes(k)) {
      const sugg = Catalog.suggest(k, allowed, 1);
      h.warn(where, `${where} ignores the option "${k}"${sugg.length ? `; did you mean "${sugg[0]}"?` : '.'} Options: ${allowed.join(', ')} (${iface} in references/polykit-addon.d.ts).`);
    }
  }
}

/** Timers that the harness can stop when it closes. */
function timerScope(h) {
  const live = new Set();
  const wrap = (fn, label) => () => {
    try {
      const r = fn();
      if (r && typeof r.then === 'function') r.catch((err) => h.uncaught(label, err));
    } catch (err) {
      h.uncaught(label, err);
    }
  };
  const api = {
    setTimeout(fn, ms, ...a) {
      if (typeof fn !== 'function') return 0;
      const t = setTimeout(() => { live.delete(t); wrap(() => fn(...a), 'a setTimeout callback')(); }, ms);
      t.unref?.();
      live.add(t);
      return t;
    },
    setInterval(fn, ms, ...a) {
      if (typeof fn !== 'function') return 0;
      const t = setInterval(wrap(() => fn(...a), 'a setInterval callback'), Math.max(10, Number(ms) || 0));
      t.unref?.();
      live.add(t);
      return t;
    },
    clearTimeout(t) { clearTimeout(t); live.delete(t); },
    clearInterval(t) { clearInterval(t); live.delete(t); },
    requestAnimationFrame(fn) { return api.setTimeout(() => fn(Date.now()), 16); },
    cancelAnimationFrame(t) { api.clearTimeout(t); },
    queueMicrotask: (fn) => queueMicrotask(wrap(fn, 'a microtask')),
    clearAll() { for (const t of live) { clearTimeout(t); clearInterval(t); } live.clear(); },
    get count() { return live.size; },
  };
  return api;
}

/** Errors in event listeners are recorded like the window's console would show them. */
function wireDoc(h, doc) {
  doc.onListenerError = (type, err) => h.uncaught(`a "${type}" listener`, err);
  doc.onListenerPromise = (p) => { h.pending.add(p); p.finally(() => h.pending.delete(p)); };
}

function makeStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
    setItem: (k, v) => { m.set(String(k), String(v)); },
    removeItem: (k) => { m.delete(String(k)); },
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}

// ------------------------------------------------------------------ capabilities

/**
 * api.capabilities in one context: what this addon provides (`own`), beside the stand-ins a test gives in
 * opts.capabilities. No real addon is ever loaded here.
 */
function capabilityApi(h, own, addonId) {
  const watchers = [];
  const standIns = h.opts.capabilities || {};
  const all = (name) => [
    ...(Object.prototype.hasOwnProperty.call(standIns, name) ? [{ addonId: 'stand-in', impl: standIns[name] }] : []),
    ...(own.has(name) ? [{ addonId, impl: own.get(name) }] : []),
  ];
  const tell = (w, e) => h.call(`capabilities.when('${w.name}')`, () => w.fn(e.impl, { addonId: e.addonId }));
  return {
    provide(name, impl) {
      const key = String(name || '').trim();
      if (!/^[a-z][a-zA-Z0-9._-]{1,63}$/.test(key)) throw new AddonApiError('capabilities.provide: invalid capability name');
      own.set(key, impl);
      for (const w of watchers.filter((x) => x.name === key)) tell(w, { addonId, impl });
      return () => own.delete(key);
    },
    get(name) {
      const found = all(String(name));
      return (found.find((e) => e.impl?.isConnected?.()) || found[0])?.impl ?? null;
    },
    list(name) {
      if (name !== undefined && name !== null && String(name).trim() !== '') return all(String(name));
      return [...new Set([...Object.keys(standIns), ...own.keys()])].flatMap((key) => all(key).map((e) => ({ name: key, addonId: e.addonId })));
    },
    when(name, fn) {
      if (typeof fn !== 'function') throw new AddonApiError('capabilities.when needs a function');
      const watcher = { name: String(name || '').trim(), fn };
      watchers.push(watcher);
      for (const e of all(watcher.name)) tell(watcher, e);
      return () => {
        const i = watchers.indexOf(watcher);
        if (i >= 0) watchers.splice(i, 1);
      };
    },
  };
}

// ------------------------------------------------------------------ main module

function mainApi(h, opts) {
  const m = h.manifest;
  const settings = clone(opts.settings || {});
  h.legacyConfig = clone(opts.legacyConfig || {});
  const secrets = { ...(opts.secrets || {}) };
  let shared = clone(opts.sharedData || null);
  const signOut = [];
  h.cache = cacheFolder(h);

  const api = {
    id: m.id,
    manifest: clone(m),
    dir: h.dir,
    dataDir: h.dataDir,
    appVersion: require('./catalog').API.polykit,
    log: {
      info: (...a) => h.log('info', ...a),
      warn: (...a) => h.log('warn', ...a),
      error: (...a) => h.log('error', ...a),
      redact: () => {},
    },
    ipc: {
      handle(name, fn) {
        if (!NAME_RE.test(String(name)) || typeof fn !== 'function') throw new AddonApiError(`ipc.handle(${name}): bad name or handler. Names: letters, digits and : . _ - (up to 64), starting with a letter.`);
        if (h.main.handlers.has(String(name))) h.warn('api.ipc.handle', `api.ipc.handle("${name}") was registered twice; the second handler replaces the first.`);
        h.main.handlers.set(String(name), fn);
      },
    },
    emit(name, payload) {
      const sent = ipcClone(payload, `api.emit("${name}") payload`);
      h.emitted.push({ name: String(name), payload: sent });
      for (const l of h.listeners) if (l.name === String(name)) l.fn(clone(sent));
    },
    settings: {
      get: () => clone(settings),
      set(value) {
        const next = value && typeof value === 'object' ? clone(value) : {};
        for (const k of Object.keys(settings)) delete settings[k];
        Object.assign(settings, next);
        return clone(settings);
      },
    },
    data: {
      readJson(file, fallback = null) {
        const abs = path.resolve(h.dataDir, ...String(file || '').replace(/\\/g, '/').split('/'));
        if (!abs.startsWith(path.resolve(h.dataDir) + path.sep)) throw new AddonApiError(`Invalid addon data path: ${file}`);
        try { return JSON.parse(fs.readFileSync(abs, 'utf8')); } catch { return fallback; }
      },
      writeJson(file, value) {
        const abs = path.resolve(h.dataDir, ...String(file || '').replace(/\\/g, '/').split('/'));
        if (!abs.startsWith(path.resolve(h.dataDir) + path.sep)) throw new AddonApiError(`Invalid addon data path: ${file}`);
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, JSON.stringify(value, null, 2));
        return true;
      },
      /** h.main.newest(within) stands in for whoever brings newer data. */
      newest: async ({ within = 2000 } = {}) => (await h.main.newest?.(within)) !== false,
      /** h.main.arrive({ files, settings, storage }) asks your handler, as api.addons.putData does. */
      onArrive(fn) {
        if (typeof fn !== 'function') throw new AddonApiError('data.onArrive needs a function');
        h.main.onArrive = fn;
        return () => { if (h.main.onArrive === fn) h.main.onArrive = null; };
      },
      deleteFile(file) {
        const abs = path.resolve(h.dataDir, ...String(file || '').replace(/\\/g, '/').split('/'));
        if (!abs.startsWith(path.resolve(h.dataDir) + path.sep)) throw new AddonApiError(`Invalid addon data path: ${file}`);
        if (fs.existsSync(abs)) fs.rmSync(abs, { force: true });
        return true;
      },
    },
    cache: h.cache,
    html: {
      parse(markup) {
        try { return require('cheerio').load(String(markup || '')); } catch {
          const doc = createDocument();
          const root = doc.createElement('div');
          root.innerHTML = String(markup || '');
          const $ = (sel) => ({ text: () => root.querySelector(sel)?.textContent || '', length: root.querySelectorAll(sel).length });
          $.html = () => String(markup || '');
          return $;
        }
      },
      parseFragment(markup) {
        try { return require('cheerio').load(String(markup || ''), null, false); } catch {
          return this.parse(markup);
        }
      },
    },
    downloads: {
      available: () => false,
      toAssetUrl: () => null,
      async fetchToCache() { throw new Error('downloads unavailable in harness'); },
      async downloadToPath() { throw new Error('downloads unavailable in harness'); },
      async saveWithDialog() { return { success: false, canceled: true }; },
      offlineVaultAvailable: () => false,
    },
    onSignOut(fn) {
      if (typeof fn !== 'function') throw new AddonApiError('onSignOut needs a function');
      signOut.push(fn);
    },
    updates: {
      status: () => ({ status: 'idle', current: require('./catalog').API.polykit, latest: null, progress: 0, error: null, checkedAt: null, installable: false, mode: 'notify' }),
      check: async () => api.updates.status(),
      onStatus(fn) {
        if (typeof fn !== 'function') throw new AddonApiError('onStatus needs a function');
        return () => {};
      },
    },
    tasks: { list: () => clone(h.taskList) },
    backup: {
      async create(name = 'backup.pkbackup') {
        const abs = path.resolve(h.dataDir, ...String(name).replace(/\\/g, '/').split('/'));
        if (!abs.startsWith(path.resolve(h.dataDir) + path.sep)) throw new AddonApiError(`Invalid addon data path: ${name}`);
        const body = JSON.stringify({ tasks: h.taskList, decks: h.deckList });
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, body);
        return { file: String(name), bytes: Buffer.byteLength(body) };
      },
      async stage(name) {
        const abs = path.resolve(h.dataDir, ...String(name || '').replace(/\\/g, '/').split('/'));
        if (!abs.startsWith(path.resolve(h.dataDir) + path.sep) || !fs.existsSync(abs)) throw new AddonApiError(`api.backup.stage("${name}"): the file must be inside your data folder`);
        if (h.stagedBackups?.length) throw new AddonApiError('A restore is already waiting in PolyKit');
        h.stagedBackups = [String(name)];
        return { staged: true };
      },
      async saveAll() { const id = String((h.wholeBackups ||= []).length + 1).padStart(12, '0'); h.wholeBackups.push(id); return { id }; },
      async restoreAll(id) {
        if (!h.wholeBackups?.includes(String(id))) throw new AddonApiError('That backup is gone');
        if (h.stagedBackups?.length) throw new AddonApiError('A restore is already waiting in PolyKit');
        h.stagedBackups = [String(id)];
        return { staged: true };
      },
    },
    secrets: {
      get: (k) => secrets[String(k)] || '',
      set: (k, v) => { if (v === null || v === undefined || v === '') delete secrets[String(k)]; else secrets[String(k)] = String(v); },
      clear: () => { for (const k of Object.keys(secrets)) delete secrets[k]; },
    },
    study: {
      typeId(name) {
        if (!OWN_ID.test(String(name))) throw new AddonApiError('A question type name must be lower-case letters, digits and dashes');
        return `${m.id}:${name}`;
      },
      decks: () => deckSummaries(h.deckList),
      deck: (deckId) => clone(h.deckList.find((d) => d.id === String(deckId)) || null),
      queue: (opts) => sampleQueue(h, opts),
      addImportSource(def = {}) {
        if (typeof def.importSelection !== 'function') throw new AddonApiError('study.addImportSource needs importSelection(payload)');
        return () => {};
      },
      registerQuestionParser(format, qtype, parser) {
        if (!format || !qtype || typeof parser !== 'function') throw new AddonApiError('study.registerQuestionParser needs (format, qtype, fn)');
        const key = `${format}:${qtype}`.toLowerCase();
        (h.questionParsers || (h.questionParsers = new Map())).set(key, parser);
        return () => h.questionParsers.delete(key);
      },
      getQuestionParser: (format, qtype) => h.questionParsers?.get(`${format}:${qtype}`.toLowerCase()) || null,
    },
    fileSources: {
      register(def = {}) {
        if (typeof def.buildDownloadRequest !== 'function') throw new AddonApiError('fileSources.register needs buildDownloadRequest(fileRef)');
        return () => {};
      },
      list: () => [],
    },
    net: {
      addHeaderRule() { return () => {}; },
    },
    notifier: {
      addSource(def = {}) {
        const sid = String(def.id || '').trim();
        if (!(m.notifications || []).some((n) => n.id === sid)) throw new AddonApiError(`"${sid}" is not in this addon's manifest notifications`);
        if (typeof def.check !== 'function') throw new AddonApiError('notifier.addSource needs check(ctx)');
        return keep(h.main.alertSources, { ...def, id: sid });
      },
    },
    capabilities: capabilityApi(h, (h.main.capabilities = new Map()), m.id),
    sharedData: {
      read: () => clone(shared),
      update(section, data, extra) {
        const s = String(section || '');
        if (s !== 'schedule' && (!s.startsWith(`${m.id}:`) || s.length <= m.id.length + 1)) {
          throw new AddonApiError(`sharedData section "${s}" must be "schedule" or start with "${m.id}:" (for example "${m.id}:attendance").`);
        }
        if (data === null || data === undefined) return api.sharedData.clear(s);
        if (extra !== undefined) h.warn('api.sharedData.update', 'PolyKit ignores a third argument: it records only which addon wrote the section.');
        // PolyKit saves the timetable in its own shape (src/shared/classSchedule.js) and drops other fields.
        const value = s === 'schedule' ? ClassSchedule.normalizeClassSchedule(data, { source: m.id }) : clone(data);
        shared = { ...(shared || {}) };
        if (s === 'schedule') {
          const owner = shared.scheduleSource;
          if (owner && owner !== 'manual' && owner !== m.id) {
            h.warn('api.sharedData.update', `sharedData.update("schedule") returned false: the timetable belongs to "${owner}".`);
            return false;
          }
          // A typed timetable is kept aside, as in PolyKit, and comes back when you clear yours.
          if (shared.schedule && (!owner || owner === 'manual') && shared.manualSchedule === undefined) shared.manualSchedule = shared.schedule;
        }
        shared[s] = value;
        shared[`${s}Source`] = m.id;
        return true;
      },
      clear(section) {
        const s = String(section || '');
        if (s !== 'schedule' && (!s.startsWith(`${m.id}:`) || s.length <= m.id.length + 1)) {
          throw new AddonApiError(`sharedData section "${s}" must be "schedule" or start with "${m.id}:" (for example "${m.id}:attendance").`);
        }
        if (s === 'schedule' && shared?.schedule !== undefined && shared.scheduleSource !== m.id) {
          throw new AddonApiError(`Cannot clear "schedule": it belongs to "${shared.scheduleSource || 'manual'}", not "${m.id}".`);
        }
        if (!shared || !(s in shared)) return false;
        if (s === 'schedule' && shared.manualSchedule !== undefined) {
          shared.schedule = shared.manualSchedule;
          shared.scheduleSource = 'manual';
          delete shared.manualSchedule;
          return true;
        }
        delete shared[s];
        delete shared[`${s}Source`];
        return true;
      },
    },
    notify: (title, body, opts = {}) => {
      const category = opts && opts.category ? String(opts.category) : '';
      if (category && !(m.notifications || []).some((n) => n.id === category)) throw new AddonApiError(`"${category}" is not in this addon's manifest notifications`);
      const once = opts && opts.once ? String(opts.once) : '';
      if (once) {
        h.notifyOnce = h.notifyOnce || new Set();
        if (h.notifyOnce.has(once)) return false;
        h.notifyOnce.add(once);
      }
      h.notifications.push({ title: String(title), body: body === undefined ? '' : String(body), ...(category ? { category } : {}), ...(typeof opts?.onClick === 'function' ? { click: () => h.call('api.notify onClick', opts.onClick) } : {}) });
      return true;
    },
    menu: {
      add(item = {}) {
        const label = String(item.label || '').trim();
        const okView = typeof item.view === 'string' && OWN_ID.test(item.view);
        const okUrl = typeof item.url === 'string' && /^https:\/\//.test(item.url);
        if (!label || (!okView && !okUrl)) throw new AddonApiError('menu.add needs a label and a view id or an https:// link');
        return keep(h.menuItems, clone(item));
      },
    },
    electron: electronStub(h),
    // opts.legacyConfig: top-level config.json keys PolyKit does not use, as an older build left them.
    store: {
      getUserDataDir: () => h.userDataDir,
      legacyConfig(key) {
        const name = String(key || '');
        if (!name || BUILTINS.configKeys.includes(name)) throw new AddonApiError(`"${name}" is not a legacy config key`);
        return Object.prototype.hasOwnProperty.call(h.legacyConfig, name) ? clone(h.legacyConfig[name]) : null;
      },
      clearLegacyConfig(keys) {
        if (!Array.isArray(keys)) throw new AddonApiError('api.store.clearLegacyConfig(keys): name the keys you moved, like clearLegacyConfig([\'oldtool\'])');
        const dropped = [];
        for (const key of keys) {
          const name = String(key || '');
          if (!name || BUILTINS.configKeys.includes(name)) throw new AddonApiError(`"${name}" is not a legacy config key`);
          if (Object.prototype.hasOwnProperty.call(h.legacyConfig, name) && !dropped.includes(name)) { delete h.legacyConfig[name]; dropped.push(name); }
        }
        return dropped;
      },
    },
  };
  h.main.signOut = signOut;
  h.main.settings = settings;
  h.main.secrets = secrets;
  h.main.sharedData = () => clone(shared);
  addContent(api, contentMembers(h, m.id, 'main', contentOptions(h)));
  const transfer = (map, method) => (def = {}) => {
    if (!['deck', 'note'].includes(def.for)) throw new AddonApiError(`content.${method}: for is 'deck' or 'note'`);
    if (typeof def.run !== 'function') throw new AddonApiError(`content.${method} needs run()`);
    if (method === 'addImporter' && !(def.extensions || []).length) throw new AddonApiError('content.addImporter needs extensions, like ["csv"]');
    if (map.has(def.id)) throw new AddonApiError(`content.${method}: "${def.id}" is already added`);
    map.set(def.id, def);
    return () => map.delete(def.id);
  };
  h.main.importers = new Map();
  h.main.exporters = new Map();
  api.content = { addImporter: transfer(h.main.importers, 'addImporter'), addExporter: transfer(h.main.exporters, 'addExporter') };
  // Set h.main.addons to try your addon beside others, and h.main.repositories to what find() gives: { official: { <id>: {…} } }.
  h.main.addons = [];
  h.main.repositories = {};
  h.main.storeShown = [];
  h.main.dataPut = [];
  h.main.dataPlaced = [];
  h.main.addonsChanged = new Set();
  h.main.newcomers = new Set(); // await each with an id to try addons.beforeFirstStart
  h.main.used = new Set(); // ids of addons that fill the window now
  h.main.useListeners = new Set(); // call each with { id, open } to try addons.onUse
  h.main.wanted = new Set(); // await each with an id to try addons.onWanted
  // h.main.preferences holds what was set, and h.main.kip what Kip has.
  h.main.preferences = {};
  h.main.preferencesChanged = new Set();
  h.main.kip = { earned: null, look: null };
  h.main.kipChanged = new Set();
  api.kip = {
    read: () => clone(h.main.kip),
    async write({ earned, look } = {}, { replace = false } = {}) {
      if (earned) h.main.kip.earned = replace || !h.main.kip.earned ? clone(earned) : joinTables(h.main.kip.earned, earned);
      if (look) h.main.kip.look = clone(look);
      for (const fn of h.main.kipChanged) fn({ entity: 'kip', kind: 'updated', id: earned ? 'earned' : 'look', origin: `addon:${h.manifest.id}`, checked: false });
      return { success: true };
    },
    async renew() { return { success: true }; },
    onChange(fn) { if (typeof fn !== 'function') throw new AddonApiError('onChange needs a function'); h.main.kipChanged.add(fn); return () => h.main.kipChanged.delete(fn); },
  };
  api.preferences = {
    read: () => ({ ready: true, values: Object.fromEntries(preferenceNames.map((name) => [name, clone(h.main.preferences[name] ?? (name === 'shortcuts' ? {} : null))])) }),
    async write(values) {
      if (!values || typeof values !== 'object' || Array.isArray(values)) throw new AddonApiError('preferences.write needs { name: value }');
      for (const name of Object.keys(values)) if (!preferenceNames.includes(name)) throw new AddonApiError(`There is no preference "${name}"`);
      const { shortcuts, ...rest } = clone(values);
      Object.assign(h.main.preferences, rest);
      const keys = { ...h.main.preferences.shortcuts };
      for (const [action, value] of Object.entries(shortcuts || {})) if (value === null) delete keys[action]; else keys[action] = { keys: value, everywhere: true };
      h.main.preferences.shortcuts = keys;
      for (const fn of h.main.preferencesChanged) fn();
    },
    onChange(fn) { if (typeof fn !== 'function') throw new AddonApiError('onChange needs a function'); h.main.preferencesChanged.add(fn); return () => h.main.preferencesChanged.delete(fn); },
  };
  const addonId = (id, method) => { if (!/^[a-z][a-z0-9-]{1,39}$/.test(String(id))) throw new AddonApiError(`addons.${method} needs an addon id`); return String(id); };
  api.addons = {
    installed: () => clone([{ id: h.manifest.id, name: h.manifest.name, version: h.manifest.version, on: true, error: '', repository: '' }, ...h.main.addons.map((a) => ({ name: a.id, version: '1.0.0', on: true, error: '', repository: 'official', ...a }))]),
    async find(id, repository = 'official') { const a = h.main.repositories[repository]?.[addonId(id, 'find')]; return a ? { id, name: id, version: '1.0.0', summary: '', logo: '', ...clone(a) } : null; },
    show(id, repository = 'official') { h.main.storeShown.push({ id: addonId(id, 'show'), repository }); return true; },
    async putData(id, change) {
      if (!h.main.addons.some((a) => a.id === addonId(id, 'putData'))) throw new AddonApiError(`addons.putData: "${id}" is not installed here`);
      if (change?.settings && 'secrets' in change.settings) throw new AddonApiError('addons.putData: saved sign-ins stay on their computer');
      h.main.dataPut.push({ id, change });
      const when = h.main.dataPutResult || 'now';
      if (when === 'now') for (const part of ['files', 'settings', 'storage']) for (const [name, p] of Object.entries(change?.[part] || {})) if (p?.mark) h.main.dataPlaced.push({ id, part, name, mark: p.mark });
      return when;
    },
    placed(fn) {
      if (typeof fn !== 'function') throw new AddonApiError('addons.placed needs a function');
      if (h.main.dataPlaced.length) fn(clone(h.main.dataPlaced));
      h.main.dataPlaced = [];
    },
    async joinData(id, items) {
      if (!h.main.addons.some((a) => a.id === addonId(id, 'joinData'))) throw new AddonApiError(`addons.joinData: "${id}" is not installed here`);
      return clone(await (h.main.joins?.(id, clone(items)) ?? items.map(() => ({ about: ['', ''] }))));
    },
    inUse: (id) => h.main.used.has(String(id)),
    onUse(fn) { if (typeof fn !== 'function') throw new AddonApiError('addons.onUse needs a function'); h.main.useListeners.add(fn); return () => h.main.useListeners.delete(fn); },
    onWanted(fn) { if (typeof fn !== 'function') throw new AddonApiError('addons.onWanted needs a function'); h.main.wanted.add(fn); return () => h.main.wanted.delete(fn); },
    loadData: () => h.main.dataPutResult === 'later',
    beforeFirstStart(fn) { if (typeof fn !== 'function') throw new AddonApiError('addons.beforeFirstStart needs a function'); h.main.newcomers.add(fn); return () => h.main.newcomers.delete(fn); },
    onChange(fn) { if (typeof fn !== 'function') throw new AddonApiError('addons.onChange needs a function'); h.main.addonsChanged.add(fn); return () => h.main.addonsChanged.delete(fn); },
  };
  api.links = {
    handle(fn) {
      if (typeof fn !== 'function') throw new AddonApiError('links.handle needs a function');
      h.main.linkHandler = fn;
      return () => { if (h.main.linkHandler === fn) h.main.linkHandler = null; };
    },
  };
  return strict(api, 'main', 'api', { frozen: false });
}

/** api.cache: beside the data folder, for what can be fetched again. */
function cacheFolder(h) {
  const dir = path.join(path.dirname(path.dirname(h.dataDir)), 'addon-cache', path.basename(h.dataDir));
  const inside = (file) => {
    const abs = path.resolve(dir, ...String(file || '').replace(/\\/g, '/').split('/'));
    if (!abs.startsWith(dir + path.sep)) throw new AddonApiError(`Invalid addon data path: ${file}`);
    return abs;
  };
  return {
    dir,
    readJson(file, fallback = null) { try { return JSON.parse(fs.readFileSync(inside(file), 'utf8')); } catch { return fallback; } },
    writeJson(file, value) { const abs = inside(file); fs.mkdirSync(path.dirname(abs), { recursive: true }); fs.writeFileSync(abs, JSON.stringify(value)); return true; },
    deleteFile(file) { fs.rmSync(inside(file), { force: true }); return true; },
  };
}

function electronStub(h) {
  const note = (what) => (...args) => { h.electronCalls.push({ what, args: clone(args.filter((a) => typeof a !== 'function')) }); return undefined; };
  class BrowserWindow {
    constructor(o) { h.electronCalls.push({ what: 'new BrowserWindow', args: [clone(o || {})] }); this.webContents = { send: note('webContents.send'), on() {}, isDestroyed: () => false }; }
    loadURL() { return Promise.resolve(); }
    loadFile() { return Promise.resolve(); }
    on() { return this; }
    once() { return this; }
    show() {}
    close() {}
    isDestroyed() { return false; }
    static getAllWindows() { return []; }
  }
  // The app gives these six and nothing else (addonHost gets them from main.js). Anything more would pass here and fail there.
  const given = {
    app: { getVersion: () => require('./catalog').API.polykit, getPath: () => h.userDataDir, on() {}, isPackaged: false },
    BrowserWindow,
    session: { defaultSession: { cookies: { get: async () => [], set: async () => {}, remove: async () => {} }, webRequest: { onBeforeRequest() {}, onHeadersReceived() {} } }, fromPartition: () => ({ cookies: { get: async () => [], set: async () => {}, remove: async () => {} }, clearStorageData: async () => {} }) },
    shell: { openExternal: async (u) => { h.electronCalls.push({ what: 'shell.openExternal', args: [String(u)] }); }, openPath: async (p) => { h.electronCalls.push({ what: 'shell.openPath', args: [String(p)] }); return ''; }, showItemInFolder: note('shell.showItemInFolder') },
    Notification: class { constructor(o) { h.notifications.push({ title: o && o.title, body: o && o.body }); } show() {} static isSupported() { return true; } },
    // opts.dialogs: { open: ['/path'] | (options) => [...], save: '/path' | (options) => '/path', message: 0 | (options) => 0 }.
    // Without them the open and save dialogs are cancelled and message boxes answer with the first button.
    dialog: {
      async showOpenDialog(...a) {
        const o = a.find((x) => x && typeof x === 'object' && !x.webContents) || {};
        h.electronCalls.push({ what: 'dialog.showOpenDialog', args: [o] });
        const d = (h.opts.dialogs || {}).open;
        const files = typeof d === 'function' ? await d(o) : d;
        return files && [].concat(files).length ? { canceled: false, filePaths: [].concat(files).map(String) } : { canceled: true, filePaths: [] };
      },
      async showSaveDialog(...a) {
        const o = a.find((x) => x && typeof x === 'object' && !x.webContents) || {};
        h.electronCalls.push({ what: 'dialog.showSaveDialog', args: [o] });
        const d = (h.opts.dialogs || {}).save;
        const file = typeof d === 'function' ? await d(o) : d;
        return file ? { canceled: false, filePath: String(file) } : { canceled: true };
      },
      async showMessageBox(...a) {
        const o = a.find((x) => x && typeof x === 'object' && !x.webContents) || {};
        h.electronCalls.push({ what: 'dialog.showMessageBox', args: [o] });
        const d = (h.opts.dialogs || {}).message;
        return { response: Number(typeof d === 'function' ? await d(o) : d) || 0, checkboxChecked: false };
      },
    },
  };
  const INSTEAD = { ipcMain: 'Use api.ipc.handle(name, fn).', net: 'Use fetch, which is built in.', clipboard: 'Use navigator.clipboard in your app script.', nativeTheme: 'Use CSS theme variables, or api.themes.current() in your app script.' };
  return new Proxy(given, {
    get(target, key) {
      if (key in target || typeof key === 'symbol') return target[key];
      throw new AddonApiError(`api.electron has no "${key}" in PolyKit, only ${Object.keys(target).join(', ')}. ${INSTEAD[key] || ''}`.trim());
    },
  });
}

/** require() for addon code: local files and the addon's own node_modules; electron gets the stub. */
function addonRequire(h, fromFile) {
  const real = require('module').createRequire(fromFile);
  return (id) => {
    if (id === 'electron') {
      h.warn(path.relative(h.dir, fromFile), 'require("electron") works in PolyKit, but use api.electron: it is the same module and keeps your code testable.');
      return h.main.api ? h.main.api.electron : electronStub(h);
    }
    return real(id);
  };
}

function runCommonJs(h, file, extra = {}) {
  const abs = path.join(h.dir, file);
  const code = fs.readFileSync(abs, 'utf8');
  const mod = { exports: {} };
  const wrapper = vm.runInThisContext(`(function (exports, require, module, __filename, __dirname) {${code}\n})`, { filename: abs });
  wrapper.call(mod.exports, mod.exports, addonRequire(h, abs), mod, abs, path.dirname(abs), ...Object.values(extra));
  return mod.exports;
}

/** Study Hub decks shaped like api.study.deck(id) gives them. opts.decks replaces them (same shape). */
function sampleDecks() {
  const card = (id, type, prompt, answerText, more = {}) => ({ id, type, prompt, answerText, explanation: '', options: [], correctIndices: [], pairs: [], acceptedAnswers: [], source: { kind: 'manual' }, ...more });
  return [
    { id: 'deck_bio', title: 'Cell biology', courseCode: 'BIO101', description: 'Week 1 to 4', tags: ['midterm'], priority: 'exam', createdAt: '2026-09-01T08:00:00.000Z', updatedAt: '2026-09-06T18:00:00.000Z', cards: [
      card('card_b1', 'flashcard', 'What makes ATP?', 'The mitochondria'),
      card('card_b2', 'shortanswer', 'Plant cell wall material?', 'Cellulose', { acceptedAnswers: ['Cellulose'] }),
      card('card_b3', 'mcq', 'Which is a prokaryote?', 'E. coli', { options: ['Yeast', 'E. coli', 'Amoeba'], correctIndices: [1] }),
    ] },
    { id: 'deck_calc', title: 'Derivatives', courseCode: 'MATH201', description: '', tags: [], priority: 'studying', createdAt: '2026-09-02T08:00:00.000Z', updatedAt: '2026-09-05T12:00:00.000Z', cards: [
      card('card_c1', 'numerical', 'd/dx of x^2 at x = 3?', '6', { numericAnswer: 6, tolerance: 0.01, unit: '' }),
    ] },
  ];
}

/** What api.study.decks() gives: one summary per deck. Every sample card counts as new. */
function deckSummaries(decks) {
  return clone((decks || []).map((d) => {
    const cards = d.cards || [];
    const typeCounts = {};
    for (const c of cards) typeCounts[c.type] = (typeCounts[c.type] || 0) + 1;
    return { id: d.id, title: d.title, courseCode: d.courseCode || 'GENERAL', description: d.description || '', tags: d.tags || [], priority: d.priority || 'studying', cardCount: cards.length, dueCount: 0, newCount: cards.length, learningCount: 0, masteredCount: 0, typeCounts, createdAt: d.createdAt || '', updatedAt: d.updatedAt || '' };
  }));
}

/** api.study.queue over the sample decks: every card is new until it is rated, and 20 new cards a day are allowed. */
function sampleQueue(h, opts) {
  let store;
  try { store = StudyQueue.toStoreOptions(opts); } catch (err) { throw new AddonApiError(err.message); }
  const matching = h.deckList
    .filter((d) => (store.scope === 'all' ? d.priority !== 'paused' : store.deckIds.includes(d.id)))
    .flatMap((d) => (d.cards || []).map((c) => ({ ...c, deckId: d.id, deckTitle: d.title, courseCode: d.courseCode || 'GENERAL', fsrsStatus: h.ratedCards.has(c.id) ? 'scheduled' : 'new' })))
    .filter((c) => !store.cardTypes.length || store.cardTypes.includes(c.type));
  const fresh = matching.filter((c) => c.fsrsStatus === 'new');
  const left = Math.max(0, 20 - h.ratedCards.size);
  return StudyQueue.shape({
    items: store.mode === 'all' ? matching : fresh.slice(0, left),
    totalMatching: matching.length, dueCount: 0, newCount: fresh.length, limits: { remainingNew: left, remainingRev: 200 },
  }, opts);
}

/**
 * api.study.mountQuestion's stand-in: the prompt, Show Answer and the four ratings as buttons. PolyKit's own marking
 * scores what a test gives h.app.questions.at(-1).answer(value), in the shape Exam Mode saves it (option indexes for
 * mcq, text, a map of blanks, the list of steps).
 */
function mountSampleQuestion(h, host, { deckId, cardId, onAnswer, onRated } = {}) {
  if (!host?.ownerDocument || typeof host.appendChild !== 'function') throw new AddonApiError('study.mountQuestion needs the element to show the question in');
  if (typeof deckId !== 'string' || !deckId || typeof cardId !== 'string' || !cardId) throw new AddonApiError('study.mountQuestion needs { deckId, cardId }, as api.study.queue gives them');
  for (const [name, fn] of Object.entries({ onAnswer, onRated })) {
    if (fn !== undefined && typeof fn !== 'function') throw new AddonApiError(`study.mountQuestion: ${name} is a function`);
  }
  const card = h.deckList.find((d) => d.id === deckId)?.cards?.find((c) => c.id === cardId);
  if (!card) throw new AddonApiError(`study.mountQuestion: there is no card "${cardId}" in deck "${deckId}"`);
  const doc = host.ownerDocument;
  const element = doc.createElement('section');
  element.className = 'study-question-panel';
  element.innerHTML = `<div class="study-prompt-text">${escHtml(card.prompt)}</div><button type="button" id="btn-practice-reveal">Show Answer</button>`
    + [1, 2, 3, 4].map((n) => `<button type="button" class="study-fsrs-rate-btn hidden" data-rating="${n}">${n}</button>`).join('');
  host.appendChild(element);
  let result = null;
  const rec = { deckId, cardId, card: clone(card), rating: null, closed: false };
  const tell = (name, fn, value) => (typeof fn === 'function' ? h.call(`study.mountQuestion ${name}`, () => fn(clone(value))) : undefined);
  rec.answer = (value) => {
    if (rec.closed || result) return;
    const { near, ...marked } = AnswerCheck.scoreAnswer(card, value);
    result = { type: card.type, ...marked };
    element.querySelectorAll('.study-fsrs-rate-btn').forEach((b) => b.classList.remove('hidden'));
    tell('onAnswer', onAnswer, result);
  };
  rec.rate = (rating) => {
    if (rec.closed || !result || rec.rating !== null) return;
    if (![1, 2, 3, 4].includes(rating)) throw new AddonApiError(`h.app.questions: rate(n) takes 1 to 4 (got ${JSON.stringify(rating)})`);
    rec.rating = rating;
    h.ratedCards.add(cardId);
    if (result.score === null) result = { ...result, score: rating === 1 ? 0 : 1, correct: rating !== 1, tag: rating === 1 ? 'missed' : '' };
    tell('onRated', onRated, { ...result, rating });
  };
  element.querySelector('#btn-practice-reveal').addEventListener('click', () => rec.answer(undefined));
  element.querySelectorAll('.study-fsrs-rate-btn').forEach((b) => b.addEventListener('click', () => rec.rate(Number(b.dataset.rating))));
  rec.panel = Object.freeze({ element, result: () => clone(result), focus: () => {}, close: () => { rec.closed = true; element.remove(); } });
  h.app.questions.push(rec);
  return rec.panel;
}

/** Tasks shaped like PolyKit's todos.json, around SAMPLE_NOW (2026-09-07). */
function sampleTasks() {
  const base = { notes: '', dueTime: '', courseCode: '', priority: 'normal', isExam: false, assignmentId: null, linkedDeckIds: [], createdAt: '2026-09-01T08:00:00.000Z', updatedAt: '2026-09-01T08:00:00.000Z' };
  return [
    { ...base, id: 'todo_t1', title: 'Read chapter 4', completed: false, dueDate: '2026-09-09', courseCode: 'BIO101' },
    { ...base, id: 'todo_t2', title: 'Lab report', completed: true, dueDate: '2026-09-04', dueTime: '23:59', priority: 'high', assignmentId: 1201 },
    { ...base, id: 'todo_t3', title: 'Buy a calculator', completed: false, dueDate: '' },
    { ...base, id: 'todo_t4', title: 'Midterm', completed: false, dueDate: '2026-09-15', dueTime: '09:00', isExam: true, courseCode: 'MATH201' },
  ];
}

// ------------------------------------------------------------------ the clock

/**
 * A settable clock for the addon's code: `new Date()` and `Date.now()` read it, in the main module, app scripts,
 * window scripts and the MCP module alike. Real time until opts.now or h.clock.set/advance is used.
 */
function createClock() {
  const RealDate = Date;
  let offset = null;
  const toMs = (v) => (v instanceof RealDate ? v.getTime() : typeof v === 'string' ? RealDate.parse(v) : Number(v));
  class ClockDate extends RealDate {
    constructor(...args) {
      if (args.length || offset === null) super(...args);
      else super(RealDate.now() + offset);
    }
    static now() { return offset === null ? RealDate.now() : RealDate.now() + offset; }
  }
  const clock = {
    Date: ClockDate,
    now: () => ClockDate.now(),
    set(when) {
      const ms = toMs(when);
      if (!Number.isFinite(ms)) throw new AddonApiError(`h.clock.set(${JSON.stringify(when)}): give a Date, an ISO time or milliseconds.`);
      offset = ms - RealDate.now();
      globalThis.Date = ClockDate;
    },
    advance(ms) {
      if (offset === null) clock.set(RealDate.now());
      offset += Number(ms) || 0;
    },
    restore() { offset = null; if (globalThis.Date === ClockDate) globalThis.Date = RealDate; },
  };
  return clock;
}

// ------------------------------------------------------------------ the app window

function appWindow(h, opts) {
  const m = h.manifest;
  const doc = createDocument();
  wireDoc(h, doc);
  const timers = timerScope(h);
  const state = {
    // The same list main and MCP read (api.tasks.list / opts.tasks.list), as in PolyKit.
    todos: h.taskList,
    classSchedule: clone(opts.schedule || null),
    dashboard: { stats: {} },
    scheduleLinked: false,
    // The Pomodoro timer (h.finishFocus() and h.endBreak() move it on, as the real timer does).
    pomodoro: { phase: 'focus', running: false, paused: false, remainingSec: 1500, totalSec: 1500, cycle: 1, completedToday: 0, label: '', focusCompleted: false },
  };
  const app = {
    views: new Map(), // id -> { def, section, shown }
    widgets: new Map(),
    widgetScopes: new Map(),
    stats: [],
    upNext: [],
    kipSignals: [],
    courseDecorators: [],
    settingsOnShow: [],
    mcpToolCards: [],
    showcases: new Map(),
    tabs: new Map(),
    layers: [],
    taskActions: [],
    openedTasks: [], // what api.tasks.open was called for
    coursework: [],
    blocks: new Map(),
    actions: [],
    suggestions: [],
    editorExtensions: [],
    viewers: [],
    navigations: [],
    documents: [],
    sessionListeners: [],
    appListeners: [],
    cardExtensions: [],
    helpPages: [],
    helpSections: [],
    showMe: new Map(),
    settingsPage: null,
    settingsRows: [],
    settingsSections: [],
    themes: [],
    questionTypes: new Map(),
    loginProviders: [],
    spotlight: [],
    links: [],
    status: [],
    syncHooks: [],
    hydrateHooks: [],
    shortcutHandlers: new Map(),
    toasts: [],
    notices: [],
    brand: {},
    overlays: [],
    stage: null, // the open stage: { def, element, full, closed }
    stages: [], // every stage opened
    questions: [], // every card asked with api.study.mountQuestion: { deckId, cardId, card, panel, answer(value), rate(n), rating, closed }
    pomodoroActions: [],
    sheets: [], // api.ui.sheet calls: { title, text, buttons, root }
    popover: null, // the open api.ui.popover: { root, anchor, close }
    accounts: [],
    asked: [],
    surfaceActions: [],
    topbarButtons: [], // api.topbar.addButton: { id, key, def, hidden, removed }
    pomodoroListeners: [],
    kipUnlocks: [],
    kipChoices: [],
    kipCosmetics: [], // what addCosmetics added, checked as PolyKit does
    kipXp: 0, // XP this addon gave Kip (api.kip.awardXp)
    kipSaid: [],
    kipLevel: Math.max(1, Math.min(50, Number(opts.kipLevel) || 1)),
    kipAppearance: clone(opts.kipAppearance || { phosphorTheme: 'amber', accessories: {}, windowScene: 'auto', shell: 'terracotta', place: 'studio', tape: 'lofi' }),
    shownView: 'dashboard',
    theme: null,
    document: doc,
    state,
    timers,
  };
  h.app = app;
  const slot = (idName) => { const d = doc.createElement('div'); d.id = idName; doc.body.appendChild(d); return d; };
  for (const s of ['addon-views-slot', 'sidebar-pages', 'addon-overlays-slot', 'addon-links-slot', 'pk-bento-parking', 'account-portal-chips']) slot(s);
  for (const sec of BUILTINS.settingsSections) slot(`set-sec-${sec}`);
  const fromHtml = (html) => { const f = doc.createDocumentFragment(); f.innerHTML = String(html ?? ''); return f; };
  /** The section of a row or card, from `section` or else the spot it asks for. Warns about a spot PolyKit does not have. */
  const settingsSpot = (where, { section, before, after }) => {
    const name = before ?? after;
    if (name !== undefined && !BUILTINS.settingsPlaces.includes(String(name))) {
      const sg = Catalog.suggest(String(name), BUILTINS.settingsPlaces, 1);
      h.warn(where, `${where}: Settings has nothing called "${name}", so it goes to the end of its section.${sg.length ? ` Did you mean "${sg[0]}"?` : ''}`);
    }
    const word = String(name || '').split('.')[0];
    return section ?? (BUILTINS.settingsSections.includes(word) ? word : 'addons');
  };
  const settingsHost = (section) => {
    if (section === 'own') {
      if (!app.settingsPage) throw new AddonApiError('section "own" is the page from api.settings.addPage: add that first');
      return app.settingsPage.page;
    }
    if (!BUILTINS.settingsSections.includes(String(section))) throw new AddonApiError(`Settings has no section "${section}". Use one of: ${BUILTINS.settingsSections.join(', ')}`);
    return doc.getElementById(`set-sec-${section}`);
  };
  const ownIds = (raw, kind) => {
    const v = String(raw || '');
    if (!OWN_ID.test(v)) throw new AddonApiError(`${kind} id must be lower-case letters, digits and dashes (got ${JSON.stringify(raw)})`);
    return v;
  };
  const shortcutsMod = Shortcuts();

  const switchView = (viewId) => {
    const prev = app.views.get(app.shownView);
    if (prev && prev.def.onHide) h.call(`${prev.def.id} onHide`, () => prev.def.onHide());
    if (prev) prev.section.classList.add('hidden');
    app.shownView = String(viewId);
    const v = app.views.get(String(viewId));
    if (v) {
      v.section.classList.remove('hidden');
      if (!v.loaded && v.def.lazyLoad) { v.loaded = true; h.call(`${v.def.id} lazyLoad`, () => v.def.lazyLoad()); }
      if (v.def.onShow) return h.call(`${v.def.id} onShow`, () => v.def.onShow());
    } else if (!BUILTINS.views.includes(String(viewId))) {
      h.error('api.views.show', `There is no view "${viewId}". Views: ${[...BUILTINS.views, ...app.views.keys()].join(', ')}.`);
    }
    return undefined;
  };

  const api = {
    id: m.id,
    name: m.name,
    version: m.version,
    toast: (msg) => { app.toasts.push(String(msg ?? '')); },
    // api.storage: the same store for app and window scripts (h.addonStorage), as in PolyKit.
    storage: AddonStorage.create(m.id, h.addonStorage || (h.addonStorage = makeStorage())),
    ui: {
      async confirm(opts = {}) {
        optionKeys(h, 'api.ui.confirm', 'ConfirmOptions', opts);
        h.confirmCalls = h.confirmCalls || [];
        h.confirmCalls.push(clone(opts));
        const c = (h.opts.dialogs || {}).confirm;
        return Boolean(typeof c === 'function' ? await c(opts) : c !== undefined ? c : true);
      },
      // dialogs: { sheet: 'its value' | (options, root) => value } answers a sheet; without it the person closes it (null).
      async sheet(opts = {}) {
        optionKeys(h, 'api.ui.sheet', 'SheetOptions', opts);
        const root = doc.createElement('div');
        root.innerHTML = String(opts.html || '');
        app.sheets.push({ ...opts, root });
        const s = (h.opts.dialogs || {}).sheet;
        const value = typeof s === 'function' ? await s(opts, root) : s;
        return value === undefined ? null : value;
      },
      popover(opts = {}) {
        optionKeys(h, 'api.ui.popover', 'PopoverOptions', opts);
        const { anchor, label, html, onClose } = opts;
        const isBox = anchor && [anchor.left, anchor.top, anchor.right, anchor.bottom].every(Number.isFinite);
        if (!isBox && typeof anchor?.getBoundingClientRect !== 'function') throw new AddonApiError('ui.popover needs an anchor: an element, or { left, top, right, bottom }');
        if (!String(label || '').trim()) throw new AddonApiError('ui.popover needs a label (what the panel is, for screen readers)');
        const again = app.popover?.anchor === anchor;
        app.popover?.close();
        if (again) return null;
        const root = doc.createElement('div');
        root.innerHTML = String(html || '');
        doc.body.appendChild(root);
        const close = () => {
          if (app.popover?.root !== root) return;
          app.popover = null;
          root.remove();
          if (typeof onClose === 'function') h.call('api.ui.popover onClose', onClose);
        };
        app.popover = { root, anchor, close };
        return Object.freeze({ root, close });
      },
      async confirmSubmission() { return true; },
      async openDocumentViewer() { return null; },
      wireSplitSidebar: () => null,
    },
    invoke: (name, ...args) => h.invoke(name, ...args),
    on(name, fn) {
      if (typeof fn !== 'function') return () => {};
      const l = { name: String(name), fn: (p) => h.call(`api.on("${name}") listener`, () => fn(p)) };
      h.listeners.push(l);
      return () => { h.listeners = h.listeners.filter((x) => x !== l); };
    },
    views: {
      add(def) {
        optionKeys(h, 'api.views.add', 'ViewDef', def);
        const wanted = ownIds(def && def.id, 'View');
        const viewId = BUILTINS.views.includes(wanted) ? `${m.id}-${wanted}` : wanted;
        if (app.views.has(viewId)) throw new AddonApiError(`A view called "${viewId}" already exists`);
        if (!def.html) h.warn('api.views.add', `api.views.add("${viewId}") has no html, so the page is empty.`);
        const section = doc.createElement('section');
        section.id = `view-${viewId}`;
        section.className = 'view hidden';
        section.dataset.addon = m.id;
        section.appendChild(fromHtml(def.html));
        doc.getElementById('addon-views-slot').appendChild(section);
        app.views.set(viewId, { def, section, loaded: false });
        return section;
      },
      show: (viewId) => { switchView(viewId); },
    },
    shortcuts: {
      on(name, fn) {
        const actionId = `addon.${m.id}.${ownIds(name, 'Shortcut')}`;
        if (!shortcutsMod.getAction(actionId)) throw new AddonApiError(`"${name}" is not in this addon's manifest shortcuts (addon.json "shortcuts": ${(m.shortcuts || []).map((s) => s.name).join(', ') || 'none'})`);
        if (typeof fn !== 'function') throw new AddonApiError('shortcuts.on needs a function');
        app.shortcutHandlers.set(String(name), fn);
        return () => app.shortcutHandlers.delete(String(name));
      },
      keys: (name) => h.bindings[`addon.${m.id}.${name}`] || '',
      label: (name) => { const k = h.bindings[`addon.${m.id}.${name}`]; return k ? shortcutsMod.format(k, h.platform) : 'Not set'; },
      onChange: (fn) => (typeof fn === 'function' ? () => {} : () => {}),
    },
    calendar: {
      addLayer(def = {}) {
        optionKeys(h, 'api.calendar.addLayer', 'CalendarLayerDef', def);
        if (typeof def.items !== 'function') throw new AddonApiError('calendar.addLayer needs items(start, end)');
        ownIds(def.id, 'Layer');
        if (def.color && !/^(#[0-9a-f]{3,8}|var\(--[a-z0-9-]+\)|(rgb|hsl)a?\([0-9.,%\s]+\))$/i.test(String(def.color))) h.warn('api.calendar.addLayer', `addLayer("${def.id}"): color "${def.color}" is not a #hex, var(--name), rgb() or hsl() colour, so PolyKit uses var(--accent).`);
        return keep(app.layers, def);
      },
      refresh: () => {},
    },
    tasks: {
      addAction(def = {}) {
        optionKeys(h, 'api.tasks.addAction', 'TaskActionDef', def);
        if (typeof def.run !== 'function') throw new AddonApiError('tasks.addAction needs run(task)');
        ownIds(def.id, 'Action');
        return keep(app.taskActions, def);
      },
      open(ref) {
        if (typeof ref === 'string') {
          if (!(state.todos || []).some((t) => t.id === ref)) return false;
          app.openedTasks.push(ref);
          return true;
        }
        if (!['assignments', 'assessments'].includes(ref?.kind) || ref.id === undefined) throw new AddonApiError('tasks.open needs a task id or { kind, id }');
        const provider = app.coursework.find((p) => !ref.provider || p.id === ref.provider);
        const known = (provider?.getData?.(ref.kind, {}) || []).some((it) => String(it.id) === String(ref.id));
        if (known) app.openedTasks.push({ provider: provider.id, kind: ref.kind, id: String(ref.id) });
        return known;
      },
      list: () => (state.todos || []).map((t) => ({ ...t })),
    },
    overlays: {
      add(html) {
        const wrap = doc.createElement('div');
        wrap.dataset.addon = m.id;
        wrap.appendChild(fromHtml(html));
        doc.getElementById('addon-overlays-slot').appendChild(wrap);
        app.overlays.push(wrap);
        return wrap;
      },
    },
    stage: {
      open(def = {}) {
        optionKeys(h, 'api.stage.open', 'StageDef', def);
        if (!String(def.label || '').trim()) throw new AddonApiError('stage.open needs a label (what the stage is, for screen readers)');
        if (app.stage && !app.stage.closed) app.stage.close('replaced');
        const element = doc.createElement('div');
        element.className = `pk-stage-body${def.className ? ` ${def.className}` : ''}`;
        const content = doc.createElement('div');
        content.className = 'pk-stage-content';
        content.appendChild(fromHtml(def.html || ''));
        element.appendChild(content);
        doc.getElementById('addon-overlays-slot').appendChild(element);
        const rec = { def, element, full: false, closed: false };
        const tell = (name, fn, ...args) => (typeof fn === 'function' ? h.call(`stage ${name}`, () => fn(...args)) : undefined);
        rec.close = (reason = 'closed') => {
          if (rec.closed) return;
          rec.closed = true;
          element.remove();
          if (app.stage === rec) app.stage = null;
          tell('onClose', def.onClose, reason);
        };
        rec.setFullScreen = (on) => {
          if (rec.closed) return false;
          if (Boolean(on) === rec.full) return rec.full;
          rec.full = Boolean(on);
          tell('onFullScreenChange', def.onFullScreenChange, rec.full);
          return rec.full;
        };
        // What Escape or a click beside it does (h.app.stage.dismiss('escape')).
        rec.dismiss = (reason = 'escape') => {
          if (tell('onDismiss', def.onDismiss, reason) === false) return false;
          rec.close(reason);
          return true;
        };
        app.stage = rec;
        app.stages.push(rec);
        if (def.fullScreen) rec.setFullScreen(true);
        return Object.freeze({ element, close: () => rec.close('closed'), setFullScreen: rec.setFullScreen, isFullScreen: () => rec.full, isOpen: () => !rec.closed });
      },
      isOpen: () => Boolean(app.stage && !app.stage.closed),
    },
    pomodoro: {
      state: () => clone(state.pomodoro),
      onChange(fn) {
        if (typeof fn !== 'function') throw new AddonApiError('pomodoro.onChange needs a function');
        const l = { fn };
        app.pomodoroListeners.push(l);
        return () => { app.pomodoroListeners = app.pomodoroListeners.filter((x) => x !== l); };
      },
      addAction(def = {}) {
        optionKeys(h, 'api.pomodoro.addAction', 'PomodoroActionDef', def);
        if (typeof def.run !== 'function') throw new AddonApiError('pomodoro.addAction needs run()');
        if (!String(def.label || '').trim()) throw new AddonApiError('pomodoro.addAction needs a label');
        if (def.when !== undefined && typeof def.when !== 'function') throw new AddonApiError('pomodoro.addAction: when must be a function');
        if (def.icon !== undefined && !(typeof def.icon === 'string' && /^\s*<svg[\s>]/i.test(def.icon) && def.icon.length <= 4000)) throw new AddonApiError('pomodoro.addAction: icon must be svg markup (up to 4000 characters)');
        const key = `${m.id}:${ownIds(def.id, 'Pomodoro action')}`;
        if (app.pomodoroActions.some((a) => a.key === key)) throw new AddonApiError(`Pomodoro already has an action called "${key}"`);
        if (String(def.label).length > 30) h.warn('api.pomodoro.addAction', `Pomodoro action "${def.id}": the label is cut at 30 characters.`);
        app.pomodoroActions.push({ ...def, key });
        return key;
      },
    },
    topbar: {
      addButton(def = {}) {
        optionKeys(h, 'api.topbar.addButton', 'TopbarButtonDef', def);
        if (typeof def.onClick !== 'function') throw new AddonApiError('topbar.addButton needs onClick()');
        if (!String(def.label || '').trim()) throw new AddonApiError('topbar.addButton needs a label (what the button does, for its hover card and screen readers)');
        const buttonId = ownIds(def.id, 'Topbar button');
        const anchors = ['search', 'pomodoro', 'sync'];
        const tones = ['neutral', 'accent', 'green'];
        const badges = ['busy', 'attention'];
        if (def.after !== undefined && !anchors.includes(def.after)) throw new AddonApiError(`topbar.addButton: after must be one of ${anchors.join(', ')}`);
        if (def.tone !== undefined && !tones.includes(def.tone)) throw new AddonApiError(`topbar.addButton: tone must be one of ${tones.join(', ')}`);
        if (def.badge && !badges.includes(def.badge)) throw new AddonApiError(`topbar.addButton: badge must be one of ${badges.join(', ')}`);
        if (def.icon !== undefined && !(typeof def.icon === 'string' && /^\s*<svg[\s>]/i.test(def.icon) && def.icon.length <= 4000)) throw new AddonApiError('topbar.addButton: icon must be svg markup (up to 4000 characters)');
        if (typeof def.shortcut === 'string' && !(m.shortcuts || []).some((x) => x && x.name === def.shortcut)) {
          throw new AddonApiError(`topbar.addButton: "${def.shortcut}" is not one of this addon's shortcuts in addon.json`);
        }
        const key = `${m.id}:${buttonId}`;
        if (app.topbarButtons.some((b) => b.key === key && !b.removed)) throw new AddonApiError(`The top bar already has a button called "${key}"`);
        if (String(def.label).length > 40) h.warn('api.topbar.addButton', `Topbar button "${buttonId}": the label is cut at 40 characters.`);
        if (def.text !== undefined && String(def.text).trim().length > 12) h.warn('api.topbar.addButton', `Topbar button "${buttonId}": text is cut at 12 characters; keep it to a word.`);
        if (!def.icon && !def.text) h.warn('api.topbar.addButton', `Topbar button "${buttonId}" has no icon or text, so it shows the start of its label.`);
        const element = doc.createElement('button');
        element.addEventListener('click', () => rec.def.onClick());
        doc.body.appendChild(element);
        const rec = { id: buttonId, key, def: { ...def }, hidden: Boolean(def.hidden), removed: false, element };
        app.topbarButtons.push(rec);
        return Object.freeze({
          id: buttonId,
          element,
          setHidden: (on) => { rec.hidden = Boolean(on); },
          isHidden: () => rec.hidden,
          update: (next = {}) => {
            optionKeys(h, 'topbar button update', 'TopbarButtonUpdate', next);
            if (next.badge && !badges.includes(next.badge)) h.warn('topbar button update', `Topbar button "${buttonId}": there is no badge "${next.badge}" (${badges.join(', ')}, or '' for none).`);
            Object.assign(rec.def, next);
          },
          remove: () => { rec.removed = true; element.remove(); },
        });
      },
    },
    widgets: {
      register(spec, { autoAdd = false, formerIds = [] } = {}) {
        optionKeys(h, 'api.widgets.register', 'WidgetSpec', spec);
        if (!Array.isArray(formerIds) || formerIds.some((f) => typeof f !== 'string' || !/^[a-z][a-z0-9-]*$/.test(f))) throw new AddonApiError('registerWidget: formerIds must be kebab-case ids');
        if (formerIds.length > 5) h.warn('api.widgets.register', `${spec && spec.id}: only the first 5 formerIds are used.`);
        if (!spec || typeof spec.id !== 'string' || !/^[a-z][a-z0-9-]*$/.test(spec.id)) throw new AddonApiError('registerWidget: id must be kebab-case');
        if (BUILTINS.widgets.includes(spec.id)) spec = { ...spec, id: `${m.id}-${spec.id}` };
        if (app.widgets.has(spec.id)) throw new AddonApiError(`registerWidget: "${spec.id}" already registered`);
        if (typeof spec.title !== 'string' || !spec.title) throw new AddonApiError(`registerWidget(${spec.id}): title required`);
        for (const hook of ['mount', 'update', 'unmount', 'onShow', 'onHide', 'root', 'create']) {
          if (spec[hook] !== undefined && typeof spec[hook] !== 'function') throw new AddonApiError(`registerWidget(${spec.id}): ${hook} must be a function`);
        }
        const size = (v) => v === undefined || (v && Number.isInteger(v.w) && Number.isInteger(v.h) && v.w > 0 && v.h > 0);
        if (!size(spec.defaultSize) || !size(spec.minSize)) throw new AddonApiError(`registerWidget(${spec.id}): invalid size (use whole numbers: { w: 4, h: 4 })`);
        if (spec.multiple && !spec.create) h.warn('api.widgets.register', `${spec.id}: multiple: true needs create(doc) to build a new root for each copy.`);
        if (spec.html && (spec.root || spec.create)) h.warn('api.widgets.register', `${spec.id}: html is ignored when root or create is given.`);
        if (spec.html) {
          const holder = doc.createElement('div');
          holder.appendChild(fromHtml(spec.html));
          if (holder.children.length !== 1) h.warn('api.widgets.register', `${spec.id}: html should have exactly one root element (it has ${holder.children.length}).`);
        }
        app.widgets.set(spec.id, { spec, autoAdd, instances: [] });
        return { ...spec };
      },
      addStat(def = {}) {
        optionKeys(h, 'api.widgets.addStat', 'StatDef', def);
        if (typeof def.value !== 'function') throw new AddonApiError('widgets.addStat needs value(ctx)');
        const label = String(def.label || '').trim().slice(0, 40);
        if (!label) throw new AddonApiError('widgets.addStat needs a label');
        const key = `${m.id}-${ownIds(def.id, 'Stat card')}`;
        if (app.stats.some((c) => c.key === key)) throw new AddonApiError(`Today already has a stat card called "${key}"`);
        return keep(app.stats, { key, label, value: def.value });
      },
      addUpNextAction(def = {}) {
        optionKeys(h, 'api.widgets.addUpNextAction', 'UpNextActionDef', def);
        const view = typeof def.view === 'string' && /^[a-z][a-z0-9-]{0,40}$/.test(def.view) ? def.view : null;
        if (!view && typeof def.run !== 'function') throw new AddonApiError('widgets.addUpNextAction needs view or run(nextClass)');
        const key = `${m.id}:${ownIds(def.id, 'Up Next button')}`;
        if (app.upNext.some((a) => a.key === key)) throw new AddonApiError(`Up Next already has a button called "${key}"`);
        return keep(app.upNext, { key, label: String(def.label || def.id).slice(0, 30), view, run: view ? null : def.run });
      },
      registerScope(def = {}) {
        optionKeys(h, 'api.widgets.registerScope', 'WidgetScopeDef', def);
        if (typeof def.read !== 'function') throw new AddonApiError('widgets.registerScope needs read()');
        const name = `${m.id}:${ownIds(def.name, 'Widget scope')}`;
        if (app.widgetScopes.has(name)) throw new AddonApiError(`AI widgets already have a scope called "${name}"`);
        app.widgetScopes.set(name, { ...def, name });
        return name;
      },
    },
    help: {
      addPages(pages) {
        if (!Array.isArray(pages)) throw new AddonApiError('help.addPages needs an array of pages');
        for (const p of pages) {
          optionKeys(h, 'api.help.addPages', 'HelpPage', p);
          if (!p || typeof p.id !== 'string' || !p.id) throw new AddonApiError('Each help page needs an id');
          if (BUILTINS.helpPages.includes(p.id) || app.helpPages.some((x) => x.id === p.id)) throw new AddonApiError(`A help page called "${p.id}" already exists`);
          if (p.group && !BUILTINS.helpGroups.includes(p.group)) h.warn('api.help.addPages', `Help page "${p.id}": group "${p.group}" does not exist. Groups: ${BUILTINS.helpGroups.join(', ')}.`);
          for (const ref of ['after', 'before']) {
            if (p[ref] && !BUILTINS.helpPages.includes(p[ref]) && !pages.some((x) => x.id === p[ref]) && !app.helpPages.some((x) => x.id === p[ref])) h.warn('api.help.addPages', `Help page "${p.id}": ${ref} "${p[ref]}" is not a page.`);
          }
          if (!Array.isArray(p.sections)) h.warn('api.help.addPages', `Help page "${p.id}" has no sections array (references/help-format.md).`);
          app.helpPages.push({ group: 'addons', ...p, addon: m.id });
        }
      },
      addSections(pageId, sections, o = {}) {
        if (!BUILTINS.helpPages.includes(pageId) && !app.helpPages.some((x) => x.id === pageId)) h.warn('api.help.addSections', `help.addSections: there is no help page "${pageId}".`);
        app.helpSections.push({ pageId, sections, opts: o });
      },
      addShowMe(name, { view = null, section = null, selector, label } = {}) {
        if (!selector) h.warn('api.help.addShowMe', `addShowMe("${name}") has no selector to point at.`);
        const full = `${m.id}:${name}`;
        app.showMe.set(full, { view, section, selector, label });
        return full;
      },
      registerShowcase(name, factory) {
        if (typeof factory !== 'function') throw new AddonApiError('help.registerShowcase needs a factory function');
        const full = `${m.id}:${ownIds(name, 'Showcase')}`;
        app.showcases.set(full, factory);
        return full;
      },
      open(pageId, sectionId = null) {
        if (!String(pageId || '').trim()) throw new AddonApiError('help.open needs a pageId');
        app.lastHelpOpen = { pageId: String(pageId), sectionId: sectionId ? String(sectionId) : null };
      },
    },
    updates: {
      status: async () => ({ status: 'idle', current: require('./catalog').API.polykit, latest: null }),
      check: async () => ({ status: 'idle', current: require('./catalog').API.polykit, latest: null }),
      onStatus: () => () => {},
    },
    settings: {
      addPage({ title, html = '' } = {}) {
        if (app.settingsPage) throw new AddonApiError('This addon has its page in Settings already');
        const page = doc.createElement('section');
        page.className = 'pk-set-section';
        page.id = `set-sec-addon-${m.id}`;
        page.dataset.addon = m.id;
        page.dataset.title = String(title || m.name);
        page.appendChild(fromHtml(html));
        doc.getElementById('set-sec-about').after(page);
        app.settingsPage = { title: page.dataset.title, page };
        return page;
      },
      addRow(o = {}) {
        optionKeys(h, 'api.settings.addRow', 'SettingsRowOptions', o);
        const section = settingsSpot('api.settings.addRow', o);
        const host = settingsHost(section);
        const row = doc.createElement('div');
        row.className = 'settings-row';
        row.dataset.addon = m.id;
        const controls = doc.createElement('div');
        controls.className = 'wrap-flex';
        controls.appendChild(fromHtml(o.html || ''));
        row.appendChild(controls);
        host.appendChild(row);
        app.settingsRows.push({ ...o, section, row });
        return row;
      },
      addSection(o = {}) {
        const { title, html, position = 'end' } = o;
        const section = settingsSpot('api.settings.addSection', o);
        const host = settingsHost(section);
        const card = doc.createElement('div');
        card.className = 'card';
        card.dataset.addon = m.id;
        card.appendChild(fromHtml(html || ''));
        if (position === 'start' && host.firstChild) host.insertBefore(card, host.firstChild);
        else host.appendChild(card);
        app.settingsSections.push({ ...o, title, section, position, card });
        return card;
      },
      reveal(element) {
        if (!element) throw new AddonApiError('settings.reveal needs the element to show');
      },
      onShow(fn) {
        if (typeof fn !== 'function') throw new AddonApiError('settings.onShow needs a function');
        app.settingsOnShow.push(fn);
      },
    },
    themes: {
      register(def = {}) {
        optionKeys(h, 'api.themes.register', 'ThemeDef', def);
        const themeId = `${m.id}:${ownIds(def.id, 'Theme')}`;
        if (!['light', 'dark'].includes(def.base)) h.warn('api.themes.register', `Theme "${def.id}": base should be 'light' or 'dark'.`);
        for (const [k, v] of Object.entries(def.vars || {})) {
          if (!k.startsWith('--')) h.error('api.themes.register', `Theme "${def.id}": "${k}" is not a CSS variable (names start with --); PolyKit drops it.`);
          if (/url\s*\(/i.test(String(v))) h.error('api.themes.register', `Theme "${def.id}": ${k} uses url(), which themes cannot load; PolyKit drops it.`);
          if (/^--kip-(card|out)-/.test(k)) continue; // read by PolyKit up to 4.2, when Kip's card was a drawing
          if (k.startsWith('--') && Array.isArray(BUILTINS.cssVars) && !BUILTINS.cssVars.includes(k) && !k.startsWith(`--${m.id}-`)) {
            const near = Catalog.suggest(k, BUILTINS.cssVars, 2);
            h.warn('api.themes.register', `Theme "${def.id}": ${k} is not one of PolyKit's CSS variables, so it changes nothing unless your own CSS uses it.${near.length ? ` Did you mean ${near.join(' or ')}?` : ''} The list is in references/ui-kit.md (name your own variables --${m.id}-...).`);
          }
        }
        app.themes.push({ ...def, id: themeId });
        return themeId;
      },
      use: (themeId) => { app.theme = themeId; },
      current: () => app.theme,
    },
    notice: (text) => { app.notices.push(String(text)); },
    study: {
      typeId: (name) => `${m.id}:${ownIds(name, 'Question type')}`,
      onSession(event, fn) {
        if (!['start', 'end'].includes(event)) throw new AddonApiError('study.onSession.on: the events are start and end');
        if (typeof fn !== 'function') throw new AddonApiError('study.onSession needs a function');
        const entry = { event, fn };
        app.sessionListeners.push(entry);
        return () => { app.sessionListeners = app.sessionListeners.filter((x) => x !== entry); };
      },
      extendType(type, def = {}) {
        if (!BUILTINS.questionTypes.includes(type)) throw new AddonApiError(`study.extendType: "${type}" is not one of PolyKit's question types`);
        const entry = { type, def };
        app.cardExtensions.push(entry);
        return () => { app.cardExtensions = app.cardExtensions.filter((x) => x !== entry); };
      },
      registerQuestionType(def = {}) {
        optionKeys(h, 'api.study.registerQuestionType', 'QuestionTypeDef', def);
        const type = `${m.id}:${ownIds(def.name, 'Question type')}`;
        if (app.questionTypes.has(type)) throw new AddonApiError(`Question type "${type}" already exists`);
        if (typeof def.render !== 'function') throw new AddonApiError('registerQuestionType needs render(q, deps)');
        if (def.editor && !['render', 'populate', 'collect'].every((k) => typeof def.editor[k] === 'function')) h.warn('api.study.registerQuestionType', `Question type "${def.name}": editor needs render, populate and collect functions.`);
        app.questionTypes.set(type, def);
        return type;
      },
      addImportSource(def = {}) {
        if (typeof def.open !== 'function') throw new AddonApiError('study.addImportSource needs open(ctx)');
        return () => {};
      },
      queue: async (opts) => sampleQueue(h, opts),
      mountQuestion: async (host, opts) => mountSampleQuestion(h, host, opts),
    },
    spotlight: {
      open(query = '') { h.app.spotlightQuery = String(query); },
      addProvider(fn) {
        if (typeof fn !== 'function') { h.warn('api.spotlight.addProvider', 'spotlight.addProvider needs a function; this one is ignored.'); return () => {}; }
        return keep(app.spotlight, fn);
      },
      addScope(def = {}) {
        if (typeof def.search !== 'function') throw new AddonApiError('spotlight.addScope needs search(query, ctx)');
        return () => {};
      },
      addCourseProvider(fn) {
        if (typeof fn !== 'function') throw new AddonApiError('spotlight.addCourseProvider needs a function');
        return () => {};
      },
    },
    surfaces: {
      list: () => [...SURFACES],
      addAction(def = {}) {
        optionKeys(h, 'api.surfaces.addAction', 'SurfaceActionDef', def);
        ownIds(def.id, 'Surface action');
        if (typeof def.run !== 'function') throw new AddonApiError('surfaces.addAction needs run()');
        if (def.surface === 'course.header.actions') h.warn('api.surfaces.addAction', 'PolyKit has no place called "course.header.actions" any more, so this button shows nowhere.');
        else if (!SURFACES.includes(def.surface)) throw new AddonApiError(`Unknown surface "${def.surface}". Use one of: ${SURFACES.join(', ')}`);
        return keep(app.surfaceActions, def);
      },
    },
    hub: {
      addTab(def = {}) {
        const panel = doc.createElement('div');
        panel.innerHTML = String(def.html || '');
        return panel;
      },
      show() {},
    },
    coursework: {
      registerProvider(def = {}) {
        if (typeof def.getData !== 'function') throw new AddonApiError('coursework.registerProvider needs getData(kind, ctx)');
        return keep(app.coursework, { ...def, id: def.id || m.id });
      },
      providers: () => [],
      list: () => [],
    },
    accounts: {
      register(def = {}) {
        optionKeys(h, 'api.accounts.register', 'AccountDef', def);
        ownIds(def.id || m.id, 'Account');
        return keep(app.accounts, def);
      },
      list: () => app.accounts.map((a) => ({ key: `${m.id}:${a.id || m.id}`, addonId: m.id, id: a.id || m.id, label: a.label || m.name, description: a.description || '', connected: Boolean(a.isConnected?.()) })),
      async open(key) { const a = app.accounts.find((x) => `${m.id}:${x.id || m.id}` === key); if (!a?.openConnect) return false; await a.openConnect(); return true; },
    },
    // h.app.asked lists the addons it offered; set h.app.answer to what the person then chose.
    addons: {
      async get(list, { reason = '' } = {}) {
        if (!Array.isArray(list) || !list.length || list.some((a) => !/^[a-z][a-z0-9-]{1,39}$/.test(String(a?.id || '')))) throw new AddonApiError('addons.get needs [{ id, repository }]');
        app.asked.push({ list: clone(list), reason });
        return app.answer || Object.fromEntries(list.map((a) => [a.id, 'left']));
      },
    },
    capabilities: capabilityApi(h, (app.capabilities = new Map()), m.id),
    brand: {
      set(next = {}) {
        optionKeys(h, 'api.brand.set', 'BrandOptions', next);
        Object.assign(app.brand, next);
      },
    },
    links: {
      add({ label, url, title } = {}) {
        if (!/^https?:\/\//i.test(String(url || ''))) throw new AddonApiError('links.add needs an http(s) url');
        const btn = doc.createElement('button');
        btn.className = 'nav-btn';
        btn.title = String(title || label || '');
        btn.textContent = String(label || '');
        doc.getElementById('addon-links-slot').appendChild(btn);
        app.links.push({ label, url, title });
        return btn;
      },
    },
    status: {
      add(chip = {}) {
        optionKeys(h, 'api.status.add', 'StatusChip', chip);
        ownIds(chip.id, 'Status');
        if (typeof chip.isOnline !== 'function') h.warn('api.status.add', `Status chip "${chip.id}": isOnline should be a function; without it the chip always shows offline.`);
        return keep(app.status, chip);
      },
      refresh: () => {},
    },
    sync: {
      register(fn) { if (typeof fn === 'function') return keep(app.syncHooks, fn); h.warn('api.sync.register', 'sync.register needs a function; this one is ignored.'); return () => {}; },
      onHydrate(fn) { if (typeof fn === 'function') return keep(app.hydrateHooks, fn); h.warn('api.sync.onHydrate', 'sync.onHydrate needs a function; this one is ignored.'); return () => {}; },
      run: async (force = true) => h.runSync(Boolean(force), 'addon'),
    },
    kip: {
      addLines(bank, lines) {
        if (String(bank || '').split('.').some((p) => p === '__proto__' || p === 'constructor' || p === 'prototype')) throw new AddonApiError(`Kip has no message bank "${bank}"`);
        if (!Array.isArray(lines)) throw new AddonApiError('kip.addLines(bank, lines): lines must be an array of strings');
      },
      addSignal(def = {}) {
        optionKeys(h, 'api.kip.addSignal', 'KipSignalDef', def);
        if (typeof def.when !== 'function') throw new AddonApiError('kip.addSignal needs when()');
        const key = `${m.id}:${ownIds(def.id, 'Kip signal')}`;
        if (def.expression && !KIP().EXPRESSION_CATALOG.includes(def.expression)) h.warn('api.kip.addSignal', `Kip has no face called "${def.expression}"; see api.kip.expressions().`);
        app.kipSignals.push({ ...def, key });
        return { ...def, key };
      },
      expressions: () => [...KIP().EXPRESSION_CATALOG],
      sceneOptions: () => ({ moods: [...KIP().EXPRESSION_CATALOG], vibes: [...KIP().VIBES], weathers: [...KIP().WEATHERS] }),
      progress: () => {
        const level = app.kipLevel;
        const floor = 40 * level * (level - 1);
        return { level, rankTitle: 'Student', xp: floor + app.kipXp, levelXp: 0, nextLevelXp: 80 * level };
      },
      appearance: () => clone(app.kipAppearance),
      sceneSvg(opts = {}) {
        const known = { mood: KIP().EXPRESSION_CATALOG, vibe: KIP().VIBES, weather: KIP().WEATHERS };
        for (const [name, list] of Object.entries(known)) {
          if (opts[name] !== undefined && !list.includes(opts[name])) throw new AddonApiError(`kip.sceneSvg: unknown ${name} "${opts[name]}". Use one of: ${list.join(', ')}`);
        }
        return '<svg viewBox="0 0 360 214" class="crt-scene-svg" role="img" aria-label="Kip"></svg>';
      },
      awardXp(points, { reason = '' } = {}) {
        const n = Math.round(Number(points));
        if (!Number.isFinite(n) || n < 1 || n > 1000) throw new AddonApiError('kip.awardXp takes 1 to 1000 points');
        app.kipXp += n;
        if (reason) app.toasts.push(`+${n} Kip XP: ${reason}`);
        return app.kipXp;
      },
      say(text) { app.kipSaid.push(String(text ?? '')); },
      addUnlocks(list) {
        if (!Array.isArray(list) || !list.length) throw new AddonApiError('kip.addUnlocks needs a list of rewards');
        const added = [];
        for (const u of list) {
          optionKeys(h, 'api.kip.addUnlocks', 'KipUnlockDef', u);
          const level = Math.round(Number(u && u.level));
          if (!Number.isFinite(level) || level < 2 || level > 50) throw new AddonApiError('A Kip reward needs a level from 2 to 50');
          if (!String(u.name || '').trim()) throw new AddonApiError('A Kip reward needs a name');
          const key = `${m.id}:${ownIds(u.id, 'Kip reward')}`;
          if (app.kipUnlocks.some((x) => x.key === key)) throw new AddonApiError(`Kip already has a reward called "${key}"`);
          added.push(keep(app.kipUnlocks, { ...u, key, level }));
        }
        if (list.length > 30) h.warn('api.kip.addUnlocks', 'Only the first 30 Kip rewards are listed.');
        return () => added.forEach((off) => off());
      },
      addChoice(def = {}) {
        optionKeys(h, 'api.kip.addChoice', 'KipChoiceDef', def);
        if (typeof def.value !== 'function' || typeof def.choose !== 'function') throw new AddonApiError('kip.addChoice needs value() and choose(id)');
        const options = Array.isArray(def.options) ? def.options : [];
        for (const o of options) ownIds(o && o.id, 'Choice option');
        if (options.length < 2) throw new AddonApiError('kip.addChoice needs at least two options');
        if (def.tab !== undefined && !['wardrobe', 'studio'].includes(def.tab)) throw new AddonApiError("kip.addChoice: tab must be 'wardrobe' or 'studio'");
        const key = `${m.id}:${ownIds(def.id, 'Choice')}`;
        if (app.kipChoices.some((c) => c.key === key)) throw new AddonApiError(`Kip's Customize already has a choice called "${key}"`);
        return keep(app.kipChoices, { ...def, key, options });
      },
      addCosmetics(list) {
        const { LIMITS, checkPiece, checkPatch } = KIP_EXTRAS();
        if (!Array.isArray(list) || !list.length) throw new AddonApiError('kip.addCosmetics needs a list of pieces');
        if (app.kipCosmetics.length + list.length > LIMITS.pieces) throw new AddonApiError(`An addon can add ${LIMITS.pieces} Kip cosmetics at most`);
        const refuse = (fn) => {
          try {
            return fn();
          } catch (err) {
            throw new AddonApiError(err.message);
          }
        };
        const pieces = list.map((def) => {
          optionKeys(h, 'api.kip.addCosmetics', 'KipCosmeticDef', def);
          if (def?.picture) optionKeys(h, 'api.kip.addCosmetics', 'KipPicture', def.picture);
          return refuse(() => checkPiece(def, { addonId: m.id, from: m.name, tidy: KIP().noDashes }));
        });
        const ids = [...app.kipCosmetics, ...pieces].map((p) => p.id);
        const twice = ids.find((id, i) => ids.indexOf(id) !== i);
        if (twice) throw new AddonApiError(`Kip already has a piece called "${twice}"`);
        const offs = pieces.map((p) => keep(app.kipCosmetics, p));
        return Object.freeze({
          update(pid, patch = {}) {
            const piece = pieces.find((p) => p.id === `${m.id}:${pid}` && app.kipCosmetics.includes(p));
            if (!piece) throw new AddonApiError(`Kip has no cosmetic "${pid}" from this call`);
            Object.assign(piece, refuse(() => checkPatch(piece, patch, KIP().noDashes)));
          },
          remove() { offs.splice(0).forEach((off) => off()); },
        });
      },
    },
    mcp: {
      addToolCard({ name, description = '' } = {}) {
        if (!/^[a-z][a-z0-9_]{1,63}$/.test(String(name || ''))) throw new AddonApiError('mcp.addToolCard needs a snake_case tool name');
        app.mcpToolCards.push({ name: String(name), description: String(description) });
        return { name: String(name), description: String(description) };
      },
    },
    schedule: {
      get: () => state.classSchedule,
      set(data) {
        if (data && !Array.isArray(data.courses)) h.warn('api.schedule.set', 'schedule.set: the schedule needs a courses array ({ term, courses: [{ subject, courseNumber, title, meetings: [...] }] }).');
        state.classSchedule = data ? ClassSchedule.normalizeClassSchedule(data, { source: m.id }) : null;
        return true;
      },
      decorateCourse(fn) {
        if (typeof fn !== 'function') throw new AddonApiError('schedule.decorateCourse needs a function');
        return keep(app.courseDecorators, fn);
      },
    },
    render: () => {},
  };
  addContent(api, contentMembers(h, m.id, 'app', contentOptions(h)));
  addSurfaces(api, app, m.id);
  const frozen = strict(api, 'app', 'api');
  return { api: frozen, doc, timers, switchView };
}

const SURFACES = ['study.sidebar.create', 'study.overview.empty', 'study.decks.empty', 'study.ribbon.study', 'dashboard.toolbar', 'tasks.toolbar'];

/** Adds to a harness list and returns the remover PolyKit would return. */
function keep(list, entry) {
  list.push(entry);
  return () => {
    const at = list.indexOf(entry);
    if (at >= 0) list.splice(at, 1);
  };
}

function browserGlobals(h, doc, timers, where) {
  const blocked = (what) => () => {
    const msg = `${what} cannot reach the internet from a PolyKit window (content security policy). Do it in your main module and call it with api.invoke.`;
    h.error(where, msg);
    const err = new TypeError(`Failed to fetch: ${msg}`);
    err.pkReported = true;
    return Promise.reject(err);
  };
  const g = standIns(doc, Event, (name) => h.warn(where, `The test has no ${name}: code that waits for it stops there. Try that part in PolyKit (pkaddon dev); api.storage is the easy way to save things.`));
  Object.assign(g, {
    document: doc,
    console: {
      log: (...a) => h.log('info', ...a),
      info: (...a) => h.log('info', ...a),
      debug: (...a) => h.log('info', ...a),
      warn: (...a) => h.log('warn', ...a),
      error: (...a) => h.log('error', ...a),
    },
    localStorage: makeStorage(),
    sessionStorage: makeStorage(),
    navigator: { platform: h.platform === 'mac' ? 'MacIntel' : 'Win32', userAgent: 'PolyKit-harness', clipboard: { writeText: async () => {}, readText: async () => '' }, language: 'en' },
    location: { href: 'polykit://app/index.html', protocol: 'polykit:', host: 'app', reload() {} },
    fetch: blocked('fetch()'),
    XMLHttpRequest: class { open() { blocked('XMLHttpRequest')(); } send() {} setRequestHeader() {} },
    WebSocket: class { constructor() { blocked('WebSocket')(); } },
    Date: h.clock.Date,
    Event,
    CustomEvent,
    KeyboardEvent: Event,
    MouseEvent: Event,
    AbortController,
    AbortSignal,
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    structuredClone,
    Intl,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    getComputedStyle: () => ({ getPropertyValue: () => '' }),
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} takeRecords() { return []; } },
    IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
    alert: () => h.warn(where, 'alert() blocks the whole window; use api.toast(text) instead.'),
    confirm: () => true,
    prompt: () => null,
    open: () => { h.warn(where, 'window.open() is blocked in PolyKit; open links with an <a href> (they open in the browser) or api.links.add.'); return null; },
    performance: { now: () => performance.now(), mark() {}, measure() {} },
    crypto: { randomUUID: () => require('crypto').randomUUID(), getRandomValues: (a) => require('crypto').getRandomValues(a), subtle: require('crypto').webcrypto.subtle },
    ...timers,
  });
  g.window = g;
  g.self = g;
  g.globalThis = g;
  g.addEventListener = (...a) => doc.addEventListener(...a);
  g.removeEventListener = (...a) => doc.removeEventListener(...a);
  g.dispatchEvent = (e) => doc.dispatchEvent(e);
  g.innerWidth = 1400;
  g.innerHeight = 900;
  g.devicePixelRatio = 1;
  return g;
}

function runScripts(h, files, sandbox, label) {
  const ctx = vm.createContext(sandbox);
  for (const rel of files) {
    const abs = path.join(h.dir, rel);
    if (!fs.existsSync(abs)) { h.error(label, `${rel} is listed in addon.json but does not exist.`); continue; }
    try {
      vm.runInContext(fs.readFileSync(abs, 'utf8'), ctx, { filename: abs });
    } catch (err) {
      h.error(rel, `${rel} threw while loading: ${describeError(h, err)}`);
    }
  }
  return ctx;
}

function describeError(h, err) {
  if (!err) return String(err);
  const where = String(err.stack || '').split('\n').find((l) => l.includes(h.dir));
  const loc = where ? ` (${where.trim().replace(/^at\s+/, '').replace(h.dir + path.sep, '')})` : '';
  return `${err.message || err}${loc}`;
}

// ------------------------------------------------------------------ MCP

function zStub() {
  const make = (desc) => new Proxy(function z() {}, {
    get(_t, prop) {
      if (prop === '_pk') return desc;
      if (prop === 'then' || typeof prop === 'symbol') return undefined;
      return (...args) => {
        const next = { ...desc };
        if (['string', 'number', 'boolean', 'array', 'object', 'enum', 'literal', 'any', 'unknown', 'union', 'date', 'record', 'nativeEnum', 'null', 'bigint', 'coerce'].includes(prop) && !desc.type) next.type = String(prop);
        if (prop === 'optional' || prop === 'nullish' || prop === 'default') next.optional = true;
        if (prop === 'enum') next.values = args[0];
        if (prop === 'describe') next.description = args[0];
        // Bounds that real zod enforces, so a test sees the same rejections PolyKit's MCP server gives.
        if (prop === 'int') next.int = true;
        if (prop === 'min' || prop === 'gte') next.min = Number(args[0]);
        if (prop === 'max' || prop === 'lte') next.max = Number(args[0]);
        if (prop === 'gt') next.gt = Number(args[0]);
        if (prop === 'lt') next.lt = Number(args[0]);
        if (prop === 'positive') next.gt = 0;
        if (prop === 'nonnegative') next.min = 0;
        if (prop === 'length') { next.min = Number(args[0]); next.max = Number(args[0]); }
        if (prop === 'nonempty') next.min = 1;
        return make(next);
      };
    },
  });
  return make({});
}

function mcpRun(h) {
  const m = h.manifest;
  // As in PolyKit: any tool reads; writing needs readOnlyHint: false, removing also destructiveHint: true.
  const toolScope = new AsyncLocalStorage();
  const guard = (op) => {
    if (op === 'read') return;
    const tool = toolScope.getStore();
    if (!tool) throw new AddonApiError('Data can only be changed while one of your tools is running');
    if (tool.readOnlyHint !== false) throw new AddonApiError('This tool is marked read-only: give it annotations.WRITE_ANNOTATIONS to change data');
    if (op === 'remove' && tool.destructiveHint !== true) throw new AddonApiError('Removing needs a tool with annotations.DESTRUCTIVE_WRITE_ANNOTATIONS');
  };
  const tools = new Map();
  const server = {
    registerTool(name, def, handler) { tools.set(String(name), { name: String(name), def, handler }); },
    tool(name) { h.error('mcp', `server.tool("${name}") is the old SDK call; use opts.registerTool(server, { name, description, shape, run }).`); },
  };
  const registerTool = (srv, def = {}) => {
    if (srv !== server) h.error('mcp', 'registerTool(server, def): pass the server you were given as the first argument.');
    const name = String(def.name || '');
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(name)) throw new AddonApiError(`MCP tool name "${name}": letters, digits, _ and - only (up to 64).`);
    const want = `${m.id.replace(/-/g, '_')}_`;
    if (!name.startsWith(want) && !name.startsWith(`${m.id}_`)) h.warn('mcp', `MCP tool "${name}" should start with "${want}" so it never clashes with PolyKit's tools or another addon's.`);
    if (tools.has(name)) throw new AddonApiError(`MCP tool "${name}" is registered twice`);
    if (!def.description || String(def.description).length < 20) h.warn('mcp', `MCP tool "${name}": write a description that says what it does and when to use it; the AI picks tools by it.`);
    if (typeof def.run !== 'function') throw new AddonApiError(`MCP tool "${name}" needs run(args)`);
    if (def.shape && typeof def.shape !== 'object') throw new AddonApiError(`MCP tool "${name}": shape must be an object of zod fields`);
    tools.set(name, { name, def, handler: null });
  };
  const describeActions = (actions) => Object.entries(actions || {}).map(([n, s]) => `\`${n}\` (required: ${(s && s.required && s.required.join(', ')) || 'none'})`).join('; ');
  const annotations = { READ_ONLY_ANNOTATIONS: { readOnlyHint: true }, WRITE_ANNOTATIONS: { readOnlyHint: false }, DESTRUCTIVE_WRITE_ANNOTATIONS: { readOnlyHint: false, destructiveHint: true } };
  const sharedData = { read: () => clone(h.main.sharedData ? h.main.sharedData() : null) };
  const data = {
    dir: h.dataDir,
    readJson: (file, fallback = null) => {
      const abs = path.resolve(h.dataDir, ...String(file || '').replace(/\\/g, '/').split('/'));
      if (!abs.startsWith(path.resolve(h.dataDir) + path.sep)) return fallback;
      try { return JSON.parse(fs.readFileSync(abs, 'utf8')); } catch { return fallback; }
    },
    writeJson: (file, value) => {
      const abs = path.resolve(h.dataDir, ...String(file || '').replace(/\\/g, '/').split('/'));
      if (!abs.startsWith(path.resolve(h.dataDir) + path.sep)) throw new AddonApiError(`opts.data.writeJson("${file}"): the path must stay inside your data folder`);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, JSON.stringify(value, null, 2));
      return true;
    },
    deleteFile: (file) => {
      const abs = path.resolve(h.dataDir, ...String(file || '').replace(/\\/g, '/').split('/'));
      if (!abs.startsWith(path.resolve(h.dataDir) + path.sep)) throw new AddonApiError(`opts.data.deleteFile("${file}"): the path must stay inside your data folder`);
      fs.rmSync(abs, { force: true });
      return true;
    },
  };
  // PolyKit's own tools do not run in the harness: a test gives answers with opts.polykitTools { name: value | fn(args) }.
  h.polykitCalls = [];
  const polykit = {
    list: () => BUILTINS.mcpTools.slice(),
    async call(name, args = {}) {
      const n = String(name || '');
      if (!BUILTINS.mcpTools.includes(n)) throw new AddonApiError(`PolyKit has no tool "${n}". Its tools: ${BUILTINS.mcpTools.join(', ')}`);
      // As in PolyKit: a tool may call only tools no stronger than its own annotations.
      const tool = toolScope.getStore();
      if (!tool) throw new AddonApiError('polykit.call works only while one of your tools is running');
      const access = BUILTINS.mcpToolAccess[n];
      if (access !== 'read') {
        if (tool.readOnlyHint !== false) throw new AddonApiError(`${n} changes data: give your read-only tool annotations.WRITE_ANNOTATIONS`);
        if (access === 'destructive' && tool.destructiveHint !== true) throw new AddonApiError(`${n} can remove or overwrite data: your tool needs annotations.DESTRUCTIVE_WRITE_ANNOTATIONS`);
      }
      h.polykitCalls.push({ name: n, args: clone(args) });
      const given = (h.opts.polykitTools || {})[n];
      if (given === undefined) {
        h.warn('opts.polykit.call', `opts.polykit.call("${n}") ran in the test harness, which does not run PolyKit's tools; it answered { success: true }. Give answers with the polykitTools option to test what your tool does with real results.`);
        return { success: true };
      }
      return clone(typeof given === 'function' ? await given(clone(args)) : given);
    },
  };
  const html = {
    parse(markup) {
      try { return require('cheerio').load(String(markup || '')); } catch {
        const doc = createDocument();
        const root = doc.createElement('div');
        root.innerHTML = String(markup || '');
        const $ = (sel) => ({ text: () => root.querySelector(sel)?.textContent || '', length: root.querySelectorAll(sel).length });
        $.html = () => String(markup || '');
        return $;
      }
    },
  };
  const given = { server, z: zStub(), addon: { id: m.id, name: m.name }, data, cache: cacheFolder(h), polykit, html, tasks: { list: () => clone(h.taskList) }, study: { decks: () => deckSummaries(h.deckList), deck: (deckId) => clone(h.deckList.find((d) => d.id === String(deckId)) || null) }, sharedData, registerTool, describeActions, annotations, downloadManager: null, offlineVault: null };
  addContent(given, contentMembers(h, m.id, 'mcp', { ...contentOptions(h), guard }));
  const opts = strict(given, 'mcp', 'opts');
  try {
    const mod = runCommonJs(h, m.mcp);
    if (typeof mod.register !== 'function') h.error(m.mcp, `${m.mcp} must export register(opts): exports.register = ({ server, z, registerTool }) => { ... }`);
    else mod.register(opts);
  } catch (err) {
    h.error(m.mcp, `${m.mcp} failed: ${describeError(h, err)}`);
  }
  async function call(name, args = {}) {
    const t = tools.get(String(name));
    if (!t) throw new AddonApiError(`No MCP tool "${name}". Tools: ${[...tools.keys()].join(', ') || 'none'}.`);
    if (t.handler) return toolScope.run(t.def?.annotations || {}, () => t.handler(args));
    const def = t.def;
    const fields = Object.keys(def.shape || {});
    const allowed = def.actions ? ['action', ...fields] : fields;
    const unknown = Object.keys(args).filter((k) => !allowed.includes(k));
    if (unknown.length) return { isError: true, error: `Unknown parameter(s): ${unknown.join(', ')}. Valid parameters (snake_case): ${allowed.join(', ') || 'none'}` };
    for (const f of fields) {
      const d = def.shape[f] && def.shape[f]._pk;
      if (d && !d.optional && args[f] === undefined) return { isError: true, error: `${f}: Required` };
      if (d && d.type && args[f] !== undefined) {
        const t2 = Array.isArray(args[f]) ? 'array' : typeof args[f];
        const want = d.type === 'enum' ? 'string' : d.type;
        if (['string', 'number', 'boolean', 'array', 'object'].includes(want) && t2 !== want) return { isError: true, error: `${f}: Expected ${want}, received ${t2}` };
        if (d.type === 'enum' && Array.isArray(d.values) && !d.values.includes(args[f])) return { isError: true, error: `${f}: Invalid enum value. Expected ${d.values.map((v) => `'${v}'`).join(' | ')}` };
        const v = args[f];
        const size = typeof v === 'number' ? v : (typeof v === 'string' || Array.isArray(v)) ? v.length : null;
        const unit = typeof v === 'number' ? '' : typeof v === 'string' ? ' character(s)' : ' item(s)';
        if (size !== null) {
          if (d.int && typeof v === 'number' && !Number.isInteger(v)) return { isError: true, error: `${f}: Expected integer, received float` };
          if (d.min !== undefined && size < d.min) return { isError: true, error: `${f}: must be at least ${d.min}${unit}` };
          if (d.max !== undefined && size > d.max) return { isError: true, error: `${f}: must be at most ${d.max}${unit}` };
          if (d.gt !== undefined && !(size > d.gt)) return { isError: true, error: `${f}: must be greater than ${d.gt}${unit}` };
          if (d.lt !== undefined && !(size < d.lt)) return { isError: true, error: `${f}: must be less than ${d.lt}${unit}` };
        }
      }
    }
    if (def.actions && !(args.action in def.actions)) return { isError: true, error: `action: Invalid enum value. Expected ${Object.keys(def.actions).map((a) => `'${a}'`).join(' | ')}` };
    try {
      const res = await toolScope.run(def.annotations || {}, () => def.run(args));
      return clone(res);
    } catch (err) {
      return { isError: true, error: err.message };
    }
  }
  return { tools, call };
}

// ------------------------------------------------------------------ loadAddon

/**
 * Loads an addon folder and runs it.
 * opts: { capabilities: { name: standIn }, settings, secrets, sharedData, tasks, schedule,
 *         platform: 'win'|'mac'|'linux', windows: ['kipPet','kipPanel'], quiet: false }
 */
async function loadAddon(dir, opts = {}) {
  const abs = path.resolve(dir);
  const raw = JSON.parse(fs.readFileSync(path.join(abs, 'addon.json'), 'utf8'));
  const manifest = normalizeManifest(raw);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `pkaddon-${manifest.id}-`));
  const platform = opts.platform || (process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'win' : 'linux');
  const shortcutsMod = Shortcuts();
  const shortcutProblems = shortcutsMod.setAddonActions([manifest]) || [];
  const bindings = shortcutsMod.resolveBindings({}, platform);

  const h = {
    opts,
    id: manifest.id,
    dir: abs,
    manifest,
    platform,
    bindings,
    userDataDir: tmp,
    dataDir: path.join(tmp, 'addon-data', manifest.id),
    problems: [],
    logs: [],
    emitted: [],
    listeners: [],
    notifications: [],
    menuItems: [],
    electronCalls: [],
    logins: [],
    pending: new Set(),
    main: { handlers: new Map(), parsers: new Map(), alertSources: [], exports: null, api: null },
    clock: createClock(),
    taskList: clone(opts.tasks || sampleTasks()),
    deckList: clone(opts.decks || sampleDecks()),
    ratedCards: new Set(), // cards rated in api.study.mountQuestion
    app: null,
    windows: {},
    mcp: null,
    log(level, ...args) {
      const text = args.map((a) => (typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })())).join(' ');
      this.logs.push({ level, text });
      if (!opts.quiet && level === 'error') process.stderr.write(`[${manifest.id}] ${text}\n`);
    },
    warn(where, message) { if (!this.problems.some((p) => p.message === message)) this.problems.push({ level: 'warning', where, message }); },
    error(where, message) { if (!this.problems.some((p) => p.message === message)) this.problems.push({ level: 'error', where, message }); },
    uncaught(label, err) { if (err && err.pkReported) return; this.error(label, `Uncaught error in ${label}: ${describeError(this, err)}`); },
    /** Runs addon code like PolyKit does: a throw (or a rejected promise) is recorded, not fatal. */
    call(label, fn) {
      try {
        const r = fn();
        if (r && typeof r.then === 'function') {
          const p = Promise.resolve(r).catch((err) => this.uncaught(label, err));
          this.pending.add(p);
          p.finally(() => this.pending.delete(p));
        }
        return r;
      } catch (err) {
        this.uncaught(label, err);
        return undefined;
      }
    },
  };
  fs.mkdirSync(h.dataDir, { recursive: true });
  for (const p of shortcutProblems) h.error('addon.json shortcuts', p.message);

  /** Calls a main-module handler as the window does (structured clone both ways, errors become { success:false }). */
  /** A plain copy (JSON round trip) of a value made inside app or window scripts, for assert.deepStrictEqual. */
  h.plain = (v) => clone(v);
  h.invoke = async (name, ...args) => {
    const sent = ipcClone(args, `The arguments of api.invoke("${name}")`);
    const fn = h.main.handlers.get(String(name));
    if (!fn) {
      const known = [...h.main.handlers.keys()];
      const sugg = Catalog.suggest(String(name), known, 1);
      const msg = `The addon has no "${name}" action.`;
      h.error(`api.invoke("${name}")`, `${msg} Handlers: ${known.join(', ') || 'none'}${sugg.length ? `; did you mean "${sugg[0]}"?` : ''}`);
      return { success: false, message: msg };
    }
    try {
      const res = await fn(...sent);
      return res === undefined ? null : ipcClone(res, `The result of the "${name}" handler`);
    } catch (err) {
      if (err instanceof AddonApiError) h.error(`handler ${name}`, err.message);
      return { success: false, message: err && err.message ? err.message : String(err) };
    }
  };

  h.settle = async (ms = 0) => {
    for (let i = 0; i < 20; i += 1) {
      await new Promise((r) => setImmediate(r));
      if (!h.pending.size) continue;
      // Work that waits for the person (a notice with a button, say) never ends by itself, so it is not waited for again.
      const work = [...h.pending];
      let timer;
      const ended = await Promise.race([
        Promise.allSettled(work).then(() => true),
        new Promise((r) => { timer = setTimeout(r, opts.settleMs || 3000, false); }),
      ]);
      clearTimeout(timer);
      if (!ended) for (const p of work) h.pending.delete(p);
    }
    if (ms) await new Promise((r) => setTimeout(r, ms));
  };

  if (opts.now !== undefined) h.clock.set(opts.now);

  // 1. main module
  if (manifest.main) {
    h.main.api = mainApi(h, opts);
    try {
      const mod = runCommonJs(h, manifest.main);
      h.main.exports = mod;
      if (typeof mod.activate !== 'function') h.error(manifest.main, `${manifest.main} must export activate(api): exports.activate = async (api) => { ... }`);
      else await withTimeout(Promise.resolve(mod.activate(h.main.api)), 8000, `${manifest.main} activate()`);
    } catch (err) {
      h.error(manifest.main, `${manifest.main} activate failed: ${err instanceof AddonApiError ? err.message : describeError(h, err)}`);
    }
  }

  // 2. app scripts
  const r = manifest.renderer || { scripts: [], styles: [] };
  if (r.scripts && r.scripts.length) {
    const { api, doc, timers, switchView } = appWindow(h, opts);
    h.app.switchView = switchView;
    let init = null;
    let calls = 0;
    const sandbox = browserGlobals(h, doc, timers, 'app scripts');
    sandbox.PolyKitAddons = Object.freeze({
      register(id, fn) {
        calls += 1;
        if (String(id) !== manifest.id) h.error('app scripts', `PolyKitAddons.register("${id}") must use your manifest id "${manifest.id}".`);
        else if (typeof fn !== 'function') h.error('app scripts', 'PolyKitAddons.register(id, fn) needs a function.');
        else init = fn;
      },
    });
    runScripts(h, r.scripts, sandbox, 'app scripts');
    if (calls > 1) h.error('app scripts', `PolyKitAddons.register was called ${calls} times; call it once and do everything in that function.`);
    if (!init && calls === 0) h.error('app scripts', 'its scripts did not call PolyKitAddons.register');
    if (init) {
      try {
        await withTimeout(Promise.resolve(init(api)), 8000, 'PolyKitAddons.register init');
      } catch (err) {
        h.error('app init', `init failed: ${err instanceof AddonApiError ? err.message : describeError(h, err)}`);
      }
    }
    h.app.api = api;
    h.app.view = (viewId) => (h.app.views.get(viewId) || {}).section || null;
    h.app.tab = (tabId) => {
      const t = h.app.tabs.get(`${manifest.id}-${tabId}`) || h.app.tabs.get(String(tabId));
      if (!t) throw new AddonApiError(`No Hub tab "${tabId}". Your tabs: ${[...h.app.tabs.keys()].map((k) => k.slice(manifest.id.length + 1)).join(', ') || 'none'} (the id you gave addTab).`);
      return t.panel;
    };
    /** Fires a DOM event on an element, like a person would: h.app.fire(input, 'change'). Bubbles. */
    h.app.fire = (el, type, init = {}) => {
      if (!el || typeof el.dispatchEvent !== 'function') throw new AddonApiError(`h.app.fire(el, "${type}"): el is not an element (did querySelector find it?).`);
      const ev = new Event(String(type), { bubbles: true, cancelable: true, ...init });
      for (const [k, v] of Object.entries(init)) if (!(k in ev)) ev[k] = v;
      return el.dispatchEvent(ev);
    };
    /** Sets an input's value (or checked state) and fires input and change, like typing or ticking. */
    h.app.type = (el, value) => {
      if (!el) throw new AddonApiError('h.app.type(el, value): el is not an element (did querySelector find it?).');
      if (el.type === 'checkbox' || el.type === 'radio') el.checked = Boolean(value);
      else el.value = String(value);
      h.app.fire(el, 'input');
      return h.app.fire(el, 'change');
    };
    /** Draws a card of one of your question types in a mode, like the Study Hub: see references/testing.md. */
    h.app.question = (type, qopts = {}) => {
      const full = h.app.questionTypes.has(type) ? type : `${manifest.id}:${type}`;
      const def = h.app.questionTypes.get(full);
      if (!def) throw new AddonApiError(`No question type "${type}". Yours: ${[...h.app.questionTypes.keys()].join(', ') || 'none'}.`);
      return renderQuestion(h, full, def, qopts);
    };
    h.app.show = (viewId) => switchView(viewId);
    h.app.pressShortcut = (name) => {
      const s = (manifest.shortcuts || []).find((x) => x.name === name);
      if (!s) throw new AddonApiError(`No shortcut "${name}" in addon.json`);
      const fn = h.app.shortcutHandlers.get(name);
      if (fn) return h.call(`shortcut ${name}`, fn);
      if (s.view) return switchView(s.view);
      h.warn(`shortcut ${name}`, `Shortcut "${name}" has no view and no api.shortcuts.on handler, so pressing it does nothing.`);
      return undefined;
    };
    h.app.mountWidget = (id, data) => {
      const w = h.app.widgets.get(id);
      if (!w) throw new AddonApiError(`No Today card "${id}"`);
      const { spec } = w;
      let root = null;
      if (spec.html) { const holder = doc.createElement('div'); holder.innerHTML = spec.html; root = holder.firstElementChild; }
      else if (spec.create) root = spec.create(doc);
      else if (spec.root) root = spec.root(doc);
      if (root) doc.getElementById('pk-bento-parking').appendChild(root);
      const ctx = { id, instanceId: `${id}#${w.instances.length + 1}`, config: {}, root, timers: timerScope(h), signal: new AbortController().signal };
      w.instances.push(ctx);
      if (spec.mount) h.call(`${id} mount`, () => spec.mount(root, ctx));
      if (spec.update) h.call(`${id} update`, () => spec.update(structuredClone(data || { sched: h.app.state.classSchedule, dashboard: h.app.state.dashboard, stats: {} }), ctx));
      return ctx;
    };
  } else if (r.styles && r.styles.length) {
    h.warn('addon.json', 'renderer.styles without renderer.scripts: the styles load, but nothing registers with PolyKit.');
  }

  h.runSync = async (force = true, reason = 'auto') => {
    if (!h.app) return null;
    for (const fn of h.app.hydrateHooks) await h.call('sync.onHydrate', () => fn());
    for (const fn of h.app.syncHooks) await h.call('sync.register', () => fn({ force, reason, render: () => {} }));
    await h.settle();
    return { success: true };
  };

  // The Pomodoro timer moves on, as PolyKit's does: listeners hear it, and each action's when() is asked again.
  const pomodoroStep = (patch) => {
    if (!h.app) return null;
    const before = clone(h.app.state.pomodoro);
    Object.assign(h.app.state.pomodoro, patch);
    const now = clone(h.app.state.pomodoro);
    for (const l of h.app.pomodoroListeners.slice()) h.call('pomodoro.onChange', () => l.fn(clone(now), clone(before)));
    return now;
  };
  /** A focus session ends: the break that follows has focusCompleted. */
  h.finishFocus = async () => {
    const p = h.app && h.app.state.pomodoro;
    if (!p) return null;
    pomodoroStep({ phase: p.cycle >= 4 ? 'long_break' : 'short_break', running: false, paused: false, completedToday: p.completedToday + 1, focusCompleted: true, remainingSec: 300, totalSec: 300 });
    await h.settle();
    return clone(h.app.state.pomodoro);
  };
  /** The break ends: back to focus. */
  h.endBreak = async () => {
    const p = h.app && h.app.state.pomodoro;
    if (!p) return null;
    pomodoroStep({ phase: 'focus', running: false, paused: false, cycle: p.phase === 'long_break' ? 1 : p.cycle + 1, focusCompleted: false, remainingSec: 1500, totalSec: 1500 });
    await h.settle();
    return clone(h.app.state.pomodoro);
  };
  /** The addon's top bar buttons as they stand: [{ id, label, text, hidden }]. */
  h.topbarButtons = () => ((h.app && h.app.topbarButtons) || []).filter((b) => !b.removed)
    .map((b) => ({ id: b.id, label: b.def.label, text: b.def.text || '', tone: b.def.tone || 'neutral', after: b.def.after || 'sync', hidden: b.hidden }));
  /** Clicks one of the addon's top bar buttons. A hidden button cannot be clicked, as in PolyKit. */
  h.clickTopbarButton = async (id) => {
    const list = ((h.app && h.app.topbarButtons) || []).filter((b) => !b.removed);
    const b = list.find((x) => x.id === id || x.key === id);
    if (!b) {
      h.error('topbar button', `There is no topbar button "${id}". Buttons: ${list.map((x) => x.id).join(', ') || 'none'}.`);
      return false;
    }
    if (b.hidden) {
      h.error('topbar button', `The topbar button "${b.id}" is hidden right now, so it cannot be clicked.`);
      return false;
    }
    await h.call(`topbar button ${b.id}`, () => b.def.onClick());
    await h.settle();
    return true;
  };
  /** Whether PolyKit would show this action now. */
  const actionShows = (a) => {
    const now = clone(h.app.state.pomodoro);
    return Boolean(a.when ? a.when(now) : now.phase !== 'focus');
  };
  /** Presses a Pomodoro action (as from the Pomodoro sheet), finishing a focus session first if it is not showing. */
  h.runPomodoroAction = async (id) => {
    const list = (h.app && h.app.pomodoroActions) || [];
    const a = id ? list.find((x) => x.key === `${manifest.id}:${id}` || x.id === id) : list[0];
    if (!a) {
      h.error('pomodoro action', `There is no Pomodoro action "${id}". Actions: ${list.map((x) => x.id).join(', ') || 'none'}.`);
      return false;
    }
    if (!actionShows(a)) await h.finishFocus();
    if (!actionShows(a)) {
      h.error('pomodoro action', `The Pomodoro action "${a.id}" does not show after a finished focus session, so it cannot be pressed.`);
      return false;
    }
    await h.call(`pomodoro action ${a.id}`, () => a.run());
    await h.settle();
    return true;
  };

  // 3. Kip windows
  for (const [win, def] of Object.entries(manifest.windows || {})) {
    if (opts.windows && !opts.windows.includes(win)) continue;
    if (!def.scripts || !def.scripts.length) continue;
    const doc = createDocument();
    wireDoc(h, doc);
    const timers = timerScope(h);
    const kip = (() => { delete require.cache[require.resolve('./shared/kipData')]; return require('./shared/kipData'); })();
    const walk = (rootObj, p) => {
      const parts = String(p || '').split('.').filter(Boolean);
      if (!parts.length) throw new AddonApiError('A Kip path is empty');
      if (parts.some((x) => x === '__proto__' || x === 'constructor' || x === 'prototype')) throw new AddonApiError(`Kip has no "${p}"`);
      let node = rootObj;
      for (const part of parts.slice(0, -1)) {
        if (!node || typeof node !== 'object' || !Object.prototype.hasOwnProperty.call(node, part)) throw new AddonApiError(`Kip has no "${p}"`);
        node = node[part];
      }
      return [node, parts[parts.length - 1]];
    };
    let init = null;
    const sandbox = browserGlobals(h, doc, timers, `${win} scripts`);
    sandbox.PolyKitAddonWindow = Object.freeze({ name: win, register(id, fn) { if (String(id) === manifest.id && typeof fn === 'function') init = fn; else h.error(`${win} scripts`, `PolyKitAddonWindow.register("${id}") must use your manifest id "${manifest.id}" and a function.`); }, failures: () => [] });
    runScripts(h, def.scripts, sandbox, `${win} scripts`);
    const api = strict({
      id: manifest.id,
      window: win,
      invoke: (name, ...args) => h.invoke(name, ...args),
      on(name, fn) { if (typeof fn !== 'function') return () => {}; const l = { name: String(name), fn }; h.listeners.push(l); return () => { h.listeners = h.listeners.filter((x) => x !== l); }; },
      storage: AddonStorage.create(manifest.id, h.addonStorage || (h.addonStorage = makeStorage())),
      themes: { current: () => null, onChange: () => () => {} },
      kip: {
        addLines(bank, lines) {
          const [parent, key] = walk(kip.MESSAGE_BANK, bank);
          if (!Array.isArray(parent[key])) {
            const banks = Object.keys(kip.MESSAGE_BANK);
            const sugg = Catalog.suggest(String(bank), banks, 2);
            h.warn('api.kip.addLines', `api.kip.addLines("${bank}"): Kip has no "${bank}" bank, so a new one is made that Kip never reads${sugg.length ? `; did you mean ${sugg.map((s) => `"${s}"`).join(' or ')}` : ''}. Banks: ${banks.join(', ')}.`);
            parent[key] = [];
          }
          if (!Array.isArray(lines)) throw new AddonApiError('api.kip.addLines(bank, lines): lines must be an array of strings');
          for (const line of lines) parent[key].push(kip.noDashes ? kip.noDashes(String(line)) : String(line));
        },
      },
    }, 'window', 'api');
    if (!init) h.error(`${win} scripts`, `The ${win} scripts did not call PolyKitAddonWindow.register('${manifest.id}', (api) => { ... }).`);
    else {
      try { await Promise.resolve(init(api)); } catch (err) { h.error(`${win} init`, `${win} init failed: ${err instanceof AddonApiError ? err.message : describeError(h, err)}`); }
    }
    h.windows[win] = { api, document: doc, kip, timers };
  }

  // 4. MCP
  if (manifest.mcp) h.mcp = mcpRun(h);

  await h.settle();

  /** Exercises everything the addon registered, as a person and PolyKit would. Returns { ok, steps, problems }. */
  h.smoke = async () => {
    const steps = [];
    const before = h.problems.length;
    const step = async (name, fn) => {
      const n = h.problems.filter((p) => p.level === 'error').length;
      try {
        await fn();
        await h.settle();
        const added = h.problems.filter((p) => p.level === 'error').slice(n);
        steps.push({ name, ok: added.length === 0, message: added.map((p) => p.message).join(' | ') });
      } catch (err) {
        const msg = err instanceof AddonApiError ? err.message : describeError(h, err);
        h.error(name, msg);
        steps.push({ name, ok: false, message: msg });
      }
    };
    if (manifest.main) await step('main module starts', () => {});
    for (const p of manifest.provides || []) await step(`provides ${p.name} (${p.in})`, () => {
      const own = p.in === 'main' ? h.main.capabilities : h.app?.capabilities;
      if (!own?.has(p.name)) throw new AddonApiError(`addon.json "provides" lists "${p.name}" in "${p.in}", but the addon did not call api.capabilities.provide('${p.name}', …) there while starting.`);
      for (const key of Object.keys(p.members)) {
        const member = key.split('(')[0];
        if (own.get(p.name)?.[member] === undefined) throw new AddonApiError(`addon.json "provides" lists "${member}" on "${p.name}", but what the addon provides has no such member.`);
      }
    });
    if (h.app) {
      const app = h.app;
      for (const [id] of app.views) await step(`view ${id}: open`, () => app.switchView(id));
      for (const [id, v] of app.views) {
        for (const cmd of v.def.spotlight || []) {
          if (typeof cmd?.run === 'function') await step(`view ${id}: search command "${cmd.label}"`, () => h.call(`search command "${cmd.label}"`, () => cmd.run()));
        }
      }
      for (const [id] of app.views) await step(`view ${id}: click every button`, async () => {
        const section = app.views.get(id).section;
        for (const b of section.querySelectorAll('button, [data-action], a[href^="#"]')) { if (!b.disabled) b.click(); await h.settle(); }
      });
      for (const [id] of app.widgets) await step(`Today card ${id}: mount and update`, () => app.mountWidget(id));
      if (app.themes.length) {
        const varCount = app.themes.reduce((n, t) => n + Object.keys(t.vars || {}).length, 0);
        await step(`themes: ${app.themes.length} registered, ${varCount} CSS vars checked`, () => {});
      }
      for (const c of app.stats) await step(`Stat card ${c.key}: value`, () => c.value({ schedule: clone(app.state?.classSchedule ?? null), stats: {}, state: app.state }));
      for (const [tabId, t] of app.tabs) await step(`Hub tab ${tabId}: open`, () => { if (t.def.onShow) return t.def.onShow(t.panel); return undefined; });
      for (const [tabId, t] of app.tabs) await step(`Hub tab ${tabId}: click every button`, async () => {
        for (const b of t.panel.querySelectorAll('button, [data-action], a[href^="#"]')) { if (!b.disabled) b.click(); await h.settle(); }
      });
      for (const s of manifest.shortcuts || []) await step(`shortcut ${s.name}: press`, () => app.pressShortcut(s.name));
      for (const l of app.layers) await step(`calendar layer ${l.id}: items`, () => checkCalendar(h, l));
      for (const a of app.taskActions) await step(`task action ${a.id}: run`, async () => {
        const task = app.api.tasks.list()[0];
        if (a.when && !a.when({ ...task })) return;
        await a.run({ ...task });
      });
      for (const fn of app.spotlight) await step('spotlight provider: search "a"', () => checkSpotlight(h, fn));
      for (const [key, def] of app.blocks) await step(`note block ${key}: draw and print`, () => {
        for (const source of [def.template || 'sample', '']) {
          const el = app.document.createElement('div');
          const cleanup = def.render(el, source);
          if (typeof cleanup === 'function') cleanup();
          const blocks = def.print?.(source);
          if (blocks != null && !Array.isArray(blocks)) throw new AddonApiError(`Note block "${key}": print returns a list of blocks, or null`);
        }
      });
      for (const action of app.actions) await step(`action ${action.key}: run on each kind it lists`, async () => {
        for (const kind of action.on) {
          const context = sampleContext(h, kind);
          if (!action.when || action.when(context)) await action.run(context);
        }
      });
      for (const sug of app.suggestions) await step(`suggestion ${sug.char}: items`, async () => {
        const items = await sug.items('');
        if (!Array.isArray(items)) throw new AddonApiError(`Suggestion "${sug.char}": items returns a list of { label, text }`);
      });
      for (const { type, def } of app.cardExtensions) await step(`addition to ${type}: panel, editor and print`, async () => {
        const card = h.deckList.flatMap((d) => d.cards || []).find((c) => c.type === type) || { id: 'card_sample', type, prompt: 'Sample', answerText: 'Sample', ext: {} };
        def.render?.(app.document.createElement('div'), clone(card), { mode: 'practice' });
        if (def.editor) {
          def.editor.render(app.document.createElement('div'));
          def.editor.populate?.(clone(card));
          const got = def.editor.collect();
          if (!got || (got.error === undefined && !('ext' in got))) throw new AddonApiError(`Addition to ${type}: collect returns { ext } or { error }`);
        }
        def.print?.(clone(card));
      });
      for (const viewer of app.viewers) await step(`viewer for .${viewer.extensions[0]}: open`, () => viewer.open(app.document.createElement('div'), { url: 'polykit-asset://sample', name: `sample.${viewer.extensions[0]}`, ext: viewer.extensions[0] }));
      for (const l of app.sessionListeners) await step(`study session ${l.event}`, () => l.fn({ mode: 'practice', scope: 'deck', deckId: null, cards: 1, startedAt: new Date().toISOString() }));
      for (const a of app.pomodoroActions) await step(`pomodoro action ${a.id}: run`, () => h.runPomodoroAction(a.id));
      for (const b of app.topbarButtons) {
        if (!b.removed && !b.hidden) await step(`topbar button ${b.id}: click`, () => h.clickTopbarButton(b.id));
      }
      if (app.stage && !app.stage.closed) await step('stage: click every button, then Escape', async () => {
        const rec = app.stage;
        for (const b of rec.element.querySelectorAll('button, [data-action]')) { if (!b.disabled && !rec.closed) b.click(); await h.settle(); }
        if (!rec.closed) rec.dismiss('escape');
      });
      for (const c of app.kipChoices) await step(`Kip choice ${c.id}: pick each option`, () => {
        for (const o of c.options) c.choose(o.id);
        c.value();
      });
      for (const p of app.kipCosmetics) await step(`Kip cosmetic ${p.id}: ask if it is earned, press it`, () => {
        KIP_EXTRAS().earned(p, app.kipLevel);
        p.onPress?.();
      });
      if (app.hydrateHooks.length || app.syncHooks.length) await step('sync: run', () => h.runSync(true));
      for (const [type, def] of app.questionTypes) await step(`question type ${type}: render`, () => checkQuestion(h, type, def, manifest));
      for (const p of app.loginProviders) await step(`login method ${p.id}`, () => {
        if (p.signIn && typeof p.signIn !== 'function') throw new AddonApiError(`Login method "${p.id}": signIn must be a function`);
      });
      for (const c of app.status) await step(`status chip ${c.id}`, () => { if (typeof c.isOnline === 'function') c.isOnline(); if (typeof c.label === 'function') c.label(true); });
      for (const row of app.settingsRows) await step(`settings row "${row.title}": change every control`, async () => {
        for (const input of row.row.querySelectorAll('input, select, textarea')) {
          if (input.type === 'checkbox') input.checked = !input.checked;
          else if (input.localName === 'select') input.value = (input.options[1] || input.options[0] || {}).value || '';
          else input.value = 'test';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.dispatchEvent(new Event('change', { bubbles: true }));
          await h.settle();
        }
        for (const b of row.row.querySelectorAll('button')) { b.click(); await h.settle(); }
      });
    }
    // Importers are not run here: only your own test knows what a real file of theirs looks like.
    for (const [id, def] of h.main.exporters || []) await step(`exporter ${id}: run`, async () => {
      const ids = def.for === 'deck' ? h.deckList.map((d) => d.id) : [...h.content.notes.keys()];
      const made = await def.run({ ids });
      if (made?.bytes && !made.name) throw new AddonApiError(`Exporter "${id}": return { name, bytes }`);
    });
    if (h.main.linkHandler) await step('polykit:// link handler: an empty link', () => h.main.linkHandler({ path: '', query: {} }));
    if (h.mcp) {
      for (const [name, t] of h.mcp.tools) await step(`MCP tool ${name}: run`, async () => {
        const args = sampleArgs(t.def);
        const res = await h.mcp.call(name, args);
        if (res && res.isError) throw new AddonApiError(`MCP tool ${name} returned an error for ${JSON.stringify(args)}: ${res.error}`);
        if (res && typeof res === 'object' && !Array.isArray(res) && Object.keys(res).length === 1 && 'error' in res) h.warn(`MCP tool ${name}`, `MCP tool ${name} returned { error } for ${JSON.stringify(args)}. If that is a failure, throw an Error instead: PolyKit then marks the answer as an error for the AI.`);
      });
    }
    await h.settle();
    const errors = h.problems.filter((p) => p.level === 'error');
    return { ok: steps.every((s) => s.ok) && errors.length === 0, steps, problems: h.problems.slice(), newProblems: h.problems.slice(before) };
  };

  h.close = async () => {
    await h.settle();
    h.clock.restore();
    if (h.main.exports && typeof h.main.exports.deactivate === 'function') {
      try { await h.main.exports.deactivate(); } catch (err) { h.error(manifest.main, `deactivate failed: ${describeError(h, err)}`); }
    }
    if (h.app) h.app.timers.clearAll();
    for (const w of Object.values(h.windows)) w.timers.clearAll();
    if (h.app) for (const w of h.app.widgets.values()) for (const c of w.instances) c.timers.clearAll();
    fs.rmSync(tmp, { recursive: true, force: true });
  };

  return h;
}

function withTimeout(p, ms, label) {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`${label} took longer than ${ms / 1000} s; PolyKit gives up and skips the addon`)), ms); t.unref?.(); })]).finally(() => clearTimeout(t));
}

function checkCalendar(h, layer) {
  const start = new Date(SAMPLE_NOW - 7 * 864e5);
  const end = new Date(SAMPLE_NOW + 35 * 864e5);
  const items = layer.items(start, end);
  if (items && typeof items.then === 'function') throw new AddonApiError(`calendar layer ${layer.id}: items() must return an array straight away, not a promise. Load data ahead (in sync or on start), keep it in a variable, and call api.calendar.refresh().`);
  if (!Array.isArray(items)) throw new AddonApiError(`calendar layer ${layer.id}: items() must return an array (got ${typeof items}).`);
  items.forEach((it, i) => {
    const where = `calendar layer ${layer.id}, item ${i}`;
    if (!it || typeof it.title !== 'string' || !it.title) h.error(where, `${where}: needs a title string.`);
    const okDate = (v) => v instanceof Date || (v && typeof v === 'object' && typeof v.getTime === 'function') ? !Number.isNaN(v.getTime()) : (typeof v === 'string' && (/^\d{4}-\d{2}-\d{2}$/.test(v) || !Number.isNaN(Date.parse(v))));
    if (!okDate(it && it.start)) h.error(where, `${where}: start must be a Date, an ISO time or 'YYYY-MM-DD' (got ${JSON.stringify(it && it.start)}).`);
    if (it && it.end !== undefined && !okDate(it.end)) h.error(where, `${where}: end must be a Date, an ISO time or 'YYYY-MM-DD'.`);
    if (it && it.url && !/^https:\/\//.test(String(it.url))) h.warn(where, `${where}: url must be https://, so the Open link is left out.`);
    if (it && it.view && !BUILTINS.views.includes(it.view) && !h.app.views.has(it.view)) h.warn(where, `${where}: view "${it.view}" does not exist.`);
    optionKeys(h, where, 'CalendarItem', it);
  });
}

/** What an addon action is told when it is chosen on something of this kind. */
function sampleContext(h, kind) {
  const deck = h.deckList[0];
  const noteId = h.content ? [...h.content.notes.keys()][0] : 'pg_0000000000000001';
  const ids = { page: noteId, notebook: noteId, selection: noteId, deck: deck?.id, card: deck?.cards?.[0]?.id, task: h.taskList[0]?.id };
  return { kind, ids: [ids[kind]].filter(Boolean), ...(kind === 'selection' ? { text: 'Sample: 1\nOther: 2' } : {}) };
}

function checkSpotlight(h, fn) {
  const res = fn('a', { scope: 'all' });
  if (res && typeof res.then === 'function') throw new AddonApiError('A Spotlight provider must return an array straight away (Spotlight searches as you type), not a promise. Keep data ready in a variable.');
  if (!Array.isArray(res)) throw new AddonApiError(`A Spotlight provider must return an array (got ${typeof res}).`);
  res.forEach((r, i) => {
    if (!r || typeof r.label !== 'string') h.error('spotlight', `Spotlight result ${i} needs a label string.`);
    if (!r || typeof r.action !== 'function') h.error('spotlight', `Spotlight result ${i} needs action: () => { ... }.`);
    optionKeys(h, `Spotlight result ${i}`, 'SpotlightResult', r);
  });
  if (res[0] && typeof res[0].action === 'function') h.call('spotlight action', () => res[0].action());
}

/** PolyKit's helpers for question types (deps), with the same matching rules. */
const QUESTION_DEPS = Object.freeze({
  esc: (x) => escHtml(x),
  hydrateMedia: () => {},
  checkTextMatch(input, accepted, caseSensitive = false) {
    const raw = String(input ?? '').trim();
    if (!raw) return false;
    const val = caseSensitive ? raw : raw.toLowerCase();
    return (accepted || []).some((k) => {
      const t = String(k ?? '').trim();
      return Boolean(t) && (caseSensitive ? t : t.toLowerCase()) === val;
    });
  },
  checkNumericInput(input, expected, tolerance = 0.01) {
    const n = Number(String(input ?? '').replace(/[^0-9eE+.-]/g, ''));
    return { ok: Number.isFinite(n) && Math.abs(n - Number(expected)) <= Math.abs(Number(tolerance) || 0), value: n };
  },
  evaluateFormula(formula, vars = {}) {
    const names = Object.keys(vars || {});
    try { return Number(new Function(...names, `return (${String(formula || '')});`)(...names.map((k) => Number(vars[k])))); } catch { return NaN; }
  },
});

/**
 * Draws one card of a question type the way the Study Hub does, in one mode, and records what it did.
 * Returns { stage, card, answer(), saved, revealed, accuracy, progress, isAnswered(), grade() }.
 */
function renderQuestion(h, type, def, { mode = 'practice', card: given, answer } = {}) {
  if (!['practice', 'exam', 'review'].includes(mode)) throw new AddonApiError(`h.app.question: mode must be 'practice', 'exam' or 'review' (got ${JSON.stringify(mode)}).`);
  const doc = h.app.document;
  const stage = doc.createElement('div');
  stage.className = 'study-question-stage';
  (doc.body || doc.documentElement).appendChild(stage);
  const card = { id: 'card_test', type, prompt: 'Sample prompt', answerText: '', explanation: '', data: {}, ...(given ? clone(given) : {}) };
  card.type = type;
  if (!card.data || typeof card.data !== 'object') card.data = {};
  const examAnswers = new Map();
  if (mode === 'exam' && answer !== undefined) examAnswers.set(card.id, answer);
  const rec = { saved: examAnswers, revealed: [], accuracy: [], progress: 0 };
  const q = {
    stage, card, type, mode,
    isPractice: mode === 'practice', isExam: mode === 'exam', isReview: mode === 'review',
    headerHtml: '<div class="study-q-header">Question</div>',
    examAnswers: mode === 'exam' ? examAnswers : null,
    updateExamProgress: mode === 'exam' ? () => { rec.progress += 1; } : null,
    userAns: mode === 'review' ? answer : undefined,
    helpers: mode === 'practice'
      ? { recordSessionAccuracy: (ok) => rec.accuracy.push(Boolean(ok)), revealPracticeCard: (c, rating = 3) => rec.revealed.push({ cardId: c && c.id, rating }) }
      : {},
  };
  const ok = def.render(q, QUESTION_DEPS);
  if (ok !== true) throw new AddonApiError(`Question type ${type}: render(q, deps) must return true (it returned ${JSON.stringify(ok)}); PolyKit shows "unsupported question" otherwise.`);
  return {
    stage,
    card,
    saved: rec.saved,
    revealed: rec.revealed,
    accuracy: rec.accuracy,
    /** How many times the type called q.updateExamProgress(). */
    get progress() { return rec.progress; },
    /** The value saved for this card in Exam Mode (q.examAnswers.get(card.id)). */
    answer: () => examAnswers.get(card.id),
    isAnswered: () => (def.isAnswered ? Boolean(def.isAnswered(card, examAnswers.get(card.id))) : examAnswers.get(card.id) != null && String(examAnswers.get(card.id)).trim() !== ''),
    /** What the printed deck would show: { blocks, answer }, or null without a print hook. */
    print: () => (def.print ? def.print(card) : null),
    grade: (selfGrade) => (def.grade ? def.grade(card, examAnswers.get(card.id), selfGrade) : null),
  };
}

/** Types into every field and presses every button, like a person trying the question. */
function pokeQuestion(h, stage) {
  for (const el of stage.querySelectorAll('input, textarea, select')) {
    try {
      if (el.type === 'checkbox' || el.type === 'radio') el.checked = true;
      else if (el.tagName === 'SELECT') { if (el.options && el.options.length) el.value = el.options[el.options.length - 1].value; } else el.value = 'test answer';
      h.app.fire(el, 'input');
      h.app.fire(el, 'change');
      if (el.tagName !== 'SELECT') h.app.fire(el, 'keydown', { key: 'Enter' });
    } catch (err) {
      if (!(err instanceof AddonApiError)) throw err;
    }
  }
  for (const b of stage.querySelectorAll('button, [role="button"]')) b.click();
}

function checkQuestion(h, type, def, manifest = null) {
  const shortName = String(type).includes(':') ? String(type).split(':')[1] : String(type);
  const declared = Array.isArray(manifest?.questionTypes)
    ? manifest.questionTypes.find((q) => q && (q.name === shortName || q.type === type))
    : null;
  const ex = declared?.example;
  if (ex && declared) {
    const dataIssues = validateAddonCardData(declared, ex.data);
    if (dataIssues.length) h.warn(`question ${type}`, `addon.json questionTypes["${shortName}"].example.data failed schema validation: ${dataIssues[0].message}`);
  }
  const card = {
    id: 'card_test',
    type,
    prompt: ex?.prompt || 'Sample prompt',
    answerText: ex?.answer_text || '',
    data: ex?.data ? JSON.parse(JSON.stringify(ex.data)) : {},
  };
  if (def.editor) {
    const doc = h.app.document;
    const host = doc.createElement('div');
    (doc.body || doc.documentElement).appendChild(host);
    def.editor.render(host, { esc: escHtml });
    def.editor.populate({ ...card });
    const out = def.editor.collect({ ...card });
    if (out && !out.error && (!out.data || typeof out.data !== 'object')) h.warn(`question ${type}`, `Question type ${type}: editor.collect should return the card with your fields in card.data.`);
    if (out && !out.error && out.data) Object.assign(card, { data: out.data });
    host.remove();
  }
  const graded = Boolean(def.isAnswered || def.grade);
  // Practice: the type checks answers itself and lets the person rate the card.
  const p = renderQuestion(h, type, def, { mode: 'practice', card });
  if (!p.stage.textContent.trim() && !p.stage.querySelector('input, textarea, button, img, canvas, svg')) h.warn(`question ${type}`, `Question type ${type}: render drew nothing into q.stage in practice mode.`);
  pokeQuestion(h, p.stage);
  if (graded && !p.revealed.length) h.warn(`question ${type}`, `Question type ${type}: in practice, nothing called q.helpers.revealPracticeCard(card, rating) after typing an answer and pressing every button, so the person can't rate the card. PolyKit never calls grade in practice: check the answer yourself, then call recordSessionAccuracy(right) and revealPracticeCard(card, right ? 3 : 1).`);
  // Exam: the answer must go into the Map PolyKit gives.
  const e = renderQuestion(h, type, def, { mode: 'exam', card });
  pokeQuestion(h, e.stage);
  const stray = Object.keys(e.saved);
  if (stray.length) h.error(`question ${type}`, `Question type ${type}: q.examAnswers is a Map, but the exam render set a property on it (${stray.join(', ')}), so PolyKit never sees the answer. Use q.examAnswers.set(q.card.id, value), then q.updateExamProgress().`);
  else if (graded && e.answer() === undefined) h.warn(`question ${type}`, `Question type ${type}: in Exam Mode, nothing was saved after typing an answer and pressing every button. Save it with q.examAnswers.set(q.card.id, value) and call q.updateExamProgress(), or the exam counts it as unanswered.`);
  else if (graded && e.answer() !== undefined && !e.progress) h.warn(`question ${type}`, `Question type ${type}: Exam Mode saved an answer but never called q.updateExamProgress(), so the progress count won't move.`);
  if (def.print) {
    const kinds = ['note', 'text', 'lines', 'options', 'rows', 'bank', 'code', 'drawing', 'picture'];
    const out = def.print(card);
    if (!out || !Array.isArray(out.blocks)) h.error(`question ${type}`, `Question type ${type}: print(card) must return { blocks: [...], answer: [...] }.`);
    else {
      for (const b of [...out.blocks, ...(out.answer || [])]) {
        if (!kinds.includes(b?.kind)) h.error(`question ${type}`, `Question type ${type}: print gave a block of kind ${JSON.stringify(b?.kind)}; PolyKit drops it. Kinds: ${kinds.join(', ')}.`);
        else if (b.kind === 'drawing' && !String(b.svg || '').trim().startsWith('<svg')) h.error(`question ${type}`, `Question type ${type}: a drawing block needs svg that starts with <svg.`);
      }
    }
  }
  if (def.isAnswered) {
    const v = def.isAnswered(card, e.answer());
    if (typeof v !== 'boolean') h.warn(`question ${type}`, `Question type ${type}: isAnswered should return true or false (got ${JSON.stringify(v)}).`);
    def.isAnswered(card, undefined);
  }
  if (def.grade) {
    for (const ans of [e.answer(), undefined]) {
      const g = def.grade(card, ans);
      if (g && typeof g.then === 'function') h.error(`question ${type}`, `Question type ${type}: grade() returned a Promise. PolyKit grades synchronously: return { kind, userText, correctText } right away (keep settings you need in a variable, loaded earlier with api.invoke).`);
      else if (!g || !['correct', 'wrong', 'ungraded'].includes(g.kind)) h.error(`question ${type}`, `Question type ${type}: grade() must return { kind: 'correct' | 'wrong' | 'ungraded' } (got ${JSON.stringify(g)}).`);
    }
  }
  // Review: shows the saved answer read-only.
  const r = renderQuestion(h, type, def, { mode: 'review', card, answer: e.answer() === undefined ? 'test answer' : e.answer() });
  if (!r.stage.childNodes.length) h.warn(`question ${type}`, `Question type ${type}: render drew nothing in review mode (q.isReview, after an exam). Show q.userAns read-only.`);
  for (const x of [p, e, r]) x.stage.remove();
}

const escHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]));

function sampleArgs(def) {
  const args = {};
  if (def.actions) args.action = Object.keys(def.actions)[0];
  for (const [k, v] of Object.entries(def.shape || {})) {
    const d = v && v._pk;
    if (!d || d.optional) continue;
    if (d.type === 'number') args[k] = 1;
    else if (d.type === 'boolean') args[k] = true;
    else if (d.type === 'array') args[k] = [];
    else if (d.type === 'object') args[k] = {};
    else if (d.type === 'enum' && Array.isArray(d.values)) args[k] = d.values[0];
    else args[k] = 'test';
  }
  if (def.actions) {
    const spec = def.actions[args.action] || {};
    for (const k of spec.required || []) if (args[k] === undefined) args[k] = 'test';
  }
  return args;
}

/** Text report of a smoke run, for the CLI. */
function formatSmoke(id, res) {
  const lines = [];
  for (const s of res.steps) lines.push(`${s.ok ? '  ok  ' : '  FAIL'} ${s.name}${s.ok ? '' : `\n         ${s.message}`}`);
  const warnings = res.problems.filter((p) => p.level === 'warning');
  const errors = res.problems.filter((p) => p.level === 'error');
  const stepMsgs = new Set(res.steps.flatMap((s) => s.message.split(' | ')));
  const loose = errors.filter((e) => !stepMsgs.has(e.message));
  if (loose.length) { lines.push('', 'Errors:'); for (const e of loose) lines.push(`  - ${e.message}`); }
  if (warnings.length) { lines.push('', 'Warnings:'); for (const w of warnings) lines.push(`  - ${w.message}`); }
  lines.push('', res.ok ? `OK: ${id} ran every view, card, tab, shortcut, hook and tool without errors (${res.steps.length} steps).` : `${id}: ${res.steps.filter((s) => !s.ok).length + loose.length} problem(s) to fix.`);
  return lines.join('\n');
}

module.exports = { loadAddon, formatSmoke, AddonApiError, INTERFACE_KEYS, SAMPLE_NOW };
