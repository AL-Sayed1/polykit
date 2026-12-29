// PolyKit renderer feature: Tasks → choosing a day (and a time) in one small panel: type it ("fri 5pm", "12 jan"), press
// one of the usual days, or pick it in the month. Used for the due date, the day to do a task, reminders and Calendar.
(function attachPolyKitTaskDatePick(pkRoot) {
  'use strict';

  const Plan = pkRoot.PolyKitTaskPlan || require('../../../shared/taskPlan');
  const Due = pkRoot.PolyKitDueDate || require('../../../shared/dueDate');
  const { esc } = pkRoot.PolyKitEscape || require('../../../shared/escape');

  const toDate = (ymd) => new Date(`${ymd}T12:00:00`);
  const short = (ymd) => toDate(ymd).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });

  /** Today, tomorrow, the weekend and next week, each once and never a day twice: [[label, day]]. */
  function usualDays(now = new Date()) {
    const CS = pkRoot.PolyKitClassSchedule;
    const today = Plan.dayOf(now);
    const start = CS?.startOfWeek ? Plan.dayOf(CS.startOfWeek(now)) : Plan.addDays(today, -now.getDay());
    const saturday = Plan.addDays(today, (6 - now.getDay() + 7) % 7 || 7);
    const out = [['Today', today], ['Tomorrow', Plan.addDays(today, 1)], ['This Saturday', saturday], ['Next week', Plan.addDays(start, 7)]];
    const seen = new Set();
    return out.filter(([, day]) => !seen.has(day) && seen.add(day));
  }

  /**
   * open({ anchor, label, value, time, withTime, clearLabel, marks(day) → has something, onPick({ day, time }), onClose }).
   * day '' means cleared. Choosing a day closes the panel; changing only the time does not.
   */
  function open({ anchor, label, value = '', time = '', withTime = false, needTime = false, clearLabel = '', marks = null, onPick, onClose }) {
    const now = new Date();
    const today = Plan.dayOf(now);
    let chosen = Plan.day(value);
    let clock = time;
    let month = (chosen || today).slice(0, 7);
    let cursor = chosen || today;

    return pkRoot.PolyKitPopover.open({
      anchor,
      label,
      className: 'pk-date-pop',
      onClose,
      build(panel, { close, reposition }) {
        panel.innerHTML = `
          <input type="text" class="input" data-date-say data-focus placeholder="${withTime ? 'Type a day, like fri 5pm' : 'Type a day, like friday'}" aria-label="Type a day" autocomplete="off" spellcheck="false" />
          <div class="pk-date-said" aria-live="polite" hidden></div>
          <div class="pk-date-quick">${usualDays(now).map(([name, day]) => `<button type="button" data-date-day="${day}"><span>${name}</span><small>${esc(short(day))}</small></button>`).join('')}</div>
          <div class="pk-date-month"></div>
          ${withTime ? `<label class="pk-date-time"><span>Time</span><input type="time" class="input" data-date-time value="${esc(clock)}" /><button type="button" class="pk-quiet-link" data-date-notime ${clock && !needTime ? '' : 'hidden'}>No time</button></label>` : ''}
          ${clearLabel ? `<button type="button" class="pk-date-clear" data-date-clear>${esc(clearLabel)}</button>` : ''}`;
        const q = (sel) => panel.querySelector(sel);

        const pick = (day, at = clock) => {
          clock = at;
          close(true);
          onPick({ day, time: day ? clock : '' });
        };

        function drawMonth(focus = false) {
          const first = toDate(`${month}-01`);
          const CS = pkRoot.PolyKitClassSchedule;
          const from = CS?.startOfWeek ? Plan.dayOf(CS.startOfWeek(first)) : Plan.addDays(`${month}-01`, -first.getDay());
          const days = Array.from({ length: 42 }, (_, i) => Plan.addDays(from, i));
          const last = days.findLastIndex((d) => d.startsWith(month));
          const shown = days.slice(0, Math.ceil((last + 1) / 7) * 7);
          q('.pk-date-month').innerHTML = `
            <div class="pk-date-head">
              <b>${esc(first.toLocaleDateString([], { month: 'long', year: 'numeric' }))}</b>
              <button type="button" data-date-move="-1" aria-label="Previous month">${pkRoot.PolyKitIcons.svg('right', 15)}</button>
              <button type="button" data-date-move="1" aria-label="Next month">${pkRoot.PolyKitIcons.svg('right', 15)}</button>
            </div>
            <div class="pk-date-week" aria-hidden="true">${days.slice(0, 7).map((d) => `<span>${esc(toDate(d).toLocaleDateString([], { weekday: 'narrow' }))}</span>`).join('')}</div>
            <div class="pk-date-grid" role="grid" aria-label="${esc(label)}">${shown.map((d) => {
    const cls = [d.startsWith(month) ? '' : 'is-out', d === today ? 'is-today' : '', d === chosen ? 'is-on' : '', d < today ? 'is-past' : '', marks?.(d) ? 'has-mark' : ''].filter(Boolean).join(' ');
    return `<button type="button" class="${cls}" data-date-day="${d}" tabindex="${d === cursor ? 0 : -1}" aria-label="${esc(toDate(d).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }))}" ${d === chosen ? 'aria-pressed="true"' : ''}>${Number(d.slice(8))}</button>`;
  }).join('')}</div>`;
          if (focus) q(`.pk-date-grid [data-date-day="${cursor}"]`)?.focus();
        }

        const move = (by) => {
          const d = toDate(`${month}-01`);
          d.setMonth(d.getMonth() + by);
          month = Plan.dayOf(d).slice(0, 7);
          cursor = `${month}-01`;
          drawMonth();
          reposition();
        };

        const say = q('[data-date-say]');
        const read = () => {
          const said = pkRoot.PolyKitSpotlight.parseSpotlightTaskInput(say.value, { now: new Date() });
          const at = withTime ? said.dueTime : '';
          const day = said.dueDate || (at ? chosen || today : '');
          return day ? { day, time: at || clock } : null;
        };
        say.addEventListener('input', () => {
          const got = read();
          const note = q('.pk-date-said');
          note.hidden = !say.value.trim();
          note.classList.toggle('is-none', !got);
          note.textContent = got ? `${Due.label({ dueDate: got.day, dueTime: withTime ? got.time : '' })}  ↵` : 'Not a day I know';
          reposition();
        });
        panel.addEventListener('keydown', (e) => {
          if (e.target === say) {
            if (e.key === 'Enter') {
              e.preventDefault();
              const got = read();
              if (got) pick(got.day, got.time);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              q('.pk-date-quick button').focus();
            }
            return;
          }
          if (e.target.matches('[data-date-time]') && e.key === 'Enter') {
            e.preventDefault();
            pick(chosen || today, e.target.value);
            return;
          }
          const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
          const at = e.target.closest?.('.pk-date-grid [data-date-day]')?.dataset.dateDay;
          if (step && at) {
            e.preventDefault();
            cursor = Plan.addDays(at, step);
            month = cursor.slice(0, 7);
            drawMonth(true);
          } else if (step && e.target.closest?.('.pk-date-quick')) {
            e.preventDefault();
            const all = [...panel.querySelectorAll('.pk-date-quick button')];
            const next = all.indexOf(e.target.closest('button')) + Math.sign(step);
            (all[next] || (next < 0 ? say : q('.pk-date-grid [tabindex="0"]'))).focus();
          }
        });
        panel.addEventListener('click', (e) => {
          const btn = e.target.closest('button');
          if (!btn) return;
          if (btn.dataset.dateDay) pick(btn.dataset.dateDay);
          else if (btn.dataset.dateMove) move(Number(btn.dataset.dateMove));
          else if (btn.matches('[data-date-clear]')) pick('');
          else if (btn.matches('[data-date-notime]')) {
            clock = '';
            q('[data-date-time]').value = '';
            btn.hidden = true;
            if (chosen) onPick({ day: chosen, time: '' });
          }
        });
        q('[data-date-time]')?.addEventListener('change', (e) => {
          clock = e.target.value;
          q('[data-date-notime]').hidden = !clock || needTime;
          if (chosen && (clock || !needTime)) onPick({ day: chosen, time: clock });
        });
        drawMonth();
      },
    });
  }

  pkRoot.PolyKitTaskDatePick = { open, usualDays };
  if (typeof module !== 'undefined' && module.exports) module.exports = pkRoot.PolyKitTaskDatePick;
})(typeof window !== 'undefined' ? window : globalThis);
