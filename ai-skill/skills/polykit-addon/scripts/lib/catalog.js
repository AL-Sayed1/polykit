'use strict';

// The exact addon API (references/api.json, generated from PolyKit's source) and lookups on it.
const path = require('path');

const API = require(path.join(__dirname, '..', '..', 'references', 'api.json'));

// Members whose value is an open object: anything below them is allowed (not checked).
const OPEN = {
  main: ['api.manifest', 'api.electron'],
  app: [],
  window: ['api.themes'],
  mcp: ['opts.server', 'opts.z', 'opts.annotations', 'opts.addon'],
};

const CONTEXT_FILE = {
  main: 'the main module (manifest "main")',
  app: 'app scripts (manifest "renderer.scripts")',
  window: 'Kip window scripts (manifest "windows")',
  mcp: 'the MCP module (manifest "mcp")',
};

const members = (ctx) => API.contexts[ctx].members;
const paths = (ctx) => members(ctx).map((m) => m.path);
/** The member a chain uses: "api.notes.get.then" is api.notes.get. */
function find(ctx, chain) {
  const parts = chain.split('.');
  for (let i = parts.length; i >= 2; i -= 1) {
    const found = members(ctx).find((m) => m.path === parts.slice(0, i).join('.'));
    if (found) return found;
  }
  return null;
}

// Members PolyKit 4.0 removed, and what to use instead.
const REMOVED = [
  ['api.moodle', 'PolyKit has no built-in Moodle client. Reach your own site with api.net from your main module, or use what an installed addon provides through api.capabilities.'],
  ['api.moodleHub', 'Use api.hub.addTab: the tab shows in the LMS addon\'s hub.'],
  ['api.completeMoodleLogin', 'An LMS addon owns its sign-in now. Register your own account card with api.accounts.register.'],
  ['api.login', 'An LMS addon owns its sign-in now. Register your own account card with api.accounts.register.'],
];
const removed = (chain) => REMOVED.find(([p]) => chain === p || chain.startsWith(`${p}.`))?.[1] || null;

function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

/** The closest names to `wrong` among `options`, best first. */
function suggest(wrong, options, max = 3) {
  const w = String(wrong).toLowerCase();
  return options
    .map((o) => {
      const last = o.split('.').pop().toLowerCase();
      const wl = w.split('.').pop();
      const d = Math.min(levenshtein(w, o.toLowerCase()), levenshtein(wl, last) + (o.toLowerCase().startsWith(w.split('.').slice(0, -1).join('.')) ? 0 : 2));
      return { o, d };
    })
    .filter((x) => x.d <= Math.max(2, Math.floor(w.length / 4)))
    .sort((a, b) => a.d - b.d)
    .slice(0, max)
    .map((x) => x.o);
}

/**
 * Checks a member chain like "api.views.add" (with the root renamed to "api") against one context.
 * Returns null when it exists, or { message, suggestions, otherContext } when it does not.
 */
function lookup(ctx, chain) {
  const known = paths(ctx);
  const root = ctx === 'mcp' ? 'opts' : 'api';
  const parts = chain.split('.');
  const gone = removed(chain);
  if (gone) return { message: `${chain} was removed in PolyKit 4.0`, suggestions: [], removed: gone, otherContext: [], root };
  for (let i = 2; i <= parts.length; i += 1) {
    const sub = parts.slice(0, i).join('.');
    if (OPEN[ctx].includes(sub)) return null;
    const exact = known.includes(sub);
    const isParent = known.some((p) => p.startsWith(`${sub}.`));
    if (!exact && !isParent) {
      const other = Object.keys(API.contexts).filter((c) => c !== ctx && paths(c).some((p) => p === sub || p.startsWith(`${sub}.`)));
      return {
        message: `${sub} is not part of the ${ctx} API (${CONTEXT_FILE[ctx]})`,
        // Compare with names at the same depth (api.veiws → api.views), not only with full paths.
        suggestions: suggest(sub, [...new Set(known.filter((p) => p.split('.').length >= i).map((p) => p.split('.').slice(0, i).join('.')))]),
        otherContext: other,
        root,
      };
    }
    if (exact && !isParent) return null; // a leaf: what follows is the value's own members (string methods, element methods…)
  }
  return null;
}

function member(ctx, p) {
  return members(ctx).find((m) => m.path === p) || null;
}

/** Search across every context: by path or words in the summary. */
function search(query, ctx = null) {
  const q = String(query || '').toLowerCase().trim();
  const out = [];
  for (const [name, c] of Object.entries(API.contexts)) {
    if (ctx && name !== ctx) continue;
    for (const m of c.members) {
      const hay = `${m.path} ${m.summary} ${m.details || ''}`.toLowerCase();
      if (!q || q.split(/\s+/).every((w) => hay.includes(w))) out.push({ context: name, ...m });
    }
  }
  return out;
}

module.exports = { API, OPEN, CONTEXT_FILE, lookup, member, members, paths, search, suggest, levenshtein, removed, find };
