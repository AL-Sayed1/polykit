'use strict';

// Shared data snapshot (shared_data.json): the class timetable and anything an addon syncs
// (attendance, grades, terms…). Core writes `schedule` from the manual timetable
// editor; addons write their own sections through the addon API (src/main/addonHost.js).
// The notifier reads class meetings from here for its class reminders.
const fs = require('fs');
const path = require('path');
const { writeJsonAtomic, readJsonStrict, StoreReadError } = require('../services/storage/atomicJson');
const { meetsOn, keepTermSettings } = require('../shared/classSchedule');
const { createChangeJournal } = require('../services/content/journal');

const SECTION_RE = /^[a-zA-Z][a-zA-Z0-9_:.-]{0,79}$/;
const MAX_SNAPSHOT_BYTES = 8 * 1024 * 1024;

// The timetable the person typed is never lost to an addon: when an addon fills in `schedule`, the typed one is
// kept aside under `manualSchedule`, and it comes back when that addon clears its timetable or is removed. A new
// save from the editor is the person's own timetable again, so the copy kept aside is dropped then.
const isAddonSource = (source) => Boolean(source) && source !== 'manual';

function keepManualAside(cur, nextSource) {
  if (!isAddonSource(nextSource) || cur.manualSchedule !== undefined) return;
  const typed = cur.schedule && !isAddonSource(cur.scheduleSource) ? cur.schedule : null;
  if (typed && Array.isArray(typed.courses) && typed.courses.length) {
    cur.manualSchedule = typed;
    cur.manualScheduleSavedAt = cur.scheduleSyncedAt || new Date().toISOString();
  }
}

/** Puts the typed timetable back in place of an addon's. Returns true when there was one. */
function restoreManual(cur) {
  if (cur.manualSchedule === undefined) return false;
  cur.schedule = cur.manualSchedule;
  cur.scheduleSource = 'manual';
  cur.scheduleSyncedAt = cur.manualScheduleSavedAt || new Date().toISOString();
  delete cur.manualSchedule;
  delete cur.manualScheduleSavedAt;
  return true;
}

function createSharedData({ store }) {
  let cachedSnap = null;
  let cachedStamp = '';

  const snapshotPath = () => path.join(store.getUserDataDir(), 'shared_data.json');

  // Before 3.1.0 the file was campus_data.json.
  try {
    const old = path.join(store.getUserDataDir(), 'campus_data.json');
    if (fs.existsSync(old) && !fs.existsSync(snapshotPath())) fs.renameSync(old, snapshotPath());
  } catch (err) {
    console.warn(`[sharedData] could not rename campus_data.json: ${err.message}`);
  }

  function readSnapshot() {
    try {
      const snapPath = snapshotPath();
      let st;
      try {
        st = fs.statSync(snapPath);
      } catch {
        cachedSnap = null;
        cachedStamp = '';
        return null;
      }
      const stamp = `${snapPath}:${st.mtimeMs}:${st.size}:${st.ino}`;
      if (cachedSnap && cachedStamp === stamp) return cachedSnap;
      const parsed = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        cachedSnap = parsed;
        cachedStamp = stamp;
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  /** The classes that take place on a date, flattened for the notifier's class reminders. */
  function readAlertSnapshot(now = new Date()) {
    try {
      const snap = readSnapshot();
      if (!snap || typeof snap !== 'object') return null;

      const courses = Array.isArray(snap.schedule?.courses) ? snap.schedule.courses : [];
      const flatMeetings = [];
      for (const c of courses) {
        if (!c || typeof c !== 'object') continue;
        const code = [c.subject, c.courseNumber].filter(Boolean).join(' ') || c.title || 'Class';
        for (const m of Array.isArray(c.meetings) ? c.meetings : []) {
          if (!meetsOn(snap.schedule, m, now)) continue;
          // beginTime is "HHMM"; the notifier reads "HH:MM".
          const hhmm = /^(\d{2})(\d{2})$/.exec(String(m?.beginTime || ''));
          if (!hhmm) continue;
          flatMeetings.push({
            id: c.id || code,
            course_code: code,
            title: c.title || code,
            start_time: `${hhmm[1]}:${hhmm[2]}`,
            room: m.locationLabel || [m.building, m.room].filter(Boolean).join(' '),
          });
        }
      }

      return { schedule: flatMeetings };
    } catch {
      return null;
    }
  }

  /** Replace one section. `meta` is merged into the snapshot root (e.g. { source: 'manual' }). */
  function updateSection(sectionKey, data, meta = {}) {
    const key = String(sectionKey || '');
    if (!SECTION_RE.test(key) || key === 'updated_at') return false;
    try {
      const snapPath = snapshotPath();
      let cur = {};
      try {
        const parsed = readJsonStrict(snapPath, { fallback: {} });
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) cur = parsed;
      } catch (err) {
        // A damaged file is only replaced once readJsonStrict has kept a copy of it (shared_data.json.bak).
        if (!(err instanceof StoreReadError) || !err.backupPath) return false;
        console.warn(`[sharedData] ${err.message}; starting a new shared_data.json`);
      }
      const nowIso = new Date().toISOString();
      if (key === 'schedule') {
        const nextSource = meta && typeof meta === 'object' ? meta.scheduleSource : undefined;
        if (nextSource === 'manual') {
          // The editor saved: that is the person's timetable now.
          delete cur.manualSchedule;
          delete cur.manualScheduleSavedAt;
        } else if (data !== null && data !== undefined) {
          keepManualAside(cur, nextSource);
          if (isAddonSource(nextSource)) data = keepTermSettings(cur.schedule, data);
        } else if (isAddonSource(cur.scheduleSource) && restoreManual(cur)) {
          // An addon cleared its timetable: the typed one comes back.
          cur.updated_at = nowIso;
          writeJsonAtomic(snapPath, cur, { mode: 0o600, pretty: true });
          cachedSnap = null;
          cachedStamp = '';
          return true;
        }
      }
      if (data === null || data === undefined) {
        delete cur[key];
        delete cur[`${key}SyncedAt`];
        delete cur[`${key}Source`];
      } else {
        cur[key] = data;
        cur[`${key}SyncedAt`] = (data && typeof data === 'object' && data.cachedAt) || nowIso;
      }
      if (meta && typeof meta === 'object') {
        for (const [k, v] of Object.entries(meta)) {
          if (SECTION_RE.test(k)) cur[k] = v;
        }
      }
      cur.updated_at = nowIso;
      if (JSON.stringify(cur).length > MAX_SNAPSHOT_BYTES) return false;
      writeJsonAtomic(snapPath, cur, { mode: 0o600, pretty: true });
      cachedSnap = null;
      cachedStamp = '';
      if (key === 'schedule' && !isAddonSource(cur.scheduleSource)) noteTimetable();
      return true;
    } catch {
      return false;
    }
  }

  /** The timetable the person typed: { schedule, shown }. `shown` is false while an addon's is in its place. */
  function readTyped() {
    const snap = readSnapshot() || {};
    if (snap.manualSchedule !== undefined) return { schedule: snap.manualSchedule, shown: false };
    if (isAddonSource(snap.scheduleSource)) return { schedule: null, shown: false };
    return { schedule: Array.isArray(snap.schedule?.courses) && snap.schedule.courses.length ? snap.schedule : null, shown: true };
  }

  /** Replaces the typed timetable, on show or kept aside. Returns false when it could not be saved. */
  function writeTyped(schedule) {
    if (readTyped().shown) return updateSection('schedule', schedule, schedule ? { scheduleSource: 'manual' } : {});
    try {
      const snapPath = snapshotPath();
      const cur = readJsonStrict(snapPath, { fallback: {} });
      if (schedule) Object.assign(cur, { manualSchedule: schedule, manualScheduleSavedAt: new Date().toISOString() });
      else {
        delete cur.manualSchedule;
        delete cur.manualScheduleSavedAt;
      }
      writeJsonAtomic(snapPath, cur, { mode: 0o600, pretty: true });
      cachedSnap = null;
      cachedStamp = '';
      noteTimetable();
      return true;
    } catch {
      return false;
    }
  }

  const noteTimetable = () => createChangeJournal({ dataDir: store.getUserDataDir() })
    .append([{ entity: 'timetable', kind: 'updated', id: 'typed' }]);

  /** Removes every section belonging to an uninstalled addon, leaving other addons intact; a typed timetable kept aside comes back. */
  function clearAddonSections(addonId) {
    const id = String(addonId || '');
    if (!id) return false;
    try {
      const snapPath = snapshotPath();
      if (!fs.existsSync(snapPath)) return false;
      const cur = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
      if (!cur || typeof cur !== 'object') return false;
      let changed = false;
      const prefix = `${id}:`;
      for (const k of Object.keys(cur)) {
        if (k.startsWith(prefix)) {
          delete cur[k];
          delete cur[`${k}SyncedAt`];
          delete cur[`${k}Source`];
          changed = true;
        }
      }
      if (cur.schedule !== undefined && cur.scheduleSource === id) {
        if (!restoreManual(cur)) {
          delete cur.schedule;
          delete cur.scheduleSyncedAt;
          delete cur.scheduleSource;
        }
        changed = true;
      }
      if (!changed) return false;
      cur.updated_at = new Date().toISOString();
      writeJsonAtomic(snapPath, cur, { mode: 0o600, pretty: true });
      cachedSnap = null;
      cachedStamp = '';
      return true;
    } catch {
      return false;
    }
  }

  function clearSnapshot() {
    try {
      fs.rmSync(snapshotPath(), { force: true });
    } catch {
      // ignore
    }
    cachedSnap = null;
    cachedStamp = '';
  }

  return { snapshotPath, readSnapshot, readAlertSnapshot, updateSection, clearAddonSections, clearSnapshot, readTyped, writeTyped };
}

module.exports = { createSharedData };
