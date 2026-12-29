// More docs demos, for pages whose group file is already full. Built on features/help/showcase/stage.js and drawn
// from the app's own parts; the window, pointer and sparkle styles come from the day demos (69-help-show-day.css).
//   kip-unlock: Kip's card on Today (features/today/widgets/kipCompanion.js). Two rewards fill his XP bar and he
//     reaches level 5 with a party, then the wardrobe (features/today/kipCustomize.js) opens on New, where a present
//     is waiting. One press opens it, and the Round glasses in it are put on him.
//   task-plan: the Tasks page (features/tasks.js, features/tasks/, 87-tasks.css). A task is typed in one line and lands
//     under Next 7 days, its calendar button plans it for today, and a finished one is ticked off.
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

  // ================================================================ task-plan
  const TP = { type: 500, enter: 2700, plan: 4300, pick: 5400, tick: 7000, end: 8800 };

  Show.define('task-plan', (host, ctx) => {
    const { motion: M } = ctx;
    const icon = (name, size) => pkRoot.PolyKitIcons.svg(name, size);
    const dayAt = (n, opts) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString([], opts); };
    const short = (n) => dayAt(n, { weekday: 'short', month: 'short', day: 'numeric' });
    const LINE = `it6012 lab report ${dayAt(3, { weekday: 'long' }).toLowerCase()} 5pm`;
    const row = ({ id, title, code = '', kind = '', due, sub = '', color = 'c1' }) => `
      <div class="pk-sx-tp-slot" data-tp-row="${id}"><div class="pk-task">
        <span class="task-check"></span>
        <div class="pk-task-main">
          <span class="task-title">${title}</span>
          ${code || kind ? `<div class="pk-task-meta">${code ? `<span class="pk-task-course"><i style="background:var(--course-${color})"></i>${code}</span>` : ''}${kind ? `<span>${kind}</span>` : ''}</div>` : ''}
        </div>
        <div class="pk-task-when"><span class="task-due">${due}${sub ? `<small>${sub}</small>` : ''}</span></div>
        <div class="pk-task-acts"><button type="button" tabindex="-1">${icon('calendar', 16)}</button><button type="button" tabindex="-1">${icon('more', 16)}</button></div>
      </div></div>`;
    const report = { title: 'Lab report', code: 'IT6012' };
    const section = (name, id, rows) => `
      <section class="pk-task-section"><header><span class="pk-task-fold">${icon('down', 14)}<h2>${name}</h2><small data-tp-count="${id}"></small></span></header>
        <div class="pk-task-card">${rows.map(row).join('')}</div></section>`;
    host.classList.add('pk-sd', 'pk-sx-tp');
    host.innerHTML = `
      <div class="pk-sd-world pk-sx-tp-app">
        <div class="pk-sx-tp-page">
          <div class="pk-sx-tp-head"><b>Tasks</b><span data-tp-sum></span></div>
          <div class="pk-quick">${icon('plus', 17)}<div class="pk-sx-tp-line"><span data-tp-typed></span><i></i><em>Quick add: lab report friday 5pm</em></div>
            <div class="pk-quick-said"><span class="pk-said" data-tp-said="course">${icon('book', 12)}IT6012</span><span class="pk-said" data-tp-said="due">${icon('clock', 12)}${short(3)} · 17:00</span></div></div>
          ${section('Today', 'today', [
    { id: 'quiz', title: 'Lab 5 quiz', code: 'IT6011', kind: 'Quiz', due: 'Due 23:59', color: 'c4' },
    { id: 'planned', ...report, due: 'Do today', sub: `Due ${short(3)} · 17:00` },
    { id: 'email', title: 'Email the Sprint 2 team', due: 'Do today' },
  ])}
          ${section('Next 7 days', 'next', [
    { id: 'subnet', title: 'Revise subnetting', code: 'IT6013', due: `Due ${short(2)}`, color: 'c2' },
    { id: 'report', ...report, due: `Due ${short(3)} · 17:00` },
  ])}
        </div>
        <div class="pk-date-pop pk-sx-tp-pop"><div class="pk-date-quick">${[['Today', 0], ['Tomorrow', 1], ['Next week', 7]].map(([name, n]) => `<button type="button" tabindex="-1"><span>${name}</span><small>${short(n)}</small></button>`).join('')}</div></div>
        ${CURSOR}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sd-world');
    const slot = (id) => $(`[data-tp-row="${id}"]`);
    const typed = $('[data-tp-typed]');
    const lineBox = $('.pk-sx-tp-line');
    const said = $('.pk-quick-said');
    const chips = { course: $('[data-tp-said="course"]'), due: $('[data-tp-said="due"]') };
    const pop = $('.pk-sx-tp-pop');
    const today = pop.querySelector('button');
    const planBtn = slot('report').querySelector('.pk-task-acts button');
    const check = slot('quiz').querySelector('.task-check');
    const cursorEl = $('.pk-sd-cursor');
    const text = textCache();
    const SAID_H = 35;

    // Where things are once the report is under Next 7 days and the line is empty again.
    let spots = null;
    function layout() {
      if (spots) return spots;
      const heights = {};
      for (const id of ['quiz', 'planned', 'email', 'subnet', 'report']) {
        slot(id).style.height = 'auto';
        heights[id] = slot(id).firstElementChild.offsetHeight;
      }
      slot('planned').style.height = '0px';
      said.style.height = '0px';
      const plan = stagePos(planBtn, world, { x: 700, y: 390, h: 29 });
      pop.style.left = `${(plan.x - 200).toFixed(1)}px`;
      pop.style.top = `${(plan.y - 128).toFixed(1)}px`;
      const L = { heights, plan, today: stagePos(today, world, { x: 600, y: 290 }), check: stagePos(check, world, { x: 60, y: 200 }) };
      if (heights.quiz) spots = L; // drawn once before it is on the page, when nothing has a size yet
      return L;
    }

    /** A row that comes in (0 → 1) or goes (1 → 0): its slot opens or closes and it fades. */
    function show(id, k, L) {
      const el = slot(id);
      el.style.height = `${(L.heights[id] * k).toFixed(1)}px`;
      el.style.opacity = M.clamp01(k * 1.6 - 0.6).toFixed(3);
    }

    function cursorAt(t, L) {
      if (t < TP.plan + 150) return M.mixP({ x: 640, y: 420 }, L.plan, M.easeInOut(M.span(t, TP.enter + 500, TP.plan - 80)));
      if (t < TP.pick + 150) return M.mixP(L.plan, L.today, M.easeInOut(M.span(t, TP.plan + 300, TP.pick - 120)));
      if (t < TP.tick + 150) return M.mixP(L.today, L.check, M.easeInOut(M.span(t, TP.pick + 450, TP.tick - 80)));
      return M.mixP(L.check, { x: 430, y: 420 }, M.easeInOut(M.span(t, TP.tick + 700, TP.end - 400)));
    }

    function frame(t) {
      const L = layout();
      const sent = t >= TP.enter;
      const n = sent ? 0 : Math.floor(M.span(t, TP.type, TP.enter - 500) * LINE.length);
      text.set(typed, LINE.slice(0, n));
      lineBox.classList.toggle('is-empty', n === 0);
      lineBox.classList.toggle('is-on', t >= TP.type - 200 && t < TP.enter + 300);
      chips.course.style.display = n > 6 ? '' : 'none';
      chips.due.style.display = n >= LINE.length ? '' : 'none';
      const open = sent ? 1 - M.easeOut(M.span(t, TP.enter, TP.enter + 180)) : n > 6 ? 1 : 0;
      said.style.height = `${(SAID_H * open).toFixed(1)}px`;

      const added = M.easeInOut(M.span(t, TP.enter + 60, TP.enter + 420));
      const moved = M.easeInOut(M.span(t, TP.pick + 120, TP.pick + 520));
      const left = M.easeInOut(M.span(t, TP.tick + 550, TP.tick + 900));
      show('report', added * (1 - moved), L);
      show('planned', moved, L);
      show('quiz', 1 - left, L);
      show('email', 1, L);
      show('subnet', 1, L);
      slot('report').firstElementChild.classList.toggle('is-new', t >= TP.enter && t < TP.enter + 1100);
      slot('planned').firstElementChild.classList.toggle('is-new', t >= TP.pick && t < TP.pick + 1200);
      slot('report').classList.toggle('is-pointed', t >= TP.plan - 350 && t < TP.pick + 200);
      planBtn.classList.toggle('is-hot', t >= TP.plan - 150 && t < TP.pick + 200);

      const done = t >= TP.tick;
      check.classList.toggle('is-on', done);
      check.style.transform = `scale(${(done ? 0.85 + 0.15 * M.spring(t - TP.tick, { stiffness: 320, damping: 12 }) : 1).toFixed(3)})`;
      slot('quiz').firstElementChild.classList.toggle('is-leaving', done);

      const forToday = 2 + (t >= TP.pick + 300 ? 1 : 0) - (t >= TP.tick + 700 ? 1 : 0);
      const inAll = 3 + (t >= TP.enter + 200 ? 1 : 0) - (t >= TP.tick + 700 ? 1 : 0);
      text.set($('[data-tp-sum]'), `${forToday} for today · ${inAll} to do in all`);
      text.set($('[data-tp-count="today"]'), String(forToday));
      text.set($('[data-tp-count="next"]'), String(inAll - forToday));

      const up = t >= TP.plan ? M.easeOut(M.span(t, TP.plan, TP.plan + 160)) * (1 - M.span(t, TP.pick + 60, TP.pick + 180)) : 0;
      pop.style.opacity = up.toFixed(3);
      pop.style.visibility = up > 0 ? 'visible' : 'hidden';
      pop.style.transform = `translateY(${((1 - up) * 5).toFixed(1)}px)`;
      today.classList.toggle('is-hot', t >= TP.pick - 250);

      drawCursor(cursorEl, M, t, cursorAt(t, L), [TP.plan, TP.pick, TP.tick], TP.end);
    }

    function reset() {
      text.clear();
      spots = null;
    }

    return { duration: TP.end, poster: TP.plan + 700, frame, reset };
  });
})(typeof window !== 'undefined' ? window : globalThis);
