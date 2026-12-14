'use strict';

// Compiles src/main/native/macPanel.m into a universal macPanel.node with the Xcode Command Line Tools. It uses only
// Node-API, so the same file loads in Node and in any Electron. Does nothing on other systems.
//   node scripts/build-mac-native.js [--optional]   (--optional: warn instead of failing, used by `npm start`)
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const dir = path.resolve(__dirname, '..', 'src', 'main', 'native');
const source = path.join(dir, 'macPanel.m');
const output = path.join(dir, 'macPanel.node');

function build() {
  const headers = path.resolve(process.execPath, '..', '..', 'include', 'node');
  if (!fs.existsSync(path.join(headers, 'node_api.h'))) throw new Error(`node_api.h not found in ${headers}`);
  const result = spawnSync(
    'xcrun',
    ['clang', '-bundle', '-undefined', 'dynamic_lookup', '-fobjc-arc', '-O2', '-Wall', '-arch', 'arm64', '-arch', 'x86_64',
      '-mmacosx-version-min=11.0', `-I${headers}`, '-framework', 'AppKit', source, '-o', output],
    { stdio: 'inherit' }
  );
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('clang failed (install the tools with: xcode-select --install)');
}

if (process.platform === 'darwin') {
  const fresh = fs.existsSync(output) && fs.statSync(output).mtimeMs >= fs.statSync(source).mtimeMs;
  if (!fresh || !process.argv.includes('--optional')) {
    try {
      build();
    } catch (err) {
      if (!process.argv.includes('--optional')) throw err;
      console.warn(`[mac-native] not built, desktop Kip may activate PolyKit when clicked: ${err.message}`);
    }
  }
}
