// Places in PolyKit's own pages where addons add things (src/renderer/core/addons.js fills them).
// Each feature reads its slot when it draws, so addon additions follow the same order, hiding and layout as the
// built-in ones: Moodle Hub tabs, Calendar layers, task actions, Today's stat cards, Up Next buttons, Kip signals,
// timetable course badges, Settings hooks, MCP tool cards, custom AI widget scopes, Pomodoro actions, and Kip's level
// rewards and wardrobe choices.
(function attachPolyKitAddonSlots(global) {
  'use strict';

  const calendarLayers = []; // { key, addonId, label, color, items(start, end) }
  const taskActions = []; // { key, addonId, label, title, when(task), run(task) }
  const statCards = []; // { key, addonId, label, value(ctx) }
  const upNextActions = []; // { key, addonId, label, title, view, run(nextClass) }
  const kipSignals = []; // { key, addonId, priority, expression, label, pillTone, when() }
  const courseDecorators = []; // { addonId, fn(course) }
  const settingsOnShowHooks = []; // { addonId, fn(), done(err) }
  const mcpToolCards = []; // { key, addonId, name, description, group }
  const widgetScopes = new Map(); // "<addonId>:<name>" -> { name, addonId, label, description, personal, sensitive, read }
  const pomodoroActions = []; // { key, addonId, label, title, icon, when(state), run() }
  const kipUnlocks = []; // { key, addonId, id, level, category, name, desc }
  const kipChoices = []; // { key, addonId, tab, title, options: [{ id, label, level }], value(), choose(id) }
  const surfaceActions = []; // { key, addonId, surface, label, title, icon, tone, order, when?, run }
  const hubTabs = []; // { id, addonId, label, after, panel, onShow, onHide }
  const courseworkProviders = new Map(); // providerId -> { id, addonId, label, capabilities, getData, openItem }
  const accountProviders = []; // { key, addonId, id, label, description, isConnected, statusLabel, openConnect, signOut }
  const spotlightScopes = []; // { key, addonId, id, aliases, label, description, search }
  const courseProviders = []; // { addonId, fn }
  const studyImportSources = []; // { key, addonId, id, label, description, open }
  const capabilities = new Map(); // name -> { addonId, impl }
  const capabilityWatchers = []; // { addonId, name, fn } from api.capabilities.when
  const viewNames = new Map(); // "<addonId> <id it asked for>" -> the page's id, when another page had that id
  const SURFACES = Object.freeze([
    'study.sidebar.create',
    'study.overview.empty',
    'study.decks.empty',
    'study.ribbon.study',
    'dashboard.toolbar',
    'tasks.toolbar',
  ]);
  // Named before 4.0 took course pages out of PolyKit: accepted for addons that still ask, and drawn nowhere.
  const RETIRED_SURFACES = Object.freeze(['course.header.actions']);
  const listeners = new Set();
  const changed = (what) => listeners.forEach((fn) => {
    try {
      fn(what);
    } catch (err) {
      console.error('[addon slots]', err);
    }
  });

  /** Kip's faces (kip/data.js): a signal may use any of them. */
  const kipExpressions = () => (global.PolyKitKipData || (typeof require === 'function' ? require('../kip/data.js') : null))?.EXPRESSION_CATALOG || [];
  const KIP_TONES = Object.freeze(['pill-urgent', 'pill-warning', 'pill-ok', 'pill-accent', 'pill-neutral']);
  const BADGE_TONES = Object.freeze(['ok', 'warning', 'critical', 'submitted', 'neutral', 'upcoming']);

  /** An addon's page id is its own: when another page has it already, the page is called "<addon id>-<id>". */
  function nameView(addonId, wanted, actual) {
    viewNames.set(`${addonId} ${wanted}`, actual);
  }
  /** The page an addon means by `view`: its own first, else the one with that id. */
  const viewFor = (addonId, view) => viewNames.get(`${addonId} ${view}`) || view;

  function addCalendarLayer(def) {
    if (['tasks', 'schedule', 'moodle', 'ics'].includes(def.key) || calendarLayers.some((l) => l.key === def.key)) {
      throw new Error(`Calendar already has a layer called "${def.key}"`);
    }
    calendarLayers.push(def);
    changed('calendarLayers');
    return def;
  }

  function addTaskAction(def) {
    if (taskActions.some((a) => a.key === def.key)) throw new Error(`Tasks already has an action called "${def.key}"`);
    taskActions.push(def);
    changed('taskActions');
    return def;
  }

  function removeTaskAction(key) {
    const at = taskActions.findIndex((a) => a.key === key);
    if (at >= 0) taskActions.splice(at, 1);
    changed('taskActions');
  }

  function addStatCard(def) {
    if (statCards.some((c) => c.key === def.key)) throw new Error(`Today already has a stat card called "${def.key}"`);
    statCards.push(def);
    changed('statCards');
    return def;
  }

  function addUpNextAction(def) {
    if (upNextActions.some((a) => a.key === def.key)) throw new Error(`Up Next already has a button called "${def.key}"`);
    upNextActions.push(def);
    changed('upNextActions');
    return def;
  }

  /** The face when Kip has it, else '' (and the addon is told). */
  function kipFace(name, onUnknown) {
    if (!name) return '';
    if (kipExpressions().includes(name)) return name;
    onUnknown?.(String(name));
    return '';
  }

  function addKipSignal(def) {
    if (kipSignals.some((s) => s.key === def.key)) throw new Error(`Kip already has a signal called "${def.key}"`);
    const expression = kipFace(def.expression, def.onUnknownFace) || 'addon_ok';
    const pillTone = KIP_TONES.includes(def.pillTone) ? def.pillTone : (def.priority === 'alert' ? 'pill-warning' : 'pill-ok');
    const entry = {
      key: def.key,
      addonId: def.addonId,
      priority: def.priority === 'alert' ? 'alert' : 'calm',
      expression,
      label: String(def.label || '').slice(0, 24),
      pillTone,
      when: def.when,
      onUnknownFace: def.onUnknownFace,
    };
    kipSignals.push(entry);
    changed('kipSignals');
    return entry;
  }

  function evaluateKipSignals() {
    const out = [];
    for (const sig of kipSignals) {
      try {
        const res = sig.when();
        if (!res) continue;
        const obj = typeof res === 'object' ? res : {};
        const lines = Array.isArray(obj.lines) ? obj.lines.map((l) => String(l || '').trim()).filter(Boolean).slice(0, 6) : [];
        out.push({
          key: sig.key,
          addonId: sig.addonId,
          priority: obj.priority === 'alert' ? 'alert' : obj.priority === 'calm' ? 'calm' : sig.priority,
          expression: kipFace(obj.expression, sig.onUnknownFace) || sig.expression,
          label: String(obj.label || sig.label || 'Status').slice(0, 24),
          pillTone: KIP_TONES.includes(obj.pillTone) ? obj.pillTone : sig.pillTone,
          lines,
        });
      } catch (err) {
        console.error(`[addons] ${sig.addonId} Kip signal ${sig.key}:`, err);
      }
    }
    return out;
  }

  function addCourseDecorator(addonId, fn) {
    const entry = { addonId, fn };
    courseDecorators.push(entry);
    changed('courseDecorators');
    return entry;
  }

  /** Takes back what one of the add* calls returned. */
  function remove(entry) {
    const lists = { calendarLayers, taskActions, statCards, upNextActions, courseDecorators, kipChoices, kipUnlocks, surfaceActions, hubTabs, accountProviders, spotlightScopes, courseProviders, studyImportSources };
    for (const [name, list] of Object.entries(lists)) {
      const at = list.indexOf(entry);
      if (at < 0) continue;
      list.splice(at, 1);
      changed(name);
    }
  }

  function courseBadges(course) {
    const out = [];
    for (const dec of courseDecorators) {
      try {
        const raw = dec.fn({ ...course });
        const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
        for (const item of list) {
          if (!item || !item.label) continue;
          const tone = BADGE_TONES.includes(item.tone) ? item.tone : 'neutral';
          out.push({
            addonId: dec.addonId,
            label: String(item.label).trim().slice(0, 20),
            tone,
            title: String(item.title || '').trim().slice(0, 120),
          });
        }
      } catch (err) {
        console.error(`[addons] ${dec.addonId} course decorator:`, err);
      }
    }
    return out;
  }

  /** `done(err)` hears how each run went; null is well. */
  function addSettingsOnShow(addonId, fn, done) {
    settingsOnShowHooks.push({ addonId, fn, done });
  }

  function runSettingsOnShow() {
    for (const h of [...settingsOnShowHooks]) {
      new Promise((resolve) => { resolve(h.fn()); }).then(() => h.done?.(null), (err) => {
        console.error(`[addons] ${h.addonId} settings.onShow:`, err);
        h.done?.(err || true);
      });
    }
  }

  function addMcpToolCard(def) {
    if (mcpToolCards.some((t) => t.key === def.key || t.name === def.name)) {
      throw new Error(`MCP already has a tool card called "${def.name}"`);
    }
    mcpToolCards.push(def);
    changed('mcpToolCards');
    return def;
  }

  function addWidgetScope(def) {
    if (widgetScopes.has(def.name)) throw new Error(`AI widgets already have a scope called "${def.name}"`);
    widgetScopes.set(def.name, def);
    changed('widgetScopes');
    return def;
  }

  function addPomodoroAction(def) {
    if (pomodoroActions.some((a) => a.key === def.key)) throw new Error(`Pomodoro already has an action called "${def.key}"`);
    pomodoroActions.push(def);
    changed('pomodoroActions');
    return def;
  }

  /** A copy of the timer as addons see it. focusCompleted: this break follows a focus session that was finished. */
  function pomodoroState(p = {}) {
    const phase = ['focus', 'short_break', 'long_break'].includes(p.phase) ? p.phase : 'focus';
    return {
      phase,
      running: Boolean(p.active && !p.paused),
      paused: Boolean(p.paused),
      remainingSec: Math.max(0, Math.round(Number(p.remainingSec) || 0)),
      totalSec: Math.max(1, Math.round(Number(p.totalSec) || 1)),
      cycle: Math.max(1, Number(p.cycle) || 1),
      completedToday: Math.max(0, Number(p.completedToday) || 0),
      label: String(p.label || ''),
      focusCompleted: Boolean(p.focusCompleted) && phase !== 'focus',
    };
  }

  /** The actions to show for this timer: those whose when(state) says yes (by default, in any break). */
  function visiblePomodoroActions(p) {
    return pomodoroActions.filter((a) => {
      try {
        const state = pomodoroState(p);
        return Boolean(a.when ? a.when(state) : state.phase !== 'focus');
      } catch (err) {
        console.error(`[addons] ${a.addonId} Pomodoro action ${a.key}:`, err);
        return false;
      }
    });
  }

  function addKipUnlock(def) {
    if (kipUnlocks.some((u) => u.key === def.key)) throw new Error(`Kip already has a reward called "${def.key}"`);
    kipUnlocks.push(def);
    changed('kipUnlocks');
    return def;
  }

  function addKipChoice(def) {
    if (kipChoices.some((c) => c.key === def.key)) throw new Error(`Kip's Customize already has a choice called "${def.key}"`);
    kipChoices.push(def);
    changed('kipChoices');
    return def;
  }

  const kipExtras = () => global.PolyKitKipExtras || (typeof require === 'function' ? require('../kip/extras.js') : null);

  /** Adds pieces to Kip's wardrobe, all of them or none. */
  function addKipCosmetics(defs) {
    const added = [];
    try {
      for (const def of defs) added.push(kipExtras().add(def));
    } catch (err) {
      added.forEach((piece) => kipExtras().remove(piece));
      throw err;
    }
    changed('kipCosmetics');
    return added;
  }

  function updateKipCosmetic(piece, patch) {
    kipExtras().update(piece, patch);
    changed('kipCosmetics');
  }

  function removeKipCosmetics(pieces) {
    pieces.forEach((piece) => kipExtras().remove(piece));
    changed('kipCosmetics');
  }

  function addSurfaceAction(def) {
    if (![...SURFACES, ...RETIRED_SURFACES].includes(def.surface)) throw new Error(`Unknown surface "${def.surface}". Use one of: ${SURFACES.join(', ')}`);
    if (surfaceActions.some((a) => a.key === def.key)) throw new Error(`Surface "${def.surface}" already has an action called "${def.key}"`);
    surfaceActions.push(def);
    changed('surfaceActions');
    return def;
  }

  function removeSurfaceAction(key) {
    const at = surfaceActions.findIndex((a) => a.key === key);
    if (at >= 0) {
      surfaceActions.splice(at, 1);
      changed('surfaceActions');
    }
  }

  function getSurfaceActions(surface) {
    return surfaceActions
      .filter((a) => a.surface === surface)
      .filter((a) => {
        if (!a.when) return true;
        try { return Boolean(a.when()); } catch { return false; }
      })
      .sort((a, b) => a.order - b.order || a.key.localeCompare(b.key));
  }

  function addHubTab(def) {
    if (hubTabs.some((t) => t.id === def.id)) throw new Error(`Coursework Hub already has a tab called "${def.id}"`);
    hubTabs.push(def);
    changed('hubTabs');
    return def;
  }

  function addCourseworkProvider(def) {
    if (courseworkProviders.has(def.id)) {
      throw new Error(`Coursework provider "${def.id}" is already registered by "${courseworkProviders.get(def.id).addonId}"`);
    }
    courseworkProviders.set(def.id, def);
    changed('courseworkProviders');
    return () => {
      if (courseworkProviders.get(def.id) === def) {
        courseworkProviders.delete(def.id);
        changed('courseworkProviders');
      }
    };
  }

  const courseworkSchema = () => global.PolyKitCourseworkSchema || require('../../shared/courseworkSchema');

  /** Whose coursework a provider gives now ('' when it does not say), and how new its data is (epoch seconds, or 0). */
  function courseworkSource(p) {
    const read = (fn) => { try { return fn?.(); } catch (err) { console.error(`[addons] ${p.addonId} coursework provider:`, err); return null; } };
    const schema = courseworkSchema();
    return { account: schema.accountKey(read(p?.account)), asOf: schema.toEpochSec(read(p?.syncedAt)) };
  }

  function courseworkData(kind, ctx) {
    const schema = courseworkSchema();
    const out = [];
    for (const p of courseworkProviders.values()) {
      if (Array.isArray(p.capabilities) && p.capabilities.length && !p.capabilities.includes(kind)) continue;
      try {
        const raw = p.getData?.(kind, ctx);
        const list = schema?.normalizeList ? schema.normalizeList(kind, p.id, raw) : (Array.isArray(raw) ? raw : []);
        // Work to hand in belongs to one account: the same number is other work at another school.
        const source = kind === 'assignments' || kind === 'assessments' ? courseworkSource(p) : null;
        out.push(...(source ? list.map((it) => ({ ...it, ...source })) : list));
      } catch (err) {
        console.error(`[addons] ${p.addonId} coursework provider ${kind}:`, err);
      }
    }
    return out;
  }

  function addAccountProvider(def) {
    if (accountProviders.some((a) => a.key === def.key)) throw new Error(`Accounts already has a provider called "${def.key}"`);
    accountProviders.push(def);
    changed('accountProviders');
    return def;
  }

  /**
   * The accounts that bring courses: of an addon that supplies coursework, or that says so. An account can be anything
   * (a library card, a music service), so only these are named where PolyKit speaks of courses.
   */
  function courseAccounts() {
    const suppliers = new Set([...courseworkProviders.values()].map((p) => p.addonId));
    return accountProviders.filter((a) => a.courses ?? suppliers.has(a.addonId));
  }

  function addSpotlightScope(def) {
    if (spotlightScopes.some((s) => s.key === def.key)) {
      throw new Error(`Spotlight already has a scope called "${def.key}"`);
    }
    spotlightScopes.push(def);
    changed('spotlightScopes');
    return def;
  }

  /** Assignments and quizzes still to do with a due time after `after`, soonest first, without the ones ticked off in `tasks`: [{ item, kind, due }]. */
  function openDeadlines(after = Date.now(), tasks = []) {
    const { isOpen } = courseworkSchema();
    const ticked = tasks.filter((t) => t.completed && t.coursework);
    return [
      ...courseworkData('assignments').map((a) => ({ item: a, kind: 'assignments', due: a.dueAt })),
      ...courseworkData('assessments').map((q) => ({ item: q, kind: 'assessments', due: q.closeAt })),
    ]
      .filter((d) => d.due > after / 1000 && isOpen(d.item))
      .filter(({ item, kind, due }) => !ticked.some((t) => global.PolyKitDueDate.isCopyOf(t, { id: item.id, provider: item.providerId, kind, account: item.account, title: item.title, due: due * 1000 })))
      .sort((a, b) => a.due - b.due);
  }

  /** The open assignment or quiz due soonest across every coursework provider, or null. */
  function nextDeadline(now = Date.now(), tasks = []) {
    const nowSec = now / 1000;
    const soonest = openDeadlines(now, tasks)[0];
    if (!soonest) return null;
    const { item, kind, due } = soonest;
    return {
      providerId: item.providerId,
      id: item.id,
      kind,
      name: item.title,
      course_shortname: item.courseCode,
      duedate: due,
      hours_left: (due - nowSec) / 3600,
    };
  }

  function courseworkOpenItem(item) {
    if (!item?.providerId) return false;
    const provider = courseworkProviders.get(String(item.providerId));
    if (typeof provider?.openItem !== 'function') return false;
    provider.openItem(item);
    return true;
  }

  function addCourseProvider(addonId, fn) {
    const entry = { addonId, fn };
    courseProviders.push(entry);
    changed('courseProviders');
    return entry;
  }

  function spotlightCourses() {
    const out = [];
    for (const p of courseProviders) {
      try {
        const raw = p.fn();
        if (Array.isArray(raw)) out.push(...raw);
      } catch (err) {
        console.error(`[addons] ${p.addonId} course provider:`, err);
      }
    }
    return out;
  }

  function addStudyImportSource(def) {
    if (studyImportSources.some((s) => s.key === def.key)) throw new Error(`Study Hub already has an import source called "${def.key}"`);
    studyImportSources.push(def);
    changed('studyImportSources');
    return def;
  }

  function provideCapability(addonId, name, impl) {
    let list = capabilities.get(name);
    if (!Array.isArray(list)) {
      list = list ? [list] : [];
      capabilities.set(name, list);
    }
    const existingIdx = list.findIndex((e) => e.addonId === addonId);
    const entry = { addonId, impl };
    if (existingIdx >= 0) list[existingIdx] = entry;
    else list.push(entry);
    changed('capabilities');
    for (const w of capabilityWatchers.filter((x) => x.name === name)) tellWatcher(w, entry);
    return () => {
      const cur = capabilities.get(name);
      if (!Array.isArray(cur)) return;
      const idx = cur.indexOf(entry);
      if (idx >= 0) {
        cur.splice(idx, 1);
        if (!cur.length) capabilities.delete(name);
        changed('capabilities');
      }
    };
  }

  /** One addon's handler failing must not stop the addon that is providing. */
  function tellWatcher(w, entry) {
    try {
      w.fn(entry.impl, { addonId: entry.addonId });
    } catch (err) {
      console.error(`[addon ${w.addonId}] capabilities.when('${w.name}') failed:`, err);
    }
  }

  /** Runs fn for every provider of the name, those there now and those that come later. */
  function whenCapability(addonId, name, fn) {
    const watcher = { addonId, name, fn };
    capabilityWatchers.push(watcher);
    for (const entry of listCapabilities(name)) tellWatcher(watcher, entry);
    return () => {
      const i = capabilityWatchers.indexOf(watcher);
      if (i >= 0) capabilityWatchers.splice(i, 1);
    };
  }

  function listCapabilities(name) {
    const list = capabilities.get(name);
    if (!list) return [];
    const arr = Array.isArray(list) ? list : [list];
    return arr.map((e) => ({ addonId: e.addonId, impl: e.impl }));
  }

  /**
   * The signed-in coursework hubs that can open `tab`, each with the name to offer it under. With two LMS addons
   * signed in, "open announcements" has two answers, so callers ask the person instead of taking the first.
   */
  function courseworkHubs(tab) {
    return listCapabilities('coursework-hub')
      .filter(({ impl }) => {
        try {
          return Boolean(impl?.showTab && impl.isConnected?.() && (typeof impl.hasTab !== 'function' || impl.hasTab(tab)));
        } catch {
          return false;
        }
      })
      .map(({ addonId, impl }) => ({ label: String(impl.label || addonId).slice(0, 40), showTab: (name) => impl.showTab(name) }));
  }

  /** Calendar items from one addon layer for a date range, in the shape calendar.js draws. Bad items are skipped. */
  function calendarItems(layer, start, end, toDateKey) {
    let raw = [];
    try {
      raw = layer.items(start, end) || [];
    } catch (err) {
      console.error(`[addons] ${layer.addonId} calendar layer:`, err);
      return [];
    }
    const out = [];
    for (const it of Array.isArray(raw) ? raw : []) {
      // A bare day is that day here, not midnight in UTC (which is the day before west of Greenwich).
      const given = it?.start || it?.date || '';
      const bareDay = /^\d{4}-\d{2}-\d{2}$/.test(String(given));
      const when = given instanceof Date ? given : new Date(bareDay ? `${given}T00:00:00` : given);
      if (Number.isNaN(when.getTime()) || !it.title) continue;
      const hh = String(when.getHours()).padStart(2, '0');
      const mm = String(when.getMinutes()).padStart(2, '0');
      const allDay = Boolean(it.allDay) || bareDay;
      const until = it.end && !allDay ? new Date(it.end) : null;
      const endTime = until > when && toDateKey(until) === toDateKey(when) ? `${String(until.getHours()).padStart(2, '0')}:${String(until.getMinutes()).padStart(2, '0')}` : '';
      const coursework = it.coursework?.id ? courseworkRef(layer.addonId, it.coursework) : null;
      out.push({
        type: layer.key,
        dateKey: toDateKey(when),
        sortTime: allDay ? '00:00' : `${hh}:${mm}`,
        allDay,
        endTime,
        timeLabel: String(it.timeLabel || (allDay ? 'All Day' : `${hh}:${mm}`)).slice(0, 30),
        title: String(it.title).slice(0, 200),
        sub: String(it.sub || layer.label).slice(0, 120),
        location: String(it.location || '').slice(0, 120),
        color: layer.color,
        completed: it.completed === true,
        url: /^https:\/\//i.test(String(it.url || '')) ? String(it.url) : undefined,
        view: typeof it.view === 'string' ? viewFor(layer.addonId, it.view) : undefined,
        ...coursework,
      });
    }
    return out;
  }

  /** A layer item's { kind, id, providerId? } as the Calendar's Open button needs it, or null when nothing can open it. */
  function courseworkRef(addonId, { kind, id, providerId }) {
    const provider = [...courseworkProviders.values()].find((p) => p.addonId === addonId && (!providerId || p.id === String(providerId)));
    if (typeof provider?.openItem !== 'function') return null;
    return { providerId: provider.id, itemKind: String(kind || 'assignments').slice(0, 24), itemId: String(id).slice(0, 80), account: courseworkSource(provider).account };
  }

  global.PolyKitAddonSlots = {
    kipExpressions: () => [...kipExpressions()],
    nameView,
    viewFor,
    addCalendarLayer,
    addTaskAction,
    removeTaskAction,
    addStatCard,
    addUpNextAction,
    addKipSignal,
    evaluateKipSignals,
    addCourseDecorator,
    remove,
    courseBadges,
    addSettingsOnShow,
    runSettingsOnShow,
    addMcpToolCard,
    mcpToolCards: () => mcpToolCards.slice(),
    addWidgetScope,
    widgetScope: (name) => widgetScopes.get(String(name || '')) || null,
    widgetScopes: () => [...widgetScopes.values()],
    statCards: () => statCards.slice(),
    upNextActions: () => upNextActions.slice(),
    calendarLayers: () => calendarLayers.slice(),
    taskActions: () => taskActions.slice(),
    kipSignals: () => kipSignals.slice(),
    addPomodoroAction,
    pomodoroActions: () => pomodoroActions.slice(),
    pomodoroState,
    visiblePomodoroActions,
    addKipUnlock,
    kipUnlocks: () => kipUnlocks.slice(),
    addKipChoice,
    kipChoices: () => kipChoices.slice(),
    addKipCosmetics,
    updateKipCosmetic,
    removeKipCosmetics,
    SURFACES,
    RETIRED_SURFACES,
    addSurfaceAction,
    removeSurfaceAction,
    surfaceActions: getSurfaceActions,
    addHubTab,
    hubTabs: () => hubTabs.slice(),
    addCourseworkProvider,
    courseworkProviders: () => [...courseworkProviders.values()],
    courseworkAccount: (providerId) => (courseworkProviders.has(providerId) ? courseworkSource(courseworkProviders.get(providerId)).account : null),
    courseworkData,
    openDeadlines,
    nextDeadline,
    courseworkOpenItem,
    addAccountProvider,
    accountProviders: () => accountProviders.slice(),
    courseAccounts,
    addSpotlightScope,
    spotlightScopes: () => spotlightScopes.slice(),
    addCourseProvider,
    spotlightCourses,
    addStudyImportSource,
    studyImportSources: () => studyImportSources.slice(),
    provideCapability,
    getCapability: (name) => {
      const list = capabilities.get(String(name || ''));
      if (!list) return null;
      const arr = Array.isArray(list) ? list : [list];
      if (!arr.length) return null;
      const connected = arr.find((e) => {
        try { return Boolean(e.impl?.isConnected?.()); } catch { return false; }
      });
      return (connected || arr[0]).impl ?? null;
    },
    listCapabilities,
    courseworkHubs,
    whenCapability,
    calendarItems,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    removeByAddon(addonId) {
      const strip = (arr) => {
        for (let i = arr.length - 1; i >= 0; i -= 1) {
          if (arr[i]?.addonId === addonId) arr.splice(i, 1);
        }
      };
      strip(calendarLayers);
      strip(taskActions);
      strip(statCards);
      strip(upNextActions);
      strip(kipSignals);
      strip(courseDecorators);
      strip(settingsOnShowHooks);
      strip(mcpToolCards);
      strip(pomodoroActions);
      strip(kipUnlocks);
      strip(kipChoices);
      const extras = kipExtras();
      extras?.all().filter((p) => p.addonId === addonId).forEach((p) => extras.remove(p));
      strip(surfaceActions);
      strip(hubTabs);
      strip(accountProviders);
      strip(spotlightScopes);
      strip(courseProviders);
      strip(studyImportSources);
      strip(capabilityWatchers);
      for (const [k, v] of courseworkProviders.entries()) {
        if (v?.addonId === addonId) courseworkProviders.delete(k);
      }
      for (const [k, v] of capabilities.entries()) {
        if (Array.isArray(v)) {
          const next = v.filter((e) => e.addonId !== addonId);
          if (next.length) capabilities.set(k, next);
          else capabilities.delete(k);
        } else if (v?.addonId === addonId) {
          capabilities.delete(k);
        }
      }
      for (const [k, v] of widgetScopes.entries()) {
        if (v?.addonId === addonId) widgetScopes.delete(k);
      }
      for (const k of [...viewNames.keys()]) if (k.startsWith(`${addonId} `)) viewNames.delete(k);
      changed('rollback');
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
