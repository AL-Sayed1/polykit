'use strict';

// Main-process service singletons + main-window ownership. Moved from main.js module scope (R3).
// `electron` objects are injected; this module never requires 'electron'.
const fs = require('fs');
const path = require('path');
const { createConfigStore } = require('../services/configStore');
const { createTodoStore } = require('../services/todoStore');
const { StudyDeckStore } = require('../services/studyDeckStore');
const { OfflineVault } = require('../services/offlineVault');
const { DownloadManager } = require('../services/downloadManager');
const { CompanionStore } = require('../services/companionStore');
const { DashboardLayoutStore } = require('../services/dashboardLayoutStore');
const { DashboardWidgetStore } = require('../services/dashboardWidgetStore');
const { DashboardNoteStore } = require('../services/dashboardNoteStore');
const { WidgetFetcher } = require('../services/widgetFetch');
const { NotebookStore } = require('../services/notebookStore');
const { createNotebookCardSync } = require('../services/notes/cardSync');
const { createLogger, registerSecret } = require('./log');

function createMainContext({ app } = {}) {
  const ROOT_DIR = path.resolve(__dirname, '..', '..');

  const store = createConfigStore();
  const newPerson = !fs.existsSync(store.getConfigPath()); // PolyKit saves its settings at every start
  const todoStore = createTodoStore({ configStore: store });
  const studyDeckStore = new StudyDeckStore({
    dataDir: store.getUserDataDir(),
    configStore: store,
    getExamTasks: () =>
      todoStore
        .listTodos()
        .filter((t) => t.isExam && !t.completed && t.dueDate && Array.isArray(t.linkedDeckIds) && t.linkedDeckIds.length > 0),
  });
  const offlineVault = new OfflineVault({
    dataDir: store.getUserDataDir(),
    getCustomDir: () => store.loadConfig()?.offline_vault?.custom_dir || '',
  });
  const downloadManager = new DownloadManager({ dataDir: store.getUserDataDir(), offlineVault });
  const companionStore = new CompanionStore({ dataDir: store.getUserDataDir() });
  const dashboardLayoutStore = new DashboardLayoutStore({ dataDir: store.getUserDataDir() });
  const dashboardWidgetStore = new DashboardWidgetStore({ dataDir: store.getUserDataDir() });
  const dashboardNoteStore = new DashboardNoteStore({ dataDir: store.getUserDataDir() });
  const widgetFetcher = new WidgetFetcher({ widgetStore: dashboardWidgetStore });
  const notebookStore = new NotebookStore({ dataDir: store.getUserDataDir() });
  const notebookCardSync = createNotebookCardSync({ notebookStore, studyDeckStore });

  const log = createLogger({ dir: path.join(store.getUserDataDir(), 'logs') });
  try {
    dashboardLayoutStore.begin({ newPerson });
  } catch (err) {
    log.warn('today', 'The first Today page could not be saved', err?.message || err);
  }
  try {
    const bootCfg = store.loadConfig();
    registerSecret(bootCfg.mcp?.token);
  } catch {
    // logging redaction is best-effort
  }
  if (!globalThis.__polykitProcessLogging) {
    globalThis.__polykitProcessLogging = true;
    process.on('unhandledRejection', (reason) => log.error('process', 'unhandledRejection', reason));
    process.on('uncaughtException', (err) => log.error('process', 'uncaughtException', err));
  }
  app?.on?.('render-process-gone', (_event, _wc, details) => log.error('app', 'render-process-gone', details));
  app?.on?.('child-process-gone', (_event, details) => log.error('app', 'child-process-gone', details));

  let mainWindow = null;

  return {
    ROOT_DIR,
    store,
    todoStore,
    studyDeckStore,
    offlineVault,
    downloadManager,
    companionStore,
    dashboardLayoutStore,
    dashboardWidgetStore,
    dashboardNoteStore,
    widgetFetcher,
    notebookStore,
    notebookCardSync,
    log,
    getMainWindow: () => mainWindow,
    setMainWindow: (win) => {
      mainWindow = win || null;
    },
  };
}

module.exports = { createMainContext };
