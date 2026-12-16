'use strict';

// Linux support: autostart entry, install hints and OS-aware text. Pure Node, no network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const osIntegration = require('../../src/services/osIntegration');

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

