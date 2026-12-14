'use strict';

const fs = require('fs');
const path = require('path');
const configStore = require('../services/configStore');
const { MoodleClient } = require('../services/moodleClient');
const { OfflineVault } = require('../services/offlineVault');
const { StudyDeckStore } = require('../services/studyDeckStore');
const { NotebookStore } = require('../services/notebookStore');
const { createNotebookCardSync } = require('../services/notes/cardSync');
const { DownloadManager } = require('../services/downloadManager');
const { jsonResult, DEFAULT_FOREGROUND_WAIT_MS } = require('./lib/common');
const { READ_ONLY_ANNOTATIONS, WRITE_ANNOTATIONS } = require('./annotations');

const { getConfigPath, getDefaultDownloadsDir, getDefaultConfig, loadConfig, saveConfig, clearCredentials } =
  configStore;

const sharedServiceRegistry = new Map();

function getSharedDownloadContext(client, _resolveDownloadsDir, deps = {}) {
  const dataDir = deps.dataDir
    ? path.resolve(deps.dataDir)
    : client && client !== _defaultClient && client.configPath
      ? path.dirname(path.resolve(client.configPath))
      : typeof configStore.getUserDataDir === 'function'
        ? path.resolve(configStore.getUserDataDir())
        : path.dirname(path.resolve(getConfigPath()));

  if (deps.downloadManager && deps.offlineVault) {
    return { offlineVault: deps.offlineVault, downloadManager: deps.downloadManager, dataDir };
  }

  let entry = sharedServiceRegistry.get(dataDir);
  if (!entry) {
    const offlineVault =
      deps.offlineVault ||
      new OfflineVault({
        dataDir,
        getCustomDir: () => mcpStore.loadConfig()?.offline_vault?.custom_dir || '',
      });
    const downloadManager = deps.downloadManager || new DownloadManager({ dataDir, offlineVault });
    entry = { offlineVault, downloadManager };
    sharedServiceRegistry.set(dataDir, entry);
  }
  return {
    offlineVault: deps.offlineVault || entry.offlineVault,
    downloadManager: deps.downloadManager || entry.downloadManager,
    dataDir,
  };
}

function safeLoadConfig() {
  try {
    return loadConfig({ configPath: getConfigPath() });
  } catch (err) {
    console.error(`[PolyKit MCP] Warning: failed to load config, falling back to defaults: ${err?.message || err}`);
    return getDefaultConfig();
  }
}

const mcpStore = {
  getConfigPath,
  getDefaultConfig,
  loadConfig: safeLoadConfig,
  saveConfig: (partial, opts) => saveConfig(partial, { ...opts, configPath: getConfigPath() }),
  clearCredentials: (target, opts) => clearCredentials(target, { ...opts, configPath: getConfigPath() }),
};

let _defaultClient = null;

function getDefaultClient() {
  if (!_defaultClient) _defaultClient = new MoodleClient({ configStore: mcpStore });
  return _defaultClient;
}

function checkAuthFor(activeClient) {
  activeClient.reloadConfig();
  if (!activeClient.isAuthenticated) {
    return jsonResult({
      error: 'Not logged in to Moodle yet.',
      action_required: 'Open the PolyKit desktop app and sign in to your Moodle site once.',
    });
  }
  return null;
}

/** campus_data.json: the class timetable and whatever addons sync (read by the stdio server). */
function readCampusSnapshot(dataDir) {
  try {
    const p = path.join(dataDir || configStore.getUserDataDir(), 'campus_data.json');
    if (!fs.existsSync(p)) return null;
    const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The desktop app passes its own stores; a stdio server builds its own on the same data folder.
 * Built on first use, so a server that never touches notes never creates them.
 */
function buildStores(deps, dataDir) {
  const once = (given, make) => {
    let value = given || null;
    return () => (value = value || make());
  };
  const studyDeckStore = once(deps.studyDeckStore, () => new StudyDeckStore({ dataDir: deps.dataDir, configStore }));
  const notebookStore = once(deps.notebookStore, () => new NotebookStore({ dataDir }));
  const cardSync = once(deps.notebookCardSync, () => createNotebookCardSync({ notebookStore: notebookStore(), studyDeckStore: studyDeckStore() }));
  return { studyDeckStore, notebookStore, cardSync };
}

/** Builds the per-server dependency bag handed to every tool module's register(server, ctx). */
function buildToolContext(deps = {}) {
  const client = deps.client || getDefaultClient();
  const resolveDownloadsDir = deps.getDefaultDownloadsDir || getDefaultDownloadsDir;
  const { offlineVault, downloadManager, dataDir } = getSharedDownloadContext(client, resolveDownloadsDir, deps);
  const snapshotReader = deps.readCampusSnapshot || (() => readCampusSnapshot(dataDir));
  const turboMode =
    typeof deps.getTurboMode === 'function'
      ? Boolean(deps.getTurboMode())
      : deps.turboMode !== undefined
      ? Boolean(deps.turboMode)
      : Boolean(mcpStore.loadConfig().mcp?.turbo_mode);
  const downloadAnnotations = turboMode ? READ_ONLY_ANNOTATIONS : WRITE_ANNOTATIONS;
  const checkAuth = () => checkAuthFor(client);
  return {
    deps,
    client,
    offlineVault,
    downloadManager,
    resolveDownloadsDir,
    readCampusSnapshot: snapshotReader,
    dataDir,
    config: mcpStore,
    turboMode,
    downloadAnnotations,
    checkAuth,
    // How long a call waits on a download before handing back a job id.
    foregroundWaitMs: deps.foregroundWaitMs || DEFAULT_FOREGROUND_WAIT_MS,
    stores: buildStores(deps, dataDir),
  };
}

module.exports = {
  buildToolContext,
  getSharedDownloadContext,
  getDefaultClient,
  readCampusSnapshot,
  mcpStore,
  getDefaultDownloadsDir,
};
