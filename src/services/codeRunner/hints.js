'use strict';

// Install help for missing toolchains. Each hint is tailored to ONE operating system:
// Windows gets a winget package id, macOS a Homebrew formula/cask, Linux a copy-only command for the user's own
// package manager (apt, dnf or pacman); none ever mentions another OS.
// The main process looks up the package id here — the renderer never supplies a command to run.

const HINTS = {
  python3: { name: 'Python 3', docs: 'https://www.python.org/downloads/', winget: 'Python.Python.3.13', brew: 'python@3.13' },
  nodejs: { name: 'Node.js', docs: 'https://nodejs.org/en/download', winget: 'OpenJS.NodeJS.LTS', brew: 'node' },
  typescript: { name: 'Node.js 22.6 or newer (runs TypeScript directly)', docs: 'https://nodejs.org/en/download', winget: 'OpenJS.NodeJS.LTS', brew: 'node' },
  java: { name: 'a Java Development Kit (JDK)', docs: 'https://adoptium.net/temurin/releases/', winget: 'EclipseAdoptium.Temurin.21.JDK', brewCask: 'temurin@21' },
  c: {
    name: 'a C compiler (GCC or Clang)',
    docs: { win32: 'https://winlibs.com/', darwin: 'https://developer.apple.com/xcode/resources/', linux: 'https://gcc.gnu.org/install/' },
    winget: 'BrechtSanders.WinLibs.POSIX.UCRT',
    macCommand: 'xcode-select --install',
  },
  cpp: {
    name: 'a C++ compiler (G++ or Clang)',
    docs: { win32: 'https://winlibs.com/', darwin: 'https://developer.apple.com/xcode/resources/', linux: 'https://gcc.gnu.org/install/' },
    winget: 'BrechtSanders.WinLibs.POSIX.UCRT',
    macCommand: 'xcode-select --install',
  },
  csharp: { name: 'the .NET SDK', docs: 'https://dotnet.microsoft.com/download', winget: 'Microsoft.DotNet.SDK.9', brewCask: 'dotnet-sdk' },
  go: { name: 'Go', docs: 'https://go.dev/dl/', winget: 'GoLang.Go', brew: 'go' },
  rust: { name: 'Rust (rustup)', docs: 'https://rustup.rs/', winget: 'Rustlang.Rustup', brew: 'rustup' },
  kotlin: { name: 'the Kotlin compiler and a JDK', docs: 'https://kotlinlang.org/docs/command-line.html', winget: 'JetBrains.Kotlin.Compiler', brew: 'kotlin' },
  swift: {
    name: 'Swift',
    docs: { win32: 'https://www.swift.org/install/windows/', darwin: 'https://developer.apple.com/xcode/resources/', linux: 'https://www.swift.org/install/linux/' },
    winget: 'Swift.Toolchain',
    macCommand: 'xcode-select --install',
  },
  dart: { name: 'the Dart SDK', docs: 'https://dart.dev/get-dart', winget: 'Google.DartSDK', brew: 'dart-lang/dart/dart' },
  php: { name: 'PHP', docs: 'https://www.php.net/downloads.php', winget: 'PHP.PHP.8.3', brew: 'php' },
  ruby: { name: 'Ruby', docs: 'https://www.ruby-lang.org/en/downloads/', winget: 'RubyInstallerTeam.Ruby.3.3', brew: 'ruby' },
  perl: { name: 'Perl', docs: 'https://www.perl.org/get.html', winget: 'StrawberryPerl.StrawberryPerl', brew: 'perl' },
  lua: { name: 'Lua', docs: 'https://www.lua.org/download.html', winget: 'DEVCOM.Lua', brew: 'lua' },
  r: { name: 'R', docs: 'https://cran.r-project.org/', winget: 'RProject.R', brewCask: 'r' },
  octave: { name: 'GNU Octave', docs: 'https://octave.org/download', winget: 'GNU.Octave', brew: 'octave' },
  haskell: { name: 'GHC (Haskell)', docs: 'https://www.haskell.org/ghcup/', brew: 'ghc' },
  pascal: { name: 'Free Pascal', docs: 'https://www.freepascal.org/download.html', winget: 'FreePascal.FreePascalCompiler', brew: 'fpc' },
  bash: { name: 'Bash', docs: { win32: 'https://git-scm.com/downloads/win', darwin: 'https://www.gnu.org/software/bash/', linux: 'https://www.gnu.org/software/bash/' }, winget: 'Git.Git', brew: 'bash' },
  sql: { name: 'SQLite (sqlite3)', docs: 'https://www.sqlite.org/download.html', winget: 'SQLite.SQLite', brew: 'sqlite' },
};

// Package names per Linux package manager. A language missing from a manager is not packaged there; the hint then
// falls back to the official download page.
const LINUX_PACKAGES = {
  python3: { apt: 'python3', dnf: 'python3', pacman: 'python' },
  nodejs: { apt: 'nodejs', dnf: 'nodejs', pacman: 'nodejs' },
  typescript: { apt: 'nodejs', dnf: 'nodejs', pacman: 'nodejs' },
  java: { apt: 'default-jdk', dnf: 'java-latest-openjdk-devel', pacman: 'jdk-openjdk' },
  c: { apt: 'gcc', dnf: 'gcc', pacman: 'gcc' },
  cpp: { apt: 'g++', dnf: 'gcc-c++', pacman: 'gcc' },
  csharp: { apt: 'dotnet-sdk-8.0', dnf: 'dotnet-sdk-9.0', pacman: 'dotnet-sdk' },
  go: { apt: 'golang-go', dnf: 'golang', pacman: 'go' },
  rust: { apt: 'rustc cargo', dnf: 'rust cargo', pacman: 'rustup' },
  kotlin: { pacman: 'kotlin' },
  dart: { pacman: 'dart' },
  php: { apt: 'php-cli', dnf: 'php-cli', pacman: 'php' },
  ruby: { apt: 'ruby', dnf: 'ruby', pacman: 'ruby' },
  perl: { apt: 'perl', dnf: 'perl', pacman: 'perl' },
  lua: { apt: 'lua5.4', dnf: 'lua', pacman: 'lua' },
  r: { apt: 'r-base', dnf: 'R', pacman: 'r' },
  octave: { apt: 'octave', dnf: 'octave', pacman: 'octave' },
  haskell: { apt: 'ghc', dnf: 'ghc', pacman: 'ghc' },
  pascal: { apt: 'fp-compiler', dnf: 'fpc' },
  bash: { apt: 'bash', dnf: 'bash', pacman: 'bash' },
  sql: { apt: 'sqlite3', dnf: 'sqlite', pacman: 'sqlite' },
};

const LINUX_INSTALL = {
  apt: (pkgs) => `sudo apt install ${pkgs}`,
  dnf: (pkgs) => `sudo dnf install ${pkgs}`,
  pacman: (pkgs) => `sudo pacman -S ${pkgs}`,
};

// Reads /etc/os-release (ID and ID_LIKE) and returns 'apt', 'dnf', 'pacman' or ''.
function detectLinuxPackageManager(readFile = (p) => require('fs').readFileSync(p, 'utf8')) {
  let text = '';
  try {
    text = String(readFile('/etc/os-release') || '');
  } catch {
    return '';
  }
  const ids = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^(ID|ID_LIKE)=(.*)$/);
    if (m) ids.push(...m[2].replace(/["']/g, '').toLowerCase().split(/\s+/));
  }
  if (ids.some((i) => ['debian', 'ubuntu'].includes(i))) return 'apt';
  if (ids.some((i) => ['fedora', 'rhel', 'centos'].includes(i))) return 'dnf';
  if (ids.some((i) => ['arch'].includes(i))) return 'pacman';
  return '';
}

const PACKAGE_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._@/+-]{0,99}$/;

function pick(value, platform) {
  if (value && typeof value === 'object') return value[platform] || null;
  return value || null;
}

// Returns { summary, docsUrl, installCommand, installer: 'winget'|'brew'|null, canAutoInstall, packageId }.
function installHint(languageId, { platform = process.platform, label, packageManager } = {}) {
  const h = HINTS[languageId];
  const name = (h && h.name) || label || languageId;
  const docsUrl = h ? pick(h.docs, platform) : null;
  if (!h) {
    return {
      summary: `PolyKit has no built-in runner for ${name}. Add a custom toolchain in Settings with the command that compiles or runs it.`,
      docsUrl: null,
      installCommand: null,
      installer: null,
      canAutoInstall: false,
      packageId: null,
    };
  }
  if (platform === 'win32') {
    const id = h.winget && PACKAGE_ID_RE.test(h.winget) ? h.winget : null;
    return {
      summary: id
        ? `Install ${name} to check this question. You can install it with winget, or download it from the official site. Restart PolyKit if it still isn't found after installing.`
        : `Install ${name} from the official site to check this question, then choose Check again.`,
      docsUrl,
      installCommand: id ? `winget install --id ${id} -e --source winget` : null,
      installer: id ? 'winget' : null,
      canAutoInstall: Boolean(id),
      packageId: id,
    };
  }
  if (platform === 'darwin') {
    if (h.macCommand) {
      return {
        summary: `Install ${name} to check this question. Run the command below in Terminal to install Apple's Command Line Tools, then choose Check again.`,
        docsUrl,
        installCommand: h.macCommand,
        installer: null,
        canAutoInstall: false,
        packageId: null,
      };
    }
    const formula = h.brew && PACKAGE_ID_RE.test(h.brew) ? h.brew : null;
    const cask = !formula && h.brewCask && PACKAGE_ID_RE.test(h.brewCask) ? h.brewCask : null;
    const pkg = formula || cask;
    return {
      summary: pkg
        ? `Install ${name} to check this question. You can install it with Homebrew, or download it from the official site.`
        : `Install ${name} from the official site to check this question, then choose Check again.`,
      docsUrl,
      installCommand: formula ? `brew install ${formula}` : cask ? `brew install --cask ${cask}` : null,
      installer: pkg ? 'brew' : null,
      canAutoInstall: Boolean(pkg),
      packageId: pkg,
      cask: Boolean(cask),
    };
  }
  if (platform === 'linux') {
    const manager = packageManager === undefined ? detectLinuxPackageManager() : packageManager;
    const pkgs = manager && LINUX_PACKAGES[languageId] ? LINUX_PACKAGES[languageId][manager] : '';
    const valid = pkgs && pkgs.split(' ').every((p) => PACKAGE_ID_RE.test(p));
    return {
      summary: valid
        ? `Install ${name} to check this question. Run the command below in a terminal, then choose Check again.`
        : `Install ${name} with your system's package manager, or from the official site, to check this question, then choose Check again.`,
      docsUrl,
      installCommand: valid ? LINUX_INSTALL[manager](pkgs) : null,
      installer: null,
      canAutoInstall: false,
      packageId: null,
    };
  }
  return {
    summary: `Install ${name} with your system's package manager to check this question, then choose Check again.`,
    docsUrl,
    installCommand: null,
    installer: null,
    canAutoInstall: false,
    packageId: null,
  };
}

module.exports = { HINTS, installHint, detectLinuxPackageManager, PACKAGE_ID_RE };
