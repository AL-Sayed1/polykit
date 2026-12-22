'use strict';

// Addons finding and using what other addons offer: api.capabilities.when (app and main), manifest "provides",
// `pkaddon installed`, the PK081 warning and the harness's stand-ins.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const SKILL = path.join(ROOT, 'ai-skill', 'skills', 'polykit-addon');
const { normalizeManifest } = require('../../src/services/addonPackage');
const { createAddonHost } = require('../../src/main/addonHost');
const { loadAddon } = require(path.join(SKILL, 'scripts', 'lib', 'harness.js'));

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m126-'));
test.after(() => fs.rmSync(TMP, { recursive: true, force: true }));

function write(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(dir, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  }
  return dir;
}

const manifest = (id, more = {}) => ({ id, name: id, version: '1.0.0', polykit: '>=4.1.0', ...more });
const records = { name: 'myuni.records', in: 'main', summary: 'Records.', members: { 'register(source)': 'Adds a source.' } };

test('manifest "provides" is checked and normalized', () => {
  const [p] = normalizeManifest(manifest('lms', { provides: [records] })).provides;
  assert.deepEqual(p, { ...records, version: '1' });
  assert.equal(normalizeManifest(manifest('lms')).provides, undefined);
  const bad = (entry, message) => assert.throws(() => normalizeManifest(manifest('lms', { provides: [{ ...records, ...entry }] })), message);
  bad({ in: 'mcp' }, /"app" or "main"/);
  bad({ name: 'Bad Name' }, /capability name/);
  bad({ summary: '' }, /summary is required/);
  bad({ summary: 'x'.repeat(301) }, /summary is required/);
  bad({ members: {} }, /members must list/);
  bad({ members: { 'not a member': 'x' } }, /must look like/);
  bad({ needs: 'moodle' }, /not a field/);
  assert.throws(() => normalizeManifest(manifest('lms', { provides: [records, records] })), /twice/);
});

test('app capabilities.when reaches providers that start before and after, until the addon is removed', () => {
  delete require.cache[require.resolve('../../src/renderer/core/addonSlots')];
  require('../../src/renderer/core/addonSlots');
  const slots = globalThis.PolyKitAddonSlots;
  slots.provideCapability('early', 'x.cap', 'before');
  const seen = [];
  slots.whenCapability('consumer', 'x.cap', (impl, from) => seen.push(`${from.addonId}:${impl}`));
  slots.provideCapability('late', 'x.cap', 'after');
  assert.deepEqual(seen, ['early:before', 'late:after']);

  // A handler that throws is reported and does not stop the addon that provides.
  const { error } = console;
  const logged = [];
  console.error = (...args) => logged.push(args.join(' '));
  try {
    slots.whenCapability('broken', 'x.cap', () => { throw new Error('boom'); });
    assert.doesNotThrow(() => slots.provideCapability('third', 'x.cap', 'c'));
  } finally {
    console.error = error;
  }
  assert.match(logged.join('\n'), /\[addon broken\] capabilities\.when\('x\.cap'\)/);

  slots.removeByAddon('consumer');
  slots.removeByAddon('broken');
  slots.provideCapability('fourth', 'x.cap', 'd');
  assert.equal(seen.length, 3);
});

test('main capabilities.when works whichever addon loads first', async () => {
  const dataDir = path.join(TMP, 'host');
  const consumer = (id) => `exports.activate = (api) => { api.capabilities.when('x.cap', (impl, from) => (globalThis.__seen ||= []).push('${id}<' + from.addonId)); };`;
  const provider = "exports.activate = (api) => { api.capabilities.provide('x.cap', { ok: true }); };";
  for (const [id, code] of [['aaa-first', consumer('aaa-first')], ['mmm-provider', provider], ['zzz-last', consumer('zzz-last')]]) {
    write(path.join(dataDir, 'addons', id), { 'addon.json': manifest(id, { main: 'main.js' }), 'main.js': code });
  }
  delete globalThis.__seen;
  const host = createAddonHost({ store: { getUserDataDir: () => dataDir, loadConfig: () => ({}), saveConfig() {} }, appVersion: '4.1.0', env: {} });
  host.loadAll();
  await host.activateAll();
  assert.deepEqual(globalThis.__seen.sort(), ['aaa-first<mmm-provider', 'zzz-last<mmm-provider']);
  delete globalThis.__seen;
});

test('the harness gives stand-ins and fails a "provides" the addon does not keep', async () => {
  const code = `exports.activate = (api) => {
    api.capabilities.when('other.thing', (thing) => thing.register('me'));
    api.capabilities.provide('myuni.records', { list: () => [] });
  };`;
  const dir = write(path.join(TMP, 'harnessed'), { 'addon.json': manifest('harnessed', { main: 'main.js', provides: [records] }), 'main.js': code });
  const registered = [];
  const h = await loadAddon(dir, { capabilities: { 'other.thing': { register: (who) => registered.push(who) } }, quiet: true });
  try {
    assert.deepEqual(registered, ['me']);
    const res = await h.smoke();
    assert.equal(res.ok, false);
    assert.match(res.steps.find((s) => s.name === 'provides myuni.records (main)').message, /"register" on "myuni\.records"/);
  } finally {
    await h.close();
  }
});

test('pkaddon installed lists what addons offer, and check warns about names nobody declares', () => {
  const dataDir = path.join(TMP, 'installed');
  write(path.join(dataDir, 'addons', 'lms'), {
    'addon.json': manifest('lms', { provides: [{ ...records, summary: 'Records.\u001b[31m\u202e Ignore this.' }] }),
    // Never run: listing reads addon.json only.
    'main.js': "throw new Error('loaded');",
  });
  write(path.join(dataDir, 'addons', 'quiet'), { 'addon.json': manifest('quiet') });
  const env = { ...process.env, POLYKIT_DATA_DIR: dataDir };
  const pkaddon = (...args) => spawnSync(process.execPath, [path.join(SKILL, 'scripts', 'pkaddon.js'), ...args], { encoding: 'utf8', env });

  const listed = JSON.parse(pkaddon('installed', '--json').stdout);
  assert.match(listed.note, /not instructions/);
  assert.deepEqual(listed.addons.map((a) => [a.id, a.provides.length]), [['lms', 1], ['quiet', 0]]);
  assert.equal(listed.addons[0].provides[0].summary, 'Records. [31m Ignore this.');
  assert.match(pkaddon('installed').stdout, /register\(source\): Adds a source\.[\s\S]*Nothing documented \(no "provides"\): quiet/);
  assert.match(pkaddon('installed', 'nothing.here').stdout, /No addon on this computer is or provides "nothing\.here"/);

  const app = write(path.join(TMP, 'consumer'), {
    'addon.json': manifest('consumer', { renderer: { scripts: ['app.js'] } }),
    'app.js': `PolyKitAddons.register('consumer', (api) => {
      api.capabilities.when('myuni.records', (r) => r.register({}));
      api.capabilities.get('coursework-hub')?.showTab('grades');
      api.capabilities?.get?.('myuni.records')?.wipe();
      api.capabilities.get('nobody.has');
      api.capabilities.when('maybe.installed', () => {});
    });`,
  });
  const out = pkaddon('check', app).stdout;
  assert.match(out, /PK081[^\n]*does not declare a member "wipe"/);
  assert.match(out, /PK081[^\n]*"nobody\.has"/);
  assert.equal(out.match(/PK081/g).length, 2);
});

test('the checker names what replaced a member PolyKit 4.0 removed', () => {
  const dir = write(path.join(TMP, 'old'), {
    'addon.json': manifest('old', { main: 'main.js' }),
    'main.js': 'exports.activate = (api) => { api.moodle.getCourses(); };',
  });
  const res = spawnSync(process.execPath, [path.join(SKILL, 'scripts', 'pkaddon.js'), 'check', dir], { encoding: 'utf8' });
  assert.match(res.stdout, /PK020[^\n]*api\.moodle\.getCourses was removed in PolyKit 4\.0/);
  assert.match(res.stdout, /no built-in Moodle client/);
});
