'use strict';

// Linux support: autostart entry, install hints and OS-aware text. Pure Node, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const osIntegration = require('../../src/services/osIntegration');
const { installHint, detectLinuxPackageManager, HINTS } = require('../../src/services/codeRunner/hints');

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-linux-'));
}

test('Linux autostart writes, reports and removes a freedesktop entry', () => {
  const home = tmp();
  try {
    const opts = { platform: 'linux', homedir: home, env: {}, execPath: '/opt/PolyKit/polykit', isPackaged: true, isSmokeMode: false };
    const entry = osIntegration.getLinuxAutostartPath(home, {});
    assert.equal(entry, path.join(home, '.config', 'autostart', 'polykit.desktop'));
    assert.equal(osIntegration.getAutostartState(true, opts).osOpenAtLogin, false);

    const on = osIntegration.applyAutostart(true, opts);
    assert.equal(on.method, 'linux-desktop-entry');
    const text = fs.readFileSync(entry, 'utf8');
    assert.match(text, /^Exec="\/opt\/PolyKit\/polykit"$/m);
    assert.match(text, /^Type=Application$/m);
    assert.equal(osIntegration.getAutostartState(true, opts).osOpenAtLogin, true);

    const off = osIntegration.applyAutostart(false, opts);
    assert.equal(off.osOpenAtLogin, false);
    assert.equal(fs.existsSync(entry), false);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('Linux autostart launches the AppImage file, not its temporary mount, and honours XDG_CONFIG_HOME', () => {
  const home = tmp();
  try {
    const xdg = path.join(home, 'xdg');
    const opts = {
      platform: 'linux', homedir: home, isPackaged: true, isSmokeMode: false,
      execPath: '/tmp/.mount_PolyKiXYZ/polykit',
      env: { APPIMAGE: '/home/me/Apps/My "Poly" $Kit.AppImage', XDG_CONFIG_HOME: xdg },
    };
    osIntegration.applyAutostart(true, opts);
    const text = fs.readFileSync(path.join(xdg, 'autostart', 'polykit.desktop'), 'utf8');
    assert.ok(text.includes('Exec="/home/me/Apps/My \\"Poly\\" \\$Kit.AppImage"'), text);
    assert.ok(!text.includes('.mount_'));
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('Linux install hints give each distro family its own copy-only command', () => {
  assert.equal(installHint('cpp', { platform: 'linux', packageManager: 'apt' }).installCommand, 'sudo apt install g++');
  assert.equal(installHint('cpp', { platform: 'linux', packageManager: 'dnf' }).installCommand, 'sudo dnf install gcc-c++');
  assert.equal(installHint('python3', { platform: 'linux', packageManager: 'pacman' }).installCommand, 'sudo pacman -S python');
  assert.equal(installHint('rust', { platform: 'linux', packageManager: 'apt' }).installCommand, 'sudo apt install rustc cargo');
  for (const id of Object.keys(HINTS)) {
    for (const packageManager of ['apt', 'dnf', 'pacman', '']) {
      const hint = installHint(id, { platform: 'linux', packageManager });
      assert.equal(hint.canAutoInstall, false, `${id} must never auto-install on Linux`);
      assert.equal(hint.installer, null);
      assert.doesNotMatch(`${hint.summary} ${hint.installCommand || ''}`, /winget|Homebrew|brew |xcode/i, id);
      if (hint.installCommand) assert.match(hint.installCommand, /^sudo (apt install|dnf install|pacman -S) [A-Za-z0-9._+@/ -]+$/);
    }
  }
  const swift = installHint('swift', { platform: 'linux', packageManager: 'apt' });
  assert.equal(swift.installCommand, null);
  assert.equal(swift.docsUrl, 'https://www.swift.org/install/linux/');
});

test('Linux package manager is read from /etc/os-release', () => {
  const at = (text) => detectLinuxPackageManager(() => text);
  assert.equal(at('NAME="Ubuntu"\nID=ubuntu\nID_LIKE=debian\n'), 'apt');
  assert.equal(at('ID=linuxmint\nID_LIKE="ubuntu debian"\n'), 'apt');
  assert.equal(at('ID=fedora\n'), 'dnf');
  assert.equal(at('ID=endeavouros\nID_LIKE=arch\n'), 'pacman');
  assert.equal(at('ID=nixos\n'), '');
  assert.equal(detectLinuxPackageManager(() => { throw new Error('missing'); }), '');
});

test('Windows and macOS hints are unchanged by the Linux branch', () => {
  assert.match(installHint('go', { platform: 'win32' }).installCommand, /^winget install --id GoLang\.Go/);
  assert.equal(installHint('go', { platform: 'darwin' }).installCommand, 'brew install go');
});

test('Linux toolchain search covers the usual install folders', () => {
  const { buildSearchPath } = require('../../src/services/codeRunner/toolchains');
  const dirs = buildSearchPath({ platform: 'linux', env: { HOME: '/home/me', PATH: '/bin' } });
  for (const d of ['/usr/local/go/bin', '/snap/bin', '/home/me/.cargo/bin', '/home/me/.local/bin']) assert.ok(String(dirs).split(':').includes(d), d);
});
