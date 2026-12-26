'use strict';

const { READ_ONLY_ANNOTATIONS } = require('../annotations');
const { registerTool, describeActions } = require('../lib/actionTool');
const { weekOf, weekLabel, holidayOn, outsideTerm } = require('../../shared/classSchedule');

const TOOL_NAMES = Object.freeze(['polykit_timetable']);

const ACTIONS = {
  timetable: { note: 'weekly class timetable (courses, days, times, rooms, instructors) as set up in PolyKit or synced by an addon' },
};

function register(server, ctx) {
  const { readSharedSnapshot } = ctx;

  registerTool(server, {
    name: 'polykit_timetable',
    description: `The student's weekly class timetable from the PolyKit desktop app. Strictly read-only. Inputs (snake_case): \`action\` (required). Returns \`{ source, synced_at, today, data }\`. When the timetable repeats over 2 to 4 weeks, \`data.weeks\` holds their count and names, a meeting's \`weeks\` lists the week numbers it takes place in (without it, every week), and \`today.week\` is the number of the current one. \`data.termStart\`, \`data.termEnd\` and \`data.holidays\` ({ from, to, name }) are days outside which, or on which, no class takes place; \`today.holiday\` names the one today falls in. Actions: ${describeActions(ACTIONS)}.`,
    actions: ACTIONS,
    shape: {},
    annotations: READ_ONLY_ANNOTATIONS,
    run: () => {
      const snap = readSharedSnapshot() || {};
      if (!snap.schedule || !Array.isArray(snap.schedule.courses)) {
        return {
          error: 'No class timetable yet.',
          action_required: 'Open the PolyKit desktop app -> Settings -> Class timetable and add your classes.',
        };
      }
      const now = new Date();
      const today = {
        week: weekOf(snap.schedule, now) || null,
        week_name: weekLabel(snap.schedule, now) || null,
        holiday: holidayOn(snap.schedule, now)?.name || null,
        in_term: !outsideTerm(snap.schedule, now),
      };
      return { source: snap.scheduleSource || 'manual', synced_at: snap.scheduleSyncedAt || null, today, data: snap.schedule };
    },
  });
}

module.exports = { register, TOOL_NAMES };
