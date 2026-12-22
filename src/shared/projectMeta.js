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

  /** The AI tools the addon skill is known to work with. */
  const AI_SKILL_TOOLS = Object.freeze(['Claude Code', 'Codex', 'Antigravity', 'GitHub Copilot', 'Cursor']);

  /**
   * The commands that install the addon skill from GitHub, pinned to the release tag of this PolyKit version.
   * Claude Code refuses a new tag while the old one is added, so its commands drop that first (on a first
   * install that line only says the marketplace was not found).
   */
  function aiSkillCommands(version) {
    const source = `${REPO.slug}#v${version}`;
    const drop = 'claude plugin marketplace remove polykit';
    return Object.freeze({
      claude: `${drop}\nclaude plugin install polykit-addon --marketplace ${source}`,
      claudeOlder: `${drop}\nclaude plugin marketplace add ${source}\nclaude plugin install polykit-addon@polykit`,
      other: `npx skills add ${source} --skill polykit-addon -g`,
    });
  }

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
      'darwin-arm64-update': /-macOS-arm64\.zip$/i, // what an installed PolyKit replaces itself with
      'darwin-x64-update': /-macOS-x64\.zip$/i,
      'linux-x64-appimage': /-Linux-x86_64\.AppImage$/i,
      'linux-arm64-appimage': /-Linux-arm64\.AppImage$/i,
    }),
  });

  function formatAiToolList(tools = AI_SKILL_TOOLS) {
    const names = [...tools];
    if (names.length <= 1) return names[0] || '';
    return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  }

  const api = Object.freeze({
    REPO,
    LICENSE,
    DEFAULT_MCP_PORT,
    ADDON_LIMITS,
    SETTINGS_SECTIONS,
    AI_SKILL_TOOLS,
    RELEASE_ARTIFACTS,
    formatAiToolList,
    aiSkillCommands,
  });

  global.PolyKitProjectMeta = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
