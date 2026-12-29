'use strict';

// Where addons PolyKit can install for you are listed (format 1: see handover.md). A source is one https address: a
// repository's addons.json, or an index that links to several. PolyKit's official index (official-addons.json) is always
// there; the person adds others by their link (src/main/addonStore.js keeps them). No list ships in the app, only
// versions this PolyKit can run are offered, and a download must match the SHA-256 its list gives.
const crypto = require('crypto');
const { REPO } = require('../shared/projectMeta');
const { CATEGORIES, place, repeats } = require('../shared/addonCategories');
const { satisfiesPolykitVersion, MAX_PACKAGE_BYTES, MANIFEST_LIMITS } = require('./addonPackage');
const { compareVersions } = require('./updates');

const OFFICIAL_SOURCE = Object.freeze({
  id: 'official',
  name: 'PolyKit official addons',
  url: `https://raw.githubusercontent.com/${REPO.slug}/main/official-addons.json`,
  official: true,
});

const FORMAT = 1;
const MAX_CATALOG_BYTES = 8 * 1024 * 1024;
const MAX_LOGO_CHARS = 400 * 1024;
const MAX_REPOSITORIES = 30;
const MAX_ADDONS = 300;
const MAX_VERSIONS = 12; // shown under "Earlier versions"
/** What a listing.json may hold (scripts/addon-list checks it; anything longer in a list made by hand is cut here). */
const LISTING = Object.freeze({
  category: 40, summary: 200, tags: 8, tag: 24, paragraphs: 12, paragraph: 1200, pictures: 8, pictureBytes: 1024 * 1024, caption: 120, notes: 6000,
});
const HEADERS = { 'User-Agent': 'PolyKit' };
const NO_LIST = 'Could not load the addon list. Check your connection and try again.';
const HASH = /^[0-9a-f]{64}$/;
const REPO_NAME = /^[\w-]{1,39}\/[\w.-]{1,100}$/;

const text = (value, max = 500) => (typeof value === 'string' ? value.slice(0, max) : '');
const https = (value) => (/^https:\/\/[^\s"'<>]+$/.test(text(value, 1000)) ? value : '');
const texts = (value, count, max) => (Array.isArray(value) ? value : []).map((v) => text(v, max).trim()).filter(Boolean).slice(0, count);
/** One of each tag, however it is capitalised. */
const tagList = (tags) => tags.filter((t, i) => tags.findIndex((x) => x.toLowerCase() === t.toLowerCase()) === i);
const hashOf = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

/** 'image/png', 'image/jpeg' or 'image/webp' by a file's first bytes, or ''. */
function pictureType(buf) {
  if (buf.length > 12 && buf.readUInt32BE(0) === 0x89504e47) return 'image/png';
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  return buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : '';
}

/** "owner/repo" of an address on GitHub (the site or its raw files), or ''. */
function githubRepo(url) {
  const m = /^https:\/\/(?:github\.com|raw\.githubusercontent\.com)\/([\w-]{1,39})\/([\w.-]{1,100})(?:\/|$)/i.exec(String(url || ''));
  return m ? `${m[1]}/${m[2].replace(/\.git$/i, '')}` : '';
}

/**
 * What a pasted link points to, or null: { url, repo, where }. `url` is the list to read, `repo` is "owner/repo" for one
 * on GitHub, `where` is how to call it. Takes a GitHub repository's address (any page of it), "owner/repo", the https
 * address of a list on any site, a page that has an addons.json beside it, and polykit://repository?url=<any of those>.
 */
function readRepositoryLink(input) {
  let raw = String(input || '').trim().replace(/^<|>$/g, '');
  if (!raw || raw.length > 1000 || /\s/.test(raw)) return null;
  if (/^polykit:/i.test(raw)) {
    try {
      const link = new URL(raw);
      raw = link.hostname === 'repository' ? link.searchParams.get('url') || '' : '';
    } catch {
      return null;
    }
    return /^polykit:/i.test(raw) ? null : readRepositoryLink(raw);
  }
  if (REPO_NAME.test(raw) && !raw.split('/')[0].includes('.')) raw = `https://github.com/${raw}`;
  else if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = `https://${raw}`;
  let url;
  try {
    url = new URL(raw.replace(/^http:/i, 'https:'));
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || !url.hostname.includes('.')) return null;
  const host = url.hostname.replace(/^www\./, '');
  if (host === 'github.com') {
    const repo = githubRepo(`https://github.com${url.pathname}`);
    return repo ? { url: `https://raw.githubusercontent.com/${repo}/HEAD/addons.json`, repo, where: `github.com/${repo}` } : null;
  }
  url.hash = '';
  if (!/\.json$/i.test(url.pathname)) url.pathname = `${url.pathname.replace(/\/+$/, '')}/addons.json`;
  const repo = githubRepo(url.href);
  return { url: url.href, repo, where: repo ? `github.com/${repo}` : `${host}${url.pathname.replace(/\/addons\.json$/i, '')}` };
}

/** The versions of an entry that this PolyKit can run and that say exactly what to download, newest first. */
function usableVersions(versions, appVersion) {
  return (Array.isArray(versions) ? versions : [])
    .map((v) => ({
      version: text(v?.version, 40),
      polykit: text(v?.polykit, 40),
      url: https(v?.url),
      sha256: text(v?.sha256, 64).toLowerCase(),
      size: Number(v?.size) || 0,
      date: /^\d{4}-\d\d-\d\d$/.test(v?.date) ? v.date : '',
      notes: text(v?.notes, LISTING.notes),
    }))
    .filter((v) => v.version && v.url && HASH.test(v.sha256) && v.size <= MAX_PACKAGE_BYTES && satisfiesPolykitVersion(v.polykit, appVersion))
    .sort((a, b) => compareVersions(b.version, a.version));
}

/** One entry as `{ listing, file }`: what the page may show and what installing downloads. Null when unusable. */
function entryOf(raw, repository, appVersion) {
  const id = text(raw?.id, 40);
  const name = text(raw?.name, 80);
  const versions = usableVersions(raw?.versions, appVersion);
  const [best] = versions;
  if (!/^[a-z][a-z0-9-]{1,39}$/.test(id) || !name || !best) return null;
  const logo = text(raw?.logo, MAX_LOGO_CHARS + 1);
  const { category, tag } = place(text(raw?.category, LISTING.category));
  const listing = {
    id,
    name,
    category,
    tags: tagList([...texts(raw?.tags, LISTING.tags, LISTING.tag), ...texts([tag], 1, LISTING.tag)]).filter((t) => !repeats(t)),
    summary: text(raw?.summary),
    description: texts(raw?.description, LISTING.paragraphs, LISTING.paragraph),
    pictures: (Array.isArray(raw?.pictures) ? raw.pictures : [])
      .filter((p) => https(p?.url) && HASH.test(p.sha256)).slice(0, LISTING.pictures)
      .map((p) => ({ url: p.url, sha256: p.sha256, caption: text(p.caption, LISTING.caption) })),
    homepage: https(raw?.homepage),
    logo: logo.length <= MAX_LOGO_CHARS && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(logo) ? logo : '',
    version: best.version,
    polykit: best.polykit,
    size: best.size,
    download: best.url,
    versions: versions.slice(0, MAX_VERSIONS).map((v) => ({ version: v.version, date: v.date, notes: v.notes })),
    repository,
    facts: (Array.isArray(raw?.facts) ? raw.facts : []).slice(0, 12)
      .map((f) => ({ id: text(f?.id, 40), title: text(f?.title, 200), detail: text(f?.detail), tone: text(f?.tone, 20) })),
  };
  return { listing, file: best };
}

/** The stories an index leads the store with: { id, kicker, title }, each about an addon it lists. */
const featuredOf = (raw, entries) => (Array.isArray(raw) ? raw : [])
  .map((f) => ({ id: text(f?.id, 40), kicker: text(f?.kicker, 40), title: text(f?.title, 60) }))
  .filter((f) => f.title && entries.has(f.id)).slice(0, 6);

/** `sources` is a list of `{ id, name, url, official }`, or a function that gives the list as it is now. */
function createAddonSources({ appVersion = '0.0.0', sources = [OFFICIAL_SOURCE], fetchImpl = (...args) => globalThis.fetch(...args), timeoutMs = 60000 } = {}) {
  /** source id → what the last fetch (or restore) found. */
  const known = new Map();

  const sourceOf = (id) => {
    const source = (typeof sources === 'function' ? sources() : sources).find((s) => s.id === id);
    if (!source || !https(source.url)) throw new Error('That addon list is not one PolyKit knows.');
    return source;
  };

  const get = async (url, failure) => {
    const res = await fetchImpl(url, { headers: HEADERS, signal: AbortSignal.timeout(timeoutMs) }).catch(() => null);
    // A redirect must not end somewhere without https.
    if (!res?.ok || (res.url && !https(res.url))) throw new Error(failure);
    return res;
  };

  /** One list file, parsed: an index (`repositories`) or a repository's list (`addons`). `at` is where it was found. */
  async function read(url) {
    const res = await get(url, NO_LIST);
    const body = await res.text();
    let json = null;
    try {
      if (body.length <= MAX_CATALOG_BYTES) json = JSON.parse(body);
    } catch {
      // reported below
    }
    if (json?.format !== FORMAT || !(Array.isArray(json.addons) || Array.isArray(json.repositories))) throw new Error(NO_LIST);
    return { json, at: res.url || url };
  }

  /**
   * Everything one address lists: { name, repo, entries, ids, featured, missing }. A repository that cannot be read is left out and
   * named in `missing`; when two list one id, the first wins. `repo` is the GitHub repository the list says it is, or
   * the one its newest downloads or its address belong to.
   */
  async function readAll(url) {
    const { json: top, at } = await read(url);
    let lists = [{ url, json: top }];
    const missing = [];
    if (Array.isArray(top.repositories)) {
      const urls = top.repositories.slice(0, MAX_REPOSITORIES).filter((u) => https(u));
      const answers = await Promise.all(urls.map((u) => read(u).then(({ json }) => ({ url: u, json }), () => ({ url: u, json: null }))));
      // An index does not link to another index.
      lists = answers.filter((l) => Array.isArray(l.json?.addons));
      missing.push(...answers.filter((l) => !Array.isArray(l.json?.addons)).map((l) => l.url));
      if (urls.length && !lists.length) throw new Error(NO_LIST);
    }
    const entries = new Map();
    const ids = new Set(); // every id that is listed, also one with no version for this PolyKit
    for (const { url: from, json } of lists) {
      const repository = { url: from, name: text(json.name, 80) };
      for (const raw of json.addons.slice(0, MAX_ADDONS)) {
        ids.add(text(raw?.id, 40));
        const entry = entryOf(raw, repository, appVersion);
        if (entry && !entries.has(entry.listing.id)) entries.set(entry.listing.id, entry);
      }
    }
    const said = REPO_NAME.test(top.repository || '') ? top.repository : '';
    const newest = [...entries.values()].map((e) => githubRepo(e.file.url)).find(Boolean) || '';
    return { name: text(top.name, 80), repo: said || newest || githubRepo(at), entries, ids: [...ids], featured: featuredOf(top.featured, entries), missing };
  }

  const catalogOf = (source, { entries, ids = [], featured = [], missing = [], repo = '', name = '' }) => {
    const addons = [...entries.values()].map((e) => e.listing);
    const categories = CATEGORIES.filter((c) => addons.some((a) => a.category === c));
    return { source: { id: source.id, name: source.name, official: Boolean(source.official) }, name, repo, categories, addons, ids, featured, missing };
  };

  /** Asks for a source's lists again, so the store shows what it offers now. */
  async function catalog(sourceId = OFFICIAL_SOURCE.id) {
    const source = sourceOf(sourceId);
    const found = await readAll(source.url);
    known.set(source.id, found);
    return catalogOf(source, found);
  }

  /** What a source's last catalog() found, in a form that can be saved; null before one. */
  const saved = (sourceId) => {
    const found = known.get(sourceId);
    return found ? { ...found, entries: [...found.entries.values()] } : null;
  };
  /** Brings a saved catalog back: a stand-in until the next fetch. Null when it holds nothing usable. */
  function restore(sourceId, copy) {
    if (!Array.isArray(copy?.entries)) return null;
    const usable = copy.entries.filter((e) => e?.listing?.id && HASH.test(e.file?.sha256) && https(e.file.url));
    known.set(sourceId, { ...copy, entries: new Map(usable.map((e) => [e.listing.id, e])) });
    return catalogOf(sourceOf(sourceId), known.get(sourceId));
  }

  /** The file a source lists for an addon: `{ bytes, version }`, checked against the list's SHA-256. */
  async function download(sourceId, addonId) {
    if (!known.has(sourceOf(sourceId).id)) await catalog(sourceId);
    const entry = known.get(sourceId).entries.get(String(addonId));
    if (!entry) throw new Error('That addon is not on the list.');
    const { name } = entry.listing;
    const res = await get(entry.file.url, `Could not download ${name}. Check your connection and try again.`);
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > MAX_PACKAGE_BYTES) throw new Error(`${name} is larger than ${MANIFEST_LIMITS.maxPackageMb} MB.`);
    if (hashOf(bytes) !== entry.file.sha256) throw new Error(`The download of ${name} does not match the addon list. Try again later.`);
    return { bytes, version: entry.file.version };
  }

  /** The bytes of a listing's picture ({ url, sha256 }), checked against the list's SHA-256. */
  async function picture({ url, sha256 }) {
    if (!https(url)) throw new Error('That picture has no address.');
    const res = await get(url, 'Could not load the picture.');
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.length > LISTING.pictureBytes || !pictureType(bytes)) throw new Error('That is not a picture PolyKit shows.');
    if (hashOf(bytes) !== sha256) throw new Error('The picture does not match the addon list.');
    return bytes;
  }

  return { catalog, download, picture, readAll, saved, restore, forget: (sourceId) => known.delete(sourceId) };
}

module.exports = { createAddonSources, readRepositoryLink, githubRepo, pictureType, OFFICIAL_SOURCE, FORMAT, LISTING };
