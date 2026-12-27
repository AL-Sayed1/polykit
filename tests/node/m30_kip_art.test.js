'use strict';
// Stage K7: the painted Kip art exists, fits its budget, carries no metadata and stays offline.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSourceGroup } = require('../shared/sourceTree');

const ROOT = path.join(__dirname, '..', '..');
const ART_DIRS = ['assets/kip', 'assets/kip-pixel'];

const artFiles = () => ART_DIRS.flatMap((dir) => fs.readdirSync(path.join(ROOT, dir)).map((name) => `${dir}/${name}`));

function readPng(rel) {
  const buf = fs.readFileSync(path.join(ROOT, rel));
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${rel} is a PNG`);
  const chunks = [];
  for (let at = 8; at < buf.length; at += 12 + buf.readUInt32BE(at)) chunks.push(buf.toString('latin1', at + 4, at + 8));
  return { size: buf.length, width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), chunks };
}

test('new art stays within 256 KB per PNG and 2 MB in total, with no metadata chunks', () => {
  let total = 0;
  for (const rel of artFiles()) {
    assert.match(rel, /\.png$/);
    const png = readPng(rel);
    assert.ok(png.size <= 256 * 1024, `${rel} is ${png.size} bytes`);
    for (const chunk of png.chunks) assert.ok(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(chunk), `${rel} carries ${chunk}`);
    total += png.size;
  }
  assert.ok(total <= 2 * 1024 * 1024, `art totals ${total} bytes`);
});

test('every desk scene image resolves to a bundled file', () => {
  const companion = require('../../src/renderer/kip/scene');
  const custom = { accessories: { glasses: true, headphones: true, grad_cap: true }, windowScene: 'auto' };
  const seen = new Set();
  for (const level of [1, 2, 11, 16, 18]) {
    for (const windowScene of ['shooting_stars', 'skyline_lights']) {
      const svg = companion.buildCompanionSceneSvg({ level, custom, windowScene });
      for (const [, href] of svg.matchAll(/<image href="([^"]+)"/g)) {
        assert.match(href, /^\.\.\/\.\.\/assets\/kip\/[a-z0-9_]+\.png$/);
        assert.ok(fs.existsSync(path.join(ROOT, href.replace('../../', ''))), href);
        seen.add(path.basename(href));
      }
    }
  }
  const unused = fs.readdirSync(path.join(ROOT, 'assets/kip')).filter((name) => !seen.has(name));
  assert.deepEqual(unused, []);
});

test('every picture of the pixel room is bundled and used, and every place has its own', () => {
  const Art = require('../../src/renderer/kip/art');
  const source = fs.readFileSync(path.join(ROOT, 'src/renderer/kip/art.js'), 'utf8');
  const frames = (name, n) => Array.from({ length: n }, (_, i) => `${name}_${i}`);
  const things = [...source.slice(source.indexOf('const THINGS'), source.indexOf('const VIEWS')).matchAll(/'([a-z_]+)'(?:, (\d))?/g)].flatMap(([, name, n]) => (n ? frames(name, Number(n)) : [name]));
  const views = [...source.match(/const VIEWS = \[([^\]]+)\]/)[1].matchAll(/'([a-z]+)'/g)].map((m) => `view_${m[1]}`);
  const wanted = new Set([...things, ...views, ...Object.values(Art.ROOMS).flat()].map((n) => `${n}.png`));
  assert.deepEqual(fs.readdirSync(path.join(ROOT, 'assets/kip-pixel')).sort(), [...wanted].sort());
  assert.deepEqual(Object.keys(Art.ROOMS), Object.keys(require('../../src/renderer/kip/data').KIP_PLACES));
});

test('art is referenced from bundled paths only', () => {
  const source = readSourceGroup('renderer');
  assert.doesNotMatch(source, /(?:href|src)=["']https?:\/\/[^"']+\.(?:png|jpe?g|webp|svg)/i);
});
