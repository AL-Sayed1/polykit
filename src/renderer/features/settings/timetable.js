// PolyKit renderer feature: Settings → Calendar → Class Timetable. The user types in the classes they take
// each week; Today, the Calendar layer, Kip, class alerts and the polykit_timetable AI tool all read what is
// saved here. An addon may fill the same timetable from a campus system; the card then says where it came from.
//
// The card shows a one-line summary; the list of classes opens in a popup (features/settings/manage.js), one
// line per class. Adding or editing a class opens a small dialog on top, and every change is saved straight
// away, so there is no separate Save button.
(function attachPolyKitSettingsTimetable(pkRoot) {
  'use strict';

  const CS = () => pkRoot.PolyKitClassSchedule;
  const LONG_DAY = { SUN: 'Sunday', MON: 'Monday', TUE: 'Tuesday', WED: 'Wednesday', THU: 'Thursday', FRI: 'Friday', SAT: 'Saturday' };
  let appCtx = null;
  let rows = [];
  let term = {}; // the timetable's term, weeks and holidays, saved along with the classes
  let wired = false;
  let dialog = null;
  let popup = null;

  const doc = () => pkRoot.document;
  const $ = (id) => doc()?.getElementById(id);
  const toast = (msg, opts) => appCtx?.toast?.(msg, opts);
  const hhmm = (t) => (/^\d{4}$/.test(String(t || '')) ? `${String(t).slice(0, 2)}:${String(t).slice(2)}` : '');
  const clone = (v) => JSON.parse(JSON.stringify(v));

  function el(tag, attrs = {}, children = []) {
    const node = doc().createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of [].concat(children)) if (c) node.append(c);
    return node;
  }

  const blankMeeting = () => ({ days: [], start: '', end: '', room: '' });
  const blankClass = () => ({ id: '', code: '', title: '', instructor: '', meetings: [blankMeeting()] });
  const days = () => (CS()?.orderedDays ? CS().orderedDays() : CS()?.DAY_CODES || []);

  const TERM_FIELDS = ['term', 'termDescription', 'termStart', 'termEnd', 'weeks', 'holidays'];
  const termOf = (schedule) => Object.fromEntries(TERM_FIELDS.filter((f) => schedule?.[f] !== undefined).map((f) => [f, schedule[f]]));

  function toRows(schedule) {
    return (schedule?.courses || []).map((c) => ({
      id: c.id || '',
      code: [c.subject, c.courseNumber].filter(Boolean).join(' '),
      title: c.title || '',
      instructor: c.instructor || '',
      meetings: (c.meetings || []).map((m) => ({
        days: (m.days || []).slice(),
        start: hhmm(m.beginTime),
        end: hhmm(m.endTime),
        room: m.locationLabel || [m.building, m.room].filter(Boolean).join(' '),
        ...(m.weeks ? { weeks: m.weeks.slice() } : {}),
      })),
    }));
  }

  function toSchedule(list, termInfo) {
    return {
      ...termInfo,
      courses: list.map((r, i) => {
        const [subject = '', ...rest] = String(r.code || '').trim().split(/\s+/);
        return {
          id: r.id || `c${Date.now().toString(36)}${i}`,
          subject: rest.length ? subject : '',
          courseNumber: rest.length ? rest.join(' ') : subject,
          title: String(r.title || '').trim(),
          instructor: String(r.instructor || '').trim(),
          meetings: r.meetings.map((m) => ({ days: m.days, beginTime: m.start, endTime: m.end, room: m.room, locationLabel: m.room, weeks: m.weeks })),
        };
      }),
    };
  }

  /** "Sun, Tue 08:00–09:40 · B12" for each time the class meets, in week order. */
  function whenText(course) {
    const order = days();
    return course.meetings
      .map((m) => {
        const d = order.filter((code) => m.days.includes(code)).map((code) => CS().DAY_LABELS[code]).join(', ');
        const t = m.start && m.end ? `${m.start}–${m.end}` : '';
        const w = m.weeks && term.weeks ? ` · ${pkRoot.PolyKitTimetableWeeks.namesOf(term.weeks, m.weeks)}` : '';
        return [d, t].filter(Boolean).join(' ') + (m.room ? ` · ${m.room}` : '') + w;
      })
      .filter(Boolean);
  }

  function sourceLabel(source) {
    if (!source || source === 'manual') return '';
    const addon = (pkRoot.PolyKitAddons?.list?.() || []).find((a) => a.id === source);
    return addon?.name || source;
  }

  // ---- The list on the card ------------------------------------------------------------------------------

  function classRow(course, index) {
    const code = el('span', { class: `pk-tt-code pk-tt-c${index % 6}`, text: course.code || course.title.slice(0, 3).toUpperCase() || '—' });
    const name = el('span', { class: 'pk-tt-name', text: course.title || course.code });
    name.title = course.title || course.code;
    if (course.instructor) name.title += ` · ${course.instructor}`;
    const when = whenText(course);
    const meta = el('span', { class: 'pk-tt-when', text: when.length ? when.join('\n') : 'No times yet' });
    if (!when.length) meta.classList.add('is-empty');
    const edit = el('button', { type: 'button', class: 'btn btn-ghost btn-xs', text: 'Edit', 'aria-label': `Edit ${course.title || course.code}` });
    edit.addEventListener('click', () => openDialog(index));
    const remove = el('button', { type: 'button', class: 'btn btn-ghost btn-xs pk-tt-remove', text: '✕', title: 'Remove this class', 'aria-label': `Remove ${course.title || course.code}` });
    remove.addEventListener('click', () => removeClass(index));
    const row = el('li', { class: 'pk-tt-row' }, [code, name, meta, el('span', { class: 'pk-tt-actions' }, [edit, remove])]);
    row.addEventListener('dblclick', (e) => {
      if (!e.target.closest('button')) openDialog(index);
    });
    return row;
  }

  function draw() {
    const host = $('set-timetable-editor');
    if (!host || !CS()) return;
    host.replaceChildren();
    const add = $('btn-set-timetable-add');
    const clear = $('btn-set-timetable-clear');
    if (!rows.length) {
      const first = el('button', { type: 'button', class: 'btn btn-primary btn-sm', text: 'Add Your First Class' });
      first.addEventListener('click', () => openDialog(-1));
      host.append(
        el('div', { class: 'pk-tt-empty-box' }, [
          el('div', { class: 'pk-tt-empty-title', text: 'No classes yet' }),
          el('div', { class: 'pk-tt-empty-text', text: 'Add each class once, with its days, times and room.' }),
          first,
        ]),
      );
    } else {
      host.append(el('ul', { class: 'pk-tt-list' }, rows.map(classRow)));
    }
    add?.classList.toggle('hidden', !rows.length);
    clear?.classList.toggle('hidden', !rows.length);
    $('btn-set-timetable-more')?.classList.toggle('hidden', !rows.length);
    drawMeta();
    drawSummary();
  }

  /** The card's one line: how many classes, and the days they fall on. */
  function drawSummary() {
    const main = $('set-timetable-summary-main');
    const sub = $('set-timetable-summary-sub');
    const btn = $('btn-set-timetable-open');
    if (!main || !sub || !btn) return;
    if (!rows.length) {
      main.textContent = 'No classes yet';
      sub.textContent = 'Add each class once, with its days, times and room.';
      btn.textContent = 'Set Up Timetable…';
      return;
    }
    const used = new Set(rows.flatMap((r) => r.meetings.flatMap((m) => m.days)));
    const onDays = days().filter((d) => used.has(d)).map((d) => CS().DAY_LABELS[d]);
    const times = rows.reduce((n, r) => n + r.meetings.length, 0);
    main.textContent = `${rows.length} class${rows.length === 1 ? '' : 'es'}${onDays.length ? ` on ${onDays.join(', ')}` : ''}`;
    const from = sourceLabel(appCtx?.state?.classScheduleSource);
    sub.textContent = from ? `Filled in by the ${from} addon` : `${times} class time${times === 1 ? '' : 's'} a week · ${rows.map((r) => r.code || r.title).slice(0, 4).join(', ')}${rows.length > 4 ? ', …' : ''}`;
    btn.textContent = 'Edit Timetable…';
  }

  function ensurePopup() {
    if (popup || !pkRoot.PolyKitManageSheet) return popup;
    popup = pkRoot.PolyKitManageSheet.create({
      id: 'timetable-sheet',
      title: 'Class Timetable',
      sub: 'One line per class. Changes save as you make them.',
      body: [$('set-timetable-editor'), $('set-timetable-meta'), $('btn-set-timetable-more')],
      actions: [$('btn-set-timetable-add'), $('btn-set-timetable-clear')],
      filter: { placeholder: 'Search classes by code, name, day or room…', rows: '.pk-tt-row' },
    });
    $('set-timetable-popup-parts')?.remove();
    return popup;
  }

  function drawMeta() {
    const st = appCtx?.state || {};
    const count = rows.length;
    const badge = $('set-timetable-badge');
    if (badge) {
      badge.textContent = count ? `${count} class${count === 1 ? '' : 'es'}` : 'Not set up';
      badge.className = `pill ${count ? 'pill-submitted' : 'pill-neutral'}`;
    }
    const meta = $('set-timetable-meta');
    if (meta) {
      const from = sourceLabel(st.classScheduleSource);
      meta.textContent = [
        pkRoot.PolyKitTimetableWeeks.summary(term),
        from ? `Filled in by the ${from} addon. A change here makes it your own copy until that addon syncs again. A timetable you typed before is kept, and comes back if you remove the addon.` : '',
      ].filter(Boolean).join(' ');
      meta.classList.toggle('hidden', !meta.textContent);
    }
  }

  // ---- Saving ---------------------------------------------------------------------------------------------

  async function persist(list, message, { undo = null, termInfo = term } = {}) {
    const raw = toSchedule(list, termInfo);
    const res = await pkRoot.polykit?.schedule?.save(raw).catch((err) => ({ success: false, message: err?.message }));
    if (!res?.success) {
      toast(res?.message || 'Could not save the timetable');
      return false;
    }
    applySaved(res.data?.courses?.length ? res.data : null);
    if (message) toast(message, undo ? { actionLabel: 'Undo', onAction: undo } : null);
    return true;
  }

  function applySaved(data) {
    const st = appCtx?.state;
    if (st) {
      st.classSchedule = data;
      st.classScheduleSource = data ? 'manual' : '';
      st.scheduleLinked = Boolean(data?.courses?.length);
    }
    rows = toRows(data);
    term = termOf(data);
    draw();
    for (const name of ['renderDashboard', 'pushTopbarSummary', 'renderCalendarView']) {
      try {
        appCtx?.api?.[name]?.();
      } catch {
        /* that view redraws on its own next time */
      }
    }
  }

  async function removeClass(index) {
    const before = clone(rows);
    const termInfo = term;
    const gone = rows[index];
    const next = rows.filter((_, i) => i !== index);
    await persist(next, `Removed ${gone?.title || gone?.code || 'the class'}`, {
      undo: () => persist(before, 'Class put back', { termInfo }),
    });
  }

  // ---- The add / edit dialog ------------------------------------------------------------------------------

  function buildDialog() {
    const backdrop = el('div', { class: 'sheet-backdrop hidden', id: 'timetable-class-sheet' });
    const sheet = el('div', { class: 'sheet pk-tt-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tt-sheet-title' });
    sheet.innerHTML = `
      <div class="pk-tt-sheet-head">
        <h2 id="tt-sheet-title">Add Class</h2>
        <button type="button" class="btn btn-ghost btn-sm" data-tt="close" aria-label="Close">✕</button>
      </div>
      <div class="pk-tt-fields">
        <label><span class="field-label">Code</span><input type="text" class="input" data-tt="code" maxlength="24" placeholder="CS 2110" /></label>
        <label><span class="field-label">Class name</span><input type="text" class="input" data-tt="title" maxlength="120" placeholder="Data Structures" /></label>
      </div>
      <div class="field-label pk-tt-when-label">When it meets</div>
      <div class="pk-tt-meetings" data-tt="meetings"></div>
      <label class="pk-tt-instructor" data-tt="instructor-field"><span class="field-label">Instructor</span><input type="text" class="input" data-tt="instructor" maxlength="80" placeholder="Dr. Rivera" /></label>
      <div class="pk-quiet-row">
        <button type="button" class="pk-quiet-link" data-tt="add-time">+ Another time</button>
        <button type="button" class="pk-quiet-link" data-tt="add-instructor">+ Instructor</button>
      </div>
      <div class="pk-tt-error hidden" data-tt="error" role="alert"></div>
      <div class="pk-tt-sheet-foot">
        <button type="button" class="btn btn-ghost btn-sm pk-tt-delete hidden" data-tt="delete">Remove Class</button>
        <span class="pk-tt-spacer"></span>
        <button type="button" class="btn btn-sm" data-tt="cancel">Cancel</button>
        <button type="button" class="btn btn-primary btn-sm" data-tt="save">Save</button>
      </div>`;
    backdrop.append(sheet);
    doc().body.append(backdrop);
    const q = (name) => sheet.querySelector(`[data-tt="${name}"]`);
    const d = { backdrop, sheet, q, index: -1, draft: null };
    q('close').addEventListener('click', closeDialog);
    q('cancel').addEventListener('click', closeDialog);
    q('save').addEventListener('click', saveDialog);
    q('add-time').addEventListener('click', () => {
      d.draft.meetings.push(blankMeeting());
      drawMeetings();
      d.q('meetings').lastElementChild?.querySelector('.pk-tt-day')?.focus();
    });
    q('add-instructor').addEventListener('click', () => {
      showInstructor(true);
      q('instructor').focus();
    });
    q('delete').addEventListener('click', async () => {
      const index = dialogRow();
      closeDialog();
      if (index >= 0) await removeClass(index);
    });
    for (const key of ['code', 'title', 'instructor']) q(key).addEventListener('input', (e) => (d.draft[key] = e.target.value));
    backdrop.addEventListener('mousedown', (e) => {
      if (e.target === backdrop) closeDialog();
    });
    sheet.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeDialog();
      } else if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.type !== 'time') {
        e.preventDefault();
        saveDialog();
      }
    });
    return d;
  }

  function meetingRow(meeting, mi) {
    const order = days();
    const picker = el('div', { class: 'pk-tt-days', role: 'group', 'aria-label': 'Days' });
    for (const code of order) {
      const on = meeting.days.includes(code);
      const b = el('button', { type: 'button', class: `pk-tt-day${on ? ' is-on' : ''}`, 'aria-pressed': on ? 'true' : 'false', title: LONG_DAY[code], text: CS().DAY_LABELS[code].slice(0, 2) });
      b.addEventListener('click', () => {
        meeting.days = meeting.days.includes(code) ? meeting.days.filter((x) => x !== code) : meeting.days.concat(code);
        b.classList.toggle('is-on');
        b.setAttribute('aria-pressed', b.classList.contains('is-on') ? 'true' : 'false');
      });
      picker.append(b);
    }
    const start = el('input', { type: 'time', class: 'input pk-tt-time', value: meeting.start, 'aria-label': 'Starts' });
    start.addEventListener('input', () => (meeting.start = start.value));
    const end = el('input', { type: 'time', class: 'input pk-tt-time', value: meeting.end, 'aria-label': 'Ends' });
    end.addEventListener('input', () => (meeting.end = end.value));
    const room = el('input', { type: 'text', class: 'input pk-tt-room', value: meeting.room, placeholder: 'Room', maxlength: 60, 'aria-label': 'Room' });
    room.addEventListener('input', () => (meeting.room = room.value));
    const times = el('div', { class: 'pk-tt-times' }, [start, el('span', { class: 'pk-tt-dash', text: '–' }), end, room]);
    const row = el('div', { class: 'pk-tt-meeting' }, [picker, times, term.weeks ? weekPicker(meeting) : null]);
    if (dialog.draft.meetings.length > 1) {
      const del = el('button', { type: 'button', class: 'btn btn-ghost btn-xs pk-tt-remove', text: '✕', title: 'Remove this time', 'aria-label': 'Remove this time' });
      del.addEventListener('click', () => {
        dialog.draft.meetings.splice(mi, 1);
        drawMeetings();
      });
      times.append(del);
    }
    return row;
  }

  /** Which of the repeating weeks a class time is in. All of them is the same as none chosen: every week. */
  function weekPicker(meeting) {
    const { count, names } = term.weeks;
    const all = names.map((_, i) => i + 1);
    const box = el('div', { class: 'pk-tt-weeks', role: 'group', 'aria-label': 'Weeks' }, el('span', { class: 'pk-tt-weeks-label', text: 'In weeks' }));
    for (const n of all) {
      const on = (meeting.weeks || all).includes(n);
      const b = el('button', { type: 'button', class: `pk-tt-day${on ? ' is-on' : ''}`, 'aria-pressed': on ? 'true' : 'false', text: names[n - 1] });
      b.addEventListener('click', () => {
        const now = meeting.weeks || all;
        const next = now.includes(n) ? now.filter((x) => x !== n) : [...now, n].sort();
        if (next.length === count) delete meeting.weeks;
        else meeting.weeks = next;
        b.classList.toggle('is-on', next.includes(n));
        b.setAttribute('aria-pressed', next.includes(n) ? 'true' : 'false');
      });
      box.append(b);
    }
    return box;
  }

  function drawMeetings() {
    dialog.q('meetings').replaceChildren(...dialog.draft.meetings.map(meetingRow));
  }

  function showInstructor(on) {
    dialog.q('instructor-field').classList.toggle('hidden', !on);
    dialog.q('add-instructor').classList.toggle('hidden', on);
  }

  /** Where the class in the dialog is now, or -1. The list can change under the dialog when an addon brings in another. */
  function dialogRow() {
    const { id } = dialog.draft;
    return id ? rows.findIndex((r) => r.id === id) : dialog.index;
  }

  function openDialog(index) {
    if (!CS()) return;
    dialog ||= buildDialog();
    const editing = index >= 0 && rows[index];
    dialog.index = editing ? index : -1;
    dialog.draft = editing ? clone(rows[index]) : blankClass();
    if (!dialog.draft.meetings.length) dialog.draft.meetings.push(blankMeeting());
    dialog.q('code').value = dialog.draft.code;
    dialog.q('title').value = dialog.draft.title;
    dialog.q('instructor').value = dialog.draft.instructor;
    showInstructor(Boolean(dialog.draft.instructor));
    dialog.sheet.querySelector('#tt-sheet-title').textContent = editing ? 'Edit Class' : 'Add Class';
    dialog.q('delete').classList.toggle('hidden', !editing);
    showError('');
    drawMeetings();
    dialog.backdrop.classList.remove('hidden');
    (editing ? dialog.q('title') : dialog.q('code')).focus();
  }

  function closeDialog() {
    dialog?.backdrop.classList.add('hidden');
  }

  function showError(text) {
    const box = dialog.q('error');
    box.textContent = text;
    box.classList.toggle('hidden', !text);
  }

  /** What is wrong with the class in the dialog, in words, or '' when it can be saved. */
  function problem(draft) {
    if (!String(draft.code || draft.title || '').trim()) return 'Give the class a code or a name.';
    for (const [i, m] of draft.meetings.entries()) {
      const which = draft.meetings.length > 1 ? `Time ${i + 1}` : 'The time';
      if (!m.days.length) return `${which} needs at least one day.`;
      if (m.weeks && !m.weeks.length) return `${which} needs at least one week.`;
      if (!m.start || !m.end) return `${which} needs a start and an end.`;
      if (m.end <= m.start) return `${which} ends before it starts.`;
    }
    return '';
  }

  async function saveDialog() {
    const draft = dialog.draft;
    draft.meetings = draft.meetings.filter((m) => m.days.length || m.start || m.end || m.room.trim());
    if (!draft.meetings.length) draft.meetings.push(blankMeeting());
    const why = problem(draft);
    if (why) {
      drawMeetings();
      return showError(why);
    }
    const next = clone(rows);
    const label = draft.title || draft.code;
    const at = dialogRow();
    if (at >= 0) next[at] = draft;
    else next.push(draft);
    const ok = await persist(next, dialog.index >= 0 ? `Saved ${label}` : `Added ${label}`);
    if (ok) closeDialog();
  }

  // ---- Weekend and week start -----------------------------------------------------------------------------

  function wire() {
    if (wired) return;
    wired = true;
    ensurePopup();
    // With no classes yet there is nothing to look at: the first class opens straight away.
    $('btn-set-timetable-open')?.addEventListener('click', () => pkRoot.PolyKitSettingsTimetable.openClass());
    $('btn-set-timetable-add')?.addEventListener('click', () => openDialog(-1));
    $('btn-set-timetable-clear')?.addEventListener('click', async () => {
      const sure = pkRoot.PolyKitSheet?.confirm
        ? await pkRoot.PolyKitSheet.confirm({
            title: 'Remove every class?',
            text: 'Your whole timetable is cleared. You can put it back with Undo straight after.',
            confirmLabel: 'Clear All',
            danger: true,
          })
        : pkRoot.confirm?.('Remove every class from your timetable?');
      if (!sure) return;
      const before = clone(rows);
      const termInfo = term;
      await persist([], 'Timetable cleared', { undo: () => persist(before, 'Timetable put back', { termInfo }) });
    });
    $('btn-set-timetable-more')?.addEventListener('click', () => {
      const before = { list: clone(rows), termInfo: term };
      pkRoot.PolyKitTimetableWeeks.open(term, (termInfo) => persist(rows, 'Saved', { termInfo, undo: () => persist(before.list, 'Put back as it was', before) }));
    });
    $('set-timetable-weekend')?.addEventListener('change', (e) => {
      CS()?.setWeekend(String(e.target.value || '').split(','));
      try {
        appCtx?.api?.renderDashboard?.();
      } catch {
        /* ignore */
      }
      toast('Weekend saved');
    });
    $('set-week-start')?.addEventListener('change', (e) => {
      const day = CS()?.setWeekStart(e.target.value);
      // The repeating weeks start on that day too. An addon's timetable stays the addon's.
      if (term.weeks && !sourceLabel(appCtx?.state?.classScheduleSource)) persist(rows, '', { termInfo: pkRoot.PolyKitTimetableWeeks.movedToWeekStart(term) });
      for (const name of ['renderDashboard', 'renderCalendarView']) {
        try {
          appCtx?.api?.[name]?.();
        } catch {
          /* ignore */
        }
      }
      showWeekStart();
      draw();
      toast(`Weeks now start on ${LONG_DAY[day] || 'Sunday'}`);
    });
  }

  /** The weekend pick, with "Automatic" naming the days it lands on (the region default). */
  function showWeekend() {
    const sel = $('set-timetable-weekend');
    if (!sel || !CS()?.getWeekendChoice) return;
    // Named Monday-first, so a Saturday–Sunday weekend reads in that order.
    const label = (days) => CS().orderedDays('MON').filter((d) => days.includes(d)).map((d) => LONG_DAY[d]).join(' & ');
    const auto = sel.querySelector('option[value=""]');
    if (auto) auto.textContent = `Automatic (${label(CS().automaticWeekend())})`;
    const pick = CS().getWeekendChoice();
    const key = pick.join(',');
    // Option values may list the days in any order; match them as sets.
    let opt = key ? [...sel.options].find((o) => o.value && CS().normalizeDays(o.value).join(',') === key) : null;
    if (key && !opt) {
      opt = el('option', { value: key, text: label(pick) });
      sel.append(opt);
    }
    sel.value = opt ? opt.value : '';
  }

  /** The pick, with "Automatic" naming the day it lands on (the region default). */
  function showWeekStart() {
    const sel = $('set-week-start');
    if (!sel || !CS()?.getWeekStart) return;
    const auto = sel.querySelector('option[value=""]');
    if (auto) auto.textContent = `Automatic (${LONG_DAY[CS().automaticWeekStart()] || 'Sunday'})`;
    sel.value = CS().getWeekStartChoice();
  }

  /** Takes the saved timetable into the editor. */
  function load() {
    rows = toRows(appCtx?.state?.classSchedule);
    term = termOf(appCtx?.state?.classSchedule);
  }

  function render() {
    wire();
    load();
    showWeekend();
    showWeekStart();
    draw();
  }

  pkRoot.PolyKitSettingsTimetable = {
    /** The timetable changed outside this window: the card and an open list show it. A class being typed in stays. */
    refresh() {
      load();
      draw();
    },
    attach(ctx) {
      appCtx = ctx;
      // Today's ••• menu opens the list right where you are, without a trip to Settings.
      $('btn-dash-edit-timetable')?.addEventListener('click', (e) => {
        e.currentTarget.closest('details')?.removeAttribute('open');
        load();
        wire();
        draw();
        popup?.open();
      });
    },
    render,
    /** Opens the timetable popup, and the add dialog on top of it when there are no classes yet. */
    openClass(index = -1) {
      load();
      wire();
      draw();
      popup?.open();
      if (index >= 0 || !rows.length) openDialog(index);
    },
    _toRows: toRows,
    _problem: problem,
    _whenText: whenText,
  };
})(typeof window !== 'undefined' ? window : globalThis);
