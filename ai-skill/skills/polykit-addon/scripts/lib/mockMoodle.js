'use strict';

// A fake Moodle site with sample data, for building addons without a real account.
//   • sample(): the data (dates are relative to now, so deadlines are always upcoming)
//   • respond(wsfunction, params, data): what Moodle's REST API answers
//   • startServer({ port, data }): a local Moodle that PolyKit can sign in to (http://127.0.0.1:<port>)
// The test harness (harness.js) answers api.moodle calls from the same data.
const http = require('http');

const TOKEN = 'mock-token-0123456789abcdef';
const USER = { username: 'student', password: 'student' };

function sample(now = Date.now()) {
  const day = 86400;
  const t = Math.floor(now / 1000);
  const courses = [
    { id: 101, shortname: 'CS2110', fullname: 'Data Structures', displayname: 'Data Structures', summary: 'Lists, trees, graphs.', visible: 1, progress: 45, startdate: t - 40 * day, enddate: t + 60 * day, hidden: false, category: 3, coursecategory: 'Computing' },
    { id: 102, shortname: 'MA2201', fullname: 'Linear Algebra', displayname: 'Linear Algebra', summary: 'Vectors and matrices.', visible: 1, progress: 60, startdate: t - 40 * day, enddate: t + 60 * day, hidden: false, category: 4, coursecategory: 'Mathematics' },
    { id: 103, shortname: 'EN1001', fullname: 'Academic Writing', displayname: 'Academic Writing', summary: 'Essays and reports.', visible: 1, progress: 20, startdate: t - 40 * day, enddate: t + 60 * day, hidden: false, category: 5, coursecategory: 'Languages' },
  ];
  const assignments = [
    { id: 501, cmid: 9001, course: 101, name: 'Linked list lab', duedate: t + 2 * day, allowsubmissionsfromdate: t - 5 * day, intro: '<p>Implement a doubly linked list.</p>', introattachments: [] },
    { id: 502, cmid: 9002, course: 102, name: 'Problem set 4', duedate: t + 5 * day, allowsubmissionsfromdate: t - 3 * day, intro: '<p>Questions 1 to 12.</p>', introattachments: [] },
    { id: 503, cmid: 9003, course: 103, name: 'Essay draft', duedate: t + 9 * day, allowsubmissionsfromdate: t - 1 * day, intro: '<p>1500 words.</p>', introattachments: [] },
  ];
  const events = assignments.map((a, i) => ({
    id: 7001 + i,
    name: `${a.name} is due`,
    modulename: 'assign',
    instance: a.id,
    eventtype: 'due',
    timestart: a.duedate,
    timesort: a.duedate,
    course: { id: a.course, fullname: courses.find((c) => c.id === a.course).fullname, shortname: courses.find((c) => c.id === a.course).shortname },
    url: `https://moodle.example.edu/mod/assign/view.php?id=${a.cmid}`,
    action: { name: 'Add submission', actionable: true },
  }));
  const contents = Object.fromEntries(courses.map((c) => [c.id, [
    { id: c.id * 10, name: 'General', section: 0, visible: 1, summary: '', modules: [
      { id: c.id * 100 + 1, name: 'Announcements', modname: 'forum', instance: c.id * 7, visible: 1, url: `https://moodle.example.edu/mod/forum/view.php?id=${c.id * 100 + 1}` },
      { id: c.id * 100 + 2, name: 'Course outline', modname: 'resource', instance: c.id * 8, visible: 1, url: `https://moodle.example.edu/mod/resource/view.php?id=${c.id * 100 + 2}`,
        contents: [{ type: 'file', filename: 'outline.pdf', filepath: '/', filesize: 2048, fileurl: `https://moodle.example.edu/webservice/pluginfile.php/${c.id}/mod_resource/content/1/outline.pdf`, mimetype: 'application/pdf', timemodified: t - 30 * day }] },
    ] },
    { id: c.id * 10 + 1, name: 'Week 1', section: 1, visible: 1, summary: '<p>Getting started</p>', modules: [
      { id: c.id * 100 + 3, name: 'Week 1 slides', modname: 'resource', instance: c.id * 9, visible: 1, url: `https://moodle.example.edu/mod/resource/view.php?id=${c.id * 100 + 3}`,
        contents: [{ type: 'file', filename: 'week1.pdf', filepath: '/', filesize: 4096, fileurl: `https://moodle.example.edu/webservice/pluginfile.php/${c.id}/mod_resource/content/1/week1.pdf`, mimetype: 'application/pdf', timemodified: t - 20 * day }] },
    ] },
  ]]));
  return {
    siteInfo: { sitename: 'Example University Moodle', username: 'student', firstname: 'Sam', lastname: 'Student', fullname: 'Sam Student', lang: 'en', userid: 42, siteurl: 'https://moodle.example.edu', userpictureurl: '', release: '4.3 (Build: 20231009)', version: '2023100900', functions: [] },
    courses,
    assignments,
    events,
    contents,
    grades: { grades: courses.map((c, i) => ({ courseid: c.id, grade: ['82.00', '74.50', '-'][i], rawgrade: ['82', '74.5', null][i], rank: null })), warnings: [] },
    notifications: [
      { id: 801, subject: 'New grade', text: 'Your grade for Problem set 3 is ready.', fullmessage: 'Your grade for Problem set 3 is ready.', timecreated: t - 3600, read: false, useridfrom: 2, contexturl: 'https://moodle.example.edu/grade/report/user/index.php?id=102' },
    ],
    privateFiles: [
      { contextid: 5, component: 'user', filearea: 'private', itemid: 0, filepath: '/', filename: 'notes.txt', isdir: false, url: 'https://moodle.example.edu/webservice/pluginfile.php/5/user/private/notes.txt', timemodified: t - 86400, filesize: 120 },
      { contextid: 5, component: 'user', filearea: 'private', itemid: 0, filepath: '/', filename: 'cv.pdf', isdir: false, url: 'https://moodle.example.edu/webservice/pluginfile.php/5/user/private/cv.pdf', timemodified: t - 9 * 86400, filesize: 48213 },
      { contextid: 5, component: 'user', filearea: 'private', itemid: 0, filepath: '/Week 1/', filename: 'lab sheet.docx', isdir: false, url: 'https://moodle.example.edu/webservice/pluginfile.php/5/user/private/Week%201/lab%20sheet.docx', timemodified: t - 20 * 86400, filesize: 15872 },
    ],
    // Files uploaded to draft areas (webservice/upload.php), by itemid, until core_user_add_user_private_files.
    drafts: {},
  };
}

/** The answer Moodle gives for one web service function, or a Moodle-style exception. */
function respond(wsfunction, params = {}, data = sample()) {
  const custom = data.functions && data.functions[wsfunction];
  if (custom !== undefined) return typeof custom === 'function' ? custom(params, data) : custom;
  const courseIds = Object.keys(params).filter((k) => /^courseids(\[\d+\]|\.\d+)?$/.test(k)).map((k) => Number(params[k]));
  const pick = (list) => (courseIds.length ? list.filter((x) => courseIds.includes(x.course ?? x.id)) : list);
  switch (wsfunction) {
    case 'core_webservice_get_site_info':
      return data.siteInfo;
    case 'core_enrol_get_users_courses':
      return data.courses;
    case 'core_course_get_enrolled_courses_by_timeline_classification':
      return { courses: data.courses, nextoffset: data.courses.length };
    case 'core_course_get_courses_by_field':
      return { courses: data.courses, warnings: [] };
    case 'mod_assign_get_assignments':
      return { courses: data.courses.map((c) => ({ id: c.id, fullname: c.fullname, shortname: c.shortname, assignments: data.assignments.filter((a) => a.course === c.id) })).filter((c) => !courseIds.length || courseIds.includes(c.id)), warnings: [] };
    case 'mod_assign_get_submission_status':
      return { lastattempt: { submission: { status: 'new' }, gradingstatus: 'notgraded' }, warnings: [] };
    case 'core_calendar_get_action_events_by_timesort':
      return { events: data.events, firstid: data.events[0]?.id || 0, lastid: data.events[data.events.length - 1]?.id || 0 };
    case 'core_calendar_get_calendar_upcoming_view':
      return { events: data.events };
    case 'core_course_get_contents':
      return data.contents[Number(params.courseid)] || [];
    case 'gradereport_overview_get_course_grades':
      return data.grades;
    case 'message_popup_get_popup_notifications':
      return { notifications: data.notifications, unreadcount: data.notifications.filter((n) => !n.read).length };
    case 'core_message_get_unread_notification_count':
      return data.notifications.filter((n) => !n.read).length;
    case 'core_message_get_conversations':
      return { conversations: [] };
    case 'core_files_get_files': {
      // One folder at a time, like Moodle: its files, plus one isdir entry for each folder inside it.
      const fp = String(params.filepath || '/');
      const files = data.privateFiles.filter((f) => f.filepath === fp).map((f) => ({ ...f }));
      const subs = new Set(data.privateFiles.filter((f) => f.filepath !== fp && f.filepath.startsWith(fp)).map((f) => f.filepath.slice(fp.length).split('/')[0]));
      const dirs = [...subs].map((name) => ({ contextid: 5, component: 'user', filearea: 'private', itemid: 0, filepath: `${fp}${name}/`, filename: name, isdir: true, url: '', timemodified: 0 }));
      return { parents: fp === '/' ? [] : [{ contextid: 5, component: 'user', filearea: 'private', itemid: 0, filepath: '/', filename: '' }], files: [...dirs, ...files] };
    }
    case 'core_user_add_user_private_files': {
      const draft = (data.drafts || {})[String(params.draftid)];
      if (!draft) return { exception: 'moodle_exception', errorcode: 'invaliddraftid', message: `No draft area ${params.draftid}: upload a file first (api.moodle.upload returns { itemid }).` };
      for (const f of draft) {
        data.privateFiles = data.privateFiles.filter((x) => !(x.filepath === '/' && x.filename === f.filename)); // same name replaces
        data.privateFiles.push({ contextid: 5, component: 'user', filearea: 'private', itemid: 0, filepath: '/', filename: f.filename, isdir: false, url: `https://moodle.example.edu/webservice/pluginfile.php/5/user/private/${encodeURIComponent(f.filename)}`, timemodified: Math.floor(Date.now() / 1000), filesize: f.filesize });
      }
      delete data.drafts[String(params.draftid)];
      return null;
    }
    case 'core_user_get_private_files_info': {
      const files = data.privateFiles.filter((f) => !f.isdir);
      const size = files.reduce((n, f) => n + (f.filesize || 0), 0);
      return { filecount: files.length, foldercount: new Set(files.map((f) => f.filepath)).size - 1, filesize: size, filesizewithoutreferences: size, warnings: [] };
    }
    case 'mod_quiz_get_quizzes_by_courses':
      return { quizzes: [], warnings: [] };
    case 'mod_forum_get_forums_by_courses':
      return [];
    case 'core_completion_get_course_completion_status':
      return { completionstatus: { completed: false, aggregation: 1, completions: [] }, warnings: [] };
    case 'core_course_get_updates_since':
      return { instances: [], warnings: [] };
    case 'core_badges_get_user_badges':
      return { badges: [], warnings: [] };
    default:
      return { exception: 'webservice_access_exception', errorcode: 'accessexception', message: `The mock Moodle does not have "${wsfunction}". Add an answer for it with: pkaddon mock-moodle --data answers.json ({ "functions": { "${wsfunction}": ... } })` };
  }
  // eslint-disable-next-line no-unreachable
  return pick([]);
}

/** Moodle's "a[0][b]=1" form fields → nested object. */
function parseForm(body) {
  const out = {};
  for (const [k, v] of new URLSearchParams(body)) {
    const keys = k.replace(/\]/g, '').split('[');
    let node = out;
    keys.forEach((key, i) => {
      if (i === keys.length - 1) node[key] = v;
      else node = node[key] = node[key] || (/^\d+$/.test(keys[i + 1]) ? [] : {});
    });
    out[k] = v;
  }
  return out;
}

function startServer({ port = 8765, host = '127.0.0.1', data = sample(), log = () => {} } = {}) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${host}:${port}`);
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const self = `http://${host}:${server.address().port}`;
      const send = (status, obj, type = 'application/json') => {
        res.writeHead(status, { 'content-type': type });
        // Sample links point at this server, so opening or downloading them works.
        res.end(typeof obj === 'string' || Buffer.isBuffer(obj) ? obj : JSON.stringify(obj).split('https://moodle.example.edu').join(self));
      };
      const p = url.pathname.replace(/\/+$/, '');
      if (p === '/login/token.php') {
        const f = { ...Object.fromEntries(url.searchParams), ...parseForm(body) };
        log(`login/token.php username=${f.username}`);
        if (f.username === USER.username && f.password === USER.password) return send(200, { token: TOKEN, privatetoken: null });
        return send(200, { error: 'Invalid login, please try again', errorcode: 'invalidlogin' });
      }
      if (p === '/webservice/rest/server.php') {
        const f = { ...Object.fromEntries(url.searchParams), ...parseForm(body) };
        const fn = f.wsfunction;
        log(`rest ${fn}`);
        if (f.wstoken !== TOKEN) return send(200, { exception: 'moodle_exception', errorcode: 'invalidtoken', message: 'Invalid token - token not found' });
        const params = { ...f };
        delete params.wstoken;
        delete params.wsfunction;
        delete params.moodlewsrestformat;
        try {
          return send(200, respond(fn, params, data));
        } catch (err) {
          return send(200, { exception: 'moodle_exception', errorcode: 'mockerror', message: String(err?.message || err) });
        }
      }
      if (p === '/webservice/upload.php') {
        const f = Object.fromEntries(url.searchParams);
        const raw = Buffer.concat(chunks);
        const filename = (raw.toString('latin1').match(/filename="([^"]+)"/) || [, 'upload.bin'])[1];
        const itemid = Number(f.itemid) > 0 ? Number(f.itemid) : 100000 + Math.floor(Math.random() * 900000);
        data.drafts = data.drafts || {};
        data.drafts[itemid] = [...(data.drafts[itemid] || []), { filename, filesize: raw.length }];
        log(`upload.php ${filename} → draft ${itemid}`);
        return send(200, [{ component: 'user', contextid: 5, filearea: 'draft', filename, filepath: '/', itemid, license: 'unknown', author: 'Sam Student', source: '' }]);
      }
      if (p.startsWith('/webservice/pluginfile.php') || p.startsWith('/pluginfile.php')) {
        log(`file ${p}`);
        return send(200, `Sample file from the mock Moodle: ${p}\n`, 'text/plain; charset=utf-8');
      }
      if (p === '' || p === '/login/index.php') return send(200, '<html><body>Mock Moodle. Sign in from PolyKit.</body></html>', 'text/html; charset=utf-8');
      return send(404, { error: 'Not found in the mock Moodle' });
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ server, url: `http://${host}:${server.address().port}`, token: TOKEN, user: USER }));
  });
}

module.exports = { sample, respond, startServer, parseForm, TOKEN, USER };
