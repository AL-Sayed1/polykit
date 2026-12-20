#!/usr/bin/env node
'use strict';

// Writes a repository's addons.json: the list PolyKit reads to show and install its addons (format: handover.md §1).
// Run by the Action in .github/actions/addon-list, so nobody edits the list by hand.
//
//   node build.js <repo folder>           release every addon whose version is not listed yet, then write addons.json
//   node build.js <repo folder> --check   change nothing: every addon packs, and a changed one has a higher version
//
// An addon is a folder with an addon.json: the repository itself, or each folder directly inside it. Its optional
// listing.json gives the catalog "category" and "summary". A version already listed is compared with its released file,
// so changing an addon without raising "version" fails. Publishing needs GITHUB_REPOSITORY and a signed-in `gh`.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { parsePackage } = require('../../src/services/addonPackage');
const { describeAddon } = require('../../src/services/addonSummary');
const { FORMAT } = require('../../src/services/addonSources');
const { compareVersions } = require('../../src/services/updates');

const CLI = path.resolve(__dirname, '..', '..', 'ai-skill', 'skills', 'polykit-addon', 'scripts', 'pkaddon.js');
const LIST = 'addons.json';
const SKIP = new Set(['node_modules', 'dist', 'test', 'tests']);

const readJson = (file, fallback) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : fallback);
const open = (bytes) => parsePackage(bytes, { appVersion: '999.0.0' });
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

function addonFolders(root) {
  if (fs.existsSync(path.join(root, 'addon.json'))) return [root];
  return fs.readdirSync(root, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name) && fs.existsSync(path.join(root, e.name, 'addon.json')))
    .map((e) => path.join(root, e.name))
    .sort();
}

/**
 * Whether two packages hold the same addon. Line endings are ignored (the same file may be packed on Windows or Linux),
 * and so are the addon's top-level documents: editing a README needs no release.
 */
function sameContents(a, b) {
  const plain = (buf) => (buf.includes(0) ? buf : Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1'));
  const code = (pkg) => [...pkg.files.keys()].filter((rel) => !/^[^/]+\.md$/i.test(rel)).sort();
  const names = (pkg) => code(pkg).join('\n');
  return JSON.stringify(a.manifest) === JSON.stringify(b.manifest) && names(a) === names(b)
    && code(a).every((rel) => plain(a.files.get(rel)).equals(plain(b.files.get(rel))));
}

/**
 * Installs an addon's locked dependencies before its tests run, when it has any. Addon tests may need
 * devDependencies (e.g. an HTML parser) that the shipped addon borrows from PolyKit at runtime, so the
 * addon repository cannot rely on a workflow build step to install them. A fresh CI checkout has no
 * node_modules and gets a reproducible `npm ci`; a local checkout that already installed keeps its
 * node_modules untouched.
 */
function installDeps(dir) {
  if (!fs.existsSync(path.join(dir, 'package-lock.json'))) return;
  if (fs.existsSync(path.join(dir, 'node_modules'))) return;
  const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const res = spawnSync(npm, ['ci'], { cwd: dir, encoding: 'utf8', shell: process.platform === 'win32' });
  if (res.status !== 0) throw new Error(`${path.basename(dir)}: npm ci failed\n${res.stdout || ''}${res.stderr || ''}`);
}

/** Tests and packs one folder with PolyKit's own tool. */
function packAddon(dir) {
  installDeps(dir);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-pack-'));
  const out = path.join(tmp, 'addon.pkaddon');
  try {
    for (const args of [['test', dir], ['pack', dir, '--out', out]]) {
      const res = spawnSync(process.execPath, [CLI, ...args], { encoding: 'utf8' });
      if (res.status !== 0) throw new Error(`${path.basename(dir)}: ${args[0]} failed\n${res.stdout}${res.stderr}`);
    }
    return fs.readFileSync(out);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function download(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'PolyKit' } });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Makes (or completes) the GitHub release "<id>-v<version>" and returns the file's address. The file is <id>.pkaddon,
 * so a repository with one addon keeps a stable releases/latest/download address.
 */
function githubRelease({ id, name, version, bytes, dir, repo }) {
  const tag = `${id}-v${version}`;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-release-'));
  const file = path.join(tmp, `${id}.pkaddon`);
  fs.writeFileSync(file, bytes);
  const gh = (...args) => spawnSync('gh', [...args, '--repo', repo], { encoding: 'utf8' });
  try {
    let res;
    if (gh('release', 'view', tag).status === 0) res = gh('release', 'upload', tag, file, '--clobber');
    else {
      const notes = [`${id}-v${version}.md`, `v${version}.md`]
        .flatMap((n) => [path.join(dir, '.github', 'release-notes', n), path.join(dir, '..', '.github', 'release-notes', n)])
        .find((p) => fs.existsSync(p));
      res = gh('release', 'create', tag, file, '--title', `${name} ${version}`,
        ...(process.env.GITHUB_SHA ? ['--target', process.env.GITHUB_SHA] : []),
        ...(notes ? ['--notes-file', notes] : ['--notes', `${name} ${version}`]));
    }
    if (res.status !== 0) throw new Error(`${tag}: could not release it.\n${res.stderr}`);
    return `https://github.com/${repo}/releases/download/${tag}/${id}.pkaddon`;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

/** The new list, or what is wrong. Nothing is released unless every addon is fine. */
async function buildList({ root, repo, check = false, pack = packAddon, fetchBytes = download, release = githubRelease }) {
  const previous = readJson(path.join(root, LIST), { addons: [] });
  const problems = [];
  const found = [];
  for (const dir of addonFolders(root)) {
    const bytes = pack(dir);
    const pkg = open(bytes);
    const { id, version } = pkg.manifest;
    if (found.some((f) => f.pkg.manifest.id === id)) problems.push(`${id}: two folders use this id.`);
    const versions = previous.addons.find((a) => a.id === id)?.versions || [];
    const listed = versions.find((v) => v.version === version);
    if (listed) {
      if (!sameContents(pkg, open(await fetchBytes(listed.url)))) {
        problems.push(`${id}: it changed since ${version} was released. Raise "version" in its addon.json.`);
      }
    } else if (versions.some((v) => compareVersions(v.version, version) > 0)) {
      problems.push(`${id}: version ${version} is lower than one already listed.`);
    }
    found.push({ dir, bytes, pkg, versions, isNew: !listed });
  }
  if (!found.length) problems.push('No addon.json found.');
  if (problems.length) return { problems, released: [], list: null };

  const released = [];
  const addons = [];
  for (const { dir, bytes, pkg, versions, isNew } of found) {
    const { id, name, version, polykit, description, homepage } = pkg.manifest;
    const listing = readJson(path.join(dir, 'listing.json'), {});
    const { logo, facts } = describeAddon(pkg);
    let all = versions;
    if (isNew) {
      released.push(`${id} ${version}`);
      const url = check ? '' : await release({ id, name, version, bytes, dir, repo });
      all = [{ version, polykit: String(polykit || '').replace(/^>=\s*/, ''), url, sha256: sha256(bytes), size: bytes.length }, ...versions];
    }
    addons.push({
      id,
      name,
      category: listing.category || 'Miscellaneous',
      summary: listing.summary || description || '',
      homepage: homepage || `https://github.com/${repo}`,
      logo,
      facts,
      versions: all,
    });
  }
  return { problems, released, list: { format: FORMAT, name: previous.name || repo, addons } };
}

async function main(argv) {
  const check = argv.includes('--check');
  const root = path.resolve(argv.find((a) => !a.startsWith('--')) || '.');
  const repo = process.env.GITHUB_REPOSITORY || '';
  if (!repo && !check) throw new Error('GITHUB_REPOSITORY is not set, so there is nowhere to release to. Use --check.');
  const { problems, released, list } = await buildList({ root, repo, check });
  if (problems.length) throw new Error(problems.join('\n'));
  if (!check) fs.writeFileSync(path.join(root, LIST), `${JSON.stringify(list, null, 2)}\n`);
  console.log(released.length ? `${check ? 'Would release' : 'Released'}: ${released.join(', ')}` : 'No new versions.');
}

if (require.main === module) main(process.argv.slice(2)).catch((err) => { console.error(err.message); process.exit(1); });
module.exports = { buildList, addonFolders, sameContents };
