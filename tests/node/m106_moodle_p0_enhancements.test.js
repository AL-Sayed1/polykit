'use strict';
// Unit tests for PolyKit 3.0.4 Moodle P0 enhancements:
// - Subpath/redirect site auto-discovery + dynamic User-Agent
// - Grades 2.0 normalization
// - Assignment editpdf / feedback file attachments & extension due dates

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const { APP_VERSION } = require('../../src/services/appVersion');
const { extractWwwrootFromHtml, discoverMoodleSite } = require('../../src/services/moodle/moodleUrl');
const { parseCourseGrades } = require('../../src/services/moodle/gradeHelpers');
const { parseSubmissionStatus, applyExtensionDueDate } = require('../../src/services/moodle/submissionHelpers');
const { MoodleClient } = require('../../src/services/moodleClient');
const { createConfigStore } = require('../../src/services/configStore');

test('extractWwwrootFromHtml and discoverMoodleSite resolve Moodle subpath redirects', async () => {
  assert.equal(
    extractWwwrootFromHtml('<script>var M = {"wwwroot":"https:\\/\\/lms.example.edu\\/moodle"};</script>'),
    'https://lms.example.edu/moodle'
  );

  const calls = [];
  const fakeFetch = async (url) => {
    calls.push(String(url));
    if (url === 'https://lms.example.edu/lib/ajax/service.php?info=tool_mobile_get_public_config') {
      return { ok: false, status: 404, async json() { return {}; } };
    }
    if (url === 'https://lms.example.edu/') {
      return {
        ok: true,
        status: 200,
        url: 'https://lms.example.edu/moodle/login/index.php',
        async text() { return '<html>"wwwroot":"https:\\/\\/lms.example.edu\\/moodle"</html>'; },
      };
    }
    if (url === 'https://lms.example.edu/moodle/lib/ajax/service.php?info=tool_mobile_get_public_config') {
      return {
        ok: true,
        status: 200,
        async json() {
          return [{ error: false, data: { wwwroot: 'https://lms.example.edu/moodle', typeoflogin: 1, lang: 'en' } }];
        },
      };
    }
    return { ok: false, status: 404 };
  };

  const out = await discoverMoodleSite('lms.example.edu', { fetchImpl: fakeFetch, userAgent: `PolyKit/${APP_VERSION}` });
  assert.equal(out.baseUrl, 'https://lms.example.edu/moodle');
  assert.equal(out.publicConfig?.typeoflogin, 1);
  assert.ok(calls.length >= 2);
});

test('MoodleClient sends dynamic User-Agent and retries login after subpath redirect discovery', async () => {
  const seenUa = [];
  const srv = http.createServer((req, res) => {
    seenUa.push(req.headers['user-agent'] || '');
    if (req.url === '/login/token.php') {
      res.writeHead(404, { 'Content-Type': 'text/html' });
      res.end('<html>Not Found</html>');
      return;
    }
    if (req.url === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end('<html>M.cfg = {"wwwroot":"http://127.0.0.1:' + srv.address().port + '/moodle"}</html>');
      return;
    }
    if (req.url?.startsWith('/moodle/lib/ajax/service.php')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([{ error: false, data: { wwwroot: `http://127.0.0.1:${srv.address().port}/moodle`, typeoflogin: 1 } }]));
      return;
    }
    if (req.url === '/moodle/login/token.php') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ token: 'tok_subpath_123' }));
      return;
    }
    if (req.url === '/moodle/webservice/rest/server.php') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ userid: 7, username: 'demo', fullname: 'Demo User', sitename: 'Demo LMS' }));
      return;
    }
    res.writeHead(404);
    res.end('missing');
  });

  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pk-moodle-disc-'));
  try {
    const store = createConfigStore({ configDir: tmpDir });
    const client = new MoodleClient({ store, minRequestIntervalMs: 0 });
    const rootUrl = `http://127.0.0.1:${srv.address().port}`;
    const info = await client.loginWithCredentials('demo', 'secret', rootUrl);
    assert.equal(info.userid, 7);
    assert.equal(client.baseUrl, `${rootUrl}/moodle`);
    assert.ok(seenUa.every((ua) => ua === `PolyKit/${APP_VERSION}`));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('no hardcoded PolyKit/2.x User-Agent strings remain in src/', () => {
  for (const rel of ['src/services/moodleClient.js', 'src/services/outlookCalendar.js']) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.doesNotMatch(txt, /PolyKit\/2\.\d+/);
    assert.ok(txt.includes('APP_VERSION'));
  }
});

test('parseCourseGrades preserves weights, range, letter, average, feedback, and category rows', () => {
  const parsed = parseCourseGrades(
    {
      usergrades: [
        {
          gradeitems: [
            { id: 1, itemname: 'Midterm', itemtype: 'mod', itemmodule: 'quiz', graderaw: 80, gradeformatted: '80.00', grademin: 0, grademax: 100, percentageformatted: '80.00 %', weightraw: 0.4, weightformatted: '40.00 %', averageformatted: '72.00', rangeformatted: '0–100', lettergradeformatted: 'B', feedback: 'Solid proof' },
            { id: 2, itemname: 'Labs', itemtype: 'category', graderaw: 18, gradeformatted: '18.00', grademin: 0, grademax: 20, percentageformatted: '90.00 %' },
            { id: 3, itemname: 'Course Total', itemtype: 'course', graderaw: 80, gradeformatted: '80.00', grademax: 100, percentageformatted: '80.00 %' },
          ],
        },
      ],
    },
    { id: 10, fullname: 'Algorithms', shortname: 'CS201' },
    { htmlToCleanText: (s) => s }
  );

  assert.equal(parsed.items.length, 2);
  assert.equal(parsed.items[0].weight_raw, 0.4);
  assert.equal(parsed.items[0].letter_grade, 'B');
  assert.equal(parsed.items[0].average_formatted, '72.00');
  assert.equal(parsed.items[0].range_formatted, '0–100');
  assert.equal(parsed.items[0].feedback, 'Solid proof');
  assert.equal(parsed.items[1].is_category, true);
  assert.equal(parsed.course_total.percentage, '80.00 %');
});

test('parseSubmissionStatus extracts feedback files (editpdf & attachments) and applies extensionduedate', () => {
  const status = parseSubmissionStatus(
    {
      lastattempt: {
        gradingstatus: 'graded',
        extensionduedate: 1900000000,
        submission: {
          status: 'submitted',
          timemodified: 1899900000,
          plugins: [],
        },
      },
      feedback: {
        gradefordisplay: '92 / 100',
        plugins: [
          { type: 'comments', editorfields: [{ text: '<p>Great structure.</p>' }] },
          { type: 'editpdf', fileareas: [{ files: [{ filename: 'marked.pdf', filesize: 1234, fileurl: 'https://moodle.test/marked.pdf' }] }] },
          { type: 'file', fileareas: [{ files: [{ filename: 'rubric.docx', filesize: 456, fileurl: 'https://moodle.test/rubric.docx' }] }] },
        ],
      },
    },
    {
      htmlToCleanText: (s) => String(s || '').replace(/<[^>]+>/g, '').trim(),
      formatTimestamp: (ts) => `ts:${ts}`,
    }
  );

  assert.equal(status.feedback_text, 'Great structure.');
  assert.equal(status.feedback_files.length, 2);
  assert.equal(status.feedback_files[0].kind, 'annotated_pdf');
  assert.equal(status.feedback_files[1].kind, 'feedback_file');
  assert.equal(status.extension_duedate, 1900000000);

  const assign = { id: 5, duedate: 1800000000, is_overdue: true, hours_left: -10 };
  applyExtensionDueDate(assign, status, 1850000000);
  assert.equal(assign.is_overdue, false);
  assert.equal(assign.effective_duedate, 1900000000);
  assert.ok(assign.hours_left > 0);
});
