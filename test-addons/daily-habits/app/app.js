PolyKitAddons.register('daily-habits', async (api) => {
  const COLORS = ['c0', 'c1', 'c2', 'c3', 'c4', 'c5'];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => String(n).padStart(2, '0');
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const plus = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const isFor = (h, d) => !h.days?.length || h.days.includes(d.getDay());
  const icon = '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="12" height="12" rx="3"/><path d="m5 8.2 2.1 2L11 6"/></svg>';
  let data = { habits: [], done: {} };
  let weekOffset = 0;

  const page = api.views.add({
    id: 'daily-habits', title: 'Daily Habits', navLabel: 'Habits', icon, badgeId: 'daily-habits-badge',
    spotlight: [{ label: 'Habits' }, { label: 'New habit', run: () => page.querySelector('[name=name]').focus() }],
    html: `<div class="daily-habits">
      <div class="card">
        <div class="section-heading"><span data-role="range"></span>
          <span class="row-flex"><button class="btn btn-ghost btn-sm" data-week="-1" aria-label="Week before">‹</button>
          <button class="btn btn-ghost btn-sm" data-week="0">This week</button>
          <button class="btn btn-ghost btn-sm" data-week="1" aria-label="Week after">›</button></span></div>
        <div data-role="grid"></div>
      </div>
      <form class="card daily-habits-new">
        <div class="section-heading"><span>New habit</span></div>
        <div class="wrap-flex">
          <input class="input" name="name" placeholder="Drink water, stretch, read ten pages…" maxlength="60" aria-label="Name" />
          <input class="input" name="at" type="time" aria-label="Remind me at" />
          <button class="btn btn-primary btn-sm">Add</button>
        </div>
        <div class="wrap-flex daily-habits-days" data-role="days"></div>
      </form>
    </div>`,
    onShow: () => draw(),
  });

  // Which day does this person's week start on? Not in the api, so ask the computer.
  const weekStart = () => { try { return new Intl.Locale(navigator.language).getWeekInfo().firstDay % 7; } catch { return 1; } };
  const dayName = (d, style = 'short') => d.toLocaleDateString(undefined, { weekday: style });
  const startOfWeek = () => { const t = new Date(); t.setHours(0, 0, 0, 0); return plus(t, -((t.getDay() - weekStart() + 7) % 7) + weekOffset * 7); };

  function draw() {
    const from = startOfWeek();
    const days = Array.from({ length: 7 }, (_, i) => plus(from, i));
    const today = key(new Date());
    page.querySelector('[data-role=range]').textContent = `${from.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })} to ${days[6].toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`;
    page.querySelector('[data-role=grid]').innerHTML = data.habits.length ? `<table class="daily-habits-grid"><thead><tr><th></th>${days.map((d) => `<th class="${key(d) === today ? 'is-today' : ''}">${esc(dayName(d))}<b>${d.getDate()}</b></th>`).join('')}<th>Streak</th><th></th></tr></thead><tbody>
      ${data.habits.map((h) => `<tr style="--c: var(--course-${h.color}); --cb: var(--course-${h.color}-bg)"><th scope="row">${esc(h.name)}${h.at ? `<small>${esc(h.at)}</small>` : ''}</th>
        ${days.map((d) => { const k = key(d); const on = data.done[k]?.includes(h.id); return `<td>${isFor(h, d) ? `<button class="daily-habits-dot ${on ? 'is-on' : ''}" data-id="${h.id}" data-day="${k}" aria-pressed="${!!on}" aria-label="${esc(h.name)}, ${esc(dayName(d, 'long'))}" ${k > today ? 'disabled' : ''}></button>` : ''}</td>`; }).join('')}
        <td class="daily-habits-streak">${h.streak || ''}</td><td><button class="btn btn-ghost btn-xs" data-remove="${h.id}" aria-label="Remove ${esc(h.name)}">✕</button></td></tr>`).join('')}</tbody></table>`
      : '<p class="daily-habits-empty">Nothing yet. Start with one small thing you want to do most days.</p>';
    const left = data.habits.filter((h) => isFor(h, new Date()) && !data.done[today]?.includes(h.id)).length;
    const badge = document.getElementById('daily-habits-badge');
    if (badge) { badge.textContent = String(left); badge.classList.toggle('hidden', !left); }
  }
  page.querySelector('[data-role=days]').innerHTML = Array.from({ length: 7 }, (_, i) => { const n = (weekStart() + i) % 7; const d = plus(new Date(2026, 0, 4), n); return `<label class="pill"><input type="checkbox" name="day" value="${n}" checked /> ${esc(dayName(d))}</label>`; }).join('');

  page.addEventListener('click', async (e) => {
    const dot = e.target.closest('.daily-habits-dot');
    const week = e.target.closest('[data-week]');
    const gone = e.target.closest('[data-remove]');
    if (dot) await api.invoke('tick', { id: dot.dataset.id, day: dot.dataset.day });
    if (week) { weekOffset = week.dataset.week === '0' ? 0 : weekOffset + Number(week.dataset.week); draw(); }
    if (gone && await api.ui.confirm({ title: 'Remove this habit?', text: 'Its history goes too.', confirmLabel: 'Remove', danger: true })) await api.invoke('remove', gone.dataset.remove);
  });
  page.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const days = [...f.querySelectorAll('[name=day]:checked')].map((x) => Number(x.value));
    const res = await api.invoke('add', { name: f.querySelector("[name=name]").value, at: f.querySelector("[name=at]").value, days: days.length === 7 ? [] : days, color: COLORS[data.habits.length % COLORS.length] });
    if (!res.success) return api.toast(res.message);
    f.querySelector("[name=name]").value = '';
  });

  const cards = new Set();
  const drawCard = (root) => {
    const now = new Date(); const today = key(now);
    const list = data.habits.filter((h) => isFor(h, now));
    root.querySelector('[data-role=list]').innerHTML = list.map((h) => `<button class="daily-habits-line ${data.done[today]?.includes(h.id) ? 'is-on' : ''}" style="--c: var(--course-${h.color}); --cb: var(--course-${h.color}-bg)" data-id="${h.id}" data-day="${today}" aria-pressed="${!!data.done[today]?.includes(h.id)}"><i></i><span>${esc(h.name)}</span><b>${h.streak || ''}</b></button>`).join('') || '<p class="daily-habits-empty">Add your first habit on the Habits page.</p>';
  };
  api.widgets.register({
    id: 'daily-habits-today', title: 'Habits', description: 'Tick today off.', category: 'overview',
    preview: [[8, 10, 10, 10, 1], [24, 12, 50, 6, 0], [8, 28, 10, 10, 0], [24, 30, 40, 6, 0]],
    defaultSize: { w: 4, h: 6 }, minSize: { w: 3, h: 4 },
    html: '<div class="card daily-habits-card"><div class="section-heading"><span>Habits</span></div><div data-role="list"></div></div>',
    mount(root, w) {
      cards.add(root); drawCard(root);
      root.addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) api.invoke('tick', { id: b.dataset.id, day: b.dataset.day }); }, { signal: w.signal });
    },
    unmount(w) { cards.delete(w.root); },
    update(_d, w) { drawCard(w.root); },
  }, { autoAdd: true });

  api.calendar.addLayer({
    id: 'habits', label: 'Habits', color: 'var(--course-c3)',
    items(start, end) {
      const out = [];
      for (let d = new Date(start); d < end; d = plus(d, 1)) {
        const done = data.done[key(d)]?.length;
        if (done) out.push({ title: `${done} of ${data.habits.filter((h) => isFor(h, d)).length} habits`, start: key(d), allDay: true, view: 'daily-habits', completed: true });
      }
      return out;
    },
  });

  api.shortcuts.on('add', () => page.querySelector('[name=name]').focus());
  const take = (next) => { data = next; draw(); cards.forEach(drawCard); api.calendar.refresh(); };
  api.on('open', () => api.views.show('daily-habits'));
  api.on('changed', take);
  take(await api.invoke('get'));
});
