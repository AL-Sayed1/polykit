'use strict';

const { RELEASE_ARTIFACTS } = require('../shared/projectMeta');

// Update checks against the app's own GitHub releases. Pure helpers here; src/main/updates.js runs them.
// A release counts when it is published (not a draft), not a pre-release, and its tag is a plain version
// such as v3.0.1. Other releases, such as one that only holds extra files, are ignored.

const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)$/;

/** 'v3.0.1' or '3.0.1' → [3, 0, 1]; anything else (including '3.1.0-beta.1') → null. */
function parseVersion(tag) {
  const m = VERSION_RE.exec(String(tag || '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Plain versions only, as parseVersion reads them. A version that does not parse sorts lowest. */
function compareVersions(a, b) {
  const pa = parseVersion(a) || [-1, -1, -1];
  const pb = parseVersion(b) || [-1, -1, -1];
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  return 0;
}

/** owner/repo from package.json's `repository` (a string or { url }), when it points at github.com. */
function repoFromPackage(pkg) {
  const raw = typeof pkg?.repository === 'string' ? pkg.repository : pkg?.repository?.url || '';
  const m = /github\.com[/:]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/.exec(String(raw).trim());
  return m ? { owner: m[1], repo: m[2] } : null;
}

/** The newest published, non-pre-release version among GitHub's release list, or null. */
function newestRelease(releases) {
  let best = null;
  for (const r of Array.isArray(releases) ? releases : []) {
    if (!r || r.draft || r.prerelease || !parseVersion(r.tag_name)) continue;
    if (!best || compareVersions(r.tag_name, best.tag_name) > 0) best = r;
  }
  return best;
}

const ASSET_PATTERNS = RELEASE_ARTIFACTS.ASSET_PATTERNS;

/** The release file for this computer, or null: the AppImage on Linux with `appImage`, a Mac's update .zip with `update`. */
function pickAsset(release, { platform, arch, appImage = false, update = false } = {}) {
  const kind = platform === 'linux' && appImage ? '-appimage' : platform === 'darwin' && update ? '-update' : '';
  const key = `${platform}-${arch}${kind}`;
  const re = ASSET_PATTERNS[key];
  if (!re) return null;
  const asset = (release?.assets || []).find((a) => a && re.test(String(a.name || '')));
  if (!asset) return null;
  const digest = /^sha256:([0-9a-f]{64})$/i.exec(String(asset.digest || ''));
  return {
    name: String(asset.name),
    url: String(asset.browser_download_url || ''),
    size: Number(asset.size) || 0,
    sha256: digest ? digest[1].toLowerCase() : '',
  };
}

/**
 * How this copy of PolyKit can update itself:
 *   'installer' — Windows, installed by PolyKit Setup: download Setup and run it.
 *   'appimage'  — Linux AppImage: download the new AppImage and swap it in.
 *   'mac'       — macOS, where PolyKit may write to its own app: hand the new app to Electron's updater.
 *   'store'     — the Microsoft Store's PolyKit: the Store updates it, so PolyKit never checks.
 *   'notice'    — everything else (a Mac app opened from the DMG, the Linux tar.gz, a dev run):
 *                 say a new version is out and link to it.
 */
function installMode({ platform, isPackaged, execPath = '', env = {}, windowsStore = false, canReplace = () => false } = {}) {
  if (windowsStore) return 'store';
  if (!isPackaged) return 'notice';
  if (platform === 'win32') return /[\\/]win-unpacked[\\/]/i.test(execPath) ? 'notice' : 'installer';
  if (platform === 'linux' && env.APPIMAGE) return 'appimage';
  if (platform === 'darwin' && canReplace(execPath)) return 'mac';
  return 'notice';
}

/** Whether a system version such as '14.5' is at least `needed` ('' needs nothing). */
function systemAtLeast(current, needed) {
  const parts = (v) => String(v || '').split('.').map((n) => Number(n) || 0);
  const [have, want] = [parts(current), parts(needed)];
  for (let i = 0; i < want.length; i++) if ((have[i] || 0) !== want[i]) return (have[i] || 0) > want[i];
  return true;
}

/** What to say when GitHub does not hand over the release list. `headers` is the answer's, `clock` formats a time. */
function feedError(status, headers, clock = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })) {
  if (status === 404) return 'No releases are published yet.';
  // GitHub counts requests per internet address, so a campus or home network shares one allowance.
  if (status === 429 || (status === 403 && headers?.get?.('x-ratelimit-remaining') === '0')) {
    const reset = Number(headers?.get?.('x-ratelimit-reset')) * 1000;
    return `GitHub has had too many requests from your internet connection. Try again ${reset ? `after ${clock(new Date(reset))}` : 'in an hour'}.`;
  }
  return `GitHub answered ${status}.`;
}

/** Windows: whether PolyKit sits in a folder that needs administrator rights (Program Files). */
function needsElevation(execPath, env = {}) {
  const dir = String(execPath || '').toLowerCase();
  return [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432]
    .filter(Boolean)
    .some((root) => dir.startsWith(String(root).toLowerCase().replace(/[\\/]+$/, '') + '\\'));
}

/** Arguments for PolyKit Setup to reinstall into the same folder without asking, keeping the Start menu entry. */
function installerArgs(installDir) {
  return ['--elevated-install', '--dir', String(installDir).replace(/[\\/]+$/, ''), '--desktop', '0', '--startmenu', '1'];
}

/** Release notes, trimmed to something a notice can show. */
function shortNotes(body, max = 600) {
  const text = String(body || '').split(/\n### Downloads\b/)[0].trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

module.exports = {
  parseVersion,
  compareVersions,
  repoFromPackage,
  newestRelease,
  pickAsset,
  installMode,
  systemAtLeast,
  feedError,
  needsElevation,
  installerArgs,
  shortNotes,
};
