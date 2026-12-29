// Test addon app script: one of each thing an addon can add to the window.
PolyKitAddons.register('hooks-demo', (api) => {
  window.__hooksDemo = { pings: 0, taskRuns: [], api };
  api.views.add({
    id: 'hooks-demo',
    title: 'Hooks Demo',
    html: '<div class="card"><button id="hooks-demo-btn" class="btn">Go</button></div>',
    spotlight: [{ label: 'Hooks Demo' }, { label: 'Hooks demo deep', run: () => { window.__hooksDemo.deep = true; } }],
  });
  api.shortcuts.on('ping', () => { window.__hooksDemo.pings += 1; });
  api.settings.addRow({ section: 'calendar', title: 'Demo setting', description: 'A row in Calendar settings.', html: '<input type="checkbox" class="toggle-switch" id="hooks-demo-toggle" />' });
  // An entry of its own in the list of Settings, with a card and a row drawn like PolyKit's.
  const page = api.settings.addPage({ title: 'Demo Drive', html: '<p id="hooks-demo-lead">Lead</p>' });
  api.settings.addSection({ section: 'own', title: 'Demo copies', html: '<p>Nightly copies</p>' });
  api.settings.addRow({ section: 'own', title: 'Demo nights', html: '<input type="checkbox" class="toggle-switch" id="hooks-demo-nights" />' });
  window.__hooksDemo.page = page;
  try { api.settings.addPage({ title: 'Second' }); } catch (err) { window.__hooksDemo.secondPage = err.message; }
  window.__hooksDemo.theme = api.themes.register({ id: 'harbour', label: 'Harbour', base: 'dark', vars: { '--accent': '#3fb6a8', 'color': 'red' }, swatch: { background: '#0e1a1f', text: '#3fb6a8' } });
  api.help.addPages([{ id: 'hooks-demo-page', after: 'tasks', title: 'Hooks Demo', icon: 'puzzle', summary: 'A demo page.',
    sections: [{ id: 'a', title: 'A', blocks: [['p', 'Demo.'], ['showme', 'hooks-demo:go', 'Show me']] }] }]);
  api.help.addShowMe('go', { view: 'hooks-demo', selector: '#hooks-demo-btn', label: 'Go' });
  api.help.addSections('tasks', [{ id: 'hooks-demo-more', title: 'From the demo', blocks: [['p', 'More.']] }]);
  window.__hooksDemo.qtype = api.study.registerQuestionType({
    name: 'pin', label: 'Map pin',
    render: (q, { esc }) => { q.stage.innerHTML = `${q.headerHtml}<div id="hooks-demo-pin">${esc(q.card.data?.place || '')}</div>`; return true; },
    isAnswered: (card, answer) => Boolean(answer),
    print: (card) => ({ blocks: [{ kind: 'text', text: `Pin ${card.data.place}` }] }),
    grade: (card, answer) => ({ kind: answer === card.data.place ? 'correct' : 'wrong' }),
  });
  api.hub.addTab({ id: 'files', label: 'Private files', html: '<div id="hooks-demo-files">files</div>' });
  // PolyKit keeps the tabs; whichever addon draws the coursework hub shows them. Here the demo stands in for it.
  api.capabilities.provide('coursework-hub', { showTab: (tab) => { window.__hooksDemo.tabShown = tab; return true; } });
  api.calendar.addLayer({ id: 'exams', label: 'Demo exams', color: '#3fb6a8',
    items: (start, end) => [{ title: 'Demo exam', start: new Date((start.getTime() + end.getTime()) / 2) }] });
  api.tasks.addAction({ id: 'portal', label: 'To portal', run: (task) => window.__hooksDemo.taskRuns.push(task.title) });
  // Renamed card: a Today card saved under the old id moves to the new one.
  api.widgets.register({ id: 'hooks-demo-card', title: 'Demo card', html: '<div class="card">Demo card</div>' }, { formerIds: ['demo-card'] });
  api.widgets.addStat({ id: 'gpa', label: 'Demo GPA', value: () => '3.90' });
  api.widgets.addStat({ id: 'classes', label: 'Demo classes', value: () => '7' });
  api.widgets.addUpNextAction({ id: 'open', label: 'Demo page', view: 'hooks-demo' });
  // A Pomodoro action that opens a stage, and Kip rewards, a Customize choice and XP.
  window.__hooksDemo.pomo = [];
  api.pomodoro.onChange((now, before) => window.__hooksDemo.pomo.push(`${before.phase}>${now.phase}:${now.focusCompleted}`));
  const openStretch = () => { window.__hooksDemo.stage = api.stage.open({ label: 'Demo stretch', html: '<button type="button" id="hooks-demo-stage-btn">Done</button>', onClose: (r) => { window.__hooksDemo.stageClosed = r; } }); };
  api.pomodoro.addAction({ id: 'stretch', label: 'Demo Stretch', title: 'Stretch', when: (t) => t.focusCompleted, run: openStretch });
  // Its own top bar button, after the Pomodoro button, shown only after a finished focus session.
  const top = api.topbar.addButton({ id: 'stretch', label: 'Demo Stretch', text: 'Stretch', description: 'Opens the demo stretch.', tone: 'green', after: 'pomodoro', shortcut: 'ping', hidden: true,
    icon: '<svg viewBox="0 0 24 24" width="14" height="14"><circle cx="12" cy="12" r="5" fill="currentColor"/></svg>', onClick: openStretch });
  api.pomodoro.onChange((now) => top.setHidden(!now.focusCompleted));
  api.kip.addUnlocks([{ id: 'stretch', level: 3, name: 'Demo Stretch Mat', description: 'From the demo.' }]);
  // Buttons on PolyKit's pages (more than the toolbar shows), a small panel, and a plain key on the addon's own page.
  window.__hooksDemo.surface = [];
  for (const n of [1, 2, 3, 4]) api.surfaces.addAction({ surface: 'tasks.toolbar', id: `tool-${n}`, label: `Demo ${n}`, order: n, run: (...args) => window.__hooksDemo.surface.push([n, args.length]) });
  window.__hooksDemo.top = top;
  window.__hooksDemo.nexts = 0;
  api.shortcuts.on('next', () => { window.__hooksDemo.nexts += 1; });
  let mat = 'plain';
  api.kip.addChoice({ id: 'mat', tab: 'studio', title: 'Demo Mat', options: [{ id: 'plain', label: 'Plain Mat' }, { id: 'gold', label: 'Gold Mat', level: 40 }], value: () => mat, choose: (id) => { mat = id; } });
  // Things for Kip's wardrobe, as pictures in plain data: a hat, a plant he waters and flags for his ceiling.
  const sprout = (colors) => ({ width: 5, height: 5, colors, ms: 200, frames: ['gg.gg\nggggg\n.ggg.\n..g..\n..g..', '.g.g.\nggggg\nggggg\n..g..\n..g..'] });
  window.__hooksDemo.watered = 0;
  window.__hooksDemo.cosmetics = api.kip.addCosmetics([
    { id: 'sprout', spot: 'head', name: 'Demo Sprout', description: 'It grew on him.', line: 'I am a plant now.', picture: sprout({ g: '#8ccf63' }) },
    { id: 'pot', spot: 'desk', name: 'Demo Pot', label: 'Water the demo pot', puff: 'heart', picture: sprout({ g: '#3fb6a8' }), onPress: () => { window.__hooksDemo.watered += 1; } },
    { id: 'flags', spot: 'garland', name: 'Demo Flags', picture: { width: 8, height: 4, colors: { r: '#e2585e', s: '#fff6e0' }, frames: ['ssssssss\n.rrrr...\n..rr....\n........'] }, unlock: { hint: 'Water the demo pot.', when: () => window.__hooksDemo.watered > 0 } },
  ]);
});
