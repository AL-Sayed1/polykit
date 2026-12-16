'use strict';

// beforeSave hooks. Addons register checks that run in the desktop app before a card, deck, task or note is saved.
// A check may change the item and report problems; it may refuse only writes that did not come from the person
// (addon, MCP, import). A check that throws or is slow is skipped, and switched off for the session after 3 failures.
const HOOK_TIMEOUT_MS = 250;
const TOTAL_TIMEOUT_MS = 1000;
const MAX_FAILURES = 3;
const KINDS = ['card', 'deck', 'task', 'page'];

class RefusedError extends Error {
  constructor(problems) {
    super(problems.join(' ') || 'An addon refused this change.');
    this.name = 'RefusedError';
    this.code = 'REFUSED';
    this.problems = problems;
  }
}

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

const clone = (value) => (value === undefined ? value : structuredClone(value));

function createSaveGateway({ onDisabled, log = () => {} } = {}) {
  const hooks = [];

  /** filter: { types?: string[] } (card types). Returns a function that removes the hook. */
  function register(addonId, kind, filter, fn) {
    if (!KINDS.includes(kind)) throw new Error(`beforeSave is offered for: ${KINDS.join(', ')}`);
    if (typeof fn !== 'function') throw new Error('beforeSave needs a function');
    const types = Array.isArray(filter?.types) ? filter.types.map(String) : null;
    const hook = { addonId, kind, types, fn, failures: 0, off: false };
    hooks.push(hook);
    hooks.sort((a, b) => a.addonId.localeCompare(b.addonId));
    return () => {
      const at = hooks.indexOf(hook);
      if (at >= 0) hooks.splice(at, 1);
    };
  }

  const has = (kind) => hooks.some((h) => h.kind === kind && !h.off);

  /** { item, problems }. Throws RefusedError when a hook refuses a write that may be refused. */
  async function run(kind, item, { origin = 'user', transform = true, refusable = true } = {}) {
    const problems = [];
    let current = item;
    if (!has(kind)) return { item: current, problems };
    const deadline = Date.now() + TOTAL_TIMEOUT_MS;
    for (const hook of [...hooks]) {
      if (hook.kind !== kind || hook.off) continue;
      if (hook.types && !hook.types.includes(current?.type)) continue;
      const budget = Math.min(HOOK_TIMEOUT_MS, deadline - Date.now());
      if (budget <= 0) break;
      try {
        const result = await withTimeout(Promise.resolve().then(() => hook.fn(clone(current), { origin })), budget);
        hook.failures = 0;
        if (!result) continue;
        const found = Array.isArray(result.problems) ? result.problems.map((p) => String(p).slice(0, 300)).slice(0, 10) : [];
        problems.push(...found.map((p) => `${hook.addonId}: ${p}`));
        if (result.refuse && refusable && origin !== 'user') throw new RefusedError(problems.length ? problems : [`${hook.addonId} refused this change.`]);
        if (transform && result.item && typeof result.item === 'object') current = { ...result.item, id: current.id };
      } catch (err) {
        if (err instanceof RefusedError) throw err;
        hook.failures += 1;
        log(`${hook.addonId}: beforeSave failed: ${err?.message || err}`);
        if (hook.failures >= MAX_FAILURES) {
          hook.off = true;
          onDisabled?.(hook.addonId, `beforeSave (${kind}) was switched off after ${MAX_FAILURES} failures`);
        }
      }
    }
    return { item: current, problems };
  }

  return { register, run, has };
}

/** `patch` with whatever the checks changed about `current`, so a hook's edit is not lost. */
function checkedPatch(current, patch, checked) {
  const out = { ...patch };
  for (const [key, value] of Object.entries(checked)) {
    if (key !== 'id' && JSON.stringify(value) !== JSON.stringify(current?.[key])) out[key] = value;
  }
  return out;
}

module.exports = { checkedPatch, createSaveGateway, RefusedError, HOOK_TIMEOUT_MS, TOTAL_TIMEOUT_MS, MAX_FAILURES };
