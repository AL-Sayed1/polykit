'use strict';

/**
 * CommonJS --require hook for child processes (e.g., src/mcp/mcpServer.js).
 * Reads POLYKIT_MOCK_REWRITE_MAP and installs fetchRewriter before app code loads.
 */

const { installFetchRewriter } = require('./fetchRewriter');

if (process.env.POLYKIT_MOCK_REWRITE_MAP) {
  const rewriteMap = JSON.parse(process.env.POLYKIT_MOCK_REWRITE_MAP);
  const rawBlock = process.env.POLYKIT_MOCK_BLOCK_EXTERNAL;
  const blockExternal = rawBlock === undefined ? true : !['0', 'false', 'no'].includes(String(rawBlock).toLowerCase());
  installFetchRewriter(rewriteMap, { blockExternal });
}
