'use strict';

const fs = require('fs');
const path = require('path');
const { createFileConfinement } = require('../fileConfinement');

function register(ctx) {
  const { ipcMain, shell } = ctx;
  const { isPathInsidePreviewCache } = createFileConfinement(ctx);

  ipcMain.handle('files:openLocal', async (_, filePath) => {
    try {
      if (!isPathInsidePreviewCache(filePath)) {
        return { success: false, message: 'Access denied: file is outside PolyKit preview cache.' };
      }
      const resolved = path.resolve(String(filePath));
      if (!fs.existsSync(resolved)) {
        return { success: false, message: 'File does not exist.' };
      }
      const errMsg = await shell.openPath(resolved);
      if (errMsg) return { success: false, message: errMsg };
      return { success: true };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });

  ipcMain.handle('files:revealLocal', async (_, filePath) => {
    try {
      if (!isPathInsidePreviewCache(filePath)) {
        return { success: false, message: 'Access denied: file is outside PolyKit preview cache.' };
      }
      const resolved = path.resolve(String(filePath));
      if (!fs.existsSync(resolved)) {
        return { success: false, message: 'File does not exist.' };
      }
      shell.showItemInFolder(resolved);
      return { success: true };
    } catch (err) {
      return { success: false, message: err.message };
    }
  });
}

module.exports = { register };
