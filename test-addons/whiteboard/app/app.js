PolyKitAddons.register('whiteboard', async (api) => {
  const D = WhiteboardDraw;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const TOOLS = { hand: ['Move', 'V'], pen: ['Pen', 'P'], box: ['Box', 'B'], arrow: ['Arrow', 'A'], note: ['Note', 'N'], rub: ['Rubber', 'E'] };
  let boards = []; let board = null; let items = []; let undone = []; let tool = 'pen'; let color = 'ink'; let view = { x: 0, y: 0, k: 1 }; let shown = false; let saving = null;

  const page = api.views.add({
    id: 'whiteboard', title: 'Whiteboard', layout: 'full',
    icon: '<svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="1.8" y="2.5" width="12.4" height="9" rx="1.5"/><path d="M4.5 8.5c1.5-4 2.5 2 4-.5s2 .5 3 0M6 14l2-2.5 2 2.5"/></svg>',
    html: `<div class="whiteboard"><aside class="whiteboard-side"><button class="btn btn-primary btn-sm" data-new>New board</button><div data-role="boards"></div></aside>
      <div class="whiteboard-main"><canvas tabindex="0" aria-label="Board"></canvas>
      <div class="whiteboard-tools" role="toolbar" aria-label="Tools">${Object.entries(TOOLS).map(([id, [l, k]]) => `<button class="btn btn-sm btn-ghost" data-tool="${id}" title="${l} (${k})">${l}</button>`).join('')}<span></span>${Object.entries(D.INK).map(([c, v]) => `<button class="whiteboard-ink" data-ink="${c}" style="background: var(${v})" aria-label="${c}"></button>`).join('')}<span></span><button class="btn btn-sm btn-ghost" data-do="undo">Undo</button><button class="btn btn-sm btn-ghost" data-do="redo">Redo</button><button class="btn btn-sm btn-ghost" data-do="picture">Save as picture</button><button class="btn btn-sm btn-ghost" data-do="note">Put in a note</button></div></div></div>`,
    onShow: () => { shown = true; size(); }, onHide: () => { shown = false; },
  });
  const canvas = page.querySelector('canvas');
  const g = canvas.getContext?.('2d');

  function redraw() { if (!g) return; const p = devicePixelRatio; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height); g.setTransform(view.k * p, 0, 0, view.k * p, view.x * p, view.y * p); D.paint(g, items); }
  function size() { const r = canvas.parentElement.getBoundingClientRect(); canvas.width = r.width * devicePixelRatio; canvas.height = r.height * devicePixelRatio; canvas.style.width = `${r.width}px`; canvas.style.height = `${r.height}px`; redraw(); }
  if (window.ResizeObserver) new ResizeObserver(() => shown && size()).observe(page);
  // Canvas colours don't follow the theme by themselves, and there is no word that it changed.
  if (window.MutationObserver) new MutationObserver(() => redraw()).observe(document.documentElement, { attributes: true });

  const bar = () => { page.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('is-on', b.dataset.tool === tool)); page.querySelectorAll('[data-ink]').forEach((b) => b.classList.toggle('is-on', b.dataset.ink === color)); };
  const side = () => { page.querySelector('[data-role=boards]').innerHTML = boards.map((b) => `<div class="whiteboard-row ${b.id === board ? 'is-on' : ''}"><button data-board="${b.id}">${esc(b.title)}</button><button data-gone="${b.id}" aria-label="Remove ${esc(b.title)}">✕</button></div>`).join(''); };
  const changed = () => { redraw(); clearTimeout(saving); const id = board; const now = items; saving = setTimeout(() => api.invoke('save', { id, items: now }), 400); };
  async function open(id) { const b = await api.invoke('load', id); if (!b) return api.toast('That board is gone.'); board = id; items = b.items; undone = []; view = { x: 0, y: 0, k: 1 }; side(); redraw(); }
  const create = async (title) => { const b = await api.invoke('create', title); boards = await api.invoke('list'); await open(b.id); return b; };

  let act = null; const pos = (e) => { const r = canvas.getBoundingClientRect(); return [Math.round((e.clientX - r.left - view.x) / view.k), Math.round((e.clientY - r.top - view.y) / view.k)]; };
  canvas.addEventListener('pointerdown', async (e) => {
    if (!board) await create('My first board');
    canvas.focus(); canvas.setPointerCapture(e.pointerId); const p = pos(e);
    if (tool === 'hand' || e.button === 1) act = { hand: [e.clientX - view.x, e.clientY - view.y] };
    else if (tool === 'note') { act = null; const text = await askText(); if (text) { items = [...items, { kind: 'note', color, pts: [p], text }]; undone = []; changed(); } } else if (tool === 'rub') act = { rub: true };
    else { act = { item: { kind: tool, color, size: 3, pts: [p] } }; items = [...items, act.item]; undone = []; }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!act) return; const p = pos(e);
    if (act.hand) { view.x = e.clientX - act.hand[0]; view.y = e.clientY - act.hand[1]; redraw(); return; }
    if (act.rub) { const left = items.filter((it) => !it.pts.some(([x, y]) => Math.hypot(x - p[0], y - p[1]) < 12)); if (left.length !== items.length) { items = left; changed(); } return; }
    if (act.item.kind === 'pen') act.item.pts.push(p); else act.item.pts[1] = p; redraw();
  });
  canvas.addEventListener('pointerup', () => { if (act?.item || act?.rub) changed(); act = null; });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (e.ctrlKey) { const r = canvas.getBoundingClientRect(); const k = Math.min(4, Math.max(0.2, view.k * (e.deltaY < 0 ? 1.1 : 0.9))); const x = e.clientX - r.left; const y = e.clientY - r.top; view.x = x - ((x - view.x) / view.k) * k; view.y = y - ((y - view.y) / view.k) * k; view.k = k; } else { view.x -= e.deltaX; view.y -= e.deltaY; } redraw(); }, { passive: false });

  // Asking for a line of text: confirm() has no field, and sheet() does not say what comes back from its html.
  function askText() {
    return new Promise((done) => {
      const box = api.overlays.add('<form class="whiteboard-ask card"><input class="input" placeholder="What does the note say?" /><button class="btn btn-primary btn-sm">Add</button></form>');
      const f = box.querySelector('form'); const i = f.querySelector('input'); i.focus();
      const end = (v) => { box.remove(); done(v); };
      f.addEventListener('submit', (e) => { e.preventDefault(); end(i.value.trim()); }); i.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(''); } });
    });
  }
  const undo = () => { if (items.length) { undone.push(items[items.length - 1]); items = items.slice(0, -1); changed(); } };
  const redo = () => { if (undone.length) { items = [...items, undone.pop()]; changed(); } };
  const picture = async () => { const c = document.createElement('canvas'); const r = D.bounds(items); c.width = r.w * 2; c.height = r.h * 2; const k = c.getContext('2d'); k.fillStyle = D.css('--bg-canvas'); k.fillRect(0, 0, c.width, c.height); k.setTransform(2, 0, 0, 2, -r.x * 2, -r.y * 2); D.paint(k, items); return new Uint8Array(await (await new Promise((ok) => c.toBlob(ok, 'image/png'))).arrayBuffer()); };
  const title = () => boards.find((b) => b.id === board)?.title || 'Board';
  async function toNote() { const n = await api.notes.create({ title: title(), markdown: `\`\`\`whiteboard:board\n${board}\n\`\`\`\n` }); api.navigate.open({ kind: 'page', id: n.id }); }
  page.addEventListener('click', async (e) => {
    const d = e.target.closest('button')?.dataset; if (!d) return;
    if (d.tool) { tool = d.tool; bar(); } if (d.ink) { color = d.ink; bar(); }
    if ('new' in d) create(`Board ${boards.length + 1}`); if (d.board) open(d.board);
    if (d.gone && await api.ui.confirm({ title: 'Remove this board?', text: 'It is gone for good. Notes that show it will be empty there.', danger: true, confirmLabel: 'Remove' })) { await api.invoke('remove', d.gone); if (board === d.gone) { board = null; items = []; redraw(); } }
    if (d.do === 'undo') undo(); if (d.do === 'redo') redo(); if (d.do === 'note' && board) toNote();
    if (d.do === 'picture' && board) api.invoke('picture', { title: title(), bytes: await picture() });
  });
  // Plain keys can't be shortcuts in addon.json, so they never show in Settings or Help.
  document.addEventListener('keydown', (e) => {
    if (!shown || e.target.closest?.('input, textarea, [contenteditable]') || api.stage.isOpen()) return;
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? redo : undo)(); }
    if (!mod && !e.altKey) { const t = Object.keys(TOOLS).find((k) => TOOLS[k][1] === e.key.toUpperCase()); if (t) { tool = t; bar(); } }
  });

  api.content.addBlock({ lang: 'board', label: 'Whiteboard', template: 'the id of a board', render(el, source) {
    const id = source.trim(); el.innerHTML = '<canvas class="whiteboard-block" width="1200" height="600"></canvas><button class="btn btn-ghost btn-sm">Open the board</button>';
    const c = el.querySelector('canvas'); const draw = async () => { const b = await api.invoke('load', id); if (b?.items && c.getContext) D.fit(c, b.items); }; draw();
    el.querySelector('button').addEventListener('click', () => { api.views.show('whiteboard'); open(id); });
    return api.on('boards', draw);
  } });
  api.spotlight.addProvider((q) => boards.filter((b) => q && b.title.toLowerCase().includes(q.toLowerCase())).map((b) => ({ label: b.title, sub: 'Whiteboard', searchText: b.title, action: () => { api.views.show('whiteboard'); open(b.id); } })));
  const show = (id) => { api.views.show('whiteboard'); return open(id); };
  api.capabilities.provide('whiteboard.boards', { list: () => boards.map((b) => ({ ...b })), create: async (t) => (await create(t)).id, open: show, preview: async (id, c) => { const b = await api.invoke('load', id); if (b && c.getContext) D.fit(c, b.items); } });
  api.on('goto', show);
  api.on('boards', (l) => { boards = l; side(); });
  boards = await api.invoke('list'); side(); bar(); if (boards[0]) open(boards[0].id);
});
