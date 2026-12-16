'use strict';

// The page's side of polykit:// links (src/main/deepLinks.js).
function register(ctx) {
  const { ipcMain, deepLinks } = ctx;
  ipcMain.handle('links:ready', () => ({ success: true, links: deepLinks ? deepLinks.ready() : [] }));
  ipcMain.handle('links:answer', (_e, token, ok, always) => ({
    success: Boolean(deepLinks?.answer(String(token || ''), ok === true, always === true)),
  }));
}

module.exports = { register };
