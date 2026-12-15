// Single source of truth for PolyKit's top-level views (UMD: renderer <script> + main-process require()).
// Order = the sidebar's default order. The renderer view registry (core/viewRegistry.js), the
// toolbar titles, Spotlight view commands and the application menu in src/main/topbar.js are all
// derived from / checked against this list (tests/node/m18_renderer_foundation.test.js guards against drift).
// Workspace pages have no fixed keys: Mod+1 to Mod+9 open the sidebar's pages in the order it shows them
// (nav.page1–9 in src/shared/shortcuts.js), so the keys follow what people arrange in Customize on Today.
(function attachPolyKitViews(global) {
  'use strict';

  const VIEWS = Object.freeze([
    {
      id: 'dashboard',
      title: 'Today',
      workspaceTab: true,
      docPage: 'today-board',
      spotlight: [{ label: 'Today (Dashboard)' }],
    },
    { id: 'tasks', title: 'Tasks', workspaceTab: true, docPage: 'tasks', spotlight: [{ label: 'Tasks' }] },
    { id: 'calendar', title: 'Calendar', workspaceTab: true, docPage: 'calendar', spotlight: [{ label: 'Calendar' }] },
    {
      id: 'moodle',
      title: 'Moodle Hub',
      workspaceTab: true,
      docPage: 'moodle-courses',
      // Moodle lives outside #workspace-scroll (its own full-height container).
      standalone: true,
      spotlight: [
        { label: 'Moodle Assignments', moodleTab: 'assignments' },
        { label: 'Moodle Course Materials', moodleTab: 'courses' },
        { label: 'Moodle Quizzes', moodleTab: 'quizzes' },
        { label: 'Moodle Grades', moodleTab: 'grades' },
      ],
    },
    {
      id: 'study',
      title: 'Study Hub',
      workspaceTab: true,
      docPage: 'study-hub',
      spotlight: [{ label: 'Study Hub & Question Banks' }],
    },
    {
      id: 'ide',
      title: 'AI Integration & MCP',
      workspaceTab: true,
      docPage: 'ai-mcp',
      spotlight: [{ label: 'AI Integration & MCP' }],
    },
    {
      id: 'settings',
      title: 'Settings',
      accelerator: 'CmdOrCtrl+,',
      workspaceTab: false,
      docPage: 'settings',
      spotlight: [{ label: 'Settings & Accounts' }],
    },
    {
      id: 'help',
      title: 'Help & Guide',
      accelerator: 'CmdOrCtrl+/',
      workspaceTab: false,
      docPage: 'welcome',
      spotlight: [{ label: 'Help & Power Guide' }],
    },
  ].map((v) => Object.freeze(v)));

  const api = {
    VIEWS,
    VIEW_IDS: Object.freeze(VIEWS.map((v) => v.id)),
    WORKSPACE_TAB_ORDER: Object.freeze(VIEWS.filter((v) => v.workspaceTab).map((v) => v.id)),
    getView(id) {
      return VIEWS.find((v) => v.id === id) || null;
    },
  };

  global.PolyKitViews = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
