'use strict';

// The page's side of files opened from Explorer, Finder or a file manager (src/main/openFiles.js). The page
// asks what is waiting, then hands each id to the matching import; an addon is read here first so the page
// can name it in the question it asks before installing.
const fs = require('fs');
const { getOpenFiles } = require('../openFiles');
const { parsePackage } = require('../../services/addonPackage');
const { describeAddon } = require('../../services/addonSummary');

function register({ ipcMain, addonStore, app }) {
  const openFiles = getOpenFiles();
  const appVersion = () => {
    try {
      return app?.getVersion?.() || require('../../../package.json').version;
    } catch {
      return require('../../../package.json').version;
    }
  };

  // The bytes the install sheet described: those are what gets installed, whatever happens to the file since.
  const reviewed = new Map();

  ipcMain.handle('files:pending', () => ({ success: true, files: openFiles.pending() }));
  ipcMain.handle('files:dismiss', (_e, id) => {
    reviewed.delete(id);
    return { success: openFiles.dismiss(id) };
  });

  // What an opened .pkaddon is, without installing it. The file stays waiting for addons:installOpened.
  ipcMain.handle('files:describeAddon', (_e, id) => {
    try {
      const bytes = fs.readFileSync(openFiles.peek(id, 'addon'));
      const addon = describeAddon(parsePackage(bytes, { appVersion: appVersion(), platform: process.platform }));
      reviewed.set(id, bytes);
      return { success: true, addon };
    } catch (err) {
      return { success: false, message: err?.message || String(err) };
    }
  });

  ipcMain.handle('files:installAddon', (_e, id) => {
    try {
      const file = openFiles.take(id, 'addon');
      const bytes = reviewed.get(id) || fs.readFileSync(file);
      reviewed.delete(id);
      return addonStore.installFile(bytes);
    } catch (err) {
      return { success: false, message: err?.message || String(err) };
    }
  });
}

module.exports = { register };
