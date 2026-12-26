// PolyKit renderer feature: Tasks → act on several tasks at once. Ctrl/⌘-click picks a task, Shift-click a range, and
// the Select button lets plain clicks pick. Deleting (one or many) and completing many always ask first, and offer Undo.
(function attachPolyKitTaskSelect(pkRoot) {
  'use strict';

  function create({ appApi, onChanged }) {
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

    function button(label, className, onClick) {
      const el = doc.createElement('button');
      el.type = 'button';
      el.className = className;
      el.textContent = label;
      el.addEventListener('click', onClick);
      return el;
    }

    function buildBar() {
      const card = $('tasks-main-list')?.parentElement;
      if (bar || !card) return;
      const count = doc.createElement('span');
      count.className = 'pk-task-count';
      count.setAttribute('role', 'status');
      const all = button('Select All', 'btn btn-sm', () => selectAll());
      const complete = button('Complete', 'btn btn-sm', () => completeMany(picked().map((t) => t.id)));
      const remove = button('Delete', 'btn btn-danger btn-sm', () => removeMany(picked().map((t) => t.id)));
      const close = button('✕', 'btn btn-ghost btn-sm', () => clear());
      close.setAttribute('aria-label', 'Stop selecting');
      const el = doc.createElement('div');
      el.className = 'pk-task-bar hidden';
      el.append(count, all, complete, remove, close);
      card.insertBefore(el, card.firstElementChild);
      bar = { el, count, complete, remove };
    }

    /** Marks the chosen rows and shows the bar in place of the card's heading while there is something to act on. */
    function paint() {
      buildBar();
      const box = $('tasks-main-list');
      if (!box || !bar) return;
      for (const row of box.querySelectorAll('[data-task-id]')) {
        const on = selected.has(row.dataset.taskId);
        row.classList.toggle('is-selected', on);
        if (active()) row.setAttribute('aria-selected', String(on));
        else row.removeAttribute('aria-selected');
      }
      box.classList.toggle('is-selecting', active());
      bar.el.classList.toggle('hidden', !active());
      bar.el.parentElement.querySelector('.section-heading')?.classList.toggle('hidden', active());
      const items = picked();
      bar.count.textContent = `${items.length} selected`;
      bar.remove.disabled = !items.length;
      bar.complete.disabled = !items.some((t) => !t.completed);
      $('btn-tasks-select')?.classList.toggle('hidden', !shown.length);
    }

    /** Called after every redraw of the list: only tasks on screen can stay selected. */
    function sync(list) {
      shown = list;
      const ids = new Set(list.map((t) => t.id));
      for (const id of selected) if (!ids.has(id)) selected.delete(id);
      paint();
    }

    function clear() {
      selecting = false;
      selected.clear();
      anchor = '';
      paint();
    }

    function selectAll() {
      for (const t of shown) selected.add(t.id);
      paint();
    }

    function pick(id, range) {
      const ids = shown.map((t) => t.id);
      const from = ids.indexOf(anchor);
      const to = ids.indexOf(id);
      if (range && from >= 0 && to >= 0) {
        for (const each of ids.slice(Math.min(from, to), Math.max(from, to) + 1)) selected.add(each);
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

    function undoable(message, token) {
      toast(message, {
        actionLabel: 'Undo',
        onAction: async () => {
          const res = await polykit.tasks.undoDelete(token);
          if (!res?.success) return toast(res?.message || 'Could not undo');
          refresh(res.todos);
          toast('Restored');
        },
      });
    }

    const examNote = (items) => {
      const linked = items.filter((t) => t.isExam || t.linkedDeckIds?.length).length;
      if (!linked) return '';
      if (items.length === 1) return 'It is an exam task, so linked Study Hub decks lose their exam-date pacing. ';
      return `${linked} of them ${linked === 1 ? 'is an exam task' : 'are exam tasks'}, so linked Study Hub decks lose their exam-date pacing. `;
    };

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

    async function removeMany(ids) {
      const items = (state.todos || []).filter((t) => ids.includes(t.id));
      if (!items.length) return;
      const one = items.length === 1;
      const repeating = items.filter((t) => t.repeat && !t.completed).length;
      const title = one ? `Delete “${items[0].title}”?` : `Delete ${items.length} tasks?`;
      const text = `${examNote(items)}${repeating && !one ? 'Tasks that repeat stop repeating. ' : ''}You can undo this right after.`;
      const answer = one && repeating
        ? await ask({
          title,
          text,
          buttons: [
            { label: 'Cancel', value: false },
            { label: 'Only this one', value: 'skip' },
            { label: 'This and later ones', value: 'all', danger: true },
          ],
        })
        : await ask({ title, text, confirmLabel: 'Delete', danger: true });
      if (!answer) return;
      const res = await polykit.tasks.deleteMany(items.map((t) => t.id), { skip: answer === 'skip' });
      if (!res?.success) return toast(res?.message || 'Could not delete');
      selected.clear();
      selecting = false;
      refresh(res.todos);
      undoable(one ? `Deleted “${items[0].title}”` : `Deleted ${items.length} tasks`, res.token);
    }

    async function completeMany(ids) {
      const items = (state.todos || []).filter((t) => ids.includes(t.id) && !t.completed);
      if (!items.length) return;
      const count = items.length === 1 ? '1 task' : `${items.length} tasks`;
      const sure = await ask({ title: `Mark ${count} as done?`, text: 'You can undo this right after.', confirmLabel: 'Mark Done' });
      if (!sure) return;
      const res = await polykit.tasks.completeMany(items.map((t) => t.id));
      if (!res?.success) return toast(res?.message || 'Could not complete');
      selected.clear();
      selecting = false;
      refresh(res.todos);
      undoable(`Completed ${count}`, res.token);
    }

    const rowOf = (e) => e.target.closest?.('[data-task-id]');
    const modKey = (e) => (platform ? platform.isModKey(e, polykit?.platform) : e.ctrlKey || e.metaKey);

    function wire() {
      const box = $('tasks-main-list');
      // Before the row's own buttons see the click: while selecting, a click anywhere on the row picks it.
      box?.addEventListener('click', (e) => {
        const row = rowOf(e);
        if (!row || !(active() || modKey(e) || e.shiftKey)) return;
        if (!active() && e.target.closest('button, input')) return;
        e.preventDefault();
        e.stopPropagation();
        pick(row.dataset.taskId, e.shiftKey);
      }, true);
      // Shift-click picks rows, not the text between them.
      box?.addEventListener('mousedown', (e) => {
        if (e.shiftKey && rowOf(e)) e.preventDefault();
      });
      $('btn-tasks-select')?.addEventListener('click', () => {
        selecting = true;
        paint();
      });
      doc.addEventListener('keydown', (e) => {
        if (state.view !== 'tasks' || e.defaultPrevented || doc.querySelector('.sheet-backdrop:not(.hidden)')) return;
        const typing = e.target.closest?.('textarea, select, [contenteditable="true"], input:not([type="checkbox"])');
        if (typing) return;
        if (modKey(e) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a' && shown.length) {
          e.preventDefault();
          selectAll();
        } else if (e.key === 'Escape' && active()) {
          e.preventDefault();
          clear();
        } else if ((e.key === 'Delete' || e.key === 'Backspace') && selected.size && !e.repeat && !modKey(e)) {
          e.preventDefault();
          removeMany(picked().map((t) => t.id));
        }
      });
    }

    wire();
    return { sync, clear, remove: removeMany };
  }

  pkRoot.PolyKitTaskSelect = { create };
})(typeof window !== 'undefined' ? window : globalThis);
