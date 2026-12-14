'use strict';

const { signAsync } = require('@electron/osx-sign');
const { resolveMacIdentity } = require('./mac-identity');

module.exports = async function signMacApplication(options) {
  if (process.platform !== 'darwin') {
    throw new Error('macOS signing must run on macOS.');
  }
  if (!options || typeof options.app !== 'string') {
    throw new Error('electron-builder did not provide the macOS app path.');
  }

  await signAsync({
    ...options,
    identity: resolveMacIdentity(),
    identityValidation: false,
  });
};
