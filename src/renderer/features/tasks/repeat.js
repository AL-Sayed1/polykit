// PolyKit renderer feature: Tasks → the "Repeats" field of the task forms. Closed until the person asks for it; then one
// menu, the weekdays when it is weekly, and an end date only on request. src/shared/repeat.js decides what a rule means.
(function attachPolyKitTaskRepeat(pkRoot) {
  'use strict';

  const Repeat = pkRoot.PolyKitRepeat || require('../../../shared/repeat');
  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');
  const WORKDAYS = Repeat.MONDAY_FIRST.slice(0, 5);
  const CHOICES = [
    ['day', 'Every day', { every: 1, unit: 'day' }],
    ['weekdays', 'Every weekday', { every: 1, unit: 'week', days: WORKDAYS }],
    ['week', 'Every week', { every: 1, unit: 'week' }],
    ['week2', 'Every 2 weeks', { every: 2, unit: 'week' }],
    ['month', 'Every month', { every: 1, unit: 'month' }],
  ];

  /** Which menu entry a rule is, or '' when it is another one, such as every 3 days. */
  function choiceOf(rule) {
    if (rule.unit === 'week' && rule.every === 1 && rule.days.join() === WORKDAYS.join()) return 'weekdays';
    return CHOICES.find(([id, , r]) => id !== 'weekdays' && r.unit === rule.unit && r.every === rule.every)?.[0] || '';
  }

  /** create({ host, link, date: the due date input, value, onChange }) → { read() }: `link` opens the field in `host`. */
  function create({ host, link, date, value = null, onChange = () => {} }) {
    let rule = Repeat.normalize(value, date.value);
    let ownDays = Boolean(rule); // the weekdays are the person's; until then they follow the due date
    let ownDate = Boolean(date.value); // the date is the person's; until then it follows the weekdays

    const today = () => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    function choose(id) {
      const chosen = CHOICES.find((c) => c[0] === id)?.[2];
      if (!chosen) return stop();
      if (!Repeat.normalize({ unit: 'week' }, date.value)) date.value = today(); // none yet, or a year nobody means
      ownDays = id === 'weekdays';
      rule = Repeat.normalize({ ...chosen, until: rule?.until }, date.value);
      moveDate();
      draw();
      return onChange();
    }

    function stop() {
      rule = null;
      if (!ownDate) date.value = '';
      draw();
      link.focus();
      onChange();
    }

    /** A date nobody typed starts on the first day the task repeats on. */
    function moveDate() {
      if (ownDate || rule.unit !== 'week') return;
      const from = today();
      date.value = rule.days.includes(Repeat.dayOf(from)) ? from : Repeat.nextDue(from, { every: 1, unit: 'week', days: rule.days });
    }

    function draw() {
      link.classList.toggle('hidden', Boolean(rule));
      host.classList.toggle('hidden', !rule);
      if (!rule) return host.replaceChildren();
      const choice = choiceOf(rule);
      host.innerHTML = `
        <div class="task-repeat-row">
          <label><span class="field-label">Repeats</span><select class="select" data-rep="rule">
            ${choice ? '' : '<option value="" data-own></option>'}
            ${CHOICES.map(([id, label]) => `<option value="${id}">${label}</option>`).join('')}
            <option value="never">Never</option>
          </select></label>
          <label data-rep="end"><span class="field-label">Until</span><input type="date" max="9999-12-31" class="input" data-rep="until" /></label>
          <button type="button" class="pk-quiet-link" data-rep="add-end">+ End date</button>
        </div>
        <div class="pk-tt-days" role="group" aria-label="Repeats on"></div>`;
      const q = (name) => host.querySelector(`[data-rep="${name}"]`);
      if (!choice) host.querySelector('[data-own]').textContent = Repeat.label(rule);
      q('rule').value = choice;
      q('rule').addEventListener('change', (e) => choose(e.target.value));
      const showEnd = (on) => {
        q('end').classList.toggle('hidden', !on);
        q('add-end').classList.toggle('hidden', on);
      };
      showEnd(Boolean(rule.until));
      q('until').value = rule.until || '';
      q('until').addEventListener('input', (e) => {
        rule = Repeat.normalize({ ...rule, until: e.target.value }, date.value) || rule;
        onChange();
      });
      q('add-end').addEventListener('click', () => {
        showEnd(true);
        q('until').focus();
      });
      const days = host.querySelector('.pk-tt-days');
      days.classList.toggle('hidden', rule.unit !== 'week');
      days.replaceChildren(...(rule.unit === 'week' ? Repeat.MONDAY_FIRST : []).map(dayButton));
      return undefined;
    }

    function dayButton(code) {
      const btn = pkRoot.document.createElement('button');
      const on = rule.days.includes(code);
      btn.type = 'button';
      btn.className = `pk-tt-day${on ? ' is-on' : ''}`;
      btn.textContent = code[0] + code[1].toLowerCase();
      btn.setAttribute('aria-pressed', String(on));
      btn.addEventListener('click', () => {
        const days = on ? rule.days.filter((d) => d !== code) : [...rule.days, code];
        if (!days.length) return;
        ownDays = true;
        rule = Repeat.normalize({ ...rule, days }, date.value);
        moveDate();
        draw();
        host.querySelectorAll('.pk-tt-day')[Repeat.MONDAY_FIRST.indexOf(code)].focus();
        onChange();
      });
      return btn;
    }

    link.addEventListener('click', () => {
      choose('week');
      host.querySelector('select').focus();
    });
    date.addEventListener('input', function follow() {
      if (!host.isConnected) return date.removeEventListener('input', follow); // the form was drawn again
      ownDate = Boolean(date.value);
      // Weekdays someone picked stay. The day of a monthly task always follows the date: nothing else on the form shows it.
      if (!rule || !date.value || (ownDays && rule.unit === 'week')) return;
      rule = Repeat.normalize({ every: rule.every, unit: rule.unit, until: rule.until }, date.value);
      draw();
    });
    draw();
    return { read: () => rule };
  }

  /** The small icon shown beside the due date of a task that repeats. */
  const icon = (task) => {
    const label = Repeat.label(task.repeat);
    return label ? `<span class="task-repeat-icon" role="img" title="${esc(label)}" aria-label="${esc(label)}">${pkRoot.PolyKitIcons.svg('repeat', 13)}</span>` : '';
  };

  pkRoot.PolyKitTaskRepeat = { create, icon };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitTaskRepeat;
})(typeof window !== 'undefined' ? window : globalThis);
