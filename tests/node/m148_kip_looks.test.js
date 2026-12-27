'use strict';

// Kip's levels, wardrobe, places and hands: what is unlocked when, what a saved look falls back to, that every place has
// every window view, that his secrets can be found, and that no dashed focus box comes back with the mouse.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Data = require('../../src/renderer/kip/data');
const Levels = require('../../src/renderer/kip/levels');
const Storage = require('../../src/renderer/core/companionStorage');
const { SHELLS, GLASS } = require('../../src/renderer/kip/looks');
const Wear = require('../../src/renderer/kip/wear');
const { CHANNELS } = require('../../src/renderer/kip/channels');
const Outside = require('../../src/renderer/kip/outside');
const Poses = require('../../src/renderer/kipPet/poses');

const ROOT = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const TABLES = { theme: Data.PHOSPHOR_THEMES, shell: Data.KIP_SHELLS, accessory: Data.KIP_ACCESSORIES, channel: Data.KIP_CHANNELS, place: Data.KIP_PLACES, tape: Data.KIP_TAPES, scene: Data.WINDOW_SCENES, prop: Data.KIP_PROPS };

test('every level up to 30 brings something, and most of it is not something to wear', () => {
  for (let lv = 2; lv <= 30; lv += 1) assert.ok(Levels.getNewlyUnlockedPerks(lv - 1, lv).length >= 1, `level ${lv}`);
  const worn = Data.LEVEL_UNLOCKS.filter((u) => u.category === 'accessory');
  assert.ok(worn.length < Data.LEVEL_UNLOCKS.length / 2, `${worn.length} of ${Data.LEVEL_UNLOCKS.length}`);
  assert.equal(new Set(Data.LEVEL_UNLOCKS.map((u) => u.id)).size, Data.LEVEL_UNLOCKS.length);
  for (const u of [...Data.LEVEL_UNLOCKS, ...Data.SECRETS]) {
    assert.ok(u.name && u.desc && u.line, u.id);
    assert.doesNotMatch(`${u.name}${u.desc}${u.line}${u.hint || ''}`, /[\u2013\u2014]/, u.id);
    assert.ok(TABLES[u.category], `${u.id} is a ${u.category}`);
    assert.ok(TABLES[u.category][u.id], `${u.id} is in its table`);
  }
  for (const s of Data.SECRETS) assert.ok(s.hint, `${s.id} has a hint`);
});

test('everything that can be picked can be drawn', () => {
  assert.deepEqual(Object.keys(Data.KIP_SHELLS).filter((id) => !SHELLS[id]), []);
  assert.deepEqual(Object.keys(Data.PHOSPHOR_THEMES).filter((id) => !GLASS[id]), []);
  assert.deepEqual(Object.keys(Data.KIP_ACCESSORIES).filter((id) => !Wear.WEAR[id]), []);
  assert.deepEqual(Object.keys(Data.KIP_CHANNELS).filter((id) => !CHANNELS[id]), []);
  assert.deepEqual(Object.keys(Data.KIP_PLACES).filter((id) => !Outside.PLACES[id]), []);
});

test('every tape has a recording that loops, and only a tape can be asked for', async () => {
  const handlers = {};
  require('../../src/main/ipc/companion').register({ ipcMain: { handle: (name, fn) => { handlers[name] = fn; } }, companionStore: {} });
  const recordings = fs.readdirSync(path.join(ROOT, 'assets', 'tapes'));
  assert.deepEqual(recordings.sort(), Object.keys(Data.KIP_TAPES).map((id) => `${id}.ogg`).sort());
  for (const id of Object.keys(Data.KIP_TAPES)) {
    const file = await handlers['companion:tape'](null, id);
    assert.equal(file.toString('latin1', 0, 4), 'OggS', id);
    assert.ok(file.length < 1.5 * 1024 * 1024, `${id} is ${file.length} bytes`);
  }
  for (const bad of ['../icon', 'lofi.ogg', 'lofi/../synth', '', 'LOFI', null, undefined, 3, {}]) assert.throws(() => handlers['companion:tape'](null, bad), /id of a tape/);
  await assert.rejects(handlers['companion:tape'](null, 'nosuchtape'));
});

test('a look keeps only what his level has, falls back to what everyone has, and never loses fields it does not know', () => {
  Storage.reset();
  const low = Levels.saveKipCustomization({ phosphorTheme: 'ice', shell: 'gold', place: 'orbit', accessories: { glasses: true, grad_cap: true } }, 2);
  assert.deepEqual([low.phosphorTheme, low.shell, low.place, low.accessories.glasses, low.accessories.grad_cap], ['amber', 'terracotta', 'studio', false, false]);
  const high = Levels.loadKipCustomization(30);
  assert.deepEqual([high.phosphorTheme, high.shell, high.place, high.accessories.glasses], ['ice', 'gold', 'orbit', true], 'the pick is kept for when he gets there');
  Storage.set('custom', { ...Storage.get('custom'), customExtra: 'starlight' });
  Levels.saveKipCustomization({ windowScene: 'auto' }, 30);
  assert.equal(Storage.get('custom').customExtra, 'starlight');
  Storage.set('custom', { phosphorTheme: '__proto__', accessories: 'x', secrets: [], place: 7 });
  assert.equal(Levels.loadKipCustomization(30).phosphorTheme, 'amber', 'a damaged look is his own look');
  Storage.reset();
});

test('the look a person picked before the wardrobe is still his look, at the same or a lower level', () => {
  const old = { phosphorTheme: { amber: 1, mint: 3, coral: 6, ice: 11, paper: 15 }, accessories: { glasses: 4, headphones: 11, grad_cap: 16 }, windowScene: { shooting_stars: 8, skyline_lights: 14 } };
  Storage.reset();
  Storage.set('custom', { phosphorTheme: 'ice', accessories: { glasses: true, headphones: true, grad_cap: true }, windowScene: 'skyline_lights' });
  const { phosphorTheme, accessories, windowScene } = Levels.loadKipCustomization(18);
  assert.deepEqual([phosphorTheme, windowScene, accessories.headphones || accessories.grad_cap, accessories.glasses], ['ice', 'skyline_lights', true, true]);
  for (const id of Object.keys(old.phosphorTheme)) assert.ok(Data.PHOSPHOR_THEMES[id], id);
  for (const id of Object.keys(old.accessories)) assert.ok(Data.KIP_ACCESSORIES[id], id);
  for (const id of Object.keys(old.windowScene)) assert.ok(Data.WINDOW_SCENES[id], id);
  Storage.reset();
});

test('one hat at a time, and glasses and headphones go with any of them', () => {
  const both = Wear.wearing({ nightcap: true, glasses: true }, 'beanie', true);
  assert.deepEqual([Boolean(both.nightcap), both.beanie, both.glasses], [false, true, true]);
});

test('presents: what a level brought is new until it was looked at, and a secret is found once', () => {
  Storage.reset();
  assert.ok(Levels.unseen(5).includes('glasses'));
  Levels.markSeen(['glasses']);
  assert.ok(!Levels.unseen(5).includes('glasses'));
  assert.equal(Levels.findSecret('fox_ears', 1).id, 'fox_ears', 'secrets need no level');
  assert.equal(Levels.findSecret('fox_ears', 1), null);
  assert.equal(Levels.findSecret('nothing', 1), null);
  assert.ok(Levels.channelsFor(1).includes('kip') && Levels.channelsFor(1).includes('next'));
  assert.ok(!Levels.channelsFor(1).includes('saver') && Levels.channelsFor(1, { saver: true }).includes('saver'));
  Storage.reset();
});

test('unlocks are decoration only: what helps with the day is there from level one', () => {
  for (const id of ['kip', 'timer', 'next', 'cards']) assert.equal(Data.KIP_CHANNELS[id].unlockLevel, 1, id);
});

test('out of the window works in every place', () => {
  const views = Object.keys(Data.WINDOW_SCENES).filter((id) => id !== 'auto');
  assert.ok(views.length >= 7);
  for (const place of Object.keys(Data.KIP_PLACES)) {
    assert.ok(Outside.PLACES[place].middle, `${place} has a window to press`);
  }
  assert.deepEqual([7, 13, 18, 23].map(Outside.viewAt), ['sunset', 'day', 'sunset', 'night'], 'automatic follows the clock');
  assert.doesNotMatch(read('src/renderer/features/today/kipCustomize.js'), /windowScene[^\n]*place: 'studio'/, 'picking a view never moves him');
});

test('his bubble stays inside the part of his window that is on the screen', () => {
  const view = { left: 6, right: 754, top: 6 };
  for (const side of ['', 'left', 'right']) {
    const part = { ...view, ...(side === 'left' && { left: 330 }), ...(side === 'right' && { right: 430 }) };
    const spot = Poses.bubbleSpot({ side, edge: side === 'left' ? 440 : 320, mouth: 340, head: 240, middle: 380, view: part });
    for (const [w, h] of [[80, 40], [spot.maxWidth, 150]]) {
      const [x, y] = spot.at(w, h);
      assert.ok(x >= part.left && x + w <= part.right && y >= part.top, `${side || 'over his head'} ${w}x${h}: ${x},${y}`);
    }
    assert.ok(spot.maxWidth >= 180, `${side}: ${spot.maxWidth}`);
  }
});

test('a dashed box never shows round Kip or his buttons with the mouse, and his empty spot takes no focus', () => {
  const css = ['14-today-companion', '24-kip-pet', '26-kip-bubble', '27-kip-wardrobe'].map((n) => read(`src/renderer/styles/${n}.css`)).join('\n');
  assert.match(css, /html:not\(\[data-kip-keys\]\) :is\([^)]*\.kip-card[^)]*\) button:focus-visible \{\s*outline: none/);
  for (const touch of ['.kip-touch', '.kw-touch', '.pet-hit']) assert.match(css, new RegExp(`\\${touch}[^{]*\\{[^}]*outline: none`), touch);
  assert.match(css, /\.is-kip-out \.kip-touch \{\s*visibility: hidden/);
  assert.match(read('src/renderer/kip/touch.js'), /addEventListener\('pointerdown', \(\) => \{ delete page\.documentElement\.dataset\.kipKeys/);
});

test('draw on me has an in-glass clear button when drawn on, and wipes cleanly', () => {
  const d = CHANNELS.draw;
  d.wipe();
  assert.equal(d.onClear(48, 4), false, 'no clear button on an empty screen');
  d.press(12, 12);
  d.drag(20, 20);
  assert.ok(d.count > 0);
  assert.equal(d.onClear(48, 4), true, 'clear button appears once ink is drawn');
  assert.equal(d.press(48, 4), 'wipe');
  assert.equal(d.count, 0);
  assert.equal(d.pack(), '');
});
