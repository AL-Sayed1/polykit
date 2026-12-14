// PolyKit renderer feature: Settings → Class Timetable. The user types in the classes they take each week;
// Today, the Calendar layer, Kip, class alerts and the polykit_timetable AI tool all read what is saved here.
// An addon may fill the same timetable from a campus system; the editor then shows where it came from.
(function attachPolyKitSettingsTimetable(pkRoot) {
  'use strict';

  const CS = () => pkRoot.PolyKitClassSchedule;
  let appCtx = null;
  let rows = [];
  let wired = false;

  const doc = () => pkRoot.document;
  const $ = (id) => doc()?.getElementById(id);
  const toast = (msg) => appCtx?.toast?.(msg);
  const hhmm = (t) => (/^\d{4}$/.test(String(t || '')) ? `${String(t).slice(0, 2)}:${String(t).slice(2)}` : '');

  function el(tag, attrs = {}, children = []) {
    const node = doc().createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (v !== undefined && v !== null && v !== false) node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of [].concat(children)) if (c) node.appendChild(c);
    return node;
  }

  function blankMeeting() {
    return { days: [], start: '', end: '', room: '' };
  }

  function toRows(schedule) {
    return (schedule?.courses || []).map((c) => ({
      id: c.id || c.crn || '',
      code: [c.subject, c.courseNumber].filter(Boolean).join(' '),
      title: c.title || '',
      instructor: c.instructor || c.instructors?.[0]?.name || '',
      meetings: (c.meetings || []).map((m) => ({
        days: (m.days || []).slice(),
        start: hhmm(m.beginTime),
        end: hhmm(m.endTime),
        room: m.locationLabel || [m.building, m.room].filter(Boolean).join(' '),
      })),
    }));
  }

  function fromRows() {
    return {
      term: appCtx?.state?.classSchedule?.term || '',
      termDescription: appCtx?.state?.classSchedule?.termDescription || '',
      courses: rows.map((r, i) => {
        const [subject = '', ...rest] = String(r.code || '').trim().split(/\s+/);
        return {
          id: r.id || `c${i + 1}`,
          subject: rest.length ? subject : '',
          courseNumber: rest.length ? rest.join(' ') : subject,
          title: r.title,
          instructor: r.instructor,
          meetings: r.meetings.map((m) => ({ days: m.days, beginTime: m.start, endTime: m.end, room: m.room, locationLabel: m.room })),
        };
      }),
    };
  }

  function meetingRow(course, meeting, ci, mi) {
    const wrap = el('div', { class: 'pk-tt-meeting' });
    const days = el('div', { class: 'pk-tt-days', role: 'group', 'aria-label': 'Days' });
    for (const code of CS().DAY_CODES) {
      const on = meeting.days.includes(code);
      const b = el('button', { type: 'button', class: `btn btn-xs pk-tt-day${on ? ' is-on' : ''}`, 'aria-pressed': on ? 'true' : 'false', text: CS().DAY_LABELS[code] });
      b.addEventListener('click', () => {
        meeting.days = meeting.days.includes(code) ? meeting.days.filter((d) => d !== code) : meeting.days.concat(code);
        draw();
      });
      days.appendChild(b);
    }
    const start = el('input', { type: 'time', class: 'input pk-tt-time', value: meeting.start, 'aria-label': 'Starts' });
    start.addEventListener('change', () => (meeting.start = start.value));
    const end = el('input', { type: 'time', class: 'input pk-tt-time', value: meeting.end, 'aria-label': 'Ends' });
    end.addEventListener('change', () => (meeting.end = end.value));
    const room = el('input', { type: 'text', class: 'input pk-tt-room', value: meeting.room, placeholder: 'Room', maxlength: 60 });
    room.addEventListener('input', () => (meeting.room = room.value));
    const del = el('button', { type: 'button', class: 'btn btn-ghost btn-xs', title: 'Remove this time', text: '×' });
    del.addEventListener('click', () => {
      course.meetings.splice(mi, 1);
      draw();
    });
    wrap.append(days, start, el('span', { class: 'pk-tt-dash', text: '–' }), end, room, del);
    return wrap;
  }

  function courseCard(course, ci) {
    const card = el('div', { class: 'pk-tt-course' });
    const head = el('div', { class: 'pk-tt-course-head' });
    const fields = [
      ['code', 'Code', 'e.g. CS 2110', 24],
      ['title', 'Class name', 'e.g. Data Structures', 120],
      ['instructor', 'Instructor', 'Optional', 80],
    ];
    for (const [key, label, ph, max] of fields) {
      const input = el('input', { type: 'text', class: `input pk-tt-${key}`, value: course[key], placeholder: ph, maxlength: max, 'aria-label': label });
      input.addEventListener('input', () => (course[key] = input.value));
      head.appendChild(input);
    }
    const del = el('button', { type: 'button', class: 'btn btn-ghost btn-xs', title: 'Remove this class', text: 'Remove' });
    del.addEventListener('click', () => {
      rows.splice(ci, 1);
      draw();
    });
    head.appendChild(del);
    card.appendChild(head);
    course.meetings.forEach((m, mi) => card.appendChild(meetingRow(course, m, ci, mi)));
    const add = el('button', { type: 'button', class: 'btn btn-ghost btn-xs', text: '+ Add Time' });
    add.addEventListener('click', () => {
      course.meetings.push(blankMeeting());
      draw();
    });
    card.appendChild(add);
    return card;
  }

  function sourceLabel(source) {
    if (!source || source === 'manual') return '';
    const addon = (pkRoot.PolyKitAddons?.list?.() || []).find((a) => a.id === source);
    return addon?.name || source;
  }

  function drawMeta() {
    const st = appCtx?.state || {};
    const count = (st.classSchedule?.courses || []).length;
    const from = sourceLabel(st.classScheduleSource);
    const badge = $('set-timetable-badge');
    if (badge) {
      badge.textContent = count ? `${count} class${count === 1 ? '' : 'es'}` : 'Not set up';
      badge.className = `pill ${count ? 'pill-submitted' : 'pill-neutral'}`;
    }
    const meta = $('set-timetable-meta');
    if (meta) {
      meta.textContent = from
        ? `Filled in by the ${from} addon. Saving here replaces it with your own copy until that addon syncs again.`
        : count
          ? 'Saved on this computer.'
          : 'No classes yet.';
    }
  }

  function draw() {
    const host = $('set-timetable-editor');
    if (!host || !CS()) return;
    host.replaceChildren();
    if (!rows.length) host.appendChild(el('div', { class: 'pk-tt-empty', text: 'No classes yet. Press + Add Class to start.' }));
    rows.forEach((r, i) => host.appendChild(courseCard(r, i)));
    drawMeta();
  }

  async function save() {
    const raw = fromRows();
    const bad = raw.courses.find((c) => !String(c.title || c.courseNumber || '').trim());
    if (bad) return toast('Give every class a name or a code');
    const res = await pkRoot.polykit?.schedule?.save(raw).catch((err) => ({ success: false, message: err?.message }));
    if (!res?.success) return toast(res?.message || 'Could not save the timetable');
    const dropped = raw.courses.reduce((n, c) => n + c.meetings.length, 0) - (res.data?.courses || []).reduce((n, c) => n + c.meetings.length, 0);
    applySaved(res.data || null);
    toast(dropped > 0 ? `Timetable saved. ${dropped} time${dropped === 1 ? '' : 's'} without days or a valid start and end were left out.` : 'Timetable saved');
  }

  function applySaved(data) {
    const st = appCtx?.state;
    if (st) {
      st.classSchedule = data;
      st.classScheduleSource = data ? 'manual' : '';
      st.scheduleLinked = Boolean(data?.courses?.length) || Boolean(st.campusLinked);
    }
    rows = toRows(data);
    draw();
    try {
      appCtx?.api?.renderDashboard?.();
      appCtx?.api?.pushTopbarSummary?.();
    } catch {
      /* Today redraws on its own next time */
    }
  }

  function wire() {
    if (wired) return;
    wired = true;
    $('btn-set-timetable-add')?.addEventListener('click', () => {
      rows.push({ id: '', code: '', title: '', instructor: '', meetings: [blankMeeting()] });
      draw();
      const cards = $('set-timetable-editor')?.querySelectorAll('.pk-tt-course');
      cards?.[cards.length - 1]?.querySelector('input')?.focus();
    });
    $('btn-set-timetable-save')?.addEventListener('click', save);
    $('btn-set-timetable-clear')?.addEventListener('click', async () => {
      if (!pkRoot.confirm?.('Clear your whole class timetable?')) return;
      const res = await pkRoot.polykit?.schedule?.save({ courses: [] }).catch(() => null);
      if (!res?.success) return toast('Could not clear the timetable');
      applySaved(null);
      toast('Timetable cleared');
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
      for (const name of ['renderDashboard', 'renderCalendarView']) {
        try {
          appCtx?.api?.[name]?.();
        } catch {
          /* ignore */
        }
      }
      showWeekStart();
      toast(`Weeks now start on ${LONG_DAY[day] || 'Sunday'}`);
    });
  }

  const LONG_DAY = { SUN: 'Sunday', MON: 'Monday', SAT: 'Saturday' };

  /** The pick, with "Automatic" naming the day it lands on (the campus or region default). */
  function showWeekStart() {
    const sel = $('set-week-start');
    if (!sel || !CS()?.getWeekStart) return;
    const auto = sel.querySelector('option[value=""]');
    const choice = CS().getWeekStartChoice();
    if (auto) auto.textContent = `Automatic (${LONG_DAY[CS().automaticWeekStart()] || 'Sunday'})`;
    sel.value = choice;
  }

  function render() {
    wire();
    rows = toRows(appCtx?.state?.classSchedule);
    const sel = $('set-timetable-weekend');
    if (sel && CS()) {
      const cur = CS().getWeekend().join(',');
      if (![...sel.options].some((o) => o.value === cur)) sel.appendChild(el('option', { value: cur, text: cur.split(',').map((d) => CS().DAY_LABELS[d]).join(' & ') }));
      sel.value = cur;
    }
    showWeekStart();
    draw();
  }

  pkRoot.PolyKitSettingsTimetable = {
    attach(ctx) {
      appCtx = ctx;
    },
    render,
    _toRows: toRows,
  };
})(typeof window !== 'undefined' ? window : globalThis);
