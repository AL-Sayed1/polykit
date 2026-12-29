'use strict';

// The addon store: links people paste, repositories they add, updates and everything that can go wrong with them, and
// putting an addon in place without a restart (src/main/addonStore.js, src/main/addonHost.js applyNow).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { createAddonHost } = require('../../src/main/addonHost');
const { createAddonStore } = require('../../src/main/addonStore');
const { createConfigStore } = require('../../src/services/configStore');
const { readRepositoryLink, OFFICIAL_SOURCE } = require('../../src/services/addonSources');
const { buildPackage } = require('../../src/services/addonPackage');

const DAY = 24 * 60 * 60 * 1000;
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(8)]);

/** Internet, PolyKit and its data folder, all made up. */
function world(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-store-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const net = new Map(); // address → JSON or bytes; missing ones cannot be reached
  const asked = [];
  const clock = { now: Date.UTC(2027, 0, 1) };
  const answer = (url) => {
    asked.push(url);
    if (!net.has(url)) return { ok: false };
    const body = net.get(url);
    const bytes = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
    return { ok: true, url, text: async () => bytes.toString(), json: async () => JSON.parse(bytes), arrayBuffer: async () => bytes };
  };
  /** A .pkaddon whose main module writes what happens to it into globalThis.pkStoreLog. */
  const pack = (id, version, { main = true, deactivate = true, mcp = false, scripts = false, note = version } = {}) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-src-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const files = {
      'addon.json': JSON.stringify({ id, name: id.toUpperCase(), version, ...(main ? { main: 'main.js' } : {}), ...(mcp ? { mcp: 'mcp.js' } : {}), ...(scripts ? { renderer: { scripts: ['app.js'] } } : {}) }),
      ...(main ? { 'main.js': `const says = require('./says.js'); exports.activate = (api) => { globalThis.pkStoreLog.push('on ' + says); api.ipc.handle('says', () => says); api.menu.add({ label: says, view: 'tasks' }); };${deactivate ? "exports.deactivate = () => { globalThis.pkStoreLog.push('off ' + says); };" : ''}`, 'says.js': `module.exports = ${JSON.stringify(note)};` } : {}),
      ...(mcp ? { 'mcp.js': 'exports.register = () => {};' } : {}),
      ...(scripts ? { 'app.js': '1;' } : {}),
    };
    for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body);
    return buildPackage(dir);
  };
  const factsFor = ({ main = true, mcp = false } = {}) => [...(main ? [{ id: 'main', title: 'm' }] : []), ...(mcp ? [{ id: 'mcp', title: 'x' }] : [])];
  /** Puts a repository online: { id: [[version, options], ...newest first] }. */
  const publish = (repo, addons, more = {}) => {
    const url = `https://raw.githubusercontent.com/${repo}/HEAD/addons.json`;
    const list = Object.entries(addons).map(([id, versions]) => ({
      id,
      name: id.toUpperCase(),
      facts: factsFor(versions[0][1]),
      pictures: [{ url: `https://raw.githubusercontent.com/${repo}/abc/store/1.webp`, sha256: sha(WEBP), caption: 'One' }],
      versions: versions.map(([version, options]) => {
        const bytes = pack(id, version, options);
        const file = `https://github.com/${repo}/releases/download/${id}-v${version}/${id}.pkaddon`;
        net.set(file, bytes);
        return { version, polykit: '', url: file, sha256: sha(bytes), size: bytes.length };
      }),
    }));
    net.set(url, { format: 1, name: repo, repository: repo, addons: list, ...more });
    net.set(`https://raw.githubusercontent.com/${repo}/abc/store/1.webp`, WEBP);
    return url;
  };
  const owner = (repo, ownerId, repoId) => net.set(`https://api.github.com/repos/${repo}`, { id: repoId, full_name: repo, description: 'About it', owner: { id: ownerId } });
  const officialRepo = 'polykit/official';
  const official = (addons) => {
    publish(officialRepo, addons);
    net.set(OFFICIAL_SOURCE.url, { format: 1, repositories: [`https://raw.githubusercontent.com/${officialRepo}/HEAD/addons.json`] });
  };
  official({});
  const start = async (hostOptions = {}) => {
    for (const file of Object.keys(require.cache)) if (file.includes('pk-store-')) delete require.cache[file]; // a new PolyKit has read nothing yet
    const host = createAddonHost({ store: createConfigStore({ dataDir }), appVersion: '9.0.0', env: {}, ...hostOptions });
    host.applyPending();
    host.loadAll();
    await host.activateAll();
    const store = createAddonStore({ addonHost: host, appVersion: '9.0.0', fetchImpl: async (url) => answer(url), now: () => clock.now });
    return { host, store };
  };
  globalThis.pkStoreLog = [];
  return { dataDir, net, asked, clock, publish, owner, official, pack, start };
}
const repoOf = (store, id) => store.state().repositories.find((r) => r.id === id);
const installed = (store, id) => store.state().installed.find((a) => a.id === id);

test('a pasted link is read the way people copy it', () => {
  const list = (input) => readRepositoryLink(input)?.url;
  const raw = 'https://raw.githubusercontent.com/someone/my-addons/HEAD/addons.json';
  for (const input of [
    'https://github.com/someone/my-addons', 'http://www.github.com/someone/my-addons/', 'github.com/someone/my-addons.git', ' someone/my-addons ',
    'https://github.com/someone/my-addons/tree/main/addons?tab=readme#top', 'polykit://repository?url=https%3A%2F%2Fgithub.com%2Fsomeone%2Fmy-addons',
  ]) assert.equal(list(input), raw, input);
  assert.equal(readRepositoryLink('github.com/someone/my-addons').where, 'github.com/someone/my-addons');
  assert.equal(list('https://example.org/lists/addons.json?v=2'), 'https://example.org/lists/addons.json?v=2');
  assert.equal(list('example.org/polykit/'), 'https://example.org/polykit/addons.json');
  for (const bad of ['', 'hello', 'https://github.com/someone', 'javascript:alert(1)', 'file:///etc/passwd', 'https://a:b@example.org/x.json', 'polykit://addon/x', 'polykit://repository?url=polykit://repository', 'two words']) {
    assert.equal(readRepositoryLink(bad), null, bad);
  }
});

test('a repository shows what it has before it is added, and nothing is installed by adding it', async (t) => {
  const w = world(t);
  w.publish('someone/my-addons', { alpha: [['1.0.0']] });
  w.owner('someone/my-addons', 7, 70);
  const { store } = await w.start();
  assert.deepEqual(w.asked, [], 'nothing is asked for before the store is opened');
  const seen = await store.preview('https://github.com/someone/my-addons');
  assert.deepEqual([seen.repository.name, seen.repository.about, seen.repository.addons.map((a) => a.id)], ['my-addons', 'About it', ['alpha']]);
  assert.equal(store.state().repositories.length, 1);
  const { id } = await store.add('someone/my-addons');
  assert.deepEqual([repoOf(store, id).where, repoOf(store, id).auto, repoOf(store, id).count], ['github.com/someone/my-addons', false, 1]);
  assert.deepEqual(store.state().installed, []);
  assert.equal((await store.preview('github.com/Someone/My-Addons')).reason, 'have');
  assert.equal((await store.preview('someone/nothing')).reason, 'none');
  assert.equal((await store.preview('hello')).reason, 'link');
  const again = (await w.start()).store;
  assert.deepEqual([repoOf(again, id).name, repoOf(again, id).count], ['my-addons', 1], 'it is still there after a restart, with its last list');
});

test('getting, updating, switching off and removing an addon take no restart', async (t) => {
  const w = world(t);
  w.official({ alpha: [['1.0.0', { scripts: true }]] });
  const { host, store } = await w.start();
  await store.refresh();
  const got = await store.get('official', 'alpha');
  assert.deepEqual([got.success, got.live, got.page], [true, true, 'load']);
  assert.equal(await host.invoke('alpha', 'says'), '1.0.0');
  assert.deepEqual(host.menuItems().map((i) => i.label), ['1.0.0']);

  w.official({ alpha: [['1.1.0', { scripts: true }], ['1.0.0', { scripts: true }]] });
  await store.refresh({ force: true });
  assert.deepEqual(store.state().updates.map((u) => [u.id, u.from, u.version]), [['alpha', '1.0.0', '1.1.0']]);
  assert.deepEqual((({ live, page }) => [live, page])(await store.get('official', 'alpha')), [true, 'reload']);
  assert.equal(await host.invoke('alpha', 'says'), '1.1.0', 'the new files run, not the ones already read');
  assert.deepEqual(host.menuItems().map((i) => i.label), ['1.1.0']);
  assert.deepEqual(store.state().updates, []);

  fs.mkdirSync(path.join(w.dataDir, 'addon-data', 'alpha'), { recursive: true });
  assert.equal((await store.setEnabled('alpha', false)).page, 'reload');
  assert.deepEqual([installed(store, 'alpha').status, installed(store, 'alpha').pendingToggle, host.menuItems().length], ['off', false, 0]);
  assert.equal((await store.setEnabled('alpha', true)).page, 'load');
  const gone = await store.uninstall('alpha');
  assert.deepEqual([gone.live, store.state().installed.length], [true, 0]);
  assert.ok(!fs.existsSync(path.join(w.dataDir, 'addon-data', 'alpha')) && !fs.existsSync(path.join(host.addonsDir, 'alpha')));
  assert.deepEqual(globalThis.pkStoreLog, ['on 1.0.0', 'off 1.0.0', 'on 1.1.0', 'off 1.1.0', 'on 1.1.0', 'off 1.1.0']);
});

test('an addon that cannot say it stopped keeps running until PolyKit restarts', async (t) => {
  const w = world(t);
  w.official({ alpha: [['1.0.0', { deactivate: false }]] });
  const { host, store } = await w.start();
  await store.get('official', 'alpha');
  w.official({ alpha: [['2.0.0'], ['1.0.0', { deactivate: false }]] });
  await store.refresh({ force: true });
  assert.equal((await store.get('official', 'alpha')).live, false);
  assert.equal(await host.invoke('alpha', 'says'), '1.0.0');
  assert.deepEqual(store.state().ready, ['alpha']);
  assert.equal(await (await w.start()).host.invoke('alpha', 'says'), '2.0.0');
});

test('an update that can do something new asks first, also where updates install by themselves', async (t) => {
  const w = world(t);
  w.official({ alpha: [['1.0.0']], beta: [['1.0.0']] });
  const { host, store } = await w.start();
  for (const id of ['alpha', 'beta']) await store.get('official', id);
  w.official({ alpha: [['2.0.0', { mcp: true }], ['1.0.0']], beta: [['1.1.0'], ['1.0.0']] });
  assert.deepEqual(await store.check(), ['beta'], 'the plain update is fetched, the other waits');
  assert.equal(await host.invoke('beta', 'says'), '1.0.0', 'and it is not put in place under the person’s hands');
  assert.deepEqual([store.state().ready, store.state().updates.map((u) => [u.id, u.added.map((f) => f.id)])], [['beta'], [['alpha', ['mcp']]]]);
  assert.equal((await store.finish('beta')).live, true);
  assert.equal(await host.invoke('beta', 'says'), '1.1.0');

  const asks = await store.get('official', 'alpha');
  assert.deepEqual([asks.asks.map((f) => f.id), await host.invoke('alpha', 'says')], [['mcp'], '1.0.0']);
  assert.equal((await store.get('official', 'alpha', { agreed: true })).live, true);
  assert.equal(await host.invoke('alpha', 'says'), '2.0.0');
});

test('other repositories update by themselves only where that was switched on, and official ones until it is switched off', async (t) => {
  const w = world(t);
  w.publish('someone/a', { alpha: [['1.0.0']] });
  const { store } = await w.start();
  const { id } = await store.add('someone/a');
  await store.get(id, 'alpha');
  w.publish('someone/a', { alpha: [['1.1.0'], ['1.0.0']] });
  assert.deepEqual(await store.check(), []);
  assert.equal(store.state().updates.length, 1, 'it is shown');
  store.setAuto(id, true);
  assert.deepEqual(await store.check(), ['alpha']);
  assert.equal(store.state().recent[0].auto, true);
  assert.equal(repoOf(store, 'official').auto, true);
  store.setAuto('official', false);
  assert.equal(repoOf((await w.start()).store, 'official').auto, false);
});

test('two repositories with one addon: it updates only from where it came, and can be moved over', async (t) => {
  const w = world(t);
  w.official({ alpha: [['1.0.0']] });
  w.publish('someone/a', { alpha: [['5.0.0', { note: 'theirs' }]] });
  const { host, store } = await w.start();
  const { id } = await store.add('someone/a');
  await store.refresh();
  assert.deepEqual(store.state().addons.filter((a) => a.id === 'alpha').map((a) => a.source), ['official', id], 'both show, the official one first');
  await store.get('official', 'alpha');
  assert.deepEqual(store.state().updates, []);
  assert.equal(installed(store, 'alpha').source, 'official');
  await store.get(id, 'alpha');
  assert.deepEqual([installed(store, 'alpha').source, await host.invoke('alpha', 'says')], [id, 'theirs']);
});

test('a repository that cannot be reached keeps its addons working and says since when', async (t) => {
  const w = world(t);
  const url = w.publish('someone/a', { alpha: [['1.0.0']] });
  const { host, store } = await w.start();
  const { id } = await store.add('someone/a');
  await store.get(id, 'alpha');
  const since = w.clock.now;
  w.net.delete(url);
  w.clock.now += 8 * DAY;
  await store.refresh();
  const repo = repoOf(store, id);
  assert.deepEqual([repo.okAt, repo.count, Boolean(repo.problem)], [since, 1, true]);
  assert.equal(await host.invoke('alpha', 'says'), '1.0.0');
  assert.equal(repoOf(store, 'official').problem, '', 'one that is down does not stop the others');
});

test('a repository that now belongs to someone else gives nothing until the person agrees', async (t) => {
  const w = world(t);
  w.publish('someone/a', { alpha: [['1.0.0']] });
  w.owner('someone/a', 7, 70);
  const { store } = await w.start();
  const { id } = await store.add('someone/a');
  store.setAuto(id, true);
  await store.get(id, 'alpha');
  // The account was given up and somebody else took its name.
  w.publish('someone/a', { alpha: [['9.0.0'], ['1.0.0']] });
  w.owner('someone/a', 8, 80);
  assert.deepEqual(await store.check(), []);
  assert.deepEqual([repoOf(store, id).movedTo, store.state().updates], ['someone/a', []]);
  assert.match((await store.get(id, 'alpha')).message, /belongs to someone else/);

  // It was handed over, and its list says where it lives now.
  w.owner('someone/a', 7, 70);
  await store.refresh({ force: true });
  assert.equal(repoOf(store, id).movedTo, '', 'back with its owner');
  w.net.delete('https://api.github.com/repos/someone/a');
  w.publish('another/a', { alpha: [['1.2.0'], ['1.0.0']] });
  w.net.set('https://raw.githubusercontent.com/someone/a/HEAD/addons.json', w.net.get('https://raw.githubusercontent.com/another/a/HEAD/addons.json'));
  await store.refresh({ force: true });
  assert.equal(repoOf(store, id).movedTo, 'another/a');
  await store.acceptMove(id);
  assert.deepEqual([repoOf(store, id).where, store.state().updates.map((u) => u.version)], ['github.com/another/a', ['1.2.0']]);
});

test('removing a repository keeps its addons without updates, or removes them too', async (t) => {
  const w = world(t);
  w.publish('someone/a', { alpha: [['1.0.0']] });
  w.official({ alpha: [['7.0.0']] });
  const { host, store } = await w.start();
  const first = await store.add('someone/a');
  await store.get(first.id, 'alpha');
  await store.remove(first.id);
  await store.refresh({ force: true });
  assert.equal(repoOf(store, first.id), undefined);
  assert.equal(await host.invoke('alpha', 'says'), '1.0.0');
  assert.deepEqual(store.state().updates, [], 'no other repository takes it over');

  const second = await store.add('someone/a');
  await store.get(second.id, 'alpha');
  const res = await store.remove(second.id, { addons: true });
  assert.deepEqual([res.live, store.state().installed.length], [true, 0]);
  assert.equal((await store.remove('official')).success, false);
});

test('an addon its maker moves to another of their repositories follows it, with everything it saved', async (t) => {
  for (const how of ['the first repository lists it no more', 'the person removed the first repository', 'it is removed after the move']) {
    const w = world(t);
    w.official({ other: [['1.0.0']] });
    w.publish('polykit/early', { alpha: [['0.9.0']], beta: [['1.0.0']] });
    const first = await w.start();
    const { id } = await first.store.add('polykit/early');
    await first.store.get(id, 'alpha');
    const saved = createConfigStore({ dataDir: w.dataDir });
    saved.saveConfig({ addons: { alpha: { folder: 'mine', secrets: { token: 'enc:kept' } } } });
    const kept = path.join(w.dataDir, 'addon-data', 'alpha', 'state.json');
    fs.mkdirSync(path.dirname(kept), { recursive: true });
    fs.writeFileSync(kept, '{"seen":3}');

    if (how === 'the person removed the first repository') {
      await first.store.remove(id);
      await first.store.refresh({ force: true });
      assert.deepEqual([installed(first.store, 'alpha').source, first.store.state().updates], ['removed:polykit', []], 'nothing lists it yet');
    }
    w.official({ other: [['1.0.0']], alpha: [['1.0.0'], ['0.9.0']] });
    if (how === 'it is removed after the move') {
      await first.store.refresh({ force: true });
      assert.equal(installed(first.store, 'alpha').source, id, 'a repository that still lists it keeps it');
      await first.store.remove(id);
      assert.equal(installed(first.store, 'alpha').source, 'official', 'at once');
    }
    w.publish('polykit/early', { beta: [['1.0.0']] });
    assert.deepEqual(await first.store.check(), ['alpha'], `${how}: updated like any official addon`);

    const next = await w.start();
    assert.deepEqual([installed(next.store, 'alpha').source, installed(next.store, 'alpha').version, await next.host.invoke('alpha', 'says')], ['official', '1.0.0', '1.0.0'], how);
    assert.equal(fs.readFileSync(kept, 'utf8'), '{"seen":3}');
    const { alpha } = createConfigStore({ dataDir: w.dataDir }).loadConfig().addons;
    assert.deepEqual([alpha.folder, alpha.secrets.token], ['mine', 'enc:kept']);
  }
});

test('an addon is not handed over by a list that did not answer, needs a newer PolyKit, or belongs to someone else', async (t) => {
  const w = world(t);
  const url = w.publish('polykit/early', { alpha: [['0.9.0']] });
  w.owner('polykit/early', 7, 70);
  w.publish('someone/a', { alpha: [['3.0.0']] });
  w.net.get('https://raw.githubusercontent.com/someone/a/HEAD/addons.json').repository = 'polykit/early'; // it only says so
  w.official({ alpha: [['1.0.0']] });
  const { store } = await w.start();
  const { id } = await store.add('polykit/early');
  await store.get(id, 'alpha');
  const from = async () => {
    await store.refresh({ force: true });
    return installed(store, 'alpha').source;
  };
  const list = w.net.get(url);
  w.net.delete(url);
  assert.equal(await from(), id, 'offline');
  w.net.set(url, { ...list, addons: [{ ...list.addons[0], versions: [{ ...list.addons[0].versions[0], version: '2.0.0', polykit: '99.0.0' }] }] });
  assert.equal(await from(), id, 'still listed, for a later PolyKit');
  w.publish('polykit/early', {});
  w.owner('polykit/early', 8, 80);
  assert.equal(await from(), id, 'the repository changed hands');
  w.owner('polykit/early', 7, 70);
  w.official({});
  await store.add('someone/a');
  assert.equal(await from(), id, 'nobody else can take it');
  w.official({ alpha: [['1.0.0']] });
  assert.equal(await from(), 'official');
});

test('a file or picture that does not match its list is refused', async (t) => {
  const w = world(t);
  w.official({ alpha: [['1.0.0']] });
  const { store } = await w.start();
  await store.refresh();
  w.net.set('https://github.com/polykit/official/releases/download/alpha-v1.0.0/alpha.pkaddon', w.pack('alpha', '1.0.0', { note: 'swapped' }));
  assert.match((await store.get('official', 'alpha')).message, /does not match/);
  assert.deepEqual(store.state().installed, []);

  const picture = 'https://raw.githubusercontent.com/polykit/official/abc/store/1.webp';
  w.net.set(picture, Buffer.concat([WEBP, Buffer.from('x')]));
  assert.equal((await store.picture('official', 'alpha', 0)).success, false);
  w.net.set(picture, WEBP);
  assert.match((await store.picture('official', 'alpha', 0)).src, /^data:image\/webp;base64,/);
  w.net.delete(picture);
  assert.equal((await store.picture('official', 'alpha', 0)).success, true, 'it is kept, so it also shows offline');
  assert.equal((await store.picture('official', 'alpha', 5)).success, false);
});

test('nobody without addons is checked for, and the store opens with what it saw last', async (t) => {
  const w = world(t);
  w.official({ alpha: [['1.0.0']] });
  const first = await w.start();
  assert.deepEqual([await first.store.check(), w.asked], [[], []]);
  await first.store.refresh();
  const again = await w.start();
  w.asked.length = 0;
  assert.deepEqual([again.store.state().addons.map((a) => a.id), w.asked], [['alpha'], []]);
  assert.equal((await again.store.get('official', 'alpha')).live, true);
});

test('the list builder puts an addon’s page in the list, and names what is wrong with one', async (t) => {
  const Builder = require('../../scripts/addon-list/build');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-listing-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'store'));
  fs.mkdirSync(path.join(root, '.github', 'release-notes'), { recursive: true });
  fs.writeFileSync(path.join(root, 'addon.json'), JSON.stringify({ id: 'demo', name: 'Demo', version: '1.0.0' }));
  fs.writeFileSync(path.join(root, 'store', '1.webp'), WEBP);
  fs.writeFileSync(path.join(root, '.github', 'release-notes', 'v1.0.0.md'), '- First.\n');
  const listing = { category: 'Study tools', tags: ['Fun'], summary: 'A demo.', description: ['One.', 'Two.'], pictures: [{ file: 'store/1.webp', caption: 'It works' }] };
  const build = (page, commit) => {
    fs.writeFileSync(path.join(root, 'listing.json'), JSON.stringify(page));
    return Builder.buildList({
      root, repo: 'someone/demo', commit, top: root, today: '2027-01-02', dateOf: () => '2026-01-01',
      pack: (dir) => buildPackage(dir, { include: ['addon.json'] }), release: () => 'https://example.org/demo', fetchBytes: async () => buildPackage(root, { include: ['addon.json'] }),
    });
  };
  const { list } = await build(listing, 'c1');
  const [addon] = list.addons;
  assert.deepEqual([list.repository, list.name], ['someone/demo', 'Demo'], 'a list with one addon is called what that is called');
  assert.deepEqual([addon.tags, addon.description, addon.versions[0].date, addon.versions[0].notes], [['Fun'], ['One.', 'Two.'], '2027-01-02', '- First.']);
  assert.deepEqual(addon.pictures, [{ url: 'https://raw.githubusercontent.com/someone/demo/c1/store/1.webp', sha256: sha(WEBP), caption: 'It works' }]);
  fs.writeFileSync(path.join(root, 'addons.json'), JSON.stringify(list));
  fs.writeFileSync(path.join(root, 'addons.json'), JSON.stringify({ ...list, name: 'My own words' }));
  assert.equal((await build(listing, 'c1')).list.name, 'My own words');
  assert.equal((await build({ ...listing, tags: ['Fun', 'New'] }, 'c2')).list.addons[0].pictures[0].url, addon.pictures[0].url, 'the same picture keeps its address');
  const { problems } = await build({ tags: 'Fun', description: 'One.', pictures: [{ file: '../x.webp', caption: '' }] }, 'c3');
  assert.deepEqual(problems.map((p) => /"(tags|description|caption)"|picture "\.\.\/x\.webp"/.test(p)), [true, true, true, true]);
});

test('an addon sees the addons beside it, finds the version that runs here, and can only open the store', async (t) => {
  const w = world(t);
  w.official({ alpha: [['1.0.0']] });
  const theirs = w.publish('someone/addons', { beta: [['3.0.0'], ['2.0.0']] });
  w.net.get(theirs).addons[0].versions[0].polykit = '>=10.0.0'; // the newest needs a newer PolyKit
  const opened = [];
  const { host } = await w.start();
  const store = createAddonStore({ addonHost: host, appVersion: '9.0.0', fetchImpl: async (url) => { const b = w.net.get(url); const bytes = Buffer.isBuffer(b) ? b : Buffer.from(JSON.stringify(b ?? null)); return b ? { ok: true, url, text: async () => bytes.toString(), json: async () => JSON.parse(bytes), arrayBuffer: async () => bytes } : { ok: false }; }, openLink: (link) => opened.push(link) });
  const looker = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-src-'));
  t.after(() => fs.rmSync(looker, { recursive: true, force: true }));
  fs.writeFileSync(path.join(looker, 'addon.json'), JSON.stringify({ id: 'looker', name: 'Looker', version: '1.0.0', main: 'main.js' }));
  fs.writeFileSync(path.join(looker, 'main.js'), 'exports.activate = (api) => { globalThis.pkLooker = api.addons; };');
  await store.installFile(buildPackage(looker));
  const addons = globalThis.pkLooker;
  let changes = 0;
  const off = addons.onChange(() => { changes += 1; });

  assert.deepEqual(await addons.find('beta', theirs), { id: 'beta', name: 'BETA', version: '2.0.0', summary: '', logo: '' }, 'from a repository the person does not have');
  assert.equal(store.state().repositories.length, 1, 'and it is not added by looking');
  assert.equal((await addons.find('alpha')).version, '1.0.0');
  assert.equal(await addons.find('gamma'), null);
  await assert.rejects(addons.find('beta', 'https://github.com/nobody/nothing'), /Could not load/);
  assert.throws(() => addons.show('../x'), /needs an addon id/);

  assert.equal(addons.show('beta', theirs), true);
  await store.add(theirs);
  addons.show('beta', theirs);
  addons.show('alpha');
  assert.deepEqual(opened, [`polykit://repository?url=${encodeURIComponent(theirs)}`, 'polykit://store/beta', 'polykit://store/alpha']);
  assert.deepEqual(addons.installed().map((a) => a.id), ['looker'], 'showing installs nothing');

  await store.get(store.state().repositories[1].id, 'beta');
  await store.setEnabled('beta', false);
  assert.deepEqual(addons.installed().map((a) => [a.id, a.version, a.on, a.repository]), [['beta', '2.0.0', false, theirs], ['looker', '1.0.0', true, '']]);
  await new Promise((r) => { setTimeout(r, 5); });
  assert.ok(changes >= 3);
  off();
});

test('saved data brought to an addon goes in place when the addon is not looking, and never over newer work', async (t) => {
  const w = world(t);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-src-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const make = (id, main, more = {}) => {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id, name: id, version: '1.0.0', main: 'main.js', ...more }));
    fs.writeFileSync(path.join(dir, 'main.js'), main);
    fs.writeFileSync(path.join(dir, 'app.js'), '1;');
    return buildPackage(dir);
  };
  const REMEMBERS = "let save; exports.activate = (api) => { save = api.data.readJson('save.json', { n: 0 }); globalThis.pkData[api.id] = { save: () => save, api }; }; exports.deactivate = () => { globalThis.pkStoreLog.push('stopped'); };";
  globalThis.pkData = {};
  let win = null;
  let closed = false;
  const { host, store } = await w.start({ getMainWindow: () => win, isClosedToTray: () => closed });
  await store.installFile(make('mover', "exports.activate = (api) => { globalThis.pkMover = api; };"));
  await store.installFile(make('plain', REMEMBERS));
  await store.installFile(make('paged', REMEMBERS, { renderer: { scripts: ['app.js'] } }));
  const { addons } = globalThis.pkMover;
  const bytes = (v) => Buffer.from(JSON.stringify(v));
  const file = (id) => path.join(w.dataDir, 'addon-data', id, 'save.json');
  const read = (id) => JSON.parse(fs.readFileSync(file(id), 'utf8'));

  // What can be fetched again stays apart from what is saved, and goes with the addon.
  const cached = path.join(w.dataDir, 'addon-cache', 'plain', 'list.json');
  globalThis.pkData.plain.api.cache.writeJson('list.json', [1]);
  assert.deepEqual([JSON.parse(fs.readFileSync(cached, 'utf8')), globalThis.pkData.plain.api.cache.readJson('list.json'), globalThis.pkData.plain.api.cache.readJson('none.json', 7)], [[1], [1], 7]);
  assert.throws(() => globalThis.pkData.plain.api.cache.writeJson('../../config.json', {}), /path/i);
  assert.equal(require('../../src/services/backupService').safePath('addon-cache/plain/list.json'), false);

  // One that can stop: at once, and it starts with the new data.
  globalThis.pkData.plain.api.secrets.set('token', 'abc');
  assert.equal(await addons.putData('plain', { files: { 'save.json': { bytes: bytes({ n: 1 }), was: null } }, settings: { goal: { value: 5, was: null } } }), 'now');
  assert.deepEqual(globalThis.pkData.plain.save(), { n: 1 });
  assert.deepEqual([globalThis.pkData.plain.api.settings.get(), globalThis.pkData.plain.api.secrets.get('token')], [{ goal: 5 }, 'abc']);
  // It says it takes the place of something else than what is there: what is there stays.
  await addons.putData('plain', { files: { 'save.json': { bytes: bytes({ n: 9 }), was: null } }, settings: { goal: { value: 9, was: 4 } } });
  assert.deepEqual([globalThis.pkData.plain.save(), globalThis.pkData.plain.api.settings.get().goal], [{ n: 1 }, 5]);
  await assert.rejects(addons.putData('plain', { files: { '../other/save.json': { bytes: bytes(1), was: null } } }), /path/i);
  await assert.rejects(addons.putData('plain', { settings: { secrets: { value: {}, was: null } } }), /sign-ins stay/);
  await assert.rejects(addons.putData('nobody', {}), /not installed/);

  // One with code in the page: when the page loads, before its scripts, with the storage for the page.
  assert.equal(await addons.putData('paged', { files: { 'save.json': { bytes: bytes({ n: 2 }), was: null } }, storage: { flair: { value: 'gold', was: null } } }), 'later');
  assert.ok(!fs.existsSync(file('paged')));
  const page = {};
  host.registerIpc({ handle: (name, fn) => { page[name] = fn; } }, {});
  // An addon installed meanwhile starts in the page that is open: the data of the one that runs there keeps waiting.
  assert.deepEqual([(await page['addons:renderer']({}, '', 'plain')).arrivedStorage, fs.existsSync(file('paged'))], [{}, false]);
  const loaded = await page['addons:renderer']({}, '');
  assert.deepEqual([read('paged'), globalThis.pkData.paged.save(), loaded.arrivedStorage], [{ n: 2 }, { n: 2 }, { paged: { flair: { value: 'gold', was: null } } }]);
  assert.deepEqual((await page['addons:renderer']({}, '')).arrivedStorage, {}, 'handed over once');

  // The page is asked to load again for data that waits: when the addon says so, or while PolyKit is closed to the tray.
  const sent = [];
  win = { isDestroyed: () => false, webContents: { send: (name, how) => sent.push(`${name} ${how}`) } };
  assert.equal(addons.loadData(), false, 'nothing waits');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  assert.equal(await addons.putData('paged', { storage: { flair: { value: 'blue', was: 'gold' } } }), 'later');
  t.mock.timers.tick(60000);
  assert.deepEqual(sent, [], 'not in front of the person');
  assert.equal(addons.loadData(), true);
  closed = true;
  host.loadDataWhenClosed();
  t.mock.timers.tick(10000);
  closed = false;
  t.mock.timers.tick(60000);
  assert.deepEqual(sent, ['addons:load-data page'], 'opened again before it began');
  closed = true;
  await addons.putData('paged', { storage: { flair: { value: 'green', was: 'gold' } } });
  t.mock.timers.tick(30000);
  assert.deepEqual(sent, ['addons:load-data page', 'addons:load-data page']);
  t.mock.timers.reset();
  await page['addons:renderer']({}, '');
  assert.equal(addons.loadData(), false);
  // One that has no way to stop: only a new start helps.
  await store.installFile(make('stays', "exports.activate = () => {};"));
  assert.equal(await addons.putData('stays', { settings: { goal: { value: 1, was: null } } }), 'later');
  sent.length = 0;
  assert.deepEqual([addons.loadData(), sent], [true, ['addons:load-data restart']]);
  win = null;

  // One that says how: not while it is busy, and it reads the new data by itself.
  let playing = true;
  let seen = null;
  const { api } = globalThis.pkData.paged;
  api.data.onArrive((what) => (playing ? false : () => { seen = [what.files, api.data.readJson('save.json')]; }));
  const sha1 = crypto.createHash('sha1').update(fs.readFileSync(file('paged'))).digest('hex');
  const change = { files: { 'save.json': { bytes: bytes({ n: 3 }), was: sha1 } } };
  assert.equal(await addons.putData('paged', change), 'busy');
  playing = false;
  assert.equal(await addons.putData('paged', change), 'now');
  assert.deepEqual(seen, [['save.json'], { n: 3 }]);

  // Page storage: only where the page still holds what it replaces.
  const { arrive } = require('../../src/shared/addonStorage');
  const kept = new Map([['pk-addon:paged:flair', '"red"'], ['pk-addon:paged:best', '{"b":1,"a":2}']]);
  const ls = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k), key: (i) => [...kept.keys()][i], get length() { return kept.size; } };
  assert.equal(arrive({ paged: { flair: { value: 'gold', was: null }, best: { value: { a: 3 }, was: { a: 2, b: 1 } } } }, ls).paged.length, 1);
  assert.deepEqual([...kept.values()], ['"red"', '{"a":3}']);
});
