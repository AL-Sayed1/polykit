'use strict';

// The addon store's side in the main process: the repositories the person added, what each lists, and installing and
// updating from them. services/addonSources.js reads the lists; addonHost.js installs, starts and stops the addons.
//   <addons>/.repositories.json  { official: { auto }, repositories: [...], checkedAt, recent: [...] }
//   <addons>/.lists/<id>.json    what each repository listed last, so the store opens at once and works offline
//   <addons>/.pictures/<hash>    listing pictures, fetched here because the page loads nothing from the internet itself
// Rules: an addon is updated only by the repository it came from. When that one stops listing it, or was removed, another
// repository of the same GitHub owner that lists it takes over (follow()), so a maker can move an addon. Official addons update by themselves and others only
// where the person switched it on; such an update is put in place at the next start, never under their hands, and one
// that adds or reaches something new always asks. A repository whose GitHub owner changed gets no say until the person
// agrees.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { createAddonSources, readRepositoryLink, githubRepo, pictureType, OFFICIAL_SOURCE } = require('../services/addonSources');
const { hasUpdate } = require('../shared/officialAddons');
const { writeJsonAtomic, writeFileAtomic } = require('../services/storage/atomicJson');

const DAY = 24 * 60 * 60 * 1000;
const FIRST_CHECK_MS = 45 * 1000;
const FRESH_MS = 10 * 60 * 1000; // a list this new is not asked for again when the store opens
const MAX_ADDED = 40;
const MAX_RECENT = 20;
const MAX_KEPT_PICTURES = 300;
/** The origin of an addon whose repository was removed, with the GitHub owner it had: "removed:owner". */
const KEPT = 'removed';

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

/** For tests: answers every address from a folder of files, <folder>/<host>/<path>, instead of the internet. */
function fetchFromFolder(folder) {
  return async (address) => {
    const url = new URL(address);
    const file = path.join(folder, url.hostname, ...url.pathname.split('/').filter((p) => p && p !== '..'));
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return { ok: false };
    const bytes = fs.readFileSync(file);
    return { ok: true, url: address, text: async () => bytes.toString('utf8'), json: async () => JSON.parse(bytes), arrayBuffer: async () => bytes };
  };
}

function createAddonStore({
  addonHost, appVersion = '0.0.0', fetchImpl = (...args) => globalThis.fetch(...args), now = Date.now, onChange: tellPage = () => {}, openLink = null, log = null,
} = {}) {
  const onChange = () => { tellPage(); addonHost.tellAddonsChanged?.(); };
  const dir = addonHost.addonsDir;
  const file = path.join(dir, '.repositories.json');
  const listFile = (id) => path.join(dir, '.lists', `${id}.json`);

  let data = null;
  /** source id → what its last catalog() gave, with `problem` when the newest try failed. */
  const lists = new Map();

  function read() {
    if (data) return data;
    const raw = readJson(file) || {};
    data = {
      official: { auto: raw.official?.auto !== false, okAt: Number(raw.official?.okAt) || 0 },
      repositories: (Array.isArray(raw.repositories) ? raw.repositories : [])
        .filter((r) => /^r-[0-9a-f]{12}$/.test(r?.id || '') && readRepositoryLink(r.url)).slice(0, MAX_ADDED),
      checkedAt: Number(raw.checkedAt) || 0,
      recent: (Array.isArray(raw.recent) ? raw.recent : []).slice(0, MAX_RECENT),
    };
    return data;
  }
  function write() {
    fs.mkdirSync(dir, { recursive: true });
    writeJsonAtomic(file, read(), { mode: 0o600, pretty: true });
  }

  const sources = createAddonSources({
    appVersion,
    fetchImpl,
    sources: () => [OFFICIAL_SOURCE, ...read().repositories.map((r) => ({ id: r.id, name: r.name, url: r.url }))],
  });
  const sourceIds = () => ['official', ...read().repositories.map((r) => r.id)];
  const recordOf = (id) => (id === 'official' ? read().official : read().repositories.find((r) => r.id === id));

  /** The last list of a source: from this session, or the one saved on disk. */
  function listOf(id) {
    if (!lists.has(id)) {
      const kept = sources.restore(id, readJson(listFile(id)));
      if (kept) lists.set(id, { ...kept, at: 0 });
    }
    return lists.get(id) || null;
  }

  /** Who a GitHub repository belongs to now, by GitHub's own numbers, or null when GitHub does not say. */
  async function identify(repo) {
    if (!repo) return null;
    const res = await fetchImpl(`https://api.github.com/repos/${repo}`, { headers: { 'User-Agent': 'PolyKit' }, signal: AbortSignal.timeout(15000) }).catch(() => null);
    const json = res?.ok ? await res.json().catch(() => null) : null;
    if (!json?.id || !json.owner?.id) return null;
    return { repoId: json.id, ownerId: json.owner.id, repo: githubRepo(`https://github.com/${json.full_name}`) || repo, about: String(json.description || '').slice(0, 300) };
  }

  /** A list names itself; one still called "owner/repo" goes by the repository's name. */
  const nameFor = (name, link) => (name && !/^[\w-]+\/[\w.-]+$/.test(name) ? name : (link.repo || link.where).split('/').pop());
  const ownerOf = (repo) => String(repo || '').split('/')[0].toLowerCase();

  /** Notices a repository that now belongs to someone else. GitHub's numbers decide; without them, the names do. */
  function lookWho(record, who, listed) {
    if (!record.repo) return;
    const here = who?.repo || listed;
    const same = who && record.ownerId ? who.ownerId === record.ownerId && who.repoId === record.repoId : !here || ownerOf(here) === ownerOf(record.repo);
    record.movedTo = same ? '' : here;
    if (same && who) Object.assign(record, { ownerId: who.ownerId, repoId: who.repoId, about: who.about, repo: who.repo, where: `github.com/${who.repo}` });
  }

  async function refreshOne(id) {
    const record = recordOf(id);
    try {
      const [found, who] = await Promise.all([sources.catalog(id), id === 'official' ? null : identify(record.repo)]);
      if (recordOf(id) !== record) return; // removed meanwhile
      if (id !== 'official') lookWho(record, who, found.repo);
      record.okAt = now();
      lists.set(id, { ...found, at: now() });
      fs.mkdirSync(path.dirname(listFile(id)), { recursive: true });
      writeJsonAtomic(listFile(id), sources.saved(id), { mode: 0o600 });
    } catch (err) {
      const before = listOf(id);
      lists.set(id, { ...(before || { addons: [], categories: [], missing: [] }), at: 0, problem: err?.message || String(err) });
    }
  }

  /** The GitHub owner of the list an addon is in, read from the list's address and not from what the list says. */
  const makerOf = (addon) => ownerOf(githubRepo(addon.repository?.url));

  /** Hands an addon that its repository no longer lists to another repository of the same owner that does. */
  function follow() {
    for (const { id, source = '', dev } of addonHost.list()) {
      const [kept, owner] = source.split(':');
      const record = recordOf(source);
      const list = record && lists.get(source);
      // Only a list that was just read in full can say that it has the addon no more.
      const gone = kept === KEPT || (list?.at && !list.problem && !list.missing.length && !record.movedTo && !list.ids.includes(id));
      const maker = kept === KEPT ? owner : ownerOf(source === 'official' ? githubRepo(OFFICIAL_SOURCE.url) : record?.repo);
      if (dev || !gone || !maker) continue;
      const heir = sourceIds().find((s) => s !== source && !recordOf(s).movedTo && listOf(s)?.addons.some((a) => a.id === id && makerOf(a) === maker));
      if (heir) addonHost.origins.set(id, heir);
    }
  }

  let refreshing = null;
  /** Asks every source for its list; without `force`, only the ones not asked in the last minutes. */
  function refresh({ force = false } = {}) {
    if (refreshing) return refreshing;
    const due = sourceIds().filter((id) => force || now() - (lists.get(id)?.at || 0) > FRESH_MS);
    refreshing = Promise.all(due.map(refreshOne)).then(() => {
      if (due.length) {
        read().checkedAt = now();
        write();
        follow();
        tidyPictures();
        tellPage(); // the sidebar's button says when updates wait
      }
    }).finally(() => { refreshing = null; });
    return refreshing;
  }

  /** What `next` adds or reaches that the installed version did not. */
  const newFacts = (entry, next) => {
    const had = new Set((entry?.facts || []).map((f) => f.id));
    return (next?.facts || []).filter((f) => f.id !== 'none' && !had.has(f.id));
  };

  /** Installed addons that their own repository lists a newer version of. */
  function updates(installed = addonHost.list()) {
    const out = [];
    for (const id of sourceIds()) {
      const source = { id, official: id === 'official' };
      if (recordOf(id).movedTo) continue;
      for (const addon of listOf(id)?.addons || []) {
        const entry = installed.find((a) => a.id === addon.id);
        if (hasUpdate(entry, addon, source)) out.push({ id: addon.id, source: id, from: entry.version, version: addon.version, added: newFacts(entry, addon) });
      }
    }
    return out;
  }

  /** Everything the store shows. */
  function state() {
    const d = read();
    const installed = addonHost.list();
    const ready = installed.filter((a) => a.pendingUpdate).map((a) => a.id);
    return {
      success: true,
      checkedAt: d.checkedAt,
      recent: d.recent,
      featured: listOf('official')?.featured || [],
      installed,
      safeMode: addonHost.isOff(),
      ready,
      updates: updates(installed),
      repositories: sourceIds().map((id) => {
        const r = recordOf(id);
        const list = listOf(id);
        return {
          id,
          official: id === 'official',
          name: id === 'official' ? 'PolyKit' : r.name,
          where: r.where || '',
          about: r.about || '',
          auto: Boolean(r.auto),
          okAt: r.okAt || 0,
          movedTo: r.movedTo || '',
          problem: list?.problem || '',
          loaded: Boolean(list),
          missing: list?.missing?.length || 0,
          count: list?.addons?.length || 0,
        };
      }),
      addons: sourceIds().flatMap((id) => (listOf(id)?.addons || []).map(({ download: _download, repository, ...a }) => ({ ...a, source: id, repository: repository?.name || '' }))),
    };
  }

  /** What a pasted link offers, before anything is added. */
  async function preview(input) {
    const link = readRepositoryLink(input);
    if (!link) return { success: false, reason: 'link', message: 'That is not a link to a repository yet.' };
    if (link.url.toLowerCase() === OFFICIAL_SOURCE.url.toLowerCase()) return { success: false, reason: 'have', id: 'official', message: 'That one comes with PolyKit.' };
    const have = read().repositories.find((r) => r.url.toLowerCase() === link.url.toLowerCase());
    if (have) return { success: false, reason: 'have', id: have.id, message: `You already have ${have.name}.` };
    const [found, who] = await Promise.all([sources.readAll(link.url).catch(() => null), identify(link.repo)]);
    if (!found) {
      return {
        success: false,
        reason: 'none',
        message: link.repo
          ? 'PolyKit found no addons there. The repository has to be public and have an addons.json, which its maker adds.'
          : 'PolyKit found no addons there. Check the link and your connection.',
      };
    }
    const addons = [...found.entries.values()].map(({ listing }) => ({ id: listing.id, name: listing.name, summary: listing.summary, logo: listing.logo }));
    return { success: true, repository: { url: link.url, name: nameFor(found.name, link), where: link.where, about: who?.about || '', addons }, _found: { link, who, found } };
  }

  /** Adds the repository a link points to. Its addons join the store; none is installed. */
  async function add(input) {
    const res = await preview(input);
    if (!res.success) return res;
    if (read().repositories.length >= MAX_ADDED) return { success: false, message: `PolyKit keeps up to ${MAX_ADDED} repositories.` };
    const { link, who, found } = res._found;
    const id = `r-${crypto.createHash('sha256').update(link.url.toLowerCase()).digest('hex').slice(0, 12)}`;
    if (!recordOf(id)) {
      read().repositories.push({
        id,
        url: link.url,
        name: res.repository.name,
        where: link.where,
        about: res.repository.about,
        repo: link.repo || found.repo,
        ...(who ? { ownerId: who.ownerId, repoId: who.repoId } : {}),
        auto: false,
        addedAt: now(),
        okAt: now(),
        movedTo: '',
      });
      write();
    }
    await refreshOne(id);
    write();
    follow();
    onChange();
    return { success: true, id };
  }

  /** Forgets a repository. Its installed addons stay without updates, or go with it. */
  async function remove(id, { addons = false } = {}) {
    if (id === 'official' || !recordOf(id)) return { success: false, message: 'That repository cannot be removed.' };
    const mine = addonHost.list().filter((a) => a.source === id).map((a) => a.id);
    const owner = ownerOf(recordOf(id).repo);
    let page = '';
    let live = true;
    for (const addonId of mine) {
      if (!addons) addonHost.origins.set(addonId, owner ? `${KEPT}:${owner}` : KEPT);
      else {
        const res = await uninstall(addonId);
        live = live && res.live;
        page = res.page || page;
      }
    }
    read().repositories = read().repositories.filter((r) => r.id !== id);
    write();
    lists.delete(id);
    sources.forget(id);
    fs.rmSync(listFile(id), { force: true });
    follow();
    onChange();
    return { success: true, live, page };
  }

  function setAuto(id, on) {
    const record = recordOf(id);
    if (!record) return { success: false, message: 'PolyKit does not have that repository.' };
    record.auto = Boolean(on);
    write();
    onChange();
    return { success: true };
  }

  /** The person agrees to a repository's new owner. */
  async function acceptMove(id) {
    const record = recordOf(id);
    if (!record?.movedTo) return { success: false, message: 'Nothing to agree to.' };
    const link = readRepositoryLink(`https://github.com/${record.movedTo}`);
    // Lists that were read by GitHub's own address follow the repository to its new place.
    if (link && record.repo && /^https:\/\/raw\.githubusercontent\.com\//.test(record.url)) record.url = link.url;
    Object.assign(record, { repo: record.movedTo, where: `github.com/${record.movedTo}`, movedTo: '' });
    delete record.ownerId;
    delete record.repoId;
    write();
    await refreshOne(id);
    write();
    onChange();
    return { success: true };
  }

  const remember = (item) => {
    const d = read();
    d.recent = [{ ...item, at: now() }, ...d.recent.filter((r) => r.id !== item.id)].slice(0, MAX_RECENT);
    write();
  };

  /** Downloads one version and stages it. Throws when the file is not what the list says. */
  async function fetchAndStage(sourceId, id) {
    const record = recordOf(sourceId);
    if (!record) throw new Error('PolyKit does not have that repository.');
    if (record.movedTo) throw new Error(`${record.name} belongs to someone else now. Look at it under Repositories first.`);
    const { bytes, version } = await sources.download(sourceId, id);
    const { addon } = addonHost.describe(bytes);
    if (addon.id !== id || addon.version !== version) throw new Error('The downloaded file is not the one on the addon list.');
    return { addon, stage: () => addonHost.stage(bytes, { expectId: id, source: sourceId }) };
  }

  /**
   * Gets an addon, or its new version, and starts it. When an update adds or reaches something the installed version
   * did not, it answers `{ asks: [facts] }` first and goes on once called with `agreed`. The facts come from the
   * downloaded file, not from the list.
   */
  async function get(sourceId, id, { agreed = false } = {}) {
    try {
      const before = addonHost.list().find((a) => a.id === id && !a.pendingInstall);
      const { addon, stage } = await fetchAndStage(sourceId, id);
      const added = before && before.status !== 'error' ? newFacts(before, addon) : [];
      if (added.length && !agreed) return { success: true, asks: added, addon: { id, name: addon.name, version: addon.version, logo: addon.logo } };
      stage();
      const res = await addonHost.applyNow(id);
      if (!res.error) remember({ id, name: addon.name, version: addon.version, from: before?.version || '' });
      onChange();
      return res.error ? { success: false, message: res.error, ...res } : { success: true, ...res };
    } catch (err) {
      return { success: false, message: err?.message || String(err) };
    }
  }

  /** Installs a file the person picked (its bytes were described and agreed to first). */
  async function installFile(bytes) {
    try {
      const { addon, update } = addonHost.stage(bytes);
      const res = await addonHost.applyNow(addon.id);
      if (!res.error) remember({ id: addon.id, name: addon.name, version: addon.version, from: '' });
      onChange();
      return res.error ? { success: false, message: res.error, ...res } : { success: true, addon, update, ...res };
    } catch (err) {
      return { success: false, message: err?.message || String(err) };
    }
  }

  /** Puts an update that is already downloaded in place now instead of at the next start. */
  async function finish(id) {
    const res = await addonHost.applyNow(id);
    onChange();
    return res.error ? { success: false, message: res.error, ...res } : { success: true, ...res };
  }

  async function uninstall(id) {
    const marked = addonHost.markRemove(id);
    if (!marked.success) return marked;
    const res = await addonHost.applyNow(id);
    const d = read();
    d.recent = d.recent.filter((r) => r.id !== id);
    write();
    onChange();
    return { success: true, ...res };
  }

  async function setEnabled(id, on) {
    const res = addonHost.setEnabled(id, on);
    if (!res.success) return res;
    const done = await addonHost.applyNow(id);
    onChange();
    return done.error ? { success: false, message: done.error, ...done } : { success: true, ...done };
  }

  /** Looks for updates in the background: the ones that may install by themselves are downloaded for the next start. */
  async function check() {
    // Someone without addons or repositories of their own is not checked for: nothing would come of it.
    if (!read().repositories.length && !addonHost.list().some((a) => !a.dev)) return [];
    await refresh({ force: true });
    const done = [];
    for (const u of updates()) {
      if (!recordOf(u.source).auto || u.added.length) continue;
      try {
        const { addon, stage } = await fetchAndStage(u.source, u.id);
        const before = addonHost.list().find((a) => a.id === u.id);
        if (newFacts(before, addon).length) continue; // more than its list said: it waits for an answer
        stage();
        remember({ id: u.id, name: addon.name, version: addon.version, from: u.from, auto: true });
        done.push(u.id);
      } catch (err) {
        log?.warn?.('addons', `${u.id}: could not update by itself`, err?.message || err);
      }
    }
    onChange();
    return done;
  }

  let timers = [];
  /** Checks shortly after the start when a day has passed, and then once a day. */
  function start() {
    stop();
    const due = () => { if (now() - read().checkedAt >= DAY) check().catch((err) => log?.warn?.('addons', 'update check', err?.message || err)); };
    timers = [setTimeout(due, FIRST_CHECK_MS), setInterval(due, DAY / 8)];
    for (const t of timers) t.unref?.();
  }
  function stop() {
    for (const t of timers) clearTimeout(t);
    timers = [];
  }

  const pictures = path.join(dir, '.pictures');
  const loading = new Map();
  /** A listing's picture as a data: address. */
  function picture(sourceId, id, index) {
    const shot = listOf(sourceId)?.addons.find((a) => a.id === id)?.pictures[Number(index)];
    if (!shot) return Promise.resolve({ success: false, message: 'There is no such picture.' });
    const kept = path.join(pictures, shot.sha256);
    if (!loading.has(shot.sha256)) {
      loading.set(shot.sha256, (async () => {
        try {
          let bytes = fs.existsSync(kept) ? fs.readFileSync(kept) : null;
          if (!bytes || crypto.createHash('sha256').update(bytes).digest('hex') !== shot.sha256) {
            bytes = await sources.picture(shot);
            fs.mkdirSync(pictures, { recursive: true });
            writeFileAtomic(kept, bytes);
          }
          return { success: true, src: `data:${pictureType(bytes)};base64,${bytes.toString('base64')}` };
        } catch (err) {
          return { success: false, message: err?.message || String(err) };
        } finally {
          loading.delete(shot.sha256);
        }
      })());
    }
    return loading.get(shot.sha256);
  }

  /** Keeps the pictures the lists still name, up to a limit. */
  function tidyPictures() {
    try {
      if (!fs.existsSync(pictures)) return;
      const named = new Set(sourceIds().flatMap((id) => (listOf(id)?.addons || []).flatMap((a) => a.pictures.map((p) => p.sha256))));
      const kept = fs.readdirSync(pictures).filter((name) => {
        if (named.has(name)) return true;
        fs.rmSync(path.join(pictures, name), { force: true });
        return false;
      });
      for (const name of kept.slice(MAX_KEPT_PICTURES)) fs.rmSync(path.join(pictures, name), { force: true });
    } catch (err) {
      log?.warn?.('addons', 'store pictures', err?.message || err);
    }
  }

  /**
   * What the store knows of addons somebody asks for by id and repository (features/store/many.js): id → { state, and
   * when it is ready what it is and where it comes from }. `source` is '' for a repository that would have to be added.
   */
  async function lookup(wanted) {
    const here = new Map(addonHost.list().filter((a) => !a.pendingRemoval).map((a) => [a.id, a]));
    const unknown = new Map(); // list address → what it lists
    if (wanted.some((w) => w.repository)) await refresh();
    const one = async ({ id, repository }) => {
      if (here.has(id)) return { state: 'have', name: here.get(id).name || id, logo: here.get(id).logo };
      if (!repository) return { state: 'file' };
      const link = repository === 'official' ? null : readRepositoryLink(repository);
      if (repository !== 'official' && !link) return { state: 'file' };
      const source = link ? read().repositories.find((r) => sameUrl(r.url, link.url))?.id || '' : 'official';
      let addon;
      if (source) {
        addon = listOf(source)?.addons.find((a) => a.id === id);
        if (!addon && listOf(source)?.problem) return { state: 'unknown' };
      } else {
        if (!unknown.has(link.url)) unknown.set(link.url, sources.readAll(link.url).catch(() => null));
        const found = await unknown.get(link.url);
        if (!found) return { state: 'unknown' };
        addon = found.entries.get(id)?.listing;
      }
      if (!addon) return { state: 'none' };
      return { state: 'ready', name: addon.name, logo: addon.logo, source, url: link?.url || '', where: link?.where || '' };
    };
    return Object.fromEntries(await Promise.all(wanted.map(async (w) => [w.id, await one(w).catch(() => ({ state: 'unknown' }))])));
  }

  const sameUrl = (a, b) => a.toLowerCase() === b.toLowerCase();
  /** The store's part of api.addons (installedAddons.js). A repository is 'official' or the address of its list. */
  const side = {
    repositoryOf: (sourceId) => (sourceId === 'official' ? 'official' : read().repositories.find((r) => r.id === sourceId)?.url || ''),
    /** The newest version of an addon that runs on this PolyKit, or null when its repository has none. */
    async find(id, repository) {
      const link = repository === 'official' ? null : readRepositoryLink(repository);
      if (repository !== 'official' && !link) return null;
      const have = link ? read().repositories.find((r) => sameUrl(r.url, link.url))?.id : 'official';
      let addon;
      if (have) {
        if (!listOf(have)?.addons.some((a) => a.id === id)) await refresh();
        addon = listOf(have)?.addons.find((a) => a.id === id);
        if (!addon && listOf(have)?.problem) throw new Error(listOf(have).problem);
      } else addon = (await sources.readAll(link.url)).entries.get(id)?.listing;
      return addon ? { id, name: addon.name, version: addon.version, summary: addon.summary, logo: addon.logo } : null;
    },
    /** Opens the store at an addon, or asks about its repository first when the person does not have it. */
    show(id, repository) {
      const link = repository === 'official' ? null : readRepositoryLink(repository);
      if (!openLink || (repository !== 'official' && !link)) return false;
      const have = !link || read().repositories.some((r) => sameUrl(r.url, link.url));
      openLink(have ? `polykit://store/${id}` : `polykit://repository?url=${encodeURIComponent(link.url)}`);
      return true;
    },
  };
  addonHost.connectStore?.(side);

  return { state, refresh, preview, add, lookup, remove, setAuto, acceptMove, get, installFile, finish, uninstall, setEnabled, updates, check, picture, start, stop };
}

module.exports = { createAddonStore, fetchFromFolder, KEPT };
