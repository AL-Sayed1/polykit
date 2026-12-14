'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { installFetchRewriter } = require('./fetchRewriter');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');

/**
 * Node-level deterministic Electron Mock Harness (Module._load stub)
 * for fast IPC, preload, and macOS/Win/Linux topbar testing without spawning GUI windows.
 */
function createElectronMockHarness(options = {}) {
  const {
    dataDir = ROOT_DIR,
    downloadsDir = path.join(dataDir, 'downloads'),
    platform = process.platform,
    safeStorageAvailable = true,
    singleInstanceLock = true,
    saveDialogResult = { canceled: false, filePath: path.join(downloadsDir, 'saved.bin') },
  } = options;

  let quitCount = 0;

  const ipcHandlers = new Map();
  const appListeners = new Map();
  const exposedGlobals = {};
  const trayInstances = [];
  const menuTemplates = [];
  let applicationMenuTemplate = null;
  const openedExternalUrls = [];
  const shownInFolder = [];
  const notifications = [];
  const createdWindows = [];
  const originalPlatform = process.platform;
  const origLoad = Module._load;

  function setPlatform(p) {
    Object.defineProperty(process, 'platform', { value: p, configurable: true });
  }
  if (platform !== process.platform) {
    setPlatform(platform);
  }

  class MockBrowserWindow {
    constructor(opts = {}) {
      this.options = opts;
      this.listeners = new Map();
      this.loadedFiles = [];
      this.minimized = false;
      this.maximized = false;
      this.closed = false;
      this.focused = false;
      this.hidden = false;
      this.fullscreen = false;
      this.skipTaskbar = false;
      this.showCount = 0;
      this.hideCount = 0;
      this.moveTopCount = 0;
      this.webContents = {
        send: () => {},
        on: () => {},
      };
      createdWindows.push(this);
    }
    static getAllWindows() {
      return createdWindows.filter((w) => !w.closed);
    }
    on(ev, fn) {
      if (!this.listeners.has(ev)) this.listeners.set(ev, []);
      this.listeners.get(ev).push(fn);
    }
    loadFile(p) {
      this.loadedFiles.push(p);
      return Promise.resolve();
    }
    minimize() {
      this.minimized = true;
    }
    maximize() {
      this.maximized = true;
    }
    unmaximize() {
      this.maximized = false;
    }
    isMaximized() {
      return this.maximized;
    }
    isMinimized() {
      return this.minimized;
    }
    restore() {
      this.minimized = false;
    }
    focus() {
      this.focused = true;
    }
    show() {
      this.hidden = false;
      this.showCount += 1;
    }
    hide() {
      this.hidden = true;
      this.hideCount += 1;
    }
    moveTop() {
      this.moveTopCount += 1;
    }
    isDestroyed() {
      return this.closed;
    }
    isFullScreen() {
      return this.fullscreen;
    }
    setFullScreen(v) {
      this.fullscreen = Boolean(v);
    }
    setSkipTaskbar(v) {
      this.skipTaskbar = Boolean(v);
    }
    close() {
      const ev = {
        defaultPrevented: false,
        preventDefault() {
          this.defaultPrevented = true;
        },
      };
      for (const fn of this.listeners.get('close') || []) fn(ev);
      if (ev.defaultPrevented) return;
      this.closed = true;
      for (const fn of this.listeners.get('closed') || []) fn();
    }
  }

  class MockTray {
    constructor(icon) {
      this.icon = icon;
      this.title = '';
      this.tooltip = '';
      this.contextMenu = null;
      this.destroyed = false;
      trayInstances.push(this);
    }
    setTitle(t) {
      this.title = t;
    }
    setToolTip(t) {
      this.tooltip = t;
    }
    setContextMenu(m) {
      this.contextMenu = m;
    }
    destroy() {
      this.destroyed = true;
    }
  }

  class MockNotification {
    constructor(opts = {}) {
      this.opts = opts;
      this.listeners = new Map();
    }
    static isSupported() {
      return true;
    }
    on(ev, fn) {
      if (!this.listeners.has(ev)) this.listeners.set(ev, []);
      this.listeners.get(ev).push(fn);
    }
    show() {
      notifications.push(this.opts);
      setImmediate(() => {
        for (const fn of this.listeners.get('show') || []) fn();
      });
    }
  }

  const electronMock = {
    app: {
      setAppUserModelId: () => {},
      setPath: () => {},
      getPath: (name) => {
        if (name === 'userData') return dataDir;
        if (name === 'downloads') return downloadsDir;
        return dataDir;
      },
      whenReady: () => ({ then: () => {} }),
      isReady: () => true,
      requestSingleInstanceLock: () => singleInstanceLock,
      on: (ev, fn) => {
        if (!appListeners.has(ev)) appListeners.set(ev, []);
        appListeners.get(ev).push(fn);
      },
      quit: () => {
        quitCount += 1;
      },
      dock: { show: () => {}, hide: () => {} },
    },
    BrowserWindow: MockBrowserWindow,
    ipcMain: {
      handle: (channel, handler) => {
        ipcHandlers.set(channel, handler);
      },
      removeHandler: (channel) => {
        ipcHandlers.delete(channel);
      },
    },
    ipcRenderer: {
      invoke: (channel, ...args) => {
        const fn = ipcHandlers.get(channel);
        if (!fn) throw new Error(`No IPC handler registered for ${channel}`);
        return fn({}, ...args);
      },
      on: () => {},
    },
    contextBridge: {
      exposeInMainWorld: (name, api) => {
        exposedGlobals[name] = api;
      },
    },
    Notification: MockNotification,
    dialog: {
      showSaveDialog: async () => saveDialogResult,
    },
    shell: {
      openExternal: async (url) => {
        openedExternalUrls.push(url);
      },
      showItemInFolder: (p) => {
        shownInFolder.push(p);
      },
    },
    Tray: MockTray,
    Menu: {
      buildFromTemplate: (tpl) => {
        menuTemplates.push(tpl);
        return { items: tpl };
      },
      setApplicationMenu: (menu) => {
        applicationMenuTemplate = menu;
      },
    },
    nativeImage: {
      createFromPath: (p) => ({
        path: p,
        isEmpty: () => !p || !fs.existsSync(p),
        setTemplateImage: () => {},
      }),
      createEmpty: () => ({ isEmpty: () => true, setTemplateImage: () => {} }),
    },
    safeStorage: {
      isEncryptionAvailable: () => safeStorageAvailable,
      encryptString: (s) => Buffer.from(`mockenc:${s}`, 'utf8'),
      decryptString: (buf) => {
        const str = Buffer.from(buf).toString('utf8');
        if (!str.startsWith('mockenc:')) throw new Error('Invalid mockenc payload');
        return str.slice('mockenc:'.length);
      },
    },
  };

  Module._load = function mockedElectronLoad(request, parent, isMain) {
    if (request === 'electron') return electronMock;
    return origLoad.call(this, request, parent, isMain);
  };

  const loadedModules = [];
  const EVICT_ROOTS = [path.join(ROOT_DIR, 'src', 'main') + path.sep, path.join(ROOT_DIR, 'src', 'services') + path.sep];
  // Split modules (src/main/*, src/services/*) must bind to the fresh Electron mock, so drop every cached one.
  function evictSourceModules() {
    for (const key of Object.keys(require.cache)) {
      if (EVICT_ROOTS.some((root) => key.startsWith(root))) delete require.cache[key];
    }
  }
  function loadUncached(relOrAbsPath, { evictAll = false } = {}) {
    const abs = path.isAbsolute(relOrAbsPath) ? relOrAbsPath : path.resolve(ROOT_DIR, relOrAbsPath);
    if (evictAll) evictSourceModules();
    delete require.cache[abs];
    loadedModules.push(abs);
    return require(abs);
  }

  return {
    electronMock,
    ipcHandlers,
    exposedGlobals,
    trayInstances,
    menuTemplates,
    get applicationMenuTemplate() {
      return applicationMenuTemplate;
    },
    openedExternalUrls,
    shownInFolder,
    notifications,
    createdWindows,
    get quitCount() {
      return quitCount;
    },
    emitAppEvent(ev, ...args) {
      for (const fn of appListeners.get(ev) || []) {
        fn(...args);
      }
    },
    loadMain() {
      const mod = loadUncached('src/main/main.js', { evictAll: true });
      // If main.js exports registerIpc or registers in whenReady, invoke if needed
      if (mod && typeof mod.registerIpc === 'function' && ipcHandlers.size === 0) {
        mod.registerIpc();
      }
      return mod;
    },
    loadPreload() {
      loadUncached('src/main/preload.js');
      return exposedGlobals.polykit;
    },
    loadModule(p) {
      return loadUncached(p);
    },
    async invokeIpc(channel, ...args) {
      const fn = ipcHandlers.get(channel);
      if (!fn) throw new Error(`IPC channel not registered: ${channel}`);
      return fn({}, ...args);
    },
    restore() {
      Module._load = origLoad;
      evictSourceModules();
      for (const abs of loadedModules) {
        delete require.cache[abs];
      }
      Object.defineProperty(process, 'platform', { value: originalPlatform, configurable: true });
    },
  };
}

// ============================================================================
// Electron Main-Process Entrypoint (when launched via electron.exe)
// ============================================================================
const isElectronRunnerEntrypoint =
  Boolean(process.versions && process.versions.electron) &&
  process.type === 'browser' &&
  !process.env.ELECTRON_RUN_AS_NODE &&
  (process.env.POLYKIT_SMOKE_MODE === '1' ||
    process.env.POLYKIT_ELECTRON_RUNNER === '1' ||
    process.argv.some((a) => {
      try {
        return path.resolve(String(a)) === __filename;
      } catch {
        return false;
      }
    }));

if (isElectronRunnerEntrypoint) {
  const { app, BrowserWindow } = require('electron');

  app.commandLine.appendSwitch('disable-gpu');
  // macOS: never touch the real keychain. A case that moves HOME would otherwise block on a system dialog.
  app.commandLine.appendSwitch('use-mock-keychain');
  if (process.env.POLYKIT_ELECTRON_USER_DATA) {
    app.setPath('userData', process.env.POLYKIT_ELECTRON_USER_DATA);
  }

  if (process.env.POLYKIT_MOCK_REWRITE_MAP) {
    const rewriteMap = JSON.parse(process.env.POLYKIT_MOCK_REWRITE_MAP);
    const blockExternal = process.env.POLYKIT_MOCK_BLOCK_EXTERNAL !== '0';
    installFetchRewriter(rewriteMap, { blockExternal });
  }

  // Synthetic https pages for the embedded-page widget: { "<url>": "<html>" }. Nothing leaves the machine.
  if (process.env.POLYKIT_E2E_WEB_PAGES) {
    const pages = JSON.parse(process.env.POLYKIT_E2E_WEB_PAGES);
    app.whenReady().then(() => {
      // A page is its html, or { html, headers } to test how a site's own headers are handled.
      require('electron').protocol.handle('https', (request) => {
        const page = pages[request.url];
        const html = typeof page === 'string' ? page : page?.html || '';
        return new Response(html, {
          status: page ? 200 : 404,
          headers: { 'content-type': 'text/html; charset=utf-8', ...(page?.headers || {}) },
        });
      });
    });
  }

  // A fake internet for pk.fetch: { "<url>": "<body>" }, plus DNS answers for named private hosts.
  // "{{n}}" in a body is the number of times that URL has been requested. Nothing leaves the machine.
  if (process.env.POLYKIT_E2E_WIDGET_API) {
    const { routes = {}, privateHosts = [] } = JSON.parse(process.env.POLYKIT_E2E_WIDGET_API);
    const { defaults } = require(path.join(ROOT_DIR, 'src', 'services', 'widgetFetch'));
    const hits = new Map();
    defaults.resolve = async (host) => [{ address: privateHosts.includes(host) ? '127.0.0.1' : '93.184.216.34', family: 4 }];
    defaults.request = (url, _options, onResponse) => {
      const { EventEmitter } = require('node:events');
      const req = new EventEmitter();
      req.destroy = () => {};
      req.end = () => setImmediate(() => {
        hits.set(url, (hits.get(url) || 0) + 1);
        const res = new EventEmitter();
        res.statusCode = url in routes ? 200 : 404;
        res.headers = { 'content-type': 'application/json' };
        onResponse(res);
        res.emit('data', Buffer.from(String(routes[url] ?? '').replace('{{n}}', String(hits.get(url)))));
        res.emit('end');
      });
      return req;
    };
  }

  const offscreenMode = process.env.POLYKIT_ELECTRON_OFFSCREEN === '1';
  const smokeMode = process.env.POLYKIT_SMOKE_MODE === '1';

  if (offscreenMode) {
    const origLoad = Module._load;
    const origElectron = require('electron');
    class OffscreenBrowserWindow extends origElectron.BrowserWindow {
      constructor(opts = {}) {
        super({
          ...opts,
          show: false,
          webPreferences: {
            ...(opts.webPreferences || {}),
            offscreen: true,
          },
        });
      }
    }
    // No test window may appear, take focus or touch the mouse on the developer's desktop.
    for (const name of ['show', 'showInactive', 'focus', 'moveTop', 'setAlwaysOnTop', 'setIgnoreMouseEvents']) {
      OffscreenBrowserWindow.prototype[name] = () => {};
    }
    const patchedElectron = new Proxy(origElectron, {
      get(target, prop, receiver) {
        if (prop === 'BrowserWindow') return OffscreenBrowserWindow;
        // A case that goes through a file dialog names the file it "picks"; no dialog is ever shown.
        if (prop === 'dialog' && process.env.POLYKIT_E2E_DIALOG_PATH) {
          const filePath = process.env.POLYKIT_E2E_DIALOG_PATH;
          return {
            showSaveDialog: async () => ({ canceled: false, filePath }),
            showOpenDialog: async () => ({ canceled: false, filePaths: [filePath] }),
          };
        }
        return Reflect.get(target, prop, receiver);
      },
    });
    Module._load = function patchedElectronLoad(request, parent, isMain) {
      if (request === 'electron') return patchedElectron;
      return origLoad.call(this, request, parent, isMain);
    };
  }

  const NO_MOTION_CSS = '*, *::before, *::after { animation-duration: 1ms !important; animation-delay: 0s !important; '
    + 'transition-duration: 1ms !important; transition-delay: 0s !important; scroll-behavior: auto !important; }';

  if (smokeMode) {
    const timeoutMs = Number(process.env.POLYKIT_SMOKE_TIMEOUT_MS || 15000);
    const report = {
      ok: false,
      windowCreated: false,
      title: '',
      pngBytes: 0,
      hasPolykit: false,
      polykitKeys: [],
      nodeLeak: false,
      consoleErrors: [],
      pageErrors: [],
      didFailLoad: [],
      layout: null,
      themePersistence: null,
      customResult: null,
      error: null,
    };

    let finished = false;
    function finishAndQuit() {
      if (finished) return;
      finished = true;
      if (process.env.POLYKIT_SMOKE_RESULT_PATH) {
        fs.mkdirSync(path.dirname(process.env.POLYKIT_SMOKE_RESULT_PATH), { recursive: true });
        fs.writeFileSync(process.env.POLYKIT_SMOKE_RESULT_PATH, JSON.stringify(report, null, 2), 'utf8');
      }
      process.stdout.write(`POLYKIT_SMOKE_JSON:${JSON.stringify(report)}\n`);
      // getAllWindows() skips the offscreen subclass, so the desktop Kip is only in `opened`.
      for (const w of new Set([...opened, ...BrowserWindow.getAllWindows()])) {
        try {
          w.destroy();
        } catch {
          // ignore
        }
      }
      app.quit();
    }

    const safetyTimer = setTimeout(() => {
      report.error = `Smoke timeout after ${timeoutMs}ms`;
      finishAndQuit();
    }, timeoutMs);

    let appWindow = null;
    const opened = new Set(); // getAllWindows() skips the offscreen subclass, so keep our own list
    app.on('browser-window-created', (_, win) => {
      report.windowCreated = true;
      opened.add(win);
      // Finished animations at once: cases wait for states, not for motion.
      win.webContents.on('dom-ready', () => {
        win.webContents.insertCSS(NO_MOTION_CSS).catch(() => {});
      });
      if (!appWindow) appWindow = win; // scripts run in the main window; later windows only report errors

      // Every http(s)/ws request the page really sends (onBeforeRequest belongs to frameGuards).
      if (process.env.POLYKIT_SMOKE_RECORD_NETWORK === '1' && win === appWindow) {
        report.networkRequests = [];
        win.webContents.session.webRequest.onSendHeaders(
          { urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] },
          (details) => report.networkRequests.push(details.url),
        );
      }

      win.webContents.on('console-message', (ev, level, message) => {
        const lvl = typeof ev === 'object' && ev.level !== undefined ? ev.level : level;
        const msg = typeof ev === 'object' && ev.message !== undefined ? ev.message : message;
        if (lvl === 'error' || lvl === 3) {
          report.consoleErrors.push(String(msg));
        }
      });

      win.webContents.on('render-process-gone', (_, details) => {
        report.pageErrors.push(`render-process-gone: ${details?.reason || 'unknown'}`);
      });

      win.webContents.on('did-fail-load', (_, code, desc) => {
        report.didFailLoad.push({ code, desc });
      });

      win.webContents.on('paint', (_, __, image) => {
        // One frame is enough: encoding every animation frame starves the main process event loop.
        if (report.pngBytes > 0) return;
        try {
          const bytes = image.toPNG().length;
          if (bytes > report.pngBytes) report.pngBytes = bytes;
        } catch {
          // ignore
        }
      });

      let handledFirstLoad = false;
      win.webContents.on('did-finish-load', async () => {
        if (handledFirstLoad || win !== appWindow) return;
        handledFirstLoad = true;
        try {
          await new Promise((r) => setTimeout(r, 350));

          if (report.pngBytes === 0) {
            try {
              const img = await win.webContents.capturePage();
              report.pngBytes = img.toPNG().length;
            } catch {
              // ignore
            }
          }

          const domAudit = await win.webContents.executeJavaScript(`(() => {
            const pk = window.polykit;
            const docEl = document.documentElement;
            const body = document.body;
            const rect = body ? body.getBoundingClientRect() : { width: 0, height: 0 };
            const cs = body ? getComputedStyle(body) : null;
            return {
              title: document.title,
              hasPolykit: typeof pk === 'object' && pk !== null,
              polykitKeys: pk ? Object.keys(pk) : [],
              nodeLeak: typeof window.require !== 'undefined' || typeof window.process !== 'undefined' || typeof window.ipcRenderer !== 'undefined',
              layout: {
                clientWidth: docEl.clientWidth,
                scrollWidth: docEl.scrollWidth,
                clientHeight: docEl.clientHeight,
                scrollHeight: docEl.scrollHeight,
                overflowX: docEl.scrollWidth > docEl.clientWidth + 2,
                bodyWidth: rect.width,
                bodyHeight: rect.height,
                bgColor: cs ? cs.backgroundColor : '',
              },
            };
          })()`);

          report.title = domAudit.title;
          report.hasPolykit = domAudit.hasPolykit;
          report.polykitKeys = domAudit.polykitKeys;
          report.nodeLeak = domAudit.nodeLeak;
          report.layout = domAudit.layout;

          if (process.env.POLYKIT_SMOKE_TEST_THEME === '1') {
            const canTheme = await win.webContents.executeJavaScript(
              `Boolean(window.polykit && window.polykit.theme && typeof window.polykit.theme.set === 'function')`
            );
            if (canTheme) {
              const beforeBg = await win.webContents.executeJavaScript(`getComputedStyle(document.body).backgroundColor`);
              await win.webContents.executeJavaScript(`window.polykit.theme.set('light')`);
              await new Promise((resolve) => {
                win.webContents.once('did-finish-load', () => setTimeout(resolve, 300));
                win.reload();
              });
              const lightState = await win.webContents.executeJavaScript(`(async () => ({
                theme: document.documentElement.getAttribute('data-theme') || document.body.className,
                bg: getComputedStyle(document.body).backgroundColor,
                stored: await window.polykit.theme.get(),
              }))()`);
              const storedLight = lightState.stored;
              await win.webContents.executeJavaScript(`window.polykit.theme.set('dark')`);
              await new Promise((resolve) => {
                win.webContents.once('did-finish-load', () => setTimeout(resolve, 300));
                win.reload();
              });
              const storedDark = await win.webContents.executeJavaScript(`window.polykit.theme.get()`);
              report.themePersistence = {
                supported: true,
                beforeBg,
                lightState,
                storedLight,
                storedDark,
              };
            } else {
              report.themePersistence = { supported: false };
            }
          }

          let customScript = process.env.POLYKIT_SMOKE_SCRIPT || '';
          if (!customScript && process.env.POLYKIT_SMOKE_SCRIPT_FILE && fs.existsSync(process.env.POLYKIT_SMOKE_SCRIPT_FILE)) {
            customScript = fs.readFileSync(process.env.POLYKIT_SMOKE_SCRIPT_FILE, 'utf8');
          }
          if (customScript) {
            report.customResult = await win.webContents.executeJavaScript(customScript);
            // Optional picture of the window after the script, for looking at a change by eye.
            if (process.env.POLYKIT_E2E_SCREENSHOT) {
              fs.writeFileSync(process.env.POLYKIT_E2E_SCREENSHOT, (await win.webContents.capturePage()).toPNG());
            }
          }

          // Desktop Kip: run a script in his window, then check back in the main window.
          if (process.env.POLYKIT_SMOKE_PET_SCRIPT) {
            const petWin = [...opened].find((w) => !w.isDestroyed() && w.webContents.getURL().includes('kipPet.html'));
            if (!petWin) throw new Error('Kip window not found');
            const corner = (await petWin.webContents.capturePage()).getBitmap();
            report.petCornerAlpha = corner.length ? corner[3] : null;
            report.petResult = await petWin.webContents.executeJavaScript(process.env.POLYKIT_SMOKE_PET_SCRIPT);
          }
          // Kip's floating panel opens on demand, so wait for it.
          if (process.env.POLYKIT_SMOKE_PANEL_SCRIPT) {
            const find = () => [...opened].find((w) => !w.isDestroyed() && w.webContents.getURL().includes('kipPanel.html') && !w.webContents.isLoading());
            for (let i = 0; i < 100 && !find(); i += 1) await new Promise((r) => setTimeout(r, 100));
            if (!find()) throw new Error('Kip panel not found');
            const panel = find();
            report.panelResult = await panel.webContents.executeJavaScript(process.env.POLYKIT_SMOKE_PANEL_SCRIPT);
            // It closes itself once saved, so a script cannot wait inside it: wait for that here.
            for (let i = 0; i < 100 && !panel.isDestroyed(); i += 1) await new Promise((r) => setTimeout(r, 100));
            report.panelClosed = panel.isDestroyed();
          }
          if (process.env.POLYKIT_SMOKE_AFTER_SCRIPT) {
            report.afterResult = await win.webContents.executeJavaScript(process.env.POLYKIT_SMOKE_AFTER_SCRIPT);
          }

          report.ok =
            report.windowCreated &&
            report.hasPolykit &&
            !report.nodeLeak &&
            report.consoleErrors.length === 0 &&
            report.pageErrors.length === 0 &&
            report.didFailLoad.length === 0;
        } catch (err) {
          report.error = err.message || String(err);
        } finally {
          clearTimeout(safetyTimer);
          finishAndQuit();
        }
      });
    });

    process.on('uncaughtException', (err) => {
      report.pageErrors.push(`uncaughtException: ${err.message || String(err)}`);
    });
    process.on('unhandledRejection', (err) => {
      report.pageErrors.push(`unhandledRejection: ${err?.message || String(err)}`);
    });
  }

  // A file passed on the command line, as Explorer, Finder or a file manager does on double-click.
  if (process.env.POLYKIT_E2E_OPEN_ARGS) process.argv.push(...JSON.parse(process.env.POLYKIT_E2E_OPEN_ARGS));
  require(path.join(ROOT_DIR, 'src', 'main', 'main.js'));
}

module.exports = {
  createElectronMockHarness,
};
