// PolyKit renderer feature: Tasks → act on several tasks at once. Ctrl/⌘-click picks a task, Shift-click a range, and
// Select several lets plain clicks pick. A bar at the foot of the page plans, finishes or deletes them. One task is deleted
// at once, several ask first, and all of it can be undone.
(function attachPolyKitTaskSelect(pkRoot) {
  'use strict';

  function create({ appApi, model, onChanged }) {
    const { polykit, state } = appApi;
    const doc = pkRoot.document;
    const $ = (id) => doc.getElementById(id);
    const toast = (msg, opts) => appApi.toast(msg, opts);
    const platform = pkRoot.PolyKitPlatform;

    const selected = new Set();
    let selecting = false;
    let anchor = '';
    let shown = [];
    let bar = null;

    const active = () => selecting || selected.size > 0;
    const picked = () => shown.filter((t) => selected.has(t.id));
    const ids = () => picked().map((t) => t.id);

    function buildBar() {
      if (bar) return;
      const icon = (name) => pkRoot.PolyKitIcons.svg(name, 15);
      const el = doc.createElement('div');
      el.className = 'pk-task-bar hidden';
      el.setAttribute('role', 'toolbar');
      el.setAttribute('aria-label', 'Selected tasks');
      el.innerHTML = `
        <span class="pk-task-count" role="status"></span>
        <button type="button" class="pk-quiet-link" data-bar="all">Select all</button>
        <span class="pk-task-bar-gap"></span>
        <button type="button" class="btn btn-sm" data-bar="plan">${icon('calendar')}Do on…</button>
        <button type="button" class="btn btn-sm" data-bar="done">${icon('check')}Mark done</button>
        <button type="button" class="btn btn-danger btn-sm" data-bar="delete">${icon('trash')}Delete</button>
        <button type="button" class="btn btn-ghost btn-sm" data-bar="close" aria-label="Stop selecting">${icon('close')}</button>`;
      const run = {
        all: selectAll,
        plan: (btn) => pkRoot.PolyKitTaskDatePick.open({
          anchor: btn,
          label: 'When will you do them?',
          clearLabel: picked().some((t) => t.planDate) ? 'Any day' : '',
          onPick: async ({ day }) => {
            const chosen = ids();
            clear();
            await model.plan(chosen, day);
          },
        }),
        done: () => completeMany(ids()),
        delete: () => removeMany(ids()),
        close: clear,
      };
      el.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-bar]');
        if (btn) run[btn.dataset.bar](btn);
      });
      $('tasks-main-list').after(el);
      bar = { el, count: el.querySelector('.pk-task-count'), at: (name) => el.querySelector(`[data-bar="${name}"]`) };
    }

    /** Marks the chosen rows and shows the bar while there is something to act on. */
    function paint() {
      const box = $('tasks-main-list');
      buildBar();
      for (const row of box.querySelectorAll('[data-task-id]')) {
        const on = selected.has(row.dataset.taskId);
        row.classList.toggle('is-selected', on);
        if (active()) row.setAttribute('aria-selected', String(on));
        else row.removeAttribute('aria-selected');
      }
      box.classList.toggle('is-selecting', active());
      bar.el.classList.toggle('hidden', !active());
      const items = picked();
      bar.count.textContent = items.length ? `${items.length} selected` : 'Click the tasks you want';
      bar.at('delete').disabled = !items.some(isOwn);
      bar.at('done').disabled = !items.some((t) => !t.completed);
      bar.at('plan').disabled = !items.some((t) => !t.completed);
      bar.at('all').hidden = items.length === shown.length;
    }

    /** Called after every redraw of the list: only tasks on screen can stay selected. */
    function sync(list) {
      shown = list;
      const here = new Set(list.map((t) => t.id));
      for (const id of selected) if (!here.has(id)) selected.delete(id);
      if (selecting && !list.length) selecting = false;
      paint();
    }

    function clear() {
      selecting = false;
      selected.clear();
      anchor = '';
      paint();
    }

    /** Plain clicks pick from now on; `id` is picked already. */
    function start(id = '') {
      selecting = true;
      if (id) selected.add(id);
      anchor = id;
      paint();
    }

    function selectAll() {
      for (const t of shown) selected.add(t.id);
      paint();
    }

    function pick(id, range) {
      const order = shown.map((t) => t.id);
      const from = order.indexOf(anchor);
      const to = order.indexOf(id);
      if (range && from >= 0 && to >= 0) {
        for (const each of order.slice(Math.min(from, to), Math.max(from, to) + 1)) selected.add(each);
      } else {
        if (selected.has(id)) selected.delete(id);
        else selected.add(id);
        anchor = id;
      }
      paint();
    }

    function refresh(todos) {
      state.todos = todos || [];
      onChanged();
    }

    function undoable(message, token, also = null) {
      toast(message, {
        actionLabel: 'Undo',
        duration: 9000,
        onAction: async () => {
          const res = token ? await polykit.tasks.undoDelete(token) : { success: true, todos: state.todos };
          if (!res?.success) return toast(res?.message || 'Could not undo');
          refresh(res.todos);
          await also?.();
          return toast('Brought back');
        },
      });
    }

    /** Coursework comes from the course: it cannot be deleted here, only what was added to it. */
    const isOwn = (t) => !t.virtual && !t.coursework;

    // One question at a time, whatever is pressed again meanwhile.
    let asking = false;
    async function ask(options) {
      if (asking) return false;
      asking = true;
      try {
        return await (options.buttons ? pkRoot.PolyKitSheet.open(options) : pkRoot.PolyKitSheet.confirm(options));
      } finally {
        asking = false;
      }
    }

    async function removeMany(wanted) {
      const found = (state.todos || []).filter((t) => wanted.includes(t.id));
      const single = wanted.length === 1;
      const items = single ? found : found.filter(isOwn);
      if (!items.length) {
        if (wanted.some((id) => model.find(id)?.coursework)) toast('This comes from your course. Tick it when it is done.');
        return;
      }
      const one = items.length === 1;
      const work = single && Boolean(items[0].coursework);
      const repeating = items.filter((t) => t.repeat && !t.completed).length;
      const exams = items.filter((t) => t.linkedDeckIds?.length).length;
      const left = wanted.length - items.length;
      let answer = true;
      if (one && repeating) {
        answer = await ask({
          title: `Delete “${items[0].title}”?`,
          text: 'It repeats. You can undo this right after.',
          buttons: [
            { label: 'Cancel', value: false },
            { label: 'Only this one', value: 'skip' },
            { label: 'This and later ones', value: 'all', danger: true },
          ],
        });
      } else if (!one || exams) {
        answer = await ask({
          title: one ? `Delete “${items[0].title}”?` : `Delete ${items.length} tasks?`,
          text: [
            exams ? (one ? 'The decks linked to this exam are no longer spread over the days before it.' : 'Decks linked to an exam among them are no longer spread over the days before it.') : '',
            repeating ? 'Tasks that repeat stop repeating.' : '',
            left ? `${left === 1 ? 'One comes' : `${left} come`} from your courses and ${left === 1 ? 'stays' : 'stay'}.` : '',
            'You can undo this right after.',
          ].filter(Boolean).join(' '),
          confirmLabel: 'Delete',
          danger: true,
        });
      }
      if (!answer) return;
      const res = await polykit.tasks.deleteMany(items.map((t) => t.id), { skip: answer === 'skip' });
      if (!res?.success) {
        toast(res?.message || 'Could not delete');
        return;
      }
      clear();
      refresh(res.todos);
      undoable(work ? 'Your changes are gone. It stays here until it is handed in.' : one ? `Deleted “${items[0].title}”` : `Deleted ${items.length} tasks`, res.token);
    }

    async function completeMany(wanted) {
      const items = wanted.map(model.find).filter((t) => t && !t.completed);
      if (!items.length) return;
      const count = items.length === 1 ? '1 task' : `${items.length} tasks`;
      clear();
      const fromCourse = [];
      for (const t of items.filter((x) => x.virtual)) {
        const made = await model.change(t.id, { completed: true });
        if (made?.success) fromCourse.push([t, made.todo]);
      }
      const own = items.filter((t) => !t.virtual).map((t) => t.id);
      const res = own.length ? await polykit.tasks.completeMany(own) : { success: true, todos: state.todos };
      if (!res?.success) {
        toast(res?.message || 'Could not finish them');
        return;
      }
      refresh(res.todos);
      undoable(`Finished ${count}`, res.token, async () => {
        for (const [task, made] of fromCourse) await model.putBack(task, made, { completed: false });
      });
    }

    const rowOf = (e) => e.target.closest?.('[data-task-id]');
    const modKey = (e) => (platform ? platform.isModKey(e, polykit?.platform) : e.ctrlKey || e.metaKey);

    function wire() {
      const box = $('tasks-main-list');
      // Before the row's own buttons see the click: while selecting, a click anywhere on the row picks it.
      box.addEventListener('click', (e) => {
        const row = rowOf(e);
        if (!row || !(active() || modKey(e) || e.shiftKey)) return;
        if (!active() && e.target.closest('button:not(.task-title), input')) return;
        e.preventDefault();
        e.stopPropagation();
        pick(row.dataset.taskId, e.shiftKey);
      }, true);
      // Shift-click picks rows, not the text between them.
      box.addEventListener('mousedown', (e) => {
        if (e.shiftKey && rowOf(e)) e.preventDefault();
      });
      doc.addEventListener('keydown', (e) => {
        if (state.view !== 'tasks' || e.defaultPrevented || doc.querySelector('.sheet-backdrop:not(.hidden), .pk-menu, .pk-popover')) return;
        if (e.target.closest?.('.pk-task-panel, textarea, select, [contenteditable="true"], input:not([type="checkbox"])')) return;
        const on = rowOf(e)?.dataset.taskId;
        if (modKey(e) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a' && shown.length) {
          e.preventDefault();
          selectAll();
        } else if (e.key === 'Escape' && active()) {
          e.preventDefault();
          clear();
        } else if ((e.key === 'Delete' || e.key === 'Backspace') && (selected.size || on) && !e.repeat && !modKey(e)) {
          e.preventDefault();
          removeMany(selected.size ? ids() : [on]);
        } else if (e.key === ' ' && selecting && e.target === rowOf(e)) {
          e.preventDefault();
          e.stopImmediatePropagation();
          pick(on, e.shiftKey);
        }
      }, true);
    }

    wire();
    return { sync, clear, start, remove: removeMany, has: (id) => selected.has(id), ids };
  }

  pkRoot.PolyKitTaskSelect = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitTaskSelect;
})(typeof window !== 'undefined' ? window : globalThis);
