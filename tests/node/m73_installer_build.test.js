'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BUILD = path.resolve(__dirname, '..', '..', 'build', 'win-installer');
const { validateHints, loadHints, toCSharp } = require('../../build/win-installer/lib/hints');
const { toAssemblyVersion, fillPlaceholders } = require('../../build/win-installer/lib/stub');
const { buildTrailer } = require('../../build/win-installer/lib/payload');

test('the shipped installer hints are valid', () => {
  const hints = loadHints();
  assert.equal(hints.featureCards.length, 3);
  assert.ok(hints.tips.length >= 6);
});

test('a broken hints file is rejected with the path and the expected shape', () => {
  const broken = (change) => {
    const hints = structuredClone(loadHints());
    change(hints);
    return () => validateHints(hints);
  };
  const cases = [
    [(h) => delete h.tips[1].body, /tips\[1\]\.body: missing text/],
    [(h) => h.featureCards.push(h.featureCards[0]), /featureCards: expected 3 entries/],
    [(h) => { h.featureCards[0].accent = 'pink'; }, /featureCards\[0\]\.accent/],
    [(h) => { h.tips[0].body = 'Press Cmd+K'; }, /tips\[0\]\.body: contains macOS wording/],
    [(h) => { h.readyTip = 'Ctrl/⌘ K'; }, /readyTip: contains/],
    [(h) => { h.tips[0].title = '21-TOOL BRIDGE'; }, /tool count/],
    [(h) => { h.tips[0].body = 'x'.repeat(500); }, /the limit is/],
  ];
  for (const [change, expected] of cases) {
    assert.throws(broken(change), expected);
    assert.throws(broken(change), /Expected \{ version: 1/);
  }
});

test('hint texts become C# verbatim strings', () => {
  const hints = structuredClone(loadHints());
  hints.tips[0].body = 'Say "hi"\\o/';
  assert.ok(toCSharp(hints).includes('@"Say ""hi""\\o/"'));
});

test('the installer window takes its texts from the generated hints', () => {
  const sources = fs.readdirSync(path.join(BUILD, 'src')).map((name) => fs.readFileSync(path.join(BUILD, 'src', name), 'utf8')).join('\n');
  assert.equal(sources.includes('TIPS = new string'), false);
  for (const used of ['InstallerHints.FeatureCards', 'InstallerHints.Tips', 'InstallerHints.ReadyTip']) {
    assert.ok(sources.includes(used), used);
  }
});

test('version placeholders and payload trailer', () => {
  assert.equal(toAssemblyVersion('2.1.1'), '2.1.1.0');
  assert.equal(toAssemblyVersion('2.0.2-kip.7'), '2.0.2.0');
  assert.equal(toAssemblyVersion('nonsense'), '0.0.0.0');
  assert.equal(fillPlaceholders('__POLYKIT_VERSION__ __POLYKIT_INSTALL_SIZE_MB__', { version: '2.1.1', installSizeMb: '314' }), '2.1.1 314');
  const trailer = buildTrailer(5000);
  assert.equal(trailer.length, 16);
  assert.equal(trailer.readBigUInt64LE(0), 5000n);
  assert.equal(trailer.toString('ascii', 8), 'PKIT7Z01');
});

test('every release file name says which system it is for', () => {
  const { windowsSetupName, WINDOWS_LEFTOVERS } = require('../../build/artifactNames');
  const pkg = require('../../package.json');
  assert.equal(windowsSetupName('2.1.1'), 'PolyKit-2.1.1-Windows-x64-Setup.exe');
  assert.equal(pkg.build.mac.artifactName, '${productName}-${version}-macOS-${arch}.${ext}');
  assert.equal(pkg.build.linux.artifactName, '${productName}-${version}-Linux-${arch}.${ext}');
  for (const old of ['PolyKit Setup 2.1.1.exe', windowsSetupName('2.1.1')]) {
    assert.ok(WINDOWS_LEFTOVERS.some((pattern) => pattern.test(old)), old);
  }
});

// The install over a thumbnail DLL that Explorer still has loaded ("Cannot delete output file : Access is denied").
test('the installer moves a loaded thumbnail DLL out of the way', { skip: process.platform !== 'win32' }, () => {
  const { execFileSync } = require('node:child_process');
  const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'pk-locked-'));
  const csc = path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
  const installDir = path.join(tmp, 'PolyKit');
  const dir = path.join(installDir, 'resources', 'filetypes');
  fs.mkdirSync(dir, { recursive: true });
  const dll = path.join(dir, 'PkaddonThumbnail-9.9.9.dll');
  fs.writeFileSync(path.join(tmp, 'thumb.cs'), 'public class Thumb { }');
  fs.writeFileSync(path.join(tmp, 'main.cs'), `
using System;
using System.IO;
class Probe {
  static int Main(string[] args) {
    System.Reflection.Assembly.LoadFrom(args[1]); // locks it, as Explorer's thumbnail host does
    try { File.Delete(args[1]); return 2; } catch (UnauthorizedAccessException) { }
    PolyKitInstaller.LockedFiles.MoveAside(args[0]);
    if (File.Exists(args[1])) return 3;
    File.WriteAllText(args[1], "new copy");
    return 0;
  }
}`);
  execFileSync(csc, ['/nologo', '/target:library', `/out:${dll}`, path.join(tmp, 'thumb.cs')]);
  const probe = path.join(tmp, 'probe.exe');
  execFileSync(csc, ['/nologo', `/out:${probe}`, path.join(BUILD, 'src', 'LockedFiles.cs'), path.join(tmp, 'main.cs')]);
  execFileSync(probe, [installDir, dll], { env: { ...process.env, TEMP: tmp, TMP: tmp } });
  assert.equal(fs.readFileSync(dll, 'utf8'), 'new copy');
  fs.rmSync(tmp, { recursive: true, force: true });
});
