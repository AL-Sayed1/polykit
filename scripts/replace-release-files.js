'use strict';

// Puts newly built files in the place of the ones a published release has, under the same names, so that nobody gets a
// mix or a file that is only half there. release.yml runs it once every system has been built and tested:
//   node scripts/replace-release-files.js <tag> <draft tag that holds the new files> [commit the tag moves to]
// Everything slow happens beside the old files. Then the tag moves, and each file is swapped by taking the old one away and
// renaming the new one, which takes about a second. Without a commit (only the Mac files are new) the tag stays.
// Environment: GH_TOKEN, GITHUB_REPOSITORY and, for tests, GITHUB_API_URL.

const crypto = require('node:crypto');

const WAITING = '.next'; // no PolyKit takes a file with this ending for an update

async function replaceFiles({ tag, held, sha = '', repo, token, api = 'https://api.github.com', log = console.log, pause = 2000 }) {
  async function call(method, address, { body, raw, type = 'application/json', accept = 'application/vnd.github+json' } = {}) {
    const res = await fetch(address.startsWith('http') ? address : `${api}/repos/${repo}/${address}`, {
      method,
      headers: { Accept: accept, Authorization: `Bearer ${token}`, 'User-Agent': 'polykit-release', ...(body || raw ? { 'Content-Type': type } : {}) },
      body: raw || (body ? JSON.stringify(body) : undefined),
    });
    if (!res.ok) throw new Error(`${method} ${address}: ${res.status} ${(await res.text()).slice(0, 300)}`);
    if (accept === 'application/octet-stream') return Buffer.from(await res.arrayBuffer());
    return res.status === 204 ? null : res.json();
  }
  /** GitHub is sometimes a moment behind itself, so a step is tried again before it counts as failed. */
  async function stubborn(work) {
    for (let left = 5; ; left -= 1) {
      try {
        return await work();
      } catch (err) {
        if (!left) throw err;
        log(`  again: ${err.message}`);
        await new Promise((r) => setTimeout(r, pause));
      }
    }
  }
  const digestOf = (bytes) => `sha256:${crypto.createHash('sha256').update(bytes).digest('hex')}`;
  const assetsOf = (id) => call('GET', `releases/${id}/assets?per_page=100`);

  const releases = await call('GET', 'releases?per_page=50');
  const live = releases.find((r) => r.tag_name === tag && !r.draft);
  const draft = releases.find((r) => r.tag_name === held && r.draft);
  if (!live) throw new Error(`There is no published release ${tag}.`);
  if (!draft) throw new Error(`There is no draft ${held} with the new files.`);
  const [old, fresh] = [await assetsOf(live.id), await assetsOf(draft.id)];
  const known = old.filter((a) => !a.name.endsWith(WAITING)).map((a) => a.name);
  const names = fresh.map((a) => a.name);
  const strangers = names.filter((n) => !known.includes(n));
  const missing = known.filter((n) => !names.includes(n));
  if (!names.length || strangers.length || (sha && missing.length)) {
    throw new Error(`The new files are not the ones ${tag} has. New: ${names.join(', ') || 'none'}. ${tag}: ${known.join(', ')}.`);
  }

  for (const a of old.filter((x) => x.name.endsWith(WAITING))) await call('DELETE', `releases/assets/${a.id}`); // a run that broke off
  const waiting = [];
  const upload = live.upload_url.replace(/\{.*$/, '');
  for (const a of fresh) {
    const bytes = await stubborn(async () => {
      const got = await call('GET', `releases/assets/${a.id}`, { accept: 'application/octet-stream' });
      if (got.length !== a.size || (a.digest && a.digest !== digestOf(got))) throw new Error(`${a.name} did not arrive whole`);
      return got;
    });
    const put = await call('POST', `${upload}?name=${encodeURIComponent(a.name + WAITING)}`, { raw: bytes, type: 'application/octet-stream' });
    if (put.size !== bytes.length || (put.digest && put.digest !== digestOf(bytes))) throw new Error(`${a.name} was not stored whole`);
    waiting.push({ name: a.name, id: put.id, digest: digestOf(bytes) });
    log(`${a.name}: ready beside the old one`);
  }

  if (sha) {
    await call('PATCH', `git/refs/tags/${tag}`, { body: { sha, force: true } });
    log(`${tag} is ${sha} now`);
  }
  for (const w of waiting) {
    const before = old.find((a) => a.name === w.name);
    await stubborn(() => call('DELETE', `releases/assets/${before.id}`).catch((err) => { if (!/: 404 /.test(err.message)) throw err; }));
    await stubborn(() => call('PATCH', `releases/assets/${w.id}`, { body: { name: w.name } }));
    log(`${w.name}: replaced`);
  }

  await stubborn(async () => {
    const now = await assetsOf(live.id);
    const wrong = waiting.filter((w) => !now.some((a) => a.name === w.name && a.id === w.id && (!a.digest || a.digest === w.digest)));
    if (wrong.length || now.some((a) => a.name.endsWith(WAITING))) throw new Error(`${tag} does not have the new files yet: ${wrong.map((w) => w.name).join(', ')}`);
  });
  await call('DELETE', `releases/${draft.id}`);
  log(`${tag} has ${waiting.length} new files.`);
}

module.exports = { replaceFiles };

if (require.main === module) {
  const [tag, held, sha] = process.argv.slice(2);
  replaceFiles({ tag, held, sha, repo: process.env.GITHUB_REPOSITORY, token: process.env.GH_TOKEN, api: process.env.GITHUB_API_URL }).catch((err) => {
    console.error(`::error::${err.message}`);
    process.exit(1);
  });
}
