'use strict';

const fs = require('fs');
const path = require('path');
const { parseIcsEvents } = require('../../services/outlookCalendar');
const { createCalendarEvents } = require('./calendarEvents');

function register(ctx) {
  const { ipcMain, dialog, todoStore, getMainWindow } = ctx;
  const { collectUnifiedCalendarEvents } = createCalendarEvents(ctx);

  ipcMain.handle('calendars:getEvents', async (_, force = false) => {
    try {
      return await collectUnifiedCalendarEvents(Boolean(force));
    } catch (err) {
      return { success: false, configured: false, message: err.message, events: [] };
    }
  });

  ipcMain.handle('calendars:importIcsFile', async () => {
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(getMainWindow(), {
        title: 'Import Calendar File (.ics)',
        filters: [{ name: 'iCalendar Files', extensions: ['ics'] }],
        properties: ['openFile', 'multiSelections'],
      });
      if (canceled || !filePaths?.length) {
        return { success: true, canceled: true, importedCount: 0, importedCalendars: todoStore.getState().importedCalendars };
      }
      let importedCount = 0;
      for (const fp of filePaths) {
        const text = fs.readFileSync(fp, 'utf8');
        if (!/BEGIN:VCALENDAR/i.test(text)) {
          throw new Error(`${path.basename(fp)} is not a valid .ics calendar file.`);
        }
        const parsed = parseIcsEvents(text, { daysAhead: 365, daysBack: 14 });
        todoStore.addImportedCalendar({
          name: path.basename(fp, path.extname(fp)),
          events: parsed,
        });
        importedCount += 1;
      }
      return {
        success: true,
        canceled: false,
        importedCount,
        importedCalendars: todoStore.getState().importedCalendars,
      };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('calendars:removeImported', (_, id) => {
    try {
      const res = todoStore.removeImportedCalendar(id);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('calendars:updateImported', (_, id, patch = {}) => {
    try {
      const res = todoStore.updateImportedCalendar(id, patch);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('calendars:addSubscription', async (_, payload = {}) => {
    try {
      const res = todoStore.addIcsSubscription(payload);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('calendars:updateSubscription', (_, id, patch = {}) => {
    try {
      const res = todoStore.updateIcsSubscription(id, patch);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('calendars:removeSubscription', (_, id) => {
    try {
      const res = todoStore.removeIcsSubscription(id);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });
}

module.exports = { register };
