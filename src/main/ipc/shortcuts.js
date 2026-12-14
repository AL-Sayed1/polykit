'use strict';

// Keyboard shortcuts. Only the main window reads or changes them.
function register(ctx) {
  const { ipcMain, shortcutService, getMainWindow } = ctx;
  if (!shortcutService) return;
  const request = (p) => (p && typeof p === 'object' ? p : {});
  const guard = (fn) => (e, payload) => {
    if (e?.sender !== getMainWindow()?.webContents) {
      return { success: false, message: 'Shortcuts are only available to the main window.' };
    }
    return fn(payload);
  };

  // A window asks when it loads, so a reload in the middle of a recording never leaves the global keys released.
  ipcMain.handle('shortcuts:get', guard(() => {
    shortcutService.setRecording(false);
    return { success: true, ...shortcutService.state() };
  }));
  ipcMain.handle('shortcuts:set', guard((p) => shortcutService.set(request(p))));
  ipcMain.handle('shortcuts:setGlobal', guard((p) => shortcutService.setGlobal(request(p))));
  ipcMain.handle('shortcuts:setGlobalPaused', guard((on) => {
    if (typeof on !== 'boolean') return { success: false, message: 'paused must be a boolean.' };
    return shortcutService.setGlobalPaused(on);
  }));
  ipcMain.handle('shortcuts:reset', guard((p) => shortcutService.reset(request(p))));
  ipcMain.handle('shortcuts:setRecording', guard((on) => shortcutService.setRecording(on === true)));
}

module.exports = { register };
