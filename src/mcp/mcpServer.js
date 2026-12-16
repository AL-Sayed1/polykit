#!/usr/bin/env node
/**
 * PolyKit MCP Server (Node.js stdio / Streamable HTTP) - entry point.
 * Plugs your Moodle coursework, study decks and notes (plus tools from installed addons)
 * into Antigravity, VS Code (GitHub Copilot) and other MCP clients.
 * Zero manual startup required — launched automatically on-demand by your IDE.
 *
 * Tool definitions live in ./tools/*.js (listed in ./toolManifest.js); this file only
 * parses CLI args, runs the stdio/HTTP transports, and re-exports the public surface.
 * Requiring it performs no filesystem I/O.
 */

const crypto = require('crypto');
const { DEFAULT_MCP_PORT } = require('../shared/projectMeta');
const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
const { extractMaterialText } = require('../services/documentExtractor');
const { resolveCustomDestDir } = require('./lib/common');
const { getDefaultClient, getDefaultDownloadsDir } = require('./context');
const { createPolykitMcpServer, listRegisteredToolNames } = require('./createServer');
const { startHttpServer } = require('./http');
const contentContext = require('../services/content/context');

let _stdioServer = null;

function getStdioServer() {
  if (!_stdioServer) _stdioServer = createPolykitMcpServer();
  return _stdioServer;
}

function parseCliArgs(argv = process.argv.slice(2)) {
  let httpMode = false;
  let port = Number(process.env.POLYKIT_MCP_PORT) || DEFAULT_MCP_PORT;
  let token = process.env.POLYKIT_MCP_TOKEN ? String(process.env.POLYKIT_MCP_TOKEN) : '';
  let insecureNoToken = false;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = String(argv[i] || '');
    if (arg === '--http') {
      httpMode = true;
    } else if (arg === '--insecure-no-token') {
      insecureNoToken = true;
    } else if (arg === '--port' && i + 1 < argv.length) {
      const parsed = Number(argv[i + 1]);
      if (Number.isFinite(parsed) && parsed >= 0) port = parsed;
      i += 1;
    } else if (arg.startsWith('--port=')) {
      const parsed = Number(arg.slice('--port='.length));
      if (Number.isFinite(parsed) && parsed >= 0) port = parsed;
    } else if (arg === '--token' && i + 1 < argv.length) {
      token = String(argv[i + 1] || '');
      i += 1;
    } else if (arg.startsWith('--token=')) {
      token = String(arg.slice('--token='.length) || '');
    }
  }

  return { httpMode, port, token, insecureNoToken };
}

async function main() {
  // Outside the desktop app addons' beforeSave checks cannot run; the change journal records that.
  contentContext.setProcessDefault({ origin: 'mcp', checked: false });
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.httpMode) {
    let token = opts.token;
    if (!token && !opts.insecureNoToken) {
      token = crypto.randomBytes(24).toString('hex');
      console.error(
        `[PolyKit MCP] No --token supplied; generated an ephemeral bearer token for this session: ${token}
` +
          '[PolyKit MCP] Pass --token <value> to choose your own, or --insecure-no-token to disable authentication (not recommended).'
      );
    }
    try {
      await startHttpServer({ port: opts.port, host: '127.0.0.1', token });
    } catch (err) {
      if (err?.code === 'EADDRINUSE') {
        console.error(
          `PolyKit MCP Streamable HTTP failed to bind 127.0.0.1:${opts.port} (port already in use by another PolyKit instance or process).`
        );
      }
      throw err;
    }
    return;
  }
  const transport = new StdioServerTransport();
  await getStdioServer().connect(transport);
}

if (require.main === module) {
  process.stdout?.on('error', (err) => {
    if (err?.code !== 'EPIPE') {
      console.error('[PolyKit MCP] stdout error:', err?.message || err);
    }
  });
  process.stderr?.on('error', () => {});
  process.on('unhandledRejection', (reason) => {
    console.error('[PolyKit MCP] Unhandled rejection:', reason?.stack || reason);
  });
  process.on('uncaughtException', (err) => {
    console.error('[PolyKit MCP] Uncaught exception:', err?.stack || err);
  });

  main().catch((err) => {
    console.error('PolyKit MCP fatal error:', err?.stack || err);
    process.exit(1);
  });
}

module.exports = {
  get server() {
    return getStdioServer();
  },
  createPolykitMcpServer,
  listRegisteredToolNames,
  startHttpServer,
  parseCliArgs,
  extractMaterialText,
  resolveCustomDestDir,
  get client() {
    return getDefaultClient();
  },
  getDefaultDownloadsDir,
};
