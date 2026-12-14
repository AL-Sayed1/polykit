'use strict';

// Toolchain resolution for the local CodeRunner (Stage K4): PATH lookup (with the
// usual install folders on Windows and macOS added, and the Windows PATH re-read from the registry after an
// install), and `--version` probing of built-in language candidates. Never runs a shell.

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { MAX_CUSTOM_TOOLCHAINS, splitCommand, fillArgv, validateCustomToolchains } = require('./customToolchains');

const PROBE_TIMEOUT_MS = 8000;

// ---- PATH handling ----------------------------------------------------------------------------------------

function expandGlobDir(pattern) {
  // Supports `*` inside path segments (one or more segments); returns existing directories.
  const parts = pattern.split(/[\\/]/);
  let bases = [parts[0] === '' ? path.sep : `${parts[0]}${path.sep}`];
  for (const seg of parts.slice(1)) {
    if (!seg) continue;
    const next = [];
    for (const base of bases) {
      if (!seg.includes('*')) {
        next.push(path.join(base, seg));
        continue;
      }
      const re = new RegExp(`^${seg.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`, 'i');
      try {
        for (const name of fs.readdirSync(base)) if (re.test(name)) next.push(path.join(base, name));
      } catch {
        // missing folder
      }
    }
    bases = next.sort().reverse(); // newest version folders first
    if (!bases.length) return [];
  }
  return bases.filter((d) => {
    try {
      return fs.statSync(d).isDirectory();
    } catch {
      return false;
    }
  });
}

function extraDirs(platform, env) {
  const home = env.USERPROFILE || env.HOME || '';
  if (platform === 'win32') {
    const pf = env.ProgramFiles || 'C:\\Program Files';
    const local = env.LOCALAPPDATA || (home ? `${home}\\AppData\\Local` : '');
    return [
      local && `${local}\\Microsoft\\WinGet\\Links`,
      local && `${local}\\Programs\\Python\\Python3*`,
      local && `${local}\\Microsoft\\WinGet\\Packages\\BrechtSanders.WinLibs*\\mingw64\\bin`,
      `${pf}\\Eclipse Adoptium\\jdk-*\\bin`,
      `${pf}\\Java\\jdk*\\bin`,
      `${pf}\\Microsoft\\jdk-*\\bin`,
      `${pf}\\nodejs`,
      `${pf}\\dotnet`,
      `${pf}\\Go\\bin`,
      `${pf}\\Git\\bin`,
      `${pf}\\R\\R-*\\bin`,
      `${pf}\\GNU Octave\\Octave-*\\mingw64\\bin`,
      'C:\\msys64\\ucrt64\\bin',
      'C:\\msys64\\mingw64\\bin',
      'C:\\FPC\\*\\bin\\*',
      home && `${home}\\.cargo\\bin`,
      home && `${home}\\ghcup\\bin`,
      'C:\\ghcup\\bin',
    ].filter(Boolean);
  }
  if (platform === 'darwin') {
    return [
      '/opt/homebrew/bin',
      '/usr/local/bin',
      '/opt/homebrew/opt/sqlite/bin',
      '/usr/local/go/bin',
      '/usr/local/share/dotnet',
      home && `${home}/.cargo/bin`,
      home && `${home}/.ghcup/bin`,
      home && `${home}/.dotnet`,
    ].filter(Boolean);
  }
  return [
    '/usr/local/bin',
    '/usr/bin',
    '/usr/local/go/bin',
    '/usr/lib/dotnet',
    '/usr/share/dotnet',
    '/snap/bin',
    '/home/linuxbrew/.linuxbrew/bin',
    home && `${home}/.local/bin`,
    home && `${home}/.cargo/bin`,
    home && `${home}/.ghcup/bin`,
    home && `${home}/.dotnet`,
    home && `${home}/go/bin`,
  ].filter(Boolean);
}

function expandWinVars(value, env) {
  return String(value || '').replace(/%([^%]+)%/g, (m, k) => {
    const hit = Object.keys(env).find((x) => x.toLowerCase() === k.toLowerCase());
    return hit ? env[hit] : m;
  });
}

function regQueryPath(key) {
  return new Promise((resolve) => {
    execFile('reg', ['query', key, '/v', 'Path'], { windowsHide: true, timeout: 5000 }, (err, stdout) => {
      if (err) return resolve('');
      const m = String(stdout).match(/\s+Path\s+REG_(?:EXPAND_)?SZ\s+(.*)/i);
      resolve(m ? m[1].trim() : '');
    });
  });
}

// Windows only: newly installed tools add themselves to the registry PATH, which a running process never sees.
async function readRegistryPath(env) {
  const [machine, user] = await Promise.all([
    regQueryPath('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment'),
    regQueryPath('HKCU\\Environment'),
  ]);
  return [machine, user].filter(Boolean).map((p) => expandWinVars(p, env)).join(';');
}

function buildSearchPath({ platform, env, registryPath = '' }) {
  const sep = platform === 'win32' ? ';' : ':';
  const base = env.PATH || env.Path || '';
  const dirs = [...String(base).split(sep), ...String(registryPath).split(';')];
  for (const pattern of extraDirs(platform, env)) {
    if (pattern.includes('*')) dirs.push(...expandGlobDir(pattern));
    else dirs.push(pattern);
  }
  const seen = new Set();
  const out = [];
  for (const d of dirs) {
    const t = String(d || '').trim().replace(/^"|"$/g, '');
    if (!t) continue;
    const key = platform === 'win32' ? t.toLowerCase() : t;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
  }
  return out.join(sep);
}

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    // App execution aliases (WindowsApps) are reparse points that stat() can't follow.
    try {
      return fs.lstatSync(p).isSymbolicLink() || fs.lstatSync(p).isFile();
    } catch {
      return false;
    }
  }
}

// Resolves a command to an absolute path. On Windows only .exe/.com are accepted: .bat/.cmd cannot be spawned
// without a shell, which the runner never uses.
function resolveCommand(cmd, { platform, searchPath }) {
  const c = String(cmd || '');
  if (!c) return null;
  const win = platform === 'win32';
  const exts = win ? ['.exe', '.com'] : [''];
  const hasDir = /[\\/]/.test(c);
  const candidates = (dir) => {
    const base = dir ? path.join(dir, c) : c;
    if (win && /\.(exe|com)$/i.test(c)) return [base];
    if (win && /\.(bat|cmd)$/i.test(c)) return [];
    return exts.map((e) => base + e);
  };
  if (hasDir || path.isAbsolute(c)) {
    for (const p of candidates('')) if (isFile(p)) return path.resolve(p);
    return null;
  }
  for (const dir of String(searchPath || '').split(win ? ';' : ':')) {
    if (!dir) continue;
    for (const p of candidates(dir)) if (isFile(p)) return p;
  }
  return null;
}

function probeVersion(file, args, env) {
  return new Promise((resolve) => {
    execFile(file, args, { env, windowsHide: true, timeout: PROBE_TIMEOUT_MS, maxBuffer: 256 * 1024, shell: false }, (err, stdout, stderr) => {
      const text = `${stdout || ''}\n${stderr || ''}`;
      resolve({ text, timedOut: Boolean(err && err.killed) });
    });
  });
}

function firstMatchLine(text, re) {
  const line = String(text).split(/\r?\n/).find((l) => re.test(l));
  return (line || '').trim().slice(0, 120);
}

module.exports = {
  MAX_CUSTOM_TOOLCHAINS,
  splitCommand,
  fillArgv,
  validateCustomToolchains,
  buildSearchPath,
  readRegistryPath,
  resolveCommand,
  probeVersion,
  firstMatchLine,
  expandGlobDir,
};
