// PolyKit renderer feature: Tasks → one line to add a task in, in plain words. What was understood shows under it as you
// type; Enter adds it and keeps the line ready for the next one. Used in Tasks, Today and a day of the Calendar.
(function attachPolyKitTaskQuickAdd(pkRoot) {
  'use strict';

  const Words = pkRoot.PolyKitTaskWords || require('../../taskWords');
  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');
  const ICON = { due: 'clock', plan: 'calendar', remind: 'bell', repeat: 'repeat', priority: 'flag', exam: 'book' };

  const KINDS = ['due', 'plan', 'repeat', 'remind', 'course', 'exam', 'priority'];
  const label = ({ kind, text }) => `${ICON[kind] ? pkRoot.PolyKitIcons.svg(ICON[kind], 12) : ''}${esc(text)}`;

  /** The understood parts as small labels; one press takes a wrong one off (data-unread). */
  const saidHtml = (said) => said.map((s) => `<button type="button" class="pk-said is-${s.kind}" data-unread="${s.kind}" title="Not this" aria-label="${esc(s.text)}: take this off">${label(s)}${pkRoot.PolyKitIcons.svg('close', 10)}</button>`).join('');

  /**
   * mount({ form, input, said, courses(), defaults(), add(fields) → success, details(fields) }) wires a line that is in the
   * page. defaults() gives fields for what the words leave open, such as the day that is shown.
   */
  function mount({ form, input, said, courses, defaults = () => ({}), add, details, signal }) {
    const doc = pkRoot.document;
    const wrong = new Set(); // the kinds the person took off: those words stay in the title
    const more = form.querySelector('[data-quick-details]');

    const read = () => Words.parse(input.value.trim(), { courses: courses(), skip: [...wrong] });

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
      if (!text) wrong.clear();
      if (more && more.dataset.quickDetails !== 'always') more.hidden = !text;
      const found = text ? Words.said(read()) : [];
      said.hidden = !found.length && !wrong.size;
      said.innerHTML = [
        saidHtml(found),
        !found.length && wrong.size ? '<span class="pk-said-note">Added exactly as you typed it.</span>' : '',
        wrong.size ? '<button type="button" class="pk-quiet-link" data-said="again">Read it again</button>' : '',
        found.length > 1 ? '<button type="button" class="pk-quiet-link" data-said="none">Keep my words</button>' : '',
      ].join('');
    }

    const clear = () => {
      input.value = '';
      wrong.clear();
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
      const { unread, said: all } = e.target.closest('button')?.dataset || {};
      if (!unread && !all) return;
      if (all === 'again') wrong.clear();
      else for (const kind of unread ? [unread] : KINDS) wrong.add(kind);
      if (wrong.has('repeat')) wrong.add('due'); // "every monday" is both
      draw();
      input.focus();
    }, { signal });
    more?.addEventListener('click', () => {
      const spec = input.value.trim() ? fields() : defaults();
      clear();
      details(spec);
    }, { signal });
    draw();
    return { clear, focus: () => input.focus(), isBusy: () => doc.activeElement === input && Boolean(input.value) };
  }

  pkRoot.PolyKitTaskQuickAdd = { mount, label };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitTaskQuickAdd;
})(typeof window !== 'undefined' ? window : globalThis);
