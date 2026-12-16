'use strict';

// Class timetable: read from shared_data.json, and saved from the manual editor in Settings.
const { normalizeClassSchedule } = require('../../shared/classSchedule');

function register(ctx) {
  const { ipcMain, sharedData } = ctx;

  ipcMain.handle('schedule:get', () => {
    const snap = sharedData.readSnapshot() || {};
    return {
      success: true,
      data: snap.schedule && Array.isArray(snap.schedule.courses) ? snap.schedule : null,
      source: snap.scheduleSource || snap.schedule?.source || (snap.schedule ? 'manual' : ''),
      syncedAt: snap.scheduleSyncedAt || null,
    };
  });

  ipcMain.handle('schedule:save', (_e, raw) => {
    const data = normalizeClassSchedule(raw);
    const ok = sharedData.updateSection('schedule', data.courses.length ? data : null, { scheduleSource: 'manual' });
    return ok ? { success: true, data: data.courses.length ? data : null, source: 'manual' } : { success: false, message: 'Could not save the timetable.' };
  });
}

module.exports = { register };
