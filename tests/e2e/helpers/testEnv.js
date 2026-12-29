'use strict';

require('../../shared/isolate'); // before anything reads a home or data folder
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { createElectronMockHarness } = require('./electronRunner');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const MOCK_PRELOAD_PATH = path.resolve(__dirname, 'mockPreload.js');
const ELECTRON_RUNNER_PATH = path.resolve(__dirname, 'electronRunner.js');
const MCP_SERVER_PATH = path.resolve(ROOT_DIR, 'src', 'mcp', 'mcpServer.js');

const LEGACY_CONFIG_DOTFILE = ['.polykit_', 'config.json'].join('');
const LEGACY_NOTIFIED_DOTFILE = ['.polykit_', 'notified.json'].join('');

function isPlainObject(v) {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v) && !Buffer.isBuffer(v);
}

function deepMerge(target, source) {
  const out = { ...target };
  for (const [k, v] of Object.entries(source || {})) {
    if (isPlainObject(v) && isPlainObject(out[k])) {
      out[k] = deepMerge(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function snapshotRepoArtifacts(rootDir = ROOT_DIR) {
  const names = [LEGACY_CONFIG_DOTFILE, LEGACY_NOTIFIED_DOTFILE, 'moodle_downloads'];
  const snap = {};
  for (const name of names) {
    const full = path.join(rootDir, name);
    snap[name] = fs.existsSync(full) ? fs.statSync(full).mtimeMs : null;
  }
  return snap;
}

function createHermeticEnv(options = {}) {
  const prefix = options.prefix || 'polykit-e2e-';
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dataDir = path.join(tempRoot, 'dataDir');
  const downloadsDir = path.join(dataDir, 'downloads');
  const workspaceDir = path.join(tempRoot, 'workspace');
  const electronUserData = path.join(tempRoot, 'electronUserData');
  const configPath = path.join(dataDir, 'config.json');
  const notifiedPath = path.join(dataDir, 'notified.json');

  fs.mkdirSync(dataDir, { recursive: true });
  fs.mkdirSync(downloadsDir, { recursive: true });
  fs.mkdirSync(workspaceDir, { recursive: true });
  fs.mkdirSync(electronUserData, { recursive: true });

  const prevEnv = {
    POLYKIT_DATA_DIR: process.env.POLYKIT_DATA_DIR,
    POLYKIT_CONFIG_PATH: process.env.POLYKIT_CONFIG_PATH,
    APPDATA: process.env.APPDATA,
    XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME,
  };

  if (options.applyToProcess !== false) {
    process.env.POLYKIT_DATA_DIR = dataDir;
    process.env.POLYKIT_CONFIG_PATH = configPath;
  }

  const baselineRepoSnap = snapshotRepoArtifacts(ROOT_DIR);

  function defaultConfigSeed() {
    return {
      theme: 'dark',
      moodle: {
        base_url: 'https://moodle.example.edu/moodle',
        token: '',
        user_info: null,
      },
      addons: {},
      notifier: {
        enabled: true,
        interval_minutes: 45,
        thresholds_hours: [48, 24, 6, 2],
      },
      topbar: {
        enabled: true,
        show_next_event: true,
      },
    };
  }

  function seedConfig(partialConfig = {}, { mergeDefaults = true } = {}) {
    let current = mergeDefaults ? defaultConfigSeed() : {};
    if (fs.existsSync(configPath)) {
      try {
        current = deepMerge(current, JSON.parse(fs.readFileSync(configPath, 'utf8')));
      } catch {
        // ignore invalid existing
      }
    }
    const next = deepMerge(current, partialConfig);
    // Backward compatibility with pre-M1 MoodleClient schema if caller passes moodle_url / token
    if (partialConfig.moodle?.base_url && next.moodle_url === undefined) {
      next.moodle_url = partialConfig.moodle.base_url;
    }
    if (partialConfig.moodle?.token !== undefined && next.token === undefined) {
      next.token = partialConfig.moodle.token;
    }
    if (partialConfig.moodle?.user_info !== undefined && next.user_info === undefined) {
      next.user_info = partialConfig.moodle.user_info;
    }
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(next, null, 2), { encoding: 'utf8', mode: 0o600 });
    return next;
  }

  /** Writes shared_data.json, the snapshot behind the class timetable (src/main/sharedData.js). */
  function seedSharedData(snapshot = {}) {
    fs.mkdirSync(dataDir, { recursive: true });
    const next = { scheduleSource: 'manual', ...snapshot };
    fs.writeFileSync(path.join(dataDir, 'shared_data.json'), JSON.stringify(next, null, 2), 'utf8');
    return next;
  }

  function readConfig() {
    if (!fs.existsSync(configPath)) return null;
    return JSON.parse(fs.readFileSync(configPath, 'utf8'));
  }

  function writeWorkspaceFile(filename, content) {
    const dest = path.join(workspaceDir, path.basename(filename));
    fs.writeFileSync(dest, content);
    return dest;
  }

  function getChildEnv(extra = {}) {
    return {
      ...process.env,
      POLYKIT_DATA_DIR: dataDir,
      POLYKIT_CONFIG_PATH: configPath,
      POLYKIT_ELECTRON_USER_DATA: electronUserData,
      ...extra,
    };
  }

  function assertNoRepoArtifacts() {
    for (const name of [LEGACY_CONFIG_DOTFILE, LEGACY_NOTIFIED_DOTFILE, 'moodle_downloads']) {
      const full = path.join(ROOT_DIR, name);
      assert.equal(fs.existsSync(full), false, `Forbidden repo-root artifact exists: ${full}`);
    }
  }

  function assertNoNewRepoArtifacts() {
    const current = snapshotRepoArtifacts(ROOT_DIR);
    for (const [name, mtime] of Object.entries(current)) {
      if (baselineRepoSnap[name] === null && mtime !== null) {
        assert.fail(`Test created unexpected repo-root artifact: ${path.join(ROOT_DIR, name)}`);
      }
      if (baselineRepoSnap[name] !== null && mtime !== baselineRepoSnap[name]) {
        assert.fail(`Test modified repo-root artifact: ${path.join(ROOT_DIR, name)}`);
      }
    }
  }

  let cleaned = false;
  function cleanup() {
    if (cleaned) return;
    cleaned = true;
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    try {
      fs.rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // best effort cleanup on Windows
    }
  }

  return {
    tempRoot,
    dataDir,
    downloadsDir,
    workspaceDir,
    electronUserData,
    configPath,
    notifiedPath,
    seedConfig,
    seedSharedData,
    readConfig,
    writeWorkspaceFile,
    getChildEnv,
    assertNoRepoArtifacts,
    assertNoNewRepoArtifacts,
    cleanup,
  };
}

function createMcpClient(options = {}) {
  const {
    env = {},
    cwd = ROOT_DIR,
    rewriteMap = null,
    serverPath = MCP_SERVER_PATH,
    timeoutMs = 8000,
    blockExternal = true,
  } = options;

  const childEnv = {};
  for (const [k, v] of Object.entries({ ...process.env, ...env })) {
    if (v !== undefined) childEnv[k] = String(v);
  }

  if (rewriteMap) {
    childEnv.POLYKIT_MOCK_REWRITE_MAP = JSON.stringify(rewriteMap);
    childEnv.POLYKIT_MOCK_BLOCK_EXTERNAL = blockExternal ? '1' : '0';
    const reqFlag = `--require=${MOCK_PRELOAD_PATH}`;
    childEnv.NODE_OPTIONS = childEnv.NODE_OPTIONS ? `${childEnv.NODE_OPTIONS} ${reqFlag}` : reqFlag;
  }

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [serverPath],
    env: childEnv,
    cwd,
    stderr: 'pipe',
  });

  const stderrChunks = [];
  if (transport.stderr) {
    transport.stderr.on('data', (chunk) => {
      stderrChunks.push(chunk.toString('utf8'));
    });
  }

  const client = new Client(
    { name: 'polykit-e2e-test-client', version: '1.0.0' },
    { capabilities: {} }
  );

  let connected = false;

  async function withTimeout(promise, label) {
    let timer;
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`MCP ${label} timed out after ${timeoutMs}ms`)), timeoutMs);
    });
    try {
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async initialize() {
      await withTimeout(client.connect(transport), 'initialize');
      connected = true;
      return client.getServerVersion();
    },
    async listTools() {
      if (!connected) throw new Error('MCP client not initialized');
      const res = await withTimeout(client.listTools(), 'tools/list');
      return res.tools || [];
    },
    async callTool(name, args = {}) {
      if (!connected) throw new Error('MCP client not initialized');
      const raw = await withTimeout(client.callTool({ name, arguments: args }), `tools/call(${name})`);
      const text = raw?.content?.[0]?.text ?? '';
      let data = null;
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
      return { raw, text, data };
    },
    getStderr() {
      return stderrChunks.join('');
    },
    async close() {
      try {
        await client.close();
      } catch {
        // ignore close error
      }
      try {
        await transport.close();
      } catch {
        // ignore transport close error
      }
      connected = false;
    },
  };
}

function runElectronSmoke(options = {}) {
  const {
    dataDir,
    configPath,
    electronUserData,
    rewriteMap = null,
    script = '',
    testTheme = false,
    offscreen = true,
    timeoutMs = 45000, // a kill switch for hung launches; shared CI runners start Electron slowly
    blockExternal = true,
    extraEnv = {},
  } = options;

  const rawElectron = require('electron');
  const electronExe =
    typeof rawElectron === 'string'
      ? rawElectron
      : require(path.join(ROOT_DIR, 'node_modules', 'electron', 'index.js'));
  const tempSmokeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-smoke-'));
  const resultPath = path.join(tempSmokeDir, 'smoke-result.json');
  const scriptPath = path.join(tempSmokeDir, 'smoke-script.js');

  if (script) {
    fs.writeFileSync(scriptPath, script, 'utf8');
  }

  const env = {
    ...process.env,
    POLYKIT_ELECTRON_OFFSCREEN: offscreen ? '1' : '0',
    POLYKIT_SMOKE_MODE: '1',
    POLYKIT_E2E: '1',
    POLYKIT_SMOKE_RESULT_PATH: resultPath,
    POLYKIT_SMOKE_TIMEOUT_MS: String(Math.max(5000, timeoutMs - 2000)),
    POLYKIT_SMOKE_TEST_THEME: testTheme ? '1' : '0',
    POLYKIT_MOCK_BLOCK_EXTERNAL: blockExternal ? '1' : '0',
    ...extraEnv,
  };
  if (dataDir) env.POLYKIT_DATA_DIR = dataDir;
  if (configPath) env.POLYKIT_CONFIG_PATH = configPath;
  if (electronUserData) env.POLYKIT_ELECTRON_USER_DATA = electronUserData;
  if (rewriteMap) env.POLYKIT_MOCK_REWRITE_MAP = JSON.stringify(rewriteMap);
  if (script) env.POLYKIT_SMOKE_SCRIPT_FILE = scriptPath;
  // Ensure ELECTRON_RUN_AS_NODE is NOT inherited if set
  delete env.ELECTRON_RUN_AS_NODE;

  return new Promise((resolve) => {
    const child = spawn(electronExe, ['--disable-gpu', ELECTRON_RUNNER_PATH], {
      cwd: ROOT_DIR,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const stdoutChunks = [];
    const stderrChunks = [];
    child.stdout.on('data', (d) => stdoutChunks.push(d.toString('utf8')));
    child.stderr.on('data', (d) => stderrChunks.push(d.toString('utf8')));

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
    }, timeoutMs);

    child.on('close', (exitCode, signal) => {
      clearTimeout(timer);
      const stdout = stdoutChunks.join('');
      const stderr = stderrChunks.join('');

      let report = null;
      if (fs.existsSync(resultPath)) {
        try {
          report = JSON.parse(fs.readFileSync(resultPath, 'utf8'));
        } catch {
          // fallback to stdout parsing
        }
      }
      if (!report) {
        const line = stdout.split(/\r?\n/).find((l) => l.startsWith('POLYKIT_SMOKE_JSON:'));
        if (line) {
          try {
            report = JSON.parse(line.slice('POLYKIT_SMOKE_JSON:'.length));
          } catch {
            // ignore
          }
        }
      }

      try {
        fs.rmSync(tempSmokeDir, { recursive: true, force: true });
      } catch {
        // ignore
      }

      resolve({
        exitCode,
        signal,
        timedOut,
        stdout,
        stderr,
        report,
      });
    });
  });
}

/** Puts custom widgets on the seeded Today page, as the user would from the dock. */
/** A page somebody arranged, with every card of PolyKit's first pages on it, also the ones courses fill. */
function arrangedPage() {
  const bento = require('../../../src/shared/bentoGrid');
  return bento.takeOver(bento.settle(bento.formerDefaultLayout(), () => false));
}

function writeLayout(dataDir, layout) {
  const { DashboardLayoutStore } = require('../../../src/services/dashboardLayoutStore');
  new DashboardLayoutStore({ dataDir }).save(layout, { expectedRevision: null });
}

function placeWidgetsOnToday(dataDir, ids) {
  const bento = require('../../../src/shared/bentoGrid');
  const { DashboardLayoutStore } = require('../../../src/services/dashboardLayoutStore');
  let layout = arrangedPage();
  for (const id of ids) layout = bento.addItem(layout, { i: `custom_${id}`, widget: `custom:${id}`, w: 4, h: 4 });
  new DashboardLayoutStore({ dataDir }).save({ ...layout, customWidgets: ids }, { expectedRevision: null });
}

/** Puts a one-script addon in `dataDir`; the app installs it when it starts. */
function stageAddon(dataDir, id, rendererScript) {
  const { buildPackage } = require('../../../src/services/addonPackage');
  const src = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-addon-src-'));
  try {
    fs.writeFileSync(path.join(src, 'addon.json'), JSON.stringify({
      id, name: id, version: '1.0.0', polykit: '>=4.0.0', renderer: { scripts: ['renderer/main.js'] },
    }));
    fs.mkdirSync(path.join(src, 'renderer'));
    fs.writeFileSync(path.join(src, 'renderer', 'main.js'), rendererScript);
    const staged = path.join(dataDir, 'addons', '.staged');
    fs.mkdirSync(staged, { recursive: true });
    fs.writeFileSync(path.join(staged, `${id}.pkaddon`), buildPackage(src));
  } finally {
    fs.rmSync(src, { recursive: true, force: true });
  }
}

module.exports = {
  stageAddon,
  ROOT_DIR,
  arrangedPage,
  writeLayout,
  placeWidgetsOnToday,
  MOCK_PRELOAD_PATH,
  ELECTRON_RUNNER_PATH,
  MCP_SERVER_PATH,
  createHermeticEnv,
  createMcpClient,
  runElectronSmoke,
  createElectronMockHarness,
};
