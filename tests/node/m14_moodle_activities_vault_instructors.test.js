const test = require('node:test');
const { EXPECTED_MCP_TOOL_COUNT, EXPECTED_MCP_TOOL_NAMES } = require('../shared/contracts');
const assert = require('node:assert/strict');
const { readSourceGroup } = require('../shared/sourceTree');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const {
  decodeHtmlEntities,
  parseChecklistHtml,
  parseOublogHtml,
  parseQuestionnaireMobileHtml,
  parseQuestionnaireRespondHtml,
  classifyExternalUrl,
  detectOnlineClasses,
  parseVideoEmbedUrl,
} = require('../../src/services/moodleWebActivities');
const { MoodleClient } = require('../../src/services/moodleClient');
const { OfflineVault } = require('../../src/services/offlineVault');
const { DownloadManager } = require('../../src/services/downloadManager');
const { extractMaterialText } = require('../../src/services/documentExtractor');
const { createConfigStore } = require('../../src/services/configStore');
const { startHttpServer } = require('../../src/mcp/mcpServer');
const { createElectronMockHarness } = require('../e2e/helpers/electronRunner');

function makeTempDir(prefix = 'polykit-m14-') {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function parseMcpHttpBody(rawText, contentType = '') {
  if (contentType.includes('text/event-stream') || rawText.includes('event: message')) {
    const dataLine = rawText.split(/\r?\n/).find((line) => line.startsWith('data:'));
    if (dataLine) return JSON.parse(dataLine.slice(5).trim());
  }
  return JSON.parse(rawText);
}

test('moodleWebActivities parses entities, checklist, oublog, questionnaire, external URLs, and online classes', () => {
  assert.equal(decodeHtmlEntities('Web &amp; AI &#039;2026&#039; &quot;Test&quot;'), 'Web & AI \'2026\' "Test"');

  const clLogin = parseChecklistHtml('<form id="login" action="/login/index.php"><input type="password" name="password"/></form>');
  assert.equal(clLogin.requiresLogin, true);

  const clHtml = `
    <div id="checklistouter">
      <h1>Week 2 Checklist</h1>
      <div class="checklist_progress_percent">50%</div>
      <form id="checklistform" action="/mod/checklist/view.php">
        <input type="hidden" name="sesskey" value="abc123" />
        <input type="hidden" name="id" value="302355" />
        <input type="hidden" name="checklist" value="1150" />
        <ul>
          <li class="checklist-heading">Core Tasks</li>
          <li class="checklistitem"><input type="checkbox" name="items[]" value="10" checked /> Read lecture slides <span class="checklist-itemdue">Mon 10:00</span></li>
          <li class="checklistitem"><input type="checkbox" name="items[]" value="11" /> Complete lab exercise</li>
        </ul>
      </form>
    </div>
  `;
  const cl = parseChecklistHtml(clHtml, 'https://moodle.example.edu/moodle');
  assert.equal(cl.requiresLogin, false);
  assert.equal(cl.sesskey, 'abc123');
  assert.equal(cl.progressPercent, 50);
  assert.equal(cl.checkedCount, 1);
  assert.equal(cl.totalCount, 2);
  assert.equal(cl.items[0].isHeading, true);
  assert.equal(cl.items[1].checked, true);
  assert.equal(cl.items[1].dueDate, 'Mon 10:00');
  assert.equal(cl.items[2].checked, false);

  const obHtml = `
    <div class="oublog">
      <a href="/mod/oublog/editpost.php?blog=155">New blog post</a>
      <article class="oublog-post" id="post-99">
        <h3 class="oublog-title"><a href="/mod/oublog/viewpost.php?post=99">Week 3 Reflection</a></h3>
        <div class="oublog-postedby">by <a>Student A</a></div>
        <div class="oublog-postdate">Monday, 7 Dec 2026</div>
        <div class="oublog-post-content"><p>Learned prompt engineering basics.</p></div>
        <div class="oublog-post-comments">2 comments</div>
      </article>
    </div>
  `;
  const ob = parseOublogHtml(obHtml, 'https://moodle.example.edu/moodle');
  assert.equal(ob.requiresLogin, false);
  assert.equal(ob.canAddPost, true);
  assert.equal(ob.posts.length, 1);
  assert.equal(ob.posts[0].title, 'Week 3 Reflection');
  assert.equal(ob.posts[0].author, 'Student A');
  assert.equal(ob.posts[0].commentsCount, 2);

  const qClosed = parseQuestionnaireMobileHtml('<ion-card><ion-card-content>The questionnaire was closed on Monday.</ion-card-content></ion-card>');
  assert.equal(qClosed.status, 'closed');
  assert.equal(qClosed.canRespond, false);

  const qOpen = parseQuestionnaireMobileHtml('<ion-card><ion-card-content><button core-site-plugins-new-content>Answer</button></ion-card-content></ion-card>');
  assert.equal(qOpen.status, 'open');
  assert.equal(qOpen.canRespond, true);

  const qSimple = parseQuestionnaireRespondHtml(`
    <ion-card>
      <ion-list-header><ion-badge color="dark">1</ion-badge><core-format-text text="Rate the session"></core-format-text><ion-badge color="danger">Required</ion-badge></ion-list-header>
      <ion-radio-group [(ngModel)]="CONTENT_OTHERDATA.q_1">
        <ion-item><ion-label>Great</ion-label><ion-radio value="1"></ion-radio></ion-item>
        <ion-item><ion-label>Good</ion-label><ion-radio value="2"></ion-radio></ion-item>
      </ion-radio-group>
    </ion-card>
  `);
  assert.equal(qSimple.isComplex, false);
  assert.equal(qSimple.questions.length, 1);
  assert.equal(qSimple.questions[0].type, 'radio');
  assert.equal(qSimple.questions[0].fieldName, 'q_1');

  const qComplex = parseQuestionnaireRespondHtml(`
    <ion-card>
      <ion-list-header><ion-badge color="dark">1</ion-badge><core-format-text text="Matrix"></core-format-text></ion-list-header>
      <table><tr><td>Rate</td></tr></table>
    </ion-card>
  `);
  assert.equal(qComplex.isComplex, true);

  assert.equal(classifyExternalUrl('https://www.youtube.com/watch?v=abc').category, 'youtube');
  assert.equal(classifyExternalUrl('https://github.com/AL-Sayed1/polykit').category, 'code');
  assert.equal(classifyExternalUrl('https://claude.ai/artifact/xyz').category, 'ai');
  const internalUrl = classifyExternalUrl(
    'https://moodle.example.edu/moodle/mod/book/view.php?id=302353&amp;chapterid=49132',
    'https://moodle.example.edu/moodle'
  );
  assert.equal(internalUrl.category, 'moodle');
  assert.equal(internalUrl.url, 'https://moodle.example.edu/moodle/mod/book/view.php?id=302353&chapterid=49132');
  assert.equal(internalUrl.internalMod?.cmid, 302353);

  const online = detectOnlineClasses(
    {
      courses: [
        { subject: 'IT', courseNumber: '6011', title: 'Security', instructionalMethod: 'Blended', meetings: [{ locationLabel: 'Online / TBA' }] },
      ],
    },
    [{ id: 10, cmid: 90, course: 585, course_shortname: 'IT6011', name: 'Live Lab' }]
  );
  assert.equal(online.hasOnlineOrBbb, true);
  assert.equal(online.onlineScheduleClasses.length, 1);
  assert.equal(online.onlineScheduleClasses[0].matchingRooms.length, 1);
});

test('MoodleClient supports choice, feedback, questionnaire, BBB, h5p, url, entity decoding, and has NO quiz submission APIs', async () => {
  const tmp = makeTempDir();
  const prevFetch = global.fetch;
  let choiceSubmitted = false;
  let feedbackSubmitted = false;

  global.fetch = async (_url, init) => {
    const params = new URLSearchParams(String(init?.body || ''));
    const fn = params.get('wsfunction');
    const json = (obj) => new Response(JSON.stringify(obj), { status: 200, headers: { 'Content-Type': 'application/json' } });

    if (fn === 'core_webservice_get_site_info') return json({ userid: 42, username: 's1', fullname: 'Student One' });
    if (fn === 'core_enrol_get_users_courses') return json([{ id: 10, shortname: 'IT6011', fullname: 'Net &amp; Sec', startdate: 1700000000, enddate: 0 }]);
    if (fn === 'core_course_get_contents') {
      return json([
        {
          id: 1,
          name: 'Week 1 &amp; Intro',
          modules: [
            {
              id: 101,
              instance: 501,
              modname: 'url',
              name: 'Claude &amp; AI',
              uservisible: true,
              availabilityinfo: 'Available after Week 1',
              completion: 1,
              completiondata: { state: 1 },
              contents: [{ type: 'url', filename: 'Link', fileurl: 'https://claude.ai/artifact/1?a=1&amp;b=2' }],
            },
          ],
        },
      ]);
    }
    if (fn === 'mod_choice_get_choices_by_courses') {
      return json({ choices: [{ id: 501, coursemodule: 201, course: 10, name: 'Group Slot', allowupdate: true, limitanswers: true, showresults: 2 }] });
    }
    if (fn === 'mod_choice_get_choice_options') {
      return json({
        options: [
          { id: 1, text: 'Group A', maxanswers: 1, countanswers: choiceSubmitted ? 1 : 0, checked: choiceSubmitted, disabled: false },
          { id: 2, text: 'Group B', maxanswers: 1, countanswers: 1, checked: false, disabled: true },
        ],
      });
    }
    if (fn === 'mod_choice_get_choice_results') {
      return json({ options: [{ id: 1, numberofuser: choiceSubmitted ? 1 : 0, percentageamount: choiceSubmitted ? 50 : 0 }] });
    }
    if (fn === 'mod_choice_submit_choice_response') {
      choiceSubmitted = true;
      return json({ answers: [{ id: 9, choiceid: 501, optionid: 1 }] });
    }
    if (fn === 'mod_choice_delete_choice_responses') {
      choiceSubmitted = false;
      return json({ status: true });
    }
    if (fn === 'mod_feedback_get_feedbacks_by_courses') {
      return json({ feedbacks: [{ id: 1230, coursemodule: 301, course: 10, name: 'Ack', intro: '<p>Read carefully</p>', anonymous: 1 }] });
    }
    if (fn === 'mod_feedback_get_feedback_access_information') {
      return json({ isopen: true, isempty: false, isalreadysubmitted: feedbackSubmitted, cancomplete: true, cansubmit: true, isanonymous: true });
    }
    if (fn === 'mod_feedback_get_items') {
      return json({
        items: [
          { id: 40, typ: 'textarea', name: 'Full Name', presentation: '30|5', required: true, hasvalue: 1 },
          { id: 41, typ: 'multichoice', name: 'Agree?', presentation: 'r>>>>>I agree|No', required: true, hasvalue: 1 },
        ],
      });
    }
    if (fn === 'mod_feedback_launch_feedback') return json({ gopage: 0 });
    if (fn === 'mod_feedback_process_page') {
      feedbackSubmitted = true;
      return json({ completed: true, siteaftersubmit: '' });
    }
    if (fn === 'mod_bigbluebuttonbn_get_bigbluebuttonbns_by_courses') {
      return json({ bigbluebuttonbns: [{ id: 77, cmid: 707, course: 10, name: 'Live Lecture Room', record: true }] });
    }
    if (fn === 'mod_bigbluebuttonbn_meeting_info') {
      return json({ cmid: 707, statusrunning: true, participantcount: 14, joinurl: 'https://bbb.example/join/77' });
    }
    if (fn === 'mod_bigbluebuttonbn_can_join') return json({ canjoin: true });
    if (fn === 'mod_bigbluebuttonbn_get_join_url') return json({ join_url: 'https://bbb.example/join/77' });
    if (fn === 'mod_bigbluebuttonbn_get_recordings') {
      return json({
        tabledata: {
          data: JSON.stringify([{ id: 'r1', recording: 'Lecture 1', date: 'Dec 7', duration: '45m', playback: '<a href="https://bbb.example/rec/1">Presentation</a>' }]),
        },
      });
    }
    if (fn === 'mod_h5pactivity_get_h5pactivities_by_courses') {
      return json({ h5pactivities: [{ id: 88, coursemodule: 808, course: 10, name: 'H5P Check' }] });
    }
    if (fn === 'mod_h5pactivity_get_h5pactivity_access_information') return json({ canreviewattempts: true, cansubmit: true });
    if (fn === 'mod_h5pactivity_get_user_attempts') {
      return json({ userattempts: [{ userid: 42, attempts: [{ id: 1, attempt: 1, rawscore: 8, maxscore: 10, timemodified: 1700000000 }] }] });
    }
    if (fn === 'mod_url_view_url') return json({ status: true });
    return json({});
  };

  try {
    const client = new MoodleClient({ configPath: path.join(tmp, 'config.json'), minRequestIntervalMs: 0 });
    client.config.moodle = { base_url: 'https://moodle.example.edu/moodle', token: 'tok123', user_info: { userid: 42 } };

    // Assert NO quiz submission methods exist
    for (const bad of ['startQuizAttempt', 'processQuizAttempt', 'submitQuizAttempt', 'saveQuizAttempt']) {
      assert.equal(typeof client[bad], 'undefined', `Quiz submission method ${bad} must NOT exist`);
    }

    const secs = await client.getCourseContents(10, true);
    assert.equal(secs[0].name, 'Week 1 & Intro');
    assert.equal(secs[0].modules[0].name, 'Claude & AI');
    assert.equal(secs[0].modules[0].externalurl, 'https://claude.ai/artifact/1?a=1&b=2');
    assert.equal(secs[0].modules[0].urlMeta.category, 'ai');
    assert.equal(secs[0].modules[0].availabilityinfo, 'Available after Week 1');
    assert.equal(secs[0].modules[0].completiondata.state, 1);

    let ch = await client.getChoiceDetail(501, { courseId: 10, forceRefresh: true });
    assert.equal(ch.options[1].disabled, true);
    await client.submitChoiceResponse(501, [1]);
    ch = await client.getChoiceDetail(501, { courseId: 10, forceRefresh: true });
    assert.equal(ch.hasAnswered, true);
    await client.deleteChoiceResponses(501, []);
    ch = await client.getChoiceDetail(501, { courseId: 10, forceRefresh: true });
    assert.equal(ch.hasAnswered, false);

    let fb = await client.getFeedbackDetail(1230, { courseId: 10, forceRefresh: true });
    assert.equal(fb.items[1].options.length, 2);
    await client.submitFeedbackResponses(1230, { 40: 'Tester', 41: '1' });
    fb = await client.getFeedbackDetail(1230, { courseId: 10, forceRefresh: true });
    assert.equal(fb.isalreadysubmitted, true);

    const rooms = await client.getBigBlueButtons([10], true);
    assert.equal(rooms.length, 1);
    const info = await client.getBigBlueButtonMeetingInfo(77, { cmid: 707, forceRefresh: true });
    assert.equal(info.statusrunning, true);
    const join = await client.getBigBlueButtonJoinUrl(707, 77);
    assert.equal(join.joinUrl, 'https://bbb.example/join/77');
    const recs = await client.getBigBlueButtonRecordings(77, true);
    assert.equal(recs.length, 1);
    assert.equal(recs[0].playbacks[0].url, 'https://bbb.example/rec/1');

    const h5p = await client.getH5pActivityDetail(88, { courseId: 10, forceRefresh: true });
    assert.equal(h5p.attempts[0].rawscore, 8);
  } finally {
    global.fetch = prevFetch;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('OfflineVault supports custom folder, structured Course/Section/File layout, migration, disk usage, removal & MCP cache reuse', async () => {
  const tmp = makeTempDir();
  const customDir = path.join(tmp, 'MyPolyKitFiles');
  try {
    const store = createConfigStore({ dataDir: tmp });
    store.saveConfig({ offline_vault: { custom_dir: customDir } });
    assert.equal(store.loadConfig().offline_vault.custom_dir, path.resolve(customDir));
    // Partial save must preserve offline_vault.custom_dir
    store.saveConfig({ theme: 'light' });
    assert.equal(store.loadConfig().offline_vault.custom_dir, path.resolve(customDir));

    const vault = new OfflineVault({
      dataDir: tmp,
      getCustomDir: () => store.loadConfig().offline_vault.custom_dir,
    });

    const mockClient = {
      async getCourseContents() {
        return [
          {
            id: 1,
            name: 'Week 1: Foundations',
            modules: [
              {
                id: 11,
                name: 'Lecture Slides',
                modname: 'resource',
                files: [
                  {
                    type: 'file',
                    filename: 'Week1_Intro.txt',
                    fileurl: 'https://moodle.example/pluginfile.php/10/mod_resource/content/1/Week1_Intro.txt',
                    filesize: 44,
                    timemodified: 1700000100,
                    mimetype: 'text/plain',
                  },
                ],
              },
            ],
          },
        ];
      },
      async downloadFile(_url, destPath) {
        fs.mkdirSync(path.dirname(destPath), { recursive: true });
        fs.writeFileSync(destPath, 'Example University BCNF Normalization Guide', 'utf8');
        return destPath;
      },
    };

    const syncRes = await vault.syncCourse(mockClient, 585, 'IT6011', {
      forceRefresh: true,
      politeDelayMs: 0,
      courseFullname: 'IT6011 Network Security',
    });
    assert.equal(syncRes.added, 1);

    const status = vault.getDetailedStatus();
    assert.equal(status.isCustomDir, true);
    assert.equal(status.courseList.length, 1);
    assert.equal(status.courseList[0].courseFullname, 'IT6011 Network Security');
    assert.ok(status.courseList[0].totalBytes >= 44);
    const expectedSubpath = path.join(customDir, 'IT6011', 'Week 1 Foundations', 'Week1_Intro.txt');
    assert.ok(fs.existsSync(expectedSubpath), `Expected structured file at ${expectedSubpath}`);

    // Spotlight search finds file in custom folder
    const hits = vault.search('Normalization', {});
    assert.equal(hits.length, 1);
    assert.equal(hits[0].localPath, expectedSubpath);

    // DownloadManager & MCP share files from custom folder with zero network calls
    const dm = new DownloadManager({ dataDir: tmp, offlineVault: vault });
    const cacheHit = dm.resolveCachedFile({
      fileurl: 'https://moodle.example/pluginfile.php/10/mod_resource/content/1/Week1_Intro.txt?token=abc',
      filename: 'Week1_Intro.txt',
    });
    assert.equal(cacheHit?.source, 'offline_vault');
    assert.equal(cacheHit?.localPath, expectedSubpath);

    // Migrate back to default vault dir cleanly
    const migrated = vault.setCustomDir('', { migrate: true });
    assert.equal(migrated.isCustomDir, false);
    assert.equal(fs.existsSync(expectedSubpath), false);
    const hitsAfterMove = vault.search('Normalization', {});
    assert.equal(hitsAfterMove.length, 1);
    assert.ok(fs.existsSync(hitsAfterMove[0].localPath));

    // Verify MCP server reuses custom dir via getSharedDownloadContext
    const customDir2 = path.join(tmp, 'MovedVault2');
    vault.setCustomDir(customDir2, { migrate: true });
    store.saveConfig({ offline_vault: { custom_dir: customDir2 } });
    const mcpSrv = await startHttpServer({ port: 0, deps: { dataDir: tmp } });
    try {
      const resp = await fetch(`http://127.0.0.1:${mcpSrv.port}/health`);
      const health = await resp.json();
      assert.equal(health.tools, EXPECTED_MCP_TOOL_COUNT);
    } finally {
      await new Promise((r) => mcpSrv.httpServer.close(r));
    }

    // Remove subject cleans up files & Spotlight index
    const afterRemove = vault.removeCourse(585);
    assert.equal(afterRemove.totalFiles, 0);
    assert.equal(vault.search('Normalization', {}).length, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('documentExtractor PDF fallback handles TJ kerning and hex strings cleanly', () => {
  const pdfStreamContent = 'BT\n[(Net) -10 (work) -220 (Secur) 5 (ity)] TJ\n<43616d707573> Tj\nET';
  const compressed = zlib.deflateSync(Buffer.from(pdfStreamContent, 'latin1'));
  const fakePdf = Buffer.concat([
    Buffer.from('%PDF-1.4\n1 0 obj\n<< /Length 99 >>\nstream\n', 'latin1'),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);
  const res = extractMaterialText(fakePdf, { filename: 'lecture.pdf' });
  assert.match(res.text, /Network Security/i);
  assert.match(res.text, /Campus/);
});

test('main.js allows mailto: & custom vault dir', async () => {
  const tmp = makeTempDir();
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;
  const harness = createElectronMockHarness({ dataDir: tmp, platform: 'win32' });
  try {
    const api = harness.loadPreload();
    assert.equal(typeof api.moodle.choiceDetail, 'function');
    assert.equal(typeof api.moodle.feedbackDetail, 'function');
    assert.equal(typeof api.moodle.checklistDetail, 'function');
    assert.equal(typeof api.moodle.oublogDetail, 'function');
    assert.equal(typeof api.moodle.bbbJoinUrl, 'function');
    assert.equal(typeof api.vault.setCustomDir, 'function');

    harness.electronMock.shell.openPath = async () => '';
    const mainMod = harness.loadMain();
    assert.equal(typeof mainMod.runVaultSyncAll, 'function');
    assert.equal(await harness.invokeIpc('shell:openExternal', 'mailto:ali@example.edu?subject=Hi'), true);
    assert.equal(await harness.invokeIpc('shell:openExternal', 'file:///C:/Windows/win.ini'), false);

    const customDir = path.join(tmp, 'CustomVault');
    // Unapproved directory must be rejected until chosen via the native picker.
    const unapprovedRes = await harness.invokeIpc('vault:setCustomDir', customDir, { migrate: false });
    assert.equal(unapprovedRes.success, false);
    harness.electronMock.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [customDir] });
    const pickRes = await harness.invokeIpc('vault:pickCustomDir');
    assert.equal(pickRes.success, true);
    assert.equal(pickRes.dirPath, path.resolve(customDir));
    const setRes = await harness.invokeIpc('vault:setCustomDir', customDir, { migrate: false });
    assert.equal(setRes.success, true);
    assert.equal(setRes.status.filesDir, path.resolve(customDir));
    const openRes = await harness.invokeIpc('vault:openFolder', customDir);
    assert.equal(openRes.success, true);
  } finally {
    harness.restore();
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('Renderer index.html & app.js expose Offline Manager, Instructor Cards, lazy section rendering, and video cards cleanly', () => {
  const html = readSourceGroup('html');
  const appJs = readSourceGroup('renderer');
  assert.ok(!html.includes('id="dash-live-class-strip"'), 'Recorded lectures banner should be removed from Today schedule');
  for (const id of [
    'btn-dash-instructors-toggle',
    'dash-instructors-strip',
    'settings-offline-card',
    'set-vault-dir-label',
    'btn-set-vault-pick-dir',
    'settings-vault-courses-list',
    'bbb-recordings-sheet',
    'instructor-card-popover',
  ]) {
    assert.ok(html.includes(`id="${id}"`), `Missing DOM landmark #${id} in index.html`);
  }
  assert.ok(appJs.includes('buildOutlookMailComposeUrl'), 'Missing Outlook compose URL helper in app.js');
  assert.ok(appJs.includes('renderSettingsOfflineVault'), 'Missing Settings offline vault manager in app.js');
  assert.ok(appJs.includes('mod-inline-checklist-'), 'Missing inline checklist renderer in app.js');
  assert.ok(appJs.includes('mod-inline-oublog-'), 'Missing inline oublog renderer in app.js');
  assert.ok(appJs.includes('data-lazy-sec='), 'Missing lazy section rendering in app.js');
  assert.ok(appJs.includes('course-sec-summary-rich'), 'Missing rich section summary class in app.js');
  assert.ok(appJs.includes('moodle-video-card'), 'Missing click-to-play video card in app.js');
  assert.ok(!appJs.includes("pane.querySelector('[data-ws-tab="), 'Broken pane.querySelector forum click bug should be gone');
});

test('parseVideoEmbedUrl & MoodleClient preserve section summary HTML and decode forum entities', async () => {
  const vmPriv = parseVideoEmbedUrl('https://vimeo.com/1060225544/a40122d4b4?share=copy');
  assert.equal(vmPriv.provider, 'vimeo');
  assert.equal(vmPriv.id, '1060225544');
  assert.equal(vmPriv.hash, 'a40122d4b4');
  assert.equal(vmPriv.embedUrl, 'https://player.vimeo.com/video/1060225544?h=a40122d4b4&dnt=1');

  const vmPub = parseVideoEmbedUrl('https://vimeo.com/987654321');
  assert.equal(vmPub.embedUrl, 'https://player.vimeo.com/video/987654321?dnt=1');

  const yt = parseVideoEmbedUrl('https://youtu.be/dQw4w9WgXcQ');
  assert.equal(yt.provider, 'youtube');
  assert.equal(yt.embedUrl, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0');

  const tmp = makeTempDir('polykit-sum-');
  const prevDataDir = process.env.POLYKIT_DATA_DIR;
  process.env.POLYKIT_DATA_DIR = tmp;
  try {
    const client = new MoodleClient(createConfigStore({ dataDir: tmp }));
    client.token = 'tok-sum';
    client.call = async (fn) => {
      if (fn === 'core_course_get_contents') {
        return [
          {
            id: 100,
            name: 'About the course',
            summary: '<table><tr><td><strong>Course Aim</strong></td></tr></table>',
            modules: [],
          },
        ];
      }
      if (fn === 'mod_forum_get_forums_by_courses') {
        return [{ id: 7240, cmid: 276372, course: 1663, name: 'Q&amp;A &amp; Intro', numdiscussions: 1 }];
      }
      if (fn === 'mod_forum_get_forum_discussions') {
        return {
          discussions: [
            {
              discussion: 11,
              subject: 'Welcome &amp; &#039;AI&#039;',
              userfullname: 'Dr &amp; Prof',
              message: '<p>Hello &amp; welcome</p>',
              numreplies: 0,
            },
          ],
        };
      }
      return [];
    };

    const contents = await client.getCourseContents(1663, true);
    assert.ok(Array.isArray(contents));
    assert.equal(contents[0].summary_html, '<table><tr><td><strong>Course Aim</strong></td></tr></table>');
    assert.ok(contents[0].summary.includes('Course Aim'));

    const forums = await client.getCourseForums(1663, true);
    assert.equal(forums[0].name, 'Q&A & Intro');

    const discs = await client.getForumDiscussions(7240, 1, 20, true);
    assert.equal(discs.discussions[0].subject, "Welcome & 'AI'");
    assert.equal(discs.discussions[0].author, 'Dr & Prof');
  } finally {
    if (prevDataDir === undefined) delete process.env.POLYKIT_DATA_DIR;
    else process.env.POLYKIT_DATA_DIR = prevDataDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
