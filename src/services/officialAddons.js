'use strict';

// The official addons. Their list lives in official-addons.json on PolyKit's main branch, not in the app: it is fetched
// when the person opens the catalog, and only addons this version of PolyKit can run are offered. Installing downloads
// the addon's latest GitHub release, which must match the SHA-256 digest GitHub reports for it;
// src/main/addonHost.js then stages it like a file the person picked.
const crypto = require('crypto');
const Official = require('../shared/officialAddons');
const { REPO } = require('../shared/projectMeta');
const { satisfiesPolykitVersion } = require('./addonPackage');

const CATALOG_URL = `https://raw.githubusercontent.com/${REPO.slug}/main/official-addons.json`;
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_CATALOG_BYTES = 8 * 1024 * 1024;
const MAX_LOGO_CHARS = 400 * 1024;
const HEADERS = { 'User-Agent': 'PolyKit' };
const NO_LIST = 'Could not load the addon list. Check your connection and try again.';

const text = (value, max = 500) => (typeof value === 'string' ? value.slice(0, max) : '');

/** One entry as the page may use it, or null when it is malformed or needs a newer PolyKit. */
function entryOf(raw, categories, appVersion) {
  const entry = {
    id: text(raw?.id, 40),
    name: text(raw?.name, 80),
    category: text(raw?.category, 40),
    summary: text(raw?.summary),
    repo: text(raw?.repo, 120),
    version: text(raw?.version, 40),
    polykit: text(raw?.polykit, 40),
    logo: text(raw?.logo, MAX_LOGO_CHARS + 1),
    facts: (Array.isArray(raw?.facts) ? raw.facts : []).slice(0, 12)
      .map((f) => ({ id: text(f?.id, 40), title: text(f?.title, 200), detail: text(f?.detail), tone: text(f?.tone, 20) })),
  };
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(entry.id) || !entry.name || !categories.includes(entry.category)) return null;
  if (!/^[\w-][\w.-]*\/[\w-][\w.-]*$/.test(entry.repo)) return null;
  if (entry.logo.length > MAX_LOGO_CHARS || !/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(entry.logo)) entry.logo = '';
  return satisfiesPolykitVersion(entry.polykit, appVersion) ? entry : null;
}

function createOfficialAddons({ appVersion = '0.0.0', fetchImpl = (...args) => globalThis.fetch(...args), timeoutMs = 60000 } = {}) {
  let known = null;

  const get = async (url, failure, headers = {}) => {
    const res = await fetchImpl(url, { headers: { ...HEADERS, ...headers }, signal: AbortSignal.timeout(timeoutMs) })
      .catch(() => null);
    if (!res?.ok) throw new Error(failure);
    return res;
  };

  /** Asks for the list again, so the catalog shows what is official now. */
  async function catalog() {
    const res = await get(CATALOG_URL, NO_LIST);
    const body = await res.text();
    let json = null;
    try {
      if (body.length <= MAX_CATALOG_BYTES) json = JSON.parse(body);
    } catch {
      // reported below
    }
    if (!Array.isArray(json?.categories) || !Array.isArray(json?.addons)) throw new Error(NO_LIST);
    const categories = json.categories.map((c) => text(c, 40)).filter(Boolean);
    const addons = json.addons.map((a) => entryOf(a, categories, appVersion)).filter(Boolean);
    known = { categories, addons };
    return known;
  }

  async function download(id) {
    const addon = (known || await catalog()).addons.find((a) => a.id === String(id));
    if (!addon) throw new Error('That is not an official addon.');
    const failure = `Could not download ${addon.name}. Check your connection and try again.`;
    const release = await (await get(`https://api.github.com/repos/${addon.repo}/releases/latest`, failure, { Accept: 'application/vnd.github+json' })).json();
    const asset = Official.pickAsset(addon, release?.assets || []);
    const url = String(asset?.browser_download_url || '');
    const digest = /^sha256:([0-9a-f]{64})$/i.exec(String(asset?.digest || ''));
    if (!url.startsWith(`https://github.com/${addon.repo}/releases/download/`) || !digest) {
      throw new Error(`The latest release of ${addon.name} has no file PolyKit can check.`);
    }
    if (Number(asset.size) > MAX_BYTES) throw new Error(`${addon.name} is larger than 20 MB.`);
    const bytes = Buffer.from(await (await get(url, failure)).arrayBuffer());
    if (bytes.length > MAX_BYTES) throw new Error(`${addon.name} is larger than 20 MB.`);
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== digest[1].toLowerCase()) {
      throw new Error(`The download of ${addon.name} was damaged. Try again.`);
    }
    return bytes;
  }

  return { catalog, download };
}

module.exports = { createOfficialAddons, CATALOG_URL };
