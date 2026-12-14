'use strict';

// Registers every ipcMain.handle channel, grouped by domain. Handlers are moved verbatim from main.js.
const window = require('./window');
const settings = require('./settings');
const theme = require('./theme');
const moodle_core = require('./moodle/core');
const moodle_assign = require('./moodle/assign');
const moodle_content = require('./moodle/content');
const moodle_social = require('./moodle/social');
const moodle_activities = require('./moodle/activities');
const files = require('./files');
const tasks = require('./tasks');
const calendars = require('./calendars');
const moodle_mcp = require('./moodle/mcp');
const schedule = require('./schedule');
const study = require('./study');
const studyExport = require('./studyExport');
const studyTrash = require('./studyTrash');
const vault = require('./vault');
const notifier = require('./notifier');
const topbar = require('./topbar');
const coderunner = require('./coderunner');
const companion = require('./companion');
const dashboard = require('./dashboard');
const kipPet = require('./kipPet');
const shortcuts = require('./shortcuts');
const notebook_tree = require('./notebook/tree');
const notebook_pages = require('./notebook/pages');
const notebook_journal = require('./notebook/journal');
const notebook_transfer = require('./notebook/transfer');
const notebook_recall = require('./notebook/recall');
const notebook_materials = require('./notebook/materials');
const notebook_export = require('./notebook/export');
const updates = require('./updates');
const addonSkill = require('./addonSkill');
const openFiles = require('./openFiles');
const backup = require('./backup');

function createIpcRegistry(ipcMain, { onHandlerError } = {}) {
  const channels = [];
  return {
    channels,
    handle(channel, fn) {
      if (channels.includes(channel)) throw new Error(`Duplicate IPC channel registration: ${channel}`);
      channels.push(channel);
      ipcMain.handle(channel, onHandlerError ? wrapHandler(channel, fn, onHandlerError) : fn);
    },
  };
}

// Logs thrown errors and { success: false, message } envelopes, then returns the original result unchanged.
// Sync handlers stay sync so direct callers (tests) observe identical behavior.
function wrapHandler(channel, fn, onHandlerError) {
  const inspect = (result) => {
    if (result && typeof result === 'object' && result.success === false && result.message) {
      onHandlerError(channel, result.message);
    }
    return result;
  };
  return (...args) => {
    let result;
    try {
      result = fn(...args);
    } catch (err) {
      onHandlerError(channel, err);
      throw err;
    }
    if (result && typeof result.then === 'function') {
      return result.then(inspect, (err) => {
        onHandlerError(channel, err);
        throw err;
      });
    }
    return inspect(result);
  };
}

function registerAllIpc(ctx) {
  const registry = createIpcRegistry(ctx.ipcMain, { onHandlerError: ctx.onHandlerError });
  const scoped = { ...ctx, ipcMain: registry };
  window.register(scoped);
  settings.register(scoped);
  theme.register(scoped);
  moodle_core.register(scoped);
  moodle_assign.register(scoped);
  moodle_content.register(scoped);
  moodle_social.register(scoped);
  moodle_activities.register(scoped);
  files.register(scoped);
  tasks.register(scoped);
  calendars.register(scoped);
  moodle_mcp.register(scoped);
  schedule.register(scoped);
  ctx.addonHost?.registerIpc(registry);
  addonSkill.register(scoped);
  openFiles.register(scoped);
  backup.register(scoped);
  study.register(scoped);
  studyExport.register(scoped);
  studyTrash.register(scoped);
  vault.register(scoped);
  notifier.register(scoped);
  topbar.register(scoped);
  coderunner.register(scoped);
  companion.register(scoped);
  dashboard.register(scoped);
  kipPet.register(scoped);
  shortcuts.register(scoped);
  notebook_tree.register(scoped);
  notebook_pages.register(scoped);
  notebook_journal.register(scoped);
  notebook_transfer.register(scoped);
  notebook_recall.register(scoped);
  notebook_materials.register(scoped);
  notebook_export.register(scoped);
  updates.register(scoped);
  return registry.channels;
}

module.exports = { registerAllIpc, createIpcRegistry };
