'use strict';

// What an addon saved on two computers becomes one the way the addon says (join.js, src/main/addonJoin.js), and new
// data reaches one that runs: before it opens something, never while that fills the window, and in its page scripts.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { joinData } = require('../../src/main/addonJoin');
const { createAddonHost } = require('../../src/main/addonHost');
const { createConfigStore } = require('../../src/services/configStore');

const folder = (t, files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-join-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, body] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), typeof body === 'string' ? body : JSON.stringify(body));
  }
  return dir;
};
const of = (name, base, older, newer, part = 'files') => ({ part, name, base, older, newer });

test('two versions become one the way the addon says', async (t) => {
  const dir = folder(t, {
    'sums.js': 'exports.add = (b, x, y) => x + y - b;',
    'join.js': `const { add } = require('./sums.js');
      exports.files = {
        'save.json': ({ base, older, newer }) => { older.coins = base ? add(base.coins, older.coins, newer.coins) : Math.max(older.coins, newer.coins); return older; },
        'options.json': 'keys', 'last.json': 'newer', 'saves/*': 'newer', 'saves/own.json': () => 'own',
        'throws.json': () => { throw new Error('no idea'); }, 'other.json': () => [1], 'later.json': async () => ({}), 'odd.json': 7, 'none.json': () => undefined,
      };
      exports.storage = { best: ({ older, newer }) => Math.max(older, newer) };
      exports.about = { files: { 'plain.json': (v) => v.n + '  things' } };`,
  });
  const base = { coins: 10 };
  const [sum, apart, options, last, wide, own, best, plain, ...failed] = await joinData(dir, [
    of('save.json', base, { coins: 13 }, { coins: 4 }), of('save.json', null, { coins: 13 }, { coins: 4 }),
    of('options.json', { a: 1, gone: 1, kept: 1, in: { x: 1 } }, { a: 2, kept: 2, in: { x: 1, y: 1 } }, { a: 1, gone: 1, in: { x: 3 }, b: 1 }),
    of('last.json', null, [1], [2]), of('saves/one/two.json', null, 1, 2), of('saves/own.json', null, 'a', 'b'), of('best', null, 9, 5, 'storage'),
    of('plain.json', null, { n: 1 }, { n: 2 }),
    of('throws.json', null, {}, {}), of('other.json', null, {}, {}), of('later.json', null, {}, {}), of('odd.json', null, {}, {}), of('none.json', null, {}, {}),
  ]);
  assert.deepEqual([sum, apart], [{ value: { coins: 7 } }, { value: { coins: 13 } }]);
  assert.deepEqual(options, { value: { a: 2, kept: 2, in: { x: 3, y: 1 }, b: 1 }, rule: 'keys' });
  assert.deepEqual([last, wide, own, best], [{ value: [2], rule: 'newer' }, { value: 2, rule: 'newer' }, { value: 'own' }, { value: 9 }]);
  assert.deepEqual(plain, { about: ['1 things', '2 things'] }, 'nobody said how: a few words for the person who chooses');
  assert.deepEqual(failed.map((f) => 'value' in f), [false, false, false, false, false]);
  assert.match(failed[0].failed, /no idea/);
  await assert.rejects(async () => joinData(dir, [of('x', null, 1, 2, 'secrets')]), /needs \{ part/);
});

test('one that hangs, breaks or is missing holds nothing up', async (t) => {
  const item = [of('a.json', null, { a: 1 }, { a: 2 })];
  const none = [{ about: ['', ''] }];
  assert.deepEqual(await joinData(folder(t, { 'x.txt': '' }), item), none);
  assert.match((await joinData(folder(t, { 'join.js': 'exports.files = { "a.json": () => { for (;;); } };' }), item, { limit: 200 }))[0].failed, /too long/);
  assert.match((await joinData(folder(t, { 'join.js': 'this is no code' }), item))[0].failed, /./);
  assert.match((await joinData(folder(t, { 'join.js': 'process.exit(1);' }), item))[0].failed, /./);
});

test('new data reaches an addon that runs', async (t) => {
  const save = "exports.activate = (api) => { globalThis.pkUse[api.id] = api; }; exports.deactivate = () => {};";
  const make = (id, more = {}) => ({ [`addons/${id}/addon.json`]: { id, name: id, version: '1.0.0', main: 'main.js', ...more }, [`addons/${id}/main.js`]: save, [`addons/${id}/app.js`]: '1;' });
  const page = { renderer: { scripts: ['app.js'] } };
  const dataDir = folder(t, { ...make('sync'), ...make('game', page), ...make('quiet', page), 'addons/game/join.js': "exports.files = { 'save.json': ({ older, newer }) => ({ n: Math.max(older.n, newer.n) }) };" });
  globalThis.pkUse = {};
  const sent = [];
  const win = { isDestroyed: () => false, webContents: { isDestroyed: () => false, send: (name, what) => sent.push([name, what]) } };
  const host = createAddonHost({ store: createConfigStore({ dataDir }), appVersion: '9.9.9', env: {}, getMainWindow: () => win });
  t.after(() => host.stopAll?.());
  await host.loadAll?.();
  await host.activateAll();
  const ipc = {};
  host.registerIpc({ handle: (name, fn) => { ipc[name] = fn; } }, {});
  await ipc['addons:renderer']({}, '');
  const { sync: { addons }, game } = globalThis.pkUse;

  assert.deepEqual(await addons.joinData('game', [of('save.json', null, { n: 1 }, { n: 5 })]), [{ value: { n: 5 } }]);
  await assert.rejects(addons.joinData('nobody', []), /not installed/);

  // What fills the window: whoever syncs hears when it begins and ends, also when the window is loaded again.
  const uses = [];
  addons.onUse(({ id, open }) => uses.push(`${id} ${open}`));
  ipc['addons:inUse']({}, 'game', true);
  ipc['addons:inUse']({}, 'game', true);
  ipc['addons:inUse']({}, 'nobody', true);
  assert.deepEqual([addons.inUse('game'), addons.inUse('nobody')], [true, false]);
  ipc['addons:inUse']({}, 'game', false);
  ipc['addons:inUse']({}, 'game', true);
  await ipc['addons:renderer']({}, '');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual([uses, addons.inUse('game')], [['game true', 'game false', 'game true', 'game false'], false]);

  // It asks for the newest before it reads: that goes in at once, though its page is open.
  assert.equal(await game.data.newest(), true, 'nobody brings anything: no wait');
  const bytes = (v) => ({ files: { 'save.json': { bytes: Buffer.from(JSON.stringify(v)), was: null } } });
  assert.equal(await addons.putData('game', bytes({ n: 1 })), 'later');
  assert.equal(game.data.readJson('save.json'), null);
  const off = addons.onWanted(async (id) => { assert.equal(id, 'game'); assert.equal(await addons.putData('game', bytes({ n: 2 })), 'now'); });
  assert.equal(await game.data.newest(), true);
  assert.deepEqual(game.data.readJson('save.json'), { n: 2 });
  off();
  const slow = addons.onWanted(() => new Promise(() => {}));
  assert.equal(await game.data.newest({ within: 30 }), false, 'goes on with what is here');
  slow();
  addons.onWanted(() => { throw new Error('offline'); });
  assert.equal(await game.data.newest(), false);

  // Page storage: at once for one whose page scripts hear of it.
  const change = { storage: { best: { value: 9, was: 3 } } };
  assert.equal(await addons.putData('quiet', change), 'later');
  ipc['addons:takesStorage']({}, 'quiet');
  sent.length = 0;
  assert.equal(await addons.putData('quiet', change), 'now');
  assert.deepEqual(sent, [['addons:storage-arrived', { quiet: change.storage }]]);
});

test('page scripts hear of storage that arrived', (t) => {
  t.mock.method(console, 'error', () => {});
  const { create, arrive } = require('../../src/shared/addonStorage');
  const kept = new Map();
  const ls = { get length() { return kept.size; }, key: (i) => [...kept.keys()][i], getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  const listening = [];
  const own = create('game', ls, { onListen: (id) => listening.push(id) });
  own.set('best', 3);
  const heard = [];
  own.onArrive(() => { throw new Error('mine'); });
  const off = own.onArrive((keys) => heard.push([keys, own.get('best')]));
  assert.deepEqual(arrive({ game: { best: { value: 9, was: 3 }, flair: { value: 'gold', was: 'red' } }, other: { best: { value: 1, was: null } } }, ls), { game: ['best'], other: ['best'] });
  assert.deepEqual([heard, listening], [[[['best'], 9]], ['game', 'game']]);
  arrive({ game: { best: { value: 1, was: 2 } } }, ls);
  off();
  arrive({ game: { best: { value: 10, was: 9 } } }, ls);
  assert.equal(heard.length, 1);
  assert.throws(() => own.onArrive(1), /needs a function/);
});

test('whoever brought data hears what is really in place, also when that was at the next start', () => {
  const { createAddonArrivals } = require('../../src/main/addonArrivals');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-placed-'));
  const file = (id, rel) => path.join(dir, id, rel);
  const all = {};
  const sent = [];
  const make = () => createAddonArrivals({ dir: path.join(dir, '.arriving'), fileOf: file, settings: { get: (id) => all[id] || {}, set: (id, v) => { all[id] = v; } }, sendStorage: (id, s) => { sent.push(id); return Boolean(s); } });
  const heard = (a) => { let out = []; a.placed((list) => { out = list.map((p) => [p.part, p.name, p.mark]); }); return out; };
  const bytes = (s) => Buffer.from(s);
  return (async () => {
    let a = make();
    fs.mkdirSync(path.join(dir, 'game'));
    fs.writeFileSync(file('game', 'other.json'), 'mine');
    const change = { files: { 'save.json': { bytes: bytes('1'), was: null, mark: 'f1' }, 'other.json': { bytes: bytes('2'), was: null, mark: 'f2' } }, settings: { sound: { value: true, was: null, mark: 's1' }, size: { value: 2, was: null } }, storage: { best: { value: 3, was: null, mark: 'p1' } } };
    assert.equal(await a.put('game', change, { running: true }), 'later');
    assert.deepEqual(heard(a), []);
    a = make(); // PolyKit starts again
    a.settle('game');
    assert.deepEqual(a.takeStorage(), { game: { best: { value: 3, was: null, mark: 'p1' } } });
    a.storagePlaced({ game: ['best', 'unheard'], nobody: ['x'] });
    fs.writeFileSync(file('game', 'save.json'), 'played on');
    a = make();
    assert.deepEqual(heard(a), [['files', 'save.json', 'f1'], ['settings', 'sound', 's1'], ['storage', 'best', 'p1']], 'not the one that was changed here');
    assert.deepEqual([heard(a), a.ids(), fs.readFileSync(file('game', 'other.json'), 'utf8')], [[], [], 'mine']);
    // Nothing is forgotten when the one who asked did not get through.
    await a.put('game', { files: { 'new.json': { bytes: bytes('n'), was: null, mark: 'f3' } } }, { running: false });
    assert.throws(() => a.placed(() => { throw new Error('no'); }), /no/);
    assert.deepEqual(heard(a), [['files', 'new.json', 'f3']]);
    fs.rmSync(dir, { recursive: true, force: true });
  })();
});
