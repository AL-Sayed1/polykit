'use strict';

// Runs PolyKit's real Moodle client against the skill's mock Moodle and records what each read method returns,
// so the addon test harness answers api.moodle.<method>() with the same shapes PolyKit gives addons.
const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const SKILL = path.join(ROOT, 'ai-skill', 'skills', 'polykit-addon');

// Method → arguments to call it with (ids from the mock data set).
const CALLS = {
  getSiteInfo: [],
  getCourses: [],
  getEnrolledCoursesOverview: [],
  getAssignments: [],
  getSubmissionStatus: [501],
  getUpcomingEvents: [30],
  getCourseContents: [101],
  getGrades: [],
  getGradeOverview: [],
  getNotificationsAndMessages: [],
  getAnnouncements: [],
  getDashboardSummary: [],
  getQuizzes: [],
  getUserBadges: [],
  getRecentUpdates: [],
  getCourseCompletion: [101],
  getCourseForums: [101],
  searchMaterials: ['week'],
  searchFiles: [''],
};

async function collect({ now = Date.UTC(2026, 8, 7, 9, 0, 0) } = {}) {
  const Mock = require(path.join(SKILL, 'scripts', 'lib', 'mockMoodle.js'));
  const { createConfigStore } = require(path.join(ROOT, 'src', 'services', 'configStore.js'));
  const MoodleClient = require(path.join(ROOT, 'src', 'services', 'moodleClient.js'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-samples-'));
  const { server, url, token } = await Mock.startServer({ port: 0, data: Mock.sample(now) });
  try {
    const store = createConfigStore({ configPath: path.join(dir, 'config.json'), safeStorage: null });
    store.saveConfig({ moodle: { base_url: url, token } });
    const Client = MoodleClient.MoodleClient || MoodleClient;
    const client = new Client({ configStore: store, minRequestIntervalMs: 0 });
    const out = {};
    for (const [name, args] of Object.entries(CALLS)) {
      if (typeof client[name] !== 'function') continue;
      try {
        const value = await Promise.race([client[name](...args), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))]);
        out[name] = JSON.parse(JSON.stringify(value === undefined ? null : value).split(url).join('https://moodle.example.edu'));
      } catch (err) {
        out[name] = { $error: String(err && err.message || err) };
      }
    }
    return out;
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

module.exports = { collect, CALLS };

if (require.main === module) {
  collect().then((s) => console.log(JSON.stringify(s, null, 2).slice(0, 4000)));
}
