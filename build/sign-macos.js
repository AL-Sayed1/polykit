'use strict';

const path = require('node:path');
const { signAsync } = require('@electron/osx-sign');
const { resolveMacIdentity } = require('./mac-identity');

module.exports = async function signMacApplication(options) {
  if (process.platform !== 'darwin') {
    throw new Error('macOS signing must run on macOS.');
  }
  if (!options || typeof options.app !== 'string') {
    throw new Error('electron-builder did not provide the macOS app path.');
  }

  // The Quick Look extension runs sandboxed; everything else keeps what electron-builder chose.
  const forFile = options.optionsForFile;
  const thumbnail = path.join(__dirname, 'mac-thumbnail', 'thumbnail.entitlements');

  await signAsync({
    ...options,
    optionsForFile: (file) => ({
      ...(forFile ? forFile(file) : {}),
      ...(file.endsWith('PolyKitThumbnail.appex') || file.includes('PolyKitThumbnail.appex/') ? { entitlements: thumbnail } : {}),
    }),
    identity: resolveMacIdentity(),
    identityValidation: false,
  });
};
