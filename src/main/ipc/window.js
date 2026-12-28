'use strict';

const os = require('os');

function register(ctx) {
  const { ipcMain, session, shell, getMainWindow, isMainWindowShown } = ctx;

  // Window & Shell
  ipcMain.handle('window:minimize', () => getMainWindow()?.minimize());
  ipcMain.handle('window:maximize', () => {
    if (!getMainWindow()) return;
    if (getMainWindow().isMaximized()) getMainWindow().unmaximize();
    else getMainWindow().maximize();
  });
  ipcMain.handle('window:isShown', () => isMainWindowShown());
  // A deck or a stage that fills the screen gives the window back as it found it: one the person had in full screen
  // already stays there. One entry per view that asked, since a stage can open over a deck: did it change the window?
  const entered = [];
  ipcMain.handle('window:setFullscreen', (_, enabled) => {
    const win = getMainWindow();
    if (!win) return false;
    const full = win.isFullScreen();
    if (enabled) {
      if (!full) entered.length = 0; // anything left was ended by the system's own button
      entered.push(!full);
      if (!full) win.setFullScreen(true);
    } else if (entered.pop() && full) win.setFullScreen(false);
    return win.isFullScreen();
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
  // Undo of "Add to Dictionary" (main/window.js).
  ipcMain.handle('window:forgetWord', (_, word) => typeof word === 'string' && word.length <= 100
    && Boolean(session?.defaultSession?.removeWordFromSpellCheckerDictionary(word)));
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
