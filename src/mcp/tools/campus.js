'use strict';

const { READ_ONLY_ANNOTATIONS } = require('../annotations');
const { registerTool, describeActions } = require('../lib/actionTool');

const TOOL_NAMES = Object.freeze(['polykit_timetable']);

const ACTIONS = {
  timetable: { note: 'weekly class timetable (courses, days, times, rooms, instructors) as set up in PolyKit or synced by an addon' },
};

function register(server, ctx) {
  const { readCampusSnapshot } = ctx;

  registerTool(server, {
    name: 'polykit_timetable',
    description: `The student's weekly class timetable from the PolyKit desktop app. Strictly read-only. Inputs (snake_case): \`action\` (required). Returns \`{ source, synced_at, data }\`. Actions: ${describeActions(ACTIONS)}.`,
    actions: ACTIONS,
    shape: {},
    annotations: READ_ONLY_ANNOTATIONS,
    run: () => {
      const snap = readCampusSnapshot() || {};
      if (!snap.schedule || !Array.isArray(snap.schedule.courses)) {
        return {
          error: 'No class timetable yet.',
          action_required: 'Open the PolyKit desktop app -> Settings -> Class timetable and add your classes (or install your campus addon).',
        };
      }
      return { source: snap.scheduleSource || 'manual', synced_at: snap.scheduleSyncedAt || null, data: snap.schedule };
    },
  });
}

module.exports = { register, TOOL_NAMES };
