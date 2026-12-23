'use strict';

// Addon logos, what the install sheet says about an addon, and the addon lists.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const Pkg = require('../../src/services/addonPackage');
const { describeAddon, factsOf, logoFromFolder } = require('../../src/services/addonSummary');
const { createAddonSources, OFFICIAL_SOURCE } = require('../../src/services/addonSources');
const { createAddonOrigins } = require('../../src/main/addonOrigins');
const Builder = require('../../scripts/addon-list/build');

const ROOT = path.resolve(__dirname, '..', '..');

/** A PNG header that says what it is; enough for the checks, which read IHDR only. */
function png({ width = 256, height = width, depth = 8, color = 6, interlace = 0, extra = 0 } = {}) {
  const buf = Buffer.alloc(33 + extra);
  Buffer.from('89504e470d0a1a0a', 'hex').copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'latin1');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = depth;
  buf[25] = color;
  buf[28] = interlace;
  return buf;
}

function addonDir(t, manifest, files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-logo-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'demo', name: 'Demo', version: '1.0.0', ...manifest }));
  for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), data);
  return dir;
}

test('a logo is a square 8-bit PNG of a sensible size', () => {
  assert.equal(Pkg.logoProblem(png()), '');
  assert.equal(Pkg.logoProblem(png({ color: 2 })), '');
  assert.match(Pkg.logoProblem(Buffer.from('<svg/>')), /not a PNG/);
  assert.match(Pkg.logoProblem(png({ width: 256, height: 128 })), /not square/);
  assert.match(Pkg.logoProblem(png({ width: 64 })), /px wide/);
  assert.match(Pkg.logoProblem(png({ width: 1024 })), /px wide/);
  assert.match(Pkg.logoProblem(png({ color: 3 })), /RGB or RGBA/);
  assert.match(Pkg.logoProblem(png({ interlace: 1 })), /interlacing/);
  assert.match(Pkg.logoProblem(png({ extra: 300 * 1024 })), /larger than/);
});

test('a package is refused when its logo is missing or wrong, and carries it otherwise', (t) => {
  const good = addonDir(t, { logo: 'logo.png' }, { 'logo.png': png() });
  const pkg = Pkg.parsePackage(Pkg.buildPackage(good));
  assert.equal(pkg.manifest.logo, 'logo.png');
  assert.match(describeAddon(pkg).logo, /^data:image\/png;base64,/);
  assert.match(logoFromFolder(good, pkg.manifest), /^data:image\/png;base64,/);

  assert.throws(() => Pkg.parsePackage(Pkg.buildPackage(addonDir(t, { logo: 'logo.png' }))), /does not include it/);
  assert.throws(() => Pkg.parsePackage(Pkg.buildPackage(addonDir(t, { logo: 'logo.png' }, { 'logo.png': 'no' }))), /not a PNG/);
  assert.throws(() => Pkg.normalizeManifest({ id: 'demo', name: 'Demo', version: '1.0.0', logo: 'logo.svg' }), /\.png/);
  assert.throws(() => Pkg.normalizeManifest({ id: 'demo', name: 'Demo', version: '1.0.0', logo: '../logo.png' }), /unsafe/);
  const bare = Pkg.parsePackage(Pkg.buildPackage(addonDir(t, {})));
  assert.equal(describeAddon(bare).logo, '');
});

test('what an addon is said to reach comes only from its manifest', () => {
  const manifest = Pkg.normalizeManifest({
    id: 'demo', name: 'Demo', version: '1.0.0', main: 'main.js', mcp: 'mcp.js',
    renderer: { scripts: ['app.js'] },
    notifications: [{ id: 'seats', label: 'Seat alerts' }],
  });
  const facts = factsOf(manifest);
  assert.deepEqual(facts.map((f) => f.id), ['main', 'window', 'mcp', 'alerts']);
  assert.equal(facts[0].tone, 'strong');
  assert.match(facts[3].detail, /Seat alerts/);
  assert.deepEqual(factsOf(Pkg.normalizeManifest({ id: 'demo', name: 'Demo', version: '1.0.0' })).map((f) => f.id), ['none']);
  // Extra claims in addon.json are not repeated.
  assert.deepEqual(factsOf(Pkg.normalizeManifest({ id: 'demo', name: 'Demo', version: '1.0.0', access: ['nothing at all'] })).map((f) => f.id), ['none']);
});

const sha = (bytes) => require('crypto').createHash('sha256').update(bytes).digest('hex');
const version = (v, polykit, bytes = Buffer.from(v)) => ({ version: v, polykit, url: `https://example.org/${v}.pkaddon`, sha256: sha(bytes), size: bytes.length });
const entry = (id, versions, more = {}) => ({ id, name: id.toUpperCase(), category: 'Games', versions, ...more });
const list = (name, addons) => ({ format: 1, name, addons });
/** fetch over a table of url → JSON (lists) or Buffer (files); anything else fails. */
const serving = (table, asked = []) => async (url) => {
  asked.push(url);
  const body = table[url];
  if (body === undefined) return { ok: false };
  return { ok: true, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)), arrayBuffer: async () => body };
};

test('the official index links to repositories, and nothing is fetched until the catalog is opened', async () => {
  const index = JSON.parse(fs.readFileSync(path.join(ROOT, 'official-addons.json'), 'utf8'));
  assert.equal(index.format, 1);
  assert.equal(index.categories, undefined); // categories come only from the addons' listings
  for (const url of index.repositories) assert.match(url, /^https:\/\/raw\.githubusercontent\.com\/AL-Sayed1\/polykit-[\w-]+\/main\/addons\.json$/);
  const asked = [];
  createAddonSources({ fetchImpl: serving({}, asked) });
  assert.deepEqual(asked, []);
  assert.equal(OFFICIAL_SOURCE.autoUpdate, false);
});

test('an index gathers its repositories: newest runnable versions, the first of a repeated id, a new category, the rest if one is down', async () => {
  const table = {
    [OFFICIAL_SOURCE.url]: { format: 1, categories: ['Games', 'Miscellaneous'], repositories: ['https://a.example/addons.json', 'https://b.example/addons.json', 'https://down.example/addons.json', 'http://plain.example/x'] },
    'https://a.example/addons.json': list('A', [entry('demo', [version('2.0.0', '9.0.0'), version('1.0.0', '3.0.0')])]),
    'https://b.example/addons.json': list('B', [entry('demo', [version('5.0.0', '3.0.0')]), entry('odd', [version('1.0.0', '')], { category: 'Flashcard tools' })]),
  };
  const asked = [];
  const res = await createAddonSources({ appVersion: '3.1.0', fetchImpl: serving(table, asked) }).catalog();
  assert.deepEqual(res.addons.map((a) => [a.id, a.version, a.category, a.repository.name]), [['demo', '1.0.0', 'Games', 'A'], ['odd', '1.0.0', 'Flashcard tools', 'B']]);
  // Only what the addons name, A to Z; a list an index still carries is ignored.
  assert.deepEqual(res.categories, ['Flashcard tools', 'Games']);
  assert.deepEqual(res.missing, ['https://down.example/addons.json']);
  assert.ok(!asked.includes('http://plain.example/x'));
});

test('a repository list works on its own, and a download must match its checksum', async () => {
  const bytes = Buffer.from('the file');
  const addon = entry('demo', [version('1.0.0', '3.0.0', bytes), { version: '1.5.0', url: 'http://example.org/x', sha256: sha(bytes) }], { logo: 'https://example.org/x.png', homepage: 'javascript:alert(1)' });
  const extra = { id: 'extra', name: 'Extra', url: 'https://example.org/addons.json' };
  const served = (file) => serving({ [extra.url]: list('Extra', [addon]), 'https://example.org/1.0.0.pkaddon': file });
  const sources = createAddonSources({ appVersion: '3.1.0', sources: [extra], fetchImpl: served(bytes) });
  const { addons, source, categories } = await sources.catalog('extra');
  assert.deepEqual(addons.map((a) => [a.id, a.version, a.logo, a.homepage]), [['demo', '1.0.0', '', '']]);
  assert.deepEqual(categories, ['Games']);
  assert.equal(source.official, false);
  assert.deepEqual(await sources.download('extra', 'demo'), { bytes, version: '1.0.0' });
  const tampered = createAddonSources({ appVersion: '3.1.0', sources: [extra], fetchImpl: served(Buffer.from('another file')) });
  await assert.rejects(tampered.download('extra', 'demo'), /does not match the addon list/);
  await assert.rejects(sources.download('extra', 'other'), /not on the list/);
  await assert.rejects(sources.catalog('official'), /not one PolyKit knows/);
  await assert.rejects(createAddonSources({ sources: [{ ...extra, url: 'http://example.org/addons.json' }] }).catalog('extra'), /not one PolyKit knows/);
});

test('a list that cannot be read is an error', async () => {
  const bad = ['<html>', '{}', '', { format: 2, addons: [] }, { format: 1, repositories: ['https://down.example/a.json'] }];
  for (const body of [...bad, undefined]) {
    await assert.rejects(createAddonSources({ fetchImpl: serving({ [OFFICIAL_SOURCE.url]: body }) }).catalog(), /Check your connection/);
  }
});

test('the list builder releases new versions, and refuses a changed addon whose version stayed', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-repo-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'demo');
  fs.mkdirSync(dir);
  const write = (v, code) => {
    fs.writeFileSync(path.join(dir, 'addon.json'), JSON.stringify({ id: 'demo', name: 'Demo', version: v, polykit: '>=3.0.0', renderer: { scripts: ['app.js'] } }));
    fs.writeFileSync(path.join(dir, 'app.js'), code);
  };
  fs.writeFileSync(path.join(dir, 'listing.json'), JSON.stringify({ category: 'Games', summary: 'A demo.' }));
  const released = new Map();
  const run = async (options = {}) => {
    const res = await Builder.buildList({
      root,
      repo: 'someone/repo',
      pack: (folder) => Pkg.buildPackage(folder, { include: ['addon.json', 'app.js', 'README.md'].filter((f) => fs.existsSync(path.join(folder, f))) }),
      release: ({ id, version: v, bytes }) => (released.set(`https://example.org/${id}-${v}`, bytes), `https://example.org/${id}-${v}`),
      fetchBytes: async (url) => released.get(url),
      ...options,
    });
    if (res.list && !options.check) fs.writeFileSync(path.join(root, 'addons.json'), JSON.stringify(res.list));
    return res;
  };

  write('1.0.0', 'one();\n');
  const first = await run();
  assert.deepEqual(first.released, ['demo 1.0.0']);
  assert.deepEqual([first.list.addons[0].category, first.list.addons[0].summary, first.list.addons[0].versions[0].polykit], ['Games', 'A demo.', '3.0.0']);

  write('1.0.0', 'one();\r\n');
  assert.deepEqual((await run()).released, [], 'line endings alone are no change');
  fs.writeFileSync(path.join(dir, 'README.md'), 'Notes.\n');
  assert.deepEqual((await run({ check: true })).problems, [], 'a document needs no release');
  write('1.0.0', 'two();\n');
  assert.match((await run({ check: true })).problems[0], /Raise "version"/);
  write('0.9.0', 'two();\n');
  assert.match((await run()).problems[0], /lower/);
  assert.equal(released.size, 1, 'nothing is released while something is wrong');

  write('1.1.0', 'two();\n');
  assert.deepEqual((await run({ check: true })).released, ['demo 1.1.0']);
  assert.equal(released.size, 1, 'a check releases nothing');
  const next = await run();
  assert.deepEqual(next.list.addons[0].versions.map((v) => v.version), ['1.1.0', '1.0.0'], 'older PolyKits keep their versions');
});

test('an installed addon is updated only by the list it came from', (t) => {
  const { isNewer, hasUpdate } = require('../../src/shared/officialAddons');
  assert.ok(isNewer('1.10.0', '1.9.0'));
  assert.ok(!isNewer('1.0.0', '1.0.0'));
  assert.ok(!isNewer('1.0.0', '1.1.0'));
  const official = { id: 'official', official: true };
  const extra = { id: 'extra', official: false };
  const installed = { id: 'demo', version: '1.0.0', status: 'active' };
  const newer = { version: '1.1.0' };
  assert.ok(hasUpdate(installed, newer, official), 'one installed from a file');
  assert.ok(!hasUpdate(installed, newer, extra));
  assert.ok(hasUpdate({ ...installed, source: 'extra' }, newer, extra));
  assert.ok(!hasUpdate({ ...installed, source: 'extra' }, newer, official));
  assert.ok(!hasUpdate({ ...installed, dev: true }, newer, official));
  const { stateOf } = require('../../src/renderer/features/settings/officialAddonCard.js');
  assert.equal(stateOf(installed, newer, official).label, 'Update');
  assert.equal(stateOf(installed, { version: '1.0.0' }, official).label, 'Installed');
  assert.equal(stateOf({ ...installed, pendingUpdate: true }, newer, official).label, 'Restart PolyKit');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-origin-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  createAddonOrigins(dir).set('demo', 'extra');
  assert.deepEqual(createAddonOrigins(dir).all(), { demo: 'extra' });
  createAddonOrigins(dir).set('demo');
  assert.deepEqual(createAddonOrigins(dir).all(), {});
});

test('the updates row says what was found, what waits and what was not checked', () => {
  const { _describe: describe, _newFacts: newFacts } = require('../../src/renderer/features/settings/addonUpdates.js');
  const offer = (addons, missing = []) => ({ source: { id: 'official', official: true }, addons, missing });
  const demo = { id: 'demo', name: 'Demo', version: '1.0.0', status: 'active' };
  const other = { ...demo, id: 'other', name: 'Other' };
  const row = (...args) => {
    const s = describe(...args);
    return [s.main, s.sub, s.update];
  };
  assert.deepEqual(row([demo], null), ['Addon updates', 'See if the official addons you use have newer versions.', '']);
  assert.deepEqual(row([demo], offer([{ id: 'demo', version: '1.0.0' }])), ['No addon updates', 'You have the newest versions.', '']);
  assert.deepEqual(row([demo], offer([{ id: 'demo', version: '1.1.0' }])), ['1 update available', 'Demo 1.1.0', 'Update']);
  assert.deepEqual(row([demo, other], offer([{ id: 'demo', version: '1.1.0' }, { id: 'other', version: '2.0.0' }])), ['2 updates available', 'Demo 1.1.0, Other 2.0.0', 'Update All']);
  assert.deepEqual(row([{ ...demo, pendingUpdate: true }], null), ['1 update ready', 'Restart PolyKit to finish.', '']);
  assert.deepEqual(row([other], offer([])), ['No addon updates', 'Not on the official list, so not checked: Other.', ''], 'an unlisted addon is not called up to date');
  assert.match(describe([other], offer([], ['https://down.example/addons.json'])).sub, /could not be reached/);
  assert.equal(describe([demo], offer([{ id: 'demo', version: '1.1.0' }]), { failed: 'Demo: no' }).bad, true);

  const facts = (...ids) => ({ facts: ids.map((id) => ({ id })) });
  assert.deepEqual(newFacts(facts('window'), facts('window', 'main')), [{ id: 'main' }]);
  assert.deepEqual(newFacts(facts('window', 'mcp'), facts('window')), []);
  assert.deepEqual(newFacts(facts('window'), facts('none')), []);
});

test('every install path asks through the review sheet, which warns about trust', () => {
  const read = (rel) => fs.readFileSync(path.join(ROOT, 'src', 'renderer', ...rel.split('/')), 'utf8');
  for (const file of ['features/openFiles.js', 'features/settings/addons.js', 'features/settings/officialAddonCard.js']) {
    assert.match(read(file), /PolyKitAddonReview\?\.open\(/, file);
  }
  assert.match(read('features/settings/addonReview.js'), /Only install addons you trust/);
  assert.match(read('styles/77-addon-review.css'), /\.pk-addon-trust \{[^}]*var\(--red-fg\)[^}]*font-weight: 700/);
});
