'use strict';

// Starter code for `pkaddon new` and `pkaddon snippet`. Every part here passes `pkaddon check` and the
// harness smoke test (tests/m92 in PolyKit runs them all). They are starting points: change anything.

const PARTS = {
  view: {
    summary: 'A page with its own sidebar button (api.views.add), talking to the main module.',
    needs: ['main'],
    manifest: (m, v) => {
      m.shortcuts = [...(m.shortcuts || []), { name: 'open', label: `Open ${v.NAME}`, description: `Shows the ${v.NAME} page.`, keys: { win: 'Mod+Alt+Y', mac: 'Mod+Alt+Y' }, view: v.ID }];
    },
    app: `  // A page with a sidebar button. Inline <script> and on*="" attributes never run: attach listeners in code.
  const page = api.views.add({
    id: '{{ID}}',
    title: '{{NAME}}',
    icon: '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="2" width="12" height="12" rx="3"/><path d="M5 8h6"/></svg>',
    html: \`
      <div class="{{ID}}-page">
        <h2 class="{{ID}}-title">{{NAME}}</h2>
        <p class="{{ID}}-text" data-role="greeting">Loading…</p>
        <button class="btn" type="button" data-action="refresh">Refresh</button>
      </div>\`,
    onShow: () => refresh(),
  });
  const greeting = page.querySelector('[data-role="greeting"]');

  async function refresh() {
    const res = await api.invoke('{{ID}}:hello', { from: 'view' });
    greeting.textContent = res && res.success ? res.text : (res && res.message) || 'Something went wrong.';
  }
  page.querySelector('[data-action="refresh"]').addEventListener('click', refresh);
`,
    css: `/* Scope every rule to your own classes so PolyKit's look stays intact. Theme colours: references/ui-kit.md */
.{{ID}}-page { padding: 24px; display: flex; flex-direction: column; gap: 12px; align-items: flex-start; }
.{{ID}}-title { margin: 0; font-size: 20px; color: var(--text-primary); }
.{{ID}}-text { margin: 0; color: var(--text-secondary); }
`,
    main: `  // Handlers your app scripts call with api.invoke(name, ...args). Return plain JSON.
  api.ipc.handle('{{ID}}:hello', async (args) => {
    const name = (await api.moodle.signedIn()) ? 'student' : 'there';
    return { success: true, text: \`Hello, \${name}! (asked from \${(args && args.from) || 'somewhere'})\` };
  });
`,
  },
  widget: {
    summary: 'A Today card (api.widgets.register) that updates on every Today redraw.',
    app: `  // A Today card. Ids of cards, views and help pages: start them with your addon id.
  api.widgets.register({
    id: '{{ID}}-card',
    title: '{{NAME}}',
    description: 'What this card shows, for the Add card menu.',
    defaultSize: { w: 4, h: 4 },
    minSize: { w: 3, h: 3 },
    html: '<div class="{{ID}}-card"><div class="{{ID}}-card-value">0</div><div class="{{ID}}-card-label">open tasks</div></div>',
    update(data, w) {
      const open = api.tasks.list().filter((t) => !t.completed).length;
      w.root.querySelector('.{{ID}}-card-value').textContent = String(open);
    },
  }, { autoAdd: false });
`,
    css: `.{{ID}}-card { height: 100%; display: flex; flex-direction: column; justify-content: center; align-items: center; gap: 4px; }
.{{ID}}-card-value { font-size: 32px; font-weight: 700; color: var(--accent); }
.{{ID}}-card-label { color: var(--text-secondary); font-size: 13px; }
`,
  },
  settings: {
    summary: 'A row in Settings (api.settings.addRow) saved through the main module (api.settings.get/set).',
    needs: ['main'],
    app: `  // A setting in Settings > General. Saved by the main module in your addon's own settings.
  const row = api.settings.addRow({
    section: 'general',
    title: '{{NAME}}: show greeting',
    description: 'Turn the greeting on or off.',
    html: '<input type="checkbox" class="toggle-switch" data-setting="greeting" aria-label="Show greeting">',
  });
  const box = row.querySelector('[data-setting="greeting"]');
  api.invoke('{{ID}}:settings:get').then((s) => { box.checked = !s || s.greeting !== false; });
  box.addEventListener('change', () => api.invoke('{{ID}}:settings:set', { greeting: box.checked }));
`,
    main: `  // Your addon's own settings (a JSON object kept by PolyKit).
  api.ipc.handle('{{ID}}:settings:get', () => api.settings.get());
  api.ipc.handle('{{ID}}:settings:set', (patch) => api.settings.set({ ...api.settings.get(), ...(patch || {}) }));
`,
  },
  shortcut: {
    summary: 'A keyboard shortcut that runs code (manifest "shortcuts" + api.shortcuts.on). It appears in Settings > Shortcuts.',
    manifest: (m, v) => {
      m.shortcuts = [...(m.shortcuts || []), { name: 'say-hi', label: `${v.NAME}: say hi`, description: 'Shows a short message.', keys: { win: 'Mod+Alt+J', mac: 'Mod+Alt+J' } }];
    },
    app: `  // Runs when the person presses the "say-hi" keys (they can change them in Settings > Shortcuts).
  api.shortcuts.on('say-hi', () => api.toast(\`Hi from {{NAME}}! (\${api.shortcuts.label('say-hi') || 'no keys set'})\`));
`,
  },
  main: {
    summary: 'The main module (Node.js): handlers, Moodle data, files, notifications.',
    main: `  // Runs once at start-up, before any window opens. Start slow work without awaiting it.
  api.log.info('{{NAME}} started', api.appVersion);
`,
  },
  mcp: {
    summary: 'An AI tool in PolyKit\'s MCP server (registerTool), reading what the main module saved.',
    needs: ['main'],
    main: `  // Share data with the MCP module through shared_data.json (it runs in another process).
  api.sharedData.update('{{ID}}:info', { updatedAt: new Date().toISOString(), note: 'Saved by {{NAME}}' });
`,
    mcp: `  const ACTIONS = { summary: { note: 'what {{NAME}} saved last' } };
  registerTool(server, {
    name: '{{PREFIX}}_info',
    description: \`Read-only data from the {{NAME}} addon. Inputs: \\\`action\\\`. Actions: \${describeActions(ACTIONS)}.\`,
    actions: ACTIONS,
    shape: {},
    annotations: annotations.READ_ONLY_ANNOTATIONS,
    run: () => {
      const snap = sharedData.read() || {};
      return snap['{{ID}}:info'] || { error: 'Nothing saved yet. Open PolyKit once.' };
    },
  });
`,
  },
  theme: {
    summary: 'A colour theme (api.themes.register) people can pick.',
    app: `  // A theme: CSS variables only. Variable names: references/ui-kit.md
  const themeId = api.themes.register({
    id: 'sunset',
    label: '{{NAME}} sunset',
    base: 'dark',
    vars: { '--accent': '#ff8a5b', '--bg-canvas': '#1d1420', '--bg-surface': '#271b2b' },
    swatch: { background: '#1d1420', text: '#ff8a5b' },
  });
  void themeId; // api.themes.use(themeId) switches to it; api.themes.use(null) goes back.
`,
  },
  'moodle-tab': {
    summary: 'A tab in the Moodle Hub (api.moodleHub.addTab) filled from the Moodle client in the main module.',
    needs: ['main'],
    app: `  // A Moodle Hub tab. Its real id becomes "{{ID}}-files".
  api.moodleHub.addTab({
    id: 'files',
    label: 'My files',
    after: 'courses',
    html: '<div class="{{ID}}-files"><ul data-role="list"></ul></div>',
    async onShow(panel) {
      const list = panel.querySelector('[data-role="list"]');
      const res = await api.invoke('{{ID}}:files');
      list.replaceChildren(...(res.success ? res.files : []).map((f) => {
        const li = document.createElement('li');
        li.textContent = f.filename;
        return li;
      }));
      if (!res.success) list.textContent = res.message;
    },
  });
`,
    main: `  // Moodle data comes from PolyKit's signed-in Moodle client: references/moodle-client.md
  api.ipc.handle('{{ID}}:files', async () => {
    if (!api.moodle.signedIn()) return { success: false, message: 'Sign in to Moodle first.' };
    const res = await api.moodle.call('core_files_get_files', { contextid: -1, component: 'user', filearea: 'private', itemid: 0, filepath: '/', filename: '', contextlevel: 'user', instanceid: await api.moodle.userId() });
    return { success: true, files: (res && res.files) || [] };
  });
`,
  },
  calendar: {
    summary: 'A layer of events in the Calendar (api.calendar.addLayer).',
    app: `  // Calendar items for any range the person looks at. Keep items() fast: compute from data you already have.
  api.calendar.addLayer({
    id: 'reminders',
    label: '{{NAME}}',
    color: 'var(--accent)',
    items(start, end) {
      const out = [];
      for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
        if (d.getDay() === 1) out.push({ title: 'Plan the week', start: d.toISOString().slice(0, 10), allDay: true });
      }
      return out;
    },
  });
`,
  },
  'task-action': {
    summary: 'A button on each task (api.tasks.addAction).',
    app: `  api.tasks.addAction({
    id: 'shout',
    label: 'Shout',
    title: 'Show this task in a message',
    when: (task) => !task.completed,
    run: (task) => api.toast(task.title.toUpperCase()),
  });
`,
  },
  spotlight: {
    summary: 'Results in Spotlight search (api.spotlight.addProvider).',
    app: `  api.spotlight.addProvider((query) => {
    if (!'{{NAME}}'.toLowerCase().includes(query.toLowerCase())) return [];
    return [{ label: '{{NAME}}', sub: 'Addon', action: () => api.toast('Hello from Spotlight') }];
  });
`,
  },
  help: {
    summary: 'A Help page for your addon (api.help.addPages). Block format: references/help-format.md',
    app: `  api.help.addPages([{
    id: '{{ID}}-help',
    title: '{{NAME}}',
    summary: 'What {{NAME}} adds and how to use it.',
    icon: 'puzzle',
    sections: [{ id: 'start', title: 'Getting started', blocks: [['p', 'Open {{NAME}} from the sidebar.']] }],
  }]);
`,
  },
  login: {
    summary: 'A sign-in method on the PolyKit sign-in screen (api.login.registerProvider).',
    needs: ['main'],
    app: `  // An extra sign-in method. signIn runs your own flow in the main module.
  api.login.registerProvider({
    id: 'school',
    label: 'My school',
    description: 'Sign in with your school account.',
    moodleUrl: 'https://moodle.example.edu',
    lockUrl: true,
    fields: ['username', 'password'],
    signIn: (form) => api.invoke('{{ID}}:signIn', { username: form.username, password: form.password }),
  });
`,
    main: `  // Get a Moodle token your own way, then hand it to PolyKit.
  api.ipc.handle('{{ID}}:signIn', async ({ username, password }) => {
    const res = await fetch('https://moodle.example.edu/login/token.php', {
      method: 'POST',
      body: new URLSearchParams({ username, password, service: 'moodle_mobile_app' }),
    }).then((r) => r.json());
    if (!res.token) return { success: false, message: res.error || 'Sign-in failed.' };
    return api.completeMoodleLogin({ baseUrl: 'https://moodle.example.edu', token: res.token });
  });
`,
  },
  question: {
    summary: 'A new Study Hub question type (api.study.registerQuestionType + manifest questionTypes for native MCP).',
    manifest: (m) => {
      m.questionTypes = [
        ...(Array.isArray(m.questionTypes) ? m.questionTypes : []),
        {
          name: 'yesno',
          label: 'Yes or no',
          description: 'Binary Yes/No concept check card.',
          fields: {
            correct: { type: 'enum', values: ['yes', 'no'], required: true, description: 'Expected answer: "yes" or "no".' },
          },
          example: { prompt: 'Is HTTP a stateless protocol?', data: { correct: 'yes' } },
        },
      ];
    },
    app: `  // A question type. Cards of this type have type "{{ID}}:yesno" (declared in addon.json "questionTypes" so MCP exposes it natively). render draws practice, exam and review.
  api.study.registerQuestionType({
    name: 'yesno',
    label: 'Yes or no',
    render(q, deps) {
      const correct = (q.card.data && q.card.data.correct) || '';
      if (q.isReview) {
        q.stage.innerHTML = \`\${q.headerHtml}<p>Your answer: \${deps.esc(q.userAns || 'none')}</p>\`;
        return true;
      }
      q.stage.innerHTML = \`\${q.headerHtml}<p>\${deps.esc(q.card.prompt || '')}</p>
        <button class="btn" type="button" data-a="yes">Yes</button> <button class="btn" type="button" data-a="no">No</button>\`;
      q.stage.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => {
        const answer = b.dataset.a;
        if (q.isExam) {
          q.examAnswers.set(q.card.id, answer); // a Map; PolyKit passes this value to isAnswered and grade
          q.updateExamProgress();
          return;
        }
        // Practice: PolyKit never calls grade here, so check it and let the person rate the card.
        const right = answer === correct;
        if (q.helpers.recordSessionAccuracy) q.helpers.recordSessionAccuracy(right);
        if (q.helpers.revealPracticeCard) q.helpers.revealPracticeCard(q.card, right ? 3 : 1);
      }));
      return true;
    },
    isAnswered: (card, answer) => answer === 'yes' || answer === 'no',
    grade: (card, answer) => ({ kind: answer === (card.data && card.data.correct) ? 'correct' : 'wrong', userText: String(answer || ''), correctText: String((card.data && card.data.correct) || '') }),
  });
`,
  },
  window: {
    summary: 'Script for the desktop Kip window (manifest "windows").',
    manifest: (m) => {
      m.windows = { ...(m.windows || {}), kipPet: { scripts: ['windows/kip.js'] } };
    },
    files: {
      'windows/kip.js': `// Runs in the desktop Kip window (a separate window): references/api-window.md
PolyKitAddonWindow.register('{{ID}}', (api) => {
  api.kip.addLines('mug', ['{{NAME}} says hi!']);
});
`,
    },
  },
  sync: {
    summary: 'Your own data refresh, run with PolyKit\'s sync (api.sync.register).',
    needs: ['main'],
    app: `  // Runs on every PolyKit sync. Keep it quick; call render() when your data changed.
  api.sync.register(async ({ force, render }) => {
    const res = await api.invoke('{{ID}}:sync', { force });
    if (res && res.changed) render();
  });
`,
    main: `  api.ipc.handle('{{ID}}:sync', async ({ force }) => {
    // Fetch from the web here (Node has fetch). Save with api.sharedData.update or files in api.dataDir.
    return { success: true, changed: Boolean(force) };
  });
`,
  },
};

// Run with `pkaddon test` (it sets PKADDON_HARNESS). Plain node:test: add your own tests freely.
const TEST_FILE = `'use strict';

// Your addon's own tests. \`pkaddon test\` runs them after its smoke test, with PKADDON_HARNESS set.
// The harness runs the addon outside PolyKit with checked stand-ins for every API: references/testing.md
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

if (!process.env.PKADDON_HARNESS) {
  throw new Error('Run these tests with \\\`node <skill>/scripts/pkaddon.js test\\\` (it sets PKADDON_HARNESS to the harness).');
}
const { loadAddon } = require(process.env.PKADDON_HARNESS);
const ADDON_DIR = path.join(__dirname, '..');

test('every view, card, shortcut and tool runs without errors', async () => {
  const h = await loadAddon(ADDON_DIR);
  try {
    const res = await h.smoke();
    const errors = res.problems.filter((p) => p.level === 'error').map((p) => p.message);
    assert.deepStrictEqual(errors, []);
  } finally {
    await h.close();
  }
});
`;

const DEFAULT_PARTS = ['main', 'view'];

const fill = (text, v) => String(text).replace(/\{\{(\w+)\}\}/g, (_, k) => (k in v ? v[k] : `{{${k}}}`));

function vars(id, name) {
  return { ID: id, NAME: name, PREFIX: id.replace(/-/g, '_'), POLYKIT: require('../../references/api.json').polykit };
}

/** Expands a part list with what each part needs, in a stable order. */
function resolveParts(list) {
  const want = new Set();
  const visit = (p) => {
    if (!PARTS[p]) throw new Error(`Unknown part "${p}". Parts: ${Object.keys(PARTS).join(', ')}.`);
    if (want.has(p)) return;
    want.add(p);
    for (const n of PARTS[p].needs || []) visit(n);
  };
  list.forEach(visit);
  return Object.keys(PARTS).filter((p) => want.has(p));
}

/** The files of a new addon: { 'addon.json': '...', 'main.js': '...', ... }. */
function scaffold(id, name, partList = DEFAULT_PARTS, { description = '' } = {}) {
  const parts = resolveParts(partList);
  const v = vars(id, name);
  const manifest = { $schema: './.pkaddon/manifest.schema.json', id, name, version: '0.1.0', description: description || `${name}, a PolyKit addon.`, author: '', polykit: `>=${v.POLYKIT}` };
  const files = {};
  const appBodies = parts.map((p) => PARTS[p].app).filter(Boolean);
  const cssBodies = parts.map((p) => PARTS[p].css).filter(Boolean);
  const mainBodies = parts.map((p) => PARTS[p].main).filter(Boolean);
  const mcpBodies = parts.map((p) => PARTS[p].mcp).filter(Boolean);
  if (mainBodies.length) {
    manifest.main = 'main.js';
    files['main.js'] = fill(`'use strict';

// Main module: Node.js, PolyKit's main process. Every member of api: references/api-main.md
exports.activate = async (api) => {
${mainBodies.join('\n')}};

exports.deactivate = async () => {};
`, v);
  }
  if (mcpBodies.length) {
    manifest.mcp = 'mcp.js';
    files['mcp.js'] = fill(`'use strict';

// MCP module: AI tools in PolyKit's MCP server (another process). Every option: references/api-mcp.md
exports.register = ({ server, z, addon, sharedData, registerTool, describeActions, annotations }) => {
${mcpBodies.join('\n')}};
`, v);
  }
  if (appBodies.length || cssBodies.length) {
    manifest.renderer = { scripts: [], styles: [] };
    if (appBodies.length) {
      manifest.renderer.scripts.push('app/app.js');
      files['app/app.js'] = fill(`// App script: runs in the PolyKit window as a classic script. Every member of api: references/api-app.md
PolyKitAddons.register('{{ID}}', async (api) => {
${appBodies.join('\n')}});
`, v);
    }
    if (cssBodies.length) {
      manifest.renderer.styles.push('app/app.css');
      files['app/app.css'] = fill(cssBodies.join('\n'), v);
    }
    if (!manifest.renderer.styles.length) delete manifest.renderer.styles;
  }
  for (const p of parts) {
    if (PARTS[p].manifest) PARTS[p].manifest(manifest, v);
    for (const [rel, text] of Object.entries(PARTS[p].files || {})) files[rel] = fill(text, v);
  }
  files['addon.json'] = `${JSON.stringify(manifest, null, 2)}\n`;
  files['README.md'] = fill(`# {{NAME}}

${manifest.description}

Built with the polykit-addon skill. Parts: ${parts.join(', ')}.

- Check: \`node <skill>/scripts/pkaddon.js check\`
- Test: \`node <skill>/scripts/pkaddon.js test\`
- Try it live in PolyKit: \`node <skill>/scripts/pkaddon.js dev\`
- Make the .pkaddon file: \`node <skill>/scripts/pkaddon.js pack\`
`, v);
  files['test/addon.test.js'] = fill(TEST_FILE, v);
  files['.gitignore'] = 'dist/\nnode_modules/\n.pkaddon/\n';
  return { files, parts, manifest };
}

/** One part as copy-paste text: where each piece goes. */
function snippet(partName, id = 'my-addon', name = 'My addon') {
  const p = PARTS[partName];
  if (!p) throw new Error(`Unknown part "${partName}". Parts: ${Object.keys(PARTS).join(', ')}.`);
  const v = vars(id, name);
  const out = [`# ${partName}: ${p.summary}`, ''];
  if (p.manifest) {
    const m = {};
    p.manifest(m, v);
    out.push('## addon.json (merge these fields)', '', JSON.stringify(m, null, 2), '');
  }
  if (p.app) out.push('## App script, inside PolyKitAddons.register(id, async (api) => { … })', '', fill(p.app, v));
  if (p.css) out.push('## App stylesheet (renderer.styles)', '', fill(p.css, v));
  if (p.main) out.push('## Main module, inside exports.activate = async (api) => { … }', '', fill(p.main, v));
  if (p.mcp) out.push('## MCP module, inside exports.register = ({ server, z, addon, sharedData, registerTool, describeActions, annotations }) => { … }', '', fill(p.mcp, v));
  for (const [rel, text] of Object.entries(p.files || {})) out.push(`## ${rel}`, '', fill(text, v));
  if (p.needs) out.push(`Needs: ${p.needs.join(', ')}.`);
  return out.join('\n');
}

module.exports = { PARTS, DEFAULT_PARTS, scaffold, snippet, resolveParts };
