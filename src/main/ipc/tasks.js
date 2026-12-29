'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildIcsCalendar, buildOutlookWebComposeUrl, buildGoogleCalendarWebComposeUrl, openIcsInOutlookDesktop } = require('../../services/outlookCalendar');
const { createCalendarEvents } = require('./calendarEvents');

const { withBeforeSave, checkedPatch } = require('../addonContent');

function register(ctx) {
  const { app, ipcMain, dialog, shell, store, todoStore, studyDeckStore, getMainWindow } = ctx;
  const { collectUnifiedCalendarEvents } = createCalendarEvents(ctx);

  // Pins, To-Do List & Outlook Calendar Hook
  ipcMain.handle('tasks:getState', () => {
    try {
      return { success: true, ...todoStore.getState() };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('tasks:togglePin', (_, assignId) => {
    try {
      const res = todoStore.togglePin(assignId);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  const autoPromoteExamDecks = (todo, autoPromote = true) => {
    if (!autoPromote || !todo?.isExam || !Array.isArray(todo.linkedDeckIds) || !todo.linkedDeckIds.length) return;
    for (const dId of todo.linkedDeckIds) {
      try {
        const d = studyDeckStore.getDeck(dId);
        if (d && (d.priority === 'studying' || d.priority === 'maintaining')) {
          studyDeckStore.editDeck(dId, { action: 'set_priority', priority: 'exam' });
        }
      } catch {
        // ignore missing linked deck
      }
    }
  };

  ipcMain.handle('tasks:create', async (_, payload = {}) => {
    try {
      const res = await withBeforeSave(ctx, 'task', payload, (checked) => todoStore.createTodo(checked));
      autoPromoteExamDecks(res.todo, payload?.autoSetExamPriority !== false);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('tasks:update', async (_, id, input = {}) => {
    try {
      const { expectedRevision, ...patch } = input || {};
      const current = todoStore.listTodos().find((t) => t.id === id);
      const res = await withBeforeSave(ctx, 'task', { ...current, ...patch }, (checked) =>
        todoStore.updateTodo(id, current ? checkedPatch(current, patch, checked) : patch, { expectedRevision }));
      autoPromoteExamDecks(res.todo, patch?.autoSetExamPriority !== false);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err.message, ...(err.code === 'REVISION_CONFLICT' ? { code: err.code } : {}) };
    }
  });

  ipcMain.handle('tasks:delete', async (_, id) => {
    try {
      const res = todoStore.deleteTodo(id);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  // Several tasks at once. What they looked like stays here for Undo, so the window never sends task data back.
  const undoable = new Map();
  let lastToken = 0;
  const batch = (change) => (_, ids, options) => {
    try {
      if (!Array.isArray(ids) || !ids.length || ids.length > 5000 || !ids.every((id) => typeof id === 'string' && id.length <= 80)) {
        return { success: false, message: 'No tasks to change.' };
      }
      const { previous, todos } = change(ids, options);
      lastToken += 1;
      undoable.set(lastToken, previous);
      undoable.delete(lastToken - 5); // the last few are enough
      return { success: true, count: previous.length, token: lastToken, todos };
    } catch (err) {
      return { success: false, message: err.message };
    }
  };
  ipcMain.handle('tasks:deleteMany', batch((ids, options) => todoStore.deleteTodos(ids, { skip: options?.skip === true })));
  ipcMain.handle('tasks:completeMany', batch((ids) => todoStore.completeTodos(ids)));
  ipcMain.handle('tasks:planMany', (_, days) => {
    try {
      if (!Array.isArray(days) || !days.length || days.length > 5000 || !days.every((d) => typeof d?.id === 'string' && d.id.length <= 80)) throw new Error('No tasks to change.');
      return { success: true, ...todoStore.planTodos(days) };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });
  ipcMain.handle('tasks:undoDelete', (_, token) => {
    const previous = undoable.get(token);
    if (!previous) return { success: false, message: 'There is nothing left to undo.' };
    try {
      const res = todoStore.restoreTodos(previous);
      undoable.delete(token);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('tasks:setOutlookSettings', (_, patch = {}) => {
    try {
      const res = todoStore.setOutlookSettings(patch);
      return { success: true, ...res };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('tasks:sendToOutlook', async (_, { item = {}, mode = null } = {}) => {
    try {
      const state = todoStore.getState();
      const targetMode = String(mode || state.outlook?.mode || 'desktop').toLowerCase();
      if (!item || !item.title) {
        return { success: false, message: 'Event title is required.' };
      }

      if (targetMode === 'web' || targetMode === 'google') {
        const url =
          targetMode === 'google'
            ? buildGoogleCalendarWebComposeUrl(item)
            : buildOutlookWebComposeUrl(item);
        await shell.openExternal(url);
        let todos = state.todos;
        if (item.id && state.todos.some((t) => t.id === item.id)) {
          todos = todoStore.markOutlookSynced(item.id).todos;
        }
        return { success: true, mode: targetMode, url, todos };
      }

      const ics = buildIcsCalendar([item], 'PolyKit Task', { repeat: true });
      if (targetMode === 'export') {
        const defaultName = `${String(item.title).replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 40) || 'polykit-task'}.ics`;
        const { canceled, filePath } = await dialog.showSaveDialog(getMainWindow(), {
          title: 'Export Calendar Event (.ics)',
          defaultPath: path.join(app.getPath('downloads'), defaultName),
          filters: [{ name: 'Calendar File', extensions: ['ics'] }],
        });
        if (canceled || !filePath) return { success: false, canceled: true };
        fs.writeFileSync(filePath, ics, 'utf8');
        shell.showItemInFolder(filePath);
        return { success: true, mode: 'export', filePath };
      }

      const opened = await openIcsInOutlookDesktop(ics, `${item.title}.ics`, {
        userDataDir: store.getUserDataDir(),
        shell,
      });
      if (!opened.success) {
        return { success: false, message: opened.message || 'Could not open .ics in Outlook.' };
      }
      let todos = state.todos;
      if (item.id && state.todos.some((t) => t.id === item.id)) {
        todos = todoStore.markOutlookSynced(item.id).todos;
      }
      return { success: true, mode: 'desktop', filePath: opened.filePath, app: opened.app, todos };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('tasks:exportAllToOutlook', async (_, { items = [], mode = 'desktop' } = {}) => {
    try {
      const list = Array.isArray(items) ? items.filter((x) => x && x.title) : [];
      if (!list.length) {
        return { success: false, message: 'No active tasks or deadlines to export.' };
      }
      const ics = buildIcsCalendar(list, 'PolyKit Study Plan');
      if (mode === 'export') {
        const { canceled, filePath } = await dialog.showSaveDialog(getMainWindow(), {
          title: 'Save PolyKit Calendar (.ics)',
          defaultPath: path.join(app.getPath('downloads'), 'polykit-tasks.ics'),
          filters: [{ name: 'Calendar File', extensions: ['ics'] }],
        });
        if (canceled || !filePath) return { success: false, canceled: true };
        fs.writeFileSync(filePath, ics, 'utf8');
        shell.showItemInFolder(filePath);
        return { success: true, mode: 'export', count: list.length, filePath };
      }
      const opened = await openIcsInOutlookDesktop(ics, 'polykit-tasks.ics', {
        userDataDir: store.getUserDataDir(),
        shell,
      });
      if (!opened.success) {
        return { success: false, message: opened.message || 'Could not open calendar file.' };
      }
      return { success: true, mode: 'desktop', count: list.length, filePath: opened.filePath, app: opened.app };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('tasks:getOutlookEvents', async (_, force = false) => {
    try {
      return await collectUnifiedCalendarEvents(Boolean(force));
    } catch (err) {
      return { success: false, configured: false, message: err.message, events: [] };
    }
  });
}

module.exports = { register };
