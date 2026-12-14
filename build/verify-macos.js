'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync, spawnSync } = require('node:child_process');
const { resolveMacIdentity } = require('./mac-identity');

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8' });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    throw new Error(`${command} failed:\n${result.stdout || ''}${result.stderr || ''}`);
  }
  return `${result.stdout || ''}${result.stderr || ''}`;
}

function verifyAppSignature(appPath) {
  run('codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath]);
  const details = run('codesign', ['--display', '--verbose=4', appPath]);
  const identity = resolveMacIdentity();
  const matches = identity === '-'
    ? /Signature=adhoc/i.test(details)
    : details.includes(`Authority=${identity}`);
  if (!matches) {
    throw new Error(`Expected a "${identity}" signature on ${appPath}.`);
  }
}

function findApps(directory) {
  const apps = [];
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const fullPath = path.join(directory, entry.name);
    if (!entry.isDirectory()) {
      continue;
    }
    if (entry.name.endsWith('.app')) {
      apps.push(fullPath);
    } else {
      apps.push(...findApps(fullPath));
    }
  }
  return apps;
}

function symlinkMap(appPath) {
  const links = new Map();
  function visit(directory) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      const relativePath = path.relative(appPath, fullPath);
      if (entry.isSymbolicLink()) {
        links.set(relativePath, fs.readlinkSync(fullPath));
      } else if (entry.isDirectory()) {
        visit(fullPath);
      }
    }
  }
  visit(appPath);
  return links;
}

function compareSymlinks(sourceApp, zippedApp) {
  const sourceLinks = symlinkMap(sourceApp);
  const zippedLinks = symlinkMap(zippedApp);
  if (sourceLinks.size === 0) {
    throw new Error(`No framework symlinks found in ${sourceApp}.`);
  }
  if (sourceLinks.size !== zippedLinks.size) {
    throw new Error(`ZIP did not preserve all app symlinks: ${sourceApp}`);
  }
  for (const [relativePath, target] of sourceLinks) {
    if (zippedLinks.get(relativePath) !== target) {
      throw new Error(`ZIP changed or omitted symlink ${relativePath}: ${sourceApp}`);
    }
  }
}

function verifyDistribution() {
  if (process.platform !== 'darwin') {
    throw new Error('macOS artifact verification must run on macOS.');
  }

  const root = path.resolve(__dirname, '..');
  const dist = path.join(root, 'dist');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const productName = pkg.build.productName;
  const appBundles = findApps(dist);
  const zipPrefix = `${productName}-${pkg.version}-`;
  const zipFiles = fs.readdirSync(dist)
    .filter((name) => name.startsWith(zipPrefix) && name.endsWith('.zip'))
    .map((name) => path.join(dist, name));

  if (appBundles.length === 0) {
    throw new Error(`No packaged .app bundle found in ${dist}.`);
  }
  if (zipFiles.length === 0) {
    throw new Error(`No ${productName} ${pkg.version} ZIP artifact found in ${dist}.`);
  }

  for (const appPath of appBundles) {
    verifyAppSignature(appPath);
    console.log(`[macos] Verified signature: ${appPath}`);
  }

  for (const zipPath of zipFiles) {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-macos-zip-'));
    try {
      execFileSync('ditto', ['-x', '-k', zipPath, tempDir], { stdio: 'inherit' });
      const zippedApps = findApps(tempDir);
      if (zippedApps.length === 0) {
        throw new Error(`No .app bundle found inside ${zipPath}.`);
      }
      for (const zippedApp of zippedApps) {
        const sourceApp = appBundles.find((candidate) => path.basename(candidate) === path.basename(zippedApp));
        if (!sourceApp) {
          throw new Error(`No source app bundle matches ${zippedApp}.`);
        }
        verifyAppSignature(zippedApp);
        compareSymlinks(sourceApp, zippedApp);
        console.log(`[macos] Verified ZIP signature and framework symlinks: ${zipPath}`);
      }
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  }
}

async function afterSign(context) {
  if (context.electronPlatformName !== 'darwin') {
    return;
  }
  const appPath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`);
  verifyAppSignature(appPath);
  console.log(`[macos] Verified signature before artifact creation: ${appPath}`);
}

exports.verifyDistribution = verifyDistribution;
exports.verifyAppSignature = verifyAppSignature;
exports.afterSign = afterSign;
