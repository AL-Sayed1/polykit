'use strict';

// What addons add to Kip's wardrobe (api.kip.addCosmetics): what is refused and how it says so, one piece in each spot,
// how pieces are earned, what is remembered while an addon is off, and what desktop Kip is sent.
const test = require('node:test');
const assert = require('node:assert/strict');
const Extras = require('../../src/renderer/kip/extras');
const Levels = require('../../src/renderer/kip/levels');
const Wear = require('../../src/renderer/kip/wear');
const Storage = require('../../src/renderer/core/companionStorage');
const { sanitizeSnapshot } = require('../../src/main/kipPet');

const dot = (over = {}) => ({ width: 2, height: 2, colors: { r: '#ff0000' }, frames: ['r.\n.r', '.r\nr.'], ...over });
const def = (over = {}) => ({ id: 'dot', spot: 'head', name: 'Dot', picture: dot(), ...over });
const check = (over, opts) => Extras.checkPiece(def(over), { addonId: 'demo', from: 'Demo', ...opts });
const empty = () => Extras.all().forEach(Extras.remove);
const wear = (accessories, level = 1) => Levels.saveKipCustomization({ accessories }, level);

test.beforeEach(() => {
  empty();
  Storage.reset();
});
test.after(() => {
  empty();
  Storage.reset();
});

test('a piece that cannot be shown is refused, with a sentence that says what is wrong', () => {
  for (const [over, message] of [
    [{ id: 'Dot' }, /Kip cosmetic "Dot": id must be/],
    [{ id: 'a:b' }, /id must be lower-case/],
    [{ spot: 'constructor' }, /spot is one of: head, ears, face, desk, garland/],
    [{ name: '  ' }, /a name is needed/],
    [{ spot: 'face', overlap: 2 }, /overlap is for "head" and "ears"/],
    [{ overlap: 1.5 }, /overlap is for/],
    [{ puff: 'heart' }, /puff is for "desk"/],
    [{ spot: 'desk', puff: 'smoke' }, /one of: heart, note, confetti/],
    [{ spot: 'garland', onPress() {} }, /onPress is a function, for "desk"/],
    [{ unlock: { level: 1 } }, /a level from 2 to 50/],
    [{ unlock: { hint: 'Look.' } }, /unlock is \{ level \}, or \{ hint, when\(\) \}/],
    [{ picture: null }, /a picture is needed/],
    [{ picture: dot({ width: 81, frames: ['r'] }) }, /"head" is at most 80 x 44 pixels, this one is 81 x 2/],
    [{ picture: dot({ height: 1.5 }) }, /whole pixels/],
    [{ picture: dot({ colors: { r: 'red' } }) }, /colors\.r must look like/],
    [{ picture: dot({ colors: { '.': '#ff0000' } }) }, /is not one character/],
    [{ picture: dot({ colors: {} }) }, /1 to 32 colours/],
    [{ picture: dot({ frames: ['r.'] }) }, /frame 0 has 1 rows, not 2/],
    [{ picture: dot({ frames: ['r.\n.r', 'r.\n.rr'] }) }, /frame 1, row 1 has 3 pixels, not 2/],
    [{ picture: dot({ frames: ['r.\n.x'] }) }, /uses "x", which is not in picture\.colors/],
    [{ picture: dot({ frames: Array(25).fill('r.\n.r') }) }, /1 to 24 frames/],
    [{ picture: dot({ loop: [0, 2] }) }, /picture\.loop names frame 2, but the frames are 0 to 1/],
    [{ picture: dot({ night: [] }) }, /picture\.night needs 1 to 64/],
    [{ picture: dot({ ms: 10 }) }, /picture\.ms is 60 to 4000/],
  ]) assert.throws(() => check(over), message, JSON.stringify(over));
  const piece = check({ name: ' A   long  name '.repeat(9), description: 'x' });
  assert.equal(piece.id, 'demo:dot');
  assert.equal(piece.name.length, 40);
  assert.deepEqual(piece.picture.loop, [0, 1], 'all frames in order');
});

test('a picture is copied when it is added, so the addon cannot change it behind PolyKit', () => {
  const mine = dot();
  const piece = Extras.add(check({ picture: mine }));
  mine.frames[0] = 'broken';
  mine.colors.r = 'broken';
  assert.equal(piece.picture.frames[0], 'r.\n.r');
  assert.equal(piece.picture.colors.r, '#ff0000');
  assert.throws(() => Extras.add(check()), /already has a piece called "demo:dot"/);
});

test('a hat from an addon is a hat: one at a time with his own, and glasses go with it', () => {
  Extras.add(check());
  Extras.add(check({ id: 'eye', spot: 'face' }));
  wear({ ...Wear.wearing({}, 'demo:dot', true), 'demo:eye': true });
  assert.deepEqual(Wear.outfit(Levels.loadKipCustomization(30).accessories), { head: 'demo:dot', ears: null, face: 'demo:eye' });
  wear(Wear.wearing(Levels.loadKipCustomization(30).accessories, 'beanie', true), 30);
  assert.deepEqual(Wear.outfit(Levels.loadKipCustomization(30).accessories), { head: 'beanie', ears: null, face: 'demo:eye' });
});

test('with the addon off he takes its things off, and has them back on when it returns', () => {
  const pieces = [Extras.add(check()), Extras.add(check({ id: 'lamp', spot: 'desk' }))];
  wear({ 'demo:dot': true });
  Levels.saveKipCustomization({ away: { 'demo:lamp': true } }, 30);
  empty();
  assert.equal(Wear.outfit(Levels.loadKipCustomization(30).accessories).head, null);
  Levels.saveKipCustomization({ shell: 'terracotta', accessories: { glasses: true } }, 30);
  pieces.forEach(Extras.add);
  const back = Levels.loadKipCustomization(30);
  assert.deepEqual([Wear.outfit(back.accessories), back.away['demo:lamp']], [{ head: 'demo:dot', ears: null, face: 'glasses' }, true]);
});

test('a hat picked while the addon was off stays on when the addon returns', () => {
  const piece = Extras.add(check());
  wear({ 'demo:dot': true });
  empty();
  wear({ beanie: true }, 30);
  Extras.add(piece);
  assert.equal(Wear.outfit(Levels.loadKipCustomization(30).accessories).head, 'beanie');
});

test('one of the things for a spot in his room is out: the first that nobody put away', () => {
  for (const id of ['lamp', 'vase']) Extras.add(check({ id, spot: 'desk' }));
  Extras.add(check({ id: 'flags', spot: 'garland' }));
  const away = () => Object.keys(Levels.loadKipCustomization(1).away).filter((id) => id.startsWith('demo:'));
  assert.deepEqual(away(), ['demo:vase']);
  Levels.saveKipCustomization({ away: { 'demo:lamp': true, 'demo:vase': false } }, 1);
  assert.deepEqual(away(), ['demo:lamp']);
});

test('a piece is his at once, at a level, or when it is found, and only earned ones are presents', () => {
  let found = false;
  Extras.add(check());
  Extras.add(check({ id: 'high', unlock: { level: 9 } }));
  Extras.add(check({ id: 'found', unlock: { hint: 'Look behind him.', when: () => found } }));
  Extras.add(check({ id: 'broken', unlock: { hint: 'Never.', when() { throw new Error('no'); } } }));
  const { error } = console;
  console.error = () => {};
  try {
    const has = (level) => ['dot', 'high', 'found', 'broken'].filter((id) => Levels.owns(`demo:${id}`, level));
    assert.deepEqual(has(8), ['dot']);
    assert.deepEqual(has(9), ['dot', 'high']);
    const before = Extras.stamp(9);
    found = true;
    assert.notEqual(Extras.stamp(9), before, 'his card sees that something was earned');
    assert.deepEqual(has(9), ['dot', 'high', 'found']);
    assert.deepEqual(Levels.unseen(9).filter((id) => id.startsWith('demo:')), ['demo:high', 'demo:found'], 'what everyone has is no present');
    assert.ok(Levels.getNewlyUnlockedPerks(8, 9).some((u) => u.id === 'demo:high'), 'listed with his own rewards');
    wear({ 'demo:high': true }, 9);
    assert.equal(Wear.outfit(Levels.loadKipCustomization(3).accessories).head, null, 'and off below its level');
  } finally {
    console.error = error;
  }
  assert.equal(Extras.info('demo:found').desc, 'From Demo.');
  assert.equal(Levels.owns('demo:nothing', 50), false);
});

test('a new picture or name shows, and an error in onPress stays with the addon', () => {
  const piece = Extras.add(check({ id: 'lamp', spot: 'desk', onPress() { throw new Error('mine'); } }));
  const before = Extras.stamp(1);
  Extras.update(piece, Extras.checkPatch(piece, { name: 'Lamp', picture: dot({ frames: ['rr\nrr'] }) }));
  assert.deepEqual([piece.name, piece.picture.frames.length], ['Lamp', 1]);
  assert.notEqual(Extras.stamp(1), before);
  assert.throws(() => Extras.checkPatch(piece, { picture: dot({ width: 60 }) }), /^Error: Kip cosmetic "lamp": a picture for "desk" is at most 48 x 48/);
  const said = [];
  const { error } = console;
  console.error = (...words) => said.push(words.join(' '));
  try {
    piece.onPress();
  } finally {
    console.error = error;
  }
  assert.match(said[0], /demo Kip cosmetic lamp.*mine/);
});

test('desktop Kip is sent what he wears as plain data, small enough for his window', () => {
  Extras.add(check());
  Extras.add(check({ id: 'lamp', spot: 'desk' }));
  Extras.add(check({ id: 'other', spot: 'ears' }));
  const sent = JSON.parse(JSON.stringify(Extras.pack({ 'demo:dot': true, 'demo:lamp': true })));
  assert.deepEqual(sent.map((p) => p.id), ['demo:dot'], 'room things stay in his room');
  empty();
  Extras.show(sent);
  assert.equal(Wear.outfit({ 'demo:dot': true }).head, 'demo:dot');
  Extras.show([]);
  assert.equal(Extras.all().length, 0);

  const big = (w, h) => dot({ width: w, height: h, frames: Array(24).fill(Array(h).fill('r'.repeat(w)).join('\n')) });
  Extras.add(check({ id: 'hat', picture: big(80, 44) }));
  Extras.add(check({ id: 'ears', spot: 'ears', picture: big(112, 60) }));
  Extras.add(check({ id: 'mask', spot: 'face', picture: big(54, 40) }));
  const all = Extras.pack({ 'demo:hat': true, 'demo:ears': true, 'demo:mask': true });
  assert.equal(all.length, 3);
  const rest = 'x'.repeat(12 * 1024); // more than everything else he is told about the day
  assert.ok(sanitizeSnapshot({ pieces: all, rest }), 'the largest pieces still fit beside the rest of what he is sent');
  Extras.show(all);
  assert.equal(Extras.all().length, 3, 'and what is sent passes the same checks');
});
