'use strict';

// `npm run build:win`: the order of the steps. The details live in win-installer/lib/.

const fs = require('node:fs');
const path = require('node:path');
const { windowsSetupName, WINDOWS_LEFTOVERS } = require('./artifactNames');
const { pkg, APP_VERSION } = require('../src/services/appVersion');
const { loadHints } = require('./win-installer/lib/hints');
const { resolveTools, requireTools, createStepRunner } = require('./win-installer/lib/tools');
const { computeDirSizeBytes, compressArgs, assembleInstaller } = require('./win-installer/lib/payload');
const { toAssemblyVersion, prepareSources, cscArgs } = require('./win-installer/lib/stub');
const { thumbnailDllName, thumbnailCscArgs } = require('./win-installer/lib/thumbs');

const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const UNPACKED_DIR = path.join(DIST_DIR, 'win-unpacked');
const TMP_DIR = path.join(DIST_DIR, '.tmp-installer');

function removeOldInstallers() {
  for (const entry of fs.readdirSync(DIST_DIR)) {
    if (WINDOWS_LEFTOVERS.some((pattern) => pattern.test(entry))) {
      fs.rmSync(path.join(DIST_DIR, entry), { force: true });
    }
  }
}

function main() {
  if (process.platform !== 'win32') {
    throw new Error('Windows custom installer build must run on Windows.');
  }

  const version = APP_VERSION;
  const productName = String((pkg.build && pkg.build.productName) || 'PolyKit').trim();
  const tools = resolveTools(ROOT_DIR);
  const runStep = createStepRunner(ROOT_DIR);
  requireTools(tools);
  const hints = loadHints(); // before the slow steps, so a bad text fails at once

  // 1. Build unpacked Windows application with electron-builder
  // Task Manager and Windows' list of startup apps show the program's description and company as its name and publisher.
  runStep('Packaging win-unpacked via electron-builder', process.execPath, [tools.ebCli, '--win', '--dir', '-c.extraMetadata.description=PolyKit', '-c.extraMetadata.author.name=PolyKit Community']);

  if (!fs.existsSync(path.join(UNPACKED_DIR, `${productName}.exe`))) {
    throw new Error(`Expected ${productName}.exe missing inside ${UNPACKED_DIR}`);
  }

  // The .pkaddon thumbnail handler ships beside the file-type icons; the installer registers it (FileTypes.cs).
  const thumbDir = path.join(UNPACKED_DIR, 'resources', 'filetypes');
  fs.mkdirSync(thumbDir, { recursive: true });
  runStep('Compiling the .pkaddon thumbnail handler', tools.cscExe, thumbnailCscArgs({ ...tools, outPath: path.join(thumbDir, thumbnailDllName(version)) }));

  const installSizeMb = String(Math.max(1, Math.round(computeDirSizeBytes(UNPACKED_DIR) / (1024 * 1024))));
  console.log(`\n[build-win] Calculated unpacked install size: ~${installSizeMb} MB (${version}, WinVer ${toAssemblyVersion(version)})`);

  // Clean previous installers or temporary build state
  fs.rmSync(TMP_DIR, { recursive: true, force: true });
  fs.mkdirSync(TMP_DIR, { recursive: true });
  removeOldInstallers();

  // 2. Compress dist/win-unpacked into a single fast 7z payload
  const archivePath = path.join(TMP_DIR, 'app.7z');
  runStep('Compressing win-unpacked into 7z payload', tools.sevenZa, compressArgs(UNPACKED_DIR, archivePath));

  // 3. Compile the installer window from win-installer/src
  const stubPath = path.join(TMP_DIR, 'PolyKitInstallerStub.exe');
  runStep('Compiling custom frameless WPF installer stub', tools.cscExe, cscArgs({
    ...tools,
    ...prepareSources(TMP_DIR, { version, installSizeMb }, hints),
    outPath: stubPath,
    iconIco: path.join(ROOT_DIR, 'assets', 'icon.ico'),
    iconPng: path.join(ROOT_DIR, 'assets', 'icon.png'),
  }));

  // 4. Assemble single self-extracting installer binary in dist/
  const finalExePath = path.join(DIST_DIR, windowsSetupName(version));
  console.log(`\n[build-win] Assembling ${path.basename(finalExePath)}...`);
  assembleInstaller({ stubPath, archivePath, outPath: finalExePath });

  fs.rmSync(TMP_DIR, { recursive: true, force: true });

  const finalSizeMb = (fs.statSync(finalExePath).size / (1024 * 1024)).toFixed(2);
  console.log(`\n[build-win] Ready: ${finalExePath} (${finalSizeMb} MB compressed · ~${installSizeMb} MB installed)\n`);
}

main();
