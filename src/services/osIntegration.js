const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const APP_ID = 'app.polykit.desktop';
const LAUNCH_AGENT_LABEL = 'app.polykit.desktop';

function getLaunchAgentPath(homedir = os.homedir()) {
  return path.join(String(homedir || os.homedir()), 'Library', 'LaunchAgents', `${LAUNCH_AGENT_LABEL}.plist`);
}

// Linux autostart is a freedesktop `.desktop` file; Electron's login-item API does nothing there.
function getLinuxAutostartPath(homedir = os.homedir(), env = process.env) {
  const xdg = env && typeof env.XDG_CONFIG_HOME === 'string' ? env.XDG_CONFIG_HOME.trim() : '';
  const base = xdg && path.isAbsolute(xdg) ? xdg : path.join(String(homedir || os.homedir()), '.config');
  return path.join(base, 'autostart', 'polykit.desktop');
}

function quoteDesktopArg(arg) {
  return `"${String(arg).replace(/[\\"`$]/g, '\\$&').replace(/%/g, '%%')}"`;
}

function buildLinuxDesktopEntry({ execPath, args = [] } = {}) {
  const exec = [execPath, ...(Array.isArray(args) ? args : [])].filter(Boolean).map(quoteDesktopArg).join(' ');
  return [
    '[Desktop Entry]',
    'Type=Application',
    'Name=PolyKit',
    'Comment=Study companion for students',
    `Exec=${exec}`,
    'Terminal=false',
    'X-GNOME-Autostart-enabled=true',
    '',
  ].join('\n');
}

function xmlEscape(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildLaunchAgentPlist({ label = LAUNCH_AGENT_LABEL, programArguments = [] } = {}) {
  const args = Array.isArray(programArguments) ? programArguments.filter(Boolean) : [];
  const argsXml = args.map((a) => `    <string>${xmlEscape(a)}</string>`).join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '  <key>Label</key>',
    `  <string>${xmlEscape(label)}</string>`,
    '  <key>ProgramArguments</key>',
    '  <array>',
    argsXml,
    '  </array>',
    '  <key>RunAtLoad</key>',
    '  <true/>',
    '  <key>KeepAlive</key>',
    '  <false/>',
    '  <key>LimitLoadToSessionType</key>',
    '  <string>Aqua</string>',
    '  <key>ProcessType</key>',
    '  <string>Interactive</string>',
    '</dict>',
    '</plist>',
    '',
  ].join('\n');
}

function resolveMacAppBundlePath(execPath = process.execPath) {
  const raw = String(execPath || '');
  const m = raw.match(/^(.*?\.app)\/Contents\/MacOS\//i);
  return m ? m[1] : '';
}

function resolveAutostartTarget({
  platform = process.platform,
  execPath = process.execPath,
  isPackaged = false,
  rootDir = process.cwd(),
  env = process.env,
} = {}) {
  if (platform === 'win32') {
    return {
      path: execPath,
      args: isPackaged ? ['--at-login'] : [rootDir, '--at-login'],
    };
  }
  if (platform === 'linux') {
    // An AppImage runs from a temporary mount; the file the user launched is in $APPIMAGE.
    const appImage = env && typeof env.APPIMAGE === 'string' ? env.APPIMAGE.trim() : '';
    return {
      path: appImage || execPath,
      args: isPackaged ? [] : [rootDir],
    };
  }
  if (platform === 'darwin') {
    const bundlePath = resolveMacAppBundlePath(execPath);
    if (bundlePath) {
      return {
        bundlePath,
        programArguments: ['/usr/bin/open', '-a', bundlePath, '--args', '--at-login'],
      };
    }
    return {
      bundlePath: '',
      programArguments: [execPath, rootDir, '--at-login'],
    };
  }
  return {
    path: execPath,
    args: isPackaged ? [] : [rootDir],
  };
}

function isDarwinLoginItemActive(cur) {
  if (!cur || typeof cur !== 'object') return false;
  if (cur.openAtLogin !== true) return false;
  const st = String(cur.status || '').toLowerCase();
  if (st === 'not-registered' || st === 'not-found' || st === 'requires-approval') {
    return false;
  }
  return true;
}

/** On Windows: whether the person switched PolyKit off in Task Manager or in Settings > Apps > Startup. */
function isOffInWindowsStartup(app, target) {
  const { launchItems = [] } = app?.getLoginItemSettings?.({ path: target.path, args: target.args }) || {};
  const own = launchItems.filter((item) => String(item.path).toLowerCase() === String(target.path).toLowerCase());
  return own.length > 0 && own.every((item) => item.enabled === false);
}

/** `atStart`: PolyKit only makes sure of it, so a switch the person turned off in Windows itself stays off. */
function applyAutostart(
  enabled,
  {
    atStart = false,
    app = null,
    platform = process.platform,
    execPath = process.execPath,
    isPackaged = false,
    rootDir = process.cwd(),
    homedir = os.homedir(),
    env = process.env,
    fsModule = fs,
    isSmokeMode = process.env.POLYKIT_SMOKE_MODE === '1',
    windowsStore = Boolean(process.windowsStore),
  } = {}
) {
  const want = Boolean(enabled);
  if (windowsStore) return { enabled: want, osOpenAtLogin: null, method: 'windows-settings' }; // only Windows can switch a Store app's start-up entry
  if (isSmokeMode) {
    return { enabled: want, osOpenAtLogin: want, method: 'smoke' };
  }

  const target = resolveAutostartTarget({ platform, execPath, isPackaged, rootDir, env });

  if (platform === 'win32') {
    let osOpenAtLogin = want;
    try {
      if (want && atStart && isOffInWindowsStartup(app, target)) return { enabled: want, osOpenAtLogin: false, method: 'win32-login-item' };
      if (app && typeof app.setLoginItemSettings === 'function') {
        app.setLoginItemSettings({
          openAtLogin: want,
          path: target.path,
          args: target.args,
        });
      }
      if (app && typeof app.getLoginItemSettings === 'function') {
        const cur = app.getLoginItemSettings({ path: target.path, args: target.args });
        if (cur && typeof cur.openAtLogin === 'boolean') {
          osOpenAtLogin = cur.openAtLogin;
        }
      }
    } catch {
      // ignore OS login-item error in restricted environments
    }
    return { enabled: want, osOpenAtLogin, method: 'win32-login-item' };
  }

  if (platform === 'darwin') {
    const plistPath = getLaunchAgentPath(homedir);
    let nativeRegistered = false;
    try {
      if (app && typeof app.setLoginItemSettings === 'function') {
        app.setLoginItemSettings({ openAtLogin: want });
      }
      if (app && typeof app.getLoginItemSettings === 'function') {
        const cur = app.getLoginItemSettings();
        nativeRegistered = isDarwinLoginItemActive(cur);
      }
    } catch {
      nativeRegistered = false;
    }

    if (want) {
      if (nativeRegistered) {
        try {
          if (fsModule.existsSync(plistPath)) {
            fsModule.rmSync(plistPath, { force: true });
          }
        } catch {
          // ignore plist cleanup error
        }
        return { enabled: true, osOpenAtLogin: true, method: 'darwin-login-item' };
      }

      try {
        const dir = path.dirname(plistPath);
        fsModule.mkdirSync(dir, { recursive: true });
        const plistXml = buildLaunchAgentPlist({
          label: LAUNCH_AGENT_LABEL,
          programArguments: target.programArguments,
        });
        fsModule.writeFileSync(plistPath, plistXml, { encoding: 'utf8', mode: 0o644 });
        return {
          enabled: true,
          osOpenAtLogin: true,
          method: 'darwin-launch-agent',
          plistPath,
        };
      } catch {
        return { enabled: true, osOpenAtLogin: false, method: 'none' };
      }
    }

    try {
      if (fsModule.existsSync(plistPath)) {
        fsModule.rmSync(plistPath, { force: true });
      }
    } catch {
      // ignore
    }
    return { enabled: false, osOpenAtLogin: false, method: 'darwin-disabled' };
  }

  if (platform === 'linux') {
    const entryPath = getLinuxAutostartPath(homedir, env);
    try {
      if (want) {
        fsModule.mkdirSync(path.dirname(entryPath), { recursive: true });
        fsModule.writeFileSync(entryPath, buildLinuxDesktopEntry({ execPath: target.path, args: target.args }), { encoding: 'utf8', mode: 0o644 });
        return { enabled: true, osOpenAtLogin: true, method: 'linux-desktop-entry', entryPath };
      }
      if (fsModule.existsSync(entryPath)) fsModule.rmSync(entryPath, { force: true });
      return { enabled: false, osOpenAtLogin: false, method: 'linux-disabled' };
    } catch {
      return { enabled: want, osOpenAtLogin: false, method: 'none' };
    }
  }

  try {
    if (app && typeof app.setLoginItemSettings === 'function') {
      app.setLoginItemSettings({ openAtLogin: want });
    }
  } catch {
    // ignore
  }
  return { enabled: want, osOpenAtLogin: want, method: 'login-item' };
}

function getAutostartState(
  storedEnabled,
  {
    app = null,
    platform = process.platform,
    execPath = process.execPath,
    isPackaged = false,
    rootDir = process.cwd(),
    homedir = os.homedir(),
    env = process.env,
    fsModule = fs,
    isSmokeMode = process.env.POLYKIT_SMOKE_MODE === '1',
    windowsStore = Boolean(process.windowsStore),
  } = {}
) {
  const enabled = Boolean(storedEnabled);
  if (windowsStore) return { enabled, osOpenAtLogin: null, method: 'windows-settings' };
  if (isSmokeMode) {
    return { enabled, osOpenAtLogin: enabled, method: 'smoke' };
  }

  const target = resolveAutostartTarget({ platform, execPath, isPackaged, rootDir, env });

  if (platform === 'win32') {
    let osOpenAtLogin = enabled;
    try {
      if (enabled && isOffInWindowsStartup(app, target)) return { enabled: false, osOpenAtLogin: false, method: 'none' };
      if (app && typeof app.getLoginItemSettings === 'function') {
        const cur = app.getLoginItemSettings({ path: target.path, args: target.args });
        if (cur && typeof cur.openAtLogin === 'boolean') {
          osOpenAtLogin = cur.openAtLogin;
        }
      }
    } catch {
      // fallback
    }
    return { enabled, osOpenAtLogin, method: osOpenAtLogin ? 'win32-login-item' : 'none' };
  }

  if (platform === 'darwin') {
    let nativeActive = false;
    try {
      if (app && typeof app.getLoginItemSettings === 'function') {
        const cur = app.getLoginItemSettings();
        nativeActive = isDarwinLoginItemActive(cur);
      }
    } catch {
      nativeActive = false;
    }

    const plistPath = getLaunchAgentPath(homedir);
    let plistActive = false;
    try {
      plistActive = fsModule.existsSync(plistPath);
    } catch {
      plistActive = false;
    }

    if (nativeActive) {
      return { enabled, osOpenAtLogin: true, method: 'darwin-login-item' };
    }
    if (plistActive) {
      return { enabled, osOpenAtLogin: true, method: 'darwin-launch-agent' };
    }
    return { enabled, osOpenAtLogin: false, method: 'none' };
  }

  if (platform === 'linux') {
    let active = false;
    try {
      active = fsModule.existsSync(getLinuxAutostartPath(homedir, env));
    } catch {
      active = false;
    }
    return { enabled, osOpenAtLogin: active, method: active ? 'linux-desktop-entry' : 'none' };
  }

  let osOpenAtLogin = enabled;
  try {
    if (app && typeof app.getLoginItemSettings === 'function') {
      const cur = app.getLoginItemSettings();
      if (cur && typeof cur.openAtLogin === 'boolean') osOpenAtLogin = cur.openAtLogin;
    }
  } catch {
    // ignore
  }
  return { enabled, osOpenAtLogin, method: osOpenAtLogin ? 'login-item' : 'none' };
}

function sendMacOsNotificationFallback({
  title,
  body,
  silent = false,
  execFileFn = null,
  timeoutMs = 3500,
} = {}) {
  const runner = typeof execFileFn === 'function' ? execFileFn : os.platform() === 'darwin' ? execFile : null;
  if (!runner) {
    return Promise.resolve({ ok: false, error: 'osascript unavailable on non-darwin host' });
  }
  const titleStr = String(title || 'PolyKit');
  const bodyStr = String(body || '');
  const script = [
    'on run argv',
    '  set t to item 1 of argv',
    '  set b to item 2 of argv',
    '  set s to item 3 of argv',
    '  if s is "1" then',
    '    display notification b with title t',
    '  else',
    '    display notification b with title t sound name "Glass"',
    '  end if',
    'end run',
  ].join('\n');

  return new Promise((resolve) => {
    try {
      runner(
        'osascript',
        ['-e', script, '--', titleStr, bodyStr, silent ? '1' : '0'],
        { timeout: timeoutMs },
        (err) => {
          if (err) {
            resolve({ ok: false, error: err.message || String(err) });
          } else {
            resolve({ ok: true });
          }
        }
      );
    } catch (err) {
      resolve({ ok: false, error: err?.message || String(err) });
    }
  });
}

function sendDesktopNotification({
  title,
  body,
  silent = false,
  icon = null,
  Notification = null,
  platform = process.platform,
  execFileFn = null,
  onClick = null,
  isSmokeMode = process.env.POLYKIT_SMOKE_MODE === '1',
  allowFallback = true,
  fallbackDelayMs = 1200,
  activeSet = null,
} = {}) {
  const titleStr = String(title || 'PolyKit');
  const bodyStr = String(body || '');
  const isDarwin = platform === 'darwin';
  const canUseFallback = isDarwin && !isSmokeMode && allowFallback;
  const supported = Boolean(
    Notification && (typeof Notification.isSupported !== 'function' || Notification.isSupported())
  );

  if (!supported) {
    if (canUseFallback) {
      const promise = sendMacOsNotificationFallback({
        title: titleStr,
        body: bodyStr,
        silent,
        execFileFn,
      }).then((res) => ({
        ok: Boolean(res?.ok),
        method: res?.ok ? 'darwin-osascript' : 'unsupported',
        error: res?.error,
      }));
      return { sent: true, method: 'darwin-osascript', promise };
    }
    return {
      sent: false,
      method: 'unsupported',
      promise: Promise.resolve({ ok: false, method: 'unsupported' }),
    };
  }

  const notifOpts = {
    title: titleStr,
    body: bodyStr,
    silent: Boolean(silent),
  };
  if (!isDarwin && icon) {
    notifOpts.icon = icon;
  }

  let n = null;
  try {
    n = new Notification(notifOpts);
  } catch (err) {
    if (canUseFallback) {
      const promise = sendMacOsNotificationFallback({
        title: titleStr,
        body: bodyStr,
        silent,
        execFileFn,
      }).then((res) => ({
        ok: Boolean(res?.ok),
        method: res?.ok ? 'darwin-osascript' : 'error',
        error: res?.error || err?.message,
      }));
      return { sent: true, method: 'darwin-osascript', promise };
    }
    return {
      sent: false,
      method: 'error',
      promise: Promise.resolve({ ok: false, method: 'error', error: err?.message }),
    };
  }

  if (activeSet && typeof activeSet.add === 'function') {
    activeSet.add(n);
  }

  let settled = false;
  let shown = false;
  let fallbackTimer = null;
  let gcTtlTimer = null;

  const releaseRef = () => {
    if (gcTtlTimer) {
      clearTimeout(gcTtlTimer);
      gcTtlTimer = null;
    }
    if (activeSet && typeof activeSet.delete === 'function') {
      activeSet.delete(n);
    }
  };

  const cleanup = (failed = false) => {
    if (fallbackTimer) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    if (failed) releaseRef();
    else if (activeSet && !gcTtlTimer) {
      // Keep the notification referenced until clicked/closed (with a 5-min safety ceiling).
      gcTtlTimer = setTimeout(releaseRef, 5 * 60 * 1000);
      gcTtlTimer.unref?.();
    }
  };

  const promise = new Promise((resolve) => {
    const finish = (result) => {
      if (settled) return;
      settled = true;
      cleanup(!result?.ok || result?.method !== 'electron');
      resolve(result);
    };

    const triggerFallback = (reason) => {
      if (!canUseFallback) {
        finish({ ok: false, method: 'electron', error: reason || 'failed' });
        return;
      }
      sendMacOsNotificationFallback({
        title: titleStr,
        body: bodyStr,
        silent,
        execFileFn,
      }).then((res) => {
        finish({
          ok: Boolean(res?.ok),
          method: res?.ok ? 'darwin-osascript' : 'darwin-failed',
          error: res?.error || reason,
        });
      });
    };

    if (typeof n.on === 'function') {
      n.on('click', () => {
        releaseRef();
        if (typeof onClick === 'function') onClick();
      });
      n.on('show', () => {
        shown = true;
        finish({ ok: true, method: 'electron' });
      });
      n.on('close', () => {
        releaseRef();
      });
      n.on('failed', (_, errMsg) => {
        if (!shown) {
          triggerFallback(errMsg || 'notification failed');
        } else {
          releaseRef();
        }
      });
    }

    try {
      if (typeof n.show === 'function') {
        n.show();
      }
    } catch (err) {
      triggerFallback(err?.message || 'show threw');
      return;
    }

    if (canUseFallback) {
      fallbackTimer = setTimeout(() => {
        if (!shown && !settled) {
          triggerFallback('show timeout');
        }
      }, Math.max(50, Number(fallbackDelayMs) || 1200));
    } else {
      finish({ ok: true, method: 'electron' });
    }
  });

  return { sent: true, method: 'electron', promise };
}

module.exports = {
  APP_ID,
  getLaunchAgentPath,
  getLinuxAutostartPath,
  buildLinuxDesktopEntry,
  resolveAutostartTarget,
  applyAutostart,
  getAutostartState,
  sendDesktopNotification,
};
