'use strict';

// Export and import of the user's data. Files are only ever chosen in native dialogs: the window never names a path.
const path = require('path');
const backups = require('../../services/backupService');
const { resolveSafeStorage } = require('../../services/configStore');

const FILTERS = [{ name: 'PolyKit backup', extensions: ['pkbackup'] }];
const password = (value) => (typeof value === 'string' && value.length <= 200 ? value : '');

function register(ctx) {
  const { ipcMain, app, dialog, store, getMainWindow, restartApp, log } = ctx;
  let chosen = ''; // the backup picked for import
  const dataDir = () => store.getUserDataDir();
  const fail = (err) => {
    log?.error?.('backup', err?.message || String(err));
    return { success: false, message: err?.message || String(err) };
  };

  ipcMain.handle('backup:export', async (_, options = {}) => {
    try {
      const secret = password(options?.password);
      if (options?.password && secret.length < backups.MIN_PASSWORD) {
        return { success: false, message: `Use a password of at least ${backups.MIN_PASSWORD} characters.` };
      }
      const day = new Date().toISOString().slice(0, 10);
      const { canceled, filePath } = await dialog.showSaveDialog(getMainWindow(), {
        title: 'Export PolyKit Data',
        defaultPath: path.join(store.getDefaultDownloadsDir(), `PolyKit ${day}.pkbackup`),
        filters: FILTERS,
      });
      if (canceled || !filePath) return { success: false, canceled: true };
      const result = await backups.exportBackup({
        dataDir: dataDir(),
        file: filePath,
        password: secret,
        appVersion: app?.getVersion?.() || '',
        safeStorage: resolveSafeStorage(),
      });
      return { success: true, logins: result.logins, fileName: path.basename(filePath) };
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('backup:pick', async () => {
    try {
      const { canceled, filePaths } = await dialog.showOpenDialog(getMainWindow(), {
        title: 'Import PolyKit Data',
        properties: ['openFile'],
        filters: FILTERS,
      });
      if (canceled || !filePaths?.[0]) return { success: false, canceled: true };
      const { header } = backups.readHeader(filePaths[0]);
      chosen = filePaths[0];
      return { success: true, encrypted: Boolean(header.encrypted), fileName: path.basename(chosen) };
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('backup:inspect', async (_, options = {}) => {
    if (!chosen) return { success: false, message: 'Choose a backup first.' };
    try {
      return { success: true, ...(await backups.stageImport({ dataDir: dataDir(), file: chosen, password: password(options?.password) })) };
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('backup:apply', () => {
    try {
      backups.confirmImport({ dataDir: dataDir(), safeStorage: resolveSafeStorage() });
      chosen = '';
      restartApp?.();
      return { success: true };
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('backup:discard', () => {
    chosen = '';
    backups.discardImport({ dataDir: dataDir() });
    return { success: true };
  });
}

module.exports = { register };
