'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { signAsync } = require('@electron/osx-sign');
const { resolveMacIdentity } = require('./mac-identity');

module.exports = async function signMacApplication(options) {
  if (process.platform !== 'darwin') {
    throw new Error('macOS signing must run on macOS.');
  }
  if (!options || typeof options.app !== 'string') {
    throw new Error('electron-builder did not provide the macOS app path.');
  }

  const identity = resolveMacIdentity();
  signThumbnail(options, identity);

  await signAsync({
    ...options,
    // The extension is already signed, with its own entitlements.
    ignore: [...[options.ignore || []].flat(), (file) => file.includes('PolyKitThumbnail.appex')],
    identity,
    identityValidation: false,
  });
};

// @electron/osx-sign signs .app and .framework folders as bundles, not .appex ones, so the Quick Look extension is
// signed (sandboxed) before the app around it. If that fails the app ships without it and Finder shows the type's icon.
function signThumbnail(options, identity) {
  const appex = path.join(options.app, 'Contents', 'PlugIns', 'PolyKitThumbnail.appex');
  if (!fs.existsSync(appex)) return;
  const entitlements = path.join(__dirname, 'mac-thumbnail', 'thumbnail.entitlements');
  const keychain = options.keychain ? ['--keychain', options.keychain] : [];
  const result = spawnSync('codesign', ['--sign', identity, '--force', '--options', 'runtime', '--entitlements', entitlements, ...keychain, appex], { stdio: 'inherit' });
  if (result.status !== 0) {
    fs.rmSync(appex, { recursive: true, force: true });
    console.log('::warning::The Quick Look thumbnail extension could not be signed and was left out.');
  }
}
