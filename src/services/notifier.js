const fs = require('fs');
const path = require('path');
const { getNotifiedPath, normalizeThresholds } = require('./configStore');
const { writeJsonAtomic } = require('./storage/atomicJson');
const { normalizeAddonCategories } = require('./addonNotifyCategories');
const Plan = require('../shared/taskPlan');
const Due = require('../shared/dueDate');
const { run: runAs } = require('./content/context');
const NOTIFIED_TTL_SEC = 60 * 24 * 60 * 60;
// A reminder whose time passed while PolyKit was closed or the computer slept is still said, up to this long after.
const LATE_REMINDER_MS = 12 * 60 * 60 * 1000;
// A missed one waits this long after PolyKit started or the computer woke, so a sync can say it was given elsewhere.
const SETTLE_MS = 3 * 60 * 1000;
const MISSED_MS = 5 * 60 * 1000;

function parseHhMmToMinutes(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const m12 = s.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (m12) {
    let h = Number(m12[1]);
    const min = Number(m12[2]);
    const ampm = m12[3].toLowerCase();
    if (ampm === 'pm' && h < 12) h += 12;
    if (ampm === 'am' && h === 12) h = 0;
    return h * 60 + min;
  }
  const m24 = s.match(/^(\d{1,2}):(\d{2})/);
  if (m24) {
    return Number(m24[1]) * 60 + Number(m24[2]);
  }
  return null;
}

class DeadlineNotifier {
  constructor(clientOrConfig, { statePath = null, notifyFn = null, todoStore = null, getSharedSnapshot = null, config = null, saveConfig = null } = {}) {
    this.client = clientOrConfig || null;
    this._fallbackConfig = config && typeof config === 'object' ? config : {};
    this._saveConfig = typeof saveConfig === 'function' ? saveConfig : null;
    this.statePath =
      statePath ||
      (this.client?.store?.getNotifiedPath && this.client.store.getNotifiedPath()) ||
      getNotifiedPath();
    this.notifyFn = notifyFn;
    this.todoStore = todoStore || null;
    this.getSharedSnapshot = typeof getSharedSnapshot === 'function' ? getSharedSnapshot : null;
    this._sources = [];
    this.timer = null;
    this._initTimer = null;
    this._localTimer = null;
    this._reminderTimer = null;
    this.state = this._loadState();
  }

  _getConfig() {
    if (this.client) {
      if (!this.client.config || typeof this.client.config !== 'object') {
        this.client.config = {};
      }
      return this.client.config;
    }
    return this._fallbackConfig;
  }

  _persistConfig() {
    if (this.client && typeof this.client.saveConfig === 'function') {
      this.client.saveConfig();
    } else if (this._saveConfig) {
      this._saveConfig(this._fallbackConfig);
    }
  }

  /** Registers an addon-supplied alert source polled on checkOnce() using shared thresholds & dedup state. */
  registerSource({ addonId, id, defaultOn = true, check } = {}) {
    if (!addonId || !id || typeof check !== 'function') {
      throw new Error('notifier.registerSource needs addonId, id and check()');
    }
    const key = `${addonId}:${id}`;
    if (this._sources.some((s) => s.key === key)) {
      throw new Error(`Alert source "${key}" is already registered`);
    }
    const entry = { key, addonId: String(addonId), id: String(id), defaultOn: defaultOn !== false, check };
    this._sources.push(entry);
    return () => {
      const at = this._sources.indexOf(entry);
      if (at >= 0) this._sources.splice(at, 1);
    };
  }

  removeSourcesByAddon(addonId) {
    for (let i = this._sources.length - 1; i >= 0; i -= 1) {
      if (this._sources[i].addonId === addonId) this._sources.splice(i, 1);
    }
  }

  listSources() {
    return this._sources.map(({ key, addonId, id, defaultOn }) => ({ key, addonId, id, defaultOn }));
  }

  _loadState() {
    try {
      if (fs.existsSync(this.statePath)) {
        const d = JSON.parse(fs.readFileSync(this.statePath, 'utf8'));
        if (d && typeof d === 'object' && !Array.isArray(d)) return d;
      }
    } catch {
      // ignore corrupted state file
    }
    return {};
  }

  _saveState(refNowSec = null) {
    try {
      const vals = Object.values(this.state || {}).filter((v) => typeof v === 'number' && v > 0);
      const anchorSec = Number.isFinite(refNowSec)
        ? refNowSec
        : vals.length
          ? Math.max(...vals)
          : Math.floor(Date.now() / 1000);
      const cutoffSec = anchorSec - NOTIFIED_TTL_SEC;
      for (const [k, ts] of Object.entries(this.state || {})) {
        if (typeof ts === 'number' && ts > 0 && ts < cutoffSec) delete this.state[k];
      }
      writeJsonAtomic(path.resolve(this.statePath), this.state, { mode: 0o600, pretty: true });
    } catch {
      // ignore write error
    }
  }

  _defaultCategories() {
    return {
      tasks: true,
      classes: true,
    };
  }

  updateSettings({ enabled, interval_minutes, thresholds_hours, class_lead_minutes, task_lead_hours, categories, addon_categories } = {}) {
    const config = this._getConfig();
    const prev =
      config.notifier && typeof config.notifier === 'object'
        ? config.notifier
        : {};
    const prevCats = prev.categories && typeof prev.categories === 'object' ? prev.categories : this._defaultCategories();
    const inCats = categories && typeof categories === 'object' ? categories : {};

    const intervalRaw =
      interval_minutes !== undefined ? Number(interval_minutes) : Number(prev.interval_minutes || 45);
    const classLeadRaw =
      class_lead_minutes !== undefined ? Number(class_lead_minutes) : Number(prev.class_lead_minutes || 15);
    const taskLeadRaw =
      task_lead_hours !== undefined ? Number(task_lead_hours) : Number(prev.task_lead_hours || 24);

    const nextNotifier = {
      enabled: enabled !== undefined ? Boolean(enabled) : prev.enabled !== undefined ? Boolean(prev.enabled) : true,
      interval_minutes: Number.isFinite(intervalRaw) ? Math.max(15, intervalRaw) : 45,
      thresholds_hours: normalizeThresholds(
        thresholds_hours !== undefined ? thresholds_hours : prev.thresholds_hours
      ),
      class_lead_minutes: Number.isFinite(classLeadRaw) ? Math.max(5, Math.min(60, Math.round(classLeadRaw))) : 15,
      task_lead_hours: Number.isFinite(taskLeadRaw) ? Math.max(1, Math.min(168, Math.round(taskLeadRaw))) : 24,
      categories: {
        tasks: inCats.tasks !== undefined ? Boolean(inCats.tasks) : (prevCats.tasks !== false),
        classes: inCats.classes !== undefined ? Boolean(inCats.classes) : (prevCats.classes !== false),
      },
      // Addon alert types: a save may list only some, so the others keep their earlier choice.
      addon_categories: {
        ...normalizeAddonCategories(prev.addon_categories),
        ...normalizeAddonCategories(addon_categories),
      },
    };

    config.notifier = nextNotifier;
    this._persistConfig();

    if (!nextNotifier.enabled) {
      this.stop();
    } else if (this.timer || this._initTimer) {
      this.start();
    }
    return nextNotifier;
  }

  /**
   * An alert an addon sends (api.notify in its main module). With `category` (one of the addon's manifest
   * `notifications`) it follows Settings → Notifications: nothing is sent while alerts are off or that type is
   * switched off. With `once` (a short key) it is sent only once per key, like PolyKit's own reminders.
   * Returns true when the alert went out.
   */
  sendFromAddon({ addonId, category = '', defaultOn = true, once = '', title, body, onClick } = {}) {
    const cfg = (this._getConfig().notifier) || {};
    if (cfg.enabled === false) return false;
    if (category) {
      const chosen = normalizeAddonCategories(cfg.addon_categories)[`${addonId}:${category}`];
      if (chosen === false || (chosen === undefined && defaultOn === false)) return false;
    }
    if (once) {
      const key = `addon:${addonId}:${String(once).slice(0, 120)}`;
      if (this.state[key]) return false;
      this.state[key] = Math.floor(Date.now() / 1000);
      this._saveState();
    }
    if (typeof this.notifyFn === 'function') this.notifyFn(String(title || ''), String(body || ''), { onClick });
    return true;
  }

  _emitNotification(key, title, body, nowSec, sendNotification, triggered, extra = {}) {
    if (this.state[key]) return false;
    if (sendNotification && typeof this.notifyFn === 'function') {
      this.notifyFn(title, body, { task: extra.todo_id, onClick: extra.onClick });
    }
    this.state[key] = Math.floor(nowSec);
    const { onClick, ...about } = extra;
    triggered.push({ key, title, body, ...about });
    return true;
  }

  /**
   * The reminders the person set on their tasks, at the minute they asked for. Each is said once. They asked for these
   * one by one, so only alerts being off altogether keeps them quiet, not the switch for deadline alerts. The moment is
   * kept in the task too: what one computer gave, another that syncs with it does not give again. `settling`: missed ones
   * wait.
   */
  checkTaskReminders(sendNotification = true, nowInput = Date.now(), { settling = false } = {}) {
    const cfg = (this._getConfig().notifier) || {};
    if (cfg.enabled === false || !this.todoStore) return [];
    const now = Number(nowInput);
    let todos = [];
    try {
      todos = this.todoStore.listTodos() || [];
    } catch {
      return []; // an unreadable tasks file is reported where it is opened
    }
    const triggered = [];
    for (const task of todos) {
      if (task.completed || !task.reminders?.length) continue;
      const ripe = Plan.reminderTimes(task).filter((r) => r.ms <= now && r.ms > now - (settling ? 2 * 60000 : LATE_REMINDER_MS) && r.at > (task.reminded || '') && !this.state[`remind:${task.id}:${r.at}`]);
      if (!ripe.length) continue;
      const due = task.dueDate ? `Due ${Due.label(task, now).replace(/^T(oday|omorrow)/, 't$1')}` : '';
      const last = ripe.at(-1); // several missed ones of the same task are one message
      for (const r of ripe) this.state[`remind:${task.id}:${r.at}`] = Math.floor(now / 1000);
      const body = [task.courseCode, due, now - last.ms > MISSED_MS ? `You asked for ${last.at.slice(11)}` : ''].filter(Boolean).join(' · ') || 'You asked to be reminded.';
      if (sendNotification && typeof this.notifyFn === 'function') this.notifyFn(task.title, body, { task: task.id });
      try {
        runAs({ origin: 'reminder' }, () => this.todoStore.updateTodo?.(task.id, { reminded: last.at }));
      } catch {
        // the reminder was given; that it is not noted in the task only matters to another computer
      }
      triggered.push({ key: `remind:${task.id}:${last.at}`, title: task.title, body, category: 'reminder', todo_id: task.id });
    }
    if (triggered.length) this._saveState(now / 1000);
    return triggered;
  }

  checkLocalAlerts(sendNotification = true, nowInput = new Date()) {
    const cfg = (this._getConfig().notifier) || {};
    if (!cfg.enabled) return [];
    const cats = { ...this._defaultCategories(), ...(cfg.categories || {}) };
    const now = nowInput instanceof Date ? nowInput : new Date(nowInput);
    const nowMs = now.getTime();
    const nowSec = nowMs / 1000;
    const triggered = [];

    // 1. Personal Tasks & Exams
    if (cats.tasks && this.todoStore && typeof this.todoStore.listTodos === 'function') {
      const leadHours = Math.max(1, Number(cfg.task_lead_hours || 24));
      let todos = [];
      try {
        todos = this.todoStore.listTodos() || [];
      } catch {
        todos = [];
      }
      for (const t of todos) {
        if (!t || t.completed || !t.dueDate) continue;
        const timePart = /^\d{2}:\d{2}$/.test(String(t.dueTime || '')) ? t.dueTime : '23:59';
        const dueMs = new Date(`${t.dueDate}T${timePart}:00`).getTime();
        if (!Number.isFinite(dueMs) || dueMs <= nowMs) continue;
        const hoursLeft = (dueMs - nowMs) / 3600000;
        let bucket = '';
        if (hoursLeft <= 1.25) bucket = '1h';
        else if (hoursLeft <= leadHours) bucket = `${leadHours}h`;
        if (!bucket) continue;

        const key = `task:${t.id}:${bucket}:${t.dueDate}`;
        const label = t.isExam ? 'Exam Reminder' : 'Task Due Soon';
        const coursePrefix = t.courseCode ? `${t.courseCode}: ` : '';
        const whenStr = hoursLeft < 1.5 ? `in ${Math.max(1, Math.round(hoursLeft * 60))}m` : `in ${hoursLeft.toFixed(1)}h`;
        this._emitNotification(
          key,
          `PolyKit — ${label} (${whenStr})`,
          `${coursePrefix}${t.title} (${t.dueDate}${t.dueTime ? ` ${t.dueTime}` : ''})`,
          nowSec,
          sendNotification,
          triggered,
          { category: 'tasks', todo_id: t.id }
        );
      }
    }

    const shared = this.getSharedSnapshot ? this.getSharedSnapshot(now) : null;

    // 2. Today's classes: sharedData.readAlertSnapshot(now) rows { id, course_code, title, start_time 'HH:MM', room }
    if (cats.classes && shared && Array.isArray(shared.schedule)) {
      const leadMin = Math.max(5, Math.min(60, Number(cfg.class_lead_minutes || 15)));
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const nowMinutes = now.getHours() * 60 + now.getMinutes();

      for (const cls of shared.schedule) {
        if (!cls) continue;
        const startMin = parseHhMmToMinutes(cls.start_time);
        if (startMin === null) continue;
        const diffMin = startMin - nowMinutes;
        if (diffMin <= 0 || diffMin > leadMin) continue;

        const classId = cls.id || cls.course_code || cls.title || 'cls';
        const key = `class:${todayIso}:${classId}:${startMin}`;
        const courseName = cls.course_code || cls.title || 'Class';
        const room = cls.room || '';
        this._emitNotification(
          key,
          `PolyKit — Class in ${Math.round(diffMin)} min`,
          `${courseName} at ${cls.start_time}${room ? ` · ${room}` : ''}`,
          nowSec,
          sendNotification,
          triggered,
          { category: 'classes', classId: String(classId) }
        );
      }
    }

    if (triggered.length) this._saveState();
    return triggered;
  }

  async checkOnce(sendNotification = true) {
    const cfg = (this._getConfig().notifier) || {};
    if (!cfg.enabled) return [];
    const cats = { ...this._defaultCategories(), ...(cfg.categories || {}) };
    const nowSec = Date.now() / 1000;
    const triggered = this.checkLocalAlerts(sendNotification, new Date(nowSec * 1000));
    const thresholds = normalizeThresholds(cfg.thresholds_hours);
    const addonCats = normalizeAddonCategories(cfg.addon_categories);

    // Addon-supplied alert sources run independently of LMS auth, honoring master + category switches.
    for (const source of this._sources) {
      const allowed = typeof addonCats[source.key] === 'boolean' ? addonCats[source.key] : source.defaultOn;
      if (!allowed) continue;
      let alerts = [];
      try {
        alerts = await source.check({ now: new Date(nowSec * 1000), nowSec, thresholdsHours: thresholds });
      } catch {
        alerts = [];
      }
      for (const alert of Array.isArray(alerts) ? alerts.slice(0, 50) : []) {
        if (!alert || !alert.key || !alert.title) continue;
        const dedupKey = `addon:${source.addonId}:${String(alert.key).slice(0, 120)}`;
        this._emitNotification(
          dedupKey,
          String(alert.title).slice(0, 120),
          String(alert.body || '').slice(0, 300),
          nowSec,
          sendNotification,
          triggered,
          { category: source.key, addonId: source.addonId, onClick: alert.onClick }
        );
      }
    }

    if (triggered.length) this._saveState();
    return triggered;
  }

  start() {
    this.stop();
    const intervalMin = Math.max(
      15,
      Number((this._getConfig().notifier?.interval_minutes) || 45)
    );
    // Gentle initial check after 20 seconds
    this._initTimer = setTimeout(() => {
      this.checkOnce(true).catch(() => {});
    }, 20000);
    this._initTimer.unref?.();
    this.timer = setInterval(() => {
      this.checkOnce(true).catch(() => {});
    }, intervalMin * 60 * 1000);
    this.timer.unref?.();
    if (this.todoStore || this.getSharedSnapshot) {
      this._localTimer = setInterval(() => {
        try {
          this.checkLocalAlerts(true);
        } catch {
          // ignore local alert poll error
        }
      }, 5 * 60 * 1000);
      this._localTimer.unref?.();
    }
    if (this.todoStore) {
      this._settledAt = Date.now() + SETTLE_MS;
      this._armReminders();
    }
  }

  /** Looks just after each full minute, so a reminder for 19:00 comes at 19:00. */
  _armReminders() {
    const armed = Date.now();
    this._reminderTimer = setTimeout(() => {
      const now = Date.now();
      if (now - armed > 2.5 * 60000) this._settledAt = now + SETTLE_MS; // the computer slept
      try {
        this.checkTaskReminders(true, now, { settling: now < this._settledAt });
      } finally {
        this._armReminders();
      }
    }, 60250 - (Date.now() % 60000));
    this._reminderTimer.unref?.();
  }

  stop() {
    if (this._initTimer) clearTimeout(this._initTimer);
    if (this.timer) clearInterval(this.timer);
    if (this._localTimer) clearInterval(this._localTimer);
    if (this._reminderTimer) clearTimeout(this._reminderTimer);
    this._initTimer = null;
    this.timer = null;
    this._localTimer = null;
    this._reminderTimer = null;
  }
}

module.exports = { DeadlineNotifier, normalizeThresholds };
