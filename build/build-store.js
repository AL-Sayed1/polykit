'use strict';

// `npm run build:store`: the Microsoft Store package, dist/PolyKit-<version>-Windows-x64-Store.msix. It is not signed;
// Microsoft signs it once the Store accepts it, so it cannot be installed by double-clicking. The name and publisher the
// Store gave PolyKit are in build/store/identity.json. `--loose` stops at the unpacked folder, for trying it on a computer in Developer Mode:
// Add-AppxPackage -Register dist\store-package\AppxManifest.xml

const fs = require('node:fs');
const path = require('node:path');
const { pkg, APP_CORE_VERSION } = require('../src/services/appVersion');
const { RELEASE_ARTIFACTS } = require('../src/shared/projectMeta');
const { resolveTools, createStepRunner } = require('./win-installer/lib/tools');
const identity = require('./store/identity.json');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const STAGE = path.join(DIST, 'store-package');

const xml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const fileType = ({ ext, description }) => `        <uap:Extension Category="windows.fileTypeAssociation">
          <uap:FileTypeAssociation Name="${ext}">
            <uap:DisplayName>${xml(description)}</uap:DisplayName>
            <uap:Logo>assets\\${ext}.png</uap:Logo>
            <uap:SupportedFileTypes><uap:FileType>.${ext}</uap:FileType></uap:SupportedFileTypes>
          </uap:FileTypeAssociation>
        </uap:Extension>`;

/** The package's manifest. The Store keeps the fourth part of the version for itself, so it is always 0. */
function manifest(id = identity) {
  const values = {
    IDENTITY: id.name,
    PUBLISHER: id.publisher,
    PUBLISHER_NAME: id.publisherDisplayName,
    DISPLAY_NAME: id.displayName,
    VERSION: `${APP_CORE_VERSION}.0`,
    DESCRIPTION: pkg.description,
  };
  return fs.readFileSync(path.join(__dirname, 'store', 'AppxManifest.xml'), 'utf8')
    .replace('{{FILE_TYPES}}', () => pkg.build.fileAssociations.map(fileType).join('\n'))
    .replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => {
      if (!values[key]) throw new Error(`build/store/identity.json has no value for ${key}`);
      return xml(values[key]);
    });
}

/** makeappx and makepri: the Windows SDK's newest, or the ones electron-builder downloads. */
async function packagingTools(env = process.env) {
  const sdk = path.join(env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Windows Kits', '10', 'bin');
  const versions = fs.existsSync(sdk) ? fs.readdirSync(sdk).filter((n) => /^10\./.test(n)) : [];
  const newest = versions.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).reverse().map((v) => path.join(sdk, v, 'x64'));
  require('app-builder-lib'); // has to be loaded before its parts
  const { getSignVendorPath } = require('app-builder-lib/out/codeSign/windowsSignToolManager');
  const dir = newest.find((d) => fs.existsSync(path.join(d, 'makeappx.exe'))) || path.join(await getSignVendorPath(), 'windows-10', 'x64');
  return { makeappx: path.join(dir, 'makeappx.exe'), makepri: path.join(dir, 'makepri.exe') };
}

async function main() {
  if (process.platform !== 'win32') throw new Error('The Store package can only be built on Windows.');
  const runStep = createStepRunner(ROOT);
  const text = manifest();
  const { makeappx, makepri } = await packagingTools();

  runStep('Packaging win-unpacked via electron-builder', process.execPath, [resolveTools(ROOT).ebCli, '--win', '--dir', '--publish', 'never']);
  fs.rmSync(STAGE, { recursive: true, force: true });
  fs.mkdirSync(STAGE, { recursive: true });
  fs.cpSync(path.join(DIST, 'win-unpacked'), path.join(STAGE, 'app'), { recursive: true });
  fs.cpSync(path.join(__dirname, 'store', 'assets'), path.join(STAGE, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(STAGE, 'AppxManifest.xml'), text);

  // resources.pri tells Windows which size of each picture to use. Only the pictures and the manifest are indexed.
  const config = path.join(DIST, 'store-priconfig.xml');
  runStep('Writing the picture index settings', makepri, ['createconfig', '/cf', config, '/dq', 'en-US', '/pv', '10.0.0', '/o']);
  // Without this, makepri splits the sizes into files that only a bundle can use.
  fs.writeFileSync(config, fs.readFileSync(config, 'utf8').replace(/<packaging>[\s\S]*?<\/packaging>/, ''));
  const pictures = path.join(DIST, 'store-pictures');
  fs.rmSync(pictures, { recursive: true, force: true });
  fs.cpSync(path.join(STAGE, 'assets'), path.join(pictures, 'assets'), { recursive: true });
  runStep('Indexing the pictures', makepri, ['new', '/pr', pictures, '/cf', config, '/mn', path.join(STAGE, 'AppxManifest.xml'), '/of', path.join(STAGE, 'resources.pri'), '/o']);
  fs.rmSync(pictures, { recursive: true, force: true });
  fs.rmSync(config, { force: true });
  if (process.argv.includes('--loose')) return;

  const out = path.join(DIST, RELEASE_ARTIFACTS.windowsStore(pkg.version));
  runStep('Packing the MSIX', makeappx, ['pack', '/d', STAGE, '/p', out, '/o']);
  fs.rmSync(STAGE, { recursive: true, force: true });
  console.log(`\n[build-store] Ready: ${out} (${(fs.statSync(out).size / 1048576).toFixed(1)} MB). Upload it in Partner Center.\n`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}

module.exports = { manifest };
