'use strict';

// polykit:// links.
//   polykit://open/<kind>/<id>[#anchor]       goes to a note, day, notebook, deck, card, task, page or cited document;
//                                             no question asked
//   polykit://addon/<addon id>/<path>?<query> goes to that addon's api.links.handle — after the person agrees, unless
//                                             they said to always allow that addon's links
//   polykit://store[/<addon id>]              opens the addon store, at that addon
//   polykit://repository?url=<link>           shows what is in an addon repository; the person decides whether to add it
// A link only ever carries strings. It can't run a command, open a file or change anything by itself.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeJsonAtomic } = require('../services/storage/atomicJson');
const { readRepositoryLink } = require('../services/addonSources');

const SCHEME = 'polykit';
const OPEN_KINDS = ['page', 'journal', 'notebook', 'deck', 'card', 'task', 'view', 'source'];
const ADDON_ID_RE = /^[a-z][a-z0-9-]{1,39}$/;
const MAX_URL = 2048;
const MAX_WAITING = 20;
const ALLOWED_FILE = 'deep_links.json';

const allowedFile = (dataDir) => path.join(dataDir, ALLOWED_FILE);

/** The addons whose links run without asking. */
function linksAllowed(dataDir) {
  try {
    const list = JSON.parse(fs.readFileSync(allowedFile(dataDir), 'utf8')).allowed;
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

const writeAllowed = (dataDir, list) => writeJsonAtomic(allowedFile(dataDir), { allowed: list }, { pretty: true });

/** Ask again before this addon's next link: the person revoked it, or the addon was removed. */
function forgetLinks(dataDir, addonId) {
  const list = linksAllowed(dataDir);
  if (list.includes(addonId)) writeAllowed(dataDir, list.filter((id) => id !== addonId));
}

/** The link's meaning, or null when it is not one PolyKit understands. */
function parseLink(raw) {
  if (typeof raw !== 'string' || raw.length > MAX_URL) return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== `${SCHEME}:`) return null;
  let parts;
  try {
    parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  if (url.hostname === 'open') {
    const [kind, id, ...rest] = parts;
    if (!OPEN_KINDS.includes(kind) || !id || rest.length || !/^[\w:.-]{1,120}$/.test(id)) return null;
    const anchor = url.hash ? url.hash.slice(1) : '';
    if (anchor && !/^[\w:.-]{1,120}$/.test(anchor)) return null;
    return { type: 'open', target: { kind, id, ...(anchor ? { anchor } : {}) } };
  }
  if (url.hostname === 'store') {
    const [addon = '', ...rest] = parts;
    return rest.length || (addon && !ADDON_ID_RE.test(addon)) ? null : { type: 'store', target: { addon } };
  }
  if (url.hostname === 'repository') {
    return readRepositoryLink(raw) ? { type: 'store', target: { repository: url.searchParams.get('url') } } : null;
  }
  if (url.hostname === 'addon') {
    const [addonId, ...rest] = parts;
    // A decoded part holding a slash would add segments the check below never saw.
    if (!ADDON_ID_RE.test(addonId || '') || rest.some((p) => p === '..' || p === '.' || /[\\/]/.test(p))) return null;
    return { type: 'addon', addonId, path: rest.join('/'), query: Object.fromEntries(url.searchParams) };
  }
  return null;
}

const linksFromArgv = (argv = []) => argv.filter((a) => typeof a === 'string' && a.toLowerCase().startsWith(`${SCHEME}://`));

/**
 * `handlerFor(addonId)` → { name, handle(request) } | null, from the addon host; `starting()` while addons are still
 * starting. Links wait here until the page says it is ready, and until the addon they are for has started.
 */
function createDeepLinks({ dataDir, handlerFor = () => null, starting = () => false, log = null } = {}) {
  const LATER = Symbol('later');
  let send = null;
  let focus = null;
  let pageReady = false;
  let waiting = [];
  const asked = new Map(); // token -> parsed addon link

  const dir = () => (typeof dataDir === 'function' ? dataDir() : dataDir);
  const allowed = () => linksAllowed(dir());
  const allowAlways = (addonId) => writeAllowed(dir(), [...new Set([...allowed(), addonId])]);

  function run(link, handler) {
    Promise.resolve()
      .then(() => handler.handle({ path: link.path, query: { ...link.query } }))
      .catch((err) => log?.warn?.('addons', `${link.addonId}: a link handler failed`, err?.message || err));
  }

  /** What the page should do with a link now. */
  function resolve(link) {
    if (link.type === 'open' || link.type === 'store') return { type: link.type, target: link.target };
    const handler = handlerFor(link.addonId);
    if (!handler && starting()) return LATER;
    if (!handler) return { type: 'notice', message: `Nothing here opens links for "${link.addonId}". Is that addon installed and on?` };
    if (allowed().includes(link.addonId)) {
      run(link, handler);
      return null;
    }
    const token = crypto.randomUUID();
    asked.set(token, link);
    if (asked.size > MAX_WAITING) asked.delete(asked.keys().next().value);
    const query = Object.entries(link.query).map(([k, v]) => `${k}: ${v}`).join(', ');
    return { type: 'confirm', token, name: handler.name, path: link.path.slice(0, 200), query: query.slice(0, 300) };
  }

  const keep = (link) => {
    if (waiting.length < MAX_WAITING) waiting.push(link);
  };

  /** What can be done with the waiting links now; the rest keep waiting. */
  function drain() {
    const queue = waiting;
    waiting = [];
    return queue.map((link) => {
      const out = resolve(link);
      if (out !== LATER) return out;
      keep(link);
      return null;
    }).filter(Boolean);
  }

  function deliver(link) {
    const out = resolve(link);
    if (out === LATER) keep(link);
    else if (out) send?.(out);
  }

  /** A link from the system. Unknown ones are answered with a notice. */
  function add(raw) {
    const link = parseLink(raw) || { type: 'bad' };
    const known = link.type === 'bad' ? null : link;
    focus?.();
    if (!pageReady || !send) {
      if (known) keep(known);
      return;
    }
    if (known) deliver(known);
    else send({ type: 'notice', message: 'PolyKit does not understand that link.' });
  }

  function connect(options = {}) {
    if ('send' in options) send = options.send;
    if ('focus' in options) focus = options.focus;
  }

  /** The page is listening: what arrived before. */
  function ready() {
    pageReady = true;
    return drain();
  }

  /** The window closed or is loading another page: links wait for it to say it is ready again. */
  function pageGone() {
    pageReady = false;
  }

  /** Addons finished starting: links that waited for one of them go on. */
  function flush() {
    if (pageReady) for (const out of drain()) send?.(out);
  }

  function answer(token, ok, always) {
    const link = asked.get(String(token));
    asked.delete(String(token));
    const handler = link && handlerFor(link.addonId);
    if (!handler || !ok) return false;
    if (always) allowAlways(link.addonId);
    run(link, handler);
    return true;
  }

  return { add, addFromArgv: (argv) => linksFromArgv(argv).forEach(add), connect, ready, pageGone, flush, answer };
}

module.exports = { createDeepLinks, parseLink, linksFromArgv, linksAllowed, forgetLinks, SCHEME };
