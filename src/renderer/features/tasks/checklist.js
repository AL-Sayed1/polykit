// PolyKit renderer feature: Tasks → a checklist inside a task. The form's editor stays closed until it is asked for; in
// the list a task shows "2 of 5", which opens its lines in place. Ticking them all does not finish the task.
(function attachPolyKitTaskChecklist(pkRoot) {
  'use strict';

  const MAX_STEPS = 50;
  const MAX_LENGTH = 200;
  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');

  /**
   * create({ host, link, value, tell, onChange }) → { read() }. Enter adds a line, Backspace on an empty one removes it, the arrows
   * move between lines, and Alt with an arrow (or dragging the handle) moves the line itself.
   */
  function create({ host, link, value = [], tell = () => {}, onChange = () => {} }) {
    const doc = pkRoot.document;
    let steps = (value || []).map((s) => ({ ...s }));
    let dragged = -1;

    function draw(focusAt = -1) {
      link.classList.toggle('hidden', steps.length > 0);
      host.classList.toggle('hidden', !steps.length);
      if (!steps.length) return host.replaceChildren();
      const label = doc.createElement('span');
      label.className = 'field-label';
      label.textContent = 'Checklist';
      host.replaceChildren(label, ...steps.map(line));
      if (focusAt >= 0) host.querySelectorAll('input[type="text"]')[Math.min(focusAt, steps.length - 1)].focus();
      return undefined;
    }

    function add(at) {
      if (steps.length >= MAX_STEPS) return tell(`A checklist can have up to ${MAX_STEPS} lines.`);
      steps.splice(at, 0, { text: '', done: false });
      return draw(at);
    }

    function remove(at) {
      steps.splice(at, 1);
      draw(Math.max(0, at - 1));
      if (!steps.length) link.focus();
      onChange();
    }

    function move(from, to) {
      if (from < 0 || to < 0 || to >= steps.length || from === to) return;
      steps.splice(to, 0, ...steps.splice(from, 1));
      draw(to);
      onChange();
    }

    function line(step, i) {
      const row = doc.createElement('div');
      row.className = 'task-step-edit';
      row.innerHTML = `
        <span class="task-step-grip" draggable="true" title="Drag to move" aria-hidden="true">⠿</span>
        <input type="checkbox" class="task-check" aria-label="Line ${i + 1} done" ${step.done ? 'checked' : ''} />
        <input type="text" class="input" maxlength="${MAX_LENGTH}" placeholder="${i ? 'Next step' : 'First step'}" aria-label="Checklist line ${i + 1}" />
        <button type="button" class="btn btn-ghost btn-xs" title="Remove this line" aria-label="Remove line ${i + 1}">${pkRoot.PolyKitIcons.svg('close', 13)}</button>`;
      const input = row.querySelector('input[type="text"]');
      row.classList.toggle('is-done', Boolean(step.done));
      row.querySelector('.task-check').addEventListener('change', (e) => {
        step.done = e.target.checked;
        row.classList.toggle('is-done', step.done);
        onChange();
      });
      input.value = step.text;
      input.addEventListener('input', () => {
        step.text = input.value;
        onChange();
      });
      input.addEventListener('keydown', (e) => {
        if (e.isComposing) return;
        const by = { ArrowUp: -1, ArrowDown: 1 }[e.key];
        if (e.key === 'Enter') {
          e.preventDefault();
          if (step.text.trim()) add(i + 1);
        } else if (e.key === 'Backspace' && !input.value) {
          e.preventDefault();
          remove(i);
        } else if (by) {
          e.preventDefault();
          if (e.altKey) move(i, i + by);
          else host.querySelectorAll('input[type="text"]')[i + by]?.focus();
        }
      });
      row.querySelector('button').addEventListener('click', () => remove(i));
      row.querySelector('.task-step-grip').addEventListener('dragstart', (e) => {
        dragged = i;
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setDragImage(row, 0, 0);
      });
      row.addEventListener('dragover', (e) => {
        if (dragged >= 0) e.preventDefault();
      });
      row.addEventListener('drop', (e) => {
        if (dragged < 0) return;
        e.preventDefault();
        e.stopPropagation();
        move(dragged, i);
      });
      row.addEventListener('dragend', () => (dragged = -1));
      return row;
    }

    link.addEventListener('click', () => add(0));
    draw();
    return { read: () => steps.filter((s) => s.text.trim()) };
  }

  const opened = new Set(); // tasks whose lines are open in the list

  const count = (task) => `${task.steps.filter((s) => s.done).length} of ${task.steps.length}`;
  const badge = (task) => (task.steps?.length
    ? `<button type="button" class="task-steps-count" data-t-steps="${esc(task.id)}" aria-expanded="${opened.has(task.id)}" title="Show the checklist">${count(task)}</button>`
    : '');
  const lines = (task) => (task.steps?.length && opened.has(task.id)
    ? `<div class="task-steps">${task.steps.map((s) => `<label class="${s.done ? 'is-done' : ''}"><input type="checkbox" class="task-check" data-t-step="${esc(s.id)}" data-t-of="${esc(task.id)}" ${s.done ? 'checked' : ''} /><span>${esc(s.text)}</span></label>`).join('')}</div>`
    : '');

  /** Makes the counts and lines in a list work, for every later redraw. save(task, steps) keeps a change; redraw() draws the list again. */
  function wire(box, { find, save, redraw }) {
    box.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-t-steps]');
      if (!btn) return;
      const id = btn.dataset.tSteps;
      if (!opened.delete(id)) opened.add(id);
      redraw();
      box.querySelector(`[data-t-steps="${CSS.escape(id)}"]`)?.focus();
    });
    box.addEventListener('change', (e) => {
      const { tStep, tOf } = e.target.dataset;
      const task = tStep && find(tOf);
      if (task) save(task, task.steps.map((s) => (s.id === tStep ? { ...s, done: e.target.checked } : s)));
    });
  }

  pkRoot.PolyKitTaskChecklist = { create, badge, lines, wire };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitTaskChecklist;
})(typeof window !== 'undefined' ? window : globalThis);
