'use strict';

// Replacing the files of a release that is out: nobody may see a mix, and a run that fails early changes nothing.
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');

const { replaceFiles } = require('../../scripts/replace-release-files');
const { pickAsset } = require('../../src/services/updates');

const FILES = ['PolyKit-1.0.0-Windows-x64-Setup.exe', 'PolyKit-1.0.0-macOS-arm64.dmg', 'PolyKit-1.0.0-macOS-arm64.zip', 'PolyKit-1.0.0-Linux-x86_64.AppImage', 'PolyKit-1.0.0-Linux-x64.tar.gz'];

/** A GitHub with one published release and one draft. `trip(method, path)` may answer with a status to fail with. */
async function gitHub({ fresh = FILES, trip = () => 0 } = {}) {
  let next = 100;
  const asset = (name, text) => ({ id: (next += 1), name, bytes: Buffer.from(text) });
  const state = { tag: 'old', releases: [
    { id: 1, tag_name: 'v1.0.0', draft: false, assets: FILES.map((n) => asset(n, `old ${n}`)) },
    { id: 2, tag_name: 'v1.0.0-next', draft: true, assets: fresh.map((n) => asset(n, `new ${n}`)) },
  ], seen: [] };
  const shown = (a) => ({ id: a.id, name: a.name, size: a.bytes.length, digest: `sha256:${crypto.createHash('sha256').update(a.bytes).digest('hex')}`, browser_download_url: `https://example.org/${a.id}` });
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const { pathname, searchParams } = new URL(req.url, 'http://x');
    const at = pathname.replace('/repos/me/app/', '');
    const say = (status, data) => { res.writeHead(status); res.end(data === undefined ? '' : Buffer.isBuffer(data) ? data : JSON.stringify(data)); };
    const bad = trip(req.method, at, state);
    if (bad) return say(bad, { message: 'no' });
    const release = (id) => state.releases.find((r) => r.id === Number(id));
    const home = () => state.releases.find((r) => r.assets.some((a) => a.id === Number(at.split('/').at(-1))));
    if (at === 'releases') return say(200, state.releases.map((r) => ({ id: r.id, tag_name: r.tag_name, draft: r.draft, upload_url: `http://127.0.0.1:${server.address().port}/repos/me/app/up/${r.id}{?name,label}` })));
    if (/^releases\/\d+\/assets$/.test(at)) return say(200, release(at.split('/')[1]).assets.map(shown));
    if (at.startsWith('up/')) {
      const a = asset(searchParams.get('name'), body);
      release(at.split('/')[1]).assets.push(a);
      return say(201, shown(a));
    }
    if (at.startsWith('releases/assets/')) {
      const r = home();
      if (!r) return say(404, {});
      const a = r.assets.find((x) => x.id === Number(at.split('/').at(-1)));
      if (req.method === 'GET') return say(200, a.bytes);
      if (req.method === 'DELETE') r.assets = r.assets.filter((x) => x !== a);
      else {
        const { name } = JSON.parse(body);
        if (r.assets.some((x) => x.name === name)) return say(422, { message: 'already_exists' });
        a.name = name;
      }
      state.seen.push(r.assets.map((x) => x.name));
      return req.method === 'DELETE' ? say(204) : say(200, shown(a));
    }
    if (at === 'git/refs/tags/v1.0.0') { state.tag = JSON.parse(body).sha; return say(200, {}); }
    if (req.method === 'DELETE') { state.releases = state.releases.filter((r) => r.id !== Number(at.split('/')[1])); return say(204); }
    return say(404, {});
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const run = (sha = 'new') => replaceFiles({ tag: 'v1.0.0', held: 'v1.0.0-next', sha, repo: 'me/app', token: 't', api: `http://127.0.0.1:${server.address().port}`, log: () => {}, pause: 1 }).finally(() => server.close());
  const files = () => Object.fromEntries(state.releases[0].assets.map((a) => [a.name, String(a.bytes)]));
  return { state, run, files };
}

const all = (word, names = FILES) => Object.fromEntries(names.map((n) => [n, `${word} ${n}`]));

test('every file is swapped under its name, the tag moves, and the draft goes', async () => {
  const hub = await gitHub();
  await hub.run();
  assert.deepEqual(hub.files(), all('new'));
  assert.deepEqual([hub.state.tag, hub.state.releases.length], ['new', 1]);
  for (const names of hub.state.seen) assert.ok(FILES.filter((n) => !names.includes(n)).length <= 1, 'one file at a time is away');
});

test('only the Mac files: the others and the tag stay', async () => {
  const mac = FILES.filter((n) => n.includes('macOS'));
  const hub = await gitHub({ fresh: mac });
  await hub.run('');
  assert.deepEqual(hub.files(), { ...all('old'), ...all('new', mac) });
  assert.equal(hub.state.tag, 'old');
});

test('nothing changes when a file is missing, a name is new, an upload fails or the tag cannot move', async () => {
  const cases = [
    { fresh: FILES.slice(1) },
    { fresh: [...FILES, 'PolyKit-1.0.1-Windows-x64-Setup.exe'] },
    { trip: (method, at, s) => (at.startsWith('up/') && s.releases[0].assets.length === 8 ? 500 : 0) },
    { trip: (method, at) => (at.startsWith('git/refs') ? 403 : 0) },
  ];
  for (const options of cases) {
    const hub = await gitHub(options);
    await assert.rejects(hub.run());
    const files = hub.files();
    assert.deepEqual(Object.fromEntries(FILES.map((n) => [n, files[n]])), all('old'));
    assert.equal(hub.state.tag, 'old');
  }
});

test('GitHub being behind itself is no reason to leave a file away, and what waits is never taken for an update', async () => {
  let turns = 0;
  const hub = await gitHub({ trip: (method, at) => (method === 'PATCH' && at.startsWith('releases/assets/') && (turns += 1) % 3 ? 422 : 0) });
  await hub.run();
  assert.deepEqual(hub.files(), all('new'));
  const names = FILES.map((n) => ({ name: `${n}.next`, browser_download_url: 'x' }));
  for (const [platform, arch, more] of [['win32', 'x64'], ['darwin', 'arm64'], ['darwin', 'arm64', { update: true }], ['linux', 'x64', { appImage: true }]]) assert.equal(pickAsset({ assets: names }, { platform, arch, ...more }), null);
});
