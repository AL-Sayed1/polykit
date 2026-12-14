'use strict';

const assert = require('node:assert/strict');
const { z } = require('zod');

/**
 * Contract schema validators for PolyKit v2.1 E2E assertions.
 */

const ConfigSchema = z.object({
  theme: z.enum(['dark', 'light', 'system']),
  moodle: z.object({
    base_url: z.string(),
    token: z.string(),
    user_info: z.any().nullable(),
  }),
  addons: z.record(z.string(), z.any()),
  notifier: z.object({
    enabled: z.boolean(),
    interval_minutes: z.number().min(1),
    thresholds_hours: z.array(z.number().positive()),
  }),
  topbar: z
    .object({
      enabled: z.boolean(),
      show_next_event: z.boolean(),
    })
    .optional(),
});

const MoodleGradeCourseSchema = z.object({
  course_id: z.number(),
  course_name: z.string(),
  course_shortname: z.string(),
  course_total: z.any().nullable(),
  items: z.array(z.any()),
});

const MoodleNotificationsSchema = z.object({
  unread_notifications_count: z.number().int().min(0),
  unread_conversations_count: z.number().int().min(0).optional(),
  notifications: z.array(z.any()).optional(),
  conversations: z.array(z.any()),
});

const MoodleCourseSchema = z.object({
  id: z.number(),
  shortname: z.string(),
  fullname: z.string(),
  is_active: z.boolean().optional(),
});

const MoodleAssignmentSchema = z.object({
  id: z.number(),
  course_id: z.number(),
  name: z.string(),
  duedate: z.number(),
  nosubmissions: z.boolean(),
  attachments: z.array(z.any()),
});

const MoodleQuizSchema = z.object({
  id: z.number(),
  course: z.number().optional(),
  course_id: z.number().optional(),
  name: z.string(),
  timeopen: z.number().optional(),
  timeclose: z.number().optional(),
  timelimit: z.number().optional(),
  attempts: z.number().optional(),
});

const McpDashboardSchema = z.object({
  user: z.any(),
  stats: z.object({
    active_courses: z.number().int().min(0),
    total_courses: z.number().int().min(0),
    due_48h: z.number().int().min(0),
    due_this_week: z.number().int().min(0),
    upcoming_unsubmitted: z.number().int().min(0),
    announcements_count: z.number().int().min(0),
  }),
  upcoming_assignments: z.array(z.any()),
  upcoming_events: z.array(z.any()),
  recent_announcements: z.array(z.any()),
  active_courses: z.array(z.any()),
});

const McpConfigPayloadSchema = z.object({
  success: z.literal(true),
  mcp_script: z.string().min(1),
  vscode_mcp_json: z.object({
    servers: z.object({
      polykit: z.object({
        type: z.literal('stdio'),
        command: z.string().min(1),
        args: z.array(z.string().min(1)).min(1),
      }),
    }),
  }),
  antigravity_mcp_json: z.object({
    mcpServers: z.object({
      polykit: z.object({
        command: z.string().min(1),
        args: z.array(z.string().min(1)).min(1),
      }),
    }),
  }),
});

function runSchema(schema, data) {
  const parsed = schema.safeParse(data);
  if (parsed.success) {
    return { valid: true, errors: [], data: parsed.data };
  }
  const errors = parsed.error.issues.map((i) => `${i.path.join('.') || '<root>'}: ${i.message}`);
  return { valid: false, errors };
}

function assertValidConfig(data) {
  const res = runSchema(ConfigSchema, data);
  assert.equal(res.valid, true, `Invalid config schema: ${res.errors.join('; ')}`);
  return res.data;
}

function assertValidMoodleCourses(courses) {
  assert.ok(Array.isArray(courses), 'courses must be an array');
  for (const c of courses) {
    const res = runSchema(MoodleCourseSchema, c);
    assert.equal(res.valid, true, `Invalid Moodle course: ${res.errors.join('; ')}`);
  }
  return courses;
}

function assertValidMoodleAssignments(assignments) {
  assert.ok(Array.isArray(assignments), 'assignments must be an array');
  for (const a of assignments) {
    const res = runSchema(MoodleAssignmentSchema, a);
    assert.equal(res.valid, true, `Invalid Moodle assignment: ${res.errors.join('; ')}`);
  }
  return assignments;
}

function assertValidMoodleQuizzes(quizzes) {
  assert.ok(Array.isArray(quizzes), 'quizzes must be an array');
  for (const q of quizzes) {
    const res = runSchema(MoodleQuizSchema, q);
    assert.equal(res.valid, true, `Invalid Moodle quiz: ${res.errors.join('; ')}`);
  }
  return quizzes;
}

function assertValidMoodleGrades(grades) {
  assert.ok(Array.isArray(grades), 'grades must be an array');
  for (const g of grades) {
    const res = runSchema(MoodleGradeCourseSchema, g);
    assert.equal(res.valid, true, `Invalid Moodle grade entry: ${res.errors.join('; ')}`);
  }
  return grades;
}

function assertValidMoodleNotifications(data) {
  const res = runSchema(MoodleNotificationsSchema, data);
  assert.equal(res.valid, true, `Invalid Moodle notifications schema: ${res.errors.join('; ')}`);
  return res.data;
}

function assertValidMoodleIcs(icsText) {
  assert.equal(typeof icsText, 'string');
  assert.match(icsText, /BEGIN:VCALENDAR/);
  assert.match(icsText, /END:VCALENDAR/);
  assert.match(icsText, /BEGIN:VEVENT/);
  return icsText;
}

function assertValidMcpDashboard(payload) {
  const res = runSchema(McpDashboardSchema, payload);
  assert.equal(res.valid, true, `Invalid MCP dashboard payload: ${res.errors.join('; ')}`);
  return res.data;
}

function assertValidMcpConfig(payload) {
  const res = runSchema(McpConfigPayloadSchema, payload);
  assert.equal(res.valid, true, `Invalid MCP config payload: ${res.errors.join('; ')}`);
  assert.ok(!/app\.asar(?!\.unpacked)/i.test(payload.mcp_script), 'mcp_script must not point inside app.asar');
  return res.data;
}

module.exports = {
  ConfigSchema,
  MoodleCourseSchema,
  MoodleAssignmentSchema,
  MoodleQuizSchema,
  MoodleGradeCourseSchema,
  MoodleNotificationsSchema,
  McpDashboardSchema,
  McpConfigPayloadSchema,
  runSchema,
  assertValidConfig,
  assertValidMoodleCourses,
  assertValidMoodleAssignments,
  assertValidMoodleQuizzes,
  assertValidMoodleGrades,
  assertValidMoodleNotifications,
  assertValidMoodleIcs,
  assertValidMcpDashboard,
  assertValidMcpConfig,
};
