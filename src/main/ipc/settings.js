'use strict';

const fs = require('fs');
const os = require('os');
const { applyAutostart, getAutostartState } = require('../../services/osIntegration');

function register(ctx) {
  const { app, ipcMain, Tray, ROOT_DIR, store, offlineVault, moodleClient, addonHost, getMainWindow, syncEmbeddedMcpServer, applyNativeTheme, applyAutostartSetting, notifier, destroyWindowsTray, ensureWindowsTray, ensureTopbarManager, getSafeSettings, updates } = ctx;

  // Settings & Paths
  ipcMain.handle('settings:get', () => getSafeSettings());

  ipcMain.handle('settings:save', (_, incoming = {}) => {
    // Approved web origins, shortcuts, custom vault dirs, and MCP settings only change via their dedicated IPCs.
    const {
      dashboard: _dashboard,
      userShortcuts: _userShortcuts,
      offline_vault: _offlineVault,
      mcp: _mcp,
      addons: _addons, // addon settings only change through the addon's own code
      ...partial
    } = incoming || {};
    const saved = store.saveConfig(partial || {});

    if (partial && partial.theme !== undefined) {
      const theme = applyNativeTheme(saved.theme);
      if (getMainWindow() && getMainWindow().webContents && typeof getMainWindow().webContents.send === 'function') {
        getMainWindow().webContents.send('theme:changed', theme);
      }
    }

    if (partial && partial.moodle) {
      moodleClient.reloadConfig();
      moodleClient.clearCache();
    }

    if (partial && partial.autostart !== undefined) {
      applyAutostartSetting(Boolean(saved.autostart));
    }

    if (partial && partial.auto_update !== undefined) updates?.schedule?.();

    if (partial && partial.close_to_tray !== undefined && process.platform === 'win32') {
      if (saved.close_to_tray !== false) ensureWindowsTray();
      else destroyWindowsTray();
    }

    if (partial && partial.notifier) {
      moodleClient.reloadConfig();
      notifier.updateSettings(saved.notifier);
    }

    if (partial && partial.topbar) {
      const mgr = ensureTopbarManager();
      if (partial.topbar.enabled !== undefined && typeof mgr.setEnabled === 'function') {
        mgr.setEnabled(Boolean(saved.topbar.enabled));
      }
      if (typeof mgr.updateSummary === 'function') {
        mgr.updateSummary({ show_next_event: Boolean(saved.topbar.show_next_event) });
      }
    }

    return getSafeSettings();
  });

  ipcMain.handle('settings:getAutostart', () => {
    const cfg = store.loadConfig();
    const state = getAutostartState(Boolean(cfg.autostart), {
      app,
      platform: process.platform,
      execPath: process.execPath,
      isPackaged: Boolean(app && app.isPackaged),
      rootDir: ROOT_DIR,
      homedir: os.homedir(),
      fsModule: fs,
      isSmokeMode: process.env.POLYKIT_SMOKE_MODE === '1',
    });
    return {
      success: true,
      enabled: Boolean(cfg.autostart),
      osOpenAtLogin: Boolean(state.osOpenAtLogin),
      method: state.method || 'none',
    };
  });

  ipcMain.handle('settings:setAutostart', (_, enabled) => {
    const val = Boolean(enabled);
    const saved = store.saveConfig({ autostart: val });
    const applied = applyAutostart(Boolean(saved.autostart), {
      app,
      platform: process.platform,
      execPath: process.execPath,
      isPackaged: Boolean(app && app.isPackaged),
      rootDir: ROOT_DIR,
      homedir: os.homedir(),
      fsModule: fs,
      isSmokeMode: process.env.POLYKIT_SMOKE_MODE === '1',
    });
    return {
      success: true,
      enabled: Boolean(saved.autostart),
      osOpenAtLogin: Boolean(applied.osOpenAtLogin),
      method: applied.method || 'none',
    };
  });

  ipcMain.handle('settings:clearCredentials', async (_, target = 'all') => {
    const mode = String(target || 'all').toLowerCase();
    store.clearCredentials(mode);
    if (mode === 'all' || mode.startsWith('addon:')) await addonHost?.signedOut?.(mode);
    if (mode === 'all' || mode === 'moodle') {
      moodleClient.reloadConfig();
      moodleClient.clearCache();
    }
    if (mode === 'all') {
      await syncEmbeddedMcpServer({ regenerateToken: false });
    }
    return getSafeSettings();
  });

  ipcMain.handle('settings:getPaths', () => ({
    success: true,
    userDataDir: store.getUserDataDir(),
    configPath: store.getConfigPath(),
    notifiedPath: store.getNotifiedPath(),
    downloadsDir: store.getDefaultDownloadsDir(),
  }));
}

module.exports = { register };
