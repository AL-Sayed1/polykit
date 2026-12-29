// PolyKit renderer feature: Tasks → dragging a task onto a day: the week in Tasks, any day in Calendar. What the drop means
// is up to the page.
(function attachPolyKitTaskDrag(pkRoot) {
  'use strict';

  let dragged = null;

  /** from(root): what is marked draggable with data-task-id can be picked up there. */
  function from(root) {
    root.addEventListener('dragstart', (e) => {
      const el = e.target.closest?.('[data-task-id][draggable="true"]');
      if (!el) return;
      dragged = el;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', el.querySelector('.task-title')?.textContent || el.textContent.trim());
      el.classList.add('is-dragged');
      pkRoot.document.body.classList.add('is-dragging-task');
    });
    root.addEventListener('dragend', (e) => {
      e.target.closest?.('[data-task-id]')?.classList.remove('is-dragged');
      end();
    });
  }

  function end() {
    dragged = null;
    pkRoot.document.body.classList.remove('is-dragging-task');
    for (const el of pkRoot.document.querySelectorAll('.is-drop')) el.classList.remove('is-drop');
  }

  /** onto(root, drop(id, day, el)): elements with data-drop-day take a dragged task; `el` is what was picked up. */
  function onto(root, drop) {
    const target = (e) => (dragged ? e.target.closest?.('[data-drop-day]') : null);
    root.addEventListener('dragover', (e) => {
      const el = target(e);
      if (!el) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (el.classList.contains('is-drop')) return;
      for (const other of root.querySelectorAll('.is-drop')) other.classList.remove('is-drop');
      el.classList.add('is-drop');
    });
    root.addEventListener('dragleave', (e) => {
      const el = target(e);
      if (el && !el.contains(e.relatedTarget)) el.classList.remove('is-drop');
    });
    root.addEventListener('drop', (e) => {
      const el = target(e);
      if (!el) return;
      e.preventDefault();
      const from = dragged;
      const day = el.dataset.dropDay;
      end();
      drop(from.dataset.taskId, day, from);
    });
  }

  pkRoot.PolyKitTaskDrag = { from, onto };
})(typeof window !== 'undefined' ? window : globalThis);
