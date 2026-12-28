// PolyKit renderer feature: More options under the class list (features/settings/timetable.js): alternating weeks, term
// dates and holidays. Few people need them, so each part is closed until it is switched on. It edits only those fields;
// src/shared/classSchedule.js decides what they mean.
(function attachPolyKitTimetableWeeks(pkRoot) {
  'use strict';

  const CS = () => pkRoot.PolyKitClassSchedule;
  const doc = () => pkRoot.document;
  const pad = (n) => String(n).padStart(2, '0');
  const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const plus = (d, days) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
  const short = (key) => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  const LETTERS = ['A', 'B', 'C', 'D'];

  let sheet = null;
  let draft = null;
  let onSave = null;

  /** "Week A" / "Weeks A, C" for the numbers a class time is in. */
  function namesOf(weeks, numbers) {
    const names = numbers.map((n) => weeks.names[n - 1]);
    return names.every((n) => n.length <= 2) ? `Week${names.length > 1 ? 's' : ''} ${names.join(', ')}` : names.join(', ');
  }

  /** One line under the class list: which week it is, the term and how many holidays are set. */
  function summary(term, today = new Date()) {
    const label = CS().weekLabel(term, today);
    const count = (term.holidays || []).length;
    const parts = [
      label ? `${label} now` : '',
      term.termStart && term.termEnd ? `Term ${short(term.termStart)} to ${short(term.termEnd)}` : term.termStart ? `Term from ${short(term.termStart)}` : term.termEnd ? `Term until ${short(term.termEnd)}` : '',
      count ? `${count} holiday${count === 1 ? '' : 's'}` : '',
    ].filter(Boolean);
    return parts.length ? `${parts.join(' · ')}.` : '';
  }

  /** The first day of a week 1 that makes this week number `wanted`. Weeks a holiday pauses are passed over. */
  function startFor(wanted, { count, names, holidays, today = new Date() }) {
    const thisWeek = CS().startOfWeek(today);
    for (let back = 0; back < 104; back++) {
      const start = keyOf(plus(thisWeek, -7 * back));
      if (CS().weekOf({ weeks: { count, names, start }, holidays }, today) === wanted) return start;
    }
    return keyOf(thisWeek);
  }

  /** The same weeks, counted from the first day of the week that is set now. */
  function movedToWeekStart(term) {
    const [y, m, d] = term.weeks.start.split('-').map(Number);
    return { ...term, weeks: { ...term.weeks, start: keyOf(CS().startOfWeek(new Date(y, m - 1, d + 3))) } };
  }

  /** What the dialog holds, as the timetable's fields; or { error } in words. */
  function result(d, today = new Date()) {
    const termStart = d.on.term ? d.termStart : '';
    const termEnd = d.on.term ? d.termEnd : '';
    if (termStart && termEnd && termEnd < termStart) return { error: 'The term ends before it starts.' };
    const holidays = [];
    for (const [i, h] of (d.on.holidays ? d.holidays : []).entries()) {
      if (!h.from && !h.to && !h.name.trim()) continue;
      const which = h.name.trim() || `Holiday ${i + 1}`;
      if (!h.from) return { error: `${which} needs a first day.` };
      if (h.to && h.to < h.from) return { error: `${which} ends before it starts.` };
      if (!CS().normalizeHoliday(h)) return { error: `${which} is too long. A holiday can last up to ${CS().MAX_HOLIDAY_DAYS} days.` };
      holidays.push({ from: h.from, to: h.to || h.from, name: h.name.trim(), pausesWeeks: d.on.weeks && h.pausesWeeks });
    }
    const term = { term: d.term.term || '', termDescription: d.term.termDescription || '', holidays };
    if (termStart) term.termStart = termStart;
    if (termEnd) term.termEnd = termEnd;
    if (d.on.weeks) {
      const names = LETTERS.slice(0, d.count).map((letter, i) => String(d.names[i] || '').trim() || letter);
      term.weeks = { count: d.count, names, start: startFor(Math.min(d.now, d.count), { count: d.count, names, holidays, today }) };
    }
    return { term };
  }

  function toDraft(term) {
    return {
      term,
      on: { weeks: Boolean(term.weeks), term: Boolean(term.termStart || term.termEnd), holidays: Boolean(term.holidays?.length) },
      naming: Boolean(term.weeks?.names.some((n, i) => n !== LETTERS[i])),
      count: term.weeks?.count || 2,
      names: [...(term.weeks?.names || []), ...LETTERS.slice(term.weeks?.names?.length || 0)],
      now: CS().weekOf(term, new Date()) || 1,
      termStart: term.termStart || '',
      termEnd: term.termEnd || '',
      holidays: (term.holidays || []).map((h) => ({ ...h })),
    };
  }

  const part = (id, title, text, inside) => `
    <section class="pk-ttw-part">
      <label class="pk-ttw-head"><span><strong>${title}</strong><span>${text}</span></span><input type="checkbox" class="toggle-switch" data-ttw="on-${id}" /></label>
      <div class="pk-ttw-inside" data-ttw="${id}">${inside}</div>
    </section>`;

  function build() {
    const backdrop = doc().createElement('div');
    backdrop.className = 'sheet-backdrop hidden';
    backdrop.id = 'timetable-weeks-sheet';
    backdrop.innerHTML = `
      <div class="sheet pk-tt-sheet" role="dialog" aria-modal="true" aria-labelledby="ttw-title">
        <div class="pk-tt-sheet-head">
          <h2 id="ttw-title">More Options</h2>
          <button type="button" class="btn btn-ghost btn-sm" data-ttw="close" aria-label="Close">✕</button>
        </div>
        <div class="pk-ttw-body">
          ${part('weeks', 'Alternating weeks', 'Some classes only run every other week.', `
            <div class="pk-ttw-pair">
              <label><span class="field-label">Repeats every</span><select class="select" data-ttw="count"><option value="2">2 weeks</option><option value="3">3 weeks</option><option value="4">4 weeks</option></select></label>
              <label><span class="field-label">This week is</span><select class="select" data-ttw="now"></select></label>
            </div>
            <div class="pk-ttw-names" data-ttw="names"></div>
            <button type="button" class="pk-quiet-link" data-ttw="rename">Rename the weeks</button>
            <p class="pk-ttw-hint">After you save, edit a class to choose its weeks.</p>`)}
          ${part('term', 'Term dates', 'No classes before the first day or after the last.', `
            <div class="pk-ttw-pair">
              <label><span class="field-label">First day</span><input type="date" max="9999-12-31" class="input" data-ttw="termStart" /></label>
              <label><span class="field-label">Last day</span><input type="date" max="9999-12-31" class="input" data-ttw="termEnd" /></label>
            </div>`)}
          ${part('holidays', 'Holidays', 'Days without classes or class alerts.', `
            <div class="pk-ttw-inside" data-ttw="list"></div>
            <button type="button" class="pk-quiet-link" data-ttw="add">+ Another holiday</button>`)}
        </div>
        <div class="pk-tt-error hidden" data-ttw="error" role="alert"></div>
        <div class="pk-tt-sheet-foot"><span class="pk-tt-spacer"></span>
          <button type="button" class="btn btn-sm" data-ttw="cancel">Cancel</button>
          <button type="button" class="btn btn-primary btn-sm" data-ttw="save">Save</button>
        </div>
      </div>`;
    doc().body.append(backdrop);
    const q = (name) => backdrop.querySelector(`[data-ttw="${name}"]`);
    q('close').addEventListener('click', close);
    q('cancel').addEventListener('click', close);
    q('save').addEventListener('click', save);
    for (const id of ['weeks', 'term', 'holidays']) {
      q(`on-${id}`).addEventListener('change', (e) => {
        draft.on[id] = e.target.checked;
        if (id === 'holidays' && !draft.holidays.length) addHoliday();
        draw();
      });
    }
    q('count').addEventListener('change', (e) => {
      draft.count = Number(e.target.value);
      draw();
    });
    q('now').addEventListener('change', (e) => (draft.now = Number(e.target.value)));
    q('rename').addEventListener('click', () => {
      draft.naming = true;
      draw();
      q('names').querySelector('input').focus();
    });
    for (const field of ['termStart', 'termEnd']) q(field).addEventListener('input', (e) => (draft[field] = e.target.value));
    q('add').addEventListener('click', () => {
      if (draft.holidays.length >= CS().MAX_HOLIDAYS) return showError(`You can add up to ${CS().MAX_HOLIDAYS} holidays.`);
      addHoliday();
      draw();
      return q('list').lastElementChild.querySelector('input').focus();
    });
    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) close();
    });
    backdrop.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    });
    return { backdrop, q };
  }

  const addHoliday = () => draft.holidays.push({ from: '', to: '', name: '', pausesWeeks: true });
  const shownNames = () => LETTERS.slice(0, draft.count);

  function draw() {
    const { q } = sheet;
    for (const id of ['weeks', 'term', 'holidays']) {
      q(`on-${id}`).checked = draft.on[id];
      q(id).classList.toggle('hidden', !draft.on[id]);
    }
    q('count').value = String(draft.count);
    q('names').classList.toggle('hidden', !draft.naming);
    q('rename').classList.toggle('hidden', draft.naming);
    draft.now = Math.min(draft.now, draft.count);
    const drawNow = () => q('now').replaceChildren(...shownNames().map((letter, i) => new pkRoot.Option(namesOf({ names: draft.names.map((n, at) => n.trim() || LETTERS[at]) }, [i + 1]), String(i + 1), false, draft.now === i + 1)));
    drawNow();
    q('names').replaceChildren(...shownNames().map((letter, i) => {
      const input = doc().createElement('input');
      Object.assign(input, { type: 'text', className: 'input', maxLength: 20, placeholder: letter, value: draft.names[i] });
      input.setAttribute('aria-label', `Name of week ${i + 1}`);
      input.addEventListener('input', () => {
        draft.names[i] = input.value;
        drawNow();
      });
      return input;
    }));
    q('list').replaceChildren(...draft.holidays.map(holidayRow));
  }

  /** The choice about counting weeks is only there when the holiday covers a whole week of a timetable that alternates. */
  function asksAboutWeeks(h) {
    if (!draft.on.weeks || !h.from || (h.to && h.to < h.from)) return false;
    const [y, m, d] = h.from.split('-').map(Number);
    return CS().coveredWeeks([{ from: h.from, to: h.to || h.from }], keyOf(CS().startOfWeek(new Date(y, m - 1, d)))).length > 0;
  }

  function holidayRow(h, i) {
    const row = doc().createElement('div');
    row.className = 'pk-ttw-holiday';
    row.innerHTML = `
      <input type="date" max="9999-12-31" class="input" data-ttw="from" aria-label="First day" title="First day" />
      <input type="date" max="9999-12-31" class="input" data-ttw="to" aria-label="Last day" title="Last day" />
      <input type="text" class="input" data-ttw="name" maxlength="60" placeholder="Name" aria-label="Name" />
      <button type="button" class="btn btn-ghost btn-xs pk-tt-remove" title="Remove this holiday" aria-label="Remove this holiday">✕</button>
      <label class="pk-ttw-pause"><input type="checkbox" /> The weeks pause too, and carry on afterwards</label>`;
    const pause = row.querySelector('.pk-ttw-pause');
    const showPause = () => pause.classList.toggle('hidden', !asksAboutWeeks(h));
    for (const field of ['from', 'to', 'name']) {
      const input = row.querySelector(`[data-ttw="${field}"]`);
      input.value = h[field] || '';
      input.addEventListener('input', () => {
        h[field] = input.value;
        showPause();
      });
    }
    pause.firstElementChild.checked = h.pausesWeeks;
    pause.firstElementChild.addEventListener('change', (e) => (h.pausesWeeks = e.target.checked));
    showPause();
    row.querySelector('button').addEventListener('click', () => {
      draft.holidays.splice(i, 1);
      draft.on.holidays = draft.holidays.length > 0;
      draw();
    });
    return row;
  }

  function showError(text) {
    const box = sheet.q('error');
    box.textContent = text;
    box.classList.toggle('hidden', !text);
  }

  function open(term, save) {
    sheet ||= build();
    draft = toDraft(term);
    onSave = save;
    for (const field of ['termStart', 'termEnd']) sheet.q(field).value = draft[field];
    draw();
    showError('');
    sheet.backdrop.classList.remove('hidden');
    sheet.q('on-weeks').focus();
  }

  function close() {
    sheet.backdrop.classList.add('hidden');
  }

  async function save() {
    const { term, error } = result(draft);
    if (error) return showError(error);
    if (await onSave(term)) close();
    return undefined;
  }

  pkRoot.PolyKitTimetableWeeks = { open, summary, namesOf, movedToWeekStart, _result: result, _toDraft: toDraft };
})(typeof window !== 'undefined' ? window : globalThis);
