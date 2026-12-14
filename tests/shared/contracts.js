'use strict';
// Single source of truth for the MCP tool surface. Update ONLY here when tools are added/removed.
const EXPECTED_MCP_TOOL_NAMES = Object.freeze([
  'polykit_dashboard_widgets',
  'polykit_moodle_assessments',
  'polykit_moodle_assignments',
  'polykit_moodle_courses',
  'polykit_moodle_materials',
  'polykit_notes_read',
  'polykit_notes_write',
  'polykit_schema_guide',
  'polykit_study_decks',
  'polykit_timetable',
].sort());

const EXPECTED_MCP_TOOL_COUNT = EXPECTED_MCP_TOOL_NAMES.length;

const SAFETY_CRITICAL_TOOLS = Object.freeze({
  // Stays destructive in Turbo Mode.
  destructive: ['polykit_study_decks'],
  // No MCP tool may write to Moodle or the timetable; these are read-only in every mode.
  readOnly: ['polykit_timetable', 'polykit_moodle_courses', 'polykit_moodle_assessments', 'polykit_notes_read', 'polykit_schema_guide'],
});

module.exports = { EXPECTED_MCP_TOOL_NAMES, EXPECTED_MCP_TOOL_COUNT, SAFETY_CRITICAL_TOOLS };
