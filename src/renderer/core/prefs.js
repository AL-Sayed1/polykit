// Typed localStorage wrapper (UMD). Key names are the EXISTING ones (R-2) — never rename.
// Every access is try/catch'd so private-mode / quota / disabled storage never throws.
(function attachPolyKitPrefs(global) {
  'use strict';

  const KEYS = Object.freeze({
    sidebarWidth: 'polykit_sidebar_width',
    sidebarCollapsed: 'polykit_sidebar_collapsed',
    calMode: 'polykit_cal_mode',
    calLayers: 'polykit_cal_layers',
    tasksShow: 'polykit_tasks_show',
    tasksClosed: 'polykit_tasks_closed',
    friendSched: 'polykit_friend_sched',
    updatesSeenAt: 'polykit_updates_seen_at',
    moodleCoursesCollapsed: 'polykit_moodle_courses_collapsed',
    moodleCoursesWidth: 'polykit_moodle_courses_w',
    moodleSidebarCollapsed: 'polykit_moodle_sidebar_collapsed',
    moodleSidebarWidth: 'polykit_moodle_sidebar_w',
    pomodoroCfg: 'polykit_pomodoro_cfg_v1',
    pomodoroRuntime: 'polykit_pomodoro_runtime_v1',
  });

  function storage() {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch {
      return null;
    }
  }

  function get(key, fallback = null) {
    try {
      const s = storage();
      const v = s ? s.getItem(key) : null;
      return v === null || v === undefined ? fallback : v;
    } catch {
      return fallback;
    }
  }

  function set(key, value) {
    try {
      const s = storage();
      if (s) s.setItem(key, String(value));
      global.PolyKitPagePreferences?.changed(key);
      return true;
    } catch {
      return false;
    }
  }

  function remove(key) {
    try {
      const s = storage();
      if (s) s.removeItem(key);
      global.PolyKitPagePreferences?.changed(key);
    } catch {
      /* ignore */
    }
  }

  function getJSON(key, fallback = null) {
    const raw = get(key, null);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function setJSON(key, value) {
    try {
      return set(key, JSON.stringify(value));
    } catch {
      return false;
    }
  }

  const api = { KEYS, get, set, remove, getJSON, setJSON };

  global.PolyKitPrefs = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
