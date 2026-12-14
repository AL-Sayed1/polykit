'use strict';

const os = require('os');

function register(ctx) {
  const { ipcMain, shell, getMainWindow } = ctx;

  // Window & Shell
  ipcMain.handle('window:minimize', () => getMainWindow()?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!getMainWindow()) return;
    if (getMainWindow().isMaximized()) getMainWindow().unmaximize();
    else getMainWindow().maximize();
  });
  ipcMain.handle('window:setFullscreen', (_, enabled) => {
    if (!getMainWindow()) return false;
    getMainWindow().setFullScreen(Boolean(enabled));
    return getMainWindow().isFullScreen();
  });
  ipcMain.handle('window:getZoom', () => {
    if (!getMainWindow()?.webContents) return 1;
    return Math.round((getMainWindow().webContents.getZoomFactor() || 1) * 100) / 100;
  });
  ipcMain.handle('window:setZoom', (_, factor) => {
    if (!getMainWindow()?.webContents) return 1;
    const clamped = Math.round(Math.max(0.7, Math.min(1.5, Number(factor) || 1)) * 100) / 100;
    getMainWindow().webContents.setZoomFactor(clamped);
    return clamped;
  });
  ipcMain.handle('window:close', () => getMainWindow()?.close());
  ipcMain.handle('shell:openExternal', async (_, url) => {
    if (typeof url === 'string' && (/^https?:\/\//i.test(url) || /^mailto:[^\s<>"]+$/i.test(url.trim()))) {
      await shell.openExternal(url.trim());
      return true;
    }
    return false;
  });
}

module.exports = { register };
