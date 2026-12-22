// Docs demos for the "PDF reader" page. Built on features/help/showcase/stage.js, drawn from the app's own icons.
//
// "reader-cite": words selected in a PDF beside the notes go into the page with a link, and the link leads back.
// "reader-marks": the highlighter, a note written on the page, a figure caught as a picture, then the list of all three.
// "reader-ocr": a scan is noticed, its pages are read, and find works in it.
(function attachHelpShowcase_reader(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  const icon = (name, size = 14) => pkRoot.PolyKitIcons.svg(name, size);
  const POINTER = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg>';
  const COLORS = ['yellow', 'green', 'blue', 'pink', 'purple'];

  const tool = (name, on = false) => `<span class="pk-sdr-btn${on ? ' is-on' : ''}" data-tool="${name}">${icon(name)}</span>`;
  const popupHtml = (words) => `<div class="pk-sdr-popup">${COLORS.map((c, i) => `<i class="pk-sdr-dot${i ? '' : ' is-on'}" data-color="${c}"></i>`).join('')}<b></b>
    <span data-hit="add">${icon('quote', 12)}${words}</span><span>${icon('link', 12)}Link only</span>${['card', 'comment', 'copy'].map((n) => `<span>${icon(n, 12)}</span>`).join('')}</div>`;

  /** The document's half of the window: its bar, its tools and its pages. */
  const readerHtml = ({ name, full = false, badge, notice = '', side = '', body }) => `
    <section class="pk-sdr-reader">
      <div class="pk-sdr-bar"><span class="pk-sdr-name">${icon('file')}${name}${icon('down', 11)}</span>
        <span class="pk-sdr-layout">${tool('split', !full)}${tool('full', full)}</span>${tool('more')}${tool('close')}</div>
      <div class="pk-sdr-bar is-tools">${tool('panel')}<b></b>${tool('select', true)}${tool('marker')}<i class="pk-sdr-dot" data-color="yellow"></i>${tool('note')}${tool('area')}<b></b>${tool('undo')}${tool('redo')}
        <span class="pk-sdr-gap"></span>${tool('minus')}<small>100%</small>${tool('plus')}${tool('search')}</div>
      ${notice}
      <div class="pk-sdr-stage">${side}<div class="pk-sdr-scroll">${body}</div><span class="pk-sdr-badge">${badge}</span></div>
    </section>`;

  const appHtml = (inner, cls = '') => `<div class="pk-sdr-app ${cls}">${inner}<div class="pk-sdr-cursor">${POINTER}<span class="pk-sdr-ring"></span></div></div>`;
  const figure = `<div class="pk-sdr-figure"><i></i><i></i><i></i><i></i><i></i><svg viewBox="0 0 180 90" aria-hidden="true"><path d="M26 22L90 14M26 22L40 70M90 14L154 30M40 70L154 30M40 70L128 74M154 30L128 74"/></svg></div>`;

  /** Where `el` sits inside `root`, in design px (offsets ignore the player's scale). */
  function placeOf(el, root) {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== root; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight, cx: x + el.offsetWidth / 2, cy: y + el.offsetHeight / 2 };
  }

  const typed = (text, t, from, per) => (t < from ? '' : text.slice(0, Math.floor((t - from) / per) + 1));
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  /** The pointer along `path` ([{ at, p, until }]: it reaches `p` at `at`), with a ring after each click. */
  function movePointer(el, M, t, path, clicks, end) {
    let p = path[0].p;
    for (let i = 1; i < path.length; i += 1) {
      const from = path[i].from;
      if (t < from) break;
      p = M.mixP(path[i - 1].p, path[i].p, path[i].steady ? M.span(t, from, path[i].at) : M.easeInOut(M.span(t, from, path[i].at)));
    }
    const pressed = clicks.some((c) => t >= c && t < c + 110);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
    el.style.opacity = (M.clamp01(t / 300) * (1 - M.span(t, end - 450, end))).toFixed(3);
    const ring = el.lastElementChild;
    const since = clicks.map((c) => t - c).find((d) => d >= 0 && d < 380);
    ring.style.opacity = since === undefined ? '0' : (0.9 * (1 - since / 380)).toFixed(3);
    if (since !== undefined) ring.style.transform = `scale(${(0.3 + 1.1 * since / 380).toFixed(3)})`;
  }

  /** Paints a share `k` of the pieces of a passage, first to last, like dragging over it. */
  function paint(pieces, k) {
    const total = pieces.reduce((n, el) => n + el.offsetWidth, 0) || 1;
    let left = k * total;
    for (const el of pieces) {
      const share = Math.max(0, Math.min(1, left / (el.offsetWidth || 1)));
      el.style.backgroundSize = `${(share * 100).toFixed(2)}% 100%`;
      left -= el.offsetWidth;
    }
  }

  function pop(el, M, since, out = 0) {
    el.style.display = since >= 0 && out < 1 ? '' : 'none';
    if (since < 0) return;
    const k = M.spring(since, { stiffness: 260, damping: 18 });
    el.style.opacity = (M.clamp01(since / 90) * (1 - out)).toFixed(3);
    el.style.transform = `translateY(${(6 * (1 - k)).toFixed(2)}px) scale(${(0.92 + 0.08 * k).toFixed(4)})`;
  }

  /** Measures once the stage has a size, and again while it has none. */
  function measured(read) {
    let geo = null;
    return () => {
      if (!geo?.ready) geo = read();
      return geo;
    };
  }

  // ================================================================ reader-cite
  const C = { grab: 1100, drop: 2300, popup: 2450, add: 3600, land: 4600, away: 5200, gone: 6000, link: 7300, back: 7450, there: 8150, end: 10300 };

  Show.define('reader-cite', (host, { motion: M }) => {
    host.classList.add('pk-sdr');
    host.innerHTML = appHtml(`
      <section class="pk-sdr-note">
        <div class="pk-sdr-crumb">IT6012 Networks <span>Saved</span></div>
        <h2>Week 9 · Routing</h2>
        <p>Routers forward packets using a routing table.</p>
        <h3>Why OSPF?</h3>
        <p class="pk-sdr-quote">Every router keeps the same map of the network. <a>p. 12</a></p>
        <h3>To revise</h3>
        <p>Areas, and what the cost of a link means.</p>
      </section>
      ${readerHtml({ name: 'Routing slides.pdf', badge: '<em>12</em> / 48', body: `
        <div class="pk-sdr-pages">
          <article class="pk-sdr-page"><h4>Link-state routing</h4>
            <p>OSPF is a link-state protocol. <mark>Every router</mark></p><p><mark>keeps the same map of the network.</mark> It then</p><p>finds the cheapest path to every other router.</p>
            ${figure}<p>When a link fails, the change is sent to all</p><p>routers in the area within seconds.</p></article>
          <article class="pk-sdr-page"><h4>Areas</h4><p>Large networks are split into areas, so a</p><p>change in one does not disturb the others.</p><p>Area 0 is the backbone that joins them.</p></article>
        </div>${popupHtml('Add to note')}` })}
      <div class="pk-sdr-fly">Every router keeps the same map…</div>`, 'is-split');
    const $ = (s) => host.querySelector(s);
    const app = $('.pk-sdr-app');
    const marks = [...host.querySelectorAll('mark')];
    const pages = $('.pk-sdr-pages');
    const popup = $('.pk-sdr-popup');
    const quote = $('.pk-sdr-quote');
    const fly = $('.pk-sdr-fly');
    const badge = $('.pk-sdr-badge em');
    const geometry = measured(() => {
      const [a, b] = marks.map((m) => placeOf(m, app));
      const was = [popup.style.display, quote.style.display];
      popup.style.display = '';
      quote.style.display = '';
      const add = placeOf($('[data-hit="add"]'), app);
      const link = placeOf($('.pk-sdr-quote a'), app);
      const text = placeOf(quote, app);
      [popup.style.display, quote.style.display] = was;
      return { ready: a.w > 0, a, b, add, link, text, next: placeOf(pages.lastElementChild, pages).y - 16 };
    });

    function frame(t) {
      const g = geometry();
      const quoted = t >= C.add;
      paint(marks, M.easeInOut(M.span(t, C.grab, C.drop)));
      const blink = t >= C.there ? Math.max(0, Math.sin((t - C.there) / 210)) * (1 - M.span(t, C.there, C.there + 1500)) : 0;
      marks.forEach((m) => {
        m.classList.toggle('is-marked', quoted);
        m.style.boxShadow = blink ? `0 0 0 ${(4 * blink).toFixed(2)}px var(--reader-yellow)` : '';
      });
      pop(popup, M, t - C.popup, M.span(t, C.add + 60, C.add + 200));

      // The passage flies across; its line opens in the note and lights up.
      const u = M.easeInOut(M.span(t, C.add + 120, C.land));
      fly.style.display = t >= C.add + 120 && t < C.land + 80 ? '' : 'none';
      const p = M.quad({ x: g.b.cx, y: g.b.cy }, { x: (g.b.cx + g.text.cx) / 2, y: Math.min(g.b.cy, g.text.cy) - 90 }, { x: g.text.cx, y: g.text.cy }, u);
      fly.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%) rotate(${(-5 * Math.sin(Math.PI * u)).toFixed(2)}deg)`;
      fly.style.opacity = (M.span(t, C.add + 120, C.add + 240) * (1 - M.span(t, C.land - 60, C.land + 80))).toFixed(3);
      const open = M.easeOut(M.span(t, C.land - 320, C.land));
      quote.style.height = `${(g.text.h * open).toFixed(1)}px`;
      quote.style.marginBottom = `${(8 * open).toFixed(1)}px`;
      quote.style.opacity = M.span(t, C.land - 40, C.land + 160).toFixed(3);
      quote.style.setProperty('--lit', `${(100 * M.span(t, C.land, C.land + 150) * (1 - M.span(t, C.land + 700, C.land + 1300))).toFixed(0)}%`);
      setText($('.pk-sdr-crumb span'), t >= C.add && t < C.land + 700 ? 'Saving…' : 'Saved');

      // Reading on, then back through the link.
      const on = M.easeInOut(M.span(t, C.away, C.gone)) * (1 - M.easeInOut(M.span(t, C.back, C.there)));
      pages.style.transform = `translateY(${(-g.next * on).toFixed(1)}px)`;
      setText(badge, on > 0.5 ? '13' : '12');
      $('.pk-sdr-quote a').classList.toggle('is-over', t >= C.link - 120 && t < C.link + 500);

      const add = { x: g.add.x + 20, y: g.add.cy };
      movePointer($('.pk-sdr-cursor'), M, t, [
        { p: { x: g.a.x + 90, y: g.a.y + 190 } },
        { from: 150, at: C.grab - 80, p: { x: g.a.x - 2, y: g.a.cy } },
        { from: C.grab, at: C.grab + 440, p: { x: g.a.x + g.a.w - 3, y: g.a.cy } },
        { from: C.grab + 440, at: C.drop, p: { x: g.b.x + g.b.w - 3, y: g.b.cy } },
        { from: C.popup + 250, at: C.add - 80, p: add },
        { from: C.add + 400, at: C.away, p: { x: g.b.cx + 40, y: g.b.cy + 130 } },
        { from: C.gone + 150, at: C.link - 80, p: { x: g.link.cx - 3, y: g.link.cy } },
        { from: C.there + 500, at: C.end - 500, p: { x: g.link.cx + 60, y: g.link.cy + 110 } },
      ], [C.grab, C.add, C.link], C.end);
    }

    return { duration: C.end, poster: C.land + 300, frame };
  });

  // ================================================================ reader-marks
  const K = { marker: 900, g1: 1500, d1: 2300, g2: 2750, d2: 3450, note: 4250, spot: 4950, type: 5200, area: 7200, g3: 7800, d3: 8700, shot: 8850, panel: 10300, end: 12900 };
  const JOT = 'Ask about this in the lab';

  Show.define('reader-marks', (host, { motion: M }) => {
    host.classList.add('pk-sdr');
    const entry = (color, name, text, page) => `<li data-color="${color}"><b></b><span>${name ? `${icon(name, 11)} ` : ''}${text}</span><small>${page}</small></li>`;
    host.innerHTML = appHtml(readerHtml({
      name: 'Routing slides.pdf', full: true, badge: '12 / 48',
      side: `<aside class="pk-sdr-side"><div><div class="pk-sdr-tabs"><span class="is-on">Highlights</span><span>Contents</span><span>Pages</span></div><ul>
        ${entry('yellow', '', 'keeps the same map of the network', 'p. 12')}${entry('yellow', '', 'the cheapest path', 'p. 12')}${entry('yellow', 'note', JOT, 'p. 12')}${entry('yellow', 'image', 'Picture', 'p. 12')}</ul></div></aside>`,
      body: `<article class="pk-sdr-page is-wide"><h4>Link-state routing</h4>
        <p>OSPF is a link-state protocol. Every router <mark data-m="1">keeps the same map of the network.</mark></p>
        <p>It then works out <mark data-m="2">the cheapest path</mark> to every other router, using the cost of each link.</p>
        <p>When a link fails, the change is sent to all routers in the area within seconds.</p>
        <div class="pk-sdr-row">${figure}<div><p>Each circle is a router.</p><p>Each line is a link with a cost.</p></div></div>
        <span class="pk-sdr-jot"></span><span class="pk-sdr-area"></span></article>${popupHtml('Add to note')}`,
    }), 'is-full');
    const $ = (s) => host.querySelector(s);
    const app = $('.pk-sdr-app');
    const page = $('.pk-sdr-page');
    const marks = [...host.querySelectorAll('mark')];
    const jot = $('.pk-sdr-jot');
    const area = $('.pk-sdr-area');
    const popup = $('.pk-sdr-popup');
    const side = $('.pk-sdr-side');
    const rows = [...side.querySelectorAll('li')];
    const tools = Object.fromEntries(['select', 'marker', 'note', 'area', 'panel'].map((n) => [n, $(`.is-tools [data-tool="${n}"]`)]));
    const geometry = measured(() => {
      const wide = side.style.width;
      side.style.width = '0px';
      const at = Object.fromEntries(Object.entries(tools).map(([n, el]) => [n, placeOf(el, app)]));
      const box = placeOf($('.pk-sdr-figure'), page);
      const paper = placeOf(page, app);
      const out = { ready: at.note.w > 0, at, box, paper, marks: marks.map((m) => placeOf(m, app)), jot: { x: box.x + box.w + 60, y: box.y + 66 } };
      side.style.width = wide;
      return out;
    });

    function frame(t) {
      const g = geometry();
      const now = t < K.marker ? 'select' : t < K.note ? 'marker' : t < K.type + 1500 ? 'note' : t < K.area ? 'select' : t < K.d3 ? 'area' : 'select';
      for (const n of ['select', 'marker', 'note', 'area']) tools[n].classList.toggle('is-on', n === now);
      tools.panel.classList.toggle('is-on', t >= K.panel);

      marks.forEach((m, i) => {
        m.classList.add('is-marked');
        paint([m], M.easeInOut(M.span(t, ...(i ? [K.g2, K.d2] : [K.g1, K.d1]))));
      });

      // Typed straight onto the page.
      jot.style.display = t >= K.spot ? '' : 'none';
      jot.style.left = `${g.jot.x}px`;
      jot.style.top = `${g.jot.y}px`;
      const words = typed(JOT, t, K.type, 55);
      const writing = t < K.type + 1500;
      jot.classList.toggle('is-writing', writing);
      setText(jot, words + (writing && (words.length < JOT.length || Math.floor(t / 500) % 2) ? '|' : ''));

      // A box dragged round the figure.
      const k = M.easeInOut(M.span(t, K.g3, K.d3));
      area.style.display = t >= K.g3 ? '' : 'none';
      area.style.left = `${g.box.x - 6}px`;
      area.style.top = `${g.box.y - 6}px`;
      area.style.width = `${((g.box.w + 12) * k).toFixed(1)}px`;
      area.style.height = `${((g.box.h + 12) * k).toFixed(1)}px`;
      area.classList.toggle('is-marked', t >= K.d3);
      popup.style.left = `${g.paper.x + g.box.x - 10}px`;
      popup.style.top = `${g.paper.y - 84 + g.box.y - 46}px`;
      pop(popup, M, t - K.shot, M.span(t, K.panel - 350, K.panel - 200));

      // Everything marked, in one list.
      side.style.width = `${(196 * M.easeOut(M.span(t, K.panel, K.panel + 320))).toFixed(1)}px`;
      rows.forEach((row, i) => {
        const v = M.easeOut(M.span(t, K.panel + 200 + i * 110, K.panel + 520 + i * 110));
        row.style.opacity = v.toFixed(3);
        row.style.transform = `translateX(${(-10 * (1 - v)).toFixed(1)}px)`;
      });

      const mid = (r) => ({ x: r.cx - 3, y: r.cy });
      const from = (r) => ({ x: r.x - 2, y: r.cy });
      const to = (r) => ({ x: r.x + r.w - 3, y: r.cy });
      const corner = { x: g.paper.x + g.box.x - 6, y: g.paper.y + g.box.y - 6 };
      movePointer($('.pk-sdr-cursor'), M, t, [
        { p: { x: 420, y: 380 } },
        { from: 100, at: K.marker - 60, p: mid(g.at.marker) },
        { from: K.marker + 150, at: K.g1 - 40, p: from(g.marks[0]) },
        { from: K.g1, at: K.d1, p: to(g.marks[0]) },
        { from: K.d1 + 100, at: K.g2 - 40, p: from(g.marks[1]) },
        { from: K.g2, at: K.d2, p: to(g.marks[1]) },
        { from: K.d2 + 150, at: K.note - 60, p: mid(g.at.note) },
        { from: K.note + 150, at: K.spot - 60, p: { x: g.paper.x + g.jot.x, y: g.paper.y + g.jot.y + 6 } },
        { from: K.type + 1300, at: K.area - 60, p: mid(g.at.area) },
        { from: K.area + 150, at: K.g3 - 40, p: corner },
        { from: K.g3, at: K.d3, p: { x: corner.x + g.box.w + 12, y: corner.y + g.box.h + 12 } },
        { from: K.shot + 550, at: K.panel - 60, p: mid(g.at.panel) },
        { from: K.panel + 700, at: K.end - 600, p: { x: 330, y: 330 } },
      ], [K.marker, K.g1, K.g2, K.note, K.spot, K.area, K.g3, K.panel], K.end);
    }

    return { duration: K.end, poster: K.shot + 500, frame };
  });

  // ================================================================ reader-ocr
  const O = { ask: 500, click: 1900, scan: 2100, done: 5600, closed: 5900, find: 6900, type: 7300, next: 9000, end: 10900 };
  const NEEDLE = 'energy';
  const SCAN = ['Osmosis moves water across a membrane,', 'from the weaker solution to the stronger.', 'It is passive and needs no energy.', 'Active transport is the opposite: it uses', 'energy from ATP to move ions uphill.', 'Root cells spend much of their energy', 'on it to take minerals from the soil.'];

  Show.define('reader-ocr', (host, { motion: M }) => {
    host.classList.add('pk-sdr');
    host.innerHTML = appHtml(readerHtml({
      name: 'Biology handout (scanned).pdf', full: true, badge: '1 / 3',
      notice: `<div class="pk-sdr-notice"><div><span></span><b>Make text selectable</b></div></div>
        <div class="pk-sdr-find"><div><span class="pk-sdr-field"></span><small></small>${tool('up')}${tool('down')}${tool('close')}</div></div>`,
      body: `<article class="pk-sdr-page is-scan"><div class="pk-sdr-ink"><h4>Cell transport</h4>${SCAN.map((s) => `<p><span>${s.replace(NEEDLE, `<mark>${NEEDLE}</mark>`)}</span></p>`).join('')}</div><i class="pk-sdr-beam"></i></article>`,
    }), 'is-full');
    const $ = (s) => host.querySelector(s);
    const app = $('.pk-sdr-app');
    const page = $('.pk-sdr-page');
    const lines = [...host.querySelectorAll('.pk-sdr-ink h4, .pk-sdr-ink p > span')];
    const marks = [...host.querySelectorAll('mark')];
    const notice = $('.pk-sdr-notice');
    const find = $('.pk-sdr-find');
    const beam = $('.pk-sdr-beam');
    const button = $('.pk-sdr-notice b');
    const geometry = measured(() => {
      const was = notice.style.height;
      notice.style.height = '34px';
      const press = placeOf(button, app);
      notice.style.height = was;
      return {
        ready: page.offsetHeight > 0, press, search: placeOf($('[data-tool="search"]'), app), down: placeOf($('.pk-sdr-find [data-tool="down"]'), app),
        height: page.offsetHeight, at: lines.map((l) => placeOf(l, page).cy),
      };
    });

    function frame(t) {
      const g = geometry();
      const reading = t >= O.click;
      const k = M.span(t, O.scan, O.done);
      const open = M.easeOut(M.span(t, O.ask, O.ask + 260)) * (1 - M.easeOut(M.span(t, O.closed, O.closed + 240)));
      notice.style.height = `${(34 * open).toFixed(1)}px`;
      setText($('.pk-sdr-notice span'), !reading ? 'This looks like a scan, so its text cannot be selected or searched yet.'
        : t < O.done ? `Reading text: ${Math.min(2, Math.floor(k * 3))} of 3 pages` : 'Reading text: 3 of 3 pages');
      button.style.visibility = reading ? 'hidden' : '';

      // A light goes down the page; each line it passes is found.
      const y = M.lerp(-30, g.height + 10, M.easeInOut(k));
      beam.style.display = k > 0 && k < 1 ? '' : 'none';
      beam.style.transform = `translateY(${y.toFixed(1)}px)`;
      lines.forEach((line, i) => {
        const seen = k > 0 && y > g.at[i] ? 1 : 0;
        line.style.setProperty('--seen', `${seen * (100 - 100 * M.span(t, O.done, O.done + 600)).toFixed(0)}%`);
      });

      // Now its words can be found.
      find.style.height = `${(34 * M.easeOut(M.span(t, O.find, O.find + 220))).toFixed(1)}px`;
      const words = typed(NEEDLE, t, O.type, 90);
      setText($('.pk-sdr-field'), words + (t < O.next && Math.floor(t / 500) % 2 ? '|' : ''));
      const hit = words === NEEDLE;
      const on = t >= O.next ? 1 : 0;
      setText($('.pk-sdr-find small'), hit ? `${on + 1} of ${marks.length}` : '');
      marks.forEach((m, i) => {
        m.classList.toggle('is-hit', hit);
        m.classList.toggle('is-now', hit && i === on);
      });

      movePointer($('.pk-sdr-cursor'), M, t, [
        { p: { x: 470, y: 360 } },
        { from: O.ask + 300, at: O.click - 80, p: { x: g.press.cx, y: g.press.cy } },
        { from: O.click + 300, at: O.scan + 1100, p: { x: 610, y: 330 } },
        { from: O.closed + 150, at: O.find - 80, p: { x: g.search.cx - 3, y: g.search.cy } },
        { from: O.type + 700, at: O.next - 80, p: { x: g.down.cx - 3, y: g.down.cy + 34 } },
        { from: O.next + 500, at: O.end - 500, p: { x: 610, y: 300 } },
      ], [O.click, O.find, O.next], O.end);
    }

    return { duration: O.end, poster: O.scan + 1900, frame };
  });
})(typeof window !== 'undefined' ? window : globalThis);
