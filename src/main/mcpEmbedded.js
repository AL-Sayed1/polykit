'use strict';

// Embedded MCP HTTP server lifecycle + agent/IDE connection helpers. Moved verbatim from main.js (R3).
// Electron objects and services are injected; nothing here requires 'electron'.
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { DEFAULT_MCP_PORT } = require('../shared/projectMeta');
const { startHttpServer } = require('../mcp/mcpServer');

function generateMcpToken() {
  return `pk_mcp_${crypto.randomBytes(24).toString('base64url')}`;
}

function buildMcpRemoteJson(endpointUrl, token) {
  return {
    mcpServers: {
      polykit: {
        command: 'npx',
        args: ['-y', 'mcp-remote', endpointUrl, '--header', 'Authorization:${POLYKIT_MCP_AUTH}'],
        env: {
          POLYKIT_MCP_AUTH: `Bearer ${token}`,
        },
      },
    },
  };
}

function buildUnifiedAgentPrompt(endpointUrl, token) {
  const httpJson = JSON.stringify(
    {
      mcpServers: {
        polykit: {
          url: endpointUrl,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2
  );
  const remoteJson = JSON.stringify(buildMcpRemoteJson(endpointUrl, token), null, 2);
  return [
    `Connect my running PolyKit Desktop App as a persistent user-level MCP server named "polykit" using Streamable HTTP at ${endpointUrl}.`,
    `Include the HTTP header "Authorization: Bearer ${token}" on every request.`,
    'This local server is available only while the PolyKit Desktop App is running and has access to my connected Moodle coursework, study decks, notes and class timetable.',
    '',
    'Install it using the first option this app or harness supports:',
    '',
    '1. A persistent feature I can invoke with @PolyKit (such as a plugin, skill, connector, or extension), securely persisting the MCP URL and bearer token.',
    '',
    '2. A standalone persistent user-level MCP server configured directly in this app or harness settings.',
    '',
    '3. If this harness supports local MCP servers but you cannot write persistent configuration from this chat, do not report a successful installation. Instead, tell me how to add it manually in this specific app or harness (which settings menu or config file to open, and to restart after saving), using whichever config format this harness expects:',
    '',
    '- If this harness supports Streamable HTTP MCP servers natively:',
    httpJson,
    '',
    '- If this harness only supports command/stdio MCP servers (requires Node.js for npx):',
    remoteJson,
    '',
    '4. If this environment cannot connect to local (127.0.0.1) MCP servers (for example, a cloud-only web app) or does not support local MCP at all, do not report success or give broken localhost setup steps. Instead:',
    '- Clearly tell me that this environment cannot reach a local MCP server on 127.0.0.1.',
    '- If a desktop app version of this client supports local MCP, tell me to install/open the desktop app and run this prompt there.',
    '- If this client does not support local MCP at all, even on desktop, say so plainly and recommend using an MCP-compatible desktop client instead.',
    '',
    'After installing option 1, reply exactly, replacing the bracketed placeholders:',
    '"PolyKit has been installed as a [InstallType]. Restart [HarnessName] to load it, then type @PolyKit to trigger it."',
    '',
    'After option 2, reply exactly:',
    '"PolyKit has been installed as a persistent MCP server. Restart [HarnessName] to load it."',
  ].join('\n');
}

function getIdeConfigPaths() {
  const home = os.homedir();
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(home, '.config');
  const antigravityConfigPath = path.join(home, '.gemini', 'config', 'mcp_config.json');
  const vscodeUserConfigPath =
    process.platform === 'win32'
      ? path.join(appData, 'Code', 'User', 'mcp.json')
      : process.platform === 'darwin'
        ? path.join(home, 'Library', 'Application Support', 'Code', 'User', 'mcp.json')
        : path.join(xdgConfig, 'Code', 'User', 'mcp.json');
  const claudeDesktopConfigPath =
    process.platform === 'win32'
      ? path.join(appData, 'Claude', 'claude_desktop_config.json')
      : process.platform === 'darwin'
        ? path.join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
        : path.join(xdgConfig, 'Claude', 'claude_desktop_config.json');
  const codexConfigPath = path.join(home, '.codex', 'config.toml');
  return {
    antigravityConfigPath,
    vscodeUserConfigPath,
    claudeDesktopConfigPath,
    codexConfigPath,
  };
}

function createEmbeddedMcp({
  app,
  rootDir,
  store,
  moodleClient,
  offlineVault,
  downloadManager,
  studyDeckStore,
  readSharedSnapshot,
  addonMcpModules,
  contentGateway,
  onStudyChanged,
  dashboardWidgetStore,
  onDashboardChanged,
  notebookStore,
  notebookCardSync,
  onNotebookChanged,
}) {
  const mcpRuntime = {
    httpServer: null,
    port: DEFAULT_MCP_PORT,
    url: `http://127.0.0.1:${DEFAULT_MCP_PORT}/mcp`,
    token: '',
    enabled: true,
    running: false,
    error: null,
  };

  let mcpSyncInFlight = null;

  async function stopEmbeddedMcpServer() {
    const srv = mcpRuntime.httpServer;
    mcpRuntime.httpServer = null;
    mcpRuntime.running = false;
    if (!srv) return;
    await new Promise((resolve) => {
      try {
        srv.close(() => resolve());
        srv.closeAllConnections?.();
      } catch {
        resolve();
      }
    });
  }

  async function runSyncEmbeddedMcpServer({ regenerateToken = false } = {}) {
    const cfg = store.loadConfig();
    await stopEmbeddedMcpServer();

    const enabled = cfg.mcp?.enabled !== false;
    const configuredPort =
      Number.isInteger(cfg.mcp?.port) && cfg.mcp.port >= 1024 && cfg.mcp.port <= 65535
        ? cfg.mcp.port
        : DEFAULT_MCP_PORT;

    let token = typeof cfg.mcp?.token === 'string' ? cfg.mcp.token.trim() : '';
    if (regenerateToken || (enabled && !token)) {
      token = generateMcpToken();
      store.saveConfig({ mcp: { token } });
    }

    mcpRuntime.enabled = enabled;
    mcpRuntime.port = configuredPort;
    mcpRuntime.token = token;
    mcpRuntime.url = `http://127.0.0.1:${configuredPort}/mcp`;
    mcpRuntime.error = null;

    if (!enabled) {
      return mcpRuntime;
    }

    const mcpDeps = {
      client: moodleClient,
      getDefaultDownloadsDir: () => store.getDefaultDownloadsDir(),
      readSharedSnapshot,
      addonMcpModules,
      contentGateway,
      getTurboMode: () => Boolean(store.loadConfig().mcp?.turbo_mode),
      offlineVault,
      downloadManager,
      studyDeckStore,
      onStudyChanged,
      dashboardWidgetStore,
      onDashboardChanged,
      notebookStore,
      notebookCardSync,
      onNotebookChanged,
    };

    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const started = await startHttpServer({
          port: configuredPort,
          host: '127.0.0.1',
          token,
          silent: true,
          deps: mcpDeps,
        });
        if (started.httpServer && typeof started.httpServer.unref === 'function') {
          started.httpServer.unref();
        }
        mcpRuntime.httpServer = started.httpServer;
        mcpRuntime.port = started.port;
        mcpRuntime.url = started.url;
        mcpRuntime.running = true;
        mcpRuntime.error = null;
        return mcpRuntime;
      } catch (err) {
        lastErr = err;
        if (err?.code === 'EADDRINUSE' && attempt < 2) {
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }
        break;
      }
    }

    if (lastErr && lastErr.code === 'EADDRINUSE' && process.env.POLYKIT_DATA_DIR) {
      try {
        const fallback = await startHttpServer({
          port: 0,
          host: '127.0.0.1',
          token,
          silent: true,
          deps: mcpDeps,
        });
        if (fallback.httpServer && typeof fallback.httpServer.unref === 'function') {
          fallback.httpServer.unref();
        }
        mcpRuntime.httpServer = fallback.httpServer;
        mcpRuntime.port = fallback.port;
        mcpRuntime.url = fallback.url;
        mcpRuntime.running = true;
        mcpRuntime.error = null;
        return mcpRuntime;
      } catch (innerErr) {
        mcpRuntime.error = innerErr?.message || String(innerErr);
      }
    } else {
      mcpRuntime.error =
        lastErr?.code === 'EADDRINUSE'
          ? `Port ${configuredPort} is already in use. Choose another port and save.`
          : lastErr?.message || 'Failed to start local MCP server.';
    }
    return mcpRuntime;
  }

  async function syncEmbeddedMcpServer(opts = {}) {
    const previous = mcpSyncInFlight || Promise.resolve();
    const next = previous.catch(() => {}).then(() => runSyncEmbeddedMcpServer(opts));
    mcpSyncInFlight = next;
    try {
      return await next;
    } finally {
      if (mcpSyncInFlight === next) {
        mcpSyncInFlight = null;
      }
    }
  }

  function resolveMcpScriptPath() {
    if (app && app.isPackaged && process.resourcesPath) {
      return path.join(process.resourcesPath, 'app.asar.unpacked', 'src', 'mcp', 'mcpServer.js');
    }
    return path.join(rootDir, 'src', 'mcp', 'mcpServer.js');
  }

  return {
    mcpRuntime,
    stopEmbeddedMcpServer,
    runSyncEmbeddedMcpServer,
    syncEmbeddedMcpServer,
    resolveMcpScriptPath,
    isSyncInFlight: () => Boolean(mcpSyncInFlight),
  };
}

module.exports = {
  createEmbeddedMcp,
  generateMcpToken,
  buildMcpRemoteJson,
  buildUnifiedAgentPrompt,
  getIdeConfigPaths,
};
