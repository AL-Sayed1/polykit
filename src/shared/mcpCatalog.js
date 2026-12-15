// Single source of truth for PolyKit's built-in MCP tools (UMD: browser <script> + Node require()).
// Consumed by features/mcp/workspace.js, Help docs, showcase demos, and tests/shared/contracts.js.
(function attachPolyKitMcpCatalog(global) {
  'use strict';

  const MCP_TIERS = Object.freeze([
    Object.freeze({
      id: 'readOnly',
      title: 'Read-Only Moodle & Timetable',
      description: 'Courses, deadlines, grades, files and your class timetable. Nothing is ever submitted or changed there; downloads are saved to this computer.',
    }),
    Object.freeze({
      id: 'notes',
      title: 'ID-Scoped PolyNotebooks',
      description: 'Creates new notebooks and pages. Reads or edits an existing one only by the ID you give with Copy ID ▾. No browsing, searching or deleting of notes.',
    }),
    Object.freeze({
      id: 'build',
      title: 'Decks & Bento Widgets',
      description: 'Creates Study Hub decks; reads or edits an existing deck only by its ID. New Today widgets wait for your approval.',
    }),
  ]);

  const MCP_TOOLS = Object.freeze([
    Object.freeze({
      name: 'polykit_moodle_courses',
      tier: 'readOnly',
      safety: 'readOnly',
      tileDesc: 'Courses, dashboard, announcements & messages',
      helpDesc: 'Your courses, upcoming deadlines, announcements and unread notifications.',
      changes: 'Nothing',
    }),
    Object.freeze({
      name: 'polykit_moodle_assignments',
      tier: 'readOnly',
      safety: 'write',
      tileDesc: 'Deadlines, briefs & starter files',
      helpDesc: 'Assignments with due dates and submission status. Opening one also downloads its starter files.',
      changes: 'Files on your computer',
    }),
    Object.freeze({
      name: 'polykit_moodle_materials',
      tier: 'readOnly',
      safety: 'write',
      tileDesc: 'Search, read & download course files',
      helpDesc: 'Lists, searches, reads and downloads course files.',
      changes: 'Files on your computer',
    }),
    Object.freeze({
      name: 'polykit_moodle_assessments',
      tier: 'readOnly',
      safety: 'readOnly',
      tileDesc: 'Quiz windows & grades',
      helpDesc: 'Quiz dates and attempts, and your Moodle grades.',
      changes: 'Nothing',
    }),
    Object.freeze({
      name: 'polykit_timetable',
      tier: 'readOnly',
      safety: 'readOnly',
      tileDesc: 'Your weekly class timetable',
      helpDesc: 'Your class timetable for the week or one day, from Settings or an addon.',
      changes: 'Nothing',
    }),
    Object.freeze({
      name: 'polykit_notes_read',
      tier: 'notes',
      safety: 'readOnly',
      tileDesc: 'Read the one page whose ID you copied',
      helpDesc: 'Reads one notebook page by its ID.',
      changes: 'Nothing',
    }),
    Object.freeze({
      name: 'polykit_notes_write',
      tier: 'notes',
      safety: 'write',
      tileDesc: 'Add notebooks & pages; edit a page by its ID',
      helpDesc: 'Makes notebooks and pages, and edits a page by its ID.',
      changes: 'Your notes',
    }),
    Object.freeze({
      name: 'polykit_study_decks',
      tier: 'build',
      safety: 'destructive',
      tileDesc: 'Create decks; read & edit a deck by its ID',
      helpDesc: 'Makes decks, and reads, edits or deletes a deck by its ID.',
      changes: 'Your decks',
    }),
    Object.freeze({
      name: 'polykit_dashboard_widgets',
      tier: 'build',
      safety: 'write',
      tileDesc: 'Build Today widgets; you add & approve them',
      helpDesc: 'Lists and saves Today widgets.',
      changes: 'Your widgets',
    }),
    Object.freeze({
      name: 'polykit_schema_guide',
      tier: 'build',
      safety: 'readOnly',
      tileDesc: 'How to write notes, cards & widgets',
      helpDesc: 'A how-to for writing notes, cards and widgets. Holds none of your data.',
      changes: 'Nothing',
    }),
  ]);

  const MCP_TOOL_NAMES = Object.freeze(MCP_TOOLS.map((t) => t.name).sort());
  const MCP_TOOL_COUNT = MCP_TOOLS.length;
  const SAFETY_CRITICAL_TOOLS = Object.freeze({
    destructive: Object.freeze(MCP_TOOLS.filter((t) => t.safety === 'destructive').map((t) => t.name)),
    readOnly: Object.freeze(MCP_TOOLS.filter((t) => t.safety === 'readOnly').map((t) => t.name)),
  });

  const api = Object.freeze({
    MCP_TIERS,
    MCP_TOOLS,
    MCP_TOOL_NAMES,
    MCP_TOOL_COUNT,
    SAFETY_CRITICAL_TOOLS,
  });

  global.PolyKitMcpCatalog = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
