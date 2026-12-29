// Kip's XP stays earned: focus rounds are counted past midnight, deleted finished tasks still count, and nothing takes
// XP away. On several computers it adds up and never counts twice.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Xp = require('../../src/shared/kipXp.js');
const { CompanionStore } = require('../../src/services/companionStore');

const seen = (more = {}) => ({ day: '2030-1-1', focusToday: 0, logged: 0, ownReviews: 0, done: [], addonXp: {}, ...more });
const xpOf = (ledger, more = {}) => Xp.total({ table: Xp.tableOf(ledger, more), ...more });

test('focus rounds of earlier days still count', () => {
  let ledger = Xp.record(null, seen({ focusToday: 2 }));
  ledger = Xp.record(ledger, seen({ focusToday: 4 }));
  assert.equal(xpOf(ledger), 100);
  ledger = Xp.record(ledger, seen({ day: '2030-1-2' })); // the timer starts the day at 0
  assert.equal(xpOf(ledger), 100);
  ledger = Xp.record(ledger, seen({ day: '2030-1-2', focusToday: 1 }));
  assert.equal(xpOf(ledger), 125);
  assert.deepEqual(Xp.record(ledger, seen({ day: '2030-1-2', focusToday: 1 })), ledger, 'recording the same again changes nothing');
});

test('a finished task that was deleted keeps its XP, and one that is open again does not', () => {
  const ledger = Xp.record(Xp.record(null, seen({ done: ['a', 'b', 'c'] })), seen({ done: ['a', 'b'] }));
  assert.equal(xpOf(ledger), 75);
  assert.equal(xpOf(ledger, { open: ['a'] }), 50);
  assert.equal(xpOf(Xp.record(ledger, seen({ handedIn: ['b'], submitted: { moodle: 1 } }))), 50 + 35, 'handed in counts as coursework instead');
});

test('XP never drops below what Kip already had, and a lost streak still counts', () => {
  assert.equal(Xp.total({ floor: 400 }), 400);
  const ledger = Xp.record(Xp.record(null, seen({ streakDays: 5, submitted: { moodle: 2 } })), seen({ streakDays: 1 }));
  assert.equal(xpOf(ledger), 5 * 15 + 2 * 35);
});

test('levels start at 0, 80, 240 and 480 XP and stop at 50', () => {
  assert.deepEqual([0, 79, 80, 239, 240, 480].map(Xp.levelOf), [1, 1, 2, 2, 3, 4]);
  assert.equal(Xp.levelOf(1e9), 50);
});

test('a ledger from an older PolyKit goes on without losing or doubling anything', () => {
  const old = { day: '2030-1-1', focusToday: 2, focusBefore: 10, tasksCleared: 3 };
  const first = Xp.record(old, seen({ focusToday: 2, logged: 40, ownReviews: 30, addonXp: { arcade: 200 } }));
  assert.equal(xpOf(first, { addonXp: { arcade: 200 } }), 12 * 25 + 3 * 25 + 400 + 200);
  const later = Xp.record(first, seen({ focusToday: 3, logged: 41, ownReviews: 31, addonXp: { arcade: 250 } }));
  assert.equal(xpOf(later, { addonXp: { arcade: 250 } }), 13 * 25 + 3 * 25 + 410 + 250);
});

test('nothing is taken for the past before it is loaded', () => {
  const early = Xp.record(null, { day: 'd' });
  assert.equal(early.start.reviews, undefined);
  const loaded = Xp.record(early, seen({ day: 'd', logged: 7, ownReviews: 7 }));
  assert.equal(xpOf(loaded), 70);
  assert.equal(xpOf(Xp.record(loaded, seen({ day: 'd', logged: 9, ownReviews: 9 }))), 90);
});

test('an addon that was removed and came back earns from nothing, and what it gave before stays', () => {
  let l = Xp.record(null, seen({ addonXp: { arcade: 100 } }));
  l = Xp.record(l, seen({ addonXp: {} }));
  l = Xp.record(l, seen({ addonXp: { arcade: 20 } }));
  assert.equal(xpOf(l, { addonXp: { arcade: 20 } }), 120);
});

/* ------------------------------------------------------------ several computers */

/** A PolyKit with only what counts for Kip: it earns, meets others, is restored and starts anew. */
class Computer {
  constructor(rng, past = {}) {
    Object.assign(this, { rng, day: 1, focus: 0, own: past.reviews || 0, addonXp: { ...past.addons }, tasks: new Map(), state: { xp: 0, earned: past.focus ? { day: 'd0', focusToday: 0, focusBefore: past.focus, tasksCleared: past.cleared || 0 } : null } });
    this.count();
  }

  count() {
    this.state.earned = Xp.record(this.state.earned, { day: `d${this.day}`, focusToday: this.focus, logged: this.own, ownReviews: this.own, done: [...this.tasks].filter(([, d]) => d).map(([id]) => id), addonXp: this.addonXp, rng: this.rng });
    this.state.addonXp = this.addonXp;
    this.state.xp = Xp.total({ table: Xp.joinTables(this.own_(), this.state.elsewhere), open: [...this.tasks].filter(([, d]) => !d).map(([id]) => id), floor: this.state.xp });
    return this.state.xp;
  }

  own_() { return Xp.tableOf(this.state.earned, { xp: this.state.xp, addonXp: this.addonXp }); }
  table() { return Xp.joinTables(this.own_(), this.state.elsewhere); }
  take(table) { this.state.elsewhere = Xp.joinTables(this.state.elsewhere, table); return this.count(); }
}

test('tables join the same way in any order, any number of times', () => {
  const rng = lcg(5);
  for (let i = 0; i < 300; i += 1) {
    const [a, b, c] = [1, 2, 3].map(() => { const m = new Computer(rng, { focus: int(rng, 9), reviews: int(rng, 20), cleared: int(rng, 4), addons: { x: int(rng, 50) } }); for (let k = 0; k < 6; k += 1) earn(m, rng); return m.table(); });
    assert.deepEqual(Xp.joinTables(a, b), Xp.joinTables(b, a));
    assert.deepEqual(Xp.joinTables(Xp.joinTables(a, b), c), Xp.joinTables(a, Xp.joinTables(b, c)));
    assert.deepEqual(Xp.joinTables(Xp.joinTables(a, b), a), Xp.joinTables(a, b));
  }
});

function lcg(seed) { let s = seed; return () => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return s / 0x7fffffff; }; }
const int = (rng, n) => Math.floor(rng() * n);
let nextTask = 0;
/** One thing the person does. Returns the XP it is worth. */
function earn(m, rng) {
  const what = int(rng, 5);
  let worth = 0;
  if (what === 0) { m.focus += 1; worth = 25; }
  if (what === 1) { m.own += 1; worth = 10; }
  if (what === 2) { nextTask += 1; m.tasks.set(`t${nextTask}`, true); worth = 25; }
  if (what === 3) { m.addonXp = { ...m.addonXp, x: (m.addonXp.x || 0) + 5 }; worth = 5; }
  if (what === 4) { m.day += 1; m.focus = 0; }
  m.count();
  return worth;
}

test('what is earned apart adds up exactly, over restores, new computers and copies', () => {
  for (let seed = 1; seed <= 150; seed += 1) {
    const rng = lcg(seed * 7919);
    const all = [new Computer(rng), new Computer(rng)];
    let earned = 0;
    const meet = (a, b) => { a.take(b.table()); b.take(a.table()); };
    const settle = () => { for (let i = 0; i < 2; i += 1) for (const a of all) for (const b of all) if (a !== b) meet(a, b); };
    for (let step = 0; step < 60; step += 1) {
      const m = all[int(rng, all.length)];
      const what = rng();
      if (what < 0.75) earned += earn(m, rng);
      else if (what < 0.9) meet(m, all[int(rng, all.length)]);
      else if (what < 0.94 && all.length < 4) all.push(new Computer(rng)); // a third one, or one set up again
      else if (what < 0.97) {
        // A backup is made, the person goes on, and restores it. The other computers knew what came after.
        const backup = structuredClone({ state: m.state, own: m.own, addonXp: m.addonXp, tasks: m.tasks });
        for (let i = int(rng, 5); i > 0; i -= 1) earned += earn(m, rng);
        settle();
        Object.assign(m, structuredClone(backup), { state: Xp.renew(structuredClone(backup.state), rng) });
        m.count();
      } else if (all.length < 4) {
        // Its data folder copied to a new computer: one of the two gets an id of its own.
        const twin = Object.assign(new Computer(rng), structuredClone({ day: m.day, focus: m.focus, own: m.own, addonXp: m.addonXp, tasks: m.tasks, state: m.state }));
        twin.state = Xp.renew(twin.state, rng);
        twin.count();
        all.push(twin);
      }
    }
    settle();
    for (const m of all) assert.equal(m.count(), earned, `seed ${seed}`);
    assert.equal(new Set(all.map((m) => JSON.stringify(m.table()))).size, 1);
  }
});

test('two computers with a long past each: the higher past counts, and what comes after adds up', () => {
  const rng = lcg(3);
  const [a, b] = [new Computer(rng, { focus: 40, reviews: 100, cleared: 2, addons: { x: 70 } }), new Computer(rng, { focus: 10, reviews: 300, cleared: 5 })];
  const [first, second] = [a.state.xp, b.state.xp];
  a.take(b.table()); b.take(a.table());
  assert.equal(a.count(), b.count());
  assert.ok(a.count() >= Math.max(first, second) && a.count() <= first + second);
  const met = a.count();
  a.focus += 1; b.focus += 1; a.count(); b.count();
  a.take(b.table()); b.take(a.table());
  assert.deepEqual([a.count(), b.count()], [met + 50, met + 50]);
});

test('the same task finished under two ids is one, and becoming like the other computer drops the rest', () => {
  const table = { done: [Xp.nameOf('a'), Xp.nameOf('b')], same: { [Xp.nameOf('b')]: Xp.nameOf('a') } };
  assert.equal(Xp.tasksDone(table), 1);
  assert.equal(Xp.tasksDone(table, ['a']), 0);
  const state = Xp.replaced({ xp: 9000, earned: { id: 'x', focusBefore: 99 }, addonXp: { x: 5 } }, { xp: 300, celebrated: 3, sources: { y: { focus: 12 } } });
  assert.deepEqual([state.xp, state.level, state.celebratedLevel], [300, 3, 3]);
  assert.equal(Xp.total({ table: Xp.joinTables(Xp.tableOf(state.earned, { addonXp: { x: 5 } }), state.elsewhere), floor: state.xp }), 300);
});

test('the store takes in what was earned elsewhere, keeps the window’s own fields and says so in the journal', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-kip-'));
  const store = new CompanionStore({ dataDir: dir });
  store.save({ xp: 50, ui: { lampOn: false, art: 'x' }, custom: { shell: 'slate' }, earned: Xp.record(null, seen({ focusToday: 2 })) });
  const cursor = store.journal.cursor();
  store.bring({ earned: { xp: 700, sources: { other: { focus: 4 } } }, custom: { shell: 'plum', at: 5 }, art: 'y' });
  const { state } = store.get();
  assert.deepEqual([state.xp, state.level, state.custom, state.ui], [700, 4, { shell: 'plum', at: 5 }, { lampOn: false, art: 'y' }]);
  assert.equal(Object.keys(store.shared().earned.sources).length, 2);
  assert.deepEqual(store.journal.since(cursor).changes.map((r) => r.id).sort(), ['earned', 'look']);
  store.save({ elsewhere: { xp: 9e9 } });
  assert.equal(store.get().state.elsewhere.xp, 700, 'the window cannot write it');
  store.renew();
  assert.notEqual(store.get().state.earned.id, state.earned.id);
  assert.equal(Object.keys(store.shared().earned.sources).length, 2);
});
