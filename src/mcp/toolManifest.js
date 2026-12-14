'use strict';

// Single source of truth for which tool modules exist. To add a tool: add it to (or create) a module under
// src/mcp/tools/, list the module here, and update EXPECTED_MCP_TOOL_NAMES in tests/shared/contracts.js.
const moodle = require('./tools/moodle');
const materials = require('./tools/materials');
const campus = require('./tools/campus');
const study = require('./tools/study');
const dashboard = require('./tools/dashboard');
const guide = require('./tools/guide');
const notes = require('./tools/notes');

const TOOL_MODULES = Object.freeze([moodle, materials, campus, study, dashboard, guide, notes]);
const ALL_TOOL_NAMES = Object.freeze(TOOL_MODULES.flatMap((m) => m.TOOL_NAMES));

module.exports = { TOOL_MODULES, ALL_TOOL_NAMES };
