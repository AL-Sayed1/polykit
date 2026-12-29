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
const { APP_VERSION: PACKAGE_VERSION } = require('../services/appVersion');
const { contentForAddon, withScopedTools, asMcp, assertMayCall } = require('./addonContent');
const { listAddonMcpModules, listAddonQuestionTypes, readTasks, readDecks, readDeck, readAddonDataJson, writeAddonDataJson, deleteAddonDataFile, addonCache } = require('../main/addonHost');

const registeredToolNames = new WeakMap();

/** Installed addons may bring their own tools (manifest `mcp`); a broken addon never stops the server. */
/**
 * PolyKit's own tools for addon tools to use: list() names them, call(name, args) runs one with the same checks and
 * the same result an AI client gets, limited by the calling tool's own annotations. The result is the tool's JSON
 * payload; a failed call throws an Error whose message is the tool's error. Other addons' tools are not here.
 */
function coreToolsFor(coreTools, deps) {
  return Object.freeze({
    list: () => [...coreTools.keys()].sort(),
    async call(name, args = {}) {
      const tool = coreTools.get(String(name || ''));
      if (!tool) throw new Error(`PolyKit has no tool "${name}". Its tools: ${[...coreTools.keys()].sort().join(', ')}`);
      assertMayCall(tool.name, tool.config?.annotations);
      const schema = tool.config?.inputSchema;
      const input = schema && typeof schema.parse === 'function' ? schema.parse(args ?? {}) : schema && typeof schema === 'object' ? z.object(schema).parse(args ?? {}) : args ?? {};
      const res = await announced(tool.name, tool.handler, deps)(input, {});
      const text = Array.isArray(res?.content) ? res.content.find((c) => c?.type === 'text')?.text : undefined;
      let payload = res;
      if (typeof text === 'string') {
        try {
          payload = JSON.parse(text);
        } catch {
          payload = text;
        }
      }
      if (res?.isError) {
        const err = new Error(String(payload?.error || text || `${name} failed`));
        err.result = payload;
        throw err;
      }
      return payload;
    },
  });
}

function registerAddonTools(server, ctx, deps, coreTools = new Map()) {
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
          writeJson: (file, value) => writeAddonDataJson(addonDataDir, file, value),
          deleteFile: (file) => deleteAddonDataFile(addonDataDir, file),
        };
        const cache = addonCache(dataDir(), mod.id);
        const html = {
          parse: (markup) => require('cheerio').load(String(markup || '')),
        };
        // A fresh copy on every read: a module can neither change the snapshot nor see PolyKit's own tool context.
        const sharedData = { read: () => structuredClone(ctx.readSharedSnapshot() || null) };
        const polykit = coreToolsFor(coreTools, deps);
        // Notes, decks, cards, tasks and the rest: what a tool may do follows its annotations.
        const content = contentForAddon(mod.id, ctx, deps, dataDir);
        const opts = {
          server,
          z,
          addon: { id: mod.id, name: mod.name },
          data,
          cache,
          html,
          study,
          sharedData,
          polykit,
          registerTool,
          describeActions,
          annotations,
          downloadManager: ctx.downloadManager || null,
          offlineVault: ctx.offlineVault || null,
          ...content,
          tasks: { ...content.tasks, ...tasks },
        };
        withScopedTools(server, mod.id, () => addonModule.register(opts));
      }
    } catch (err) {
      console.error(`[PolyKit MCP] Addon ${mod.id} could not add its tools: ${err?.message || err}`);
    }
  }
}

function registerPolykitTools(server, deps = {}) {
  const ctx = buildToolContext(deps);
  // Load declared addon question types from active/dev manifests so polykit_study_decks and
  // polykit_schema_guide expose them identically in embedded HTTP and standalone stdio modes.
  let addonQuestionTypes = [];
  try {
    if (typeof deps.addonQuestionTypes === 'function') addonQuestionTypes = deps.addonQuestionTypes() || [];
    else if (deps.loadAddons !== false) {
      addonQuestionTypes = listAddonQuestionTypes(ctx.dataDir || configStore.getUserDataDir(), { appVersion: PACKAGE_VERSION });
    }
  } catch {
    addonQuestionTypes = [];
  }
  ctx.addonQuestionTypes = Array.isArray(addonQuestionTypes) ? addonQuestionTypes : [];
  // PolyKit's own tools are noted as they register, so addon tools can call them (opts.polykit).
  const coreTools = new Map();
  const register = server.registerTool;
  server.registerTool = (name, config, handler) => {
    coreTools.set(name, { name, config, handler });
    return register.call(server, name, config, handler);
  };
  try {
    for (const mod of TOOL_MODULES) mod.register(server, ctx);
  } finally {
    server.registerTool = register;
  }
  registerAddonTools(server, ctx, deps, coreTools);
}

/** Leaves a note for the desktop app after a tool that changed something. Never affects the tool's result. */
function announced(name, handler, deps) {
  return async (args, extra) => {
    const result = await asMcp(() => handler(args, extra));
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
