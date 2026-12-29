// Try-it sandboxes for the docs. Registered on PolyKitHelpSandbox (features/help/sandbox.js).
//
// "flip-card" (Daily Review): a flashcard to flip with a click or Space, rated with the four FSRS buttons (or 1 to 4,
//   Enter for the suggested Good). Each rating says when the card would come back, and the next of three sample cards
//   slides in; the queue ends on "All Caught Up". The intervals are fixed, realistic FSRS numbers: the real scheduler
//   runs in the main process, and a sandbox must never touch the reader's decks.
// "bento-play" (Today board): a small customize-mode board of three cards and a two-card shelf, laid out by the real
//   layout model (shared/bentoGrid.js: moveItem, resizeItem, insertItem). Drag a card, drag its corner, pull a card
//   from the shelf or press Add; the outline shows where it lands and the others make room on release, as on Today.
//   The keys are the board's own (bento/editMode.js): arrows move, Shift and arrows resize, Delete removes, Escape
//   undoes.
// "mini-pomodoro" (Pomodoro): the Today card's dial (62-pomodoro-widget.css) running a 10-second focus round, then a
//   5-second break with a small celebration. It pauses by itself while the page is hidden.
//
// Every sandbox keeps its state in its own closure: no prefs, no IPC, no app state.
(function attachHelpSandboxes(pkRoot) {
  'use strict';
  const Box = pkRoot.PolyKitHelpSandbox;
  if (!Box) return;

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sparks = (n) => Array.from({ length: n }, (_, i) => `<i style="--a:${Math.round((360 / n) * i + 12)}deg;--d:${i % 2 ? 30 : 42}px" data-k="${i % 3}"></i>`).join('');

  // ================================================================ flip-card
  const FC_CARDS = [
    {
      deck: 'IT6012 · Networks', status: 'Due Review · 4 rev',
      prompt: 'Which OSI layer does a switch work at?',
      answer: 'Layer 2, the data link layer.',
      expl: 'It forwards frames by MAC address. A multilayer switch can also route at layer 3.',
      ivl: ['10m', '1d', '4d', '9d'],
    },
    {
      deck: 'IT6015 · Databases', status: 'Due Review · 2 rev',
      prompt: 'When is a table in third normal form (3NF)?',
      answer: 'It is in 2NF, and no non-key column depends on another non-key column.',
      expl: 'Move those columns into their own table, keyed by the column they depend on.',
      ivl: ['10m', '2d', '6d', '15d'],
    },
    {
      deck: 'IT6013 · Programming', status: 'Due Review · 6 rev',
      prompt: 'What does final do to a Java variable?',
      answer: 'It can be assigned only once.',
      expl: 'A final reference cannot point to another object, but that object can still change.',
      ivl: ['10m', '3d', '11d', '1.2mo'],
    },
  ];
  // A card you missed comes back in the same sitting, with the short steps of relearning.
  const FC_RELEARN = ['10m', '1d', '2d', '4d'];
  const FC_RATINGS = ['Again', 'Hard', 'Good', 'Easy'];
  const UNITS = { m: ['minute', 60e3], d: ['day', 864e5], mo: ['month', 30 * 864e5] };

  function intervalWords(ivl) {
    const [, n, u] = /^([\d.]+)(mo|m|d)$/.exec(ivl) || [null, '1', 'd'];
    const [word, ms] = UNITS[u];
    const num = Number(n);
    const when = new Date(Date.now() + num * ms);
    const day = u === 'm' ? 'later in this session' : when.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
    return { text: `${n} ${word}${num === 1 ? '' : 's'}`, day, soon: u === 'm' };
  }

  Box.define('flip-card', (host, ctx) => {
    const calm = ctx.reducedMotion();
    host.innerHTML = `
      <div class="pk-tfc">
        <div class="pk-tfc-top">
          <span class="pill pill-neutral mono">Daily Review</span>
          <div class="study-progress-track pk-tfc-track"><div class="study-progress-fill"></div></div>
          <span class="mono pk-tfc-count"></span>
        </div>
        <div class="pk-tfc-stage"></div>
        <div class="study-fsrs-rating-bar pk-tfc-rates" role="group" aria-label="Rate this card">
          ${FC_RATINGS.map((r, i) => `<button type="button" class="study-fsrs-rate-btn${i === 2 ? ' is-suggested' : ''}" data-rating="${i + 1}" tabindex="-1"><b>${r} <span class="mono">[${i + 1}]</span></b><span class="mono pk-tfc-ivl"></span></button>`).join('')}
        </div>
        <div class="pk-tfc-note" aria-live="polite"></div>
        <span class="pk-try-sr" aria-live="polite"></span>
      </div>`;
    const $ = (s) => host.querySelector(s);
    const stage = $('.pk-tfc-stage');
    const rates = $('.pk-tfc-rates');
    const note = $('.pk-tfc-note');
    const fill = $('.study-progress-fill');
    const count = $('.pk-tfc-count');

    const queue = FC_CARDS.map((c) => ({ ...c }));
    const done = [];
    let card = null;
    let el = null;
    let revealed = false;
    let busy = false;

    const total = () => done.length + queue.length + (card ? 1 : 0);
    function progress() {
      fill.style.width = `${Math.round((done.length / Math.max(1, total())) * 100)}%`;
      count.textContent = `${Math.min(done.length + 1, total())} / ${total()}`;
    }

    function cardEl(c) {
      const div = host.ownerDocument.createElement('div');
      div.className = 'study-arena-card pk-tfc-card';
      div.innerHTML = `
        <div class="pk-tfc-row">
          <span class="study-type-badge">Flashcard</span>
          <span class="pill pill-neutral mono">${esc(c.deck)}</span>
          <span class="pill ${c.relearn ? 'pill-warning' : 'pill-neutral'} mono">${esc(c.relearn ? 'Relearning' : c.status)}</span>
        </div>
        <div class="study-prompt-text">${esc(c.prompt)}</div>
        <div class="pk-tfc-flip" role="button" tabindex="0" aria-label="Show the answer">
          <div class="pk-tfc-inner">
            <div class="study-flashcard-box pk-tfc-face is-front">
              <span class="pk-tfc-tap">Click the card or press <kbd class="kbd">Space</kbd> to show the answer</span>
            </div>
            <div class="study-flashcard-box pk-tfc-face is-back" aria-hidden="true">
              <div class="pk-tfc-ans">${esc(c.answer)}</div>
              <div class="pk-tfc-expl">${esc(c.expl)}</div>
            </div>
          </div>
        </div>`;
      return div;
    }

    function setRates(on) {
      rates.classList.toggle('is-on', on);
      const ivl = card?.relearn ? FC_RELEARN : card?.ivl || [];
      rates.querySelectorAll('.study-fsrs-rate-btn').forEach((b, i) => {
        b.tabIndex = on ? 0 : -1;
        b.disabled = !on;
        b.querySelector('.pk-tfc-ivl').textContent = ivl[i] || '';
      });
    }

    function deal(focus) {
      card = queue.shift();
      revealed = false;
      setRates(false);
      progress();
      const old = el;
      el = cardEl(card);
      if (old && !calm) {
        old.classList.add('is-leaving');
        el.classList.add('is-entering');
        ctx.timeout(() => old.remove(), 420);
      } else old?.remove();
      stage.appendChild(el);
      if (!calm) {
        void el.offsetWidth;
        el.classList.remove('is-entering');
      }
      const flip = el.querySelector('.pk-tfc-flip');
      flip.addEventListener('click', reveal, { signal: ctx.signal });
      if (focus) flip.focus({ preventScroll: true });
      host.querySelector('.pk-try-sr').textContent = '';
      ctx.hint('Click the card or press Space');
    }

    function reveal() {
      if (revealed || busy || !el) return;
      revealed = true;
      el.classList.add('is-flipped');
      // The card stops being a button once it is turned, so a screen reader reads the answer inside it, and says it now.
      const flip = el.querySelector('.pk-tfc-flip');
      flip.setAttribute('role', 'group');
      flip.setAttribute('aria-label', 'Answer');
      host.querySelector('.pk-try-sr').textContent = `Answer: ${card.answer} ${card.expl}`;
      el.querySelector('.is-back').removeAttribute('aria-hidden');
      el.querySelector('.is-front').setAttribute('aria-hidden', 'true');
      setRates(true);
      ctx.hint('Rate it: click a button or press 1 to 4');
    }

    function rate(n) {
      if (!revealed || busy) return;
      busy = true;
      const btn = rates.querySelector(`[data-rating="${n}"]`);
      btn.classList.add('is-chosen');
      const ivl = (card.relearn ? FC_RELEARN : card.ivl)[n - 1];
      const words = intervalWords(ivl);
      note.innerHTML = `<span class="pk-tfc-note-tag" data-rating="${n}">${FC_RATINGS[n - 1]}</span> Back in <b>${esc(words.text)}</b>${words.soon ? ', later in this session' : ` (${esc(words.day)})`}.`;
      note.classList.remove('is-on');
      void note.offsetWidth;
      note.classList.add('is-on');
      if (n === 1) queue.push({ ...card, relearn: true }); // slipped back into this sitting
      else done.push({ card, ivl, day: words.day });
      const hadFocus = host.contains(host.ownerDocument.activeElement);
      ctx.timeout(() => {
        btn.classList.remove('is-chosen');
        busy = false;
        if (queue.length) deal(hadFocus);
        else finish(hadFocus);
      }, calm ? 350 : 520);
    }

    function finish(focus) {
      card = null;
      revealed = false;
      setRates(false);
      fill.style.width = '100%';
      count.textContent = `${done.length} / ${done.length}`;
      const old = el;
      el = host.ownerDocument.createElement('div');
      el.className = 'study-arena-card pk-tfc-card pk-tfc-done';
      el.tabIndex = -1;
      el.innerHTML = `
        <div class="pk-try-burst pk-tfc-burst" aria-hidden="true">${sparks(10)}</div>
        <span class="pill pill-submitted mono">Daily Queue Complete</span>
        <h3>All Caught Up for Today!</h3>
        <ul class="pk-tfc-sched">${done.map((d) => `<li><span>${esc(d.card.prompt)}</span><b class="mono">${esc(d.ivl)} · ${esc(d.day)}</b></li>`).join('')}</ul>`;
      if (old && !calm) {
        old.classList.add('is-leaving');
        el.classList.add('is-entering');
        ctx.timeout(() => old.remove(), 420);
      } else old?.remove();
      stage.appendChild(el);
      if (!calm) {
        void el.offsetWidth;
        el.classList.remove('is-entering');
      }
      host.querySelector('.pk-tfc').classList.add('is-done');
      if (focus) el.focus({ preventScroll: true });
      ctx.hint('Done. Reset deals the cards again');
    }

    rates.addEventListener('click', (e) => {
      const b = e.target.closest('.study-fsrs-rate-btn');
      if (b) rate(Number(b.dataset.rating));
    }, { signal: ctx.signal });

    host.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const onButton = e.target.closest('button');
      if ((e.key === ' ' || e.key === 'Enter') && !revealed && card) {
        e.preventDefault();
        e.stopPropagation();
        reveal();
      } else if (revealed && /^[1-4]$/.test(e.key)) {
        e.preventDefault();
        e.stopPropagation();
        rate(Number(e.key));
      } else if (revealed && e.key === 'Enter' && !onButton) {
        e.preventDefault();
        e.stopPropagation();
        rate(3);
      } else if (revealed && e.key === ' ' && !onButton) {
        e.preventDefault(); // keep the page from scrolling
      }
    }, { signal: ctx.signal });

    deal(false);
    return { destroy() {} };
  });

  // ================================================================ bento-play
  const BR = { cols: 6, row: 30, gap: 10, minRows: 6, maxH: 6, startPx: 4 };
  const BR_WIDGETS = {
    next: { title: 'Up Next', min: { w: 3, h: 2 }, size: { w: 4, h: 2 } },
    study: { title: 'Study Hub', min: { w: 2, h: 3 }, size: { w: 2, h: 4 } },
    tasks: { title: 'Quick Tasks', min: { w: 2, h: 2 }, size: { w: 2, h: 3 } },
    pomodoro: { title: 'Pomodoro', min: { w: 2, h: 3 }, size: { w: 2, h: 3 } },
    sticky: { title: 'Sticky note', min: { w: 1, h: 2 }, size: { w: 2, h: 2 } },
  };
  const BR_START = [
    { i: 'next', widget: 'next', x: 0, y: 0, w: 4, h: 2 },
    { i: 'study', widget: 'study', x: 4, y: 0, w: 2, h: 4 },
    { i: 'tasks', widget: 'tasks', x: 0, y: 2, w: 2, h: 3 },
  ];
  // Shelf previews, drawn like the real dock's (bento/dock.js) on its 96 x 52 canvas.
  const BR_SHAPES = {
    pomodoro: [[30, 6, 36, 14, 1], [16, 26, 64, 4, 0], [16, 26, 30, 4, 1], [22, 36, 24, 9, 1], [50, 36, 24, 9, 0]],
    sticky: [[20, 6, 56, 40, 0], [28, 14, 36, 3, 1], [28, 23, 40, 3, 1], [28, 32, 28, 3, 1]],
    next: [[8, 8, 18, 6, 1], [8, 19, 56, 8, 0], [8, 33, 24, 11, 0], [36, 33, 20, 8, 1]],
    study: [[8, 8, 22, 14, 1], [37, 8, 22, 14, 0], [66, 8, 22, 14, 0], [8, 28, 80, 7, 0], [8, 39, 60, 7, 0]],
    tasks: [10, 23, 36].flatMap((y) => [[8, y, 7, 7, 0], [21, y + 1, 58, 5, 0]]).concat([[9, 11, 5, 5, 1]]),
  };
  const shelfSvg = (key) => `<svg class="pk-dock-preview" viewBox="0 0 96 52" aria-hidden="true">${(BR_SHAPES[key] || []).map(([x, y, w, h, a]) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" class="${a ? 'pk-dock-accent' : 'pk-dock-shape'}"></rect>`).join('')}</svg>`;
  const BR_BODY = {
    next: `<div class="pk-tbr-next"><b>IT6012 Networks Lab</b><span class="pk-tbr-sub">10:00 · Room S20</span><span class="pk-tbr-count mono">42:10</span></div>`,
    study: `${[['IT6012', 82, ''], ['IT6015', 64, ''], ['IT6013', 31, ' is-warn']].map(([c, p, k]) =>
      `<div class="pk-tbr-bar${k}"><span class="mono">${c}</span><i><s style="width:${p}%"></s></i><span class="mono">${p}%</span></div>`).join('')}`,
    tasks: `${[['Lab 4 report', 1], ['Read chapter 7', 0], ['Email my advisor', 0]].map(([t, d]) =>
      `<div class="pk-tbr-task${d ? ' is-done' : ''}"><i></i><span>${t}</span></div>`).join('')}`,
    pomodoro: `<div class="pk-tbr-dial"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16"></circle><circle cx="20" cy="20" r="16" pathLength="100"></circle></svg><span class="mono">25:00</span></div>`,
    sticky: `<div class="pk-tbr-sticky">Bring a USB stick to the lab</div>`,
  };

  Box.define('bento-play', (host, ctx) => {
    const Grid = pkRoot.PolyKitBentoGrid;
    if (!Grid) return {};
    const calm = ctx.reducedMotion();
    const doc = host.ownerDocument;
    host.innerHTML = `
      <div class="pk-tbr${calm ? ' is-calm' : ''}">
        <div class="pk-tbr-board" aria-label="Sample Today board"><div class="pk-tbr-slots" aria-hidden="true"></div></div>
        <div class="pk-dock pk-tbr-dock">
          <div class="pk-dock-head"><span class="pk-dock-title">Widgets</span><span class="pk-dock-hint">Drag a card onto the board, or press Add.</span></div>
          <div class="pk-dock-row pk-tbr-shelf" role="list"></div>
        </div>
        <div class="pk-tbr-keys">No mouse? Press Tab to reach a card, then the arrow keys move it and <kbd class="kbd">${esc(ctx.key('Shift'))}</kbd> with an arrow key resizes it.</div>
      </div>`;
    const root = host.querySelector('.pk-tbr');
    const board = host.querySelector('.pk-tbr-board');
    const slots = host.querySelector('.pk-tbr-slots');
    const shelf = host.querySelector('.pk-tbr-shelf');
    const cells = new Map();
    const shelfCards = new Map();
    let items = BR_START.map((it) => ({ ...it }));
    let landing = null;
    let focusSnapshot = null;
    ctx.hint('Drag a card, or the corner to resize');

    const minOf = (it) => BR_WIDGETS[it.widget].min;
    const rowsFor = (list) => Math.max(BR.minRows, ...list.map((it) => it.y + it.h));
    const place = (node, it) => {
      node.style.setProperty('--x', it.x);
      node.style.setProperty('--y', it.y);
      node.style.setProperty('--w', it.w);
      node.style.setProperty('--h', it.h);
    };

    function setRows(n) {
      board.style.setProperty('--rows', n);
      while (slots.children.length < n * BR.cols) slots.appendChild(doc.createElement('i'));
      while (slots.children.length > n * BR.cols) slots.lastChild.remove();
    }

    function cellFor(it) {
      const spec = BR_WIDGETS[it.widget];
      const cell = doc.createElement('div');
      cell.className = 'pk-tbr-cell pk-tbr-place';
      cell.dataset.i = it.i;
      cell.innerHTML = `
        <div class="card pk-tbr-card">${BR_BODY[it.widget]}</div>
        <div class="pk-bento-edit" tabindex="0" role="group" aria-label="${esc(spec.title)}. Arrow keys move, Shift and arrow keys resize, Delete removes.">
          <div class="pk-bento-edit-bar"><span class="pk-bento-edit-title">${esc(spec.title)}</span>
          <span class="pk-bento-edit-actions"><button type="button" class="btn btn-xs pk-bento-remove">Remove</button></span></div>
          <span class="pk-bento-resize" title="Drag to resize"></span>
        </div>`;
      const overlay = cell.querySelector('.pk-bento-edit');
      overlay.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button')) return;
        overlay.focus({ preventScroll: true });
        e.preventDefault();
        startDrag(e, overlay, cell);
      }, { signal: ctx.signal });
      overlay.addEventListener('click', (e) => { if (e.target.closest('.pk-bento-remove')) remove(it.i, e.detail === 0); }, { signal: ctx.signal });
      overlay.addEventListener('focus', () => { focusSnapshot = { id: it.i, items }; }, { signal: ctx.signal });
      overlay.addEventListener('keydown', (e) => onKey(e, it.i, overlay), { signal: ctx.signal });
      return cell;
    }

    function shelfCardFor(key) {
      const spec = BR_WIDGETS[key];
      const card = doc.createElement('div');
      card.className = 'pk-dock-card pk-tbr-shelfcard';
      card.setAttribute('role', 'listitem');
      card.dataset.key = key;
      card.innerHTML = `${shelfSvg(key)}<div class="pk-dock-name">${esc(spec.title)}</div><div class="pk-dock-actions"><button type="button" class="btn btn-xs" aria-label="Add ${esc(spec.title)}">Add</button></div>`;
      card.querySelector('button').addEventListener('click', (e) => add(key, null, e.detail === 0), { signal: ctx.signal });
      card.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || e.target.closest('button')) return;
        e.preventDefault();
        startShelfDrag(e, card, key);
      }, { signal: ctx.signal });
      return card;
    }

    /** Draws `next` as the board. `from` (id -> client rect) lets a card glide in from where it was dropped. */
    function sync(next, from = null) {
      items = next;
      setRows(rowsFor(items));
      const present = new Set(items.map((it) => it.i));
      for (const [id, cell] of cells) {
        if (present.has(id)) continue;
        cells.delete(id);
        if (calm) cell.remove();
        else {
          cell.classList.add('is-leaving');
          ctx.timeout(() => cell.remove(), 240);
        }
      }
      for (const it of items) {
        let cell = cells.get(it.i);
        const fresh = !cell;
        if (fresh) {
          cell = cellFor(it);
          cells.set(it.i, cell);
          cell.classList.add('is-instant');
          board.appendChild(cell);
        }
        const before = from?.[it.i];
        if (before && !calm) {
          // Start where the pointer let go, then glide into the slot.
          cell.classList.add('is-instant');
          place(cell, it);
          const now = cell.getBoundingClientRect();
          cell.style.transform = `translate(${before.left - now.left}px, ${before.top - now.top}px) scale(${fresh ? 0.92 : 1})`;
          void cell.offsetWidth;
          cell.classList.remove('is-instant');
          cell.style.transform = '';
        } else {
          place(cell, it);
          if (fresh) {
            void cell.offsetWidth;
            cell.classList.remove('is-instant');
          }
        }
      }
      // The shelf holds every card that is not on the board.
      for (const key of Object.keys(BR_WIDGETS)) {
        const on = present.has(key);
        const card = shelfCards.get(key);
        if (on && card) {
          shelfCards.delete(key);
          card.remove();
        } else if (!on && !card) {
          const fresh = shelfCardFor(key);
          shelfCards.set(key, fresh);
          const order = Object.keys(BR_WIDGETS);
          const after = [...shelf.children].find((c) => order.indexOf(c.dataset.key) > order.indexOf(key));
          shelf.insertBefore(fresh, after || null);
        }
      }
      root.classList.toggle('is-shelf-empty', shelfCards.size === 0);
    }

    function showLanding(it) {
      if (!it) {
        landing?.remove();
        landing = null;
        return;
      }
      const fresh = !landing;
      if (fresh) {
        landing = doc.createElement('div');
        landing.className = 'pk-bento-landing pk-tbr-place pk-tbr-landing is-instant';
        landing.setAttribute('aria-hidden', 'true');
        landing.innerHTML = '<span class="mono"></span>';
        board.appendChild(landing);
      }
      place(landing, it);
      landing.firstChild.textContent = `${it.w} × ${it.h}`;
      setRows(Math.max(rowsFor(items), it.y + it.h));
      if (fresh) {
        void landing.offsetWidth;
        landing.classList.remove('is-instant');
      }
    }

    function pointToCell(x, y) {
      const r = board.getBoundingClientRect();
      const colW = (r.width - BR.gap * (BR.cols - 1)) / BR.cols;
      const col = Math.max(0, Math.min(BR.cols - 1, Math.floor((x - r.left + BR.gap / 2) / (colW + BR.gap))));
      const row = Math.max(0, Math.floor((y - r.top + BR.gap / 2) / (BR.row + BR.gap)));
      return { col, row };
    }
    const overBoard = (x, y) => {
      const r = board.getBoundingClientRect();
      return x >= r.left - 8 && x <= r.right + 8 && y >= r.top - 16 && y <= r.bottom + 12;
    };

    /** Follows one pointer from `down` until release, on `handle` (which holds the capture). */
    function track(handle, down, { start, move, drop, cancel }) {
      const pid = down.pointerId;
      let dragging = false;
      const stop = new AbortController();
      const opts = { signal: stop.signal };
      ctx.signal?.addEventListener('abort', () => stop.abort(), opts);
      const end = () => stop.abort();
      handle.addEventListener('pointermove', (e) => {
        if (e.pointerId !== pid) return;
        if (!dragging) {
          if (Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < BR.startPx) return;
          dragging = true;
          start();
        }
        move(e.clientX, e.clientY);
      }, opts);
      handle.addEventListener('pointerup', (e) => {
        if (e.pointerId !== pid) return;
        end();
        if (dragging) drop(e.clientX, e.clientY);
        else cancel(false);
      }, opts);
      handle.addEventListener('pointercancel', () => { end(); cancel(dragging); }, opts);
      handle.addEventListener('lostpointercapture', () => { if (!stop.signal.aborted) { end(); cancel(dragging); } }, opts);
      // Switching windows mid-drag drops nothing: the card goes back.
      pkRoot.addEventListener('blur', () => { end(); cancel(dragging); }, opts);
      doc.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        e.stopPropagation();
        end();
        cancel(dragging);
      }, { signal: stop.signal, capture: true });
      try { handle.setPointerCapture(pid); } catch (_) { /* the pointer is gone; pointerup still ends it */ }
    }

    // Move or resize a card, as on Today: the outline shows where it lands, the rest moves on release.
    function startDrag(e, overlay, cell) {
      const id = cell.dataset.i;
      const start = items;
      const item = start.find((it) => it.i === id);
      if (!item) return;
      const resize = Boolean(e.target.closest('.pk-bento-resize'));
      const at = pointToCell(e.clientX, e.clientY);
      const offset = { x: at.col - item.x, y: at.row - item.y };
      let next = start;
      let target = '';
      track(overlay, e, {
        start: () => {
          cell.classList.add('is-dragging', resize ? 'is-resizing' : 'is-moving');
          ctx.hint(resize ? 'Let go to resize. Escape cancels' : 'Let go to drop it. Escape cancels');
        },
        move(x, y) {
          if (!resize) cell.style.transform = `translate(${x - e.clientX}px, ${y - e.clientY}px)`;
          const to = pointToCell(x, y);
          const key = `${to.col},${to.row}`;
          if (key === target) return;
          target = key;
          next = resize
            ? Grid.resizeItem(start, id, { w: to.col - item.x + 1, h: Math.min(BR.maxH, to.row - item.y + 1) }, BR.cols, minOf(item))
            : Grid.moveItem(start, id, { x: to.col - offset.x, y: Math.max(0, to.row - offset.y) }, BR.cols);
          showLanding(next.find((it) => it.i === id));
        },
        drop() {
          const rect = cell.getBoundingClientRect();
          cell.classList.remove('is-dragging', 'is-moving', 'is-resizing');
          showLanding(null);
          sync(next, resize ? null : { [id]: rect });
          ctx.hint('Drag a card, or the corner to resize');
        },
        cancel() {
          const rect = cell.getBoundingClientRect();
          cell.classList.remove('is-dragging', 'is-moving', 'is-resizing');
          showLanding(null);
          sync(start, resize ? null : { [id]: rect }); // glides back
          ctx.hint('Drag a card, or the corner to resize');
        },
      });
    }

    function landingFor(key, cell) {
      const size = BR_WIDGETS[key].size;
      const it = { i: key, widget: key, w: size.w, h: size.h };
      return Grid.insertItem(items, it, { x: cell.col - Math.floor(it.w / 2), y: cell.row }, BR.cols);
    }

    // Pull a card from the shelf: a label follows the pointer and the outline shows where it lands.
    function startShelfDrag(e, card, key) {
      const ghost = doc.createElement('div');
      ghost.className = 'pk-tbr-ghost';
      ghost.textContent = BR_WIDGETS[key].title;
      let next = null;
      const origin = root.getBoundingClientRect();
      const follow = (x, y) => { ghost.style.transform = `translate(${x - origin.left + 12}px, ${y - origin.top + 12}px)`; };
      const clear = () => {
        card.classList.remove('is-dragging');
        showLanding(null);
      };
      track(card, e, {
        start() {
          card.classList.add('is-dragging');
          follow(e.clientX, e.clientY);
          root.appendChild(ghost);
          ctx.hint('Let go over a free spot. Escape cancels');
        },
        move(x, y) {
          follow(x, y);
          next = overBoard(x, y) ? landingFor(key, pointToCell(x, y)) : null;
          showLanding(next?.find((it) => it.i === key) || null);
        },
        drop() {
          const rect = ghost.getBoundingClientRect();
          ghost.remove();
          clear();
          if (next) sync(next, { [key]: rect });
          ctx.hint('Drag a card, or the corner to resize');
        },
        cancel() {
          ghost.remove();
          clear();
          ctx.hint('Drag a card, or the corner to resize');
        },
      });
    }

    /** Add: the first free space, reading left to right and then down (as Today's Add button). */
    function add(key, at, keyboard) {
      const size = BR_WIDGETS[key].size;
      const bottom = items.reduce((m, it) => Math.max(m, it.y + it.h), 0);
      let spot = { x: 0, y: bottom };
      search: for (let y = 0; y <= bottom; y += 1) {
        for (let x = 0; x + size.w <= BR.cols; x += 1) {
          const cand = { i: key, x, y, w: size.w, h: size.h };
          if (!items.some((it) => Grid.collides(cand, it))) { spot = { x, y }; break search; }
        }
      }
      const from = shelfCards.get(key)?.getBoundingClientRect();
      sync(Grid.insertItem(items, { i: key, widget: key, ...size }, at || spot, BR.cols), from ? { [key]: from } : null);
      if (keyboard) {
        cells.get(key)?.querySelector('.pk-bento-edit')?.focus({ preventScroll: true });
        sayWhere(key);
      }
    }

    function remove(id, keyboard) {
      sync(Grid.compact(items.filter((it) => it.i !== id), BR.cols));
      if (keyboard) {
        shelfCards.get(id)?.querySelector('button')?.focus({ preventScroll: true });
        ctx.hint(`${BR_WIDGETS[id].title} is back on the shelf`);
      }
    }

    /** Says where a card is after a key moved or resized it (the hint line is a polite live region). */
    function sayWhere(id) {
      const it = items.find((x) => x.i === id);
      if (it) ctx.hint(`${BR_WIDGETS[it.widget].title}: column ${it.x + 1}, row ${it.y + 1}, ${it.w} × ${it.h}`);
    }

    // The board's own keys (bento/editMode.js).
    function onKey(e, id, overlay) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (focusSnapshot?.id === id) sync(focusSnapshot.items);
        overlay.blur();
        return;
      }
      if (e.target !== overlay) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        remove(id, true);
        return;
      }
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!step || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
      const item = items.find((it) => it.i === id);
      if (!item) return;
      let next;
      if (e.shiftKey) {
        next = Grid.resizeItem(items, id, { w: item.w + step[0], h: Math.min(BR.maxH, item.h + step[1]) }, BR.cols, minOf(item));
      } else if (step[1]) {
        // Up and down hop past the neighbour, or compaction would undo a one-row step.
        const column = items.filter((it) => it.i !== id && it.x < item.x + item.w && it.x + it.w > item.x);
        const target = step[1] < 0
          ? column.filter((it) => it.y < item.y).sort((a, b) => b.y - a.y)[0]
          : column.filter((it) => it.y > item.y).sort((a, b) => a.y - b.y)[0];
        if (!target) return;
        next = Grid.moveItem(items, id, { y: step[1] < 0 ? target.y : target.y + target.h - item.h + 1 }, BR.cols);
      } else {
        next = Grid.moveItem(items, id, { x: item.x + step[0] }, BR.cols);
      }
      sync(next);
      sayWhere(id);
    }

    sync(Grid.compact(items, BR.cols));
    return { destroy() { showLanding(null); } };
  });

  // ================================================================ mini-pomodoro
  const MP = { focus: 10, rest: 5, rounds: 4 };

  Box.define('mini-pomodoro', (host, ctx) => {
    const calm = ctx.reducedMotion();
    const doc = host.ownerDocument;
    host.innerHTML = `
      <div class="pk-tmp">
        <div class="pk-tmp-cell">
          <div class="card pk-pomo" data-phase="focus" data-run="idle">
            <div class="pk-pomo-head"><span class="pk-pomo-phase">Focus</span><span class="pk-pomo-cycle" role="img"></span></div>
            <div class="pk-pomo-dial">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle class="pk-pomo-ticks" cx="60" cy="60" r="56" pathLength="60"></circle>
                <circle class="pk-pomo-ticks is-major" cx="60" cy="60" r="55" pathLength="12"></circle>
                <circle class="pk-pomo-track" cx="60" cy="60" r="46"></circle>
                <circle class="pk-pomo-fill" cx="60" cy="60" r="46" pathLength="100"></circle>
              </svg>
              <div class="pk-pomo-time mono" role="timer" aria-live="off"></div>
              <div class="pk-try-burst pk-tmp-burst" aria-hidden="true">${sparks(12)}</div>
            </div>
            <div class="pk-pomo-slot"><div class="pk-pomo-label"></div></div>
            <div class="pk-pomo-actions">
              <button type="button" class="btn btn-primary btn-sm" data-pomo="main">Start</button>
              <button type="button" class="btn btn-ghost btn-sm" data-pomo="reset">Reset</button>
            </div>
            <div class="pk-pomo-foot"><span class="pk-pomo-done"></span><span class="pk-tmp-note">A 10-second round, just to try</span></div>
          </div>
        </div>
      </div>`;
    const $ = (s) => host.querySelector(s);
    const card = $('.pk-pomo');
    const timeEl = $('.pk-pomo-time');
    const fillEl = $('.pk-pomo-fill');
    const label = $('.pk-pomo-label');
    const main = $('[data-pomo="main"]');
    const resetBtn = $('[data-pomo="reset"]');
    const note = $('.pk-tmp-note');
    const cycle = $('.pk-pomo-cycle');
    for (let i = 0; i < MP.rounds; i++) cycle.appendChild(doc.createElement('i'));

    // phase: focus | short_break; run: idle | running | paused. Like the real timer, it counts to a fixed end time.
    const s = { phase: 'focus', run: 'idle', round: 1, done: 0, endAt: 0, left: MP.focus * 1000, why: '' };
    let frame = 0;
    const total = () => (s.phase === 'focus' ? MP.focus : MP.rest) * 1000;
    const clock = (ms) => `00:${String(Math.ceil(ms / 1000)).padStart(2, '0')}`;

    function render() {
      card.dataset.phase = s.phase;
      card.dataset.run = s.run;
      $('.pk-pomo-phase').textContent = s.phase === 'focus' ? 'Focus' : 'Short break';
      const done = Math.min(MP.rounds, s.phase === 'focus' ? s.round - 1 : s.round);
      [...cycle.children].forEach((pip, i) => { pip.className = i < done ? 'is-done' : s.phase === 'focus' && i === done ? 'is-current' : ''; });
      cycle.setAttribute('aria-label', `Round ${s.round} of ${MP.rounds}`);
      const left = s.run === 'running' ? Math.max(0, s.endAt - performance.now()) : s.left;
      const t = clock(left);
      if (timeEl.textContent !== t) timeEl.textContent = t;
      fillEl.style.strokeDashoffset = String(Math.max(0, Math.min(100, (left / total()) * 100)));
      label.textContent = s.run === 'running' ? (s.phase === 'focus' ? 'IT6012 Revision' : 'Round done. Nice focus!') : s.run === 'paused' ? (s.why || 'Paused') : s.phase === 'focus' && s.done ? 'Ready for round 2' : 'Ready when you are';
      note.textContent = s.phase === 'short_break' ? 'A real round earns Kip 25 XP' : 'A 10-second round, just to try';
      main.textContent = s.run === 'running' ? 'Pause' : s.run === 'paused' ? 'Resume' : s.phase === 'focus' ? 'Start Focus' : 'Start Break';
      resetBtn.disabled = s.run === 'idle' && s.left === total() && !s.done && s.phase === 'focus';
      $('.pk-pomo-done').textContent = `${s.done} done`;
    }

    function tick() {
      frame = 0;
      if (s.run !== 'running') return;
      // Hidden with the Help view (or the page): hold the clock where it is.
      if (!host.isConnected || !host.offsetParent) return pause('Paused while you were away');
      if (performance.now() >= s.endAt) {
        s.left = 0;
        render();
        return phaseEnd();
      }
      render();
      frame = ctx.raf(tick);
    }

    function run() {
      s.run = 'running';
      s.why = '';
      s.endAt = performance.now() + s.left;
      render();
      if (!frame) frame = ctx.raf(tick);
    }
    function pause(why = '') {
      if (s.run !== 'running') return;
      s.left = Math.max(0, s.endAt - performance.now());
      s.run = 'paused';
      s.why = why;
      if (frame) ctx.clear(frame);
      frame = 0;
      render();
    }

    // The payoff: the dial glows, the time pops and a few sparks fly. Less motion keeps only the words.
    function celebrate() {
      if (calm) return;
      card.classList.remove('is-cheer');
      void card.offsetWidth;
      card.classList.add('is-cheer');
      ctx.timeout(() => card.classList.remove('is-cheer'), 1400);
    }

    function phaseEnd() {
      if (s.phase === 'focus') {
        s.done += 1;
        s.phase = 'short_break';
        s.left = MP.rest * 1000;
        celebrate();
        ctx.hint('The break starts by itself, like Auto-start Break');
        run(); // Auto-start Break is on by default
      } else {
        s.round = Math.min(MP.rounds, s.round + 1);
        s.phase = 'focus';
        s.run = 'idle';
        s.left = MP.focus * 1000;
        ctx.hint('Break over. Start the next round when you are ready');
        render();
      }
    }

    function reset() {
      if (frame) ctx.clear(frame);
      frame = 0;
      Object.assign(s, { phase: 'focus', run: 'idle', round: 1, done: 0, left: MP.focus * 1000, why: '' });
      card.classList.remove('is-cheer');
      ctx.hint('Press Start Focus. It takes 10 seconds');
      render();
    }

    main.addEventListener('click', () => {
      if (s.run === 'running') pause();
      else {
        if (s.run === 'idle' && s.phase === 'focus') ctx.hint('Focusing. Pause any time');
        run();
      }
    }, { signal: ctx.signal });
    resetBtn.addEventListener('click', reset, { signal: ctx.signal });
    doc.addEventListener('visibilitychange', () => { if (doc.visibilityState === 'hidden') pause('Paused while you were away'); }, { signal: ctx.signal });

    reset();
    return { destroy() { if (frame) ctx.clear(frame); frame = 0; } };
  });
})(typeof window !== 'undefined' ? window : globalThis);
