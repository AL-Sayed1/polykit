'use strict';

// Where addons PolyKit can install for you are listed (format 1: see handover.md). A source is one https address: a
// repository's addons.json, or an index that links to several. The only source today is PolyKit's official index
// (official-addons.json); nothing lets a person add another yet. No list ships in the app: a source is fetched when its
// catalog is opened, and only versions this PolyKit can run are offered. A download must match the SHA-256 its list
// gives; src/main/addonHost.js then stages it like a picked file.
const crypto = require('crypto');
const { REPO } = require('../shared/projectMeta');
const { satisfiesPolykitVersion } = require('./addonPackage');
const { compareVersions } = require('./updates');

/** `autoUpdate` is for sources a person will be able to switch on; nothing updates by itself today. */
const OFFICIAL_SOURCE = Object.freeze({
  id: 'official',
  name: 'PolyKit official addons',
  url: `https://raw.githubusercontent.com/${REPO.slug}/main/official-addons.json`,
  official: true,
  autoUpdate: false,
});

const FORMAT = 1;
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_CATALOG_BYTES = 8 * 1024 * 1024;
const MAX_LOGO_CHARS = 400 * 1024;
const MAX_REPOSITORIES = 30;
const OTHER = 'Miscellaneous';
const HEADERS = { 'User-Agent': 'PolyKit' };
const NO_LIST = 'Could not load the addon list. Check your connection and try again.';

const text = (value, max = 500) => (typeof value === 'string' ? value.slice(0, max) : '');
const https = (value) => (/^https:\/\/[^\s"'<>]+$/.test(text(value, 1000)) ? value : '');

/** The newest version of an entry that this PolyKit can run and that says exactly what to download, or null. */
function bestVersion(versions, appVersion) {
  return (Array.isArray(versions) ? versions : [])
    .map((v) => ({
      version: text(v?.version, 40),
      polykit: text(v?.polykit, 40),
      url: https(v?.url),
      sha256: text(v?.sha256, 64).toLowerCase(),
      size: Number(v?.size) || 0,
    }))
    .filter((v) => v.version && v.url && /^[0-9a-f]{64}$/.test(v.sha256) && v.size <= MAX_BYTES && satisfiesPolykitVersion(v.polykit, appVersion))
    .sort((a, b) => compareVersions(b.version, a.version))[0] || null;
}

/** One entry as `{ listing, file }`: what the page may show and what installing downloads. Null when unusable. */
function entryOf(raw, repository, appVersion) {
  const id = text(raw?.id, 40);
  const name = text(raw?.name, 80);
  const best = bestVersion(raw?.versions, appVersion);
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(id) || !name || !best) return null;
  const logo = text(raw?.logo, MAX_LOGO_CHARS + 1);
  const listing = {
    id,
    name,
    category: text(raw?.category, 40) || OTHER,
    summary: text(raw?.summary),
    homepage: https(raw?.homepage),
    logo: logo.length <= MAX_LOGO_CHARS && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(logo) ? logo : '',
    version: best.version,
    polykit: best.polykit,
    download: best.url,
    repository,
    facts: (Array.isArray(raw?.facts) ? raw.facts : []).slice(0, 12)
      .map((f) => ({ id: text(f?.id, 40), title: text(f?.title, 200), detail: text(f?.detail), tone: text(f?.tone, 20) })),
  };
  return { listing, file: best };
}

function createAddonSources({ appVersion = '0.0.0', sources = [OFFICIAL_SOURCE], fetchImpl = (...args) => globalThis.fetch(...args), timeoutMs = 60000 } = {}) {
  /** source id → Map(addon id → entry), from the last fetch. */
  const known = new Map();

  const sourceOf = (id) => {
    const source = sources.find((s) => s.id === id);
    if (!source || !https(source.url)) throw new Error('That addon list is not one PolyKit knows.');
    return source;
  };

  const get = async (url, failure) => {
    const res = await fetchImpl(url, { headers: HEADERS, signal: AbortSignal.timeout(timeoutMs) }).catch(() => null);
    // A redirect must not end somewhere without https.
    if (!res?.ok || (res.url && !https(res.url))) throw new Error(failure);
    return res;
  };

  /** One list file, parsed: an index (`repositories`) or a repository's list (`addons`). */
  async function read(url) {
    const body = await (await get(url, NO_LIST)).text();
    let json = null;
    try {
      if (body.length <= MAX_CATALOG_BYTES) json = JSON.parse(body);
    } catch {
      // reported below
    }
    if (json?.format !== FORMAT || !(Array.isArray(json.addons) || Array.isArray(json.repositories))) throw new Error(NO_LIST);
    return json;
  }

  /**
   * Asks for the lists again, so the catalog shows what the source offers now. A repository that cannot be read is left
   * out and named in `missing`; when two list one id, the first wins.
   */
  async function catalog(sourceId = OFFICIAL_SOURCE.id) {
    const source = sourceOf(sourceId);
    const top = await read(source.url);
    let lists = [{ url: source.url, json: top }];
    const missing = [];
    if (Array.isArray(top.repositories)) {
      const urls = top.repositories.slice(0, MAX_REPOSITORIES).filter((url) => https(url));
      const answers = await Promise.all(urls.map((url) => read(url).then((json) => ({ url, json }), () => ({ url, json: null }))));
      // An index does not link to another index.
      lists = answers.filter((l) => Array.isArray(l.json?.addons));
      missing.push(...answers.filter((l) => !Array.isArray(l.json?.addons)).map((l) => l.url));
      if (urls.length && !lists.length) throw new Error(NO_LIST);
    }
    const entries = new Map();
    for (const { url, json } of lists) {
      const repository = { url, name: text(json.name, 80) };
      for (const raw of json.addons) {
        const entry = entryOf(raw, repository, appVersion);
        if (entry && !entries.has(entry.listing.id)) entries.set(entry.listing.id, entry);
      }
    }
    // Each addon's own listing names its category. An index only sets the order of the ones it knows; a category it
    // does not list yet joins after them (before Miscellaneous), so a new kind of addon shows without editing the index.
    const fixed = (Array.isArray(top.categories) ? top.categories : []).map((c) => text(c, 40)).filter(Boolean);
    const categories = fixed.filter((c) => c !== OTHER);
    for (const { listing } of entries.values()) {
      if (listing.category !== OTHER && !categories.includes(listing.category)) categories.push(listing.category);
    }
    if (fixed.includes(OTHER) || [...entries.values()].some((e) => e.listing.category === OTHER)) categories.push(OTHER);
    known.set(source.id, entries);
    return {
      source: { id: source.id, name: source.name, official: Boolean(source.official) },
      categories,
      addons: [...entries.values()].map((e) => e.listing),
      missing,
    };
  }

  /** The file a source lists for an addon: `{ bytes, version }`, checked against the list's SHA-256. */
  async function download(sourceId, addonId) {
    if (!known.has(sourceOf(sourceId).id)) await catalog(sourceId);
    const entry = known.get(sourceId).get(String(addonId));
    if (!entry) throw new Error('That addon is not on the list.');
    const { name } = entry.listing;
    const res = await get(entry.file.url, `Could not download ${name}. Check your connection and try again.`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > MAX_BYTES) throw new Error(`${name} is larger than 20 MB.`);
    if (crypto.createHash('sha256').update(bytes).digest('hex') !== entry.file.sha256) {
      throw new Error(`The download of ${name} does not match the addon list. Try again later.`);
    }
    return { bytes, version: entry.file.version };
  }

  return { catalog, download };
}

module.exports = { createAddonSources, OFFICIAL_SOURCE, FORMAT };
