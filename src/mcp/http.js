'use strict';

const http = require('http');
const path = require('path');
const { DEFAULT_MCP_PORT } = require('../shared/projectMeta');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const configStore = require('../services/configStore');
const { getSharedDownloadContext, getDefaultClient, getDefaultDownloadsDir } = require('./context');
const { createPolykitMcpServer, listRegisteredToolNames } = require('./createServer');

const { getConfigPath } = configStore;

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        const err = new Error('Payload too large');
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        const err = new Error('Invalid JSON body');
        err.statusCode = 400;
        reject(err);
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function isLoopbackHostName(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^[|]$/g, '');
  return h === 'localhost' || h === '127.0.0.1' || h === '::1' || h.endsWith('.localhost');
}

function isAllowedOrigin(origin) {
  if (origin === undefined || origin === null || origin === '') return true;
  const raw = String(origin).trim();
  if (raw === 'null') return true;
  try {
    const u = new URL(raw);
    return (u.protocol === 'http:' || u.protocol === 'https:') && isLoopbackHostName(u.hostname);
  } catch {
    return false;
  }
}

function isAllowedHostHeader(hostHeader) {
  if (!hostHeader) return true;
  try {
    return isLoopbackHostName(new URL(`http://${hostHeader}`).hostname);
  } catch {
    return false;
  }
}

function setCorsHeaders(res, origin) {
  res.setHeader('Access-Control-Allow-Origin', origin && origin !== 'null' ? String(origin) : '*');
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, mcp-session-id, mcp-protocol-version'
  );
}

function sendJsonResponse(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

async function startHttpServer({ port = DEFAULT_MCP_PORT, host = '127.0.0.1', token = '', deps = {}, silent = false } = {}) {
  const bindHost = host || '127.0.0.1';
  const bearerExpected = token ? `Bearer ${token}` : '';
  const serverDataDir = deps.dataDir
    ? path.resolve(deps.dataDir)
    : typeof configStore.getUserDataDir === 'function'
      ? path.resolve(configStore.getUserDataDir())
      : path.dirname(path.resolve(getConfigPath()));
  const sharedCtx = getSharedDownloadContext(
    deps.client || getDefaultClient(),
    deps.getDefaultDownloadsDir || getDefaultDownloadsDir,
    { ...deps, dataDir: serverDataDir }
  );
  const sharedDeps = {
    ...deps,
    dataDir: serverDataDir,
    offlineVault: sharedCtx.offlineVault,
    downloadManager: sharedCtx.downloadManager,
  };

  const toolNames = listRegisteredToolNames(createPolykitMcpServer(sharedDeps));

  const httpServer = http.createServer(async (req, res) => {
    // DNS-rebinding / cross-site protection: only loopback hosts and origins may talk to the server.
    if (!isAllowedHostHeader(req.headers.host) || !isAllowedOrigin(req.headers.origin)) {
      sendJsonResponse(res, 403, { error: 'Forbidden: non-loopback Host or Origin.' });
      return;
    }
    setCorsHeaders(res, req.headers.origin);

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const reqUrl = new URL(req.url || '/', `http://${bindHost}`);
    if (req.method === 'GET' && reqUrl.pathname === '/health') {
      const toolCount = toolNames.length;
      sendJsonResponse(res, 200, {
        ok: true,
        server: 'PolyKit',
        transport: 'streamable-http',
        tools: toolCount,
      });
      return;
    }

    if (reqUrl.pathname !== '/mcp' && reqUrl.pathname !== '/') {
      sendJsonResponse(res, 404, { error: 'Not found' });
      return;
    }

    if (bearerExpected) {
      const authHeader = String(req.headers.authorization || '');
      if (authHeader !== bearerExpected) {
        sendJsonResponse(res, 401, { error: 'Unauthorized' });
        return;
      }
    }

    try {
      let parsedBody;
      if (req.method === 'POST') {
        parsedBody = await readJsonBody(req);
      }

      const reqServer = createPolykitMcpServer(sharedDeps);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });

      res.on('close', () => {
        transport.close().catch(() => {});
        reqServer.close().catch(() => {});
      });

      await reqServer.connect(transport);
      await transport.handleRequest(req, res, parsedBody);
    } catch (err) {
      if (!res.headersSent) {
        const statusCode = err?.statusCode || 500;
        sendJsonResponse(res, statusCode, { error: err?.message || 'Internal server error' });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  await new Promise((resolve, reject) => {
    const onError = (err) => {
      httpServer.off('error', onError);
      reject(err);
    };
    httpServer.once('error', onError);
    httpServer.listen(port, bindHost, () => {
      httpServer.off('error', onError);
      resolve();
    });
  });

  const addr = httpServer.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const endpointUrl = `http://${bindHost}:${actualPort}/mcp`;
  if (!silent) {
    console.error(`PolyKit MCP Streamable HTTP listening on ${endpointUrl}`);
  }
  return { httpServer, port: actualPort, url: endpointUrl };
}


module.exports = { startHttpServer, readJsonBody, isAllowedOrigin, isAllowedHostHeader };
