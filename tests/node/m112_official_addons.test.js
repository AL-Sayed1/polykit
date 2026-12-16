'use strict';

// Addon logos, what the install sheet says about an addon, and the generated official addons catalog.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const Pkg = require('../../src/services/addonPackage');
const { describeAddon, factsOf, logoFromFolder } = require('../../src/services/addonSummary');
const { createOfficialAddons, CATALOG_URL } = require('../../src/services/officialAddons');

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

const published = () => fs.readFileSync(path.join(ROOT, 'official-addons.json'), 'utf8');
const serving = (body, asked = []) => async (url) => (asked.push(url), { ok: true, text: async () => body });

test('every official addon has its logo, facts and a known category', async () => {
  const { categories, addons } = JSON.parse(published());
  assert.ok(addons.length);
  assert.equal(new Set(addons.map((a) => a.id)).size, addons.length);
  for (const addon of addons) {
    assert.ok(categories.includes(addon.category), addon.id);
    assert.ok(addon.facts.length && addon.version && addon.summary, addon.id);
    assert.match(addon.repo, /^AL-Sayed1\/polykit-/, addon.id);
    assert.equal(Pkg.logoProblem(Buffer.from(addon.logo.split(',')[1], 'base64')), '', addon.id);
  }
  const curated = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts', 'official-addons', 'catalog.json'), 'utf8'));
  assert.deepEqual(curated.addons.map((a) => a.id), addons.map((a) => a.id), 'run npm run addons:catalog');
});

test('the list is fetched when asked for, and offers only what this PolyKit can run', async () => {
  const asked = [];
  const source = createOfficialAddons({ appVersion: '3.0.4', fetchImpl: serving(published(), asked) });
  assert.deepEqual(asked, [], 'nothing is fetched before the catalog is opened');
  const old = await source.catalog();
  assert.deepEqual(asked, [CATALOG_URL]);
  assert.ok(old.addons.some((a) => a.id === 'atlas'));
  assert.ok(!old.addons.some((a) => a.id === 'kip-arcade' || a.id === 'coderunner'), 'these need PolyKit 3.1.0');
  const now = await createOfficialAddons({ appVersion: '3.1.0', fetchImpl: serving(published()) }).catalog();
  assert.equal(now.addons.length, JSON.parse(published()).addons.length);
  assert.match(now.addons[0].logo, /^data:image\/png;base64,/);
});

test('a list that cannot be read is an error, and a bad entry is left out', async () => {
  for (const body of ['<html>', '{}', '']) {
    await assert.rejects(createOfficialAddons({ fetchImpl: serving(body) }).catalog(), /Check your connection/);
  }
  await assert.rejects(createOfficialAddons({ fetchImpl: async () => ({ ok: false }) }).catalog(), /Check your connection/);
  const good = { id: 'demo', name: 'Demo', category: 'Games', repo: 'a/b', logo: 'https://example.com/x.png' };
  const body = JSON.stringify({ categories: ['Games'], addons: [good, { ...good, id: 'bad', repo: '../x' }, { ...good, id: 'odd', category: 'Other' }] });
  const { addons } = await createOfficialAddons({ fetchImpl: serving(body) }).catalog();
  assert.deepEqual(addons.map((a) => [a.id, a.logo]), [['demo', '']], 'a logo is only ever inline PNG data');
});

test('an installed official addon is offered an update only when the list has a later version', () => {
  const { isNewer } = require('../../src/shared/officialAddons');
  assert.ok(isNewer('1.10.0', '1.9.0'));
  assert.ok(!isNewer('1.0.0', '1.0.0'));
  assert.ok(!isNewer('1.0.0', '1.1.0'));
  const { stateOf } = require('../../src/renderer/features/settings/officialAddonCard.js');
  const installed = { id: 'demo', version: '1.0.0', status: 'active' };
  assert.equal(stateOf(installed, { version: '1.1.0' }).label, 'Update');
  assert.equal(stateOf(installed, { version: '1.0.0' }).label, 'Installed');
  assert.equal(stateOf({ ...installed, dev: true }, { version: '1.1.0' }).label, 'Installed');
  assert.equal(stateOf({ ...installed, pendingUpdate: true }, { version: '1.1.0' }).label, 'Restart PolyKit');
});

test('every install path asks through the review sheet, which warns about trust', () => {
  const read = (rel) => fs.readFileSync(path.join(ROOT, 'src', 'renderer', ...rel.split('/')), 'utf8');
  for (const file of ['features/openFiles.js', 'features/settings/addons.js', 'features/settings/officialAddonCard.js']) {
    assert.match(read(file), /PolyKitAddonReview\?\.open\(/, file);
  }
  assert.match(read('features/settings/addonReview.js'), /Only install addons you trust/);
  assert.match(read('styles/77-addon-review.css'), /\.pk-addon-trust \{[^}]*var\(--red-fg\)[^}]*font-weight: 700/);
});
