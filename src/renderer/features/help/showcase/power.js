// Docs demos for the "power" pages. Built on features/help/showcase/stage.js, drawn from the app's own parts.
//   spotlight-plus: Spotlight opens over Today, a one-line +task is typed and the real parser (spotlightParser.js)
//     fills the preview as you type, drawn by Spotlight's own row renderer (features/spotlight/view.js). Enter adds
//     it, a toast confirms and the task lands on Today. A second pass runs the is:overdue filter.
//   mcp-connect: a generic AI app connects to PolyKit's local MCP server, is asked what is due, calls the real
//     read-only tool (polykit_moodle_courses, action "dashboard") and answers from that data.
(function attachHelpShowcase_power(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  // ---------------------------------------------------------------- shared bits
  const CURSOR = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg>';
  const SEARCH_ICON = '<svg class="spotlight-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>';
  const SPARKS = 7;
  const pad = (n) => String(n).padStart(2, '0');
  const isoDay = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  const escText = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** Top-left, size and centre of `el` on the stage (offsets ignore the player's scale). */
  function boxOf(el, stop) {
    if (!el || !el.offsetWidth) return null;
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== stop; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight, cx: x + el.offsetWidth / 2, cy: y + el.offsetHeight / 2 };
  }

  /** Characters of a text typed by time t (one every `per` ms from `from`). */
  const typedCount = (t, from, len, per) => (t < from ? 0 : Math.min(len, Math.floor((t - from) / per) + 1));

  /** A small burst of sparks from point `at`, a pure function of the time since `t0`. */
  function drawSparks(els, t, t0, at, M) {
    const u = (t - t0) / 760;
    els.forEach((el, i) => {
      if (!at || u < 0 || u > 1) { el.style.opacity = '0'; return; }
      const a = (i / els.length) * Math.PI * 2 + 0.4;
      const d = 16 + 26 * M.easeOut(u) * (i % 2 ? 1 : 0.7);
      const s = (1 - u) * (i % 2 ? 1 : 0.7);
      el.style.opacity = String((1 - u) * 0.95);
      el.style.transform = `translate(${(at.x + Math.cos(a) * d * 1.6).toFixed(1)}px, ${(at.y + Math.sin(a) * d * 0.7).toFixed(1)}px) scale(${s.toFixed(3)}) rotate(45deg)`;
    });
  }

  /** The pointer: placed, pressed and its click ring, all drawn from time alone. */
  function drawCursor(el, ring, p, t, clicks, opacity) {
    const pressed = clicks.some((c) => t >= c && t < c + 110);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
    el.style.opacity = String(opacity);
    const since = clicks.map((c) => t - c).find((d) => d >= 0 && d < 380);
    if (since == null) ring.style.opacity = '0';
    else {
      const u = since / 380;
      ring.style.opacity = String(0.9 * (1 - u));
      ring.style.transform = `scale(${(0.3 + 1.1 * u).toFixed(3)})`;
    }
  }

  /** Writes a value to the DOM only when it changed since the last frame. */
  function memo(shown, key, value, apply) {
    if (shown[key] === value) return;
    shown[key] = value;
    apply(value);
  }

  // ================================================================ spotlight-plus
  Show.define('spotlight-plus', (host, ctx) => {
    const { motion: M } = ctx;
    const esc = ctx.esc || escText;
    const Parser = pkRoot.PolyKitSpotlight;
    const View = pkRoot.PolyKitSpotlightView;
    const Keys = pkRoot.PolyKitShortcutState;
    const Platform = pkRoot.PolyKitPlatform;
    // The user's own key for Spotlight, formatted for their OS; none at all when they unbound it.
    const openKey = Keys
      ? (Keys.binding('nav.spotlight') ? Keys.label('nav.spotlight') : '')
      : (Platform ? Platform.formatShortcut('Mod+K', ctx.platform) : '');

    const CMD = '+task IT6012 lab report fri 2pm !high';
    const FILTER = 'is:overdue';
    const CHAR = 56;
    const CHAR2 = 70;
    const COURSES = [
      { shortname: 'IT6012', fullname: 'IT6012 Web Development' },
      { shortname: 'IT6024', fullname: 'IT6024 Cloud Systems' },
      { shortname: 'IT6030', fullname: 'IT6030 Data Security' },
    ];
    const T = {
      click1: 950, open1: 1000, type1: 1400, enter: 4700, close1: 4880, toast: 4950, row: 5000, toastEnd: 7000,
      key2: 7300, open2: 7380, type2: 7700, rows: 8500, down: 9500, close2: 10600, end: 11400,
    };
    T.typed1 = T.type1 + (CMD.length - 1) * CHAR;
    const BEAT2 = 6400;

    // ---------------------------------------------------------------- the preview, built as Spotlight builds it
    function previewItem(text) {
      const cmd = Parser ? Parser.detectSpotlightCommand(text) : (text.startsWith('+task') ? { kind: 'task', body: text.slice(5) } : null);
      if (!cmd || cmd.kind !== 'task') return null;
      const p = Parser
        ? Parser.parseSpotlightTaskInput(cmd.body, { forceExam: cmd.forceExam, courses: COURSES })
        : { title: 'Lab report', courseCode: 'IT6012', courseName: 'IT6012 Web Development', dueDate: isoDay(5), dueTime: '14:00', priority: 'high', isExam: false };
      const hasTitle = Boolean(p.title);
      const chips = [];
      const keys = [];
      if (p.courseCode) { chips.push({ text: p.courseCode, cls: 'pill-accent' }); keys.push('course'); }
      if (p.dueDate) {
        chips.push({ text: `Due ${p.dueDate}${p.dueTime ? ` · ${p.dueTime}` : ''}`, cls: 'pill-neutral' });
        keys.push(p.dueTime ? 'time' : 'due');
      } else if (p.dueTime) {
        chips.push({ text: `At ${p.dueTime}`, cls: 'pill-neutral' });
        keys.push('time');
      }
      chips.push({ text: `Priority: ${p.priority.charAt(0).toUpperCase() + p.priority.slice(1)}`, cls: p.priority === 'high' ? 'pill-urgent' : 'pill-neutral' });
      keys.push(`prio-${p.priority}`);
      return {
        parsed: p,
        keys,
        item: {
          kind: 'cmd-preview',
          badge: p.isExam ? 'EXAM' : 'TASK',
          badgeClass: p.isExam ? 'pill-urgent' : 'pill-submitted',
          subBadge: p.examDetectedBy === 'keyword' ? 'Auto-detected Exam' : p.examDetectedBy === 'command' ? 'Forced Exam' : 'Personal Task',
          enterHint: hasTitle ? 'Enter ↵ to Create' : 'Type task details...',
          title: hasTitle ? p.title : 'Type task details (title, course, due date/time, priority)',
          label: p.title || 'New Task',
          chips,
          footer: hasTitle
            ? (p.courseName ? `Matched course: ${p.courseName}` : 'Ready to add to Tasks & Calendar')
            : 'Examples: "+task IT7001 midterm Friday 2pm !high" or "+ database revision tomorrow"',
          edit: true,
        },
      };
    }
    const render = (items, active = 0) => (View && items.length ? View.resultsHtml({ items, activeIdx: active, emptyMessage: '', esc }) : '');

    // Every typed prefix, worked out once: its rows, and when each chip first showed up.
    const steps = [];
    const born = {};
    for (let n = 0; n <= CMD.length; n++) {
      const pv = previewItem(CMD.slice(0, n));
      steps.push({ html: pv ? render([pv.item]) : '', keys: pv ? pv.keys : [] });
      (pv ? pv.keys : []).forEach((k) => { if (born[k] == null) born[k] = T.type1 + (n - 1) * CHAR; });
    }
    const final = previewItem(CMD);
    const task = final ? final.parsed : { title: 'Lab report', courseCode: 'IT6012', dueDate: isoDay(5), dueTime: '14:00' };
    const dueDay = task.dueDate ? new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(new Date(`${task.dueDate}T12:00`)) : '';
    const overdue = [
      { badge: 'Task', label: 'Read chapter 4 notes', sub: `Task · ${isoDay(-3)}` },
      { badge: 'Assignment', label: 'IT6030: Packet capture lab', sub: `${isoDay(-1)} 23:59` },
    ];
    const overdueHtml = [render(overdue, 0), render(overdue, 1)];

    // ---------------------------------------------------------------- the scene
    const kicker = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase();
    host.classList.add('pk-sdp-spot');
    host.innerHTML = `
      <div class="pk-sdp-app">
        <div class="pk-sdp-side"><img src="../../assets/icon.png" alt="" /><i class="is-on"></i><i></i><i></i><i></i><i></i><i></i></div>
        <div class="pk-sdp-top">
          <b>Today</b>
          <span class="btn btn-sm toolbar-search-btn pk-sdp-search">${SEARCH_ICON.replace('spotlight-search-icon', 'toolbar-search-icon')}<span class="toolbar-search-label">Search</span>${openKey ? `<span class="kbd">${esc(openKey)}</span>` : ''}</span>
          <i></i><i></i><i></i>
        </div>
        <div class="pk-sdp-main">
          <div class="pk-sdp-kicker">${esc(kicker)}</div>
          <div class="pk-sdp-hello">Good evening</div>
          <div class="pk-sdp-tiles">
            <div><span>DUE THIS WEEK</span><b class="pk-sdp-due">4</b></div>
            <div><span>OVERDUE</span><b class="is-red">2</b></div>
            <div><span>NEXT CLASS</span><b>IT6012</b></div>
          </div>
          <div class="pk-sdp-card">
            <div class="pk-sdp-card-h">Tasks</div>
            <div class="pk-sdp-list">
              <div class="pk-sdp-row is-new"><i></i><span>${esc(task.title)}</span><em class="pill pill-accent mono">${esc(task.courseCode || '')}</em><small>${esc(`${dueDay} ${task.dueTime || ''}`.trim())}</small></div>
              <div class="pk-sdp-row"><i></i><span>Read chapter 4 notes</span><em class="pill pill-neutral mono">IT6024</em><small class="is-red">Overdue</small></div>
              <div class="pk-sdp-row"><i></i><span>Subnetting practice set</span><em class="pill pill-neutral mono">IT6030</em><small>Tomorrow</small></div>
              <div class="pk-sdp-row"><i></i><span>Book a group study room</span><em class="pill pill-neutral mono">IT6012</em><small>Thu</small></div>
            </div>
          </div>
        </div>
      </div>
      <div class="pk-sdp-dim"></div>
      <div class="pk-sdp-sheet">
        <div class="spotlight-modal">
          <div class="spotlight-input-row">
            ${SEARCH_ICON}
            <div class="spotlight-input pk-sdp-input"><span class="pk-sdp-typed"></span><i class="pk-sdp-caret"></i><span class="pk-sdp-ph">Search PolyKit, or type +task / +note / +pomo...</span></div>
            <span class="btn btn-xs spotlight-filter-btn"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/></svg><span>Filter</span></span>
          </div>
          <div class="spotlight-results pk-sdp-results"></div>
        </div>
      </div>
      <div class="pk-sdp-keycap"><span class="kbd"></span></div>
      <div class="pk-sdp-toast"></div>
      ${'<span class="pk-sdp-spark"></span>'.repeat(SPARKS)}
      <div class="pk-sdp-cursor">${CURSOR}<span class="pk-sdp-ring"></span></div>`;

    const $ = (sel) => host.querySelector(sel);
    const searchBtn = $('.pk-sdp-search');
    const dim = $('.pk-sdp-dim');
    const sheet = $('.pk-sdp-sheet');
    const modal = $('.spotlight-modal');
    const input = $('.pk-sdp-input');
    const typed = $('.pk-sdp-typed');
    const results = $('.pk-sdp-results');
    const keycap = $('.pk-sdp-keycap');
    const keyText = keycap.firstElementChild;
    const toast = $('.pk-sdp-toast');
    const newRow = $('.pk-sdp-row.is-new');
    const list = $('.pk-sdp-list');
    const dueEl = $('.pk-sdp-due');
    const sparks = [...host.querySelectorAll('.pk-sdp-spark')];
    const cursorEl = $('.pk-sdp-cursor');
    const ringEl = $('.pk-sdp-ring');
    toast.textContent = `Task created: ${task.title}${task.courseCode ? ` (${task.courseCode})` : ''}`;

    const shown = {};
    let boxes = null;
    function measure() {
      if (!boxes) {
        const s = boxOf(searchBtn, host);
        const l = boxOf(list, host);
        boxes = { search: s ? { x: s.x + 22, y: s.cy } : { x: 560, y: 22 }, list: l || { x: 90, y: 250 } };
      }
      return boxes;
    }

    function cursorAt(t) {
      const { search } = measure();
      const start = { x: 600, y: 330 };
      const park = { x: 668, y: 418 };
      if (t < T.click1) return M.mixP(start, search, M.easeInOut(M.span(t, 120, T.click1 - 60)));
      if (!openKey && t >= T.key2 - 900) {
        // No key bound: the pointer opens Spotlight the second time too.
        if (t < T.key2) return M.mixP(park, search, M.easeInOut(M.span(t, T.key2 - 900, T.key2 - 60)));
        return M.mixP(search, park, M.easeInOut(M.span(t, T.key2 + 250, T.key2 + 1000)));
      }
      return M.mixP(search, park, M.easeInOut(M.span(t, T.click1 + 250, T.click1 + 1000)));
    }

    function frame(t) {
      const beat2 = t >= BEAT2;
      // Spotlight in and out
      const k = beat2
        ? Math.min(M.easeOut(M.span(t, T.open2, T.open2 + 180)), 1 - M.span(t, T.close2, T.close2 + 150))
        : Math.min(M.easeOut(M.span(t, T.open1, T.open1 + 180)), 1 - M.span(t, T.close1, T.close1 + 150));
      sheet.style.opacity = k.toFixed(3);
      dim.style.opacity = k.toFixed(3);
      modal.style.transform = `scale(${(0.97 + 0.03 * k).toFixed(4)})`;

      // What is typed, and what Spotlight shows for it
      const n = beat2 ? typedCount(t, T.type2, FILTER.length, CHAR2) : typedCount(t, T.type1, CMD.length, CHAR);
      const text = (beat2 ? FILTER : CMD).slice(0, n);
      memo(shown, 'text', text, (v) => { typed.textContent = v; input.classList.toggle('has-text', Boolean(v)); });
      const typing = beat2 ? t >= T.type2 && n < FILTER.length : t >= T.type1 && n < CMD.length;
      input.classList.toggle('is-blink', !typing && Math.floor(t / 530) % 2 === 1);
      let html = steps[n].html;
      if (beat2) html = n === FILTER.length && t >= T.rows ? overdueHtml[t >= T.down ? 1 : 0] : '';
      memo(shown, 'html', html, (v) => { results.innerHTML = v; results.classList.toggle('has-rows', Boolean(v)); });

      if (!beat2) {
        // A chip pops in when the parser recognises its part, and the chips are swept once before Enter.
        const keys = steps[n].keys;
        results.querySelectorAll('.spotlight-cmd-chips .pill').forEach((chip, i) => {
          const b = born[keys[i]];
          const since = b == null ? 9999 : t - b;
          const s = since < 0 ? 1 : 0.55 + 0.45 * M.spring(since, { stiffness: 260, damping: 13 });
          chip.style.transform = `scale(${s.toFixed(4)})`;
          const sweep = T.typed1 + 200 + i * 220;
          chip.classList.toggle('pk-sdp-lit', (since >= 0 && since < 520) || (t >= sweep && t < sweep + 360));
        });
        const card = results.querySelector('.is-cmd-preview');
        if (card) {
          card.style.transform = t >= T.enter && t < T.enter + 140 ? 'scale(0.985)' : '';
          card.classList.toggle('pk-sdp-go', t >= T.enter - 40);
        }
      } else {
        results.querySelectorAll('.spotlight-item').forEach((row, i) => {
          const u = M.easeOut(M.span(t, T.rows + i * 110, T.rows + i * 110 + 260));
          row.style.opacity = u.toFixed(3);
          row.style.transform = `translateY(${((1 - u) * 6).toFixed(2)}px)`;
        });
      }

      // A keycap for each key press: Enter to create, then the open-Spotlight key
      const capAt = beat2 ? T.key2 : T.enter;
      const capLabel = beat2 ? openKey : 'Enter ↵';
      const ck = capLabel ? Math.min(M.easeOut(M.span(t, capAt - 120, capAt + 40)), 1 - M.span(t, capAt + 560, capAt + 760)) : 0;
      memo(shown, 'cap', capLabel, (v) => { keyText.textContent = v; });
      keycap.style.opacity = ck.toFixed(3);
      const down = t >= capAt && t < capAt + 130;
      keycap.style.transform = `translate(-50%, ${((1 - ck) * 10).toFixed(2)}px) scale(${down ? 0.92 : 1})`;
      keycap.classList.toggle('is-down', down);

      // The toast, and the new task on Today
      const tk = Math.min(M.easeOut(M.span(t, T.toast, T.toast + 260)), 1 - M.span(t, T.toastEnd, T.toastEnd + 220));
      toast.style.opacity = tk.toFixed(3);
      toast.style.transform = `translateY(${((1 - tk) * 10).toFixed(2)}px)`;
      const rk = t < T.row ? 0 : Math.min(1, M.spring(t - T.row, { stiffness: 190, damping: 17 }));
      newRow.style.height = `${(34 * rk).toFixed(2)}px`;
      newRow.style.opacity = M.span(t, T.row + 80, T.row + 320).toFixed(3);
      newRow.style.setProperty('--glow', (t < T.row ? 0 : 1 - M.span(t, T.row + 500, T.row + 2200)).toFixed(3));
      memo(shown, 'due', t >= T.row ? '5' : '4', (v) => { dueEl.textContent = v; });
      dueEl.style.transform = `scale(${(1 + 0.22 * Math.sin(Math.PI * M.span(t, T.row, T.row + 420))).toFixed(3)})`;
      const lb = measure().list;
      drawSparks(sparks, t, T.row + 120, { x: lb.x + 150, y: lb.y + 17 }, M);

      // The pointer opens Spotlight, then steps aside for the keyboard
      const clicks = openKey ? [T.click1] : [T.click1, T.key2];
      drawCursor(cursorEl, ringEl, cursorAt(t), t, clicks, M.clamp01(t / 300) * (1 - M.span(t, T.end - 500, T.end)));
    }

    function reset() {
      Object.keys(shown).forEach((key) => { delete shown[key]; });
      boxes = null;
    }

    return { duration: T.end, poster: T.typed1 + 1080, frame, reset }; // the full preview, before Enter
  });

  // ================================================================ mcp-connect
  Show.define('mcp-connect', (host, ctx) => {
    const { motion: M } = ctx;
    const esc = ctx.esc || escText;
    const Icons = pkRoot.PolyKitHelpIcons;
    const icon = (name, size) => (Icons ? Icons.svg(name, size) : '');

    const ASK = 'What is due this week?';
    const CHAR = 48;
    const T = {
      link: 500, linked: 1150, type: 1500, click: 2780, sent: 2830, call: 3250, out: 3350, hit: 3850, back: 4300,
      done: 4800, answer: 5100, rows: [5900, 6350, 6800], tip: 7300, source: 8300, end: 10000,
    };
    const INTRO = 'You have 3 assignments due this week:';
    const TIP = 'Start with the IT6012 lab report. It is due first.';
    const DUE = [
      ['IT6012', 'Lab 4 report', 'Thu 23:59'],
      ['IT6024', 'Cloud cost worksheet', 'Fri 12:00'],
      ['IT6030', 'Risk register draft', 'Sun 23:59'],
    ];
    const toolCount = pkRoot.PolyKitMcpCatalog?.MCP_TOOL_COUNT || 10;
    const mcpPort = pkRoot.PolyKitProjectMeta?.DEFAULT_MCP_PORT || 7799;
    const allTools = (pkRoot.PolyKitMcpCatalog?.MCP_TOOLS || []).map((t) => t.name);
    const TOOLS = ['polykit_moodle_courses', 'polykit_moodle_assignments', 'polykit_timetable', 'polykit_notes_write', 'polykit_study_decks']
      .filter((name) => !allTools.length || allTools.includes(name));
    const remainingTools = Math.max(0, toolCount - TOOLS.length);

    // The wire between the two windows (stage px), a cubic curve.
    const A = { x: 352, y: 50 };
    const B = { x: 432, y: 118 };
    const C1 = { x: 398, y: 50 };
    const C2 = { x: 386, y: 118 };
    const WIRE = `M ${A.x} ${A.y} C ${C1.x} ${C1.y}, ${C2.x} ${C2.y}, ${B.x} ${B.y}`;
    const wireAt = (u) => {
      const v = 1 - u;
      return {
        x: v * v * v * A.x + 3 * v * v * u * C1.x + 3 * v * u * u * C2.x + u * u * u * B.x,
        y: v * v * v * A.y + 3 * v * v * u * C1.y + 3 * v * u * u * C2.y + u * u * u * B.y,
      };
    };

    host.classList.add('pk-sdp-mcp');
    host.innerHTML = `
      <div class="pk-sdp-bg"></div>
      <svg class="pk-sdp-wire" viewBox="0 0 720 450" aria-hidden="true">
        <path class="pk-sdp-wire-base" d="${WIRE}" />
        <path class="pk-sdp-wire-live" d="${WIRE}" pathLength="100" />
      </svg>
      <span class="pk-sdp-wire-tag">MCP</span>
      <span class="pk-sdp-pulse"></span>
      <div class="pk-sdp-ai">
        <div class="pk-sdp-ai-head">
          <span class="pk-sdp-ai-logo"><i></i><i></i><i></i></span>
          <b>AI assistant</b>
          <span class="pk-sdp-conn"><i></i><span>PolyKit</span><em></em></span>
        </div>
        <div class="pk-sdp-chat">
          <div class="pk-sdp-msg">${esc(ASK)}</div>
          <div class="pk-sdp-call">
            <div class="pk-sdp-call-h">${icon('tools', 13)}<code>polykit_moodle_courses</code><span class="pk-sdp-call-state"></span></div>
            <div class="pk-sdp-call-args"><code>{ "action": "dashboard" }</code><span>Read only</span></div>
          </div>
          <div class="pk-sdp-answer">
            <p class="pk-sdp-intro"></p>
            <ul>${DUE.map(([c, n, d]) => `<li><em class="pill pill-accent mono">${esc(c)}</em><span>${esc(n)}</span><small>${esc(d)}</small></li>`).join('')}</ul>
            <p class="pk-sdp-tip"></p>
            <div class="pk-sdp-source">${icon('bridge', 12)}<span>From PolyKit · Moodle dashboard</span></div>
          </div>
        </div>
        <div class="pk-sdp-compose"><span class="pk-sdp-typed"></span><i class="pk-sdp-caret"></i><span class="pk-sdp-ph">Ask anything</span><span class="pk-sdp-send">${icon('arrowRight', 14)}</span></div>
      </div>
      <div class="pk-sdp-pk">
        <div class="pk-sdp-pk-head"><img src="../../assets/icon.png" alt="" /><b>AI Integration &amp; MCP</b></div>
        <div class="pk-sdp-pk-row"><span>Local Bridge</span><i class="pk-sdp-switch"></i></div>
        <div class="pk-sdp-pk-row"><span class="pill pill-submitted mono">Running · :${mcpPort}</span></div>
        <div class="pk-sdp-pk-row is-stack"><small>Last client request</small><b class="pk-sdp-last"></b></div>
        <div class="pk-sdp-pk-tools">
          <small>Inspect Tools</small>
          ${TOOLS.map((name, i) => `<div class="pk-sdp-tool${i ? '' : ' is-target'}"><code>${esc(name)}</code></div>`).join('')}
          ${remainingTools ? `<div class="pk-sdp-tool is-more"><span>and ${remainingTools} more</span></div>` : ''}
        </div>
      </div>
      ${'<span class="pk-sdp-spark"></span>'.repeat(SPARKS)}
      <div class="pk-sdp-cursor">${CURSOR}<span class="pk-sdp-ring"></span></div>`;

    const $ = (sel) => host.querySelector(sel);
    const live = $('.pk-sdp-wire-live');
    const tag = $('.pk-sdp-wire-tag');
    const pulse = $('.pk-sdp-pulse');
    const conn = $('.pk-sdp-conn');
    const connText = conn.querySelector('em');
    const me = $('.pk-sdp-msg');
    const call = $('.pk-sdp-call');
    const callState = $('.pk-sdp-call-state');
    const answer = $('.pk-sdp-answer');
    const intro = $('.pk-sdp-intro');
    const rows = [...host.querySelectorAll('.pk-sdp-answer li')];
    const tip = $('.pk-sdp-tip');
    const source = $('.pk-sdp-source');
    const compose = $('.pk-sdp-compose');
    const typed = compose.querySelector('.pk-sdp-typed');
    const send = $('.pk-sdp-send');
    const last = $('.pk-sdp-last');
    const target = $('.pk-sdp-tool.is-target');
    const sparks = [...host.querySelectorAll('.pk-sdp-spark')];
    const cursorEl = $('.pk-sdp-cursor');
    const ringEl = $('.pk-sdp-ring');

    const shown = {};
    let sendBox = null;
    const reveal = (el, t, at, dy) => {
      const u = M.easeOut(M.span(t, at, at + 320));
      el.style.opacity = u.toFixed(3);
      el.style.transform = `translateY(${((1 - u) * dy).toFixed(2)}px)`;
    };

    function cursorAt(t) {
      if (!sendBox) sendBox = boxOf(send, host) || { cx: 330, cy: 400 };
      const start = { x: 250, y: 300 };
      const p = { x: sendBox.cx - 2, y: sendBox.cy - 2 };
      const park = { x: 230, y: 425 };
      if (t < T.click) return M.mixP(start, p, M.easeInOut(M.span(t, T.type + 500, T.click - 60)));
      return M.mixP(p, park, M.easeInOut(M.span(t, T.click + 300, T.click + 1100)));
    }

    function frame(t) {
      // The link: the wire draws from the AI app to PolyKit, and the connector turns green
      live.style.strokeDashoffset = (100 - 100 * M.easeInOut(M.span(t, T.link, T.linked))).toFixed(2);
      tag.style.opacity = M.span(t, T.linked - 150, T.linked + 150).toFixed(3);
      const linked = t >= T.linked;
      memo(shown, 'linked', linked, (v) => {
        conn.classList.toggle('is-on', v);
        connText.textContent = v ? `${toolCount} tools` : 'Connecting…';
        last.textContent = v ? 'Just now' : 'Never';
        last.classList.toggle('is-fresh', v);
      });

      // The question, typed and sent
      const n = t >= T.sent ? 0 : typedCount(t, T.type, ASK.length, CHAR);
      memo(shown, 'typed', ASK.slice(0, n), (v) => { typed.textContent = v; compose.classList.toggle('has-text', Boolean(v)); });
      compose.classList.toggle('is-blink', (t < T.type || t >= T.sent) && Math.floor(t / 530) % 2 === 1);
      send.classList.toggle('is-ready', n > 0);
      const mk = t < T.sent ? 0 : Math.min(1, M.spring(t - T.sent, { stiffness: 220, damping: 16 }));
      me.style.opacity = M.clamp01(mk * 1.4).toFixed(3);
      me.style.transform = `translateY(${((1 - mk) * 14).toFixed(2)}px) scale(${(0.94 + 0.06 * mk).toFixed(4)})`;

      // The tool call: out along the wire, the tool lights up in PolyKit, and the data comes back
      reveal(call, t, T.call, 8);
      const state = t < T.call ? '' : t < T.done ? 'Running…' : 'Done';
      memo(shown, 'state', state, (v) => { callState.textContent = v; call.classList.toggle('is-done', v === 'Done'); });
      call.classList.toggle('is-busy', t >= T.call && t < T.done);
      let p = null;
      if (t >= T.out && t < T.hit) p = wireAt(M.easeInOut(M.span(t, T.out, T.hit)));
      else if (t >= T.back && t < T.done) p = wireAt(1 - M.easeInOut(M.span(t, T.back, T.done)));
      pulse.style.opacity = p ? '1' : '0';
      if (p) pulse.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      pulse.classList.toggle('is-back', t >= T.back);
      target.style.setProperty('--glow', (t < T.hit ? 0 : 1 - M.span(t, T.done + 200, T.done + 1400)).toFixed(3));
      last.style.transform = `scale(${(1 + 0.12 * Math.sin(Math.PI * M.span(t, T.hit, T.hit + 360))).toFixed(3)})`;

      // The answer, streamed in from PolyKit's data
      answer.style.opacity = t >= T.answer ? '1' : '0';
      memo(shown, 'intro', INTRO.slice(0, typedCount(t, T.answer, INTRO.length, 22)), (v) => { intro.textContent = v; });
      rows.forEach((row, i) => reveal(row, t, T.rows[i], 6));
      memo(shown, 'tip', TIP.slice(0, typedCount(t, T.tip, TIP.length, 20)), (v) => { tip.textContent = v; });
      reveal(source, t, T.source, 4);

      drawSparks(sparks, t, T.linked, B, M);
      drawCursor(cursorEl, ringEl, cursorAt(t), t, [T.click], M.span(t, T.type + 400, T.type + 700) * (1 - M.span(t, T.end - 500, T.end)));
    }

    function reset() {
      Object.keys(shown).forEach((key) => { delete shown[key]; });
      sendBox = null;
    }

    return { duration: T.end, poster: 8700, frame, reset };
  });

  // ================================================================ shortcut-rebind
  // Settings → Keyboard Shortcuts (features/settings/shortcuts.js, 64-shortcuts.css, drawn with its own classes):
  // New task is selected, a combination already used by Daily Review is pressed, the conflict is named, and Replace
  // moves the keys over. Keys are the platform's defaults (shared/shortcuts.js), written the way that OS writes them.
  const SK = { click: 950, k1: 1750, k2: 2100, k3: 2500, replace: 4500, end: 7400 };

  Show.define('shortcut-rebind', (host, ctx) => {
    const { motion: M } = ctx;
    const esc = ctx.esc || escText;
    const Sc = pkRoot.PolyKitShortcuts;
    const Platform = pkRoot.PolyKitPlatform;
    const mac = ctx.platform === 'darwin';
    const plat = ctx.platform || (mac ? 'darwin' : 'win32');
    const keyOf = (id, fallback) => {
      const a = Sc?.getAction(id);
      return (a && (mac ? a.defaults.mac : a.defaults.win)) || fallback;
    };
    const fmt = (part) => (Sc ? Sc.format(part, plat) : part);
    const caps = (accel) => String(accel).split('+').filter(Boolean).map((p) => `<kbd class="kbd pk-sc-key">${esc(fmt(p))}</kbd>`).join('');
    const del = Platform?.deleteKeyName ? Platform.deleteKeyName(plat) : 'Backspace';
    const TASK = keyOf('general.newTask', 'Mod+Shift+N');
    const REVIEW = keyOf('study.dailyReview', 'Mod+Shift+D');
    const parts = REVIEW.split('+');
    const RESET = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>';
    const row = (key, name, desc, accel, extra = '') => `
      <li class="pk-sc-row" data-sk="${key}">
        <div class="pk-sc-text"><div class="pk-sc-name">${name}${extra}</div>${desc ? `<div class="pk-sc-desc">${desc}</div>` : ''}</div>
        <div class="pk-sc-controls"><span class="btn btn-ghost btn-xs pk-sdk-reset">${RESET}</span><span class="pk-sc-binding">${caps(accel)}</span></div>
      </li>`;
    host.classList.add('pk-shortcuts', 'pk-sdk');
    host.innerHTML = `
      <div class="pk-sdk-world">
        <div class="sheet pk-sc-sheet pk-sdk-sheet">
          <div class="pk-sc-head"><div class="pk-sc-intro">
            <h2 class="pk-sc-title">Keyboard Shortcuts</h2>
            <div class="pk-sc-sub">Select a key combination to change it.</div>
          </div><span class="btn btn-ghost btn-sm">×</span></div>
          <div class="input pk-sc-filter pk-sdk-filter">Filter shortcuts by name or key…</div>
          <div class="pk-sdk-list">
            <div class="pk-sdk-sec">Study Hub and Pomodoro</div>
            <ul>
              ${row('review', 'Daily Review', 'Open the Study Hub review queue.', REVIEW)}
            </ul>
            <div class="pk-sdk-sec">General</div>
            <ul>
              ${row('task', 'New task', '', TASK)}
              ${row('sync', 'Sync all', '', keyOf('general.sync', 'Mod+Shift+S'))}
            </ul>
          </div>
          <div class="pk-sc-foot"><div class="pk-sc-foot-left"><span class="btn btn-sm">Reset All to Defaults</span><span class="btn btn-ghost btn-sm">Pause Global</span></div><span class="btn btn-primary btn-sm">Done</span></div>
        </div>
        <div class="pk-sdk-keys">${parts.map((p) => `<kbd class="kbd pk-sdk-cap">${esc(fmt(p))}</kbd>`).join('')}</div>
        ${'<span class="pk-sdp-spark"></span>'.repeat(SPARKS)}
        <div class="pk-sdp-cursor">${CURSOR}<span class="pk-sdp-ring"></span></div>
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sdk-world');
    const rowTask = $('[data-sk="task"]');
    const rowReview = $('[data-sk="review"]');
    const taskBinding = rowTask.querySelector('.pk-sc-binding');
    const reviewBinding = rowReview.querySelector('.pk-sc-binding');
    const taskReset = rowTask.querySelector('.pk-sdk-reset');
    const reviewReset = rowReview.querySelector('.pk-sdk-reset');
    const note = host.ownerDocument.createElement('div');
    note.style.display = 'none';
    rowTask.appendChild(note);
    const keyCaps = [...host.querySelectorAll('.pk-sdk-cap')];
    const sparks = [...host.querySelectorAll('.pk-sdp-spark')];
    const cursorEl = $('.pk-sdp-cursor');
    const ring = $('.pk-sdp-ring');
    const shown = {};

    // What the row and its note show at t, as the real recorder renders them.
    const NOTE_REC = `<span>Esc cancels. ${esc(del)} removes the shortcut.</span><span class="pk-sc-actions"><span class="btn btn-ghost btn-xs">Remove</span><span class="btn btn-ghost btn-xs">Cancel</span></span>`;
    const NOTE_CONFLICT = '<span>Already used by <strong>Daily Review</strong>.</span><span class="pk-sc-actions"><span class="btn btn-primary btn-xs pk-sdk-replace">Replace</span><span class="btn btn-ghost btn-xs">Cancel</span></span>';
    function stateAt(t) {
      if (t < SK.click) return 'idle';
      if (t < SK.k3) return 'rec';
      if (t < SK.replace) return 'conflict';
      return 'done';
    }

    let spots = null;
    function layout() {
      if (spots) return spots;
      spots = {
        task: boxOf(taskBinding, world) || { cx: 560, cy: 250 },
        review: boxOf(reviewBinding, world) || { cx: 560, cy: 140 },
      };
      return spots;
    }

    function frame(t) {
      const st = stateAt(t);
      const held = t < SK.k1 ? 0 : t < SK.k2 ? 1 : t < SK.k3 ? 2 : 3;
      memo(shown, 'state', st, () => {
        rowTask.classList.toggle('is-editing', st === 'rec' || st === 'conflict');
        note.className = st === 'conflict' ? 'pk-sc-note is-conflict' : 'pk-sc-note';
        note.innerHTML = st === 'rec' ? NOTE_REC : st === 'conflict' ? NOTE_CONFLICT : '';
        note.style.display = st === 'rec' || st === 'conflict' ? '' : 'none';
        reviewBinding.innerHTML = st === 'done' ? '<span class="pk-sc-unset">Not set</span>' : caps(REVIEW);
        spots = null;
      });
      memo(shown, 'held', `${st}:${held}`, () => {
        taskBinding.classList.toggle('is-recording', st === 'rec');
        taskBinding.innerHTML = st === 'idle' ? caps(TASK)
          : st === 'rec' ? (held ? caps(parts.slice(0, held).join('+')) : '<span class="pk-sc-prompt">Press keys…</span>')
            : caps(REVIEW);
      });
      const L = layout();
      const replaceBtn = note.querySelector('.pk-sdk-replace');
      const replaceAt = replaceBtn ? boxOf(replaceBtn, world) : null;
      if (replaceAt) spots.replace = replaceAt;
      const rp = spots.replace || { cx: 470, cy: 300 };

      // The row that owns the keys pulses while the conflict is shown.
      const pulse = st === 'conflict' ? 0.5 + 0.5 * Math.sin((t - SK.k3) / 230) : 0;
      rowReview.style.setProperty('--pulse', pulse.toFixed(3));
      rowReview.classList.toggle('is-owner', st === 'conflict');
      note.querySelector('.pk-sdk-replace')?.classList.toggle('is-hot', t >= SK.replace - 350);
      taskBinding.style.setProperty('--glow', (M.span(t, SK.replace + 60, SK.replace + 200) * (1 - M.span(t, SK.replace + 700, SK.replace + 1500))).toFixed(3));
      taskReset.style.opacity = st === 'done' ? M.span(t, SK.replace + 100, SK.replace + 400).toFixed(3) : '0';
      reviewReset.style.opacity = taskReset.style.opacity;
      drawSparks(sparks, t, SK.replace + 80, st === 'done' ? { x: L.task.cx, y: L.task.cy } : null, M);

      // The keys being pressed, shown big at the bottom while they are held.
      keyCaps.forEach((el, i) => {
        const at = [SK.k1, SK.k2, SK.k3][i] ?? SK.k3;
        const k = t < at ? 0 : M.clamp01(M.spring(t - at, { stiffness: 320, damping: 16 }));
        const out = M.span(t, SK.k3 + 700, SK.k3 + 1000);
        el.style.opacity = (k * (1 - out)).toFixed(3);
        el.style.transform = `translateY(${((1 - k) * 10 + (t >= at && t < at + 140 ? 2 : 0)).toFixed(1)}px)`;
      });

      // The pointer: onto New task's keys, away while typing, then onto Replace.
      let p = M.mixP({ x: 640, y: 420 }, { x: L.task.cx, y: L.task.cy }, M.easeInOut(M.span(t, 120, SK.click - 70)));
      if (t >= SK.click + 300) p = M.mixP(p, { x: L.task.cx - 210, y: L.task.cy + 100 }, M.easeInOut(M.span(t, SK.click + 300, SK.k1)));
      if (t >= SK.k3 + 500) p = M.mixP(p, { x: rp.cx, y: rp.cy }, M.easeInOut(M.span(t, SK.k3 + 500, SK.replace - 80)));
      if (t >= SK.replace + 500) p = M.mixP(p, { x: 640, y: 400 }, M.easeInOut(M.span(t, SK.replace + 500, SK.end - 400)));
      drawCursor(cursorEl, ring, p, t, [SK.click, SK.replace], M.clamp01(t / 300) * (1 - M.span(t, SK.end - 500, SK.end)));
    }

    function reset() {
      for (const k of Object.keys(shown)) delete shown[k];
      spots = null;
    }

    return { duration: SK.end, poster: SK.k3 + 450, frame, reset }; // the clash named, the keys still held
  });
})(typeof window !== 'undefined' ? window : globalThis);
