// Test addon app script: one of each thing an addon can add to the window.
PolyKitAddons.register('hooks-demo', (api) => {
  window.__hooksDemo = { pings: 0, taskRuns: [], api };
  api.views.add({ id: 'hooks-demo', title: 'Hooks Demo', html: '<div class="card"><button id="hooks-demo-btn" class="btn">Go</button></div>' });
  api.shortcuts.on('ping', () => { window.__hooksDemo.pings += 1; });
  api.settings.addRow({ section: 'calendar', title: 'Demo setting', description: 'A row in Calendar settings.', html: '<input type="checkbox" class="toggle-switch" id="hooks-demo-toggle" />' });
  window.__hooksDemo.theme = api.themes.register({ id: 'harbour', label: 'Harbour', base: 'dark', vars: { '--accent': '#3fb6a8', 'color': 'red' }, swatch: { background: '#0e1a1f', text: '#3fb6a8' } });
  api.help.addPages([{ id: 'hooks-demo-page', after: 'tasks', title: 'Hooks Demo', icon: 'puzzle', summary: 'A demo page.',
    sections: [{ id: 'a', title: 'A', blocks: [['p', 'Demo.'], ['showme', 'hooks-demo:go', 'Show me']] }] }]);
  api.help.addShowMe('go', { view: 'hooks-demo', selector: '#hooks-demo-btn', label: 'Go' });
  api.help.addSections('tasks', [{ id: 'hooks-demo-more', title: 'From the demo', blocks: [['p', 'More.']] }]);
  window.__hooksDemo.qtype = api.study.registerQuestionType({
    name: 'pin', label: 'Map pin',
    render: (q, { esc }) => { q.stage.innerHTML = `${q.headerHtml}<div id="hooks-demo-pin">${esc(q.card.data?.place || '')}</div>`; return true; },
    isAnswered: (card, answer) => Boolean(answer),
    grade: (card, answer) => ({ kind: answer === card.data.place ? 'correct' : 'wrong' }),
  });
  api.moodleHub.addTab({ id: 'files', label: 'Private files', html: '<div id="hooks-demo-files">files</div>', onShow: () => { window.__hooksDemo.tabShown = true; } });
  api.calendar.addLayer({ id: 'exams', label: 'Demo exams', color: '#3fb6a8',
    items: (start, end) => [{ title: 'Demo exam', start: new Date((start.getTime() + end.getTime()) / 2) }] });
  api.tasks.addAction({ id: 'portal', label: 'To portal', run: (task) => window.__hooksDemo.taskRuns.push(task.title) });
  // Renamed card: a Today card saved under the old id moves to the new one.
  api.widgets.register({ id: 'hooks-demo-card', title: 'Demo card', html: '<div class="card">Demo card</div>' }, { formerIds: ['demo-card'] });
  api.widgets.addStat({ id: 'gpa', label: 'Demo GPA', value: () => '3.90' });
  api.widgets.addStat({ id: 'classes', label: 'Demo classes', replaces: 'classes', value: () => '7' });
  api.widgets.addUpNextAction({ id: 'open', label: 'Demo page', view: 'hooks-demo' });
});
