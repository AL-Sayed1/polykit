'use strict';

// electron-builder's afterPack step: puts background.m into the packed Mac app, before it is signed. PolyKit then loads
// it in place of Electron's framework, which it passes on.
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { LIBRARY } = require('../../src/main/background');

const ELECTRON = '@rpath/Electron Framework.framework/Electron Framework';
const ARCH = { 1: 'x86_64', 3: 'arm64' }; // electron-builder's Arch

module.exports = async function installBackgroundLibrary({ electronPlatformName, appOutDir, packager, arch }) {
  if (electronPlatformName !== 'darwin') return;
  if (!ARCH[arch]) throw new Error(`The background library is not made for arch ${arch}.`);
  const run = (...args) => execFileSync('xcrun', args, { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
  const contents = path.join(appOutDir, `${packager.appInfo.productFilename}.app`, 'Contents');
  const frameworks = path.join(contents, 'Frameworks');
  const program = path.join(contents, 'MacOS', packager.appInfo.productFilename);
  run('clang', '-dynamiclib', '-O2', '-Wall', '-arch', ARCH[arch], `-mmacosx-version-min=${packager.platformSpecificBuildOptions.minimumSystemVersion}`,
    '-framework', 'Foundation', '-install_name', `@rpath/${LIBRARY}`,
    `-Wl,-reexport_library,${path.join(frameworks, 'Electron Framework.framework', 'Electron Framework')}`,
    path.join(__dirname, 'background.m'), '-o', path.join(frameworks, LIBRARY));
  run('install_name_tool', '-change', ELECTRON, `@rpath/${LIBRARY}`, program);
  const linked = run('otool', '-L', program);
  if (!linked.includes(LIBRARY) || linked.includes(ELECTRON)) throw new Error(`PolyKit does not load ${LIBRARY}:\n${linked}`);
};
