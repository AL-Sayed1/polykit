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

const moodleNames = () => [...API.moodleClient.methods.map((m) => m.name), ...API.moodleClient.properties];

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
  for (let i = 2; i <= parts.length; i += 1) {
    const sub = parts.slice(0, i).join('.');
    if (OPEN[ctx].includes(sub)) return null;
    if (ctx === 'main' && sub === 'api.moodle' && parts.length > 2) {
      const name = parts[2];
      if (known.includes(`api.moodle.${name}`) || moodleNames().includes(name)) return null;
      // Standard object members of the client (toString, then, ...) are not interesting.
      const sugg = suggest(name, [...known.filter((p) => p.startsWith('api.moodle.')).map((p) => p.split('.')[2]), ...moodleNames()]).map((s) => `api.moodle.${s}`);
      return { message: `api.moodle.${name} does not exist on PolyKit's Moodle client`, suggestions: sugg };
    }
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
  if (!ctx || ctx === 'main') {
    for (const fn of API.moodleClient.methods) {
      const hay = `api.moodle.${fn.name} ${fn.params}`.toLowerCase();
      if (q && q.split(/\s+/).every((w) => hay.includes(w))) out.push({ context: 'main', path: `api.moodle.${fn.name}`, ts: `${fn.name}(${fn.params})`, summary: fn.changesMoodle ? 'Moodle client method (changes Moodle: only from a clear button press).' : 'Moodle client method. See references/moodle-client.md.' });
    }
  }
  return out;
}

module.exports = { API, OPEN, CONTEXT_FILE, lookup, member, members, paths, search, suggest, levenshtein, moodleNames, find };
