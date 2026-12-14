'use strict';

const http = require('node:http');
const {
  STUDENT,
  VALID_USERS,
  buildMoodleFixtureState,
} = require('../fixtures/syntheticData');
const { CODERUNNER_REVIEW_QUESTIONS } = require('../fixtures/coderunnerReview');

function readBodyBuffer(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function parseMultipartFormData(contentType, bodyBuffer) {
  const match = String(contentType || '').match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!match) return { fields: {}, files: [] };
  const boundary = match[1] || match[2];
  const delimiter = Buffer.from(`--${boundary}`);
  const fields = {};
  const files = [];

  let pos = bodyBuffer.indexOf(delimiter);
  while (pos !== -1) {
    const start = pos + delimiter.length;
    if (bodyBuffer.slice(start, start + 2).equals(Buffer.from('--'))) break;
    const nextPos = bodyBuffer.indexOf(delimiter, start);
    if (nextPos === -1) break;

    let part = bodyBuffer.slice(start, nextPos);
    if (part.slice(0, 2).equals(Buffer.from('\r\n'))) part = part.slice(2);
    if (part.slice(-2).equals(Buffer.from('\r\n'))) part = part.slice(0, -2);

    const headerEnd = part.indexOf(Buffer.from('\r\n\r\n'));
    if (headerEnd !== -1) {
      const headerStr = part.slice(0, headerEnd).toString('utf8');
      const contentBuf = part.slice(headerEnd + 4);
      const dispMatch = headerStr.match(/Content-Disposition:\s*form-data;\s*([^;\r\n]+(?:;\s*[^;\r\n]+)*)/i);
      const nameMatch = headerStr.match(/name="([^"]+)"/i);
      const fileMatch = headerStr.match(/filename="([^"]*)"/i);
      const typeMatch = headerStr.match(/Content-Type:\s*([^\r\n]+)/i);

      if (dispMatch && nameMatch) {
        const fieldName = nameMatch[1];
        if (fileMatch) {
          files.push({
            fieldName,
            filename: fileMatch[1] || 'upload.bin',
            mimetype: typeMatch ? typeMatch[1].trim() : 'application/octet-stream',
            bytes: contentBuf,
          });
        } else {
          fields[fieldName] = contentBuf.toString('utf8');
        }
      }
    }
    pos = nextPos;
  }

  return { fields, files };
}

function sendJsonRaw(res, statusCode, data, headers = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    ...headers,
  });
  res.end(JSON.stringify(data));
}

function startTrackedServer(handler) {
  const sockets = new Set();
  const server = http.createServer(async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      if (!res.headersSent) {
        sendJsonRaw(res, 500, { error: err.message || 'Mock server error' });
      } else {
        res.end();
      }
    }
  });

  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        port: addr.port,
        close: () =>
          new Promise((resClose) => {
            if (typeof server.closeAllConnections === 'function') {
              server.closeAllConnections();
            }
            for (const s of sockets) {
              try {
                s.destroy();
              } catch {
                // ignore
              }
            }
            sockets.clear();
            server.close(() => resClose());
          }),
      });
    });
  });
}

async function createMockPortalSuite(options = {}) {
  const validUsers = { ...VALID_USERS, ...(options.validUsers || {}) };

  const faults = {
    moodle: {
      invalidLogin: false,
      failFunction: null,
      invalidIcsToken: false,
      emptyQuizzes: false,
    },
  };

  function createFreshState() {
    return {
      requests: [],
      wsCalls: [],
      writeEndpointAttempted: false,
      drafts: {}, // assignId -> { status, onlinetext, itemid, files: [...] }
      uploadedFiles: [],
      nextItemId: 1000,
      moodleFixture: buildMoodleFixtureState(),
    };
  }

  let state = createFreshState();

  function logReq(host, req) {
    state.requests.push({
      host,
      method: req.method,
      url: req.url,
      ts: Date.now(),
    });
  }

  function resetFaults() {
    faults.moodle = {
      invalidLogin: false,
      failFunction: null,
      invalidIcsToken: false,
      emptyQuizzes: false,
    };
  }

  function resetState() {
    state = createFreshState();
  }

  // --------------------------------------------------------------------------
  // 5. Moodle 4.2.5+ Server
  // --------------------------------------------------------------------------
  const moodleHandle = await startTrackedServer(async (req, res) => {
    logReq('moodle', req);
    // The fixtures name the site https://moodle.example.edu; answer with this mock's own address, as a real site would.
    const sendJson = (r, code, data, headers) =>
      sendJsonRaw(r, code, JSON.parse(JSON.stringify(data).split('https://moodle.example.edu').join(urls.moodleOrigin)), headers);
    const u = new URL(req.url, 'http://127.0.0.1');
    const fx = state.moodleFixture;

    if (req.method === 'POST' && u.pathname === '/moodle/login/token.php') {
      const form = new URLSearchParams((await readBodyBuffer(req)).toString('utf8'));
      const username = (form.get('username') || '').trim();
      const password = form.get('password') || '';
      const service = form.get('service') || '';

      const matchedPass = validUsers[username] || validUsers[username.toUpperCase()];
      if (faults.moodle.invalidLogin || service !== 'moodle_mobile_app' || !matchedPass || matchedPass !== password) {
        return sendJson(res, 200, {
          error: 'Invalid login, please try again',
          errorcode: 'invalidlogin',
        });
      }
      return sendJson(res, 200, {
        token: STUDENT.moodleToken,
        privatetoken: STUDENT.moodlePrivateToken,
      });
    }

    if (req.method === 'POST' && u.pathname === '/moodle/webservice/upload.php') {
      const bodyBuf = await readBodyBuffer(req);
      const { fields, files } = parseMultipartFormData(req.headers['content-type'], bodyBuf);
      if (fields.token !== STUDENT.moodleToken) {
        return sendJson(res, 200, { error: 'Invalid token' });
      }
      let itemid = Number(fields.itemid || 0);
      if (!itemid) {
        state.nextItemId += 1;
        itemid = state.nextItemId;
      }
      const out = [];
      for (const f of files) {
        const entry = {
          filename: f.filename,
          filepath: '/',
          itemid,
          filesize: f.bytes.length,
          bytes: f.bytes,
        };
        state.uploadedFiles.push(entry);
        out.push({
          filename: entry.filename,
          filepath: '/',
          itemid,
          filesize: entry.filesize,
        });
      }
      return sendJson(res, 200, out);
    }

    if (
      req.method === 'GET' &&
      (u.pathname.startsWith('/moodle/webservice/pluginfile.php') || u.pathname.startsWith('/moodle/pluginfile.php'))
    ) {
      const token = u.searchParams.get('token') || '';
      if (token !== STUDENT.moodleToken) {
        return sendJson(res, 403, { error: 'Invalid pluginfile token' });
      }
      const subpath = u.pathname
        .replace(/^\/moodle\/webservice\/pluginfile\.php/, '')
        .replace(/^\/moodle\/pluginfile\.php/, '');
      const fileEntry = fx.attachmentFiles[subpath];
      if (!fileEntry) {
        return sendJson(res, 404, { error: `File not found: ${subpath}` });
      }
      res.writeHead(200, {
        'Content-Type': fileEntry.mimetype,
        'Content-Length': fileEntry.bytes.length,
      });
      return res.end(fileEntry.bytes);
    }

    if (req.method === 'GET' && u.pathname === '/moodle/calendar/export_execute.php') {
      const userid = Number(u.searchParams.get('userid') || 0);
      const authtoken = u.searchParams.get('authtoken') || '';
      if (faults.moodle.invalidIcsToken || userid !== STUDENT.moodleUserId || authtoken !== STUDENT.calendarAuthToken) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('Invalid calendar export token');
      }
      const lines = [
        'BEGIN:VCALENDAR',
        'VERSION:2.0',
        'PRODID:-//Example University//Moodle 4.2.5+//EN',
      ];
      for (const ev of fx.calendarEvents) {
        const dt = new Date(ev.timesort * 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
        lines.push('BEGIN:VEVENT');
        lines.push(`UID:moodle-ev-${ev.id}@example.edu`);
        lines.push(`DTSTART:${dt}`);
        lines.push(`DTEND:${dt}`);
        lines.push(`SUMMARY:${ev.course.shortname} - ${ev.name}`);
        lines.push('END:VEVENT');
      }
      lines.push('END:VCALENDAR');
      res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8' });
      return res.end(lines.join('\r\n'));
    }

    if (req.method === 'POST' && u.pathname === '/moodle/webservice/rest/server.php') {
      const rawBody = (await readBodyBuffer(req)).toString('utf8');
      const params = new URLSearchParams(rawBody);
      const wstoken = params.get('wstoken') || u.searchParams.get('wstoken') || '';
      const wsfunction = params.get('wsfunction') || u.searchParams.get('wsfunction') || '';

      const paramObj = {};
      for (const [k, v] of params.entries()) {
        if (k !== 'wstoken' && k !== 'wsfunction' && k !== 'moodlewsrestformat') {
          paramObj[k] = v;
        }
      }
      state.wsCalls.push({ wsfunction, params: paramObj, ts: Date.now() });

      if (wstoken !== STUDENT.moodleToken) {
        return sendJson(res, 200, {
          exception: 'moodle_exception',
          errorcode: 'invalidtoken',
          message: 'Invalid token - token not found',
        });
      }

      if (faults.moodle.failFunction && faults.moodle.failFunction === wsfunction) {
        return sendJson(res, 200, {
          exception: 'moodle_exception',
          errorcode: 'injectedfault',
          message: `Simulated Moodle WS failure for ${wsfunction}`,
        });
      }

      const courseIdsParam = [];
      for (const [k, v] of params.entries()) {
        if (/^courseids\[\d+\]$/.test(k)) courseIdsParam.push(Number(v));
      }

      switch (wsfunction) {
        case 'core_webservice_get_site_info':
          return sendJson(res, 200, fx.siteInfo);

        case 'core_enrol_get_users_courses':
          return sendJson(res, 200, fx.courses);

        case 'core_course_get_enrolled_courses_by_timeline_classification': {
          const cls = params.get('classification') || 'all';
          let list = fx.courses;
          if (cls === 'inprogress') list = fx.courses.filter((c) => !c.completed);
          else if (cls === 'past') list = fx.courses.filter((c) => c.completed);
          else if (cls === 'future') list = [];
          return sendJson(res, 200, {
            courses: list.map((c) => ({
              ...c,
              viewurl: `https://moodle.example.edu/moodle/course/view.php?id=${c.id}`,
            })),
            nextoffset: 0,
          });
        }

        case 'mod_assign_get_assignments': {
          const courses = courseIdsParam.length
            ? fx.assignmentsByCourse.filter((c) => courseIdsParam.includes(c.id))
            : fx.assignmentsByCourse;
          return sendJson(res, 200, { courses, warnings: [] });
        }

        case 'mod_assign_get_submission_status': {
          const assignId = Number(params.get('assignid') || 0);
          const draft = state.drafts[assignId];
          const base = JSON.parse(
            JSON.stringify(
              fx.baseSubmissionStatuses[assignId] || {
                lastattempt: {
                  submission: { status: 'new', timemodified: 0, plugins: [] },
                  canedit: true,
                  cansubmit: true,
                  locked: false,
                  gradingstatus: 'notgraded',
                },
                feedback: { gradefordisplay: '', plugins: [] },
              }
            )
          );
          if (draft) {
            const plugins = [];
            if (draft.onlinetext !== undefined && draft.onlinetext !== null) {
              plugins.push({
                type: 'onlinetext',
                editorfields: [{ text: draft.onlinetext }],
              });
            }
            if (draft.files && draft.files.length) {
              plugins.push({
                type: 'file',
                fileareas: [
                  {
                    files: draft.files.map((f) => ({
                      filename: f.filename,
                      filesize: f.filesize,
                      fileurl: '',
                    })),
                  },
                ],
              });
            }
            const targetKey = base.lastattempt.teamsubmission ? 'teamsubmission' : 'submission';
            base.lastattempt[targetKey] = {
              status: draft.status,
              timemodified: draft.timemodified,
              plugins,
            };
          }
          return sendJson(res, 200, base);
        }

        case 'mod_assign_save_submission': {
          const assignId = Number(params.get('assignmentid') || 0);
          const text = params.get('plugindata[onlinetext_editor][text]');
          const itemid = Number(params.get('plugindata[files_filemanager]') || 0);
          const uploadedForItem = itemid
            ? state.uploadedFiles.filter((f) => f.itemid === itemid)
            : [];
          state.drafts[assignId] = {
            status: 'draft',
            timemodified: Math.floor(Date.now() / 1000),
            onlinetext: text !== null ? text : state.drafts[assignId]?.onlinetext || '',
            itemid,
            files: uploadedForItem.length ? uploadedForItem : state.drafts[assignId]?.files || [],
          };
          return sendJson(res, 200, []);
        }

        case 'mod_assign_submit_for_grading': {
          const assignId = Number(params.get('assignmentid') || 0);
          const prev = state.drafts[assignId] || {
            onlinetext: '',
            itemid: 0,
            files: [],
          };
          state.drafts[assignId] = {
            ...prev,
            status: 'submitted',
            timemodified: Math.floor(Date.now() / 1000),
          };
          return sendJson(res, 200, []);
        }

        case 'mod_quiz_get_quizzes_by_courses': {
          if (faults.moodle.emptyQuizzes) {
            return sendJson(res, 200, { quizzes: [], warnings: [] });
          }
          const quizzes = courseIdsParam.length
            ? fx.quizzes.filter((q) => courseIdsParam.includes(q.course))
            : fx.quizzes;
          return sendJson(res, 200, { quizzes, warnings: [] });
        }

        case 'mod_quiz_get_user_attempts': {
          const quizId = Number(params.get('quizid') || 0);
          return sendJson(res, 200, {
            attempts: [
              { id: quizId * 10 + 1, attempt: 1, state: 'finished', sumgrades: 8.5, timefinish: 1730000000 },
            ],
            warnings: [],
          });
        }

        case 'mod_quiz_get_attempt_review': {
          return sendJson(res, 200, {
            grade: 8.5,
            questions: [
              {
                slot: 1,
                type: 'multichoice',
                html: '<div class="qtext"><p>Which protocol guarantees in-order reliable delivery?</p></div><div class="answer"><div class="r0"><input type="radio" checked /><div class="ml-1">TCP</div></div><div class="r1"><input type="radio" /><div class="ml-1">UDP</div></div></div><div class="outcome"><div class="rightanswer">The correct answer is: TCP</div></div>',
              },
              {
                slot: 2,
                type: 'truefalse',
                html: '<div class="qtext"><p>HTTP is stateless by default.</p></div><div class="outcome"><div class="rightanswer">The correct answer is \'True\'.</div></div>',
              },
              {
                slot: 3,
                type: 'match',
                html: '<div class="qtext"><p>Match each port to its service.</p></div><table class="answer"><tr><td class="text">HTTPS</td><td class="control"><select><option selected>443</option></select></td></tr><tr><td class="text">SSH</td><td class="control"><select><option selected>22</option></select></td></tr></table><div class="outcome"><div class="rightanswer">HTTPS -> 443, SSH -> 22</div></div>',
              },
              {
                slot: 4,
                type: 'shortanswer',
                html: '<div class="qtext"><p>Standard DNS port number?</p></div><div class="outcome"><div class="rightanswer">The correct answer is: 53</div></div>',
              },
              {
                slot: 5,
                type: 'essay',
                html: '<div class="qtext"><p>Explain TLS handshake mutual authentication briefly.</p></div><div class="qtype_essay_response">Client verifies server certificate and optionally presents its own certificate.</div>',
              },
              // K3: qtype_coderunner review questions (synthetic fixture).
              ...CODERUNNER_REVIEW_QUESTIONS.map((q) => ({ ...q, slot: q.slot + 5 })),
            ],
            warnings: [],
          });
        }

        case 'core_calendar_get_action_events_by_timesort':
        case 'core_calendar_get_calendar_upcoming_view':
          return sendJson(res, 200, { events: fx.calendarEvents });

        case 'core_calendar_get_calendar_export_token':
          return sendJson(res, 200, {
            token: STUDENT.calendarAuthToken,
            warnings: [],
          });

        case 'core_message_get_unread_notification_count':
          return sendJson(res, 200, fx.notifications.unreadNotificationCount);

        case 'core_message_get_conversations':
          return sendJson(res, 200, {
            conversations: fx.notifications.conversations,
          });

        case 'core_message_get_conversation_messages': {
          const conv = fx.notifications.conversations.find((c) => c.id === Number(params.get('convid')));
          return sendJson(res, 200, { id: conv?.id || 0, members: conv?.members || [], messages: conv?.messages || [] });
        }

        case 'core_message_mark_all_conversation_messages_as_read':
          return sendJson(res, 200, null);

        case 'core_course_get_contents': {
          const courseId = Number(params.get('courseid') || 0);
          return sendJson(res, 200, fx.courseContentsByCourse[courseId] || []);
        }

        case 'gradereport_user_get_grade_items': {
          const courseId = Number(params.get('courseid') || 0);
          return sendJson(
            res,
            200,
            fx.gradeItemsByCourse[courseId] || { usergrades: [] }
          );
        }

        case 'gradereport_overview_get_course_grades':
          return sendJson(res, 200, fx.gradeOverview);

        case 'mod_forum_get_forums_by_courses': {
          const forums = courseIdsParam.length
            ? fx.forums.filter((f) => courseIdsParam.includes(f.course))
            : fx.forums;
          return sendJson(res, 200, forums);
        }

        case 'mod_forum_get_forum_discussions': {
          const forumId = Number(params.get('forumid') || 0);
          return sendJson(res, 200, fx.discussionsByForum[forumId] || { discussions: [] });
        }

        case 'mod_forum_get_discussion_posts': {
          const discId = Number(params.get('discussionid') || 0);
          return sendJson(res, 200, fx.discussionPostsByDiscussion[discId] || { posts: [] });
        }

        case 'core_completion_get_course_completion_status':
          return sendJson(res, 200, {
            exception: 'moodle_exception',
            errorcode: 'cannotviewreport',
            message: 'You cannot view this report',
          });

        case 'core_course_get_updates_since': {
          const cid = Number(params.get('courseid') || 0);
          const mats = fx.courseContentsByCourse[cid] || [];
          const firstMod = mats[0]?.modules?.[0];
          return sendJson(res, 200, {
            instances: firstMod
              ? [
                  {
                    contextlevel: 'module',
                    id: Number(firstMod.id || 101),
                    updates: [{ name: 'content', timeupdated: Math.floor(Date.now() / 1000) - 1800 }],
                  },
                ]
              : [],
            warnings: [],
          });
        }

        case 'core_badges_get_user_badges':
          return sendJson(res, 200, {
            badges: [
              {
                id: 901,
                name: 'Early Submitter',
                description: 'Submitted coursework ahead of schedule.',
                dateissued: Math.floor(Date.now() / 1000) - 86400,
                badgeurl: `${urls?.moodle || 'https://moodle.example.edu/moodle'}/badges/badge.php?hash=mock`,
                courseid: 701,
              },
            ],
            warnings: [],
          });

        default:
          return sendJson(res, 200, {
            exception: 'dml_missing_record_exception',
            errorcode: 'unknownwsfunction',
            message: `Mock Moodle WS function not implemented: ${wsfunction}`,
          });
      }
    }

    return sendJson(res, 404, { error: `moodle route not found: ${req.method} ${u.pathname}` });
  });

  const urls = {
    moodle: `http://127.0.0.1:${moodleHandle.port}/moodle`,
    moodleOrigin: `http://127.0.0.1:${moodleHandle.port}`,
  };

  const rewriteMap = {
    'https://moodle.example.edu': urls.moodleOrigin,
  };

  return {
    urls,
    rewriteMap,
    faults,
    get state() {
      return state;
    },
    resetFaults,
    resetState,
    async close() {
      await Promise.all([
        moodleHandle.close(),
      ]);
    },
  };
}

module.exports = {
  createMockPortalSuite,
};
