'use strict';

// Who is writing right now. The stores don't take an origin argument, so the caller wraps the write:
// run({ origin: 'addon:<id>' }, () => store.createTodo(...)). Origins: user | mcp | addon:<id> | import |
// notes-sync | reminder | system. `checked` is true only for a write that went through the beforeSave checks first; the desktop
// app checks the others once they are saved.
const { AsyncLocalStorage } = require('async_hooks');

const storage = new AsyncLocalStorage();
let processDefault = { origin: 'user', checked: false };

function current() {
  return { ...processDefault, ...(storage.getStore() || {}) };
}

function run(patch, fn) {
  return storage.run({ ...current(), ...patch }, fn);
}

/** The stand-alone MCP process calls this once, so its writes are marked as coming from an AI tool. */
function setProcessDefault(patch) {
  processDefault = { ...processDefault, ...patch };
}

module.exports = { current, run, setProcessDefault };
