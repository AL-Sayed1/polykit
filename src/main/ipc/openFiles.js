'use strict';

// The page's side of files opened from Explorer, Finder or a file manager (src/main/openFiles.js). The page
// asks what is waiting, then hands each id to the matching import; an addon is read here first so the page
// can name it in the question it asks before installing.
const fs = require('fs');
const { getOpenFiles } = require('../openFiles');
const { parsePackage } = require('../../services/addonPackage');

function register({ ipcMain, addonHost, app }) {
  const openFiles = getOpenFiles();
  const appVersion = () => {
    try {
      return app?.getVersion?.() || require('../../../package.json').version;
    } catch {
      return require('../../../package.json').version;
    }
  };

  ipcMain.handle('files:pending', () => ({ success: true, files: openFiles.pending() }));
  ipcMain.handle('files:dismiss', (_e, id) => ({ success: openFiles.dismiss(id) }));

  // What an opened .pkaddon is, without installing it. The file stays waiting for addons:installOpened.
  ipcMain.handle('files:describeAddon', (_e, id) => {
    try {
      const bytes = fs.readFileSync(openFiles.peek(id, 'addon'));
      const { manifest } = parsePackage(bytes, { appVersion: appVersion() });
      return {
        success: true,
        addon: { id: manifest.id, name: manifest.name, version: manifest.version, author: manifest.author || '', description: manifest.description || '' },
      };
    } catch (err) {
      return { success: false, message: err?.message || String(err) };
    }
  });

  ipcMain.handle('files:installAddon', (_e, id) => {
    try {
      const file = openFiles.take(id, 'addon');
      return addonHost.stage(fs.readFileSync(file));
    } catch (err) {
      return { success: false, message: err?.message || String(err) };
    }
  });
}

module.exports = { register };
