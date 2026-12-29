PolyKitAddons.register('makerspace', async (api) => {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const FROM = 9; const TO = 21;
  let who = { on: false, signedIn: false }; let mine = []; let things = []; let day = new Date(); day.setHours(0, 0, 0, 0);
  const time = (d) => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const page = api.views.add({
    id: 'makerspace', title: 'Makerspace',
    icon: '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M2 13.5V6l3.5 2.5V6L9 8.5V3h5v10.5z"/></svg>',
    html: `<div class="makerspace">
      <form class="card makerspace-in hidden"><div class="section-heading"><span>Sign in to your makerspace</span></div>
        <input class="input" name="url" placeholder="Address of its booking page" /><input class="input" name="card" placeholder="Member card number" inputmode="numeric" /><input class="input" name="pin" type="password" placeholder="PIN" />
        <button class="btn btn-primary">Sign in</button></form>
      <div class="card makerspace-day hidden"><div class="section-heading"><span data-role="day"></span><span class="row-flex"><button class="btn btn-ghost btn-sm" data-step="-1" aria-label="Day before">‹</button><button class="btn btn-ghost btn-sm" data-step="0">Today</button><button class="btn btn-ghost btn-sm" data-step="1" aria-label="Day after">›</button></span></div>
        <div class="makerspace-grid" data-role="grid"></div><p class="makerspace-hint">Drag over the hours you want. Click your own booking to cancel it.</p></div>
    </div>`,
    onShow: () => draw(),
  });
  const grid = page.querySelector('[data-role=grid]');

  async function draw() {
    page.querySelector('.makerspace-in').classList.toggle('hidden', who.signedIn);
    page.querySelector('.makerspace-day').classList.toggle('hidden', !who.signedIn);
    if (!who.signedIn) return;
    page.querySelector('[data-role=day]').textContent = day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const end = new Date(day); end.setDate(end.getDate() + 1);
    if (!things.length) { const t = await api.invoke('things'); if (Array.isArray(t)) things = t; }
    const list = await api.invoke('bookings', { from: day.toISOString(), to: end.toISOString() });
    if (!Array.isArray(list)) { grid.innerHTML = `<p>${esc(list.message)}</p>`; return; }
    const hours = Array.from({ length: TO - FROM }, (_, i) => FROM + i);
    const at = (h) => { const d = new Date(day); d.setHours(h); return d; };
    grid.innerHTML = `<div class="makerspace-row is-head"><span></span>${hours.map((h) => `<b>${time(at(h))}</b>`).join('')}</div>${things.map((t) => `<div class="makerspace-row"><span>${esc(t.name)}<small>${esc(t.room)}</small></span>${hours.map((h) => { const b = list.find((x) => x.thing === t.id && new Date(x.start) <= at(h) && new Date(x.end) > at(h)); return b ? `<i class="${b.mine ? 'is-mine' : 'is-taken'}" ${b.mine ? `data-cancel="${b.id}" role="button" tabindex="0"` : ''} title="${esc(b.mine ? 'You' : b.name)}"></i>` : `<i data-thing="${t.id}" data-hour="${h}"></i>`; }).join('')}</div>`).join('')}`;
  }
  let drag = null;
  const mark = () => grid.querySelectorAll('[data-thing]').forEach((c) => c.classList.toggle('is-picked', !!drag && c.dataset.thing === drag.thing && +c.dataset.hour >= Math.min(drag.a, drag.b) && +c.dataset.hour <= Math.max(drag.a, drag.b)));
  grid.addEventListener('pointerdown', (e) => { const c = e.target.closest('[data-thing]'); if (c) { drag = { thing: c.dataset.thing, a: +c.dataset.hour, b: +c.dataset.hour }; mark(); e.preventDefault(); } });
  grid.addEventListener('pointerover', (e) => { const c = e.target.closest('[data-thing]'); if (drag && c?.dataset.thing === drag.thing) { drag.b = +c.dataset.hour; mark(); } });
  window.addEventListener('pointerup', async () => {
    if (!drag) return; const d = drag; drag = null;
    const start = new Date(day); start.setHours(Math.min(d.a, d.b)); const end = new Date(day); end.setHours(Math.max(d.a, d.b) + 1);
    const name = things.find((t) => t.id === d.thing).name;
    if (await api.ui.confirm({ title: `Book the ${name}?`, text: `${time(start)} to ${time(end)}`, confirmLabel: 'Book' })) { const r = await api.invoke('book', { thing: d.thing, start: start.toISOString(), end: end.toISOString() }); api.toast(r.success ? 'Booked.' : r.message); }
    draw();
  });
  grid.addEventListener('click', async (e) => { const c = e.target.closest('[data-cancel]'); if (c && await api.ui.confirm({ title: 'Cancel this booking?', confirmLabel: 'Cancel booking', cancelLabel: 'Keep it', danger: true })) { const r = await api.invoke('cancel', c.dataset.cancel); if (!r.success) api.toast(r.message); draw(); } });
  page.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => { const n = +b.dataset.step; if (n) day.setDate(day.getDate() + n); else { day = new Date(); day.setHours(0, 0, 0, 0); } draw(); }));
  page.querySelector('form').addEventListener('submit', async (e) => { e.preventDefault(); const v = (n) => e.target.querySelector(`[name=${n}]`).value; const r = await api.invoke('signIn', { url: v('url'), card: v('card'), pin: v('pin') }); if (!r.success) api.toast(r.message); });

  api.accounts.register({ id: 'makerspace', label: 'Makerspace', description: 'Books machines and benches.', isConnected: () => who.signedIn, statusLabel: () => (who.signedIn ? `Signed in as ${who.name}` : 'Not signed in'), openConnect: () => api.views.show('makerspace'), signOut: () => api.invoke('signOut') });
  api.status.add({ id: 'makerspace', label: (on) => (on ? 'Makerspace' : 'Makerspace offline'), isOnline: () => who.on, onClick: () => api.views.show('makerspace') });
  api.calendar.addLayer({ id: 'bookings', label: 'Makerspace', color: 'var(--course-c4)', items: () => mine.map((b) => ({ title: things.find((t) => t.id === b.thing)?.name || 'Booking', start: b.start, end: b.end, location: things.find((t) => t.id === b.thing)?.room, view: 'makerspace' })) });
  api.on('state', (s) => { who = s; api.status.refresh(); draw(); });
  api.on('mine', (m) => { mine = m; api.calendar.refresh(); });
  api.on('news', () => draw());
  const first = await api.invoke('state'); who = first; mine = first.mine || [];
  if (who.signedIn) api.invoke('things').then((t) => { if (Array.isArray(t)) { things = t; api.calendar.refresh(); } });
});
