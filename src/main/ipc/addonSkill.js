'use strict';

const { createAddonSkill } = require('../addonSkill');

// "Build Addons with AI" (src/main/addonSkill.js): install the addon skill for AI tools, or get a prompt for any AI.
function register({ ipcMain, app, store, ROOT_DIR }) {
  let skill = null;
  const get = () => {
    if (!skill) {
      // ROOT_DIR is the app root in both the source tree and app.asar (getAppPath can be src/main when launched
      // with a script path).
      let appPath = ROOT_DIR;
      if (!appPath) {
        try { appPath = app?.getAppPath?.(); } catch { /* tests */ }
      }
      let appVersion = '0.0.0';
      try { appVersion = app?.getVersion?.() || appVersion; } catch { /* tests */ }
      skill = createAddonSkill({ appPath, userDataDir: store.getUserDataDir(), appVersion });
    }
    return skill;
  };
  ipcMain.handle('addons:skillInstall', () => get().install());
  ipcMain.handle('addons:skillPrompt', () => get().prompt());
}

module.exports = { register };
