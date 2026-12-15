'use strict';

const path = require('path');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { buildToolContext } = require('./context');
const { TOOL_MODULES } = require('./toolManifest');
const configStore = require('../services/configStore');
const { describeToolResult, recordActivity, touchHeartbeat } = require('../services/mcpActivity');
const { z } = require('zod');
const { registerTool, describeActions } = require('./lib/actionTool');
const annotations = require('./annotations');
const { listAddonMcpModules, readTasks, readDecks, readDeck, readAddonDataJson } = require('../main/addonHost');

const PACKAGE_VERSION = (() => {
  try {
    return String(require('../../package.json').version || '0.0.0');
  } catch {
    return '0.0.0';
  }
})();

const registeredToolNames = new WeakMap();

/** Installed addons may bring their own tools (manifest `mcp`); a broken addon never stops the server. */
function registerAddonTools(server, ctx, deps) {
  let modules = [];
  try {
    if (typeof deps.addonMcpModules === 'function') modules = deps.addonMcpModules();
    else if (deps.loadAddons !== false) modules = listAddonMcpModules(ctx.dataDir || configStore.getUserDataDir(), { appVersion: PACKAGE_VERSION });
  } catch {
    modules = [];
  }
  for (const mod of modules || []) {
    try {
      const addonModule = require(mod.file);
      if (typeof addonModule.register === 'function') {
        const dataDir = () => ctx.dataDir || configStore.getUserDataDir();
        const addonDataDir = path.join(dataDir(), 'addon-data', mod.id);
        const tasks = { list: () => readTasks(dataDir) };
        const study = {
          decks: () => readDecks(dataDir, deps.studyDeckStore || null),
          deck: (deckId) => readDeck(dataDir, deckId, deps.studyDeckStore || null),
        };
        const data = {
          dir: addonDataDir,
          readJson: (file, fallback = null) => readAddonDataJson(addonDataDir, file, fallback),
        };
        const html = {
          parse: (markup) => require('cheerio').load(String(markup || '')),
        };
        // A fresh copy on every read: a module can neither change the snapshot nor see PolyKit's own tool context.
        const campusData = { read: () => structuredClone(ctx.readCampusSnapshot() || null) };
        addonModule.register({ server, z, addon: { id: mod.id, name: mod.name }, data, html, tasks, study, campusData, registerTool, describeActions, annotations });
      }
    } catch (err) {
      console.error(`[PolyKit MCP] Addon ${mod.id} could not add its tools: ${err?.message || err}`);
    }
  }
}

function registerPolykitTools(server, deps = {}) {
  const ctx = buildToolContext(deps);
  for (const mod of TOOL_MODULES) mod.register(server, ctx);
  registerAddonTools(server, ctx, deps);
}

/** Leaves a note for the desktop app after a tool that changed something. Never affects the tool's result. */
function announced(name, handler, deps) {
  return async (args, extra) => {
    const result = await handler(args, extra);
    const note = describeToolResult(name, args, result);
    try {
      const deckFile = deps.studyDeckStore?.filePath;
      const dir = deps.dataDir || (deckFile ? path.dirname(deckFile) : configStore.getUserDataDir());
      if (note) recordActivity(dir, note);
      else touchHeartbeat(dir);
    } catch {
      // best effort
    }
    return result;
  };
}

function createPolykitMcpServer(deps = {}) {
  const srv = new McpServer({
    name: 'PolyKit',
    version: PACKAGE_VERSION,
  });
  const toolNames = [];
  const originalRegister = srv.registerTool.bind(srv);
  srv.registerTool = (name, config, handler) => {
    toolNames.push(name);
    return originalRegister(name, config, announced(name, handler, deps));
  };
  registerPolykitTools(srv, deps);
  srv.registerTool = originalRegister;
  registeredToolNames.set(srv, toolNames);
  return srv;
}

function listRegisteredToolNames(srv) {
  return [...(registeredToolNames.get(srv) || [])];
}

module.exports = { createPolykitMcpServer, registerPolykitTools, listRegisteredToolNames, PACKAGE_VERSION };
