'use strict';
// Single source of truth for the MCP tool surface (derived from src/shared/mcpCatalog.js).
const {
  MCP_TOOL_NAMES,
  MCP_TOOL_COUNT,
  SAFETY_CRITICAL_TOOLS,
} = require('../../src/shared/mcpCatalog');

const EXPECTED_MCP_TOOL_NAMES = MCP_TOOL_NAMES;
const EXPECTED_MCP_TOOL_COUNT = MCP_TOOL_COUNT;

module.exports = { EXPECTED_MCP_TOOL_NAMES, EXPECTED_MCP_TOOL_COUNT, SAFETY_CRITICAL_TOOLS };
