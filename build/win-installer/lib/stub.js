'use strict';

// Copies the installer sources into a temp folder, fills in the placeholders and
// builds the csc.exe command line that compiles them into the stub.

const fs = require('node:fs');
const path = require('node:path');
const { toCSharp } = require('./hints');

const SOURCE_DIR = path.join(__dirname, '..', 'src');
const MANIFEST_PATH = path.join(__dirname, '..', 'app.manifest');
const XAML_NAME = 'InstallerWindow.xaml';

function toAssemblyVersion(rawVersion) {
  const core = String(rawVersion || '2.0.0').split('-')[0].split('+')[0];
  const parts = core
    .split('.')
    .map((p) => Number.parseInt(p, 10))
    .map((n) => (Number.isFinite(n) && n >= 0 && n <= 65534 ? n : 0));
  while (parts.length < 4) parts.push(0);
  return parts.slice(0, 4).join('.');
}

function fillPlaceholders(text, { version, installSizeMb }) {
  return text
    .replace(/__POLYKIT_VERSION__/g, version)
    .replace(/__POLYKIT_ASM_VERSION__/g, toAssemblyVersion(version))
    .replace(/__POLYKIT_INSTALL_SIZE_MB__/g, installSizeMb);
}

function prepareSources(outDir, values, hints) {
  const copy = (from, name) => {
    const target = path.join(outDir, name);
    fs.writeFileSync(target, fillPlaceholders(fs.readFileSync(from, 'utf8'), values), 'utf8');
    return target;
  };
  const sources = fs
    .readdirSync(SOURCE_DIR)
    .filter((name) => name.endsWith('.cs'))
    .sort()
    .map((name) => copy(path.join(SOURCE_DIR, name), name));
  const hintsPath = path.join(outDir, 'InstallerHints.g.cs');
  fs.writeFileSync(hintsPath, toCSharp(hints), 'utf8');
  sources.push(hintsPath);
  return {
    sources,
    xamlPath: copy(path.join(SOURCE_DIR, XAML_NAME), XAML_NAME),
    manifestPath: copy(MANIFEST_PATH, 'app.manifest'),
  };
}

function cscArgs({ outPath, iconIco, iconPng, sevenZa, fxDir, wpfDir, sources, xamlPath, manifestPath }) {
  const reference = (dir, name) => `/reference:${path.join(dir, `${name}.dll`)}`;
  return [
    '/nologo',
    '/target:winexe',
    '/platform:x64',
    '/optimize+',
    `/out:${outPath}`,
    `/win32icon:${iconIco}`,
    `/win32manifest:${manifestPath}`,
    `/resource:${iconPng},polykit.icon.png`,
    `/resource:${sevenZa},polykit.7za.exe`,
    `/resource:${xamlPath},polykit.window.xaml`,
    ...['System', 'System.Core', 'System.Drawing', 'System.Windows.Forms', 'System.Xaml'].map((n) => reference(fxDir, n)),
    ...['WindowsBase', 'PresentationCore', 'PresentationFramework'].map((n) => reference(wpfDir, n)),
    ...sources,
  ];
}

module.exports = { SOURCE_DIR, toAssemblyVersion, fillPlaceholders, prepareSources, cscArgs };
