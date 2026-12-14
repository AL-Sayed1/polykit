'use strict';

const crypto = require('node:crypto');

/**
 * Strictly zero-PII synthetic test fixtures for PolyKit E2E tests.
 * Never embeds real student IDs, passwords, tokens, or personal details.
 */

const FORBIDDEN_PERSONAL_LITERALS = [
  '.polykit_config.json',
  '.polykit_notified.json',
];

const RESTRICTED_SHA256_DIGESTS = new Set([
  '4f8e40dc3aeee96988800a840b6d3d64f26a466a9226ed47a2129f43f2a6b93b',
  '002d59f9673f048c48c1cde67e8af56544205367afacb20946baa96effaf91f5',
  '0c610c2fe802c8c91151dd84b85888c1243ea388d5757b4605ce9e2eb66cf579',
  'b07ab07673adf496c263d0d983f8a713d3470a58c728fcdab7890fe84fd891ce',
  '6647bbc4466914f45c292f1f18c19d95ca35e7b0bfec8bccb80f821e60af7dad',
  'b2128c8e2098e6b4e35f079ef0a3fca678ff2fa47a956e4c110c89c940d6156f',
]);
const DIGEST_WINDOW_LENGTHS = [5, 6, 9, 11, 12, 32];

function sha256Hex(val) {
  return crypto.createHash('sha256').update(val).digest('hex');
}

function matchesRestrictedDigest(str) {
  if (/\b2025\d{5}\b/.test(str)) return 'personal_student_id_pattern';
  const tokens = new Set([
    ...(str.match(/[A-Za-z0-9@!#$%^&*._-]+/g) || []),
    ...(str.match(/[A-Za-z0-9]+/g) || []),
    ...(str.match(/[A-Za-z]+/g) || []),
  ]);
  for (const tok of tokens) {
    if (RESTRICTED_SHA256_DIGESTS.has(sha256Hex(tok)) || RESTRICTED_SHA256_DIGESTS.has(sha256Hex(tok.toLowerCase()))) {
      return 'restricted_sha256_digest';
    }
    if (tok.length <= 128) {
      for (const len of DIGEST_WINDOW_LENGTHS) {
        if (tok.length < len) continue;
        for (let i = 0; i <= tok.length - len; i += 1) {
          const sub = tok.slice(i, i + len);
          if (
            RESTRICTED_SHA256_DIGESTS.has(sha256Hex(sub)) ||
            RESTRICTED_SHA256_DIGESTS.has(sha256Hex(sub.toLowerCase()))
          ) {
            return 'restricted_sha256_digest';
          }
        }
      }
    }
  }
  return null;
}

function findForbiddenLiteral(value, pathPrefix = 'root') {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') {
    const lower = value.toLowerCase();
    for (const literal of FORBIDDEN_PERSONAL_LITERALS) {
      if (lower.includes(literal.toLowerCase())) {
        return { literal, path: pathPrefix };
      }
    }
    const digestRule = matchesRestrictedDigest(value);
    if (digestRule) {
      return { literal: digestRule, path: pathPrefix };
    }
    return null;
  }
  if (Buffer.isBuffer(value)) {
    return findForbiddenLiteral(value.toString('utf8'), pathPrefix);
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const hit = findForbiddenLiteral(value[i], `${pathPrefix}[${i}]`);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const kHit = findForbiddenLiteral(k, `${pathPrefix}.<key:${k}>`);
      if (kHit) return kHit;
      const vHit = findForbiddenLiteral(v, `${pathPrefix}.${k}`);
      if (vHit) return vHit;
    }
  }
  return null;
}

function assertNoForbiddenPersonalData(value, label = 'fixture') {
  const hit = findForbiddenLiteral(value, label);
  if (hit) {
    throw new Error(
      `Privacy violation in ${label}: forbidden literal "${hit.literal}" found at ${hit.path}`
    );
  }
}

const STUDENT = {
  id: 'S99001001',
  altId: 'S99001002',
  password: 'SyntheticPass!2026',
  altPassword: 'SyntheticPass!2026B',
  fullName: 'Layla Al-Mansoor',
  email: 'S99001001@student.example.edu',
  moodleUserId: 99001,
  moodleToken: 'mock-wstoken-99001001',
  moodlePrivateToken: 'mock-privatetoken-99001001',
  calendarAuthToken: 'mock-cal-token-99001',
};

const VALID_USERS = {
  [STUDENT.id]: STUDENT.password,
  [STUDENT.altId]: STUDENT.altPassword,
};

// A class timetable as the Settings editor saves it (src/shared/classSchedule.js shape).
const CLASS_SCHEDULE = {
  term: 'Semester 1',
  courses: [
    {
      crn: '10421', subject: 'IT', courseNumber: '6011', title: 'Software Engineering Studio', instructor: 'Dr. Tariq Al-Zayani',
      meetings: [
        { days: ['SUN', 'TUE'], beginTime: '1000', endTime: '1150', building: 'B25', room: '25.104' },
        { days: ['THU'], beginTime: '1200', endTime: '1350', building: 'B25', room: '25.202' },
      ],
    },
    {
      crn: '10455', subject: 'IT', courseNumber: '6024', title: 'Cloud Systems Architecture', instructor: 'Ms. Noora Al-Khalifa',
      meetings: [{ days: ['MON', 'WED'], beginTime: '0830', endTime: '0950', building: '', room: '', locationLabel: 'Online / TBA' }],
    },
    {
      crn: '10488', subject: 'IT', courseNumber: '6030', title: 'Applied Data Security', instructor: '',
      meetings: [{ days: ['SUN', 'TUE'], beginTime: '1300', endTime: '1450', building: 'B19', room: '19.012' }],
    },
    {
      crn: '10512', subject: 'EN', courseNumber: '5010', title: 'Technical Communication', instructor: 'Mr. Adam Vance',
      meetings: [{ days: ['MON', 'WED'], beginTime: '1030', endTime: '1150', building: 'B12', room: '12.110' }],
    },
  ],
};

function buildMoodleFixtureState() {
  const nowSec = Math.floor(Date.now() / 1000);
  const future4h = nowSec + 4 * 3600;
  const future20h = nowSec + 20 * 3600;
  const future42h = nowSec + 42 * 3600;
  const future72h = nowSec + 72 * 3600;
  const past7d = nowSec - 7 * 86400;
  const startTerm = nowSec - 30 * 86400;
  const endTerm = nowSec + 90 * 86400;
  const oldStart = nowSec - 240 * 86400;
  const oldEnd = nowSec - 100 * 86400;

  const courses = [
    {
      id: 701,
      shortname: 'IT6011',
      fullname: 'IT6011 Software Engineering Studio',
      summary: '<p>Agile software engineering and architecture.</p>',
      startdate: startTerm,
      enddate: endTerm,
      progress: 65,
      hasprogress: true,
      completed: false,
      isfavourite: true,
      coursecategory: 'School of ICT',
      courseimage: '',
    },
    {
      id: 702,
      shortname: 'IT6024',
      fullname: 'IT6024 Cloud Systems Architecture',
      summary: '<p>Distributed cloud-native architectures.</p>',
      startdate: startTerm,
      enddate: endTerm,
      progress: 40,
      hasprogress: true,
      completed: false,
      isfavourite: false,
      coursecategory: 'School of ICT',
      courseimage: '',
    },
    {
      id: 703,
      shortname: 'IT6030',
      fullname: 'IT6030 Applied Data Security',
      summary: '<p>Cryptography and defensive security engineering.</p>',
      startdate: startTerm,
      enddate: endTerm,
      progress: 80,
      hasprogress: true,
      completed: false,
      isfavourite: false,
      coursecategory: 'School of ICT',
      courseimage: '',
    },
    {
      id: 699,
      shortname: 'IT5001',
      fullname: 'IT5001 Legacy Systems (Past)',
      summary: '<p>Completed prior term.</p>',
      startdate: oldStart,
      enddate: oldEnd,
      progress: 100,
      hasprogress: true,
      completed: true,
      isfavourite: false,
      coursecategory: 'School of ICT',
      courseimage: '',
    },
  ];

  const attachmentFiles = {
    '/99/mod_assign/introattachment/501/starter_code.py': {
      filename: 'starter_code.py',
      mimetype: 'text/x-python',
      bytes: Buffer.from('# Synthetic starter code\ndef solve(x):\n    return x * 2\n', 'utf8'),
    },
    '/99/mod_resource/content/1/week1_slides.pdf': {
      filename: 'week1_slides.pdf',
      mimetype: 'application/pdf',
      bytes: Buffer.from('%PDF-1.4\n% Synthetic PDF fixture for PolyKit E2E\n%%EOF\n', 'utf8'),
    },
  };

  const assignmentsByCourse = [
    {
      id: 701,
      shortname: 'IT6011',
      fullname: 'IT6011 Software Engineering Studio',
      assignments: [
        {
          id: 501,
          cmid: 5501,
          name: 'Sprint 2 Architecture Brief',
          intro: '<p>Submit your <b>architecture brief</b> and starter refactor.</p>',
          duedate: future4h,
          cutoffdate: future4h + 86400,
          allowsubmissionsfromdate: startTerm,
          nosubmissions: 0,
          introattachments: [
            {
              filename: 'starter_code.py',
              filesize: attachmentFiles['/99/mod_assign/introattachment/501/starter_code.py'].bytes.length,
              mimetype: 'text/x-python',
              fileurl: 'https://moodle.example.edu/moodle/webservice/pluginfile.php/99/mod_assign/introattachment/501/starter_code.py',
            },
          ],
        },
        {
          id: 504,
          cmid: 5504,
          name: 'Sprint 1 Retrospective',
          intro: '<p>Graded reflection report.</p>',
          duedate: past7d,
          cutoffdate: past7d,
          allowsubmissionsfromdate: startTerm,
          nosubmissions: 0,
          introattachments: [],
        },
      ],
    },
    {
      id: 702,
      shortname: 'IT6024',
      fullname: 'IT6024 Cloud Systems Architecture',
      assignments: [
        {
          id: 502,
          cmid: 5502,
          name: 'Group Terraform Lab',
          intro: '<p>Team infrastructure deployment report.</p>',
          duedate: future20h,
          cutoffdate: future20h + 86400,
          allowsubmissionsfromdate: startTerm,
          nosubmissions: 0,
          introattachments: [],
        },
        {
          id: 505,
          cmid: 5505,
          name: 'Reading Checklist (No Submission)',
          intro: '<p>Self-paced review.</p>',
          duedate: 0,
          cutoffdate: 0,
          allowsubmissionsfromdate: startTerm,
          nosubmissions: 1,
          introattachments: [],
        },
      ],
    },
    {
      id: 703,
      shortname: 'IT6030',
      fullname: 'IT6030 Applied Data Security',
      assignments: [
        {
          id: 503,
          cmid: 5503,
          name: 'TLS Handshake Trace',
          intro: '<p>Already submitted lab report.</p>',
          duedate: future42h,
          cutoffdate: future42h + 86400,
          allowsubmissionsfromdate: startTerm,
          nosubmissions: 0,
          introattachments: [],
        },
      ],
    },
  ];

  const baseSubmissionStatuses = {
    501: {
      lastattempt: {
        submission: {
          status: 'new',
          timemodified: 0,
          plugins: [],
        },
        canedit: true,
        cansubmit: true,
        locked: false,
        gradingstatus: 'notgraded',
      },
      feedback: { gradefordisplay: '', plugins: [] },
    },
    502: {
      lastattempt: {
        teamsubmission: {
          status: 'draft',
          timemodified: nowSec - 3600,
          plugins: [
            {
              type: 'onlinetext',
              editorfields: [{ text: '<p>Initial team draft notes.</p>' }],
            },
          ],
        },
        canedit: true,
        cansubmit: true,
        locked: false,
        gradingstatus: 'notgraded',
      },
      feedback: { gradefordisplay: '', plugins: [] },
    },
    503: {
      lastattempt: {
        submission: {
          status: 'submitted',
          timemodified: nowSec - 7200,
          plugins: [
            {
              type: 'onlinetext',
              editorfields: [{ text: '<p>Final TLS trace analysis.</p>' }],
            },
          ],
        },
        canedit: false,
        cansubmit: false,
        locked: true,
        gradingstatus: 'notgraded',
      },
      feedback: { gradefordisplay: '', plugins: [] },
    },
    504: {
      lastattempt: {
        submission: {
          status: 'submitted',
          timemodified: past7d - 3600,
          plugins: [],
        },
        canedit: false,
        cansubmit: false,
        locked: true,
        graded: true,
        gradingstatus: 'graded',
      },
      feedback: {
        gradefordisplay: '88.50 / 100.00',
        plugins: [
          {
            type: 'comments',
            editorfields: [{ text: '<p>Well-structured retrospective.</p>' }],
          },
        ],
      },
    },
  };

  const quizzes = [
    {
      id: 801,
      coursemodule: 8801,
      course: 701,
      name: 'Quiz 1: Design Patterns',
      intro: '<p>Covers Strategy, Factory, and Observer patterns.</p>',
      timeopen: nowSec - 3600,
      timeclose: future42h,
      timelimit: 1800,
      attempts: 2,
      grademethod: 1,
      grade: 10,
      sumgrades: 10,
    },
    {
      id: 802,
      coursemodule: 8802,
      course: 702,
      name: 'Quiz 2: Cloud IAM & VPCs',
      intro: '<p>Timed cloud networking quiz.</p>',
      timeopen: nowSec,
      timeclose: future72h,
      timelimit: 2400,
      attempts: 1,
      grademethod: 1,
      grade: 15,
      sumgrades: 15,
    },
  ];

  const calendarEvents = [
    {
      id: 9001,
      instance: 501,
      name: 'Sprint 2 Architecture Brief is due',
      description: '<p>Upload architecture brief.</p>',
      modulename: 'assign',
      eventtype: 'due',
      timesort: future4h,
      timestart: future4h,
      course: { id: 701, fullname: 'IT6011 Software Engineering Studio', shortname: 'IT6011' },
      url: 'https://moodle.example.edu/moodle/mod/assign/view.php?id=5501',
    },
    {
      id: 9002,
      instance: 801,
      name: 'Quiz 1: Design Patterns closes',
      description: '<p>Complete Quiz 1 before deadline.</p>',
      modulename: 'quiz',
      eventtype: 'close',
      timesort: future42h,
      timestart: future42h,
      course: { id: 701, fullname: 'IT6011 Software Engineering Studio', shortname: 'IT6011' },
      url: 'https://moodle.example.edu/moodle/mod/quiz/view.php?id=8801',
    },
  ];

  const courseContentsByCourse = {
    701: [
      {
        id: 1,
        section: 1,
        name: 'Week 1: Software Architecture',
        summary: '<p>Lecture slides and reading guide.</p>',
        modules: [
          {
            id: 1001,
            instance: 1,
            name: 'Week 1 Slides',
            modname: 'resource',
            description: '<p>Introduction slides</p>',
            url: 'https://moodle.example.edu/moodle/mod/resource/view.php?id=1001',
            contents: [
              {
                type: 'file',
                filename: 'week1_slides.pdf',
                filesize: attachmentFiles['/99/mod_resource/content/1/week1_slides.pdf'].bytes.length,
                fileurl: 'https://moodle.example.edu/moodle/webservice/pluginfile.php/99/mod_resource/content/1/week1_slides.pdf',
                mimetype: 'application/pdf',
              },
            ],
          },
          {
            id: 1002,
            instance: 2,
            name: 'Architecture Overview Page',
            modname: 'page',
            description: '<p>Key architectural trade-offs.</p>',
            url: 'https://moodle.example.edu/moodle/mod/page/view.php?id=1002',
            contents: [],
          },
        ],
      },
    ],
    702: [
      {
        id: 2,
        section: 1,
        name: 'Week 1: Cloud Foundations',
        summary: '<p>Empty module container for boundary checks.</p>',
        modules: [],
      },
    ],
    703: [],
  };

  const gradeItemsByCourse = {
    701: {
      usergrades: [
        {
          courseid: 701,
          userid: STUDENT.moodleUserId,
          gradeitems: [
            {
              id: 1,
              itemname: 'Sprint 1 Retrospective',
              itemtype: 'mod',
              itemmodule: 'assign',
              graderaw: 88.5,
              gradeformatted: '88.50',
              grademax: 100,
              percentageformatted: '88.50 %',
              feedback: '<p>Well-structured retrospective.</p>',
            },
            {
              id: 2,
              itemname: 'Course total',
              itemtype: 'course',
              itemmodule: '',
              graderaw: 88.5,
              gradeformatted: '88.50',
              grademax: 100,
              percentageformatted: '88.50 %',
              feedback: '',
            },
          ],
        },
      ],
    },
    702: {
      usergrades: [
        {
          courseid: 702,
          userid: STUDENT.moodleUserId,
          gradeitems: [
            {
              id: 3,
              itemname: 'Course total',
              itemtype: 'course',
              itemmodule: '',
              graderaw: 92,
              gradeformatted: '92.00',
              grademax: 100,
              percentageformatted: '92.00 %',
              feedback: '',
            },
          ],
        },
      ],
    },
    703: {
      usergrades: [
        {
          courseid: 703,
          userid: STUDENT.moodleUserId,
          gradeitems: [],
        },
      ],
    },
  };

  const gradeOverview = {
    grades: [
      { courseid: 701, grade: '88.50', rawgrade: '88.50000' },
      { courseid: 702, grade: '92.00', rawgrade: '92.00000' },
      { courseid: 703, grade: '-', rawgrade: null },
    ],
    warnings: [],
  };

  const forums = [
    { id: 301, course: 701, type: 'news', name: 'Announcements' },
    { id: 302, course: 702, type: 'news', name: 'Announcements' },
    { id: 303, course: 701, type: 'general', name: 'Q&A Forum' },
  ];

  const discussionsByForum = {
    301: {
      discussions: [
        {
          id: 4001,
          discussion: 4001,
          name: 'Welcome to Software Engineering Studio',
          subject: 'Welcome to Software Engineering Studio',
          message: '<p>Please review the Sprint 2 rubric before Friday.</p>',
          userfullname: 'Dr. Tariq Al-Zayani',
          timemodified: nowSec - 5400,
          created: nowSec - 5400,
        },
      ],
    },
    302: {
      discussions: [
        {
          id: 4002,
          discussion: 4002,
          name: 'Terraform Lab Groups Published',
          subject: 'Terraform Lab Groups Published',
          message: '<p>Team submissions are enabled for Group Terraform Lab.</p>',
          userfullname: 'Ms. Noora Al-Khalifa',
          timemodified: nowSec - 10800,
          created: nowSec - 10800,
        },
      ],
    },
  };

  const discussionPostsByDiscussion = {
    4001: {
      posts: [
        {
          id: 5001,
          subject: 'Welcome to Software Engineering Studio',
          message: '<p>Please review the Sprint 2 rubric before Friday.</p>',
          author: { fullname: 'Dr. Tariq Al-Zayani' },
          timecreated: nowSec - 5400,
        },
      ],
    },
  };

  const notifications = {
    unreadNotificationCount: 3,
    conversations: [
      {
        id: 6001,
        name: 'Dr. Tariq Al-Zayani',
        subname: 'IT6011',
        type: 1,
        membercount: 2,
        isread: false,
        unreadcount: 1,
        members: [{ id: 1001, fullname: 'Dr. Tariq Al-Zayani' }],
        messages: [
          {
            id: 7001,
            useridfrom: 1001,
            text: '<p>Office hours moved to 14:00 today.</p>',
            timecreated: nowSec - 1800,
          },
        ],
      },
    ],
  };

  return {
    nowSec,
    siteInfo: {
      sitename: 'Example University Moodle',
      username: STUDENT.id.toLowerCase(),
      fullname: STUDENT.fullName,
      userid: STUDENT.moodleUserId,
      userpictureurl: '',
      release: '4.2.5+ (Build: 20240202)',
      version: '2023042405.05',
      uploadfiles: 1,
      usercanmanageownfiles: true,
    },
    courses,
    attachmentFiles,
    assignmentsByCourse,
    baseSubmissionStatuses,
    quizzes,
    calendarEvents,
    courseContentsByCourse,
    gradeItemsByCourse,
    gradeOverview,
    forums,
    discussionsByForum,
    discussionPostsByDiscussion,
    notifications,
  };
}

const SYNTHETIC_FIXTURES = {
  STUDENT,
  VALID_USERS,
  CLASS_SCHEDULE,
  moodleSample: buildMoodleFixtureState(),
};

// Startup privacy invariant check
assertNoForbiddenPersonalData(SYNTHETIC_FIXTURES, 'SYNTHETIC_FIXTURES');

module.exports = {
  FORBIDDEN_PERSONAL_LITERALS,
  assertNoForbiddenPersonalData,
  STUDENT,
  VALID_USERS,
  CLASS_SCHEDULE,
  buildMoodleFixtureState,
};
