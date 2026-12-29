// PolyKit renderer feature: Tasks → one line to add a task in, in plain words. What was understood shows under it as you
// type; Enter adds it and keeps the line ready for the next one. Used in Tasks, Today and a day of the Calendar.
(function attachPolyKitTaskQuickAdd(pkRoot) {
  'use strict';

  const Words = pkRoot.PolyKitTaskWords || require('../../taskWords');
  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');
  const ICON = { due: 'clock', plan: 'calendar', remind: 'bell', repeat: 'repeat', priority: 'flag', exam: 'book' };

  /** The understood parts as small labels. */
  const saidHtml = (task) => Words.said(task).map(({ kind, text }) => `<span class="pk-said is-${kind}">${ICON[kind] ? pkRoot.PolyKitIcons.svg(ICON[kind], 12) : ''}${esc(text)}</span>`).join('');

  /**
   * mount({ form, input, said, courses(), defaults(), add(fields) → success, details(fields) }) wires a line that is in the
   * page. defaults() gives fields for what the words leave open, such as the day that is shown.
   */
  function mount({ form, input, said, courses, defaults = () => ({}), add, details, signal }) {
    const doc = pkRoot.document;
    let asTyped = false; // the person wants their words left alone

    function read() {
      const text = input.value.trim();
      if (asTyped) return { title: text, courseCode: '', dueDate: '', dueTime: '', priority: 'normal', isExam: false };
      return Words.parse(text, { courses: courses() });
    }

    function fields() {
      const task = read();
      const given = defaults();
      if (task.dueDate || task.planDate) {
        delete given.dueDate;
        delete given.planDate;
      }
      if (task.courseCode) delete given.courseCode;
      return { ...Words.fields(task), ...given };
    }

    function draw() {
      const text = input.value.trim();
      if (!text) asTyped = false;
      const task = text ? Words.parse(text, { courses: courses() }) : null;
      const found = task && Words.said(task).length;
      said.hidden = !found;
      if (!found) return said.replaceChildren();
      said.innerHTML = asTyped
        ? '<span class="pk-said-note">Added exactly as you typed it.</span><button type="button" class="pk-quiet-link" data-said-toggle>Read the date and course</button>'
        : `${saidHtml(task)}<button type="button" class="pk-quiet-link" data-said-toggle>Keep my words</button>`;
      return undefined;
    }

    const clear = () => {
      input.value = '';
      asTyped = false;
      draw();
    };

    let adding = false;
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (adding || !input.value.trim()) return;
      adding = true;
      try {
        const spec = fields();
        if (!spec.title) return;
        if (await add(spec)) clear();
        input.focus();
      } finally {
        adding = false;
      }
    }, { signal });
    input.addEventListener('input', draw, { signal });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !input.value) return;
      e.preventDefault();
      e.stopPropagation();
      clear();
    }, { signal });
    said.addEventListener('mousedown', (e) => e.preventDefault(), { signal }); // the line keeps the focus
    said.addEventListener('click', (e) => {
      if (!e.target.closest('[data-said-toggle]')) return;
      asTyped = !asTyped;
      draw();
      input.focus();
    }, { signal });
    form.querySelector('[data-quick-details]')?.addEventListener('click', () => {
      const spec = input.value.trim() ? fields() : defaults();
      clear();
      details(spec);
    }, { signal });
    draw();
    return { clear, focus: () => input.focus(), isBusy: () => doc.activeElement === input && Boolean(input.value) };
  }

  pkRoot.PolyKitTaskQuickAdd = { mount, saidHtml };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitTaskQuickAdd;
})(typeof window !== 'undefined' ? window : globalThis);
