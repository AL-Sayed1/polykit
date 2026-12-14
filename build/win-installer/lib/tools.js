'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

/** Where the build tools live. Nothing is checked or run until requireTools(). */
function resolveTools(rootDir, env = process.env) {
  const fxDir = path.join(env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319');
  return {
    ebCli: path.join(rootDir, 'node_modules', 'electron-builder', 'cli.js'),
    sevenZa: path.join(rootDir, 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe'),
    cscExe: path.join(fxDir, 'csc.exe'),
    fxDir,
    wpfDir: path.join(fxDir, 'WPF'),
  };
}

function requireTools(tools) {
  for (const required of [tools.ebCli, tools.sevenZa, tools.cscExe]) {
    if (!fs.existsSync(required)) {
      throw new Error(`Required build tool not found: ${required}`);
    }
  }
}

function createStepRunner(rootDir) {
  return function runStep(label, command, args) {
    console.log(`\n[build-win] ${label}...`);
    const cleanEnv = { ...process.env };
    delete cleanEnv.ELECTRON_RUN_AS_NODE;
    execFileSync(command, args, { cwd: rootDir, env: cleanEnv, stdio: 'inherit' });
  };
}

module.exports = { resolveTools, requireTools, createStepRunner };
