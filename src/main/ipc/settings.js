'use strict';

const fs = require('fs');
const os = require('os');
const { applyAutostart, getAutostartState } = require('../../services/osIntegration');
const { APP_VERSION } = require('../../services/appVersion');

// What each "Restore defaults" button puts back. Sign-ins, addons, MCP access, folders and approved web widgets
// are never part of a reset.
const RESET_KEYS = {
  general: ['autostart', 'close_to_tray', 'auto_update', 'pdf_credit', 'topbar', 'start_view', 'start_hidden'],
  appearance: ['theme'],
  notifications: ['notifier'],
  study: ['study'],
};
RESET_KEYS.all = [...Object.values(RESET_KEYS).flat(), 'pomodoro', 'userShortcuts'];

function resetPartial(scope, defaults) {
  if (!Object.prototype.hasOwnProperty.call(RESET_KEYS, scope)) return null;
  return Object.fromEntries(RESET_KEYS[scope].map((key) => [key, structuredClone(defaults[key])]));
}

function register(ctx) {
  const { app, ipcMain, Tray, ROOT_DIR, store, offlineVault, addonHost, getMainWindow, syncEmbeddedMcpServer, shortcutService, shell, restartApp, applyNativeTheme, applyAutostartSetting, notifier, destroyWindowsTray, ensureWindowsTray, ensureTopbarManager, getSafeSettings, updates, preferences } = ctx;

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
    apply(partial);
    preferences?.changed();
    return getSafeSettings();
  });

  // Choices an addon brought (main/preferences.js): the open page shows them at once.
  preferences?.saveWith((partial) => {
    apply(partial);
    const win = getMainWindow();
    if (win && !win.isDestroyed?.()) win.webContents.send('settings:changed', getSafeSettings());
  });
  ipcMain.handle('preferences:page', (_, said) => preferences?.fromPage(said) || {});

  // Saves and then tells whatever is already running about it.
  function apply(partial) {
    const saved = store.saveConfig(partial || {});

    if (partial && partial.theme !== undefined) {
      const theme = applyNativeTheme(saved.theme);
      if (getMainWindow() && getMainWindow().webContents && typeof getMainWindow().webContents.send === 'function') {
        getMainWindow().webContents.send('theme:changed', theme);
      }
    }

    if (partial && partial.autostart !== undefined) {
      applyAutostartSetting(Boolean(saved.autostart));
    }

    if (partial && partial.auto_update !== undefined) updates?.schedule?.();

    if (partial && partial.close_to_tray !== undefined && process.platform === 'win32') {
      if (saved.close_to_tray !== false) ensureWindowsTray();
      else destroyWindowsTray();
    }
    if (partial && partial.close_to_tray !== undefined && process.platform === 'darwin') ensureTopbarManager().refreshMenu(); // its quit items

    if (partial && partial.notifier) {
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
  }

  ipcMain.handle('settings:reset', (_, scope) => {
    const partial = resetPartial(String(scope || ''), store.getDefaultConfig());
    if (!partial) return { success: false, message: 'Unknown reset.' };
    const { userShortcuts, ...rest } = partial;
    apply(rest);
    if (userShortcuts) shortcutService?.reset?.({});
    preferences?.changed();
    return getSafeSettings();
  });

  ipcMain.handle('app:about', () => ({ success: true, version: app?.getVersion?.() || APP_VERSION }));

  ipcMain.handle('app:showDataFolder', async () => {
    const error = await shell.openPath(store.getUserDataDir());
    return error ? { success: false, message: error } : { success: true };
  });

  ipcMain.handle('app:restart', (_, options = {}) => {
    restartApp?.({ addonsOff: options?.addonsOff === true });
    return { success: true };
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
      enabled: Boolean(state.enabled), // off when the person turned it off in Windows itself
      osOpenAtLogin: Boolean(state.osOpenAtLogin),
      method: state.method || 'none',
    };
  });

  // The Store build's start-up entry can only be switched in Windows Settings.
  ipcMain.handle('settings:openStartupApps', async () => {
    await shell.openExternal('ms-settings:startupapps');
    return { success: true };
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

module.exports = { register, resetPartial };
