'use strict';

function register(ctx) {
  const { ipcMain, companionStore } = ctx;
  const envelope = (fn) => {
    try {
      const { state, exists } = fn();
      return { success: true, state, exists };
    } catch (err) {
      return { success: false, message: err.message };
    }
  };

  ipcMain.handle('companion:get', () => envelope(() => companionStore.get()));

  ipcMain.handle('companion:save', (_, patch, opts) => envelope(() => {
    if (!patch || typeof patch !== 'object') throw new Error('companion:save needs an object');
    return companionStore.save(patch, { migrate: Boolean(opts?.migrate) });
  }));
}

module.exports = { register };
