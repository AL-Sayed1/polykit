'use strict';

const { spawnSync } = require('node:child_process');

// A stable certificate keeps the app's Keychain access across updates; ad-hoc is the fallback.
const IDENTITY_NAME = 'PolyKit Self-Signed';

function resolveMacIdentity(listIdentities = () => spawnSync(
  'security', ['find-identity', '-p', 'codesigning'], { encoding: 'utf8' },
).stdout || '') {
  return listIdentities().includes(`"${IDENTITY_NAME}"`) ? IDENTITY_NAME : '-';
}

module.exports = { IDENTITY_NAME, resolveMacIdentity };
