'use strict';

// Checks GitHub for a newer PolyKit and, where this copy can replace itself, gets it ready.
//   Windows (installed by PolyKit Setup): downloads Setup, checks its SHA-256 against GitHub's, and on
//     "Restart to Update" runs it into the same folder.
//   Linux AppImage: downloads the new AppImage, checks it, and swaps it in on restart.
//   macOS: downloads the .zip of the app, checks it and the macOS version it needs, and on restart hands it to
//     Electron's updater (macUpdate.js), which only takes an app signed like this one.
//   Microsoft Store: nothing here runs. The Store installs updates, and `openDownload` opens its updates page.
//   Everything else, such as PolyKit opened from its DMG: shows that a new version is out, with a link.
// Before any of them installs, PolyKit saves a copy of the person's data (content/snapshot.js).
// Checks run after start-up and every 6 hours while "Check for Updates Automatically" is on, and whenever
// the person presses "Check for Updates". Drafts and pre-releases are never offered.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const U = require('../services/updates');
const macUpdate = require('./macUpdate');
const { snapshotBeforeUpdate } = require('../services/content/snapshot');
const { pkg: defaultPkg, APP_VERSION } = require('../services/appVersion');

const FIRST_CHECK_MS = 20 * 1000;
const EVERY_MS = 6 * 60 * 60 * 1000;
const STATES = ['idle', 'checking', 'up-to-date', 'available', 'downloading', 'ready', 'error'];

function createUpdateManager({
  app,
  shell,
  store,
  log,
  notify = () => {},
  getMainWindow = () => null,
  quitForUpdate = () => app?.quit?.(),
  fetchImpl = (...args) => globalThis.fetch(...args),
  spawnImpl = spawn,
  autoUpdater = null,
  mac = macUpdate,
  backup = snapshotBeforeUpdate,
  systemVersion = process.getSystemVersion?.() || '',
  pkg = defaultPkg,
  platform = process.platform,
  arch = process.arch,
  env = process.env,
  execPath = process.execPath,
  windowsStore = Boolean(process.windowsStore),
} = {}) {
  const currentVersion = String(pkg.version || app?.getVersion?.() || APP_VERSION); // package.json is the app's version, also in dev runs
  const repo = U.repoFromPackage(pkg);
  const feedUrl = env.POLYKIT_UPDATE_FEED || (repo ? `https://api.github.com/repos/${repo.owner}/${repo.repo}/releases?per_page=30` : '');
  const pageUrl = repo ? `https://github.com/${repo.owner}/${repo.repo}/releases` : '';
  const testing = Boolean(env.POLYKIT_UPDATE_FEED);
  const mode = testing && env.POLYKIT_UPDATE_MODE ? env.POLYKIT_UPDATE_MODE : U.installMode({ platform, isPackaged: Boolean(app?.isPackaged), execPath, env, windowsStore, canReplace: (at) => Boolean(autoUpdater) && mac.canReplace(at) });
  const updatesDir = () => path.join(store.getUserDataDir(), 'updates');

  let state = { status: 'idle', current: currentVersion, mode, latest: null, progress: 0, error: '', checkedAt: null, installing: false, file: '' };
  let refused = ''; // a version macOS would not install: from then on only the link is offered
  let timer = null;
  let firstTimer = null;
  let busy = null;
  let notifiedFor = '';
  const listeners = new Set();

  const publicState = () => {
    const { file: _file, ...rest } = state;
    return { ...rest, latest: rest.latest ? { ...rest.latest } : null, pageUrl };
  };

  function set(patch) {
    state = { ...state, ...patch };
    if (!STATES.includes(state.status)) state.status = 'idle';
    const snapshot = publicState();
    const win = getMainWindow();
    if (win && !win.isDestroyed?.() && win.webContents) win.webContents.send('updates:status', snapshot);
    for (const fn of listeners) {
      try {
        fn(snapshot);
      } catch (err) {
        log?.warn?.('[updates] listener failed', err?.message || err);
      }
    }
  }

  const autoOn = () => store.loadConfig().auto_update !== false;

  async function fetchReleases() {
    const res = await fetchImpl(feedUrl, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'PolyKit-Updater', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (!res.ok) throw new Error(U.feedError(res.status, res.headers));
    return res.json();
  }

  /** Looks for a newer release. manual: the person asked, so errors and "up to date" are shown. */
  async function check({ manual = false } = {}) {
    if (mode === 'store') return publicState();
    if (busy) return busy;
    if (!feedUrl) {
      set({ status: 'error', error: 'This copy of PolyKit does not know where its releases are.' });
      return publicState();
    }
    if (state.status === 'ready' || state.status === 'downloading') return publicState();
    busy = (async () => {
      set({ status: 'checking', error: '' });
      try {
        const release = U.newestRelease(await fetchReleases());
        const checkedAt = new Date().toISOString();
        if (!release || U.compareVersions(release.tag_name, currentVersion) <= 0) {
          set({ status: 'up-to-date', latest: null, checkedAt });
          return publicState();
        }
        const asset = U.pickAsset(release, { platform, arch, appImage: mode === 'appimage' });
        const file = mode === 'mac' ? U.pickAsset(release, { platform, arch, update: true }) : asset;
        const latest = {
          version: String(release.tag_name).replace(/^v/i, ''),
          name: String(release.name || release.tag_name),
          notes: U.shortNotes(release.body),
          url: String(release.html_url || pageUrl),
          download: asset?.url || '',
          publishedAt: release.published_at || null,
        };
        // Only a file GitHub gives a SHA-256 for is installed; anything else falls back to the link.
        const canInstall = mode !== 'notice' && refused !== latest.version && file && file.url && file.sha256;
        set({ status: 'available', latest, checkedAt, installable: Boolean(canInstall) });
        if (canInstall) await download(file, latest);
        else announce(latest, false);
      } catch (err) {
        log?.warn?.('[updates] check failed', err?.message || err);
        set({ status: manual ? 'error' : state.latest ? 'available' : 'idle', installable: false, error: manual ? String(err?.message || err) : '' });
      }
      return publicState();
    })();
    try {
      return await busy;
    } finally {
      busy = null;
    }
  }

  function announce(latest, ready) {
    if (notifiedFor === `${latest.version}:${ready}`) return;
    notifiedFor = `${latest.version}:${ready}`;
    notify(
      ready ? `PolyKit ${latest.version} is ready` : `PolyKit ${latest.version} is out`,
      ready ? 'Restart PolyKit to update.' : 'Open Settings to download it.',
    );
  }

  async function download(asset, latest) {
    const dir = updatesDir();
    fs.mkdirSync(dir, { recursive: true });
    for (const old of fs.readdirSync(dir)) {
      if (old !== asset.name) fs.rmSync(path.join(dir, old), { force: true, recursive: true });
    }
    const target = path.join(dir, asset.name);
    if (fs.existsSync(target) && (await sha256(target)) === asset.sha256) return offer(target, latest);
    set({ status: 'downloading', progress: 0 });
    const part = `${target}.part`;
    const res = await fetchImpl(asset.url, { headers: { 'User-Agent': 'PolyKit-Updater' } });
    if (!res.ok || !res.body) throw new Error(`The download failed (${res.status}).`);
    const hash = crypto.createHash('sha256');
    const out = fs.createWriteStream(part);
    let got = 0;
    let lastShown = 0;
    try {
      for await (const chunk of res.body) {
        const buf = Buffer.from(chunk);
        hash.update(buf);
        got += buf.length;
        if (!out.write(buf)) await new Promise((r) => out.once('drain', r));
        const progress = asset.size ? Math.min(1, got / asset.size) : 0;
        if (progress - lastShown >= 0.02) {
          lastShown = progress;
          set({ progress });
        }
      }
      await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())));
    } catch (err) {
      out.destroy();
      fs.rmSync(part, { force: true });
      throw err;
    }
    if (hash.digest('hex') !== asset.sha256 || (asset.size && got !== asset.size)) {
      fs.rmSync(part, { force: true });
      throw new Error('The downloaded update did not match GitHub\'s checksum, so it was thrown away.');
    }
    fs.renameSync(part, target);
    await offer(target, latest);
  }

  /** The update is on this computer and is the file GitHub published: offer it, if this computer can run it. */
  async function offer(target, latest) {
    const needs = mode === 'mac' ? await mac.minimumSystem(target) : '';
    if (!U.systemAtLeast(systemVersion, needs)) {
      set({ status: 'available', installable: false, latest: { ...latest, needs: `macOS ${needs}` } });
      return;
    }
    set({ status: 'ready', progress: 1, file: target });
    announce(latest, true);
  }

  function sha256(file) {
    return new Promise((resolve) => {
      const h = crypto.createHash('sha256');
      fs.createReadStream(file)
        .on('data', (d) => h.update(d))
        .on('end', () => resolve(h.digest('hex')))
        .on('error', () => resolve(''));
    });
  }

  /** Restart into the downloaded version, after a copy of the person's data. Returns { success, message }. */
  async function install() {
    if (state.status !== 'ready' || !state.file || !fs.existsSync(state.file)) {
      return { success: false, message: 'No update is ready to install.' };
    }
    if (state.installing) return { success: false, message: 'PolyKit is already getting the update ready.' };
    set({ installing: true });
    try {
      const result = await replaceSelf();
      if (!result.success) set({ installing: false });
      return result;
    } catch (err) {
      log?.warn?.('[updates] install failed', err?.message || err);
      set({ installing: false });
      return { success: false, message: String(err?.message || err) };
    }
  }

  async function replaceSelf() {
    try {
      await backup({ dataDir: store.getUserDataDir(), appVersion: currentVersion });
    } catch (err) {
      throw new Error(`PolyKit did not update, because it could not save a copy of your data first: ${err?.message || err}`);
    }
    if (mode === 'installer') {
      const installDir = path.win32.dirname(execPath); // Setup only exists on Windows
      const args = U.needsElevation(execPath, env)
        ? ['--scope', 'machine', '--dir', installDir] // Setup opens and asks for administrator rights itself
        : U.installerArgs(installDir); // Setup reinstalls into the same folder straight away
      const child = spawnImpl(state.file, args, { detached: true, stdio: 'ignore' });
      child?.unref?.();
      quitForUpdate({ relaunch: false });
      return { success: true };
    }
    if (mode === 'appimage') {
      const appImage = env.APPIMAGE;
      fs.chmodSync(state.file, 0o755);
      fs.renameSync(state.file, appImage); // the running copy keeps its open file until it quits
      quitForUpdate({ relaunch: true, execPath: appImage });
      return { success: true };
    }
    if (mode === 'mac') {
      const { version } = state.latest;
      try {
        await mac.prepare({ autoUpdater, file: state.file, version });
      } catch (err) {
        log?.warn?.('[updates] macOS refused the update', err?.message || err);
        refused = version;
        set({ status: 'available', installable: false, file: '' });
        return { success: false, message: `macOS could not install PolyKit ${version}. Download it and install it over this one.` };
      }
      quitForUpdate({ install: () => autoUpdater.quitAndInstall() });
      return { success: true };
    }
    return { success: false, message: 'This copy of PolyKit cannot install updates itself.' };
  }

  function openDownload() {
    if (mode === 'store') {
      shell?.openExternal?.('ms-windows-store://downloadsandupdates');
      return { success: true };
    }
    const url = state.latest?.download || state.latest?.url || pageUrl;
    if (/^https:\/\/github\.com\//i.test(url)) shell?.openExternal?.(url);
    return { success: Boolean(url) };
  }

  function schedule() {
    clearTimeout(firstTimer);
    clearInterval(timer);
    firstTimer = null;
    timer = null;
    if (mode === 'store' || !autoOn() || (!app?.isPackaged && !testing) || env.POLYKIT_UPDATES === 'off') return;
    firstTimer = setTimeout(() => check().catch(() => {}), Number(env.POLYKIT_UPDATE_FIRST_MS) || FIRST_CHECK_MS);
    timer = setInterval(() => check().catch(() => {}), EVERY_MS);
    firstTimer.unref?.();
    timer.unref?.();
  }

  return {
    status: publicState,
    check,
    install,
    openDownload,
    schedule,
    onStatus(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    stop() {
      clearTimeout(firstTimer);
      clearInterval(timer);
    },
  };
}

module.exports = { createUpdateManager };
