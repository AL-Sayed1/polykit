// Docs demos for the "notebooks" pages. Built on features/help/showcase/stage.js, drawn from the app's own parts.
//
// "slash-menu": a line in a notebook page, `/` opens the block menu (Insert a block), typing filters it the way
// notebook/editor/commands.js `filterCommands` does, Task list is picked and a task list grows and gets ticked.
// "note-to-card": a `front :: back` line is typed under two cards already in the deck; the caret leaves it, so `::`
// reads as the arrow (notebook/editor/recall/badges.js); the page saves, the card flies into the notebook's deck and
// Practice counts it (notebook/page.js, notebook/ribbon.js).
// "page-history": the clock opens the earlier versions, one is compared with now and put back (notebook/history.js).
(function attachHelpShowcase_notebooks(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  const NOTEBOOK = 'IT6012 Networks';
  const CURSOR = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg>';
  const TICK = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.3l2.3 2.3 4.7-5"/></svg>';
  // The slash menu's own list, in its own order (notebook/editor/commands.js COMMANDS).
  const COMMANDS = [
    'Text', 'Heading 1', 'Heading 2', 'Heading 3', 'Heading 4', 'Heading 5', 'Heading 6', 'Bulleted list',
    'Numbered list', 'Task list', 'Quote', 'Code block', 'Divider', 'Table', 'Math block', 'Inline math', 'Callout',
    'Picture', 'Flashcard (front :: back)', 'Reveal card (Q >> A)', 'Cloze ({{blank}})',
  ];
  // What `filterCommands` returns for each query typed in the demo.
  const FILTERED = {
    '': COMMANDS,
    t: ['Text', 'Task list', 'Table', 'Bulleted list', 'Numbered list', 'Quote', 'Math block', 'Inline math', 'Callout', 'Picture', 'Flashcard (front :: back)', 'Heading 1'],
    ta: ['Task list', 'Table'],
  };
  const MENU_ROWS = 8;

  // ---------------------------------------------------------------- the Notebooks view, shared by both demos
  const big = (icon, label, attrs = '') => `<span class="pk-sdn-big"${attrs}><i>${icon}</i><span>${label}</span></span>`;
  const group = (label, body) => `<span class="pk-sdn-group"><span class="pk-sdn-gbody">${body}</span><span class="pk-sdn-glabel">${label}</span></span>`;

  function appHtml({ pageTitle, pages, prose }) {
    const tree = [
      '<li class="pk-sdn-row"><b>&#9670;</b>Today\'s Journal</li>',
      '<li class="pk-sdn-head">Notebooks</li>',
      `<li class="pk-sdn-row"><b>&#9662;</b>${NOTEBOOK}</li>`,
      ...pages.map((p) => `<li class="pk-sdn-row is-page${p === pageTitle ? ' is-on' : ''}"><b></b>${p}</li>`),
      '<li class="pk-sdn-row"><b>&#9656;</b>IT6011 Security</li>',
      '<li class="pk-sdn-row"><b>&#9656;</b>IT6014 Programming</li>',
    ].join('');
    return `
      <div class="pk-sdn-app">
        <div class="pk-sdn-tabs"><span>Overview</span><span class="is-on">Notebooks</span><span>Decks</span></div>
        <div class="pk-sdn-ribbon">
          ${group('View', big('&#9776;', 'Sidebar'))}
          ${group('Page', big('&#10004;', 'Save') + big('&#10697;', 'Copy ID'))}
          ${group('Text', big('Aa', 'Text &#9662;'))}
          ${group('Lists &amp; Align', big('&#8801;', 'Lists &#9662;'))}
          ${group('Insert', big('&#9638;', 'Insert &#9662;'))}
          ${group('Recall', big('&#10697;', 'Recall &#9662;'))}
          ${group('Study', big('&#9678;', 'Focus') + big('&#9654;', 'Practice Deck', ' data-sdn="practice"'))}
        </div>
        <aside class="pk-sdn-side">
          <div class="pk-sdn-create"><span class="is-primary">+ New Page</span><span>Notebook</span></div>
          <div class="pk-sdn-filter">Filter notes or #tags...</div>
          <ul class="pk-sdn-tree">${tree}</ul>
        </aside>
        <div class="pk-sdn-main">
          <div class="pk-sdn-dochead"><span>${NOTEBOOK} / ${pageTitle}</span><span><span class="pk-sdn-save">Saved</span>${['search', 'history', 'star'].map((name) => ` <i class="pk-sdn-headbtn" data-sdn="${name}">${pkRoot.PolyKitIcons.svg(name, 13)}</i>`).join('')}</span></div>
          <div class="pk-sdn-title">${pageTitle}</div>
          <div class="pk-sdn-prose">${prose}</div>
        </div>
        <div class="pk-sdn-cursor">${CURSOR}<span class="pk-sdn-ring"></span></div>
      </div>`;
  }

  /** Where `el` sits inside `root`, in design px (offsets ignore the player's scale). */
  function stagePos(el, root) {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight };
  }

  /** The part of `text` typed by time `t`, starting at `from`, one character every `per` ms. */
  const typedAt = (text, t, from, per) => (t < from ? '' : text.slice(0, Math.min(text.length, Math.floor((t - from) / per) + 1)));

  /** The pointer: position, pressed look and a click ring after each click. */
  function drawCursor(el, p, t, clicks, fade) {
    const pressed = clicks.some((c) => t >= c && t < c + 110);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
    el.style.opacity = fade.toFixed(3);
    const ring = el.lastElementChild;
    const since = clicks.map((c) => t - c).find((d) => d >= 0 && d < 380);
    if (since === undefined) ring.style.opacity = '0';
    else {
      const u = since / 380;
      ring.style.opacity = (0.9 * (1 - u)).toFixed(3);
      ring.style.transform = `scale(${(0.3 + 1.1 * u).toFixed(3)})`;
    }
  }

  /** A few calm sparks around a point, a pure function of the time since they started. */
  function drawSparks(els, since, spread) {
    els.forEach((el, i) => {
      if (since < 0 || since > 700) { el.style.opacity = '0'; return; }
      const u = since / 700;
      const a = (Math.PI * 2 * i) / els.length + 0.4;
      const r = spread * (0.35 + 0.65 * (1 - Math.pow(1 - u, 3)));
      el.style.opacity = (u < 0.15 ? u / 0.15 : 1 - (u - 0.15) / 0.85).toFixed(3);
      el.style.transform = `translate(${(Math.cos(a) * r).toFixed(1)}px, ${(Math.sin(a) * r).toFixed(1)}px) rotate(45deg) scale(${(1 - 0.5 * u).toFixed(3)})`;
    });
  }

  const sparkHtml = (n) => `<span class="pk-sdn-sparks">${'<i></i>'.repeat(n)}</span>`;

  /** Puts the caret right after `after`, or at the end of `inside`. */
  function placeCaret(caret, { after = null, inside = null }) {
    if (after) { if (caret.previousElementSibling !== after || caret.parentElement !== after.parentElement) after.after(caret); }
    else if (inside && (caret.parentElement !== inside || caret.nextSibling)) inside.append(caret);
  }

  // ================================================================ slash-menu
  const S = {
    click: 1000, slash: 1400, t1: 2350, t2: 2600, pick: 3700, type1: 4000, enter: 5500, type2: 5700,
    tick: 7750, saved: 8500, end: 9700,
  };
  const ITEM1 = 'Finish Packet Tracer lab';
  const ITEM2 = 'Revise OSPF areas';
  const PER = 52;

  Show.define('slash-menu', (host, ctx) => {
    const { motion: M, WIDTH, HEIGHT } = ctx;
    const esc = ctx.esc || ((s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
    host.classList.add('pk-sdn');
    host.innerHTML = appHtml({
      pageTitle: 'Week 9 · Routing',
      pages: ['Week 8 · Subnetting', 'Week 9 · Routing', 'Lab notes'],
      prose: `
        <p>Routers forward packets using a routing table.</p>
        <div class="pk-sdn-line"><span class="pk-sdn-typed"></span><i class="pk-sdn-caret"></i></div>
        <ul class="pk-sdn-tasks">
          <li><span class="pk-sdn-box">${TICK}${sparkHtml(6)}</span><span class="pk-sdn-ttext"></span></li>
          <li><span class="pk-sdn-box">${TICK}</span><span class="pk-sdn-ttext"></span></li>
        </ul>
        <h3>Routing protocols</h3>
        <ul><li>RIP: distance vector, counts hops</li><li>OSPF: link state, uses cost</li></ul>
        <p>Static routes are typed in by hand. Dynamic routes are learned from neighbours.</p>
        <div class="pk-sdn-menu"><div class="pk-sdn-menu-list"></div><span class="pk-sdn-scroll"></span></div>`,
    });

    const $ = (sel) => host.querySelector(sel);
    const app = $('.pk-sdn-app');
    const line = $('.pk-sdn-line');
    const typed = $('.pk-sdn-typed');
    const caret = $('.pk-sdn-caret');
    const tasks = $('.pk-sdn-tasks');
    const rows = [...tasks.children];
    const texts = rows.map((r) => r.querySelector('.pk-sdn-ttext'));
    const box = rows[0].querySelector('.pk-sdn-box');
    const sparks = [...box.querySelectorAll('.pk-sdn-sparks i')];
    const menu = $('.pk-sdn-menu');
    const list = $('.pk-sdn-menu-list');
    const thumb = $('.pk-sdn-scroll');
    const save = $('.pk-sdn-save');
    const cursorEl = $('.pk-sdn-cursor');

    let geo = null;
    function layout() {
      if (geo && geo.ready) return geo;
      // Each is measured as it stands when it is used: the line before the pick, the task list after it.
      const lineWas = line.style.display;
      const tasksWas = tasks.style.display;
      line.style.display = '';
      tasks.style.display = 'none';
      const l = stagePos(line, app);
      line.style.display = 'none';
      tasks.style.display = '';
      const b = stagePos(box, app);
      line.style.display = lineWas;
      tasks.style.display = tasksWas;
      // The menu hangs 6 px under the line, like the real popup.
      geo = { line: l, menu: { x: l.x - 2, y: l.y + l.h + 6 }, box: { x: b.x + b.w / 2, y: b.y + b.h / 2 }, ready: l.w > 0 };
      return geo;
    }

    const shown = { q: null, typed: null, t1: null, t2: null, save: null };

    function paintMenu(q) {
      if (shown.q === q) return;
      shown.q = q;
      const items = FILTERED[q];
      list.innerHTML = items.map((label, i) => `<div class="pk-sdn-item${i === 0 ? ' is-active' : ''}">${esc(label)}</div>`).join('');
      // The real list scrolls past its height; a thin thumb shows that more is below.
      const more = items.length > MENU_ROWS;
      thumb.style.display = more ? '' : 'none';
      if (more) thumb.style.height = `${Math.round((MENU_ROWS / items.length) * 100)}%`;
    }

    function cursorAt(t, g) {
      const start = { x: WIDTH - 70, y: HEIGHT - 40 };
      const clickP = { x: g.line.x + 30, y: g.line.y + g.line.h / 2 };
      const rest = { x: g.menu.x + 300, y: g.menu.y + 40 };
      const rowP = { x: g.menu.x + 70, y: g.menu.y + 19 };
      const tickP = { x: g.box.x - 2, y: g.box.y - 1 };
      const away = { x: WIDTH - 110, y: HEIGHT - 60 };
      if (t < S.slash) return M.mixP(start, clickP, M.easeInOut(M.span(t, 150, S.click - 60)));
      if (t < S.t2 + 250) return M.mixP(clickP, rest, M.easeInOut(M.span(t, S.slash + 50, S.t1 - 100)));
      if (t < S.pick + 150) return M.mixP(rest, rowP, M.easeInOut(M.span(t, S.t2 + 250, S.pick - 80)));
      if (t < S.type2 + 500) return M.mixP(rowP, rest, M.easeInOut(M.span(t, S.pick + 150, S.type1 + 600)));
      if (t < S.tick + 300) return M.mixP(rest, tickP, M.easeInOut(M.span(t, S.type2 + 1000, S.tick - 80)));
      return M.mixP(tickP, away, M.easeInOut(M.span(t, S.tick + 400, S.end - 600)));
    }

    function frame(t) {
      const g = layout();
      const picked = t >= S.pick;

      // The line: "/" and the filter typed after it, until a block is picked.
      let lineText = '';
      if (t >= S.slash && !picked) lineText = `/${t >= S.t2 ? 'ta' : t >= S.t1 ? 't' : ''}`;
      if (shown.typed !== lineText) { shown.typed = lineText; typed.textContent = lineText; }
      line.style.display = picked ? 'none' : '';

      // The task list: the line becomes its first item, Enter adds the second.
      const t1 = picked ? typedAt(ITEM1, t, S.type1, PER) : '';
      const t2 = t >= S.enter ? typedAt(ITEM2, t, S.type2, PER) : '';
      if (shown.t1 !== t1) { shown.t1 = t1; texts[0].textContent = t1; }
      if (shown.t2 !== t2) { shown.t2 = t2; texts[1].textContent = t2; }
      tasks.style.display = picked ? '' : 'none';
      const k1 = M.spring(t - S.pick, { stiffness: 220, damping: 15 });
      rows[0].style.opacity = M.clamp01((t - S.pick) / 120).toFixed(3);
      rows[0].style.transform = `translateY(${(6 * (1 - k1)).toFixed(2)}px) scale(${(0.94 + 0.06 * k1).toFixed(4)})`;
      const k2 = M.spring(t - S.enter, { stiffness: 220, damping: 15 });
      rows[1].style.display = t >= S.enter ? '' : 'none';
      rows[1].style.opacity = M.clamp01((t - S.enter) / 120).toFixed(3);
      rows[1].style.transform = `translateY(${(6 * (1 - k2)).toFixed(2)}px)`;
      const ticked = t >= S.tick;
      box.classList.toggle('is-on', ticked);
      box.style.transform = ticked ? `scale(${(0.7 + 0.3 * M.spring(t - S.tick, { stiffness: 260, damping: 11 })).toFixed(4)})` : '';
      drawSparks(sparks, t - S.tick, 19);

      // The caret, and its blink while nothing is typed.
      if (!picked) placeCaret(caret, { inside: line });
      else placeCaret(caret, { after: t < S.enter ? texts[0] : texts[1] });
      const busy = (t >= S.slash - 40 && t < S.t2 + 100) || (t >= S.type1 && t < S.type1 + ITEM1.length * PER + 150)
        || (t >= S.type2 && t < S.type2 + ITEM2.length * PER + 150);
      caret.style.opacity = t >= S.click && t < S.tick && (busy || Math.floor(t / 530) % 2 === 0) ? '1' : '0';

      // The menu springs open on "/", filters as you type, and closes on the pick.
      const open = t >= S.slash && t < S.pick + 140;
      menu.style.display = open ? '' : 'none';
      if (open) {
        paintMenu(t >= S.t2 ? 'ta' : t >= S.t1 ? 't' : '');
        const kin = M.spring(t - S.slash, { stiffness: 240, damping: 17 });
        const out = M.easeIn(M.span(t, S.pick, S.pick + 140));
        menu.style.left = `${g.menu.x}px`;
        menu.style.top = `${g.menu.y}px`;
        menu.style.opacity = (M.clamp01((t - S.slash) / 90) * (1 - out)).toFixed(3);
        menu.style.transform = `translateY(${(-6 * (1 - kin)).toFixed(2)}px) scale(${(0.92 + 0.08 * kin - 0.04 * out).toFixed(4)})`;
        list.firstElementChild?.classList.toggle('is-pressed', t >= S.pick - 40);
      }

      // Autosave, as the page header shows it.
      const state = t >= S.slash && t < S.saved ? (t >= S.saved - 350 ? 'Saving…' : 'Editing…') : 'Saved';
      if (shown.save !== state) { shown.save = state; save.textContent = state; }

      drawCursor(cursorEl, cursorAt(t, g), t, [S.click, S.pick, S.tick], M.clamp01(t / 300) * (1 - M.span(t, S.end - 450, S.end)));
    }

    function reset() {
      if (geo && !geo.ready) geo = null;
      Object.keys(shown).forEach((k) => { shown[k] = null; });
    }

    return { duration: S.end, poster: 2000, frame, reset };
  });

  // ================================================================ note-to-card
  const C = {
    type: 500, enter: 2550, saving: 3150, saved: 3500, lift: 3550, land: 4850, toast: 4950, toastOff: 7500,
    hover: 8200, end: 10400,
  };
  const FRONT = 'Port 443';
  const BACK = 'HTTPS';
  const LINE = `${FRONT} :: ${BACK}`;
  const LPER = 78;
  const DECK_BEFORE = 12;

  Show.define('note-to-card', (host, ctx) => {
    const { motion: M, WIDTH, HEIGHT } = ctx;
    const cardLine = (front, back) => `${front}<span class="pk-sdn-sep">::</span>${back}`;
    host.classList.add('pk-sdn');
    host.innerHTML = appHtml({
      pageTitle: 'Week 10 · Transport',
      pages: ['Week 9 · Routing', 'Week 10 · Transport', 'Lab notes'],
      prose: `
        <p>TCP is reliable and keeps order. UDP is quicker and never waits for a reply.</p>
        <h3>Ports to know</h3>
        <ul>
          <li>${cardLine('Port 22', 'SSH')}</li>
          <li>${cardLine('Port 53', 'DNS')}</li>
          <li class="pk-sdn-newline"><span class="pk-sdn-front"></span><span class="pk-sdn-raw"></span><span class="pk-sdn-sep">::</span><span class="pk-sdn-back"></span></li>
          <li class="pk-sdn-nextline"></li>
        </ul>
        <i class="pk-sdn-caret"></i>`,
    });
    const app = host.querySelector('.pk-sdn-app');
    app.querySelector('.pk-sdn-cursor').insertAdjacentHTML('beforebegin', `
      <div class="pk-sdn-deck">
        <span class="pk-sdn-deckcard"></span><span class="pk-sdn-deckcard"></span>
        <div class="pk-sdn-decktop"><small>Deck</small><b>${NOTEBOOK}</b><span><em class="pk-sdn-count">${DECK_BEFORE}</em> cards</span></div>
        <span class="pk-sdn-glow"></span>${sparkHtml(8)}
      </div>
      <div class="pk-sdn-fly"><span>${FRONT}</span><i></i><span>${BACK}</span></div>
      <div class="pk-sdn-toast">1 card synced to deck ${NOTEBOOK}</div>`);

    const $ = (sel) => host.querySelector(sel);
    const newLi = $('.pk-sdn-newline');
    const nextLi = $('.pk-sdn-nextline');
    const front = $('.pk-sdn-front');
    const raw = $('.pk-sdn-raw');
    const sep = newLi.querySelector('.pk-sdn-sep');
    const back = $('.pk-sdn-back');
    const caret = $('.pk-sdn-caret');
    const save = $('.pk-sdn-save');
    const practice = $('[data-sdn="practice"]');
    const practiceLabel = practice.lastElementChild;
    const deck = $('.pk-sdn-deck');
    const deckTop = $('.pk-sdn-decktop');
    const count = $('.pk-sdn-count');
    const glow = $('.pk-sdn-glow');
    const sparks = [...deck.querySelectorAll('.pk-sdn-sparks i')];
    const fly = $('.pk-sdn-fly');
    const toast = $('.pk-sdn-toast');
    const cursorEl = $('.pk-sdn-cursor');

    let geo = null;
    function layout() {
      if (geo && geo.ready) return geo;
      const li = stagePos(newLi, app);
      const d = stagePos(deck, app);
      geo = { li, deck: { x: d.x + d.w / 2, y: d.y + d.h / 2 }, ready: li.w > 0 };
      return geo;
    }

    const shown = { front: null, raw: null, back: null, save: null, count: null, practice: null };

    function cursorAt(t, g, button) {
      const park = { x: 330, y: HEIGHT - 24 };
      const near = { x: g.li.x + 240, y: g.li.y + 70 };
      if (t < C.hover - 700) return M.mixP(park, near, M.easeInOut(M.span(t, C.toast, C.toast + 900)));
      if (t < C.end - 900) return M.mixP(near, button, M.easeInOut(M.span(t, C.hover - 700, C.hover - 60)));
      return M.mixP(button, park, M.easeInOut(M.span(t, C.end - 900, C.end - 200)));
    }

    function frame(t) {
      const g = layout();

      // Typing the line. While the caret is on it `::` stays as typed; once the caret leaves, it reads as the arrow.
      const txt = typedAt(LINE, t, C.type, LPER);
      const off = t >= C.enter;
      const f = txt.slice(0, FRONT.length);
      const sepTxt = txt.slice(FRONT.length, FRONT.length + 4);
      const b = txt.slice(FRONT.length + 4);
      const rawTxt = off ? '' : sepTxt;
      if (shown.front !== f) { shown.front = f; front.textContent = f; }
      if (shown.raw !== rawTxt) { shown.raw = rawTxt; raw.textContent = rawTxt; }
      if (shown.back !== b) { shown.back = b; back.textContent = b; }
      sep.style.display = off ? '' : 'none';

      newLi.classList.toggle('is-lit', t >= C.saved && t < C.saved + 1100);

      // The caret: at the end of what is typed, then on the new empty bullet under it.
      nextLi.style.display = off ? '' : 'none';
      if (off) placeCaret(caret, { inside: nextLi });
      else placeCaret(caret, { after: b ? back : rawTxt ? raw : front });
      const busy = t >= C.type - 40 && t < C.type + LINE.length * LPER + 150;
      caret.style.opacity = t < C.hover - 700 && (busy || Math.floor(t / 530) % 2 === 0) ? '1' : '0';

      // Autosave, then the sync.
      const state = t < C.type ? 'Saved' : t < C.saving ? 'Editing…' : t < C.saved ? 'Saving…' : 'Saved';
      if (shown.save !== state) { shown.save = state; save.textContent = state; }

      // The card leaves its line and flies into the notebook's deck.
      const flying = t >= C.lift && t < C.land + 60;
      fly.style.display = flying ? '' : 'none';
      if (flying) {
        const from = { x: g.li.x + 90, y: g.li.y + g.li.h / 2 };
        const to = g.deck;
        const u = M.easeInOut(M.span(t, C.lift + 250, C.land));
        const pop = M.spring(t - C.lift, { stiffness: 200, damping: 13 });
        const ctrl = { x: (from.x + to.x) / 2 + 30, y: Math.min(from.y, to.y) - 120 };
        const p = M.quad({ x: from.x, y: from.y - 30 * pop }, ctrl, to, u);
        const s = M.lerp(0.55 + 0.45 * pop, 0.6, M.easeIn(u));
        const rot = -7 * Math.sin(Math.PI * u) + 5 * u;
        fly.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%) rotate(${rot.toFixed(2)}deg) scale(${s.toFixed(4)})`;
        fly.style.opacity = (M.clamp01((t - C.lift) / 120) * (1 - M.span(t, C.land - 80, C.land + 60))).toFixed(3);
      }

      // The deck takes it: a bump, a glow, a few sparks, and one more card.
      const dl = t - C.land;
      const bump = dl >= 0 ? Math.sin(Math.min(1, dl / 420) * Math.PI) * Math.exp(-dl / 420) : 0;
      deck.style.transform = `translateY(${(5 * bump).toFixed(2)}px) scale(${(1 + 0.06 * bump).toFixed(4)})`;
      glow.style.opacity = dl >= 0 && dl < 900 ? (0.9 * (1 - dl / 900)).toFixed(3) : '0';
      drawSparks(sparks, dl, 70);
      const n = String(dl >= 60 ? DECK_BEFORE + 1 : DECK_BEFORE);
      if (shown.count !== n) { shown.count = n; count.textContent = n; }
      deckTop.classList.toggle('is-bumped', dl >= 60 && dl < 800);

      // Practice on the ribbon counts this page's cards.
      const pl = t >= C.land + 120 ? 'Practice (3)' : 'Practice (2)';
      if (shown.practice !== pl) { shown.practice = pl; practiceLabel.textContent = pl; }
      practice.classList.toggle('is-bumped', t >= C.land + 120 && t < C.land + 900);

      // The message after the save, then the pointer goes to Practice.
      const tv = M.easeOut(M.span(t, C.toast, C.toast + 260)) * (1 - M.span(t, C.toastOff, C.toastOff + 220));
      toast.style.opacity = tv.toFixed(3);
      toast.style.transform = `translateY(${(10 * (1 - tv)).toFixed(2)}px)`;
      const pp = stagePos(practice, app);
      drawCursor(cursorEl, cursorAt(t, g, { x: pp.x + pp.w / 2, y: pp.y + pp.h / 2 }), t, [], M.clamp01((t - C.toast) / 300) * (1 - M.span(t, C.end - 450, C.end)));
    }

    function reset() {
      if (geo && !geo.ready) geo = null;
      Object.keys(shown).forEach((k) => { shown[k] = null; });
    }

    return { duration: C.end, poster: C.toast + 600, frame, reset }; // the card in its deck
  });

  // ================================================================ page-history
  const H = { open: 1300, shown: 1500, second: 3900, restore: 6300, back: 6500, toast: 6700, end: 10200 };
  const HISTORY = [
    { time: '4:32 PM', change: '−2 words', lines: ['Routers forward packets using a routing table.', ['', 'OSPF', 'RIP', ' shares a map of the network.'], 'Cost depends on the speed of a link.'] },
    { time: '4:10 PM', change: '+14 words', why: 'Before an AI edit', lines: ['Routers forward packets using a routing table.', ['', 'OSPF', 'RIP', ' shares a map of the network.'], 'Cost depends on the speed of a link.', ['Exam tip: draw the areas first, then add the costs.', '', '', '']] },
    { time: '2:55 PM', change: '+9 words', lines: [] },
  ];

  Show.define('page-history', (host, { motion: M, HEIGHT }) => {
    host.classList.add('pk-sdn');
    const line = (l) => (typeof l === 'string' ? l : `${l[0] ? `<ins>${l[0]}</ins>` : ''}${l[2] ? `<del>${l[2]}</del> ` : ''}${l[1] ? `<ins>${l[1]}</ins>` : ''}${l[3]}`);
    host.innerHTML = appHtml({
      pageTitle: 'Week 9 · Routing',
      pages: ['Week 8 · Subnetting', 'Week 9 · Routing', 'Lab notes'],
      prose: `<p>${HISTORY[0].lines[0]}</p><p><span class="pk-sdn-word">RIP</span> shares a map of the network.</p><p>Cost depends on the speed of a link.</p><p class="pk-sdn-returned">Exam tip: draw the areas first, then add the costs.</p>`,
    });
    const app = host.querySelector('.pk-sdn-app');
    app.querySelector('.pk-sdn-cursor').insertAdjacentHTML('beforebegin', `
      <div class="pk-sdn-dim"></div>
      <div class="pk-sdn-sheet"><b>Page history</b>
        <div class="pk-sdn-hist"><div class="pk-sdn-then"><div class="pk-sdn-thenhead"><span></span><em>Show changes</em></div>
          ${HISTORY.slice(0, 2).map((v) => `<div class="pk-sdn-text">${v.lines.map((l) => `<p>${line(l)}</p>`).join('')}</div>`).join('')}</div>
          <ul><li class="is-day">Today</li>${HISTORY.map((v) => `<li data-v><b>${v.time}</b><span>${v.change}</span>${v.why ? `<small>${v.why}</small>` : ''}</li>`).join('')}</ul></div>
        <div class="pk-sdn-actions"><span>Close</span><span class="is-primary">Restore this version</span></div></div>
      <div class="pk-sdn-toast">Restored today, 4:10 PM <strong>Undo</strong></div>`);
    const $ = (sel) => host.querySelector(sel);
    const sheet = $('.pk-sdn-sheet');
    const dim = $('.pk-sdn-dim');
    const rows = [...host.querySelectorAll('[data-v]')];
    const texts = [...host.querySelectorAll('.pk-sdn-text')];
    const head = $('.pk-sdn-thenhead span');
    const word = $('.pk-sdn-word');
    const returned = $('.pk-sdn-returned');
    const toast = $('.pk-sdn-toast');
    const clock = $('[data-sdn="history"]');
    const restore = $('.pk-sdn-actions .is-primary');
    let geo = null;
    function layout() {
      if (geo?.ready) return geo;
      const was = sheet.style.display;
      sheet.style.display = '';
      const mid = (el) => { const p = stagePos(el, app); return { x: p.x + p.w / 2, y: p.y + p.h / 2, w: p.w }; };
      geo = { clock: mid(clock), row: mid(rows[1]), restore: mid(restore) };
      geo.ready = geo.clock.w > 0;
      sheet.style.display = was;
      return geo;
    }
    const swap = (el, text) => { if (el.textContent !== text) el.textContent = text; };

    function frame(t) {
      const g = layout();
      const out = M.easeIn(M.span(t, H.restore, H.back + 60));
      const open = t >= H.open && out < 1;
      const k = M.spring(t - H.open, { stiffness: 230, damping: 19 });
      sheet.style.display = open ? '' : 'none';
      sheet.style.opacity = (M.clamp01((t - H.open) / 120) * (1 - out)).toFixed(3);
      sheet.style.transform = `translateY(${(14 * (1 - k)).toFixed(2)}px) scale(${(0.96 + 0.04 * k).toFixed(4)})`;
      dim.style.opacity = (M.span(t, H.open, H.shown + 100) * (1 - out)).toFixed(3);
      const at = t >= H.second ? 1 : 0;
      rows.forEach((row, i) => row.classList.toggle('is-on', i === at));
      texts.forEach((text, i) => { text.style.display = i === at ? '' : 'none'; });
      swap(head, `Today, ${HISTORY[at].time} · ${at + 1} ${at ? 'differences' : 'difference'} from now`);
      const marks = M.easeOut(M.span(t, at ? H.second : H.shown, (at ? H.second : H.shown) + 450));
      texts[at].style.setProperty('--shown', `${(100 * marks).toFixed(0)}%`);
      restore.classList.toggle('is-pressed', t >= H.restore && t < H.restore + 120);
      clock.classList.toggle('is-on', t >= H.open - 100 && t < H.open + 250);

      // The version is back in the page.
      const back = t >= H.back;
      swap(word, back ? 'OSPF' : 'RIP');
      const lit = `${(100 * M.span(t, H.back, H.back + 200) * (1 - M.span(t, H.back + 1500, H.back + 2200))).toFixed(0)}%`;
      word.style.setProperty('--shown', lit);
      returned.style.setProperty('--shown', lit);
      returned.style.opacity = M.easeOut(M.span(t, H.back, H.back + 350)).toFixed(3);
      const tv = M.easeOut(M.span(t, H.toast, H.toast + 260)) * (1 - M.span(t, H.end - 1000, H.end - 780));
      toast.style.opacity = tv.toFixed(3);
      toast.style.transform = `translateY(${(10 * (1 - tv)).toFixed(2)}px)`;

      const start = { x: 420, y: HEIGHT - 70 };
      const leg = (a, b, from, to) => M.mixP(a, b, M.easeInOut(M.span(t, from, to)));
      const p = t < H.open + 300 ? leg(start, g.clock, 200, H.open - 80)
        : t < H.second + 400 ? leg(g.clock, g.row, H.second - 1100, H.second - 80)
          : t < H.restore + 300 ? leg(g.row, g.restore, H.restore - 1100, H.restore - 80)
            : leg(g.restore, { x: 430, y: HEIGHT - 60 }, H.restore + 500, H.restore + 1500);
      drawCursor($('.pk-sdn-cursor'), p, t, [H.open, H.second, H.restore], M.clamp01(t / 300) * (1 - M.span(t, H.end - 450, H.end)));
    }

    return { duration: H.end, poster: H.second + 900, frame };
  });
})(typeof window !== 'undefined' ? window : globalThis);
