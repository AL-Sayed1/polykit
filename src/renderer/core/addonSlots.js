// Places in PolyKit's own pages where addons add things (src/renderer/core/addons.js fills them).
// Each feature reads its slot when it draws, so addon additions follow the same order, hiding and layout as the
// built-in ones: Moodle Hub tabs, Calendar layers, task actions, Today's stat cards, Up Next buttons, Kip signals,
// timetable course badges, sidebar account metadata, Settings hooks, MCP tool cards, custom AI widget scopes, Pomodoro
// break actions, and Kip's level rewards and Customize choices.
(function attachPolyKitAddonSlots(global) {
  'use strict';

  const moodleTabs = []; // { id, addonId, label, after, panel, onShow, onHide }
  const calendarLayers = []; // { key, addonId, label, color, items(start, end) }
  const taskActions = []; // { key, addonId, label, title, when(task), run(task) }
  const statCards = []; // { key, addonId, label, value(ctx), replaces }
  const upNextActions = []; // { key, addonId, label, title, view, run(nextClass) }
  const kipSignals = []; // { key, addonId, priority, expression, label, pillTone, when() }
  const courseDecorators = []; // { addonId, fn(course) }
  const accountMetaByAddon = new Map(); // addonId -> { userLabel, statusLabel, linked }
  const settingsOnShowHooks = []; // { addonId, fn() }
  const mcpToolCards = []; // { key, addonId, name, description, group }
  const widgetScopes = new Map(); // "<addonId>:<name>" -> { name, addonId, label, description, personal, sensitive, read }
  const breakActions = []; // { key, addonId, label, shortLabel, title, icon, run() }
  const kipUnlocks = []; // { key, addonId, id, level, category, name, desc }
  const kipChoices = []; // { key, addonId, tab, title, options: [{ id, label, level }], value(), choose(id) }
  const listeners = new Set();
  const changed = (what) => listeners.forEach((fn) => {
    try {
      fn(what);
    } catch (err) {
      console.error('[addon slots]', err);
    }
  });

  const Meta = global.PolyKitProjectMeta || (typeof module !== 'undefined' && module.exports ? require('../../shared/projectMeta') : null);
  const BUILT_IN_MOODLE_TABS = Meta?.BUILT_IN_MOODLE_TABS || Object.freeze([]);
  // Today's own stat cards, which an addon card may stand in for with `replaces`.
  const BUILT_IN_STATS = Object.freeze(['classes', 'due-48h', 'due-week']);
  const KIP_EXPRESSIONS = Object.freeze(['addon_alert', 'addon_warn', 'addon_ok', 'addon_milestone', 'urgent_sweat', 'victory_stars', 'scholar_wink', 'deep_think']);
  const KIP_TONES = Object.freeze(['pill-urgent', 'pill-warning', 'pill-ok', 'pill-accent', 'pill-neutral']);
  const BADGE_TONES = Object.freeze(['ok', 'warning', 'critical', 'submitted', 'neutral', 'upcoming']);

  function addMoodleTab(def) {
    if (BUILT_IN_MOODLE_TABS.includes(def.id) || moodleTabs.some((t) => t.id === def.id)) {
      throw new Error(`Moodle Hub already has a tab called "${def.id}"`);
    }
    moodleTabs.push(def);
    changed('moodleTabs');
    return def;
  }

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

  function addStatCard(def) {
    if (statCards.some((c) => c.key === def.key)) throw new Error(`Today already has a stat card called "${def.key}"`);
    if (def.replaces && !BUILT_IN_STATS.includes(def.replaces)) {
      throw new Error(`replaces must be one of PolyKit's stat cards: ${BUILT_IN_STATS.join(', ')}`);
    }
    if (def.replaces && statCards.some((c) => c.replaces === def.replaces)) {
      throw new Error(`Another addon card already replaces the "${def.replaces}" stat card`);
    }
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

  function addKipSignal(def) {
    if (kipSignals.some((s) => s.key === def.key)) throw new Error(`Kip already has a signal called "${def.key}"`);
    const norm = def.expression;
    const expression = KIP_EXPRESSIONS.includes(norm) ? norm : 'addon_ok';
    const pillTone = KIP_TONES.includes(def.pillTone) ? def.pillTone : (def.priority === 'alert' ? 'pill-warning' : 'pill-ok');
    const entry = {
      key: def.key,
      addonId: def.addonId,
      priority: def.priority === 'alert' ? 'alert' : 'calm',
      expression,
      label: String(def.label || '').slice(0, 24),
      pillTone,
      when: def.when,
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
        const norm = obj.expression;
        out.push({
          key: sig.key,
          addonId: sig.addonId,
          priority: obj.priority === 'alert' ? 'alert' : obj.priority === 'calm' ? 'calm' : sig.priority,
          expression: KIP_EXPRESSIONS.includes(norm) ? norm : sig.expression,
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
    courseDecorators.push({ addonId, fn });
    changed('courseDecorators');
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

  function setAccountMeta(addonId, meta) {
    if (!meta || typeof meta !== 'object') {
      accountMetaByAddon.delete(addonId);
    } else {
      accountMetaByAddon.set(addonId, {
        addonId,
        userLabel: String(meta.userLabel || '').trim().slice(0, 60),
        statusLabel: String(meta.statusLabel || '').trim().slice(0, 40),
        linked: Boolean(meta.linked),
      });
    }
    changed('accountMeta');
  }

  function accountMeta() {
    const entries = [...accountMetaByAddon.values()].filter((m) => m.linked || m.userLabel || m.statusLabel);
    const linked = entries.some((m) => m.linked);
    const userLabel = entries.find((m) => m.userLabel)?.userLabel || '';
    const statusLabels = entries.filter((m) => m.linked && m.statusLabel).map((m) => m.statusLabel);
    return { linked, userLabel, statusLabels };
  }

  function addSettingsOnShow(addonId, fn) {
    settingsOnShowHooks.push({ addonId, fn });
  }

  function runSettingsOnShow() {
    for (const h of settingsOnShowHooks) {
      try {
        Promise.resolve(h.fn()).catch((err) => console.error(`[addons] ${h.addonId} settings.onShow:`, err));
      } catch (err) {
        console.error(`[addons] ${h.addonId} settings.onShow:`, err);
      }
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

  function addBreakAction(def) {
    if (breakActions.some((a) => a.key === def.key)) throw new Error(`Pomodoro already has a break action called "${def.key}"`);
    breakActions.push(def);
    changed('breakActions');
    return def;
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
      const when = it?.start instanceof Date ? it.start : new Date(it?.start || it?.date || '');
      if (Number.isNaN(when.getTime()) || !it.title) continue;
      const hh = String(when.getHours()).padStart(2, '0');
      const mm = String(when.getMinutes()).padStart(2, '0');
      const allDay = Boolean(it.allDay) || /^\d{4}-\d{2}-\d{2}$/.test(String(it.start || it.date || ''));
      out.push({
        type: layer.key,
        dateKey: toDateKey(when),
        sortTime: allDay ? '00:00' : `${hh}:${mm}`,
        timeLabel: String(it.timeLabel || (allDay ? 'All Day' : `${hh}:${mm}`)).slice(0, 30),
        title: String(it.title).slice(0, 200),
        sub: String(it.sub || layer.label).slice(0, 120),
        location: String(it.location || '').slice(0, 120),
        color: layer.color,
        url: /^https:\/\//i.test(String(it.url || '')) ? String(it.url) : undefined,
        view: typeof it.view === 'string' ? it.view : undefined,
      });
    }
    return out;
  }

  global.PolyKitAddonSlots = {
    BUILT_IN_MOODLE_TABS,
    KIP_EXPRESSIONS,
    addMoodleTab,
    addCalendarLayer,
    addTaskAction,
    BUILT_IN_STATS,
    addStatCard,
    addUpNextAction,
    addKipSignal,
    evaluateKipSignals,
    addCourseDecorator,
    courseBadges,
    setAccountMeta,
    accountMeta,
    addSettingsOnShow,
    runSettingsOnShow,
    addMcpToolCard,
    mcpToolCards: () => mcpToolCards.slice(),
    addWidgetScope,
    widgetScope: (name) => widgetScopes.get(String(name || '')) || null,
    widgetScopes: () => [...widgetScopes.values()],
    statCards: () => statCards.slice(),
    upNextActions: () => upNextActions.slice(),
    moodleTabs: () => moodleTabs.slice(),
    calendarLayers: () => calendarLayers.slice(),
    taskActions: () => taskActions.slice(),
    kipSignals: () => kipSignals.slice(),
    addBreakAction,
    breakActions: () => breakActions.slice(),
    addKipUnlock,
    kipUnlocks: () => kipUnlocks.slice(),
    addKipChoice,
    kipChoices: () => kipChoices.slice(),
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
      strip(moodleTabs);
      strip(calendarLayers);
      strip(taskActions);
      strip(statCards);
      strip(upNextActions);
      strip(kipSignals);
      strip(courseDecorators);
      strip(settingsOnShowHooks);
      strip(mcpToolCards);
      strip(breakActions);
      strip(kipUnlocks);
      strip(kipChoices);
      accountMetaByAddon.delete(addonId);
      for (const [k, v] of widgetScopes.entries()) {
        if (v?.addonId === addonId) widgetScopes.delete(k);
      }
      changed('rollback');
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
