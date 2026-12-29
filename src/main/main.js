const path = require('path');
const { APP_VERSION } = require('../services/appVersion');
const contentContext = require('../services/content/context');
const {
  app,
  BrowserWindow,
  ipcMain,
  Notification,
  dialog: electronDialog,
  shell,
  Tray,
  Menu,
  nativeImage,
  nativeTheme,
  session,
  protocol,
  screen,
  desktopCapturer,
  clipboard,
  globalShortcut,
  net,
  autoUpdater,
  systemPreferences,
} = require('electron');

// Quitting on a Mac leaves PolyKit in the background; that copy waits here until the app has ended.
const background = require('./background').createBackground({ app, BrowserWindow, systemPreferences });
background.begin();

const { isStoreBuild, prepareStoreData, snapshotAfterStoreUpdate } = require('./storeBuild');
if (isStoreBuild() && !process.env.POLYKIT_DATA_DIR) {
  try {
    process.env.POLYKIT_DATA_DIR = prepareStoreData().dir;
  } catch (err) {
    electronDialog.showErrorBox('PolyKit could not copy your notes', `Your notes and decks from the other PolyKit on this computer are safe, but could not be copied.\n\nIf that PolyKit is open, right-click its icon by the clock and choose Quit. Then open this one again.\n\n${err?.message || err}`);
    app.exit(1);
    return;
  }
}

if (process.env.POLYKIT_DATA_DIR && app && typeof app.setPath === 'function') {
  try {
    app.setPath('userData', process.env.POLYKIT_DATA_DIR);
  } catch {
    // ignore userData path override errors in restricted environments
  }
}

const shouldEnforceSingleInstance =
  Boolean(app && typeof app.requestSingleInstanceLock === 'function') &&
  process.env.POLYKIT_SMOKE_MODE !== '1';
const gotSingleInstanceLock = shouldEnforceSingleInstance ? app.requestSingleInstanceLock() : true;
const { ADDONS_OFF_FLAG, QUIT_FLAG, relaunchArgs, shouldStartHidden } = require('./startup');
if (!gotSingleInstanceLock || process.argv.includes(QUIT_FLAG)) {
  if (app && typeof app.quit === 'function') app.quit();
  module.exports = { gotSingleInstanceLock: false };
  return;
}

// PolyKit files opened from Explorer, Finder or a file manager (see openFiles.js). macOS can send them
// before the app is ready, so this listens from the start; Windows and Linux name them on the command line.
const openFiles = require('./openFiles').getOpenFiles();
if (app && typeof app.on === 'function') {
  app.on('open-file', (event, file) => {
    event?.preventDefault?.();
    if (background.active) return background.comeBack([file]);
    openFiles.add(file);
  });
}
openFiles.addAll(require('./openFiles').filesFromArgv(process.argv));
// polykit:// links (main/deepLinks.js). macOS sends them as open-url, which can come before the app is ready.
const { createDeepLinks, linksFromArgv } = require('./deepLinks');
let linksAtStart = linksFromArgv(process.argv);
let deepLinks = null;
if (app && typeof app.on === 'function') {
  app.on('open-url', (event, url) => {
    event?.preventDefault?.();
    if (background.active) background.comeBack([url]);
    else if (deepLinks) deepLinks.add(url);
    else linksAtStart.push(url);
  });
}

const { DeadlineNotifier } = require('../services/notifier');
const { createTopbarManager } = require('./topbar');
const { createGlobalShortcutManager } = require('./globalShortcuts');
const { createShortcutService } = require('./shortcutService');
const { createShortcutRouter } = require('./shortcutRouter');
const { registerAllIpc } = require('./ipc');
const { installNavigationGuards, installRendererDiagnostics, installCrashRecovery, installEditMenu } = require('./window');
const { watchShown } = require('./windowShown');
const { pathToFileURL } = require('url');
const { APP_ID } = require('../services/osIntegration');
const { createMainContext } = require('./context');
const { applyPendingImport } = require('../services/backupService');
const { getUserDataDir } = require('../services/configStore');
const { createSharedData } = require('./sharedData');
const { createAddonHost } = require('./addonHost');
const { createAddonStore, fetchFromFolder } = require('./addonStore');
// "Restart with addons off": set before anything reads it, so addons stay off everywhere in this run.
if (process.argv.includes(ADDONS_OFF_FLAG)) process.env.POLYKIT_ADDONS = 'off';
const { createEmbeddedMcp, buildMcpRemoteJson, buildUnifiedAgentPrompt, getIdeConfigPaths } = require('./mcpEmbedded');
const { createNotifications } = require('./notifications');
const { createTray, shouldMinimizeToTrayOnClose, endsWithLastWindow } = require('./tray');
const { createAppSettings, normalizeTheme, redactSecret } = require('./appSettings');
const { createVaultSync } = require('./vaultSync');
const { installFrameGuards } = require('./frameGuards');
const { createEmbedChecker } = require('../services/embedCheck');
const { handleWidgetProtocol } = require('./widgetProtocol');
const { registerAppSchemes, handleAssetProtocol } = require('./assetProtocol');
const { createFileConfinement } = require('./fileConfinement');
const { createDashboardWatch } = require('./dashboardWatch');
const { createMcpActivityWatch } = require('./mcpActivityWatch');
const { createAddonContent } = require('./addonContent');
const { createPreferences } = require('./preferences');
const { createNotify } = require('./ipc/notebook/common');
const { createKipPet } = require('./kipPet');
const { createKipPanel } = require('./kipPanel');
const { createColorPicker } = require('./colorPicker');
const { createFileDialogs } = require('./fileDialogs');
const { createMacPanel } = require('./macPanel');
const { createUpdateManager } = require('./updates');

registerAppSchemes(protocol);

// Service singletons and the main-window reference live in context.js; lifecycle helpers live in sibling modules.
// An import confirmed before the restart is put in place before any store opens the data.
if (gotSingleInstanceLock) {
  try {
    applyPendingImport({ dataDir: getUserDataDir() });
  } catch (err) {
    console.error('[backup] import could not be applied:', err?.message || err);
  }
}
const ctx = createMainContext({ app });
const {
  ROOT_DIR,
  store,
  todoStore,
  studyDeckStore,
  offlineVault,
  downloadManager,
  log,
  getMainWindow,
  setMainWindow,
} = ctx;

const notifyNotebookChanged = createNotify({ getMainWindow });
const notifyDashboardChanged = (payload) => {
  const win = getMainWindow();
  if (win && !win.isDestroyed?.() && win.webContents) win.webContents.send('dashboard:changed', payload);
};
const dashboardWatch = createDashboardWatch({ dataDir: store.getUserDataDir(), notify: notifyDashboardChanged, log });
// Desktop Kip tells the user what an MCP tool just did (from the embedded server or a stdio process).
const mcpActivityWatch = createMcpActivityWatch({
  dataDir: store.getUserDataDir(),
  log,
  onActivity: ({ text, open, opens, refs, more }) => {
    const win = getMainWindow();
    // A stdio process has no other way to say the decks or a note changed.
    if (opens.includes('study') && win && !win.isDestroyed?.()) win.webContents?.send('study:changed', { action: 'mcp' });
    for (const id of refs) notifyNotebookChanged({ kind: 'content', id });
    if (win && !win.isDestroyed?.()) win.webContents?.send('mcp:activity'); // the AI Integration feed rereads
    if (!win?.isFocused?.()) return; // Kip does not speak up while PolyKit is not in front
    kipPet.say(more ? `${text} Plus ${more} more change${more === 1 ? '' : 's'}.` : text, open ? { kind: open } : null, { title: 'PolyKit' });
  },
});

let topbarManager = null;
let isQuitting = false;
let ipcRegistered = false;

const sharedData = createSharedData({ store });
let alertNotifier = null; // the DeadlineNotifier below, once it exists

// The person's own choices, for addons that carry them to another computer.
const preferences = createPreferences({
  dataDir: store.getUserDataDir(),
  store,
  shortcuts: { saved: () => shortcutService.saved(), bring: (changes) => shortcutService.bring(changes) },
  sendToPage: (values) => withMainContents((contents) => contents.send('preferences:take', values)),
  log,
});

// Content API and beforeSave checks for addons, and the watcher that reports changes made by any process.
const addonContent = createAddonContent({
  dataDir: store.getUserDataDir(),
  stores: { study: () => studyDeckStore, tasks: () => todoStore, notebook: () => ctx.notebookStore, cardSync: () => ctx.notebookCardSync, today: () => ({ layout: ctx.dashboardLayoutStore, notes: ctx.dashboardNoteStore, widgets: ctx.dashboardWidgetStore }), timetable: () => sharedData, companion: () => ctx.companionStore },
  getMainWindow,
  getWindows: () => BrowserWindow?.getAllWindows?.() || [],
  preferences,
  appVersion: app?.getVersion?.() || APP_VERSION,
  log,
  onNotice: (id, message) => addonHost.addNotice(id, message),
});
ctx.addonContent = addonContent;

const dialog = createFileDialogs(electronDialog);

// Addons: unpack staged installs and removals before anything else reads them (src/main/addonHost.js).
const addonHost = createAddonHost({
  store,
  appVersion: app?.getVersion?.() || APP_VERSION,
  electron: { app, BrowserWindow, session, shell, Notification, dialog },
  downloadManager,
  offlineVault,
  toAssetUrl: (filePath) => createFileConfinement({ app, offlineVault, downloadManager, notebookStore: ctx.notebookStore }).toAssetUrl(filePath),
  todoStore,
  studyDeckStore,
  sharedData,
  content: addonContent,
  // Every addon alert goes through the notifier so the master Desktop Alerts switch and per-category toggles always apply.
  notify: (title, body, opts = {}) => Boolean(alertNotifier?.sendFromAddon({ ...opts, title, body })),
  getNotifier: () => alertNotifier,
  getMainWindow,
  isClosedToTray: () => Boolean(mainShown?.closed()),
  onMenuChanged: () => topbarManager?.refreshMenu?.(),
  relaunch: () => restartApp(),
  log,
});
addonHost.applyPending();
let addonsStarting = true; // a link for an addon waits until it has had the chance to start
let windowStarted = false; // a link may only open the window after start-up has made the first one
deepLinks = createDeepLinks({ dataDir: store.getUserDataDir(), handlerFor: (id) => addonHost.linkHandler(id), starting: () => addonsStarting, log });
for (const url of linksAtStart) deepLinks.add(url);
linksAtStart = [];
/** Ends PolyKit for good, also where quitting leaves it in the background. */
function quitFully() {
  isQuitting = true;
  background.endOnQuit();
  app.quit();
}

function restartApp({ addonsOff = false } = {}) {
  isQuitting = true;
  background.endOnQuit();
  const args = relaunchArgs(process.argv, { addonsOff });
  if (background.available) background.openAfterQuit(args);
  else app.relaunch({ args });
  app.quit();
}
let stopAddonDevWatch = () => {};
addonHost.loadAll();
// Tests answer the store from a folder; an installed PolyKit always asks the internet.
const storeFolder = !app?.isPackaged && process.env.POLYKIT_ADDON_LISTS;
const addonStore = createAddonStore({
  addonHost,
  appVersion: app?.getVersion?.() || APP_VERSION,
  ...(storeFolder ? { fetchImpl: fetchFromFolder(storeFolder) } : {}),
  onChange: () => {
    const win = getMainWindow();
    if (win && !win.isDestroyed?.()) win.webContents.send('addonStore:changed');
  },
  openLink: (link) => deepLinks.add(link),
  log,
});

// Update checks against this app's GitHub releases (src/main/updates.js).
const updates = createUpdateManager({
  app,
  shell,
  store,
  log,
  notify: (title, body) => showNativeNotification?.(title, body),
  getMainWindow,
  autoUpdater,
  quitForUpdate: ({ relaunch, execPath, install } = {}) => {
    isQuitting = true;
    background.endOnQuit();
    if (install) return install(); // Electron's updater on macOS closes the windows and quits itself
    if (relaunch) app.relaunch({ ...(execPath ? { execPath } : {}), args: relaunchArgs(process.argv) });
    app.quit();
  },
});
addonHost.setUpdates?.(updates);

const mcp = createEmbeddedMcp({
  app,
  rootDir: ROOT_DIR,
  store,
  offlineVault,
  downloadManager,
  studyDeckStore,
  readSharedSnapshot: sharedData.readSnapshot,
  addonMcpModules: () => addonHost.mcpModules(),
  contentGateway: addonContent.gateway,
  // Embedded MCP shares the desktop StudyDeckStore; tell the renderer when an MCP tool changed it.
  onStudyChanged: (payload) => {
    const win = getMainWindow();
    if (win && !win.isDestroyed?.() && win.webContents) win.webContents.send('study:changed', payload);
  },
  dashboardWidgetStore: ctx.dashboardWidgetStore,
  onDashboardChanged: notifyDashboardChanged,
  notebookStore: ctx.notebookStore,
  notebookCardSync: ctx.notebookCardSync,
  onNotebookChanged: notifyNotebookChanged,
});
const { mcpRuntime, stopEmbeddedMcpServer, syncEmbeddedMcpServer, resolveMcpScriptPath } = mcp;

const { showNativeNotification, showNativeNotificationAsync } = createNotifications({
  Notification,
  nativeImage,
  rootDir: ROOT_DIR,
  focusMainWindow: () => focusMainWindow(),
  openLink: (url) => deepLinks.add(url), // brings the window forward at what it names
});

const { applyNativeTheme, applyAutostartSetting, getSafeSettings } = createAppSettings({
  app,
  nativeTheme,
  store,
  rootDir: ROOT_DIR,
  readSharedSnapshot: sharedData.readSnapshot,
});

const { runVaultSyncAll, startAutoSync: startVaultAutoSync, stopAutoSync: stopVaultAutoSync } = createVaultSync({
  getFileSources: () => addonHost.fileSources,
  offlineVault,
  downloadManager,
  getMainWindow,
});

const notifier = new DeadlineNotifier(null, {
  statePath: store.getNotifiedPath(),
  notifyFn: showNativeNotification,
  todoStore,
  getSharedSnapshot: sharedData.readAlertSnapshot,
  config: { notifier: store.loadConfig().notifier },
  saveConfig: ({ notifier: alerts }) => store.saveConfig({ notifier: alerts }),
});
alertNotifier = notifier;

/** `place`: the polykit:// link to what the page shows, for when the window that comes forward is a new one. */
function focusMainWindow(place = '') {
  if (background.active) return background.comeBack(linksFromArgv([place]));
  let win = getMainWindow();
  if (!win || win.isDestroyed?.()) {
    createWindow();
    win = getMainWindow();
  }
  if (win) {
    if (typeof win.isMinimized === 'function' && win.isMinimized()) {
      win.restore();
    }
    if (typeof win.setSkipTaskbar === 'function') {
      win.setSkipTaskbar(false);
    }
    if (typeof win.show === 'function') win.show();
    if (typeof win.moveTop === 'function') win.moveTop();
    if (typeof win.focus === 'function') win.focus();
  }
}

// Desktop Kip (B6): his own always-on-top window; the main renderer stays the source of truth.
const macPanel = createMacPanel({ log });
const colorPicker = createColorPicker({
  macPanel,
  BrowserWindow,
  screen,
  desktopCapturer,
  clipboard,
  globalShortcut,
  rootDir: ROOT_DIR,
  preloadPath: path.join(__dirname, 'preload.js'),
  installNavigationGuards,
  shell,
  log,
});
// Desktop Kip's panel (Spotlight, quick task and note, Pomodoro setup, capture) beside him on the desktop.
const kipPanel = createKipPanel({
  macPanel,
  BrowserWindow,
  screen,
  getMainWindow,
  focusMainWindow: (place) => focusMainWindow(place),
  getKip: () => kipPet.getState(),
  onMode: (mode) => kipPet.setPanel(mode),
  // The panel knows only light and dark, so "system" is resolved here.
  getTheme: () => {
    const theme = store.loadConfig().theme;
    if (theme !== 'system') return theme;
    return nativeTheme?.shouldUseDarkColors === false ? 'light' : 'dark';
  },
  rootDir: ROOT_DIR,
  preloadPath: path.join(__dirname, 'preload.js'),
  installNavigationGuards,
  shell,
  log,
});
const kipPet = createKipPet({
  macPanel,
  panel: kipPanel,
  pickColor: () => colorPicker.start(),
  onPoppedChange: () => {
    refreshWindowsTray?.();
    topbarManager?.refreshMenu?.();
  },
  BrowserWindow,
  screen,
  getMainWindow,
  focusMainWindow: () => focusMainWindow(),
  companionStore: ctx.companionStore,
  rootDir: ROOT_DIR,
  preloadPath: path.join(__dirname, 'preload.js'),
  installNavigationGuards,
  shell,
  log,
});

// A window that was just recreated is not listening until it has loaded.
function withMainContents(deliver) {
  if (background.isReopening()) return void deliver({ send: background.tell });
  const contents = getMainWindow()?.webContents;
  if (typeof contents?.send !== 'function') return;
  if (contents.isLoading?.()) contents.once('did-finish-load', () => setTimeout(() => deliver(contents), 800));
  else deliver(contents);
}

// An action chosen from a global key or the macOS menu.
const runShortcut = createShortcutRouter({
  kipPet,
  kipPanel,
  getMainWindow,
  focusMainWindow: () => focusMainWindow(),
  withMainContents,
});

function handleTopbarAction(action, payload) {
  if (action === 'runShortcut') {
    runShortcut(payload);
    return;
  }
  if (action === 'kipMenu') {
    kipPet.openMenu();
    return;
  }
  if (action === 'tuckKip') {
    kipPet.tuck();
    return;
  }
  if (action === 'toggleKip') {
    kipPet.toggle();
    return;
  }
  if (action === 'toggleGlobalShortcutsPaused') {
    shortcutService.setGlobalPaused(!shortcutService.state().globalPaused);
    return;
  }
  if (action === 'quit') {
    isQuitting = true;
    background.endOnQuit();
    return;
  }
  if (action === 'openApp') {
    focusMainWindow();
    return;
  }
  if (action === 'navigate') {
    focusMainWindow();
    withMainContents((wc) => wc.send('topbar:navigate', payload));
    return;
  }
  if (action === 'refreshPortals') {
    focusMainWindow();
    withMainContents((wc) => wc.send('topbar:refresh'));
    return;
  }
  if (action === 'openPomodoro') {
    focusMainWindow();
    withMainContents((wc) => wc.send('topbar:pomodoro'));
    return;
  }
  if (action === 'checkUpdates') {
    focusMainWindow();
    withMainContents((wc) => wc.send('topbar:navigate', 'settings'));
    if (background.isReopening()) background.tell('updates:check');
    else updates.check({ manual: true });
    return;
  }
  if (action === 'openExternalLink') {
    if (typeof payload === 'string' && /^https:\/\//i.test(payload)) shell.openExternal(payload);
  }
}

const { ensureWindowsTray, refreshWindowsTray, destroyWindowsTray } = createTray({
  app,
  Tray,
  Menu,
  nativeImage,
  rootDir: ROOT_DIR,
  focusMainWindow: () => focusMainWindow(),
  handleTopbarAction: (action, payload) => handleTopbarAction(action, payload),
  markQuitting: () => {
    isQuitting = true;
  },
  isKipOut: () => kipPet.getState().popped,
  isGlobalShortcutsPaused: () => Boolean(shortcutService?.state?.().globalPaused),
  getBindings: () => shortcutService?.bindings?.(),
  getAddonMenuItems: () => addonHost.menuItems(),
});

const shortcutService = createShortcutService({
  store,
  manager: createGlobalShortcutManager({ globalShortcut, run: (id) => runShortcut(id), log }),
  onChange: (state) => {
    topbarManager?.refreshMenu?.();
    refreshWindowsTray?.();
    withMainContents((contents) => contents.send('shortcuts:changed', state));
    preferences.changed();
  },
  onRecording: (on) => topbarManager?.setRecording?.(on),
});

function ensureTopbarManager() {
  if (topbarManager) return topbarManager;
  const cfg = store.loadConfig();
  const iconPath = path.join(ROOT_DIR, 'assets', 'trayTemplate.png');
  topbarManager = createTopbarManager({
    app,
    Tray,
    Menu,
    nativeImage,
    iconPath,
    enabled: cfg.topbar?.enabled !== false,
    onAction: handleTopbarAction,
    getBindings: () => shortcutService.bindings(),
    isKipOut: () => kipPet.getState().popped,
    isGlobalShortcutsPaused: () => Boolean(shortcutService?.state?.().globalPaused),
    getAddonMenuItems: () => addonHost.menuItems(),
    inBackground: () => background.active,
    staysAfterQuit: () => background.staysAfterQuit(store.loadConfig()),
  });
  return topbarManager;
}

let mainShown = null; // watchShown of the window there is now

function createWindow({ hidden = false } = {}) {
  const isMac = process.platform === 'darwin';
  const cfg = store.loadConfig();
  const theme = applyNativeTheme(cfg.theme);

  setMainWindow(new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 780,
    minHeight: 620,
    title: 'PolyKit',
    ...(hidden ? { show: false } : {}),
    ...(process.platform === 'linux' ? { icon: path.join(ROOT_DIR, 'assets', 'icon.png') } : {}),
    backgroundColor: isMac
      ? '#00000000'
      : theme === 'light' || (theme === 'system' && !nativeTheme?.shouldUseDarkColors)
      ? '#F6F2EB'
      : '#141210',
    ...(isMac
      ? {
          titleBarStyle: 'hiddenInset',
          trafficLightPosition: { x: 16, y: 18 },
          vibrancy: 'under-window',
          visualEffectState: 'followWindow',
        }
      : {
          frame: false,
        }),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  }));

  const shownWatch = watchShown(getMainWindow(), {
    hidden,
    appHidden: () => isMac && Boolean(app.isHidden?.()),
    onChange: (shown) => withMainContents((contents) => contents.send('window:shownChanged', shown)),
    onClosed: () => {
      withMainContents((contents) => contents.send('window:closedToTray'));
      addonHost.loadDataWhenClosed();
    },
  });
  mainShown = shownWatch;

  const appIndexPath = path.join(__dirname, '..', 'renderer', 'index.html');
  installNavigationGuards(getMainWindow(), { appIndexUrl: pathToFileURL(appIndexPath).href, shell, log });
  installRendererDiagnostics(getMainWindow(), { log });
  installCrashRecovery(getMainWindow(), { log });
  installEditMenu(getMainWindow(), { Menu, session: session?.defaultSession });
  const mainContents = getMainWindow().webContents;
  mainContents.setWebRTCIPHandlingPolicy?.('disable_non_proxied_udp'); // PolyKit uses no WebRTC
  installFrameGuards({
    webContents: mainContents,
    session: session?.defaultSession,
    getWebContentsId: () => mainContents.id,
    getApprovedOrigins: () => store.loadConfig().dashboard?.iframe_origins || [],
    onFrameRefused: (url) => {
      if (!mainContents.isDestroyed?.()) mainContents.send('dashboard:frameRefused', { url });
    },
    log,
  });
  getMainWindow().loadFile(appIndexPath);

  // Windows signs out or shuts down, or an installer needs PolyKit closed (Restart Manager): never a reason to wait in the tray.
  getMainWindow().on('session-end', () => quitFully());
  getMainWindow().on('enter-full-screen', () => {
    getMainWindow()?.webContents?.send('window:fullscreenChanged', true);
  });
  getMainWindow().on('leave-full-screen', () => {
    getMainWindow()?.webContents?.send('window:fullscreenChanged', false);
  });
  getMainWindow().webContents.on('zoom-changed', (_, direction) => {
    const cur = getMainWindow()?.webContents?.getZoomFactor?.() ?? 1;
    const delta = direction === 'in' ? 0.1 : -0.1;
    const next = Math.round(Math.max(0.7, Math.min(1.5, cur + delta)) * 100) / 100;
    getMainWindow()?.webContents?.setZoomFactor(next);
    getMainWindow()?.webContents?.send('window:zoomChanged', next);
  });

  getMainWindow().on('close', (e) => {
    if (isQuitting || process.env.POLYKIT_SMOKE_MODE === '1') return;
    const cfg = store.loadConfig();
    if (shouldMinimizeToTrayOnClose(cfg, process.platform)) {
      e?.preventDefault?.();
      ensureWindowsTray();
      const win = getMainWindow();
      let hideAfterFullScreen = false;
      try {
        if (win?.isFullScreen?.()) {
          // macOS leaves a black Space behind if the window is hidden before the full-screen exit finishes.
          hideAfterFullScreen = process.platform === 'darwin';
          if (hideAfterFullScreen) win.once('leave-full-screen', () => shownWatch.hide());
          win.setFullScreen(false);
        }
      } catch {}
      if (!isQuitting && !hideAfterFullScreen) shownWatch.hide();
      if (process.platform === 'win32' && !cfg.told_background) {
        store.saveConfig({ told_background: true }); // said once
        showNativeNotification('PolyKit is still running', 'Click its icon by the clock to open it, or right-click it to quit.');
      }
      if (cfg.mcp?.enabled !== false && !mcpRuntime.running && !mcp.isSyncInFlight()) {
        syncEmbeddedMcpServer().catch(() => {});
      }
      if (cfg.notifier?.enabled !== false && !notifier.timer && !notifier._initTimer && process.env.POLYKIT_SMOKE_MODE !== '1') {
        notifier.start();
      }
    }
  });

  getMainWindow().webContents?.on?.('did-start-navigation', (_e, _url, isInPlace, isMainFrame) => {
    if (isMainFrame && !isInPlace) deepLinks?.pageGone();
  });
  getMainWindow().on('closed', () => {
    deepLinks?.pageGone();
    setMainWindow(null);
    mainShown = null;
    kipPet.mainClosed(); // Kip keeps his saved spot and returns on the next launch
  });

  return getMainWindow();
}

// ============================================================================
// IPC Handlers
// ============================================================================
function registerIpc() {
  if (ipcRegistered) return;
  ipcRegistered = true;
  registerAllIpc({
    ipcMain,
    BrowserWindow,
    Menu,
    Notification,
    ROOT_DIR,
    Tray,
    app,
    applyAutostartSetting,
    applyNativeTheme,
    addonHost,
    addonStore,
    deepLinks,
    sharedData,
    buildMcpRemoteJson,
    buildUnifiedAgentPrompt,
    destroyWindowsTray,
    dialog,
    downloadManager,
    ensureTopbarManager,
    ensureWindowsTray,
    getIdeConfigPaths,
    getSafeSettings,
    mcpRuntime,
    normalizeTheme,
    notifier,
    offlineVault,
    redactSecret,
    resolveMcpScriptPath,
    runVaultSyncAll,
    session,
    shell,
    showNativeNotification,
    showNativeNotificationAsync,
    store,
    studyDeckStore,
    companionStore: ctx.companionStore,
    preferences,
    kipPet,
    kipPanel,
    shortcutService,
    colorPicker,
    updates,
    dashboardLayoutStore: ctx.dashboardLayoutStore,
    dashboardWidgetStore: ctx.dashboardWidgetStore,
    dashboardNoteStore: ctx.dashboardNoteStore,
    notebookStore: ctx.notebookStore,
    notebookCardSync: ctx.notebookCardSync,
    widgetFetcher: ctx.widgetFetcher,
    checkEmbed: createEmbedChecker({ fetch: (url, options) => net.fetch(url, options) }),
    syncEmbeddedMcpServer,
    restartApp,
    todoStore,
    log,
    isMainWindowShown: () => Boolean(mainShown?.shown()),
    onHandlerError: (channel, err) => log.error('ipc', channel, err),
    getMainWindow,
    getTopbarManager: () => topbarManager,
  });
}

if (app && typeof app.setAppUserModelId === 'function' && !isStoreBuild()) { // Windows names a Store app itself
  app.setAppUserModelId(APP_ID);
}

if (app && typeof app.whenReady === 'function') {
  app.whenReady().then(async () => {
    if (isStoreBuild() && process.env.POLYKIT_SMOKE_MODE !== '1') {
      await snapshotAfterStoreUpdate({ dataDir: getUserDataDir(), appVersion: APP_VERSION, snapshot: require('../services/content/snapshot').snapshotBeforeUpdate, log });
    }
    // Provide addon-registered Referer rules on embedded media player requests from local file:// SPA
    if (session?.defaultSession?.webRequest?.onBeforeSendHeaders) {
      const bindHeaderRules = () => {
        try {
          const patterns = addonHost.netHeaderRules?.allPatterns?.() || [];
          const urls = patterns.length
            ? patterns
            : [
                'https://player.vimeo.com/*',
                'https://www.youtube-nocookie.com/embed/*',
                'https://www.youtube.com/embed/*',
              ];
          session.defaultSession.webRequest.onBeforeSendHeaders(
            { urls },
            (details, callback) => {
              const headers = { ...(details.requestHeaders || {}) };
              const nextHeaders = addonHost.netHeaderRules?.apply?.(details.url, headers) || headers;
              callback({ requestHeaders: nextHeaders });
            }
          );
        } catch {
          // non-fatal
        }
      };
      bindHeaderRules();
      addonHost.netHeaderRules?.onChange?.(bindHeaderRules);
    }
    registerIpc();
    deepLinks.connect({
      send: (link) => withMainContents((contents) => contents.send('links:open', link)),
      focus: () => {
        if (windowStarted) focusMainWindow();
      },
    });
    // Only the installed app claims polykit:// links, never a development or test run. The Store package lists them itself.
    // Linux is registered with its desktop entry below (linuxFileTypes.js).
    if (app.isPackaged && !isStoreBuild() && process.env.POLYKIT_SMOKE_MODE !== '1' && process.platform !== 'linux') app.setAsDefaultProtocolClient?.('polykit');
    openFiles.connect({
      send: (entry) => withMainContents((contents) => contents.send('files:opened', entry)),
      focus: () => {
        if (getMainWindow() && !getMainWindow().isDestroyed?.()) focusMainWindow();
      },
    });
    if (process.platform === 'linux' && app.isPackaged) {
      // AppImage and tar.gz installs don't tell the file manager about PolyKit files, so do it here.
      require('./linuxFileTypes')
        .registerLinuxFileTypes({
          exec: process.env.APPIMAGE || process.execPath,
          version: app.getVersion(),
          stampFile: path.join(app.getPath('userData'), 'file-types.json'),
        })
        .catch((err) => log.warn('files', 'linux file types', err));
    }
    handleWidgetProtocol({ protocol, widgetStore: ctx.dashboardWidgetStore, rootDir: ROOT_DIR });
    handleAssetProtocol({ protocol, confinement: createFileConfinement({ app, offlineVault, downloadManager, notebookStore: ctx.notebookStore }) });
    addonHost.handleProtocol(protocol);
    // A slow addon must not hold the window back for long.
    const activation = addonHost.activateAll().finally(() => {
      addonsStarting = false;
      deepLinks.flush();
    });
    await Promise.race([activation, new Promise((resolve) => setTimeout(resolve, 8000))]).catch((err) =>
      log.error('addons', 'activate', err)
    );
    stopAddonDevWatch = addonHost.watchDev();
    if (app.isPackaged && process.env.POLYKIT_SMOKE_MODE !== '1') addonStore.start();
    addonContent.start();
    try {
      contentContext.run({ origin: 'system' }, () => {
        ctx.notebookStore.pruneSources();
        const purgedNotes = ctx.notebookStore.purgeTrash();
        if (purgedNotes?.pageIds?.length) {
          ctx.studyDeckStore?.dropArchivedNotebookCards?.(purgedNotes.pageIds);
        }
        const purgedDecks = ctx.studyDeckStore?.purgeDeckTrash?.();
        if (purgedDecks?.deletedIds?.length) {
          ctx.notebookStore?.unlinkDeckIds?.(purgedDecks.deletedIds);
          ctx.todoStore?.pruneLinkedDeckIds?.(purgedDecks.deletedIds);
        }
      });
    } catch (err) {
      log.error('notes', 'trash purge failed', err);
    }
    if (process.env.POLYKIT_SMOKE_MODE !== '1') for (const watch of [dashboardWatch, mcpActivityWatch]) watch.start();
    ensureTopbarManager();
    syncEmbeddedMcpServer().catch(() => {});
    updates.schedule();
    const initCfg = store.loadConfig();
    const skipAutoInitOsRegistration =
      process.env.POLYKIT_SMOKE_MODE === '1' ||
      (!app?.isPackaged && Boolean(process.env.POLYKIT_DATA_DIR));
    if (initCfg.autostart !== undefined && !skipAutoInitOsRegistration) {
      applyAutostartSetting(Boolean(initCfg.autostart), { atStart: true });
    }
    if (process.platform === 'win32' && shouldMinimizeToTrayOnClose(initCfg, process.platform) && process.env.POLYKIT_SMOKE_MODE !== '1') {
      ensureWindowsTray();
    }
    if (initCfg.notifier?.enabled !== false && process.env.POLYKIT_SMOKE_MODE !== '1') {
      notifier.start();
    }
    const hidden = background.active || shouldStartHidden({ config: isStoreBuild() ? { ...initCfg, autostart: true } : initCfg, loginItem: process.platform === 'darwin' ? app.getLoginItemSettings?.() : null });
    if (hidden) ensureWindowsTray(); // somewhere to open PolyKit from
    createWindow({ hidden });
    windowStarted = true;
    if (!background.active) kipPet.restore(); // he left the desktop when PolyKit was closed
    for (const [channel, payload] of background.askedFor()) {
      if (channel === 'updates:check') updates.check({ manual: true });
      else withMainContents((contents) => contents.send(channel, payload));
    }
    shortcutService.start();

    startVaultAutoSync();

    app.on('activate', () => {
      if (background.active) return;
      const cfg = store.loadConfig();
      if (cfg.mcp?.enabled !== false && !mcpRuntime.running) {
        syncEmbeddedMcpServer().catch(() => {});
      }
      if (cfg.notifier?.enabled !== false && !notifier.timer && !notifier._initTimer && process.env.POLYKIT_SMOKE_MODE !== '1') {
        notifier.start();
      }
      if (getMainWindow() && !getMainWindow().isDestroyed?.()) {
        focusMainWindow();
      } else if (!getMainWindow()) {
        createWindow();
      }
    });
  });
}

if (app && typeof app.on === 'function') {
  app.on('second-instance', (_event, argv, workingDirectory) => {
    if (argv?.includes(QUIT_FLAG)) return quitFully();
    // A double-clicked file while PolyKit is running arrives in the second copy's command line.
    const files = require('./openFiles').filesFromArgv(argv || [], workingDirectory);
    if (background.active) return background.comeBack([...files, ...linksFromArgv(argv || [])]);
    openFiles.addAll(files);
    deepLinks?.addFromArgv(argv || []);
    if (app && typeof app.isReady === 'function' && !app.isReady()) return;
    const cfg = store.loadConfig();
    if (cfg.mcp?.enabled !== false && !mcpRuntime.running && !mcp.isSyncInFlight()) {
      syncEmbeddedMcpServer().catch(() => {});
    }
    if (cfg.notifier?.enabled !== false && !notifier.timer && !notifier._initTimer && process.env.POLYKIT_SMOKE_MODE !== '1') {
      notifier.start();
    }
    focusMainWindow();
  });
  app.on('before-quit', () => {
    // ⌘Q, the Dock, the app menu, the menu bar and signing out all arrive here. It is never refused: what stays on
    // after ⌘Q on a Mac is a new process, started below as the last step.
    isQuitting = true;
    kipPet.destroy();
    colorPicker.destroy();
  });
  let quitting = false;
  app.on('will-quit', (event) => {
    if (quitting) return; // the second pass, once addons have stopped
    quitting = true;
    shortcutService.dispose();
    notifier.stop();
    stopVaultAutoSync();
    dashboardWatch.stop();
    mcpActivityWatch.stop();
    addonContent.stop();
    stopEmbeddedMcpServer().catch(() => {});
    destroyWindowsTray();
    stopAddonDevWatch();
    addonStore.stop();
    const stays = background.staysAfterQuit(store.loadConfig());
    const addonsToStop = Boolean(addonHost.needsStopping?.());
    if ((!addonsToStop && !stays) || !event?.preventDefault) return;
    event.preventDefault();
    // Addons get up to three seconds to finish what they are writing.
    (addonsToStop ? addonHost.deactivateAll().catch(() => {}) : Promise.resolve())
      .then(() => (stays ? background.leaveBehind() : null))
      // Quit from a later turn: a stop that resolves at once would call app.quit() while Electron is still inside this
      // event, where it does nothing, and PolyKit would be left running with no window.
      .finally(() => setImmediate(() => app.quit()));
  });
  app.on('window-all-closed', () => {
    if (!endsWithLastWindow(store.loadConfig())) return;
    notifier.stop();
    stopEmbeddedMcpServer().catch(() => {});
    topbarManager?.destroy?.();
    destroyWindowsTray();
    app.quit();
  });
}

module.exports = {
  gotSingleInstanceLock,
  registerIpc,
  createWindow,
  focusMainWindow,
  resolveMcpScriptPath,
  ensureTopbarManager,
  shouldMinimizeToTrayOnClose,
  syncEmbeddedMcpServer,
  stopEmbeddedMcpServer,
  runVaultSyncAll,
  getMcpRuntimeStatus: () => ({ ...mcpRuntime, httpServer: Boolean(mcpRuntime.httpServer) }),
};
