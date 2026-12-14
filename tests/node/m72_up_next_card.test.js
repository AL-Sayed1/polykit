'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const RENDERER = path.resolve(__dirname, '..', '..', 'src', 'renderer');
const read = (...parts) => fs.readFileSync(path.join(RENDERER, ...parts), 'utf8');

test('Up Next lays itself out by card size, never by window width', () => {
  assert.equal(read('styles', '12-responsive.css').includes('.spotlight-card'), false);
  assert.match(read('styles', '50-bento.css'), /@container \(max-height: 170px\)/);
});

test('Up Next markup is styled by class', () => {
  assert.equal(read('features', 'today', 'widgets', 'spotlightHero.js').includes('style='), false);
});
