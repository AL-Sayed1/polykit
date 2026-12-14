'use strict';

// Update checks (src/main/updates.js): status, a manual check, restart-to-update and the download page.
function register({ ipcMain, updates }) {
  if (!updates) return;
  ipcMain.handle('updates:status', () => updates.status());
  ipcMain.handle('updates:check', () => updates.check({ manual: true }));
  ipcMain.handle('updates:install', () => updates.install());
  ipcMain.handle('updates:open', () => updates.openDownload());
}

module.exports = { register };
