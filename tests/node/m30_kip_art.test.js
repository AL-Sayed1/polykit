'use strict';
// Stage K7: the painted Kip / arcade art exists, fits its budget, carries no metadata and stays offline.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { readSourceGroup } = require('../shared/sourceTree');

const ROOT = path.join(__dirname, '..', '..');
const ART_DIRS = ['assets/kip', 'assets/kip-pet', 'assets/arcade/kip', 'assets/arcade/runner', 'assets/arcade/shuffle', 'assets/arcade/lofi', 'assets/arcade/signal'];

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

test('arcade sprite sheets exist and divide evenly into their declared cells', () => {
  const { ARCADE_ART } = require('../../src/renderer/arcade/art');
  for (const [key, spec] of Object.entries(ARCADE_ART)) {
    const png = readPng(spec.src.replace('../../', ''));
    const cellW = png.width / spec.cols;
    const cellH = png.height / spec.rows;
    assert.ok(Number.isInteger(cellW) && Number.isInteger(cellH), `${key} cells are whole pixels`);
    assert.ok(Math.abs(cellW / cellH - spec.w / spec.h) < 0.01, `${key} cell aspect`);
    assert.ok(cellW >= spec.w * 2, `${key} is at least 2x`);
  }
});

test('every desk scene image resolves to a bundled file', () => {
  const companion = require('../../src/renderer/deskCompanion');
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
  assert.deepEqual(unused, ['unlock_icons.png'], 'only the Customize Kip sheet is used outside the scene');
});

test('every level unlock has its own thumbnail in the Customize Kip sheet', () => {
  const companion = require('../../src/renderer/deskCompanion');
  const source = fs.readFileSync(path.join(ROOT, 'src/renderer/features/today/kipCustomize.js'), 'utf8');
  const list = source.match(/KIP_UNLOCK_ICON_ORDER = \[([^\]]+)\]/)[1];
  const order = [...list.matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]);
  assert.deepEqual([...order].sort(), companion.LEVEL_UNLOCKS.map((u) => u.id).sort());
  const png = readPng('assets/kip/unlock_icons.png');
  assert.equal(png.height / (png.width / 5), Math.ceil(order.length / 5));
});

test('art is referenced from bundled paths only', () => {
  const source = readSourceGroup('arcade') + readSourceGroup('renderer');
  assert.doesNotMatch(source, /(?:href|src)=["']https?:\/\/[^"']+\.(?:png|jpe?g|webp|svg)/i);
});
