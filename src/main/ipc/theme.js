'use strict';


function register(ctx) {
  const { ipcMain, nativeTheme, store, getMainWindow, normalizeTheme, applyNativeTheme, preferences } = ctx;

  // Theme
  ipcMain.handle('theme:get', () => {
    const cfg = store.loadConfig();
    return normalizeTheme(cfg.theme);
  });

  ipcMain.handle('theme:set', (_, theme) => {
    const normalized = applyNativeTheme(theme);
    store.saveConfig({ theme: normalized });
    preferences?.changed();
    const useLight = normalized === 'light' || (normalized === 'system' && !nativeTheme?.shouldUseDarkColors);
    if (getMainWindow() && !getMainWindow().isDestroyed?.() && process.platform !== 'darwin' && typeof getMainWindow().setBackgroundColor === 'function') {
      getMainWindow().setBackgroundColor(useLight ? '#F6F2EB' : '#141210');
    }
    if (getMainWindow() && getMainWindow().webContents && typeof getMainWindow().webContents.send === 'function') {
      getMainWindow().webContents.send('theme:changed', normalized);
    }
    return normalized;
  });
}

module.exports = { register };
