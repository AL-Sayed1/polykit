// Today widget: month calendar. Events come from the Calendar feature, including its layer toggles.
(function attachPolyKitCalendarFullWidget(root) {
  'use strict';
  const TODAY_WIDGETS = root.PolyKitTodayWidgets?.getRegistry('today');
  if (!TODAY_WIDGETS) return;

  const cursors = new Map(); // instance id -> first day of the shown month
  const MAX_PER_DAY = 3;
  const weekOrder = () => globalThis.PolyKitClassSchedule?.orderedDays?.() || ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

  function render(w) {
    const calendar = w.features.calendar;
    const cursor = cursors.get(w.instanceId);
    if (!calendar || !cursor) return;
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const start = globalThis.PolyKitClassSchedule?.startOfWeek?.(first) || new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay());
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 41);
    const byDate = new Map();
    for (const item of calendar.collectCalendarItemsForRange(start, end)) {
      if (!byDate.has(item.dateKey)) byDate.set(item.dateKey, []);
      byDate.get(item.dateKey).push(item);
    }
    const todayKey = calendar.toLocalDateKey(new Date());
    const cells = [];
    for (let i = 0; i < 42; i += 1) {
      const day = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
      const key = calendar.toLocalDateKey(day);
      const items = byDate.get(key) || [];
      const label = `${day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}, ${items.length} event${items.length === 1 ? '' : 's'}`;
      const cls = ['pk-cal-day', day.getMonth() !== cursor.getMonth() ? 'is-outside' : '', key === todayKey ? 'is-today' : ''].filter(Boolean).join(' ');
      cells.push(`<button type="button" class="${cls}" data-cal-day="${key}" aria-label="${w.esc(label)}">`
        + `<span class="pk-cal-num">${day.getDate()}</span>`
        + items.slice(0, MAX_PER_DAY).map((it) => `<span class="pk-cal-event is-${w.esc(it.type)}${it.completed ? ' is-done' : ''}" title="${w.esc(it.title)}">${w.esc(it.title)}</span>`).join('')
        + (items.length > MAX_PER_DAY ? `<span class="pk-cal-more">+${items.length - MAX_PER_DAY}</span>` : '')
        + '</button>');
    }
    const heads = weekOrder().map((d) => `<span>${d.charAt(0)}${d.slice(1).toLowerCase()}</span>`).join('');
    const weekdays = w.root.querySelector('.pk-cal-weekdays');
    if (weekdays && weekdays.innerHTML !== heads) weekdays.innerHTML = heads;
    w.root.querySelector('.pk-cal-month').textContent = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const body = w.root.querySelector('.pk-cal-body');
    const html = cells.join('');
    if (body.dataset.html !== html) {
      body.dataset.html = html;
      body.innerHTML = html;
    }
  }

  TODAY_WIDGETS.registerWidget({
    id: 'calendar-full',
    title: 'Month calendar',
    description: 'Tasks, classes, deadlines and calendar feeds for the whole month.',
    order: 130,
    multiple: true,
    single: true,
    defaultSize: { w: 12, h: 10 },
    minSize: { w: 4, h: 6 },
    create(doc) {
      const card = doc.createElement('div');
      card.className = 'card pk-cal';
      card.innerHTML = '<div class="section-heading"><span class="pk-cal-month"></span><div class="wrap-flex">'
        + '<button type="button" class="btn btn-ghost btn-xs" data-cal-step="-1" aria-label="Previous month">‹</button>'
        + '<button type="button" class="btn btn-ghost btn-xs" data-cal-step="0">Today</button>'
        + '<button type="button" class="btn btn-ghost btn-xs" data-cal-step="1" aria-label="Next month">›</button>'
        + '</div></div>'
        + '<div class="pk-cal-weekdays"></div>'
        + '<div class="pk-cal-body"></div>';
      return card;
    },
    mount(el, w) {
      const month = (offset) => {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth() + offset, 1);
      };
      cursors.set(w.instanceId, month(0));
      el.addEventListener('click', (e) => {
        const step = e.target.closest('[data-cal-step]');
        if (step) {
          const by = Number(step.dataset.calStep);
          const cur = cursors.get(w.instanceId);
          cursors.set(w.instanceId, by ? new Date(cur.getFullYear(), cur.getMonth() + by, 1) : month(0));
          render(w);
          return;
        }
        const day = e.target.closest('[data-cal-day]');
        if (!day) return;
        w.state.calSelectedDate = day.dataset.calDay;
        w.state.calCursorDate = new Date(`${day.dataset.calDay}T12:00:00`);
        w.features.shell.switchView('calendar');
        w.features.calendar.renderCalendarView();
      }, { signal: w.signal });
      globalThis.addEventListener?.('polykit:weekstart', () => render(w), { signal: w.signal });
      render(w);
    },
    update: (_data, w) => render(w),
    onShow: (w) => render(w),
    unmount: (w) => cursors.delete(w.instanceId),
  });
})(typeof window !== 'undefined' ? window : globalThis);
