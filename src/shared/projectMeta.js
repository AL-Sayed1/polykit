// Single source of truth for PolyKit's cross-layer project constants (UMD: browser <script> + Node require()).
// Verified against package.json by tests/node/m105_ssot_and_drift.test.js.
(function attachPolyKitProjectMeta(global) {
  'use strict';

  const REPO = Object.freeze({
    owner: 'AL-Sayed1',
    name: 'polykit',
    slug: 'AL-Sayed1/polykit',
    url: 'https://github.com/AL-Sayed1/polykit',
    siteUrl: 'https://al-sayed1.github.io/polykit/',
  });

  const LICENSE = 'GPL-3.0-only';
  const DEFAULT_MCP_PORT = 7799;
  const ADDON_LIMITS = Object.freeze({
    maxPackageMb: 20,
    maxUnpackedMb: 60,
    maxFiles: 2000,
    maxShortcuts: 30,
    maxNotifications: 10,
  });

  const SETTINGS_SECTIONS = Object.freeze([
    'accounts',
    'addons',
    'calendar',
    'appearance',
    'general',
    'notifications',
    'study',
    'data',
    'about',
  ]);

  const BUILT_IN_MOODLE_TABS = Object.freeze([
    'courses',
    'assignments',
    'quizzes',
    'grades',
    'announcements',
    'inbox',
  ]);

  const AI_SKILL_TOOLS = Object.freeze([
    Object.freeze({ id: 'claude', name: 'Claude Code', home: Object.freeze(['.claude']), skills: Object.freeze(['.claude', 'skills']) }),
    Object.freeze({ id: 'codex', name: 'Codex', home: Object.freeze(['.codex']), skills: Object.freeze(['.codex', 'skills']) }),
    Object.freeze({ id: 'antigravity', name: 'Antigravity', home: Object.freeze(['.gemini', 'antigravity']), skills: Object.freeze(['.gemini', 'antigravity', 'skills']) }),
    Object.freeze({ id: 'copilot', name: 'GitHub Copilot', home: Object.freeze(['.copilot']), skills: Object.freeze(['.copilot', 'skills']) }),
    Object.freeze({ id: 'cursor', name: 'Cursor', home: Object.freeze(['.cursor']), skills: Object.freeze(['.cursor', 'skills']) }),
  ]);

  const RELEASE_ARTIFACTS = Object.freeze({
    windowsSetup: (version) => `PolyKit-${version}-Windows-x64-Setup.exe`,
    macDmg: (version, arch = 'arm64') => `PolyKit-${version}-macOS-${arch}.dmg`,
    macZip: (version, arch = 'arm64') => `PolyKit-${version}-macOS-${arch}.zip`,
    linuxAppImage: (version, arch = 'x86_64') => `PolyKit-${version}-Linux-${arch}.AppImage`,
    linuxTarGz: (version, arch = 'x64') => `PolyKit-${version}-Linux-${arch}.tar.gz`,
    ASSET_PATTERNS: Object.freeze({
      'win32-x64': /-Windows-x64-Setup\.exe$/i,
      'darwin-arm64': /-macOS-arm64\.dmg$/i,
      'darwin-x64': /-macOS-x64\.dmg$/i,
      'linux-x64-appimage': /-Linux-x86_64\.AppImage$/i,
      'linux-arm64-appimage': /-Linux-arm64\.AppImage$/i,
    }),
  });

  function formatAiToolList(tools = AI_SKILL_TOOLS) {
    const names = tools.map((t) => t.name);
    if (names.length <= 1) return names[0] || '';
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  }

  const api = Object.freeze({
    REPO,
    LICENSE,
    DEFAULT_MCP_PORT,
    ADDON_LIMITS,
    SETTINGS_SECTIONS,
    BUILT_IN_MOODLE_TABS,
    AI_SKILL_TOOLS,
    RELEASE_ARTIFACTS,
    formatAiToolList,
  });

  global.PolyKitProjectMeta = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
