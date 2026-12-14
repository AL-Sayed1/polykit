'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-m26-'));
process.env.POLYKIT_DATA_DIR = tmp;
const { htmlToCleanText } = require('../../src/services/moodleClient');

const root = path.resolve(__dirname, '..', '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('portal non-breaking-space runs become wrappable spaces', () => {
  assert.equal(htmlToCleanText('<p>Dear&nbsp;Students,&nbsp;&nbsp;the timetable</p>'), 'Dear Students, the timetable');
});

test('overflow containment is the last stylesheet and shrinks min-content', () => {
  const links = [...read('src/renderer/index.html').matchAll(/href="\.\/styles\/([^"]+\.css)"/g)].map((m) => m[1]);
  assert.equal(links.at(-1), '90-overflow.css');
  assert.match(read('src/renderer/styles/90-overflow.css'), /\.view,\s*\.sheet-backdrop\s*\{\s*overflow-wrap: anywhere;/);
});

test('Code Runner settings are collapsed until expanded', () => {
  const src = read('src/renderer/features/study/questionTypes/coderunnerSettings.js');
  assert.match(src, /<details class="pk-cr-panel">/);
  assert.doesNotMatch(src, /<details[^>]*\sopen[\s>]/);
});

test('CodeRunner test-case fields cannot be dragged over each other', () => {
  const css = read('src/renderer/styles/23-coderunner.css');
  assert.match(css, /\.pk-cr-ed-grid textarea \{[^}]*resize: vertical;/);
});
