// More docs demos, for pages whose group file is already full. Built on features/help/showcase/stage.js and drawn
// from the app's own parts; the window, pointer and sparkle styles come from the day demos (69-help-show-day.css).
//   kip-unlock: Kip's card on Today (features/today/widgets/kipCompanion.js). Two rewards fill his XP bar and he
//     reaches level 5 with a party, then the wardrobe (features/today/kipCustomize.js) opens on New, where a present
//     is waiting. One press opens it, and the Round glasses in it are put on him.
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
  // Level 4 runs from 480 to 800 XP and level 5 from 800 to 1,200 (src/shared/kipXp.js).
  const KU = { gain1: 700, gain2: 1800, level: 2350, custom: 5000, sheet: 5150, open: 6700, wear: 8100, end: 10400 };
  const KU_GAINS = [[KU.gain1, 'Task done'], [KU.gain2, 'Pomodoro done']];
  const KU_TABS = [['gift', 'New'], ['colour', 'Colours'], ['hanger', 'Wear'], ['out', 'Channels'], ['window', 'Room'], ['lamp', 'Desk']];

  Show.define('kip-unlock', (host, ctx) => {
    const { motion: M } = ctx;
    const { icon } = pkRoot.PolyKitKipIcons;
    const { Kip, FLOOR: FEET } = pkRoot.PolyKitKipSprite;
    const { KIP } = pkRoot.PolyKitKipRoom;
    const { Bubble } = pkRoot.PolyKitKipBubble;
    const { LEVEL_UNLOCKS } = pkRoot.PolyKitKipData;
    const gift = LEVEL_UNLOCKS.find((u) => u.id === 'glasses');
    host.classList.add('pk-sd', 'pk-sx-ku');
    host.innerHTML = `
      <div class="pk-sd-world">
        <div class="pk-sx-ku-card">
          <canvas class="pk-sx-ku-room"></canvas>
          <div class="pk-sx-ku-level">${icon('hanger')}<span><b>Level 4</b><span class="pk-sx-ku-track"><i></i></span></span></div>
        </div>
        ${KU_GAINS.map(([, why]) => `<div class="pk-sx-ku-gain"><b>+25 XP</b>${why}</div>`).join('')}
        <div class="pk-sx-ku-back"></div>
        <div class="pk-sx-ku-sheet">
          <div class="pk-sx-ku-side">
            <div class="pk-sx-ku-head"><b>Kip</b><span>Level 5 <span class="pk-sx-ku-track"><i></i></span> <small>0 of 400 XP</small></span></div>
            <canvas class="pk-sx-ku-stage"></canvas>
            <div class="pk-sx-ku-plate"><span><b class="pk-sx-ku-title"></b><span class="pk-sx-ku-note"></span></span><span class="pk-sx-ku-wear">Put it on</span></div>
          </div>
          <div class="pk-sx-ku-main">
            <div class="pk-sx-ku-tabs">${KU_TABS.map(([pic, name], i) => `<span class="${i ? '' : 'is-on'}">${icon(pic, i ? 2 : 1)}${name}</span>`).join('')}</div>
            <div class="pk-sx-ku-shelf">
              <h4>New for Kip</h4>
              <div class="pk-sx-ku-tile"><span class="pk-sx-ku-pic"></span><b class="pk-sx-ku-name"></b><small class="pk-sx-ku-tag"></small></div>
            </div>
          </div>
          <div class="pk-sx-ku-sparks">${sparks(10)}</div>
        </div>
        ${CURSOR}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sd-world');
    const card = $('.pk-sx-ku-card');
    const plate = $('.pk-sx-ku-level');
    const level = plate.querySelector('b');
    const fill = plate.querySelector('i');
    const gains = [...host.querySelectorAll('.pk-sx-ku-gain')];
    const back = $('.pk-sx-ku-back');
    const sheet = $('.pk-sx-ku-sheet');
    const tile = $('.pk-sx-ku-tile');
    const pic = $('.pk-sx-ku-pic');
    const wear = $('.pk-sx-ku-wear');
    const sheetSparks = [...host.querySelectorAll('.pk-sx-ku-sparks .pk-sd-spark')];
    const cursorEl = $('.pk-sd-cursor');
    const text = textCache();

    // One Kip, seen on his card and then in the wardrobe.
    const kip = new Kip({ channels: pkRoot.PolyKitKipChannels });
    const things = ['succulent_1', 'kit', 'desk_mat_accent'];
    const middle = KIP.x + 52;
    const onCard = Show.kipRoom($('.pk-sx-ku-room'), { x: middle - 107, y: KIP.y + FEET + 34 - 164, w: 214, h: 164 }, { kip, things });
    const inSheet = Show.kipRoom($('.pk-sx-ku-stage'), { x: middle - 66, y: KIP.y + FEET + 18 - 122, w: 132, h: 122 }, { kip, things });
    const bubble = new Bubble({ host: card });
    let glasses = null;
    let said = '';

    let spots = null;
    function layout() {
      if (spots) return spots;
      const at = (el, fallback) => stagePos(el, world, fallback);
      spots = { custom: at(plate, { x: 220, y: 60 }), tile: at(tile, { x: 400, y: 220 }), wear: at(wear, { x: 270, y: 360 }), pic: stagePos(pic, sheet, { x: 340, y: 160 }) };
      return spots;
    }

    function cursorAt(t, L) {
      const rest = { x: 610, y: 350 };
      if (t < KU.custom + 150) return M.mixP({ x: 650, y: 420 }, L.custom, M.easeInOut(M.span(t, 4000, KU.custom - 70)));
      if (t < KU.open + 150) return M.mixP(L.custom, L.tile, M.easeInOut(M.span(t, KU.sheet + 500, KU.open - 70)));
      if (t < KU.wear + 150) return M.mixP(L.tile, L.wear, M.easeInOut(M.span(t, KU.open + 500, KU.wear - 70)));
      return M.mixP(L.wear, rest, M.easeInOut(M.span(t, KU.wear + 600, KU.end - 500)));
    }

    /** What he says on his card, with the app's own bubble. */
    function speak(words) {
      if (said === words) return;
      said = words;
      if (!words) bubble.hide();
      else bubble.show(kip, { kind: 'shout', text: words, quiet: true, tail: 'down', tailAt: 0.5, scale: 1.5, maxWidth: 260, place(el, w, h) { Object.assign(el.style, { left: `${Math.round(214 - w / 2)}px`, top: `${Math.round(82 - h)}px` }); } });
    }

    let lastT = 0;
    function frame(t, dt, opts = {}) {
      const L = layout();
      const crossed = (at) => !opts.still && lastT < at && t >= at;
      const up = t >= KU.level;
      const open = t >= KU.open;
      const on = t >= KU.wear;

      // The bar: two rewards fill it, it holds full for a moment, then empties into the new level.
      const g1 = M.easeOut(M.span(t, KU.gain1 + 150, KU.gain1 + 650));
      const g2 = M.easeOut(M.span(t, KU.gain2 + 150, KU.gain2 + 550));
      const empty = M.easeInOut(M.span(t, KU.level + 300, KU.level + 700));
      fill.style.width = `${(up ? (1 - empty) * 100 : ((270 + 25 * g1 + 25 * g2) / 320) * 100).toFixed(2)}%`;
      text.set(level, up ? 'Level 5' : 'Level 4');
      plate.classList.toggle('has-new', up);
      plate.classList.toggle('is-hot', t >= KU.custom - 350 && t < KU.custom + 120);

      // Each reward rises as a small chip.
      gains.forEach((el, i) => {
        const at = KU_GAINS[i][0];
        const s = M.clamp01(M.spring(t - at, { stiffness: 240, damping: 14 }));
        el.style.opacity = (t < at ? 0 : Math.min(s, 1 - M.span(t, at + 900, at + 1300))).toFixed(3);
        el.style.transform = `translateY(${(-44 * M.easeOut(M.span(t, at, at + 1300))).toFixed(1)}px) scale(${(0.8 + 0.2 * s).toFixed(3)})`;
      });

      // Kip: a hop and confetti for the level, proud of his glasses.
      if (glasses !== on) {
        glasses = on;
        kip.dress({ accessories: { glasses: on } });
      }
      let face = up && t < KU.level + 2200 ? 'star' : 'calm';
      if (KU_GAINS.some(([at]) => t >= at + 150 && t < at + 700)) face = 'happy';
      if (open) face = on ? 'proud' : 'gasp';
      kip.turn(face);
      if (opts.still) Object.assign(kip, { shown: face, swap: 0 });
      if (crossed(KU.level)) {
        onCard.room.hop = 300;
        for (const x of [-70, 0, 70]) onCard.room.puff(middle + x, KIP.y + 20, 'confetti', 12);
      }
      if (crossed(KU.wear)) inSheet.room.hop = 300;
      if (dt) {
        kip.update(dt);
        onCard.room.step(dt);
        inSheet.room.step(dt);
      }
      speak(up && t < KU.sheet ? 'Level 5! Round glasses! For US!' : '');
      if (t < KU.sheet + 400) onCard.draw();

      // The wardrobe opens on New, with one present in it.
      const m = t < KU.sheet ? 0 : M.spring(t - KU.sheet, { stiffness: 190, damping: 16 });
      back.style.opacity = (0.5 * M.span(t, KU.sheet - 60, KU.sheet + 240)).toFixed(3);
      sheet.style.visibility = t >= KU.sheet ? 'visible' : 'hidden';
      sheet.style.opacity = M.clamp01(m * 1.6).toFixed(3);
      sheet.style.transform = `translateY(${((1 - m) * 24).toFixed(1)}px) scale(${(0.92 + 0.08 * m).toFixed(4)})`;
      if (t >= KU.sheet) inSheet.draw();
      const shows = open ? 'glasses' : 'gift';
      if (pic.dataset.shows !== shows) {
        pic.dataset.shows = shows;
        if (open) pic.replaceChildren(pkRoot.PolyKitKipShelf.picture('accessories', 'glasses', {}));
        else pic.innerHTML = icon('gift', 4);
      }
      const shake = !open && t > KU.sheet + 500 ? Math.round(Math.sin(t / 45) * 5 * Math.max(0, Math.sin(t / 420))) : 0;
      const pop = open ? M.spring(t - KU.open, { stiffness: 260, damping: 13 }) : 1;
      pic.style.transform = `rotate(${shake}deg) scale(${(0.4 + 0.6 * pop).toFixed(3)})`;
      text.set($('.pk-sx-ku-name'), open ? gift.name : 'Open me');
      text.set($('.pk-sx-ku-tag'), open ? (on ? 'On' : 'Yours') : 'Level 5');
      tile.classList.toggle('is-on', on);
      tile.classList.toggle('is-hot', t >= KU.open - 350 && t < KU.open + 120);
      text.set($('.pk-sx-ku-title'), open ? gift.name : 'A present');
      text.set($('.pk-sx-ku-note'), open ? gift.desc : 'Something new came with level 5. Open it.');
      wear.style.visibility = open ? 'visible' : 'hidden';
      text.set(wear, on ? 'Take it off' : 'Put it on');
      wear.classList.toggle('is-hot', t >= KU.wear - 350 && t < KU.wear + 120);
      sparkle(sheetSparks, M, t, KU.open + 60, L.pic.x, L.pic.y, 70);

      drawCursor(cursorEl, M, t, cursorAt(t, L), [KU.custom, KU.open, KU.wear], KU.end);
      lastT = t;
    }

    function reset() {
      text.clear();
      spots = null;
      glasses = null;
      said = null;
      lastT = 0;
      onCard.room.bits = [];
      delete pic.dataset.shows;
    }

    return { duration: KU.end, poster: KU.wear + 900, frame, reset, destroy: () => bubble.clear() }; // the glasses on, the pointer moved off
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
            <div class="select pk-sx-tk-select">All Courses</div>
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
