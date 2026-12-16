'use strict';

// The coverage matrix (docs/addon-coverage.json) stays complete and true: every screen, content entity and IPC
// namespace has a row, and everything marked supported is a real addon API member.
const test = require('node:test');
const assert = require('node:assert/strict');
const coverage = require('../../docs/addon-coverage.json');
const { CONTEXTS } = require('../../scripts/addon-skill/apiCatalog');
const VIEWS = require('../../src/shared/views');
const channels = require('../shared/snapshots/ipc_channels.json');

const rows = coverage.sections.flatMap((s) => s.rows);
const columns = Object.keys(coverage.columns);
const members = Object.values(CONTEXTS).flat().map((m) => m.path);
const exists = (p) => members.some((m) => m === p || m.startsWith(`${p}.`));

test('every cell is supported or partly supported (by a real member), refused (with why) or missing', () => {
  for (const row of rows) {
    for (const column of columns) {
      const value = row[column];
      const at = `${row.id}.${column}: ${value}`;
      if (value === 'missing') continue;
      const [kind, ...rest] = String(value).split(':');
      const detail = rest.join(':');
      if (kind === 'supported') assert.ok(exists(detail), `${at} is not an addon API member`);
      else if (kind === 'partial') {
        const [member, limit] = detail.split('|');
        assert.ok(exists(member), `${at} is not an addon API member`);
        assert.ok(limit?.length > 10, `${at} needs to say what is not covered`);
      } else {
        assert.equal(kind, 'refused', at);
        assert.ok(detail.length > 10, `${at} needs a reason`);
      }
    }
  }
});

test('every screen, saved entity and IPC namespace has a row', () => {
  const ids = rows.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, 'row ids are unique');
  const screens = coverage.sections.find((s) => s.id === 'screens').rows.map((r) => r.id);
  for (const view of VIEWS.VIEWS || VIEWS) assert.ok(screens.includes(view.id), `no screen row for ${view.id}`);
  for (const entity of ['page', 'notebook', 'journal', 'deck', 'card', 'task', 'review', 'attachment', 'calendar-event']) {
    assert.ok(ids.includes(entity), `no row for ${entity}`);
  }
  const covered = new Set(rows.flatMap((r) => r.namespaces || []));
  const list = Array.isArray(channels) ? channels : Object.values(channels).flat();
  const uncovered = [...new Set(list.map((c) => String(c).split(':')[0]))].filter((ns) => !covered.has(ns));
  assert.deepEqual(uncovered, [], 'give each new IPC namespace a row in docs/addon-coverage.json');
});
