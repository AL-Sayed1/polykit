// Kip's XP stays earned: focus rounds are counted past midnight, deleted finished tasks still count, and nothing takes XP away.
const test = require('node:test');
const assert = require('node:assert/strict');
const Xp = require('../../src/shared/kipXp.js');

test('focus rounds of earlier days still count', () => {
  let ledger = Xp.record(null, { day: '2030-1-1', focusToday: 2 });
  ledger = Xp.record(ledger, { day: '2030-1-1', focusToday: 4 });
  assert.equal(Xp.total({ ledger }), 100);
  ledger = Xp.record(ledger, { day: '2030-1-2', focusToday: 0 }); // the timer starts the day at 0
  assert.equal(Xp.total({ ledger }), 100);
  ledger = Xp.record(ledger, { day: '2030-1-2', focusToday: 1 });
  assert.equal(Xp.total({ ledger }), 125);
  assert.deepEqual(Xp.record(ledger, { day: '2030-1-2', focusToday: 1 }), ledger, 'recording the same again changes nothing');
});

test('a finished task that was deleted keeps its XP', () => {
  const before = Xp.total({ tasksDone: 3, ledger: Xp.record(null, { day: 'd', focusToday: 0 }) });
  assert.equal(Xp.total({ tasksDone: 2, ledger: Xp.record(null, { day: 'd', focusToday: 0, cleared: 1 }) }), before);
});

test('XP never drops below what Kip already had', () => {
  assert.equal(Xp.total({ streakDays: 0, reviews: 10, floor: 400 }), 400);
  assert.equal(Xp.total({ reviews: 50, floor: 400 }), 500);
});

test('levels start at 0, 80, 240 and 480 XP and stop at 50', () => {
  assert.deepEqual([0, 79, 80, 239, 240, 480].map(Xp.levelOf), [1, 1, 2, 2, 3, 4]);
  assert.equal(Xp.levelOf(1e9), 50);
});
