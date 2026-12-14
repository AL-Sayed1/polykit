'use strict';
// Stage R4: legacy monoliths may only shrink; `!important` is allowlisted per CSS file (count may only drop).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { REPO_ROOT } = require('../shared/sourceTree');

const lines = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8').split('\n').length;

// Ceilings recorded at the end of Stage R4. Lower them as seams are extracted; never raise them.
const LEGACY_MAX_LINES = {
  'src/renderer/kipArcade.js': 4340,
  'src/services/moodleClient.js': 3745,
  'src/renderer/studyQuestionWidgets.js': 3030,
  'src/renderer/spotlightParser.js': 1300,
  'src/services/studyDeckStore.js': 1950,
  'src/renderer/deskCompanion.js': 580,
  'src/renderer/index.html': 3090,
  'src/main/main.js': 1100,
};

test('legacy monolith files never grow past their recorded ceiling', () => {
  for (const [rel, max] of Object.entries(LEGACY_MAX_LINES)) {
    assert.ok(lines(rel) <= max, `${rel} is ${lines(rel)} lines (ceiling ${max}); extract a seam instead of growing it`);
  }
});

const IMPORTANT_ALLOWLIST = {
  'styles.css': 1,
  'styles/01-app-shell.css': 4,
  'styles/12-responsive.css': 3,
  'styles/17-question-types.css': 10,
  'styles/18-v202-study-moodle.css': 13,
  'styles/19-topbar-pomodoro.css': 1,
  'styles/20-arcade.css': 9,
};

test('!important usage is allowlisted per CSS file and may only shrink', () => {
  const root = path.join(REPO_ROOT, 'src', 'renderer');
  const files = ['styles.css', ...fs.readdirSync(path.join(root, 'styles')).filter((f) => f.endsWith('.css')).map((f) => `styles/${f}`)];
  for (const f of files) {
    const n = (fs.readFileSync(path.join(root, f), 'utf8').match(/!important/g) || []).length;
    assert.ok(n <= (IMPORTANT_ALLOWLIST[f] || 0), `${f} has ${n} !important (allowed ${IMPORTANT_ALLOWLIST[f] || 0})`);
  }
});
