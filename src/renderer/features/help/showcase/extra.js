// More docs demos, for pages whose group file is already full. Built on features/help/showcase/stage.js and drawn
// from the app's own parts; the window, pointer and sparkle styles come from the day demos (69-help-show-day.css).
//   kip-unlock: Kip's card on Today (index.html #dash-companion-card, 14-today-companion.css, kip/scene.js). Two
//     rewards fill his XP bar, he reaches level 5 with a party and a toast, then Customize opens on Wardrobe, where
//     the Round Study Glasses (kip/data.js KIP_ACCESSORIES) have just unlocked and are put on him.
//   task-filter: the Tasks page (features/tasks.js renderTasksView, 06-tasks-calendar.css). A task is ticked off and
//     leaves Active, then the due-date filter narrows the list to what is due today and the counter says so.
(function attachHelpShowcase_extra(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  // ---------------------------------------------------------------- shared parts
  const CURSOR = '<div class="pk-sd-cursor"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg><span class="pk-sd-ring"></span></div>';
  const sparks = (n) => Array.from({ length: n }, () => '<span class="pk-sd-spark"></span>').join('');

  /** Where `el` sits on the stage (offsets ignore the player's scale and any transforms). */
  function stagePos(el, world, fallback) {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== world; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return el && el.offsetWidth ? { x: x + el.offsetWidth / 2, y: y + el.offsetHeight / 2, w: el.offsetWidth, h: el.offsetHeight } : fallback;
  }

  /** The pointer: pressed scale and a click ring, both worked out from `t` alone. */
  function drawCursor(el, M, t, p, clicks, end) {
    const pressed = clicks.some((c) => t >= c && t < c + 120);
    el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
    el.style.opacity = String(M.clamp01(t / 300) * (1 - M.span(t, end - 500, end)));
    const ring = el.lastElementChild;
    const c = clicks.find((at) => t >= at && t < at + 380);
    if (c === undefined) ring.style.opacity = '0';
    else {
      const u = (t - c) / 380;
      ring.style.opacity = (0.9 * (1 - u)).toFixed(3);
      ring.style.transform = `scale(${M.lerp(0.3, 1.4, M.easeOut(u)).toFixed(3)})`;
    }
  }

  /** A ring of small sparkles that bursts from (x, y) at `at`. */
  function sparkle(els, M, t, at, x, y, radius) {
    const d = M.span(t, at, at + 760);
    const live = t >= at && d < 1;
    els.forEach((el, i) => {
      if (!live) { el.style.opacity = '0'; return; }
      const a = (i / els.length) * Math.PI * 2 + 0.35;
      const r = radius * M.easeOut(d) * (i % 2 ? 0.78 : 1);
      el.style.opacity = (1 - d).toFixed(3);
      el.style.transform = `translate(${(x + Math.cos(a) * r).toFixed(1)}px, ${(y + Math.sin(a) * r).toFixed(1)}px) scale(${(1 - 0.6 * d).toFixed(3)})`;
    });
  }

  /** Text that only touches the DOM when it changes. */
  function textCache() {
    const shown = new Map();
    return {
      set(el, s) { if (shown.get(el) !== s) { shown.set(el, s); el.textContent = s; } },
      clear() { shown.clear(); },
    };
  }

  // ================================================================ kip-unlock
  // Level 4 runs from 480 to 800 XP and level 5 from 800 to 1,200 (kip/levels.js).
  const KU = { gain1: 700, gain2: 1800, level: 2350, toast: 2600, custom: 4300, sheet: 4450, equip: 6100, end: 8600 };
  const KU_GAINS = [[KU.gain1, 'Task done'], [KU.gain2, 'Pomodoro done']];
  const KU_CONFETTI = 22;

  Show.define('kip-unlock', (host, ctx) => {
    const { motion: M } = ctx;
    const Scene = pkRoot.PolyKitKipScene;
    const Data = pkRoot.PolyKitKipData;
    const scene = (accessories, idPrefix) => (Scene
      ? Scene.buildCompanionSceneSvg({
        mood: 'due_study', vibe: 'study', lampOn: true, level: 5, idPrefix, speakerOn: false, windowScene: 'stars', accessories,
        custom: { phosphorTheme: 'amber', accessories, windowScene: 'stars', arcadeFlair: 'classic' },
      })
      : '');
    const unlockedAt5 = Data ? Data.LEVEL_UNLOCKS.filter((u) => u.level <= 5).length : 5;
    const unlockTotal = Data ? Data.LEVEL_UNLOCKS.length : 23;
    const acc = (name, desc, tag) => `<div class="pk-sx-ku-acc${tag ? ' is-locked' : ''}"><div><b>${name}</b><span>${desc}</span></div>${tag ? `<em class="pk-sx-ku-lock">${tag}</em>` : '<em class="pk-sx-ku-equip">EQUIP</em>'}</div>`;
    const chip = (name, tag, on) => `<span class="pk-sx-ku-chip${on ? ' is-on' : ''}${tag ? ' is-locked' : ''}"><i></i>${name}${tag ? `<em class="pk-sx-ku-lock">${tag}</em>` : on ? '<em class="pk-sx-ku-lock">ON</em>' : ''}</span>`;
    host.classList.add('pk-sd', 'pk-sx-ku');
    host.innerHTML = `
      <div class="pk-sd-world">
        <div class="pk-sx-ku-card">
          <div class="pk-sx-ku-pills"><span class="pk-sx-ku-pill is-accent">Lv. 4 · Caffeine Sage</span><span class="pk-sx-ku-pill">Study Mode</span><span class="pk-sx-ku-pill">Warm Studio</span></div>
          <div class="pk-sx-ku-scene">${scene({}, 'docs_ku_a_')}</div>
          <div class="pk-sx-ku-bubble">Twelve cards reviewed already. Nice pace.</div>
          <div class="pk-sx-ku-xp">
            <div class="pk-sx-ku-row"><span><b class="pk-sx-ku-total">750 XP total</b><em class="pk-sx-ku-meta">270 / 320 XP</em></span><span class="pk-sx-ku-custom">Customize</span></div>
            <div class="pk-sx-ku-track"><i class="pk-sx-ku-fill"></i></div>
          </div>
          <div class="pk-sx-ku-confetti">${Array.from({ length: KU_CONFETTI }, (_, i) => `<i class="c${i % 4}"></i>`).join('')}</div>
        </div>
        ${KU_GAINS.map(([, why]) => `<div class="pk-sx-ku-gain"><b>+25 XP</b>${why}</div>`).join('')}
        <div class="pk-sx-ku-toast">Kip reached Lv. 5 (Desk Alchemist)!</div>
        <div class="pk-sx-ku-back"></div>
        <div class="pk-sx-ku-sheet">
          <div class="pk-sx-ku-head"><b>Customize Kip</b><span class="pk-sx-ku-x">✕</span></div>
          <div class="pk-sx-ku-body">
            <div class="pk-sx-ku-controls">
              <div class="pk-sx-ku-tabs"><span class="is-on">Wardrobe</span><span>Studio &amp; Arcade</span><span>Rewards (${unlockedAt5}/${unlockTotal})</span></div>
              <div class="pk-sx-ku-label">SCREEN COLOUR</div>
              <div class="pk-sx-ku-chips">${chip('Amber', '', true)}${chip('Mint', '')}${chip('Coral', 'Lv.9')}${chip('Ice', 'Lv.13')}</div>
              <div class="pk-sx-ku-label">ACCESSORIES</div>
              ${acc('Round Study Glasses', 'Wireframe study frames perched on Kip.', '')}
              ${acc('Lo-Fi Headphones', 'Cushioned warm-studio cans over the CRT bezel.', 'Unlock Lv.11')}
              ${acc('Mini Grad Cap', 'Tiny scholar cap worn proudly atop the shell.', 'Unlock Lv.17')}
            </div>
            <div class="pk-sx-ku-preview">
              <div class="pk-sx-ku-label">LIVE STUDIO PREVIEW</div>
              <div class="pk-sx-ku-stage"><div>${scene({}, 'docs_ku_b_')}</div><div class="pk-sx-ku-worn">${scene({ glasses: true }, 'docs_ku_c_')}</div></div>
              <div class="pk-sx-ku-says"><b>KIP SAYS</b><span class="pk-sx-ku-said">Level 5! Something new is in the wardrobe.</span></div>
              <div class="pk-sx-ku-fit"><span class="is-accent">Warm Amber</span><span class="pk-sx-ku-wear">No wearables</span></div>
            </div>
          </div>
          <div class="pk-sx-ku-sparks">${sparks(10)}</div>
        </div>
        ${CURSOR}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sd-world');
    const card = $('.pk-sx-ku-card');
    const levelPill = $('.pk-sx-ku-pill');
    const total = $('.pk-sx-ku-total');
    const meta = $('.pk-sx-ku-meta');
    const fill = $('.pk-sx-ku-fill');
    const customBtn = $('.pk-sx-ku-custom');
    const gains = [...host.querySelectorAll('.pk-sx-ku-gain')];
    const confetti = [...host.querySelectorAll('.pk-sx-ku-confetti i')];
    const toast = $('.pk-sx-ku-toast');
    const back = $('.pk-sx-ku-back');
    const sheet = $('.pk-sx-ku-sheet');
    const glassesRow = $('.pk-sx-ku-acc');
    const equip = $('.pk-sx-ku-equip');
    const worn = $('.pk-sx-ku-worn');
    const said = $('.pk-sx-ku-said');
    const wear = $('.pk-sx-ku-wear');
    const stageEl = $('.pk-sx-ku-stage');
    const sheetSparks = [...host.querySelectorAll('.pk-sx-ku-sparks .pk-sd-spark')];
    const cursorEl = $('.pk-sd-cursor');
    const text = textCache();

    let spots = null;
    function layout() {
      if (spots) return spots;
      const s = stagePos(stageEl, sheet, { x: 470, y: 170, w: 250, h: 150 });
      spots = {
        custom: stagePos(customBtn, world, { x: 380, y: 384 }),
        equip: stagePos(equip, world, { x: 330, y: 230 }),
        preview: { x: s.x, y: s.y },
      };
      return spots;
    }

    function cursorAt(t, L) {
      const rest = { x: 610, y: 330 };
      if (t < KU.custom + 150) return M.mixP({ x: 650, y: 420 }, L.custom, M.easeInOut(M.span(t, 3300, KU.custom - 70)));
      if (t < KU.equip + 150) return M.mixP(L.custom, L.equip, M.easeInOut(M.span(t, KU.sheet + 600, KU.equip - 70)));
      return M.mixP(L.equip, rest, M.easeInOut(M.span(t, KU.equip + 700, KU.end - 300)));
    }

    function frame(t) {
      const L = layout();
      const up = t >= KU.level;

      // The bar: two rewards fill it, it holds full for a moment, then empties into the new level.
      const g1 = M.easeOut(M.span(t, KU.gain1 + 150, KU.gain1 + 650));
      const g2 = M.easeOut(M.span(t, KU.gain2 + 150, KU.gain2 + 550));
      const inLevel = Math.round(270 + 25 * g1 + 25 * g2);
      const empty = M.easeInOut(M.span(t, KU.level + 300, KU.level + 700));
      fill.style.width = `${(up ? (1 - empty) * 100 : (inLevel / 320) * 100).toFixed(2)}%`;
      text.set(total, `${up ? 800 : 480 + inLevel} XP total`);
      text.set(meta, up ? '0 / 400 XP' : `${inLevel} / 320 XP`);
      text.set(levelPill, up ? 'Lv. 5 · Desk Alchemist' : 'Lv. 4 · Caffeine Sage');
      const pop = up ? M.spring(t - KU.level, { stiffness: 260, damping: 11 }) : 1;
      levelPill.style.transform = `scale(${(up ? 0.7 + 0.3 * pop : 1).toFixed(3)})`;

      // Each reward rises from the bar as a small chip.
      gains.forEach((el, i) => {
        const at = KU_GAINS[i][0];
        const k = M.span(t, at, at + 1300);
        const s = M.clamp01(M.spring(t - at, { stiffness: 240, damping: 14 }));
        el.style.opacity = (t < at ? 0 : Math.min(s, 1 - M.span(t, at + 900, at + 1300))).toFixed(3);
        el.style.transform = `translateY(${(-44 * M.easeOut(k)).toFixed(1)}px) scale(${(0.8 + 0.2 * s).toFixed(3)})`;
      });

      // The party: a ring of glow around the card and confetti falling through it.
      card.style.setProperty('--glow', (M.span(t, KU.level, KU.level + 160) * (1 - M.span(t, KU.level + 900, KU.level + 1900))).toFixed(3));
      confetti.forEach((el, i) => {
        const d = t - KU.level - (i % 5) * 45;
        if (d < 0 || d > 2100) { el.style.opacity = '0'; return; }
        const seed = (i * 73) % 100 / 100;
        const vx = (seed - 0.5) * 0.36;
        const vy = -0.42 - ((i * 37) % 10) / 40;
        const x = 190 + vx * d;
        const y = 150 + vy * d + 0.00042 * d * d;
        el.style.opacity = (1 - M.span(d, 1500, 2100)).toFixed(3);
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${((seed * 720 + d * 0.4) % 360).toFixed(0)}deg)`;
      });

      // The toast, as appApi.toast shows it.
      const ts = t < KU.toast ? 0 : M.clamp01(M.spring(t - KU.toast, { stiffness: 220, damping: 18 }));
      const tOut = M.span(t, KU.sheet - 150, KU.sheet + 150);
      toast.style.opacity = (ts * (1 - tOut)).toFixed(3);
      toast.style.transform = `translateY(${((1 - ts) * 10).toFixed(1)}px)`;

      // Customize opens on Wardrobe; the glasses have just unlocked.
      customBtn.classList.toggle('is-hot', t >= KU.custom - 350 && t < KU.custom + 120);
      const m = t < KU.sheet ? 0 : M.spring(t - KU.sheet, { stiffness: 190, damping: 16 });
      back.style.opacity = (0.5 * M.span(t, KU.sheet - 60, KU.sheet + 240)).toFixed(3);
      sheet.style.visibility = t >= KU.sheet ? 'visible' : 'hidden';
      sheet.style.opacity = M.clamp01(m * 1.6).toFixed(3);
      sheet.style.transform = `translateY(${((1 - m) * 24).toFixed(1)}px) scale(${(0.92 + 0.08 * m).toFixed(4)})`;
      const fresh = t >= KU.sheet + 500 && t < KU.equip;
      glassesRow.style.setProperty('--fresh', fresh ? (0.55 + 0.45 * Math.sin((t - KU.sheet) / 260)).toFixed(3) : '0');
      equip.classList.toggle('is-hot', t >= KU.equip - 350 && t < KU.equip + 120);

      // Equip: the glasses go on in the preview.
      const on = t >= KU.equip;
      glassesRow.classList.toggle('is-active', on);
      text.set(equip, on ? 'EQUIPPED' : 'EQUIP');
      equip.classList.toggle('is-on', on);
      text.set(wear, on ? 'Round Study Glasses' : 'No wearables');
      text.set(said, on ? 'Round Study Glasses perched on the bezel! Focus sharpens and typos tremble.' : 'Level 5! Something new is in the wardrobe.');
      worn.style.opacity = M.span(t, KU.equip + 40, KU.equip + 320).toFixed(3);
      sparkle(sheetSparks, M, t, KU.equip + 60, L.preview.x, L.preview.y - 18, 70);

      drawCursor(cursorEl, M, t, cursorAt(t, L), [KU.custom, KU.equip], KU.end);
    }

    function reset() {
      text.clear();
      spots = null;
    }

    return { duration: KU.end, poster: KU.equip + 1400, frame, reset }; // the glasses on, the pointer moved off the pill
  });

  // ================================================================ task-filter
  const TK = { tick: 1100, gone: 1500, open: 2900, pick: 4000, end: 6400 };
  const TK_TASKS = [
    { id: 'brief', title: 'Print Sprint 2 brief', code: 'IT6012', prio: 'High', at: '09:00', today: true },
    { id: 'quiz', title: 'Lab 5 quiz', code: 'IT6011', moodle: true, at: '23:59', today: true },
    { id: 'report', title: 'Report draft', code: 'IT7001', day: 3 },
    { id: 'subnet', title: 'Revise subnetting', code: 'IT6013', at: '18:00', today: true },
    { id: 'email', title: 'Email the Sprint 2 team' },
  ];
  const TK_DUE = ['Any Due Date', 'Overdue', 'Due Today', 'Due Within 7 Days', 'No Due Date'];

  Show.define('task-filter', (host, ctx) => {
    const { motion: M } = ctx;
    const pad = (v) => String(v).padStart(2, '0');
    const iso = (offset) => {
      const d = new Date();
      d.setDate(d.getDate() + offset);
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    };
    const row = (task) => `
      <div class="pk-sx-tk-slot" data-tk="${task.id}"><div class="task-row pk-sx-tk-row">
        <div class="pk-sx-tk-main">
          <span class="task-check pk-sx-tk-check"></span>
          <div class="pk-sx-tk-body">
            <div class="task-title">${task.title}</div>
            <div class="pk-sx-tk-tags">
              ${task.moodle ? '<span class="pill pill-upcoming">Moodle</span>' : ''}
              ${task.code ? `<span class="pill pill-neutral mono">${task.code}</span>` : ''}
              ${task.prio ? '<span class="pill pill-urgent">High</span>' : ''}
              ${task.today || task.day ? `<span class="mono pk-sx-tk-due">${iso(task.day || 0)}${task.at ? ` · ${task.at}` : ''}</span>` : ''}
            </div>
          </div>
        </div>
        <div class="pk-sx-tk-acts"><span class="btn btn-ghost btn-xs">Edit</span><span class="btn btn-sm">.ics ↗</span><span class="btn btn-ghost btn-xs">✕</span></div>
      </div></div>`;
    host.classList.add('pk-sd', 'pk-sx-tk');
    host.innerHTML = `
      <div class="pk-sd-world pk-sx-tk-app">
        <div class="pk-sx-tk-head">
          <div><div class="pk-sx-tk-kicker">Personal Planner &amp; Deadlines</div><div class="pk-sx-tk-title">Tasks</div></div>
          <div class="pk-sx-tk-tools">
            <span class="btn btn-primary btn-sm">+ Add Task</span>
            <div class="segmented"><button type="button" class="active" tabindex="-1">Active</button><button type="button" tabindex="-1">Completed</button><button type="button" tabindex="-1">All</button></div>
          </div>
        </div>
        <div class="card pk-sx-tk-card">
          <div class="pk-sx-tk-cardhead"><span>Your Tasks</span><span class="pill pill-neutral mono pk-sx-tk-count">5 active</span></div>
          <div class="tasks-filter-bar pk-sx-tk-filters">
            <div class="input pk-sx-tk-search">Search tasks by title, notes, or course...</div>
            <div class="select pk-sx-tk-select pk-sx-tk-due-sel">Any Due Date</div>
            <div class="select pk-sx-tk-select">All Priorities</div>
            <div class="select pk-sx-tk-select">All Sources / Courses</div>
            <span class="btn btn-ghost btn-sm pk-sx-tk-clear">Clear</span>
          </div>
          <div class="pk-sx-tk-list">${TK_TASKS.map(row).join('')}</div>
        </div>
        <div class="pk-sx-tk-menu">${TK_DUE.map((d) => `<div>${d}</div>`).join('')}</div>
        ${CURSOR}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sd-world');
    const slots = Object.fromEntries(TK_TASKS.map((x) => [x.id, host.querySelector(`[data-tk="${x.id}"]`)]));
    const briefRow = slots.brief.firstElementChild;
    const check = briefRow.querySelector('.pk-sx-tk-check');
    const count = $('.pk-sx-tk-count');
    const clear = $('.pk-sx-tk-clear');
    const dueSel = $('.pk-sx-tk-due-sel');
    const menu = $('.pk-sx-tk-menu');
    const options = [...menu.children];
    const cursorEl = $('.pk-sd-cursor');
    const text = textCache();

    let spots = null;
    function layout() {
      if (spots) return spots;
      const sel = stagePos(dueSel, world, { x: 300, y: 150, w: 150, h: 28 });
      spots = {
        check: stagePos(check, world, { x: 60, y: 210 }),
        sel,
        today: { x: sel.x - 10, y: sel.y + sel.h / 2 + 8 + 2.5 * 26 },
        heights: Object.fromEntries(TK_TASKS.map((x) => [x.id, slots[x.id].firstElementChild.offsetHeight + 8])),
      };
      menu.style.left = `${(sel.x - sel.w / 2).toFixed(1)}px`;
      menu.style.top = `${(sel.y + sel.h / 2 + 4).toFixed(1)}px`;
      menu.style.width = `${sel.w.toFixed(1)}px`;
      return spots;
    }

    function cursorAt(t, L) {
      if (t < TK.tick + 150) return M.mixP({ x: 620, y: 420 }, L.check, M.easeInOut(M.span(t, 150, TK.tick - 70)));
      if (t < TK.open + 150) return M.mixP(L.check, L.sel, M.easeInOut(M.span(t, TK.gone + 400, TK.open - 70)));
      if (t < TK.pick + 150) return M.mixP(L.sel, L.today, M.easeInOut(M.span(t, TK.open + 250, TK.pick - 120)));
      return M.mixP(L.today, { x: 470, y: 405 }, M.easeInOut(M.span(t, TK.pick + 500, TK.end - 300)));
    }

    // A row folds away: it fades, then its slot closes so the rows under it slide up.
    function collapse(id, t, at, L) {
      const f = M.span(t, at, at + 180);
      const c = M.easeInOut(M.span(t, at + 120, at + 480));
      const el = slots[id];
      el.style.opacity = (1 - f).toFixed(3);
      el.style.height = `${(L.heights[id] * (1 - c)).toFixed(1)}px`;
      el.firstElementChild.style.transform = `scale(${(1 - 0.03 * f).toFixed(3)})`;
    }

    function frame(t) {
      const L = layout();
      const done = t >= TK.tick;
      check.classList.toggle('is-on', done);
      briefRow.classList.toggle('completed', done);
      check.style.transform = `scale(${(done ? 0.85 + 0.21 * Math.min(1.1, M.spring(t - TK.tick, { stiffness: 320, damping: 12 })) : 1).toFixed(3)})`;
      collapse('brief', t, TK.gone, L);
      const filtered = t >= TK.pick;
      ['report', 'email'].forEach((id, i) => collapse(id, t, TK.pick + 120 + i * 60, L));
      ['quiz', 'subnet'].forEach((id) => { slots[id].style.height = `${L.heights[id]}px`; slots[id].style.opacity = '1'; });
      text.set(count, filtered ? '2 shown · 4 active' : done && t >= TK.gone + 200 ? '4 active' : '5 active');
      count.classList.toggle('is-bump', (t >= TK.gone + 200 && t < TK.gone + 500) || (t >= TK.pick + 100 && t < TK.pick + 400));
      const cl = filtered ? M.clamp01(M.spring(t - TK.pick - 80, { stiffness: 260, damping: 16 })) : 0;
      clear.style.opacity = cl.toFixed(3);
      clear.style.transform = `scale(${(0.7 + 0.3 * cl).toFixed(3)})`;
      text.set(dueSel, filtered ? 'Due Today' : 'Any Due Date');
      dueSel.classList.toggle('is-on', filtered);

      // The due-date menu, as the native list the select opens.
      // It unrolls from the select, fully opaque so no rows show through it, and rolls back up on the pick.
      const open = t >= TK.open && t < TK.pick + 200;
      const mo = open ? M.clamp01(M.spring(t - TK.open, { stiffness: 300, damping: 22 })) : 0;
      const shown = open ? M.easeOut(M.span(t, TK.open, TK.open + 200)) * (1 - M.easeIn(M.span(t, TK.pick + 60, TK.pick + 200))) : 0;
      menu.style.opacity = open ? '1' : '0';
      menu.style.clipPath = shown >= 1 ? 'none' : `inset(0 0 ${((1 - shown) * 100).toFixed(1)}% 0 round 8px)`;
      menu.style.transform = `translateY(${((1 - mo) * -4).toFixed(1)}px)`;
      menu.style.visibility = open ? 'visible' : 'hidden';
      const hover = t < TK.open + 500 ? 0 : Math.min(2, Math.floor(M.span(t, TK.open + 500, TK.pick - 250) * 3));
      options.forEach((el, i) => el.classList.toggle('is-hot', open && i === hover));
      dueSel.classList.toggle('is-open', open);

      drawCursor(cursorEl, M, t, cursorAt(t, L), [TK.tick, TK.open, TK.pick], TK.end);
    }

    function reset() {
      text.clear();
      spots = null;
    }

    return { duration: TK.end, poster: TK.pick + 900, frame, reset };
  });
})(typeof window !== 'undefined' ? window : globalThis);
