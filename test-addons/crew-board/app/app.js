PolyKitAddons.register('crew-board', async (api) => {
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const LANES = { todo: 'To do', doing: 'Doing', stuck: 'Stuck', done: 'Done' };
  let state = { cards: [], people: [], me: '', folder: '' }; let boards = null; let only = '';
  const page = api.views.add({
    id: 'crew-board', title: 'Crew Board', layout: 'full',
    icon: '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5"><rect x="2" y="2.5" width="3.4" height="11" rx="1"/><rect x="6.3" y="2.5" width="3.4" height="7" rx="1"/><rect x="10.6" y="2.5" width="3.4" height="9" rx="1"/></svg>',
    html: `<div class="crew-board"><form class="card crew-board-setup hidden"><div class="section-heading"><span>Start a board with your group</span></div><p>Pick a folder that all of you can open, such as one in OneDrive or Google Drive.</p><div class="wrap-flex"><input class="input" name="name" placeholder="Your name, as the others know it" /><button class="btn btn-primary btn-sm">Choose the folder…</button></div></form>
      <div class="crew-board-top hidden"><div class="wrap-flex" data-role="people"></div><button class="btn btn-primary btn-sm" data-add>New card</button></div><div class="crew-board-lanes hidden" data-role="lanes"></div></div>`,
  });
  const lanes = page.querySelector('[data-role=lanes]');
  const hue = (n) => `var(--course-c${[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % 6})`;
  const face = (n) => `<i class="crew-board-face" style="background:${hue(n)}" title="${esc(n)}">${esc(n.slice(0, 1).toUpperCase())}</i>`;
  function draw() {
    const on = !!(state.me && state.folder);
    page.querySelector('.crew-board-setup').classList.toggle('hidden', on); page.querySelector('.crew-board-top').classList.toggle('hidden', !on); lanes.classList.toggle('hidden', !on);
    page.querySelector('[data-role=people]').innerHTML = state.people.map((p) => `<button class="pill crew-board-person ${only === p ? 'is-on' : ''}" data-person="${esc(p)}">${face(p)} ${esc(p)}</button>`).join('');
    lanes.innerHTML = Object.entries(LANES).map(([id, l]) => { const c = state.cards.filter((x) => x.lane === id && (!only || x.who === only)); return `<section data-lane="${id}"><h3>${l} <small>${c.length}</small></h3>${c.map((x) => `<article class="card" draggable="true" data-card="${x.id}"><b>${esc(x.title)}</b><div>${x.who ? face(x.who) : ''}<span>${x.due ? new Date(`${x.due}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''}</span>${x.board && boards ? `<button class="btn btn-ghost btn-xs" data-open="${esc(x.board)}">Whiteboard</button>` : ''}</div></article>`).join('')}</section>`; }).join('');
  }
  let held = null;
  lanes.addEventListener('dragstart', (e) => { held = e.target.closest('[data-card]')?.dataset.card; });
  lanes.addEventListener('dragover', (e) => { if (held) e.preventDefault(); });
  lanes.addEventListener('drop', (e) => { const l = e.target.closest('[data-lane]'); const c = state.cards.find((x) => x.id === held); held = null; if (l && c && c.lane !== l.dataset.lane) put({ ...c, lane: l.dataset.lane }); });
  const put = async (c) => { const r = await api.invoke('put', c); if (!r.success) api.toast(r.message); };

  function edit(c) {
    const d = c || { title: '', lane: 'todo', who: state.me, due: '' };
    const box = api.overlays.add(`<div class="crew-board-edit"><form class="card"><div class="section-heading"><span>${c ? 'Card' : 'New card'}</span></div><input class="input" name="title" value="${esc(d.title)}" placeholder="What needs doing?" /><div class="wrap-flex"><select class="select" name="who"><option value="">Nobody yet</option>${state.people.map((p) => `<option ${p === d.who ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select><input class="input" type="date" name="due" value="${esc(d.due)}" />${boards ? `<select class="select" name="board"><option value="">No whiteboard</option>${boards.list().map((b) => `<option value="${esc(b.id)}" ${b.id === d.board ? 'selected' : ''}>${esc(b.title)}</option>`).join('')}</select>` : ''}</div><div class="wrap-flex">${c ? '<button type="button" class="btn btn-ghost btn-sm" data-remove>Remove</button>' : ''}<button type="button" class="btn btn-sm" data-close>Cancel</button><button class="btn btn-primary btn-sm">Save</button></div></form></div>`);
    const f = box.querySelector('form'); const v = (n) => f.querySelector(`[name=${n}]`)?.value ?? '';
    f.querySelector('[name=title]').focus(); const end = () => box.remove();
    f.addEventListener('submit', (e) => { e.preventDefault(); if (v('title').trim()) put({ ...d, title: v('title').trim(), who: v('who'), due: v('due'), board: v('board') || d.board || '' }); end(); });
    f.querySelector('[data-close]').addEventListener('click', end); f.querySelector('[data-remove]')?.addEventListener('click', () => { put({ ...d, gone: true }); end(); });
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(); } });
  }
  page.addEventListener('click', (e) => { const p = e.target.closest('[data-person]'); const o = e.target.closest('[data-open]'); const c = e.target.closest('[data-card]'); if (p) { only = only === p.dataset.person ? '' : p.dataset.person; draw(); } else if (o) boards.open(o.dataset.open); else if (e.target.closest('[data-add]')) edit(); else if (c) edit(state.cards.find((x) => x.id === c.dataset.card)); });
  page.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); const n = page.querySelector('[name=name]').value.trim(); if (n) api.invoke('setup', { name: n }); else api.toast('Your name first.'); });

  // On the Tasks page nobody sees whose card a task is: there is no badge there, only a button.
  api.tasks.addAction({ id: 'card', label: 'On the board', when: (t) => !!t.ext?.['crew-board'], run: () => api.views.show('crew-board') });
  api.content.addAction({ id: 'share', label: 'Put on the Crew Board', on: ['task'], run: async ({ ids }) => { for (const id of ids) { const t = await api.tasks.read(id); if (t) await put({ title: t.title, due: t.dueDate, who: state.me, lane: t.completed ? 'done' : 'todo' }); } } });
  api.capabilities.when('whiteboard.boards', (b) => { boards = b; draw(); });
  api.calendar.addLayer({ id: 'cards', label: 'Crew Board', color: 'var(--course-c1)', items: () => state.cards.filter((c) => c.due && c.who !== state.me).map((c) => ({ title: `${c.who || '?'}: ${c.title}`, start: c.due, allDay: true, view: 'crew-board', completed: c.lane === 'done' })) });
  api.on('board', (s) => { state = s; draw(); api.calendar.refresh(); });
  state = await api.invoke('get'); draw();
});
