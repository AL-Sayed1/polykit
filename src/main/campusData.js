'use strict';

// Campus data snapshot (campus_data.json): the class timetable and anything an addon syncs from a
// campus system (attendance, grades, terms…). Core writes `schedule` from the manual timetable
// editor; addons write their own sections through the addon API (src/main/addonHost.js).
// The notifier reads class meetings from here for its class reminders.
const fs = require('fs');
const path = require('path');
const { writeJsonAtomic } = require('../services/storage/atomicJson');

const SECTION_RE = /^[a-zA-Z][a-zA-Z0-9_:.-]{0,79}$/;
const MAX_SNAPSHOT_BYTES = 8 * 1024 * 1024;

function createCampusData({ store }) {
  let cachedSnap = null;
  let cachedStamp = '';

  const snapshotPath = () => path.join(store.getUserDataDir(), 'campus_data.json');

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

  /** Flattened class meetings for the notifier's class reminders. */
  function readAlertSnapshot() {
    try {
      const snap = readSnapshot();
      if (!snap || typeof snap !== 'object') return null;

      const rawCourses = Array.isArray(snap.schedule?.courses) ? snap.schedule.courses : [];
      const flatMeetings = [];
      for (const c of rawCourses) {
        const code = c.course_code || c.code || [c.subject, c.courseNumber].filter(Boolean).join(' ') || c.title || 'Class';
        const crn = c.crn || c.id || code;
        const meetings = Array.isArray(c.meetings) && c.meetings.length ? c.meetings : [c];
        for (const m of meetings) {
          const start = m && (m.start_time || m.startTime || m.beginTime);
          if (start) {
            flatMeetings.push({
              crn,
              course_code: code,
              title: c.title || code,
              days: Array.isArray(m.days) ? m.days : [],
              start_time: start,
              room: m.room || m.location || m.locationLabel || '',
            });
          }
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
      if (fs.existsSync(snapPath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(snapPath, 'utf8'));
          if (parsed && typeof parsed === 'object') cur = parsed;
        } catch {
          cur = {};
        }
      }
      const nowIso = new Date().toISOString();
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
      return true;
    } catch {
      return false;
    }
  }

  /** Removes every section belonging to an uninstalled addon, leaving manual schedule and other addons intact. */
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
        delete cur.schedule;
        delete cur.scheduleSyncedAt;
        delete cur.scheduleSource;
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

  return { snapshotPath, readSnapshot, readAlertSnapshot, updateSection, clearAddonSections, clearSnapshot };
}

module.exports = { createCampusData };
