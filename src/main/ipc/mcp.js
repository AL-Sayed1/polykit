'use strict';

const net = require('net');
const { DEFAULT_MCP_PORT } = require('../../shared/projectMeta');
const { APP_VERSION } = require('../../services/appVersion');
const { readActivity, readHeartbeat } = require('../../services/mcpActivity');

/** A port nothing is listening on right now, chosen by the operating system. */
function findFreePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

function register(ctx) {
  const { app, ipcMain, store, mcpRuntime, syncEmbeddedMcpServer, buildMcpRemoteJson, buildUnifiedAgentPrompt, resolveMcpScriptPath, getIdeConfigPaths } = ctx;

  async function buildMcpConfigPayload() {
    const cfg = store.loadConfig();
    if (cfg.mcp?.enabled !== false && !mcpRuntime.running) {
      await syncEmbeddedMcpServer();
    }
    const mcpScript = resolveMcpScriptPath();
    const {
      antigravityConfigPath,
      vscodeUserConfigPath,
      claudeDesktopConfigPath,
      codexConfigPath,
    } = getIdeConfigPaths();
    const enabled = cfg.mcp?.enabled !== false;
    const port = mcpRuntime.port || cfg.mcp?.port || DEFAULT_MCP_PORT;
    const endpointUrl = `http://127.0.0.1:${port}/mcp`;
    const token = mcpRuntime.token || cfg.mcp?.token || '';
    // A Store app's folder changes with every update, so there assistants only get the address of the running server.
    const overHttp = Boolean(process.windowsStore);
    const mcpServersConfig = overHttp ? buildMcpRemoteJson(endpointUrl, token) : {
      mcpServers: {
        polykit: {
          command: 'node',
          args: [mcpScript],
        },
      },
    };
    const escapedTomlPath = mcpScript.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    return {
      success: true,
      enabled,
      running: Boolean(mcpRuntime.running),
      port,
      token,
      turbo_mode: Boolean(cfg.mcp?.turbo_mode),
      error: mcpRuntime.error || null,
      http_endpoint: endpointUrl,
      agent_prompt: enabled && token ? buildUnifiedAgentPrompt(endpointUrl, token) : '',
      mcp_remote_json: buildMcpRemoteJson(endpointUrl, token),
      mcp_script: mcpScript,
      antigravity_config_path: antigravityConfigPath,
      vscode_user_config_path: vscodeUserConfigPath,
      claude_desktop_config_path: claudeDesktopConfigPath,
      codex_config_path: codexConfigPath,
      vscode_mcp_json: {
        servers: {
          polykit: overHttp ? { type: 'http', url: endpointUrl, headers: { Authorization: `Bearer ${token}` } } : {
            type: 'stdio',
            command: 'node',
            args: [mcpScript],
          },
        },
      },
      antigravity_mcp_json: mcpServersConfig,
      universal_mcp_json: mcpServersConfig,
      claude_code_cli_cmd: overHttp ? `claude mcp add --transport http polykit ${endpointUrl} --header "Authorization: Bearer ${token}"` : `claude mcp add polykit -- node "${mcpScript}"`,
      codex_toml: `[mcp_servers.polykit]\ncommand = "node"\nargs = ["${escapedTomlPath}"]`,
      http_start_cmd: `node "${mcpScript}" --http --port ${port}`,
      npx_launch_cmd:
        enabled && token
          ? `npx -y mcp-remote ${endpointUrl} --header "Authorization: Bearer ${token}"`
          : `npx -y mcp-remote ${endpointUrl}`,
      stdio_launch_cmd: overHttp ? '' : `node "${mcpScript}"`,
    };
  }

  ipcMain.handle('mcp:config', async () => buildMcpConfigPayload());

  ipcMain.handle('mcp:setSettings', async (_, opts = {}) => {
    const patch = {};
    let needsRestart = Boolean(opts?.regenerateToken);
    if (opts && opts.enabled !== undefined) {
      patch.enabled = Boolean(opts.enabled);
      needsRestart = true;
    }
    if (opts && opts.port !== undefined) {
      const p = Number(opts.port);
      if (Number.isInteger(p) && p >= 1024 && p <= 65535) {
        patch.port = p;
        needsRestart = true;
      } else {
        return { success: false, message: 'Port must be an integer between 1024 and 65535.' };
      }
    }
    if (opts && opts.useFreePort === true) {
      patch.port = await findFreePort();
      needsRestart = true;
    }
    if (opts && opts.turbo_mode !== undefined) {
      patch.turbo_mode = Boolean(opts.turbo_mode);
    }
    if (Object.keys(patch).length > 0) {
      store.saveConfig({ mcp: patch });
    }
    const latestCfg = store.loadConfig();
    if (needsRestart || (latestCfg.mcp?.enabled !== false && !mcpRuntime.running)) {
      await syncEmbeddedMcpServer({ regenerateToken: Boolean(opts?.regenerateToken) });
    }
    return buildMcpConfigPayload();
  });

  ipcMain.handle('mcp:activity', async () => {
    const dir = store.getUserDataDir();
    return {
      success: true,
      lastRequestAt: readHeartbeat(dir),
      // Newest first. `ref` is a page id; notes never hold tool input, paths or credentials.
      events: readActivity(dir)
        .slice()
        .reverse()
        .map(({ seq, at, text, open, ref, deckId }) => ({ seq, at, text, open: open || null, pageId: ref || null, deckId: deckId || null })),
    };
  });

  ipcMain.handle('mcp:test', async () => {
    const cfg = store.loadConfig();
    if (cfg.mcp?.enabled === false) {
      return {
        success: false,
        disabled: true,
        message: 'MCP server is disabled. Enable it to test or connect AI apps.',
      };
    }

    if (!mcpRuntime.running) {
      await syncEmbeddedMcpServer();
    }
    if (!mcpRuntime.running) {
      return {
        success: false,
        message: mcpRuntime.error || 'Local MCP server is not running.',
      };
    }

    function parseMcpHttpBody(rawText, contentType) {
      if ((contentType || '').includes('text/event-stream')) {
        for (const line of rawText.split(/\r?\n/)) {
          if (line.startsWith('data:')) {
            const payload = line.slice(5).trim();
            if (payload) return JSON.parse(payload);
          }
        }
        throw new Error('Empty SSE payload from MCP server.');
      }
      return JSON.parse(rawText);
    }

    try {
      const headers = {
        Authorization: `Bearer ${mcpRuntime.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      };
      const initRes = await fetch(mcpRuntime.url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'initialize',
          params: {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'polykit-desktop-test', version: app?.getVersion?.() || APP_VERSION },
          },
        }),
      });
      if (!initRes.ok) {
        return { success: false, message: `MCP server HTTP ${initRes.status}` };
      }
      parseMcpHttpBody(await initRes.text(), initRes.headers.get('content-type'));

      const toolsRes = await fetch(mcpRuntime.url, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/list',
          params: {},
        }),
      });
      if (!toolsRes.ok) {
        return { success: false, message: `MCP tools/list HTTP ${toolsRes.status}` };
      }
      const toolsPayload = parseMcpHttpBody(await toolsRes.text(), toolsRes.headers.get('content-type'));
      const tools = (toolsPayload?.result?.tools || []).map((t) => ({
        name: t.name,
        description: t.description,
      }));
      return {
        success: true,
        endpoint: mcpRuntime.url,
        port: mcpRuntime.port,
        mcpScript: resolveMcpScriptPath(),
        toolCount: tools.length,
        tools,
      };
    } catch (err) {
      return { success: false, message: err?.message || 'MCP HTTP handshake failed.' };
    }
  });
}

module.exports = { register };
