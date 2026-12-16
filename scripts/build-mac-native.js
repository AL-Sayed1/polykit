'use strict';

// Compiles src/main/native/macPanel.m into a universal macPanel.node with the Xcode Command Line Tools. It uses only
// Node-API, so the same file loads in Node and in any Electron. Also builds the Quick Look extension that pictures
// .pkaddon files (build/mac-thumbnail), which electron-builder copies into the app's PlugIns. Does nothing on other systems.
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

const root = path.resolve(__dirname, '..');
const thumbDir = path.join(root, 'build', 'mac-thumbnail');
const appex = path.join(thumbDir, 'out', 'PolyKitThumbnail.appex');

function run(args) {
  const result = spawnSync('xcrun', args, { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${args[0]} failed (install the tools with: xcode-select --install)`);
}

function buildThumbnail() {
  const contents = path.join(appex, 'Contents');
  const binary = path.join(contents, 'MacOS', 'PolyKitThumbnail');
  fs.rmSync(appex, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(binary), { recursive: true });
  fs.mkdirSync(path.join(contents, 'Resources'), { recursive: true });
  const slices = ['arm64', 'x86_64'].map((arch) => {
    const out = `${binary}-${arch}`;
    run(['swiftc', '-target', `${arch}-apple-macos11.0`, '-O', '-parse-as-library', '-application-extension',
      '-module-name', 'PolyKitThumbnail', '-framework', 'AppKit', '-framework', 'QuickLookThumbnailing',
      '-Xlinker', '-e', '-Xlinker', '_NSExtensionMain', path.join(thumbDir, 'ThumbnailProvider.swift'), '-o', out]);
    return out;
  });
  run(['lipo', '-create', ...slices, '-output', binary]);
  for (const slice of slices) fs.rmSync(slice);
  const { version } = require('../package.json');
  fs.writeFileSync(path.join(contents, 'Info.plist'), fs.readFileSync(path.join(thumbDir, 'Info.plist'), 'utf8').replace(/__VERSION__/g, version));
  for (const name of ['pkaddon-frame.png', 'pkaddon-frame.json']) fs.copyFileSync(path.join(root, 'assets', 'filetypes', name), path.join(contents, 'Resources', name));
}

// The pictures on .pkaddon files are an extra: without the extension Finder shows the type's icon, so a failure here
// never stops a release. CI shows it as a warning.
if (process.platform === 'darwin' && !process.argv.includes('--optional')) {
  try {
    buildThumbnail();
  } catch (err) {
    fs.rmSync(appex, { recursive: true, force: true });
    console.log(`::warning::The Quick Look thumbnail extension was not built: ${err.message}`);
  }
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
