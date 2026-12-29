'use strict';

// The shot list. `run` is page code with wait/el/q/nav helpers, `before` runs ahead of the reload,
// `clip` is a selector to crop to, `pet` drives desktop Kip's own window.
const POMO = '.pk-bento-cell[data-widget="pomodoro-timer"]';

// A third round, well under way (the runtime record the timer restores from).
const midSession = `localStorage.setItem('polykit_lms_banner_closed_install', '1'); localStorage.setItem('polykit_pomodoro_runtime_v1', JSON.stringify({ active: true, paused: false, phase: 'focus', cycle: 3,
  totalSec: 1500, remainingSec: 587, endTs: Date.now() + 587000, label: 'Cloud revision', completedToday: 2,
  completedDate: new Date().toLocaleDateString('en-CA'), savedAt: Date.now() }))`;

// Notes are made through the app, so their lines turn into cards exactly as they would for a student.
const NOTE = [
  '## Why scale out?', '', 'One bigger server has a ceiling. **Horizontal scaling** adds more of them behind a load balancer.', '',
  '> [!tip] Exam habit', '> Name the trade-off, not only the technique.', '',
  'Availability :: the share of time a service can answer requests', '',
  'A {{load balancer}} sends traffic only to {{healthy}} servers.', '',
  'With $n$ independent servers, each available $a$ of the time:', '', '$$A = 1 - (1 - a)^n$$', '',
  '| Model | You manage |', '| --- | --- |', '| IaaS | Operating system and up |', '| PaaS | Your application |', '',
  '- [x] Read the slides', '- [ ] Redraw the architecture diagram',
].join('\n');
const makeNotes = `(async () => {
  const notes = window.polykit.notebook;
  const tree = await notes.getTree({});
  if (JSON.stringify(tree).includes('Week 3')) return;
  const book = (await notes.createNode({ kind: 'notebook', title: 'Cloud Systems Architecture', courseCode: 'IT6024' })).node;
  await notes.createNode({ parentId: book.id, title: 'Week 2: Virtual machines', markdown: 'Hypervisor :: software that runs virtual machines' });
  await notes.createNode({ parentId: book.id, title: 'Week 3: Scaling', markdown: ${JSON.stringify(NOTE)} });
  const security = (await notes.createNode({ kind: 'notebook', title: 'Applied Data Security', courseCode: 'IT6030' })).node;
  await notes.createNode({ parentId: security.id, title: 'Threat modelling', markdown: 'STRIDE :: six kinds of threat to check' });
  await notes.capture({ text: 'Ask about the sprint review format' });
})()`;

// The Moodle addon signs in to the mock portal the way its own dialog does.
const signInToMoodle = `window.polykit.addons.invoke('moodle', 'saveLogin', [${process.env.POLYKIT_SHOTS_MOODLE || '{}'}])`;

const view = (name, id, run = '', extra = {}) => ({ name, run: `await nav('${id}'); ${run}`, ...extra });

const shots = [
  { name: 'today', before: `${midSession}; ${makeNotes}`, wait: 2500 },
  { name: 'today-lower', run: `q('.pk-bento-cell[data-widget="kip-companion"]').scrollIntoView({ block: 'center' }); await wait(1500);` },
  { name: 'today-schedule', before: midSession, run: `q('.pk-bento-cell[data-widget="week-ahead"]').scrollIntoView({ block: 'center' }); await wait(1500);` },
  { name: 'today-edit', before: midSession, run: `el('btn-bento-edit').click(); await wait(2000);` },
  { name: 'pomodoro', before: midSession, run: `q('${POMO}').scrollIntoView({ block: 'center' }); await wait(1500);`, clip: POMO },
  view('study-overview', 'study', `el('study-tab-overview').click(); await wait(1500);`, { before: makeNotes }),
  view('notebooks', 'study', `el('study-tab-notes').click(); await wait(1500);
    const row = (title) => [...document.querySelectorAll('[role="treeitem"][data-id]')].find((r) => r.textContent.includes(title));
    row('Cloud Systems').click(); await wait(600);
    if (!row('Week 3')) { row('Cloud Systems').dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); await wait(600); }
    row('Week 3').click(); await wait(2500);`, { before: makeNotes }),
  view('decks', 'study', `el('study-tab-practice').click(); await wait(900);
    document.querySelector('#study-deck-list [data-deck-id]')?.click(); await wait(1500);`),
  view('moodle', 'moodle', `for (let i = 0; i < 40 && !q('.master-item[data-cid]'); i++) await wait(250); q('.master-item[data-cid]').click(); await wait(2500);`, { before: signInToMoodle }),
  view('tasks', 'tasks'),
  view('calendar', 'calendar', 'await wait(1500);'),
  { name: 'spotlight', run: `el('btn-spotlight').click(); await wait(500); const input = el('spotlight-input');
    input.value = 'sprint'; input.dispatchEvent(new Event('input', { bubbles: true })); await wait(2000);` },
  view('ai-mcp', 'ide', 'await wait(1500);'),
  view('help', 'help'),
  {
    name: 'kip-desktop',
    pet: async ({ js, wait, pet, save }) => {
      await js('window.polykit.kipPet.popOut()');
      await wait(3500);
      await js(`document.getElementById('pet-hit').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))`, pet());
      await wait(1500);
      await save('kip-desktop');
    },
  },
];

module.exports = { shots };
