'use strict';

// macOS desktop Kip: his panel windows never activate PolyKit and stay put across Spaces (main/macPanel.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { createMacPanel } = require('../../src/main/macPanel');

const ROOT = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const win = { getNativeWindowHandle: () => Buffer.alloc(8) };

test('adopt() hands the window to the native module on macOS only', () => {
  const calls = [];
  const load = () => ({ adopt: (handle, stationary) => calls.push([handle.length, stationary]) > 0 });
  assert.equal(createMacPanel({ platform: 'darwin', load }).adopt(win, { stationary: true }), true);
  assert.equal(createMacPanel({ platform: 'darwin', load }).adopt(win), true);
  for (const platform of ['win32', 'linux']) {
    assert.equal(createMacPanel({ platform, load: () => assert.fail('loaded off macOS') }).adopt(win), false);
  }
  assert.deepEqual(calls, [[8, true], [8, false]]);
});

test('a missing native module is reported once and never stops the window', () => {
  const warnings = [];
  let loads = 0;
  const panel = createMacPanel({
    platform: 'darwin',
    load: () => { loads += 1; throw new Error('missing'); },
    log: { warn: (...args) => warnings.push(args) },
  });
  assert.equal(panel.adopt(win), false);
  assert.equal(panel.adopt(win), false);
  assert.equal(loads, 1);
  assert.equal(warnings.length, 1);
});

test('every macOS panel window is adopted, and none is "transient" (which fades on a Space switch)', () => {
  for (const file of ['src/main/kipPet.js', 'src/main/kipPanel.js', 'src/main/colorPicker.js']) {
    assert.match(read(file), /macPanel\?\.adopt\(win/, file);
    assert.doesNotMatch(read(file), /hiddenInMissionControl:/, file);
  }
});

test('the native file is built for both Mac architectures and packaged outside the asar', () => {
  assert.match(read('scripts/build-mac-native.js'), /'-arch', 'arm64', '-arch', 'x86_64'/);
  assert.match(read('build/build-macos.js'), /build-mac-native\.js/);
  const pkg = JSON.parse(read('package.json'));
  assert.ok(pkg.build.asarUnpack.includes('src/main/native/**/*'));
  assert.match(read('src/main/native/macPanel.m'), /_setPreventsActivation:/);
});
