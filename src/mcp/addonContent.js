'use strict';

// The content API for addon MCP modules, limited by the annotations of the tool that is running: any tool may read,
// writing needs `readOnlyHint: false`, removing also needs `destructiveHint: true`. PolyKit's own tools run their
// writes through here too, so changes are recorded as coming from an AI tool and checked by addons' beforeSave.
const { AsyncLocalStorage } = require('async_hooks');
const context = require('../services/content/context');
const { createContentApi } = require('../services/content/api');
const { createChangeJournal } = require('../services/content/journal');
const { createTodoStore } = require('../services/todoStore');
const { todayStores } = require('../services/content/today');
const { createSharedData } = require('../main/sharedData');
const { createContentSnapshot } = require('../services/content/snapshot');

const toolScope = new AsyncLocalStorage();

/** The members of `opts` for one addon's MCP module. */
function contentForAddon(addonId, ctx, deps, dataDir) {
  let todos = null;
  let today = null;
  let timetable = null;
  let journal = null;
  const stores = {
    study: ctx.stores.studyDeckStore,
    notebook: ctx.stores.notebookStore,
    cardSync: ctx.stores.cardSync,
    tasks: () => (todos = todos || createTodoStore({ dataDir: dataDir() })),
    today: () => (today = today || todayStores(dataDir()))(),
    timetable: () => (timetable = timetable || createSharedData({ store: { getUserDataDir: dataDir } })),
  };
  const guard = (op) => {
    if (op === 'read') return;
    const tool = toolScope.getStore();
    if (!tool) throw new Error('Data can only be changed while one of your tools is running');
    if (!tool.write) throw new Error('This tool is marked read-only: give it annotations.WRITE_ANNOTATIONS to change data');
    if (op === 'remove' && !tool.remove) {
      throw new Error('Removing needs a tool with annotations.DESTRUCTIVE_WRITE_ANNOTATIONS');
    }
  };
  const lazyJournal = {
    cursor: () => (journal = journal || createChangeJournal({ dataDir: dataDir() })).cursor(),
    since: (...args) => (journal = journal || createChangeJournal({ dataDir: dataDir() })).since(...args),
  };
  let copies = null;
  const snapshot = { beforeWrite: (id) => (copies = copies || createContentSnapshot({ dataDir: dataDir() })).beforeWrite(id) };
  return createContentApi({ addonId, stores, gateway: deps.contentGateway || null, journal: lazyJournal, guard, snapshot });
}

/**
 * opts.polykit.call may not do more than the addon tool making the call: a PolyKit tool that writes needs a tool that
 * may write, one that can destroy needs a destructive one. Outside a tool there is nothing to take the access from.
 */
function assertMayCall(name, annotations) {
  const tool = toolScope.getStore();
  if (!tool) throw new Error('polykit.call works only while one of your tools is running');
  if (annotations?.readOnlyHint === true) return;
  if (!tool.write) throw new Error(`${name} changes data: give your read-only tool annotations.WRITE_ANNOTATIONS`);
  if (annotations?.destructiveHint !== false && !tool.remove) {
    throw new Error(`${name} can remove or overwrite data: your tool needs annotations.DESTRUCTIVE_WRITE_ANNOTATIONS`);
  }
}

/** Runs a tool's handler with the access its annotations give, and its writes marked as the addon's. */
function scopedHandler(addonId, annotations, handler) {
  const write = annotations?.readOnlyHint === false;
  const remove = write && annotations?.destructiveHint === true;
  return (args, extra) => toolScope.run({ write, remove }, () => context.run({ origin: `addon:${addonId}` }, () => handler(args, extra)));
}

/** Registers one module's tools with `register()`, each scoped by its annotations. */
function withScopedTools(server, addonId, register) {
  const original = server.registerTool;
  server.registerTool = (name, config, handler) =>
    original.call(server, name, config, scopedHandler(addonId, config?.annotations, handler));
  try {
    register();
  } finally {
    server.registerTool = original;
  }
}

/** A PolyKit tool's run: origin "mcp", unless an addon tool is the one calling it. */
function asMcp(fn) {
  const origin = context.current().origin;
  return context.run({ origin: origin.startsWith('addon:') ? origin : 'mcp' }, fn);
}

/**
 * Addons' beforeSave checks for a PolyKit tool's write (desktop app only). Returns the item as the checks left it
 * and pushes their problem messages into `warnings`; a refusal throws.
 */
async function checkSave(deps, kind, item, warnings) {
  const gateway = deps.contentGateway;
  if (!gateway?.has(kind)) return item;
  const res = await gateway.run(kind, item, { origin: context.current().origin });
  if (warnings) warnings.push(...res.problems.map((p) => (typeof p === 'string' ? p : p.message)).filter(Boolean));
  return res.item;
}

module.exports = { assertMayCall, contentForAddon, withScopedTools, asMcp, checkSave };
