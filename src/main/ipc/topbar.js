'use strict';


function register(ctx) {
  const { ipcMain, store, ensureTopbarManager } = ctx;

  // Topbar
  ipcMain.handle('topbar:updateSummary', (_, summary = {}) => {
    const cfg = store.loadConfig();
    const mgr = ensureTopbarManager();
    if (typeof mgr.setEnabled === 'function') {
      mgr.setEnabled(cfg.topbar?.enabled !== false);
    }
    const merged = {
      show_next_event: cfg.topbar?.show_next_event !== false,
      ...(summary && typeof summary === 'object' ? summary : {}),
    };
    mgr.updateSummary(merged);
    return { success: true };
  });
}

module.exports = { register };
