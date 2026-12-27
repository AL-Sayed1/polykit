'use strict';

const fs = require('fs/promises');
const path = require('path');

const TAPES_DIR = path.join(__dirname, '..', '..', '..', 'assets', 'tapes');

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

  // The recording on one of Kip's tapes, whole: he loops it in memory, which a media element cannot do without a gap.
  ipcMain.handle('companion:tape', (_, id) => {
    if (typeof id !== 'string' || !/^[a-z]+$/.test(id)) throw new Error('companion:tape needs the id of a tape');
    return fs.readFile(path.join(TAPES_DIR, `${id}.ogg`));
  });
}

module.exports = { register };
