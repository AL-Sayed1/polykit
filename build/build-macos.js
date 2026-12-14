'use strict';

const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { verifyDistribution } = require('./verify-macos');

if (process.platform !== 'darwin') {
  throw new Error('The macOS distribution build must run on macOS.');
}

const root = path.resolve(__dirname, '..');
const electronBuilderCli = path.join(root, 'node_modules', 'electron-builder', 'cli.js');
const args = [electronBuilderCli, '--mac', ...process.argv.slice(2)];
const result = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });

if (result.error) {
  throw result.error;
}
if (result.status !== 0) {
  process.exit(result.status || 1);
}

verifyDistribution();
