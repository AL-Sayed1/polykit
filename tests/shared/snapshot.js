'use strict';
// Tiny JSON snapshot helper. Snapshots are synthetic contract inventories (IPC channels, MCP tool schemas).
// Regenerate deliberately with: UPDATE_SNAPSHOTS=1 npm test
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');

const SNAPSHOT_DIR = path.join(__dirname, 'snapshots');

function stable(value) {
  return JSON.stringify(value, null, 2) + '\n';
}

function assertMatchesSnapshot(name, actual) {
  const file = path.join(SNAPSHOT_DIR, name);
  const text = stable(actual);
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
    fs.writeFileSync(file, text);
    return;
  }
  assert.ok(fs.existsSync(file), `Missing snapshot ${name}. Generate it with: UPDATE_SNAPSHOTS=1 npm test`);
  const expected = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  assert.equal(
    text,
    expected,
    `Snapshot ${name} is out of date. If the change is intentional, regenerate with: UPDATE_SNAPSHOTS=1 npm test`
  );
}

module.exports = { assertMatchesSnapshot, SNAPSHOT_DIR };
