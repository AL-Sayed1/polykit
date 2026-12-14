'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const factoryModule = require('../../src/renderer/features/study/guards.js');

function createGuard(state) {
  const elements = new Map();
  const $ = (id) => {
    if (!elements.has(id)) {
      elements.set(id, { style: {}, classList: { add() {}, remove() {}, toggle() {} }, addEventListener() {} });
    }
    return elements.get(id);
  };
  return { guard: factoryModule.factory({ api: { $, state, polykit: {} } }), $ };
}

test('a running exam asks before it is discarded and runs the action only on confirm', () => {
  const state = { studyMode: 'exam', examSubmitted: false, examOrder: ['c1'] };
  const { guard, $ } = createGuard(state);
  let ran = false;
  assert.equal(guard.leaveExamGuard(() => { ran = true; }), true);
  assert.equal(ran, false);
  assert.match($('sexconf-message').textContent, /exam will restart/);
  state.pendingExamConfirmAction();
  assert.equal(ran, true);
});

test('no warning outside a running exam', () => {
  for (const state of [
    { studyMode: 'practice', examSubmitted: false, examOrder: ['c1'] },
    { studyMode: 'exam', examSubmitted: true, examOrder: ['c1'] },
    { studyMode: 'exam', examSubmitted: false, examOrder: [] },
  ]) {
    assert.equal(createGuard(state).guard.leaveExamGuard(() => {}), false);
  }
});
