// Single source of truth for PolyKit's top-level views (UMD: renderer <script> + main-process require()).
// Order = sidebar/workspace order. The renderer view registry (core/viewRegistry.js), the
// toolbar titles, the Ctrl/Cmd+1–6 + Alt+[ / ] workspace cycle, Spotlight view commands,
// and the application-menu accelerators in src/main/topbar.js are all derived from / checked
// against this list (tests/node/m18_renderer_foundation.test.js guards against drift).
(function attachPolyKitViews(global) {
  'use strict';

  const VIEWS = Object.freeze([
    {
      id: 'dashboard',
      title: 'Today',
      accelerator: 'CmdOrCtrl+1',
      workspaceTab: true,
      docPage: 'today-board',
      spotlight: [{ label: 'Today (Dashboard)' }],
    },
    { id: 'tasks', title: 'Tasks', accelerator: 'CmdOrCtrl+2', workspaceTab: true, docPage: 'tasks', spotlight: [{ label: 'Tasks' }] },
    { id: 'calendar', title: 'Calendar', accelerator: 'CmdOrCtrl+3', workspaceTab: true, docPage: 'calendar', spotlight: [{ label: 'Calendar' }] },
    {
      id: 'moodle',
      title: 'Moodle Hub',
      accelerator: 'CmdOrCtrl+4',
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
      accelerator: 'CmdOrCtrl+5',
      workspaceTab: true,
      docPage: 'study-hub',
      spotlight: [{ label: 'Study Hub & Question Banks' }],
    },
    {
      id: 'ide',
      title: 'AI Integration & MCP',
      accelerator: 'CmdOrCtrl+6',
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
