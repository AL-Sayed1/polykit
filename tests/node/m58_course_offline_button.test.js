const test = require('node:test');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');

require('../../src/shared/escape');
require('../../src/shared/platform');
const offline = require('../../src/renderer/features/moodle/offlineButton');

test('Keep Offline sits in the course header and names one platform shortcut', () => {
  const entry = { fileCount: 3 };
  assert.equal(offline.hint(null, '', 'win32').shortcut, 'Ctrl+K');
  assert.equal(offline.hint(entry, '2 MB', 'darwin').shortcut, '⌘K');
  assert.equal(offline.hint(entry, '2 MB', 'darwin').meta, '3 files · 2 MB saved');
  assert.doesNotMatch(JSON.stringify(offline.hint(null, '', 'darwin')), /Ctrl/);
  // The toolbar's hover card, not the system tooltip.
  assert.match(offline.html(null, ''), /pk-hint-wrap[\s\S]*role="tooltip"/);
  assert.doesNotMatch(offline.html(null, ''), / title="/);
  assert.match(offline.html(null, ''), /id="btn-ws-offline"[\s\S]*<svg[\s\S]*Keep Offline/);
  assert.match(offline.html(entry, '2 MB'), /Kept Offline ▾/);
  assert.doesNotMatch(readSourceGroup('renderer'), /course-offline-bar/);
});
