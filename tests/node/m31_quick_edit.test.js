'use strict';
// Stage K8: a Spotlight "+task" / "+exam" / "+pomo" can be corrected in its full form before it is created.

const test = require('node:test');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const { formatShortcut } = require('../../src/shared/platform');

test('the Spotlight preview offers Edit through a button and the platform shortcut', () => {
  const renderer = readSourceGroup('renderer');
  assert.match(renderer, /data-sp-edit>Edit <kbd/);
  assert.match(renderer, /openTaskDraftSheet\(parsedTask\)/);
  assert.match(renderer, /openPomodoroDraftSheet\(parsedPomo\)/);
  assert.match(renderer, /PolyKitPlatform\.isModKey\(e\) && e\.key\.toLowerCase\(\) === 'e'/);
  // The Edit-before-create key is explained on the Spotlight docs page (rendered as <kbd data-kbd="Mod+E">).
  const docsPages = require('node:fs').readFileSync(require.resolve('../../src/renderer/features/help/pages/power.js'), 'utf8');
  assert.match(docsPages, /\{key:Mod\+E\}/);
  assert.equal(formatShortcut('Mod+E', 'win32'), 'Ctrl+E');
  assert.equal(formatShortcut('Mod+E', 'darwin'), '⌘E');
});
