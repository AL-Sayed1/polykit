'use strict';

// `it` for the tier files. With POLYKIT_E2E_SHARD=<index>/<total> (set by run.js for its parallel workers)
// a process registers only its own cases, dealt round-robin, so nothing is reported as skipped.
const { it: nodeIt } = require('node:test');

const [index, total] = String(process.env.POLYKIT_E2E_SHARD || '0/1').split('/').map(Number);
let seen = 0;

function it(...args) {
  const mine = seen % total === index;
  seen += 1;
  return mine ? nodeIt(...args) : undefined;
}

module.exports = { it };
