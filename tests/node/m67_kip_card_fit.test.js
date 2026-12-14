'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chooseFitLevel, MAX_LEVEL } = require('../../src/renderer/kip/cardFit');

const ROOT = path.resolve(__dirname, '../..');

test('Kip card fit sheds the fewest extras, in order, and gives up at the last level', () => {
  const tried = [];
  assert.equal(chooseFitLevel((level) => { tried.push(level); return true; }), 0);
  assert.deepEqual(tried, [0], 'nothing is hidden when it already fits');
  tried.length = 0;
  assert.equal(chooseFitLevel((level) => { tried.push(level); return level >= 2; }), 2);
  assert.deepEqual(tried, [0, 1, 2]);
  assert.equal(chooseFitLevel(() => false), MAX_LEVEL);
});

test('the Kip scene keeps a minimum height in a bento cell and is never one of the things hidden', () => {
  const css = fs.readFileSync(path.join(ROOT, 'src/renderer/styles/51-bento-widgets.css'), 'utf8');
  assert.match(css, /--kip-min-stage: 160px/);
  assert.match(css, /min-height: var\(--kip-min-stage\)/);
  const hidden = css.slice(css.indexOf('[data-kip-fit="1"]'), css.indexOf('display: none', css.indexOf('[data-kip-fit="1"]')));
  assert.ok(!/companion-scene|companion-svg/.test(hidden));
});
