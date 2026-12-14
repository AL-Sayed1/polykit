// Places in PolyKit's own pages where addons add things (src/renderer/core/addons.js fills them).
// Each feature reads its slot when it draws, so addon additions follow the same order, hiding and layout as the
// built-in ones: Moodle Hub tabs, Calendar layers, task actions and rows in built-in Settings sections.
(function attachPolyKitAddonSlots(global) {
  'use strict';

  const moodleTabs = []; // { id, addonId, label, after, panel, onShow, onHide }
  const calendarLayers = []; // { key, addonId, label, color, items(start, end) }
  const taskActions = []; // { key, addonId, label, title, when(task), run(task) }
  const listeners = new Set();
  const changed = (what) => listeners.forEach((fn) => {
    try {
      fn(what);
    } catch (err) {
      console.error('[addon slots]', err);
    }
  });

  const BUILT_IN_MOODLE_TABS = Object.freeze(['courses', 'assignments', 'quizzes', 'grades', 'announcements', 'inbox']);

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
    addMoodleTab,
    addCalendarLayer,
    addTaskAction,
    moodleTabs: () => moodleTabs.slice(),
    calendarLayers: () => calendarLayers.slice(),
    taskActions: () => taskActions.slice(),
    calendarItems,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
