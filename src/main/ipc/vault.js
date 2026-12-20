'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { createFileConfinement } = require('../fileConfinement');

function register(ctx) {
  const { ipcMain, dialog, shell, store, offlineVault, downloadManager, addonHost, getMainWindow, runVaultSyncAll } = ctx;
  const { isPathInsidePreviewCache } = createFileConfinement(ctx);
  // Only folders chosen via the native OS picker (or '' to reset) may become the custom vault root (I-3b).
  const approvedCustomDirs = new Set();

  // Course syncs run here, not in a page: the window is told how far each one is and can ask again (vault:status).
  offlineVault.onSyncProgress((job) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed?.()) win.webContents?.send('vault:progress', job);
  });

  // Offline Vault & Full-Text Course Material Search
  ipcMain.handle('vault:status', () => {
    return { success: true, ...offlineVault.getStatus() };
  });

  ipcMain.handle('vault:syncCourse', async (_, courseId, courseShortname = '', forceRefresh = true, courseFullname = '', providerId = '') => {
    try {
      const registry = addonHost?.fileSources;
      const cidStr = String(courseId ?? '').trim();
      const idxEntry = offlineVault.getStatus?.()?.courses?.[cidStr] || null;
      const inferredProvider = String(
        providerId
        || idxEntry?.providerId
        || (cidStr.includes(':') ? cidStr.split(':')[0] : '')
      ).trim();
      const source = inferredProvider
        ? registry?.get?.(inferredProvider)
        : registry?.list?.().map((s) => registry.get(s.id)).find((s) => s?.isAuthenticated?.()) || null;
      if (!source) return { success: false, message: 'No authenticated course-file source connected.' };
      const res = await offlineVault.syncCourse(source, courseId, courseShortname, {
        forceRefresh: Boolean(forceRefresh),
        downloadManager,
        politeDelayMs: 450,
        courseFullname: String(courseFullname || ''),
        providerId: source.id || inferredProvider,
      });
      if (getMainWindow() && !getMainWindow().isDestroyed?.() && getMainWindow().webContents) {
        getMainWindow().webContents.send('vault:updated', res);
      }
      return res;
    } catch (err) {
      return { success: false, message: err?.message || 'Offline sync failed.' };
    }
  });

  ipcMain.handle('vault:pickCustomDir', async () => {
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(getMainWindow(), {
        title: 'Choose Offline Course Storage Folder',
        properties: ['openDirectory', 'createDirectory'],
      });
      if (canceled || !filePaths?.length) return { success: true, canceled: true, dirPath: '' };
      const picked = path.resolve(filePaths[0]);
      approvedCustomDirs.add(picked);
      return { success: true, canceled: false, dirPath: picked };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to pick folder.' };
    }
  });

  ipcMain.handle('vault:setCustomDir', async (_, dirPath = '', opts = {}) => {
    try {
      const trimmed = String(dirPath || '').trim();
      const resolved = trimmed ? path.resolve(trimmed) : '';
      const currentCustom = String(store.loadConfig()?.offline_vault?.custom_dir || '').trim();
      if (resolved && !approvedCustomDirs.has(resolved) && resolved !== (currentCustom ? path.resolve(currentCustom) : '')) {
        return { success: false, message: 'Choose an offline storage folder using the folder picker first.' };
      }
      const migrate = opts?.migrate !== false;
      const status = offlineVault.setCustomDir(resolved, { migrate });
      store.saveConfig({ offline_vault: { custom_dir: resolved } });
      if (getMainWindow() && !getMainWindow().isDestroyed?.() && getMainWindow().webContents) {
        getMainWindow().webContents.send('vault:updated', { success: true, status });
      }
      return { success: true, status };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to update offline storage folder.' };
    }
  });

  ipcMain.handle('vault:openFolder', async (_, dirPath = '') => {
    try {
      const target = String(dirPath || '').trim() || offlineVault.getFilesDir();
      const resolved = path.resolve(target);
      const filesRoot = path.resolve(offlineVault.getFilesDir());
      const indexRoot = path.resolve(offlineVault.rootDir);
      const isAllowed =
        resolved === filesRoot ||
        resolved === indexRoot ||
        isPathInsidePreviewCache(resolved);
      if (!isAllowed) {
        return { success: false, message: 'Access denied: folder is outside PolyKit offline storage.' };
      }
      fs.mkdirSync(resolved, { recursive: true });
      const errMsg = await shell.openPath(resolved);
      if (errMsg) return { success: false, message: errMsg };
      return { success: true };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to open folder.' };
    }
  });

  ipcMain.handle('vault:syncAll', async (_, force = true) => {
    try {
      return await runVaultSyncAll({ minIntervalMs: force ? 0 : 20 * 60 * 1000, forceRefresh: true });
    } catch (err) {
      return { success: false, message: err?.message || 'Offline sync all failed.' };
    }
  });

  ipcMain.handle('vault:removeCourse', (_, courseId) => {
    try {
      return { success: true, ...offlineVault.removeCourse(courseId) };
    } catch (err) {
      return { success: false, message: err?.message || 'Failed to remove offline course.' };
    }
  });

  ipcMain.handle('vault:search', (_, query, opts = {}) => {
    try {
      return { success: true, hits: offlineVault.search(query, opts || {}) };
    } catch (err) {
      return { success: false, hits: [] };
    }
  });
}

module.exports = { register };
