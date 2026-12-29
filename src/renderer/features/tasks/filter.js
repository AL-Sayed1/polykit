// PolyKit renderer feature: Tasks → which tasks the page shows: the words searched for, and one Filter button for the
// priority, the course and whose tasks. What is on shows as chips that can be pressed away.
(function attachPolyKitTaskFilter(pkRoot) {
  'use strict';

  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');
  const KINDS = [['all', 'All tasks'], ['own', 'Only my own'], ['work', 'Only coursework']];
  const PRIORITIES = [['high', 'High'], ['normal', 'Normal'], ['low', 'Low']];

  const empty = () => ({ words: '', show: 'all', priorities: new Set(), courses: new Set() });

  /** Whether a task passes. A course without a code on the task is "No course" (''). */
  function matches(task, f) {
    const words = f.words.trim().toLowerCase();
    if (words) {
      const hay = [task.title, task.notes, task.courseCode, ...(task.steps || []).map((s) => s.text), ...(task.links || []).map((l) => l.title || l.name)].join(' ').toLowerCase();
      if (!words.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    if (f.show === 'own' && task.coursework) return false;
    if (f.show === 'work' && !task.coursework) return false;
    if (f.priorities.size && !f.priorities.has(task.priority || 'normal')) return false;
    return !f.courses.size || f.courses.has(String(task.courseCode || '').toUpperCase());
  }

  const count = (f) => (f.show === 'all' ? 0 : 1) + f.priorities.size + f.courses.size;
  const isOn = (f) => Boolean(f.words.trim()) || count(f) > 0;

  /** create({ button, chips, prefs, courses(), tasks(), onChange }) → { value, clear(), draw() }. */
  function create({ button, chips, prefs, courses, tasks, onChange }) {
    const value = empty();
    const kept = prefs.get(prefs.KEYS.tasksShow, 'all');
    if (KINDS.some(([id]) => id === kept)) value.show = kept;

    pkRoot.PolyKitPagePreferences?.onTake('tasks.show', (show) => {
      value.show = KINDS.some(([id]) => id === show) ? show : 'all';
      draw();
      onChange();
    });

    const changed = () => {
      prefs.set(prefs.KEYS.tasksShow, value.show);
      draw();
      onChange();
    };

    function draw() {
      const n = count(value);
      button.classList.toggle('is-on', n > 0);
      button.querySelector('.pk-filter-count').textContent = n || '';
      button.querySelector('.pk-filter-count').hidden = !n;
      const on = [
        ...(value.show === 'all' ? [] : [['show', value.show, KINDS.find(([id]) => id === value.show)[1]]]),
        ...[...value.priorities].map((p) => ['priority', p, `${PRIORITIES.find(([id]) => id === p)[1]} priority`]),
        ...[...value.courses].map((c) => ['course', c, c || 'No course']),
      ];
      chips.hidden = !on.length;
      chips.innerHTML = on.map(([kind, id, label]) => `<button type="button" class="pk-chip" data-unset="${kind}" data-value="${esc(id)}" aria-label="Stop filtering by ${esc(label)}">${esc(label)}${pkRoot.PolyKitIcons.svg('close', 12)}</button>`).join('')
        + (on.length > 1 ? '<button type="button" class="pk-quiet-link" data-unset="all">Clear all</button>' : '');
    }

    function clear() {
      Object.assign(value, empty());
      changed();
    }

    function toggle(kind, id) {
      if (kind === 'show') value.show = value.show === id ? 'all' : id;
      else {
        const set = kind === 'priority' ? value.priorities : value.courses;
        if (!set.delete(id)) set.add(id);
      }
      changed();
    }

    chips.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-unset]');
      if (!btn) return;
      if (btn.dataset.unset === 'all') clear();
      else toggle(btn.dataset.unset, btn.dataset.value);
      button.focus();
    });

    button.addEventListener('click', () => pkRoot.PolyKitPopover.open({
      anchor: button,
      label: 'Filter tasks',
      className: 'pk-filter-pop',
      build(panel) {
        const list = tasks();
        const has = (test) => list.filter(test).length;
        const codes = courses().filter(({ code }) => has((t) => String(t.courseCode || '').toUpperCase() === code));
        const anyWork = list.some((t) => t.coursework);
        const row = (kind, id, label, n, swatch = '') => {
          const on = kind === 'show' ? value.show === id : (kind === 'priority' ? value.priorities : value.courses).has(id);
          return `<button type="button" role="${kind === 'show' ? 'menuitemradio' : 'menuitemcheckbox'}" aria-checked="${on}" data-set="${kind}" data-value="${esc(id)}"><i>${on ? pkRoot.PolyKitIcons.svg('check', 14) : ''}</i>${swatch}<span>${esc(label)}</span><small>${n}</small></button>`;
        };
        const group = (title, rows) => (rows.length ? `<div class="pk-filter-group"><h4>${title}</h4>${rows.join('')}</div>` : '');
        const fill = () => {
          panel.innerHTML = [
            anyWork || value.show !== 'all' ? group('Show', KINDS.map(([id, label]) => row('show', id, label, has((t) => id === 'all' || Boolean(t.coursework) === (id === 'work'))))) : '',
            group('Priority', PRIORITIES.map(([id, label]) => row('priority', id, label, has((t) => (t.priority || 'normal') === id)))),
            group('Course', [
              ...codes.map(({ code, title }) => row('course', code, title ? `${code}  ${title}` : code, has((t) => String(t.courseCode || '').toUpperCase() === code))),
              ...(codes.length && has((t) => !t.courseCode) ? [row('course', '', 'No course', has((t) => !t.courseCode))] : []),
            ]),
          ].join('');
        };
        fill();
        panel.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-set]');
          if (!btn) return;
          toggle(btn.dataset.set, btn.dataset.value);
          fill();
          panel.querySelector(`[data-set="${btn.dataset.set}"][data-value="${CSS.escape(btn.dataset.value)}"]`)?.focus();
        });
        panel.addEventListener('keydown', (e) => {
          const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const all = [...panel.querySelectorAll('button')];
          all[(all.indexOf(e.target) + step + all.length) % all.length].focus();
        });
      },
    }));

    draw();
    return { value, clear, draw };
  }

  pkRoot.PolyKitTaskFilter = { create, matches, isOn, empty };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitTaskFilter;
})(typeof window !== 'undefined' ? window : globalThis);
