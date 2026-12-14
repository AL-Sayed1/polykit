'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { IDENTITY_NAME, resolveMacIdentity } = require('../../build/mac-identity');

test('macOS builds use the stable certificate when the keychain has it', () => {
  const listing = `  1) ABC123 "${IDENTITY_NAME}" (CSSMERR_TP_NOT_TRUSTED)`;
  assert.equal(resolveMacIdentity(() => listing), IDENTITY_NAME);
});

test('macOS builds fall back to ad-hoc signing without it', () => {
  assert.equal(resolveMacIdentity(() => '0 identities found'), '-');
});

test('the one-time setup script creates the identity the build looks for', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const script = fs.readFileSync(path.join(__dirname, '../../scripts/mac-signing-setup.sh'), 'utf8');
  assert.match(script, new RegExp(`^NAME="${IDENTITY_NAME}"`, 'm'));
  assert.match(script, /extendedKeyUsage = critical, codeSigning/);
  assert.match(script, /add-trusted-cert -r trustRoot -p codeSign/);
});
