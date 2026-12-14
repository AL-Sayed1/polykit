const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { MoodleClient, htmlToCleanText } = require('../../src/services/moodleClient');
const { DeadlineNotifier } = require('../../src/services/notifier');

test('htmlToCleanText formats paragraphs and list items cleanly', () => {
  const out = htmlToCleanText('<p>Hello <b>World</b></p><ul><li>Item 1</li><li>Item 2</li></ul>');
  assert.match(out, /Hello World/);
  assert.match(out, /- Item 1/);
  assert.match(out, /- Item 2/);
});

test('MoodleClient resolves team and individual submission statuses without Unknown', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-'));
  const client = new MoodleClient(path.join(tmp, 'cfg.json'));
  client.config.token = 'test-token';

  client.call = async (fn) => {
    if (fn === 'mod_assign_get_submission_status') {
      return {
        lastattempt: {
          teamsubmission: { status: 'submitted', timemodified: 1700000000, plugins: [] },
          gradingstatus: 'notgraded',
        },
      };
    }
    return {};
  };

  const st = await client.getSubmissionStatus(12345);
  assert.equal(st.status, 'submitted');
  assert.equal(st.is_team, true);
  assert.equal(st.grading_status, 'notgraded');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('DeadlineNotifier triggers once per threshold and skips submitted assignments', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-n-'));
  const client = new MoodleClient(path.join(tmp, 'cfg.json'));
  client.config.token = 'tok';
  const nowSec = Date.now() / 1000;

  client.getAssignments = async () => [
    {
      id: 901,
      course_shortname: 'IT6011',
      name: 'Lab 5',
      duedate: Math.floor(nowSec + 4 * 3600),
      duedate_formatted: '2026-11-28 16:00',
      nosubmissions: false,
      submission_status: { status: 'new' },
    },
    {
      id: 902,
      course_shortname: 'IT6012',
      name: 'Already Done',
      duedate: Math.floor(nowSec + 2 * 3600),
      duedate_formatted: '2026-11-28 14:00',
      nosubmissions: false,
      submission_status: { status: 'submitted' },
    },
  ];

  const fired = [];
  const notifier = new DeadlineNotifier(client, {
    statePath: path.join(tmp, 'state.json'),
    notifyFn: (t, b) => fired.push({ t, b }),
  });

  const first = await notifier.checkOnce(true);
  assert.equal(first.length, 1);
  assert.equal(first[0].key, '901:6');
  assert.equal(fired.length, 1);

  const second = await notifier.checkOnce(true);
  assert.equal(second.length, 0);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('MoodleClient.getCourses treats stale rollover enddate < startdate as active while filtering legitimately ended courses', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-c-'));
  const client = new MoodleClient(path.join(tmp, 'cfg.json'));
  client.config.token = 'tok';
  client.config.user_info = { userid: 101 };

  const nowSec = Math.floor(Date.now() / 1000);
  client.call = async (fn) => {
    if (fn === 'core_enrol_get_users_courses') {
      return [
        {
          id: 1185,
          shortname: 'IT6012',
          fullname: 'IT6012 - Web Fundamentals',
          startdate: nowSec - 10 * 86400,
          enddate: nowSec - 120 * 86400, // stale rollover enddate earlier than startdate
        },
        {
          id: 1920,
          shortname: 'OLD101',
          fullname: 'Old Completed Course',
          startdate: nowSec - 200 * 86400,
          enddate: nowSec - 90 * 86400, // valid enddate > startdate, >60 days old
        },
        {
          id: 585,
          shortname: 'IT6011',
          fullname: 'IT6011 - Info Security',
          startdate: nowSec - 10 * 86400,
          enddate: 0,
        },
      ];
    }
    return [];
  };

  const courses = await client.getCourses(true);
  const byShort = new Map(courses.map((c) => [c.shortname, c]));
  assert.equal(byShort.get('IT6012').is_active, true);
  assert.equal(byShort.get('IT6011').is_active, true);
  assert.equal(byShort.get('OLD101').is_active, false);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('MoodleClient.searchMaterials filters by keyword tokens and courseCode', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-sm-'));
  const client = new MoodleClient(path.join(tmp, 'cfg.json'));
  client.config.token = 'tok';
  client.config.user_info = { userid: 101 };

  client.call = async (fn, params) => {
    if (fn === 'core_enrol_get_users_courses') {
      return [
        { id: 1, shortname: 'IT6012', fullname: 'IT6012 - Web Fundamentals', startdate: 0, enddate: 0 },
        { id: 2, shortname: 'IT6011', fullname: 'IT6011 - Info Security', startdate: 0, enddate: 0 },
      ];
    }
    if (fn === 'core_course_get_contents' && Number(params.courseid) === 1) {
      return [
        {
          id: 10,
          name: 'Week 2: CSS Grid',
          modules: [
            {
              id: 100,
              name: 'Lecture 2 Slides',
              modname: 'resource',
              url: 'https://example.test/mod/100',
              contents: [{ type: 'file', filename: 'css-grid-slides.pdf', mimetype: 'application/pdf', fileurl: 'https://example.test/f/1' }],
            },
          ],
        },
      ];
    }
    if (fn === 'core_course_get_contents' && Number(params.courseid) === 2) {
      return [
        {
          id: 20,
          name: 'Week 1: Threat Modeling',
          modules: [
            {
              id: 200,
              name: 'Lecture 1 Slides',
              modname: 'resource',
              url: 'https://example.test/mod/200',
              contents: [{ type: 'file', filename: 'threats.pdf', mimetype: 'application/pdf', fileurl: 'https://example.test/f/2' }],
            },
          ],
        },
      ];
    }
    return [];
  };

  const allSlides = await client.searchMaterials('slides');
  assert.equal(allSlides.count, 2);

  const webOnly = await client.searchMaterials('slides', { courseCode: 'IT6012' });
  assert.equal(webOnly.count, 1);
  assert.equal(webOnly.matches[0].course_shortname, 'IT6012');
  assert.equal(webOnly.matches[0].files[0].filename, 'css-grid-slides.pdf');

  const emptyQueryCourse = await client.searchMaterials('', { courseCode: 'IT6011' });
  assert.equal(emptyQueryCourse.count, 1);
  assert.equal(emptyQueryCourse.matches[0].module_name, 'Lecture 1 Slides');

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('MCP downloads stay inside the downloads dir, and the download queue retries and gives up cleanly', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-bulk-'));
  const dlRoot = path.join(tmp, 'downloads');
  const { createPolykitMcpServer } = require('../../src/mcp/mcpServer');

  const fakeClient = {
    isAuthenticated: true,
    reloadConfig: () => {},
    getCourses: async () => [
      { id: 1, shortname: 'IT6012', fullname: 'IT6012 - Web Fundamentals', is_active: true },
    ],
    getCourseContents: async () => [
      {
        id: 10,
        name: 'Week 1/../Slides',
        modules: [
          {
            id: 100,
            name: 'Intro Slides',
            modname: 'resource',
            description: '',
            files: [
              { type: 'file', filename: '../../lecture1.pdf', fileurl: 'https://example.test/l1.pdf', mimetype: 'application/pdf' },
              { type: 'url', filename: 'link', fileurl: 'https://example.test/ext', mimetype: '' },
            ],
          },
        ],
      },
    ],
    getAssignments: async () => [
      {
        id: 501,
        course_id: 1,
        course_shortname: 'IT6012',
        name: 'Assignment 1',
        nosubmissions: false,
        submission_status: { status: 'new' },
        attachments: [{ filename: '../brief.pdf', fileurl: 'https://example.test/brief.pdf', mimetype: 'application/pdf' }],
      },
      {
        id: 502,
        course_id: 1,
        course_shortname: 'IT6012',
        name: 'Assignment 2',
        nosubmissions: false,
        submission_status: { status: 'submitted' },
        attachments: [{ filename: 'done.pdf', fileurl: 'https://example.test/done.pdf', mimetype: 'application/pdf' }],
      },
    ],
    downloadFile: async (_url, destPath) => {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.writeFileSync(destPath, 'mock-content', 'utf8');
      return destPath;
    },
  };

  const srv = createPolykitMcpServer({ client: fakeClient, dataDir: tmp, getDefaultDownloadsDir: () => dlRoot });
  const tools = srv._registeredTools;

  const call = async (name, args) => JSON.parse((await tools[name].handler(args, {})).content[0].text);

  // A hostile filename lands in the downloads dir under a safe name; an external link is not a file
  const listed = await call('polykit_moodle_materials', { action: 'list', course_id: 1 });
  assert.deepEqual(listed.sections[0].modules[0].files.map((f) => f.material_id), ['m1-100-0']);
  const saved = await call('polykit_moodle_materials', { action: 'download', material_id: 'm1-100-0' });
  assert.equal(saved.success, true);
  assert.equal(path.dirname(saved.local_path), path.join(dlRoot, 'materials'));
  assert.equal(path.basename(saved.local_path), 'lecture1.pdf');
  assert.ok((await call('polykit_moodle_materials', { action: 'download', material_id: 'm1-100-1' })).error);

  fakeClient.getSubmissionStatus = async () => ({ status: 'new' });
  const assignment = await call('polykit_moodle_assignments', { action: 'get', assignment_id: 501 });
  assert.equal(assignment.downloaded_attachments.length, 1);
  assert.ok(assignment.downloaded_attachments[0].local_path.startsWith(dlRoot));
  assert.equal(path.basename(assignment.downloaded_attachments[0].local_path), 'brief.pdf');

  // Adaptive retry: transient errors lower concurrency and retry cleanly
  const { DownloadManager } = require('../../src/services/downloadManager');
  let flakyAttempt = 0;
  const queue = new DownloadManager({ dataDir: path.join(tmp, 'queue') });
  const run = async (client, names) => {
    const job = queue.startJob(
      client,
      names.map((name) => ({ fileurl: `https://example.test/${name}`, filename: name, destPath: path.join(dlRoot, 'queue', name) })),
      { delayMs: 0, baseBackoffMs: 0, maxRetries: 3 }
    );
    return queue.waitForJob(job.job_id, 20000);
  };
  const flaky = await run(
    {
      downloadFile: async (url, destPath) => {
        if (url.includes('flaky') && flakyAttempt < 2) {
          flakyAttempt++;
          throw new Error('Download failed HTTP 503');
        }
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, 'ok', 'utf8');
        return destPath;
      },
    },
    ['flaky.pdf', 'steady.pdf']
  );
  assert.equal(flaky.downloaded_count, 2);
  assert.ok(flaky.retries_used >= 2);

  // Persistent errors end the job with the reason
  const broken = await run({ downloadFile: async () => { throw new Error('Download failed HTTP 503'); } }, ['fail.pdf']);
  assert.match(String(broken.error || broken.failed[0]?.error), /HTTP 503/i);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('MoodleClient persists 1-hour disk cache across instances and clears it on clearCache()', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-cache-'));
  const cfgPath = path.join(tmp, 'cfg.json');
  const client1 = new MoodleClient({ configPath: cfgPath, minRequestIntervalMs: 0 });
  client1.config.moodle = { base_url: 'https://moodle.test', token: 'tok-cache', user_info: { userid: 42 } };
  client1.saveConfig();

  let fetchCount = 0;
  client1.call = async (fn) => {
    fetchCount++;
    if (fn === 'core_enrol_get_users_courses') {
      return [{ id: 10, shortname: 'IT6012', fullname: 'IT6012 - Web', startdate: 0, enddate: 0 }];
    }
    return [];
  };

  const c1 = await client1.getCourses(false);
  assert.equal(c1.length, 1);
  assert.equal(fetchCount, 1);
  assert.equal(fs.existsSync(path.join(tmp, 'moodle_cache.json')), true);

  // Second instance reads from disk cache without hitting Moodle API
  const client2 = new MoodleClient({ configPath: cfgPath, minRequestIntervalMs: 0 });
  let secondFetchCount = 0;
  client2.call = async () => {
    secondFetchCount++;
    return [];
  };
  const c2 = await client2.getCourses(false);
  assert.equal(c2.length, 1);
  assert.equal(c2[0].shortname, 'IT6012');
  assert.equal(secondFetchCount, 0);

  client2.clearCache();
  assert.equal(fs.existsSync(path.join(tmp, 'moodle_cache.json')), false);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('MoodleClient.getDashboardSummary caches full summary in moodle_cache.json', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-dash-'));
  const cfgPath = path.join(tmp, 'cfg.json');
  const client = new MoodleClient({ configPath: cfgPath, minRequestIntervalMs: 0 });
  client.config.moodle = { base_url: 'https://moodle.test', token: 'tok-dash', user_info: { userid: 42 } };
  client.saveConfig();

  let apiCalls = 0;
  client.call = async (fn) => {
    apiCalls++;
    if (fn === 'core_enrol_get_users_courses') return [];
    if (fn === 'mod_assign_get_assignments') return { courses: [] };
    if (fn === 'core_calendar_get_action_events_by_timesort') return { events: [] };
    if (fn === 'mod_forum_get_forums_by_courses') return [];
    return {};
  };

  const d1 = await client.getDashboardSummary(false);
  assert.equal(d1.stats.active_courses, 0);
  const firstCalls = apiCalls;
  assert.ok(firstCalls > 0);

  // Second instance reads dashboard_summary directly from disk cache with 0 API calls
  const client2 = new MoodleClient({ configPath: cfgPath, minRequestIntervalMs: 0 });
  let secondCalls = 0;
  client2.call = async () => {
    secondCalls++;
    return {};
  };
  const d2 = await client2.getDashboardSummary(false);
  assert.equal(d2.stats.active_courses, 0);
  assert.equal(secondCalls, 0);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('MoodleClient.searchFiles indexes resources, folder filepaths, and assignment attachments with cachedOnly fast path', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-files-'));
  const cfgPath = path.join(tmp, 'cfg.json');
  const client = new MoodleClient({ configPath: cfgPath, minRequestIntervalMs: 0 });
  client.config.moodle = { base_url: 'https://moodle.test', token: 'tok-files', user_info: { userid: 42 } };
  client.saveConfig();

  let apiCalls = 0;
  client.call = async (fn, params = {}) => {
    apiCalls++;
    if (fn === 'core_enrol_get_users_courses') {
      return [
        { id: 10, shortname: 'IT6012', fullname: 'Web Development', startdate: 1700000000, enddate: 0 },
        { id: 11, shortname: 'CM6025', fullname: 'AI Literacy', startdate: 1700000000, enddate: 0 },
      ];
    }
    if (fn === 'core_course_get_contents') {
      if (Number(params.courseid) === 10) {
        return [
          {
            id: 1,
            name: 'Week 3',
            modules: [
              {
                id: 101,
                name: 'CSS Grid Lecture',
                modname: 'resource',
                contents: [
                  { type: 'file', filename: 'week3-grid-slides.pdf', filepath: '/', filesize: 2048, fileurl: 'https://moodle.test/grid.pdf', mimetype: 'application/pdf' },
                ],
              },
              {
                id: 102,
                name: 'Lab Pack',
                modname: 'folder',
                contents: [
                  { type: 'file', filename: 'starter-rubric.pdf', filepath: '/labs/', filesize: 1024, fileurl: 'https://moodle.test/starter.pdf', mimetype: 'application/pdf' },
                ],
              },
            ],
          },
        ];
      }
      return [];
    }
    if (fn === 'mod_assign_get_assignments') {
      return {
        courses: [
          {
            id: 11,
            shortname: 'CM6025',
            fullname: 'AI Literacy',
            assignments: [
              {
                id: 501,
                cmid: 201,
                name: 'Project Brief',
                duedate: 1800000000,
                introattachments: [
                  { filename: 'ai-project-rubric.pdf', filesize: 4096, mimetype: 'application/pdf', fileurl: 'https://moodle.test/ai-rubric.pdf' },
                ],
              },
            ],
          },
        ],
      };
    }
    return {};
  };

  // Uncached search calls Moodle API
  const rubrics = await client.searchFiles('rubric');
  assert.equal(rubrics.length, 2);
  assert.ok(rubrics.some((f) => f.filename === 'starter-rubric.pdf' && f.filepath === '/labs/' && f.source_type === 'folder'));
  assert.ok(rubrics.some((f) => f.filename === 'ai-project-rubric.pdf' && f.source_type === 'assignment'));

  // cachedOnly search runs purely against memory/disk cache with 0 network calls
  const callsBeforeCached = apiCalls;
  const cachedHits = await client.searchFiles('week3', { cachedOnly: true });
  assert.equal(apiCalls, callsBeforeCached);
  assert.equal(cachedHits.length, 1);
  assert.equal(cachedHits[0].filename, 'week3-grid-slides.pdf');

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('MoodleClient Web Moodle workspace, forums, completion, participants, quiz attempts, and messaging cache & invalidate properly', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-moodle-ws-'));
  const cfgPath = path.join(tmp, 'cfg.json');
  const client = new MoodleClient({ configPath: cfgPath, minRequestIntervalMs: 0 });
  client.config.moodle = { base_url: 'https://moodle.test', token: 'tok-ws', user_info: { userid: 42 } };
  client.saveConfig();

  const calledFns = [];
  client.call = async (fn, params = {}) => {
    calledFns.push(fn);
    if (fn === 'mod_page_get_pages_by_courses') {
      return { pages: [{ id: 1, coursemodule: 901, course: 10, name: 'Syllabus', intro: '<p>Intro</p>', content: '<h2>Hello</h2>', timemodified: 1700000000 }] };
    }
    if (fn === 'core_completion_get_activities_completion_status') {
      return { statuses: [{ cmid: 901, modname: 'page', state: 0, tracking: 1, timecompleted: 0 }] };
    }
    if (fn === 'core_completion_update_activity_completion_status_manually') {
      return { status: true, warnings: [] };
    }
    if (fn === 'mod_forum_get_forums_by_courses') {
      return [{ id: 77, cmid: 902, course: 10, name: 'Q&A Forum', type: 'general', intro: '<p>Ask here</p>', numdiscussions: 1 }];
    }
    if (fn === 'mod_forum_get_forum_discussions') {
      return { discussions: [{ id: 88, discussion: 88, name: 'Exam Format', subject: 'Exam Format', message: '<p>Open book?</p>', userfullname: 'Student A', timemodified: 1700000000, numreplies: 1 }] };
    }
    if (fn === 'mod_forum_get_discussion_posts') {
      return { posts: [{ id: 500, parentid: 0, subject: 'Exam Format', message: '<p>Open book?</p>', author: { fullname: 'Student A', id: 12 }, timecreated: 1700000000, capabilities: { reply: true } }] };
    }
    if (fn === 'mod_forum_add_discussion_post') {
      return { post: { id: 501 }, warnings: [] };
    }
    if (fn === 'core_enrol_get_enrolled_users') {
      return [
        { id: 42, fullname: 'Student Self', roles: [{ shortname: 'student' }] },
        { id: 99, fullname: 'Instructor One', roles: [{ shortname: 'editingteacher' }] },
      ];
    }
    if (fn === 'mod_quiz_get_user_attempts') {
      return { attempts: [{ id: 1, attempt: 1, state: 'finished', timestart: 1700000000, timefinish: 1700001800, sumgrades: 18 }] };
    }
    if (fn === 'mod_quiz_get_user_best_grade') {
      return { hasgrade: true, grade: 18 };
    }
    if (fn === 'core_message_get_conversation_messages') {
      return { id: params.convid, members: [], messages: [{ id: 1, useridfrom: 99, text: '<p>Hi!</p>', timecreated: 1700000000 }] };
    }
    if (fn === 'core_message_send_messages_to_conversation' || fn === 'core_message_mark_all_notifications_as_read') {
      return [{ id: 2 }];
    }
    return {};
  };

  const pages = await client.getCoursePages(10);
  assert.equal(pages.length, 1);
  assert.equal(pages[0].cmid, 901);

  const comp1 = await client.getCourseCompletion(10);
  assert.equal(comp1.byCmid[901].completed, false);
  await client.setActivityCompletion(901, true);
  await client.getCourseCompletion(10);
  assert.equal(calledFns.filter((f) => f === 'core_completion_get_activities_completion_status').length, 2);

  const forums = await client.getCourseForums(10);
  assert.equal(forums[0].name, 'Q&A Forum');
  const disc = await client.getForumDiscussions(77);
  assert.equal(disc.discussions.length, 1);
  const posts = await client.getForumDiscussionPosts(88);
  assert.equal(posts.posts.length, 1);
  await client.replyToForumPost(500, 'Re: Exam Format', 'Yes!');
  await client.getForumDiscussionPosts(88);
  assert.equal(calledFns.filter((f) => f === 'mod_forum_get_discussion_posts').length, 2);

  const participants = await client.getCourseParticipants(10);
  assert.equal(participants[0].fullname, 'Instructor One');

  const quizAtt = await client.getQuizAttempts(33);
  assert.equal(quizAtt.best_grade, 18);
  assert.equal(quizAtt.attempts.length, 1);

  const convMsgs = await client.getConversationMessages(5);
  assert.equal(convMsgs.messages[0].text, 'Hi!');
  await client.sendConversationMessage(5, 'Thanks!');
  await client.getConversationMessages(5);
  assert.equal(calledFns.filter((f) => f === 'core_message_get_conversation_messages').length, 2);

  await client.markAllNotificationsRead();
  assert.ok(calledFns.includes('core_message_mark_all_notifications_as_read'));

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('MoodleClient preserves isfavourite, description_html, clean page/book files, and parses book chapters', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-book-'));
  const cfgPath = path.join(tmp, 'cfg.json');
  const client = new MoodleClient({ configPath: cfgPath, minRequestIntervalMs: 0 });
  client.config.moodle = { base_url: 'https://moodle.test', token: 'tok-book', user_info: { userid: 42 } };
  client.saveConfig();

  client.call = async (fn) => {
    if (fn === 'core_enrol_get_users_courses') {
      return [{ id: 10, shortname: 'IT7001', fullname: 'System Analysis and Design', isfavourite: true, startdate: 1700000000, enddate: 0 }];
    }
    if (fn === 'core_course_get_contents') {
      return [
        {
          id: 1,
          name: 'General',
          modules: [
            {
              id: 301,
              name: 'Course Guide',
              modname: 'book',
              description: '<p>Book intro</p>',
              contents: [
                { type: 'content', filename: 'structure', content: JSON.stringify([{ title: 'Overview', href: '1/index.html' }]) },
                { type: 'file', filename: 'index.html', filepath: '/1/', fileurl: 'https://moodle.test/webservice/pluginfile.php/1/mod_book/chapter/1/index.html' },
                { type: 'file', filename: 'Teamwork.png', filepath: '/', fileurl: 'https://moodle.test/webservice/pluginfile.php/1/mod_book/chapter/1/Teamwork.png' },
              ],
            },
            {
              id: 302,
              name: 'Exam Info',
              modname: 'feedback',
              description: '<ul><li>Part A: MCQ</li><li>Part B: State Chart</li></ul>',
              contents: [],
            },
          ],
        },
      ];
    }
    return {};
  };

  const origFetch = global.fetch;
  global.fetch = async (url) => ({
    ok: true,
    status: 200,
    headers: new Headers({ 'content-type': 'text/html' }),
    text: async () => `<h2>Overview Chapter</h2><p>Loaded from ${String(url)}</p>`,
  });

  try {
    const courses = await client.getCourses(true);
    assert.equal(courses[0].isfavourite, true);

    const sections = await client.getCourseContents(10, true);
    const bookMod = sections[0].modules[0];
    const fbMod = sections[0].modules[1];
    assert.equal(bookMod.files.length, 0);
    assert.equal(bookMod.book_chapters.length, 1);
    assert.equal(bookMod.book_chapters[0].title, 'Overview');
    assert.equal(fbMod.description_html, '<ul><li>Part A: MCQ</li><li>Part B: State Chart</li></ul>');

    const book = await client.getBookContent(10, 301);
    assert.equal(book.chapters.length, 1);
    assert.match(book.chapters[0].html, /Overview Chapter/);
  } finally {
    global.fetch = origFetch;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('htmlToCleanText strips script CDATA and TinyMCE bookmark spans while preserving bullets', () => {
  const sample = [
    '<span data-mce-type="bookmark" id="mce_0_start" style="overflow:hidden;line-height:0px"></span>',
    '<p>Welcome to IT7001</p>',
    '<ul><li>Unit 7</li><li>Unit 10</li></ul>',
    '<script>//<![CDATA[ function openCity(evt, cityName) { var i; } //]]></script>',
  ].join('');
  const clean = htmlToCleanText(sample);
  assert.match(clean, /Welcome to IT7001/);
  assert.match(clean, /- Unit 7/);
  assert.match(clean, /- Unit 10/);
  assert.equal(/openCity|CDATA|data-mce-type/.test(clean), false);
});

test('MoodleClient invalidates stale pre-v2 moodle_cache.json lacking schema version', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-cachever-'));
  const cfgPath = path.join(tmp, 'cfg.json');
  const legacyCache = path.join(tmp, 'moodle_cache.json');
  fs.writeFileSync(
    legacyCache,
    JSON.stringify({
      token: 'tok-v1',
      entries: {
        'contents:10': { ts: Date.now(), data: [{ id: 1, name: 'Old', modules: [{ id: 101, name: 'Item' }] }] },
      },
    }),
    'utf8'
  );

  const client = new MoodleClient({ configPath: cfgPath, minRequestIntervalMs: 0 });
  client.config.moodle = { base_url: 'https://moodle.test', token: 'tok-v1', user_info: { userid: 42 } };
  client.saveConfig();

  let fetched = false;
  client.call = async (fn) => {
    if (fn === 'core_course_get_contents') {
      fetched = true;
      return [{ id: 1, name: 'General', modules: [{ id: 101, name: 'Fresh Item', modname: 'label', description: '<p>Hi</p>', contents: [] }] }];
    }
    return [];
  };

  const sections = await client.getCourseContents(10, false);
  assert.equal(fetched, true);
  assert.equal(sections[0].modules[0].description_html, '<p>Hi</p>');

  const persisted = JSON.parse(fs.readFileSync(legacyCache, 'utf8'));
  assert.equal(persisted.version, 4);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test('MoodleClient rewrites /pluginfile.php/ to /webservice/pluginfile.php/, resolves relative book images, and disk-caches images', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-img-'));
  const cfgPath = path.join(tmp, 'cfg.json');
  const client = new MoodleClient({ configPath: cfgPath, minRequestIntervalMs: 0 });
  client.config.moodle = { base_url: 'https://moodle.test', token: 'tok-img', user_info: { userid: 42 } };
  client.saveConfig();

  const rewritten = client.buildAuthedFileUrl('https://moodle.test/pluginfile.php/483793/mod_feedback/intro/image%20%281%29.png');
  assert.equal(
    rewritten,
    'https://moodle.test/webservice/pluginfile.php/483793/mod_feedback/intro/image%20%281%29.png?token=tok-img'
  );

  // Relative image src inside Book chapter HTML resolves against chapter fileurl
  client.call = async (fn) => {
    if (fn === 'core_course_get_contents') {
      return [
        {
          id: 1,
          name: 'General',
          modules: [
            {
              id: 500,
              name: 'Course Guide',
              modname: 'book',
              contents: [
                {
                  type: 'file',
                  filename: 'index.html',
                  filepath: '/32857/',
                  fileurl: 'https://moodle.test/webservice/pluginfile.php/311058/mod_book/chapter/32857/index.html',
                },
              ],
            },
          ],
        },
      ];
    }
    return [];
  };

  const origFetch = global.fetch;
  let imgFetchCount = 0;
  const pngBytes = Buffer.from('89504e470d0a1a0a', 'hex');
  global.fetch = async (url) => {
    const s = String(url);
    if (s.includes('index.html')) {
      return {
        ok: true,
        status: 200,
        text: async () => '<p>Welcome</p><img src="Communication.png" alt="Comm" />',
      };
    }
    if (s.includes('/webservice/pluginfile.php/') && s.includes('token=tok-img')) {
      imgFetchCount++;
      return {
        ok: true,
        status: 200,
        headers: { get: (h) => (String(h).toLowerCase() === 'content-type' ? 'image/png' : null) },
        arrayBuffer: async () => pngBytes,
      };
    }
    return { ok: false, status: 404 };
  };

  try {
    const book = await client.getBookContent(10, 500, true);
    assert.match(
      book.chapters[0].html,
      /https:\/\/moodle\.test\/webservice\/pluginfile\.php\/311058\/mod_book\/chapter\/32857\/Communication\.png/
    );

    // Concurrent calls share one fetch and persist to disk cache
    const [img1, img2] = await Promise.all([
      client.fetchImageAsDataUrl('https://moodle.test/pluginfile.php/483793/mod_feedback/intro/pic.png'),
      client.fetchImageAsDataUrl('https://moodle.test/webservice/pluginfile.php/483793/mod_feedback/intro/pic.png'),
    ]);
    assert.equal(imgFetchCount, 1);
    assert.match(img1.dataUrl, /^data:image\/png;base64,/);
    assert.equal(img1.dataUrl, img2.dataUrl);

    // New MoodleClient instance serves from 24h image disk cache with 0 network fetches
    const client2 = new MoodleClient({ configPath: cfgPath, minRequestIntervalMs: 0 });
    const img3 = await client2.fetchImageAsDataUrl('https://moodle.test/pluginfile.php/483793/mod_feedback/intro/pic.png');
    assert.equal(imgFetchCount, 1);
    assert.equal(img3.dataUrl, img1.dataUrl);
  } finally {
    global.fetch = origFetch;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

function buildStoredZipBuffer(entries) {
  const localParts = [];
  const cdParts = [];
  let offset = 0;

  for (const [name, dataBuf] of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt32LE(0, 16);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    localParts.push(localHeader, nameBuf, dataBuf);

    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0);
    cdHeader.writeUInt16LE(20, 4);
    cdHeader.writeUInt16LE(20, 6);
    cdHeader.writeUInt16LE(0, 8);
    cdHeader.writeUInt16LE(0, 10);
    cdHeader.writeUInt32LE(0, 16);
    cdHeader.writeUInt32LE(dataBuf.length, 20);
    cdHeader.writeUInt32LE(dataBuf.length, 24);
    cdHeader.writeUInt16LE(nameBuf.length, 28);
    cdHeader.writeUInt16LE(0, 30);
    cdHeader.writeUInt16LE(0, 32);
    cdHeader.writeUInt32LE(offset, 42);
    cdParts.push(cdHeader, nameBuf);

    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const cdBuf = Buffer.concat(cdParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, cdBuf, eocd]);
}

test('MCP materials list, download and read by material_id, batch reads paginate, and paths are not accepted', async () => {
  const { createPolykitMcpServer } = require('../../src/mcp/mcpServer');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'polykit-mcp-v2-'));
  const cfgDir = path.join(tmp, 'cfg');
  const dlRoot = path.join(tmp, 'default_dl');
  const customOut = path.join(tmp, 'custom_output');
  fs.mkdirSync(cfgDir, { recursive: true });

  const pptxBuf = buildStoredZipBuffer([
    [
      'ppt/slides/slide1.xml',
      Buffer.from('<p:sld xmlns:a="a"><a:p><a:t>Architecture Overview</a:t></a:p></p:sld>', 'utf8'),
    ],
    [
      'ppt/slides/slide2.xml',
      Buffer.from('<p:sld xmlns:a="a"><a:p><a:t>Sprint Retrospective</a:t></a:p></p:sld>', 'utf8'),
    ],
  ]);

  let slowDownloadCalls = 0;
  const fakeClient = {
    isAuthenticated: true,
    configPath: path.join(cfgDir, 'config.json'),
    reloadConfig: () => {},
    getCourses: async () => [
      { id: 101, shortname: 'IT6012', fullname: 'IT6012 - Web Design', is_active: true },
      { id: 102, shortname: 'IT7001', fullname: 'IT7001 - Systems Analysis', is_active: true },
    ],
    getCourseContents: async (courseId) => [
      {
        id: 1,
        name: 'Week 1: Intro',
        modules: [
          {
            id: 10,
            name: 'Syllabus Notes',
            modname: 'resource',
            description: 'Course syllabus',
            files: [{ type: 'file', filename: 'syllabus.txt', fileurl: 'https://example.test/syllabus.txt', mimetype: 'text/plain', filesize: 100 }],
          },
        ],
      },
      {
        id: 2,
        name: 'Week 2: Architecture',
        modules: [
          {
            id: 20,
            name: 'Architecture Deck',
            modname: 'resource',
            description: 'Slides for week 2',
            files: [
              { type: 'file', filename: 'deck.pptx', fileurl: `https://example.test/c${courseId}/deck.pptx`, mimetype: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', filesize: pptxBuf.length },
              { type: 'file', filename: 'notes.html', fileurl: `https://example.test/c${courseId}/notes.html`, mimetype: 'text/html', filesize: 120 },
            ],
          },
        ],
      },
    ],
    downloadFile: async (url, destPath) => {
      slowDownloadCalls++;
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      if (String(url).includes('deck.pptx')) {
        fs.writeFileSync(destPath, pptxBuf);
      } else if (String(url).includes('notes.html')) {
        fs.writeFileSync(destPath, '<h1>Week 2</h1><script>evil()</script><p>Hello World</p>', 'utf8');
      } else {
        fs.writeFileSync(destPath, `content-for-${path.basename(destPath)}`, 'utf8');
      }
      return destPath;
    },
  };

  const srv = createPolykitMcpServer({ client: fakeClient, dataDir: tmp, getDefaultDownloadsDir: () => dlRoot });
  const materials = async (args) => JSON.parse((await srv._registeredTools.polykit_moodle_materials.handler(args, {})).content[0].text);

  // 1. list: course_code + section filter + query + pagination, ids instead of URLs
  const secJson = await materials({ action: 'list', course_code: 'IT6012', section: 'Week 2', query: 'architecture', offset: 0, limit: 5 });
  assert.equal(secJson.course_id, 101);
  assert.equal(secJson.total_sections, 1);
  assert.equal(secJson.sections[0].name, 'Week 2: Architecture');
  assert.equal(secJson.has_more, false);
  assert.deepEqual(secJson.sections[0].modules[0].files.map((f) => f.material_id), ['m101-20-0', 'm101-20-1']);
  assert.doesNotMatch(JSON.stringify(secJson), /fileurl|example\.test\/c101/);

  // 2. download one file into a chosen folder
  const singleJson = await materials({ action: 'download', material_id: 'm101-20-1', dest_dir: customOut });
  assert.equal(singleJson.success, true);
  assert.equal(singleJson.dest_dir, customOut);
  assert.equal(singleJson.local_path, path.join(customOut, 'notes.html'));

  // 3. read: the cached HTML is not fetched again and <script> is stripped
  const callsBefore = slowDownloadCalls;
  const htmlJson = (await materials({ action: 'read', material_id: 'm101-20-1' })).documents[0];
  assert.equal(htmlJson.extraction_method, 'html-cheerio');
  assert.match(htmlJson.text, /Hello World/);
  assert.doesNotMatch(htmlJson.text, /evil\(\)/);
  assert.equal(slowDownloadCalls, callsBefore);

  // 4. whole-course read, paged
  const page1 = await materials({ action: 'read', course_id: 101, limit: 2, max_chars: 200 });
  assert.equal(page1.total_files, 3);
  assert.equal(page1.documents.length, 2);
  assert.equal(page1.next_offset, 2);
  assert.ok(page1.documents.reduce((n, d) => n + d.returned_chars, 0) <= 200);
  const page2 = await materials({ action: 'read', course_id: 101, offset: 2 });
  assert.equal(page2.documents.length, 1);
  assert.equal(page2.next_offset, null);

  // 5. a batch of ids; the deck is extracted and an unknown id is reported
  const batch = await materials({ action: 'read', material_ids: ['m101-20-0', 'm101-99-0'] });
  assert.equal(batch.documents[0].extraction_method, 'pptx-xml');
  assert.match(batch.documents[0].text, /--- Slide 1 ---/);
  assert.match(batch.documents[0].text, /Architecture Overview/);
  assert.equal(batch.skipped[0].material_id, 'm101-99-0');

  // 6. neither local paths nor URLs are inputs
  const strict = srv._registeredTools.polykit_moodle_materials.inputSchema;
  for (const key of ['local_path', 'file_url', 'fileurl']) {
    const parsed = strict.safeParse({ action: 'read', [key]: 'x' });
    assert.equal(parsed.success, false, `${key} must be rejected`);
    assert.match(parsed.error.message, /Valid parameters/);
  }

  fs.rmSync(tmp, { recursive: true, force: true });
});
