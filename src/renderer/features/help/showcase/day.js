// Docs demos for the "day" pages. Built on features/help/showcase/stage.js, drawn from the app's own parts.
//   pomodoro-focus: a time-lapsed focus round on Today's Pomodoro card (widgets/pomodoro.js, 62-pomodoro-widget.css)
//     and the top bar timer. The break begins, the Break Reward banner appears, and the Break Arcade opens on Coffee
//     Drop (the arcade menu in arcade/core.js, its banner from arcade/menuHero.js, the real coffee sprites) for one
//     quick merge.
//   today-bento: the Today board in customize mode (today/bento/*.js, 50-bento.css, 52-bento-dock.css). A card is
//     dragged to a new spot with its landing outline, the others reflow once it is let go, and a card is added from
//     the widget shelf.
(function attachHelpShowcase_day(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;
  const Icons = pkRoot.PolyKitHelpIcons;
  const icon = (name, size) => (Icons ? Icons.svg(name, size) : '');

  // ---------------------------------------------------------------- shared parts
  const WIN = { x: 14, y: 12, w: 692, h: 426 };
  const CURSOR = '<div class="pk-sd-cursor"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg><span class="pk-sd-ring"></span></div>';
  const ASSET = '../../assets';

  function windowChrome(mac, inner) {
    return `
      <div class="pk-sd-win" style="left:${WIN.x}px;top:${WIN.y}px;width:${WIN.w}px;height:${WIN.h}px">
        <div class="pk-sd-titlebar">${mac ? '<i></i><i></i><i></i>' : '<span class="pk-sd-wctl">&#8211;&nbsp;&nbsp;&#9633;&nbsp;&nbsp;&#10005;</span>'}</div>
        <div class="pk-sd-side">
          <div class="pk-sd-brand"><img src="${ASSET}/icon.png" alt="" /></div>
          <i class="is-on"></i><i></i><i></i><i></i><i></i><i></i>
        </div>
        <div class="pk-sd-main">${inner}</div>
      </div>`;
  }

  /** Where `el` sits on the stage (offsets ignore the player's scale and any transforms). */
  function stagePos(el, world, fallback) {
    let x = 0;
    let y = 0;
    for (let n = el; n && n !== world; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    return el && el.offsetWidth ? { x: x + el.offsetWidth / 2, y: y + el.offsetHeight / 2, w: el.offsetWidth, h: el.offsetHeight } : fallback;
  }

  /** The pointer: pressed scale and a click ring, both worked out from `t` alone. */
  function drawCursor(el, M, t, p, clicks, { held = false, end = Infinity } = {}) {
    const pressed = held || clicks.some((c) => t >= c && t < c + 120);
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

  /** A ring of small sparkles that bursts from (x, y) at `at`. `els` are spans made once. */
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

  const sparks = (n, cls = '') => Array.from({ length: n }, () => `<span class="pk-sd-spark ${cls}"></span>`).join('');
  const clock = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

  /** Text that only touches the DOM when it changes. */
  function textCache() {
    const shown = new Map();
    return {
      set(el, s) { if (shown.get(el) !== s) { shown.set(el, s); el.textContent = s; } },
      clear() { shown.clear(); },
    };
  }

  // ================================================================ pomodoro-focus
  const P = {
    start: 700, lapse0: 900, done: 4600, brk: 4950, banner: 5250, play: 6600, modal: 6800,
    brew: 8600, game: 8750, drop: 9500, end: 11600,
  };
  const FOCUS_SEC = 25 * 60;
  const BREAK_SEC = 5 * 60;
  const BREAK_LAPSE = 100; // the break runs ten times faster than life
  const G = 0.0016; // the falling bean, px per ms^2 on this stage
  const TANK = { w: 176, h: 196 };
  const BEAN = 30;
  const CARDAMOM = 36;
  const ESPRESSO = 46;

  Show.define('pomodoro-focus', (host, ctx) => {
    const { motion: M } = ctx;
    const mac = ctx.platform === 'darwin';
    host.classList.add('pk-sd', 'pk-sd-pomo');
    host.dataset.os = mac ? 'mac' : 'win';
    const piece = (file) => `<img class="pk-sd-a-piece" src="${ASSET}/arcade/coffee/${file}.png" alt="" />`;
    host.innerHTML = `
      <div class="pk-sd-world">
        ${windowChrome(mac, `
          <div class="pk-sd-bar">
            <span class="pk-sd-bar-title">Today</span>
            <span class="pk-sd-search">${icon('search', 12)}<span>Search</span></span>
            <span class="pk-sd-tpomo">
              <svg class="pk-sd-tpomo-ring" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
                <rect class="pk-sd-tpomo-track" x="1" y="1" width="98" height="30" rx="8" pathLength="100"></rect>
                <rect class="pk-sd-tpomo-fill" x="1" y="1" width="98" height="30" rx="8" pathLength="100"></rect>
              </svg>
              ${icon('timer', 14)}<span class="pk-sd-tpomo-time">25:00</span>
            </span>
            <span class="pk-sd-tgame">${icon('play', 11)}<span>Game</span></span>
          </div>
          <div class="pk-sd-p-card" data-phase="focus" data-run="idle">
            <div class="pk-sd-p-head"><span class="pk-sd-p-phase">Focus</span><span class="pk-sd-p-pips"><i></i><i></i><i></i><i></i></span></div>
            <div class="pk-sd-p-dial">
              <svg viewBox="0 0 120 120" aria-hidden="true">
                <circle class="pk-sd-p-ticks" cx="60" cy="60" r="56" pathLength="60"></circle>
                <circle class="pk-sd-p-ticks is-major" cx="60" cy="60" r="55" pathLength="12"></circle>
                <circle class="pk-sd-p-track" cx="60" cy="60" r="46"></circle>
                <circle class="pk-sd-p-fill" cx="60" cy="60" r="46" pathLength="100"></circle>
              </svg>
              <div class="pk-sd-p-time">25:00</div>
              <span class="pk-sd-p-lapse">${icon('repeat', 11)}Time-lapse</span>
            </div>
            <div class="pk-sd-p-slot">
              <div class="pk-sd-p-presets"><b>15m</b><b class="is-on">25m</b><b>50m</b></div>
              <div class="pk-sd-p-label">IT6012 Revision</div>
            </div>
            <div class="pk-sd-p-actions"><span class="pk-sd-btn is-primary" data-sd="main">Start</span><span class="pk-sd-btn">Skip</span><span class="pk-sd-btn is-ghost">Reset</span></div>
            <div class="pk-sd-p-foot"><span class="pk-sd-p-done">0 done today</span><span class="pk-sd-btn is-primary is-xs pk-sd-p-play">Play Break Game</span><span class="pk-sd-btn is-ghost is-xs">Settings</span></div>
          </div>
          <div class="pk-sd-p-side">
            <div class="pk-sd-kicker">FOCUS GOAL</div>
            <div class="pk-sd-p-goal">IT6012 Revision</div>
            <div class="pk-sd-p-sub">Classic 25 / 5, round <b class="pk-sd-p-round">1</b> of 4</div>
            <div class="pk-sd-p-tiles">
              <div><span>ROUNDS TODAY</span><b class="pk-sd-p-rounds">0</b></div>
              <div><span>KIP XP TODAY</span><b class="pk-sd-p-xp">+0</b></div>
            </div>
            <div class="pk-sd-p-banner">
              <div><b>Break Reward Unlocked</b><span>Focus sprint complete! Kip queued a random CRT break mini-game for you.</span></div>
              <span class="pk-sd-btn is-primary is-xs" data-sd="play">Play Break Game</span>
            </div>
          </div>`)}
        <div class="pk-sd-a-back"></div>
        <div class="pk-sd-a-modal">
          <div class="pk-sd-a-top">
            <div><div class="pk-sd-a-mode">POMODORO BREAK REWARD · PHYSICS MERGE</div><div class="pk-sd-a-name">Coffee Drop</div></div>
            <div class="pk-sd-a-topbtns"><span class="pk-sd-btn is-xs">Full Screen</span><span class="pk-sd-btn is-xs">Back to Dashboard</span></div>
          </div>
          <div class="pk-sd-a-panel">
            <div class="pk-sd-a-menu">
              <div class="pk-sd-a-hero">
                <div class="pk-sd-a-grid"></div>
                <div class="pk-sd-a-hero-copy">
                  <div class="pk-sd-a-kick">ROASTERY SYNTHESIS LAB · EDITION 01</div>
                  <div class="pk-sd-a-title">Coffee Drop</div>
                  <div class="pk-sd-a-lead">Merge up the brew chain, from one bean to the Golden Grad Cap.</div>
                </div>
                <div class="pk-sd-a-art"><img src="${ASSET}/arcade/coffee/tier_0_bean.png" alt="" /><span>+</span><img class="is-big" src="${ASSET}/arcade/coffee/tier_2_espresso.png" alt="" /><span>=</span><i>?</i></div>
              </div>
              <div class="pk-sd-a-split">
                <div class="pk-sd-a-box"><div class="pk-sd-a-mini">SELECT DIFFICULTY</div>
                  <div class="pk-sd-a-diffs"><b>Easy</b><b class="is-on">Normal</b><b>Hard</b></div>
                  <div class="pk-sd-a-note">Balanced physics and classic tank height.</div></div>
                <div class="pk-sd-a-box"><div class="pk-sd-a-mini">HIGH SCORE (NORMAL)</div><div class="pk-sd-a-best">1,240</div><div class="pk-sd-a-note">9 plays · Overall Best: 1,580</div></div>
              </div>
              <div class="pk-sd-a-foot"><span>Move the mouse to aim, click to drop.</span><span class="pk-sd-btn is-primary" data-sd="brew">Start Brewing</span></div>
            </div>
            <div class="pk-sd-a-game">
              <div class="pk-sd-a-tank" style="width:${TANK.w}px;height:${TANK.h}px">
                <i class="pk-sd-a-guide"></i>
                ${piece('tier_1_cardamom')}${piece('tier_0_bean')}${piece('tier_2_espresso')}
                ${piece('tier_0_bean')}${piece('tier_1_cardamom')}${piece('tier_2_espresso')}
                <div class="pk-sd-a-sparks">${sparks(8)}${sparks(10, 'is-big')}</div>
              </div>
              <div class="pk-sd-a-hud">
                <div><span>SCORE</span><b class="pk-sd-a-score">0</b></div>
                <div><span>NEXT</span><img src="${ASSET}/arcade/coffee/tier_1_cardamom.png" alt="" /></div>
                <div><span>BREAK LEFT</span><b class="pk-sd-a-break">05:00</b></div>
                <div class="pk-sd-a-combo">COMBO ×2</div>
              </div>
            </div>
          </div>
        </div>
        <div class="pk-sd-p-sparks">${sparks(10)}</div>
        ${CURSOR}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sd-world');
    const card = $('.pk-sd-p-card');
    const fill = $('.pk-sd-p-fill');
    const timeEl = $('.pk-sd-p-time');
    const phaseEl = $('.pk-sd-p-phase');
    const pips = [...host.querySelectorAll('.pk-sd-p-pips i')];
    const mainBtn = $('[data-sd="main"]');
    const dial = $('.pk-sd-p-dial');
    const lapse = $('.pk-sd-p-lapse');
    const doneEl = $('.pk-sd-p-done');
    const roundsEl = $('.pk-sd-p-rounds');
    const xpEl = $('.pk-sd-p-xp');
    const tpomo = $('.pk-sd-tpomo');
    const tFill = $('.pk-sd-tpomo-fill');
    const tTime = $('.pk-sd-tpomo-time');
    const tGame = $('.pk-sd-tgame');
    const banner = $('.pk-sd-p-banner');
    const playBtn = banner.querySelector('[data-sd="play"]');
    const back = $('.pk-sd-a-back');
    const modal = $('.pk-sd-a-modal');
    const menu = $('.pk-sd-a-menu');
    const brewBtn = $('[data-sd="brew"]');
    const game = $('.pk-sd-a-game');
    const tank = $('.pk-sd-a-tank');
    const guide = $('.pk-sd-a-guide');
    const scoreEl = $('.pk-sd-a-score');
    const breakEl = $('.pk-sd-a-break');
    const combo = $('.pk-sd-a-combo');
    const [cardA, beanA, espA, beanNew, cardNew, espNew] = [...host.querySelectorAll('.pk-sd-a-piece')];
    const dialSparks = [...host.querySelectorAll('.pk-sd-p-sparks .pk-sd-spark')];
    const mergeSparks = [...host.querySelectorAll('.pk-sd-a-sparks .pk-sd-spark:not(.is-big)')];
    const comboSparks = [...host.querySelectorAll('.pk-sd-a-sparks .pk-sd-spark.is-big')];
    const cursorEl = $('.pk-sd-cursor');
    const text = textCache();

    let spots = null;
    function layout() {
      if (spots) return spots;
      spots = {
        main: stagePos(mainBtn, world, { x: 160, y: 352 }),
        play: stagePos(playBtn, world, { x: 640, y: 300 }),
        brew: stagePos(brewBtn, world, { x: 560, y: 380 }),
        dial: stagePos(dial, world, { x: 220, y: 200 }),
        tank: stagePos(tank, world, { x: 260, y: 290, w: TANK.w, h: TANK.h }),
      };
      return spots;
    }

    // The game: a bean drops onto a bean, the two merge to cardamom, which rolls into the other cardamom: espresso.
    const FALL_TOP = 16;
    const floor = (size) => TANK.h - size / 2;
    const LAND_Y = TANK.h - BEAN - BEAN / 2;
    const LAND = P.drop + Math.sqrt((2 * (LAND_Y - FALL_TOP)) / G);
    const M1 = LAND + 90;
    const M2 = M1 + 520;
    const AIM_X = 58;
    function place(el, x, y, size, s = 1, o = 1) {
      el.style.width = `${size}px`;
      el.style.height = `${size}px`;
      el.style.transform = `translate(${(x - size / 2).toFixed(1)}px, ${(y - size / 2).toFixed(1)}px) scale(${s.toFixed(3)})`;
      el.style.opacity = o.toFixed(3);
    }

    function cursorAt(t, L) {
      const rest = { x: 470, y: 400 };
      if (t < P.start) return M.mixP({ x: 300, y: 430 }, L.main, M.easeInOut(M.span(t, 100, P.start - 60)));
      if (t < 5500) {
        const p = M.mixP(L.main, rest, M.easeInOut(M.span(t, P.start + 250, 1800)));
        const sway = M.span(t, 1800, 2400);
        return { x: p.x + 4 * sway * Math.sin(t / 700), y: p.y + 3 * sway * Math.cos(t / 900) };
      }
      if (t < P.modal + 700) return M.mixP(rest, L.play, M.easeInOut(M.span(t, 5500, P.play - 60)));
      if (t < P.game) return M.mixP(L.play, L.brew, M.easeInOut(M.span(t, P.modal + 700, P.brew - 60)));
      const top = L.tank.y - L.tank.h / 2 - 6;
      const aimHigh = { x: L.tank.x - L.tank.w / 2 + 130, y: top };
      const aim = { x: L.tank.x - L.tank.w / 2 + AIM_X, y: top };
      if (t < P.drop) {
        const a = M.mixP(L.brew, aimHigh, M.easeInOut(M.span(t, P.game, P.game + 380)));
        return M.mixP(a, aim, M.easeInOut(M.span(t, P.game + 420, P.drop - 80)));
      }
      return M.mixP(aim, { x: aim.x + 150, y: aim.y + 120 }, M.easeInOut(M.span(t, P.drop + 500, P.end - 300)));
    }

    function frame(t) {
      const L = layout();
      const running = t >= P.start;
      const focus = t < P.brk;
      const roundDone = t >= P.done;

      // The round: 25 minutes in under four seconds, slowing down for the last few seconds.
      const u = M.easeInOut(M.span(t, P.lapse0, P.done));
      const breakLeft = BREAK_SEC - Math.max(0, t - P.brk) / BREAK_LAPSE;
      const left = focus ? Math.ceil(FOCUS_SEC * (1 - u)) : Math.ceil(breakLeft);
      // Done: the full ring holds and glows, then sweeps back for the break.
      const filled = focus ? (roundDone ? 1 - M.easeIn(M.span(t, P.done + 150, P.brk)) : u) : (BREAK_SEC - breakLeft) / BREAK_SEC;
      const offset = (100 - 100 * filled).toFixed(2);
      fill.style.strokeDashoffset = offset;
      tFill.style.strokeDashoffset = offset;
      text.set(timeEl, clock(left));
      text.set(tTime, clock(left));
      card.dataset.phase = focus ? 'focus' : 'short_break';
      card.dataset.run = running ? 'running' : 'idle';
      tpomo.dataset.phase = !running ? 'idle' : focus ? 'focus' : 'break';
      text.set(phaseEl, focus ? 'Focus' : 'Short break');
      text.set(mainBtn, running ? 'Pause' : 'Start');
      pips.forEach((pip, i) => {
        const cls = i === 0 && roundDone ? 'is-done' : i === (roundDone ? 1 : 0) && running && focus ? 'is-current' : '';
        if (pip.className !== cls) pip.className = cls;
      });
      text.set(doneEl, `${roundDone ? 1 : 0} done today`);
      text.set(roundsEl, roundDone ? '1' : '0');
      text.set(xpEl, roundDone ? '+25' : '+0');
      host.classList.toggle('is-running', running);
      host.classList.toggle('is-done', roundDone);
      host.classList.toggle('is-bump', roundDone && t < P.done + 650);
      lapse.style.opacity = String(M.span(t, P.lapse0 - 200, P.lapse0) * (1 - M.span(t, P.done - 100, P.done + 200)));

      // The finish: a glow on the dial and a ring of sparkles.
      const glow = M.span(t, P.done, P.done + 140) * (1 - M.span(t, P.done + 400, P.brk + 600));
      dial.style.setProperty('--glow', glow.toFixed(3));
      sparkle(dialSparks, M, t, P.done, L.dial.x, L.dial.y, 118);

      // The break reward: the banner, the card's button and the top bar's Game button.
      const b = t < P.banner ? 0 : Math.min(1.04, M.spring(t - P.banner, { stiffness: 200, damping: 15 }));
      banner.style.opacity = M.clamp01(b * 1.4).toFixed(3);
      banner.style.transform = `translateY(${((1 - b) * 18).toFixed(2)}px) scale(${(0.94 + 0.06 * b).toFixed(4)})`;
      host.classList.toggle('has-game', t >= P.banner);
      const gs = t < P.banner + 120 ? 0 : Math.min(1.08, M.spring(t - P.banner - 120, { stiffness: 260, damping: 14 }));
      tGame.style.transform = `scale(${gs.toFixed(3)})`;
      tGame.style.opacity = M.clamp01(gs * 2).toFixed(3);
      playBtn.classList.toggle('is-hot', t >= P.play - 380 && t < P.modal);

      // The arcade opens.
      const m = t < P.modal ? 0 : M.spring(t - P.modal, { stiffness: 190, damping: 15 });
      back.style.opacity = (0.55 * M.span(t, P.modal - 80, P.modal + 260)).toFixed(3);
      modal.style.opacity = M.clamp01(m * 1.6).toFixed(3);
      modal.style.transform = `translateY(${((1 - m) * 26).toFixed(2)}px) scale(${(0.86 + 0.14 * m).toFixed(4)})`;
      modal.style.visibility = t >= P.modal ? 'visible' : 'hidden';
      brewBtn.classList.toggle('is-hot', t >= P.brew - 400 && t < P.game);
      const g = M.span(t, P.game, P.game + 260);
      menu.style.opacity = (1 - g).toFixed(3);
      game.style.opacity = g.toFixed(3);
      game.style.transform = `scale(${(0.97 + 0.03 * g).toFixed(4)})`;

      // Coffee Drop: the next bean follows the pointer along the top until the click.
      const cur = cursorAt(t, L);
      const tankLeft = L.tank.x - L.tank.w / 2;
      const heldX = Math.max(BEAN / 2, Math.min(TANK.w - BEAN / 2, cur.x - tankLeft));
      guide.style.opacity = t >= P.game + 200 && t < P.drop ? '1' : '0';
      guide.style.transform = `translateX(${heldX.toFixed(1)}px)`;
      place(espA, 128, floor(ESPRESSO), ESPRESSO);
      // it falls, lands with a squash, then the two beans pull together and pop
      const mid1 = { x: AIM_X, y: floor(BEAN) - BEAN / 2 };
      const pull = M.easeIn(M.span(t, LAND + 20, M1));
      if (t < P.drop) place(beanNew, heldX, FALL_TOP, BEAN, 1, M.span(t, P.game + 150, P.game + 350));
      else if (t < LAND) { const d = t - P.drop; place(beanNew, AIM_X, FALL_TOP + 0.5 * G * d * d, BEAN); }
      else {
        const sq = t < LAND + 90 ? 1 - 0.12 * Math.sin(Math.PI * ((t - LAND) / 90)) : 1;
        place(beanNew, AIM_X, M.lerp(LAND_Y, mid1.y, pull), BEAN, sq * (1 - 0.5 * pull), t < M1 ? 1 : 0);
      }
      place(beanA, AIM_X, M.lerp(floor(BEAN), mid1.y, pull), BEAN, 1 - 0.5 * pull, t < M1 ? 1 : 0);
      // the new cardamom springs out, drops to the floor and rolls into the other one
      const cS = t < M1 ? 0 : Math.min(1.12, M.spring(t - M1, { stiffness: 260, damping: 12 }));
      const cDrop = M.easeIn(M.span(t, M1 + 80, M1 + 240));
      const roll = M.easeInOut(M.span(t, M1 + 260, M2 - 40));
      const pull2 = M.easeIn(M.span(t, M2 - 120, M2));
      const cX = M.lerp(AIM_X, 50, roll);
      const meet = (cX + 20) / 2;
      place(cardNew, M.lerp(cX, meet, pull2), M.lerp(mid1.y, floor(CARDAMOM), cDrop), CARDAMOM, cS * (1 - 0.5 * pull2), t < M2 ? 1 : 0);
      place(cardA, M.lerp(20, meet, pull2), floor(CARDAMOM), CARDAMOM, 1 - 0.5 * pull2, t < M2 ? 1 : 0);
      const eS = t < M2 ? 0 : Math.min(1.14, M.spring(t - M2, { stiffness: 240, damping: 11 }));
      place(espNew, M.lerp(meet, 50, M.easeOut(M.span(t, M2 + 100, M2 + 500))), floor(ESPRESSO), ESPRESSO, eS, t < M2 ? 0 : 1);
      sparkle(mergeSparks, M, t, M1, AIM_X, mid1.y, 34);
      sparkle(comboSparks, M, t, M2, meet, floor(ESPRESSO), 54);
      text.set(scoreEl, String(t < M1 ? 0 : t < M2 ? 12 : 36));
      scoreEl.classList.toggle('is-bump', (t >= M1 && t < M1 + 400) || (t >= M2 && t < M2 + 400));
      const cb = t < M2 ? 0 : Math.min(1.1, M.spring(t - M2, { stiffness: 220, damping: 12 }));
      combo.style.opacity = (M.clamp01(cb) * (1 - M.span(t, M2 + 1200, M2 + 1500))).toFixed(3);
      combo.style.transform = `scale(${(0.6 + 0.4 * cb).toFixed(3)})`;
      text.set(breakEl, clock(Math.ceil(breakLeft)));

      drawCursor(cursorEl, M, t, cur, [P.start, P.play, P.brew, P.drop], { end: P.end });
    }

    function reset() {
      text.clear();
      spots = null;
    }

    return { duration: P.end, poster: P.modal + 900, frame, reset };
  });

  // ================================================================ today-bento
  const B = { custom: 900, edit: 950, grab: 2450, dragEnd: 4200, drop: 4350, add: 6000, done: 8000, end: 9800 };
  const COLS = 12;
  const GAP = 10;
  const ROW = 38;
  // Cards as [col, row, width, height] on the 12-column board: where they start and where they end up.
  const CARDS = {
    schedule: { from: [0, 0, 5, 3], to: [3, 0, 5, 3] },
    due: { from: [5, 0, 4, 3], to: [8, 0, 4, 3] },
    focus: { from: [9, 0, 3, 3], to: [0, 2, 3, 3] },
    note: { from: [0, 3, 3, 2], to: [0, 0, 3, 2] },
    next: { from: [3, 3, 6, 2], to: [3, 3, 6, 2] },
    attend: { from: [9, 3, 3, 2], to: [9, 3, 3, 2] },
  };
  const ORDER = ['schedule', 'due', 'focus', 'note', 'next', 'attend'];
  const REFLOW_DELAY = { schedule: 0, due: 60, focus: 110, next: 0 };
  // Shelf previews: the same miniature shapes as the real widget dock (bento/dock.js), on a 96 x 52 canvas.
  const bars = (rows) => rows.map(([y, w, a]) => [8, y, w, 5, a]);
  const SHELF = [
    ['attend', 'Attendance Health', bars([[11, 60, 1], [24, 40, 1], [37, 74, 0]])],
    ['cal', 'Month calendar', Array.from({ length: 28 }, (_, i) => [8 + (i % 7) * 11, 8 + Math.floor(i / 7) * 10, 8, 7, i === 10 ? 1 : 0])],
    ['news', 'Announcements', bars([[9, 34, 1], [18, 78, 0], [31, 28, 1], [40, 70, 0]])],
    ['links', 'Course links', [[8, 8, 38, 16, 0], [49, 8, 38, 16, 0], [8, 27, 38, 16, 0], [49, 27, 38, 16, 0], [14, 13, 20, 5, 1]]],
    ['web', 'Web page', [[8, 8, 80, 7, 0], [11, 10, 3, 3, 1], [8, 19, 80, 25, 0], [20, 27, 56, 8, 1]]],
  ];
  const preview = (shapes) => `<svg viewBox="0 0 96 52" aria-hidden="true">${shapes.map(([x, y, w, h, a]) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2"${a ? ' class="is-accent"' : ''}/>`).join('')}</svg>`;
  // Card parts shared by the board demos (as the real cards in today/widgets/*.js).
  // Narrow cards get the icon-only Remove, so the name chip keeps its line.
  const edit = (title, narrow) => `<div class="pk-sd-b-edit"><span class="pk-sd-b-chip">${title}</span><span class="pk-sd-btn is-xs${narrow ? ' is-icon' : ''}">${narrow ? icon('close', 10) : 'Remove'}</span><i class="pk-sd-b-resize"></i></div>`;
  const lesson = (code, name, at, c) => `<div class="pk-sd-b-class"><i style="background:var(--course-c${c})"></i><div><b>${code}</b><span>${name}</span></div><em>${at}</em></div>`;
  const due = (name, when, hot) => `<div class="pk-sd-b-due"><i${hot ? ' class="is-hot"' : ''}></i><span>${name}</span><em${hot ? ' class="is-hot"' : ''}>${when}</em></div>`;
  const bar = (code, pct, c) => `<div class="pk-sd-b-att"><span>${code}</span><div><i data-pct="${pct}" style="background:var(--course-c${c})"></i></div><em>${pct}%</em></div>`;

  Show.define('today-bento', (host, ctx) => {
    const { motion: M } = ctx;
    const mac = ctx.platform === 'darwin';
    const esc = ctx.esc || ((s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
    host.classList.add('pk-sd', 'pk-sd-bento');
    host.dataset.os = mac ? 'mac' : 'win';
    const day = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase();
    host.innerHTML = `
      <div class="pk-sd-world">
        ${windowChrome(mac, `
          <div class="pk-sd-b-head">
            <div><div class="pk-sd-kicker">${esc(day)}</div><div class="pk-sd-b-hello">Good morning</div></div>
            <span class="pk-sd-btn pk-sd-b-custom" data-sd="custom">${icon('grid', 13)}<span>Customize</span></span>
          </div>
          <div class="pk-sd-b-board">
            <div class="pk-sd-b-landing"></div>
            <div class="pk-sd-b-cell" data-card="schedule"><div class="pk-sd-b-card">
              <div class="pk-sd-b-h"><span>Today's classes</span><em>3</em></div>
              ${lesson('IT6012', 'Web Dev Lab', '09:00', 0)}${lesson('IT6011', 'Security', '11:00', 1)}${lesson('IT7001', 'Databases', '14:00', 2)}
            </div>${edit('Timetable')}</div>
            <div class="pk-sd-b-cell" data-card="due"><div class="pk-sd-b-card">
              <div class="pk-sd-b-h"><span>Due soon</span><em>3</em></div>
              ${due('Sprint 2 brief', 'Today', true)}${due('Lab 5 quiz', 'Tue')}${due('Report draft', 'Thu')}
            </div>${edit('Deadlines')}</div>
            <div class="pk-sd-b-cell" data-card="focus"><div class="pk-sd-b-card pk-sd-b-focus">
              <div class="pk-sd-b-h"><span class="is-tone">Focus</span><span class="pk-sd-b-pips"><i></i><i></i><i></i><i></i></span></div>
              <div class="pk-sd-b-dial"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="46"></circle></svg><b>25:00</b></div>
              <span class="pk-sd-btn is-primary is-xs">Start</span>
            </div>${edit('Pomodoro', true)}</div>
            <div class="pk-sd-b-cell" data-card="note"><div class="pk-sd-b-card pk-sd-b-note">
              <div class="pk-sd-b-h"><span>Sticky note</span></div>
              <div class="pk-sd-b-li">☐ Bring USB to lab</div><div class="pk-sd-b-li">☑ Email Sprint 2 team</div>
            </div>${edit('Sticky note', true)}</div>
            <div class="pk-sd-b-cell" data-card="next"><div class="pk-sd-b-card pk-sd-b-next">
              <div><span class="pk-sd-b-pill">UP NEXT · CLASS</span><b>IT6012 Web Dev Lab</b><span class="pk-sd-b-sub">Room 36.104, Building 36</span></div>
              <div class="pk-sd-b-count"><b class="pk-sd-b-clock">00:42:10</b><span>starts in</span></div>
            </div>${edit('Up Next')}</div>
            <div class="pk-sd-b-cell" data-card="attend"><div class="pk-sd-b-card">
              <div class="pk-sd-b-h"><span>Attendance</span><em class="is-ok">Safe</em></div>
              ${bar('IT6012', 96, 0)}${bar('IT6011', 88, 1)}
            </div>${edit('Attendance', true)}</div>
            <div class="pk-sd-b-sparks">${sparks(10)}</div>
          </div>
          <div class="pk-sd-b-shelf">
            <div class="pk-sd-b-shelf-head">
              <b>Widgets</b>
              <span class="pk-sd-b-tabs"><i class="is-on">All</i><i>Overview</i><i>Schedule</i><i>Coursework</i><i>Tools</i></span>
              <span class="pk-sd-b-hint">Drag onto the page, or press Add</span>
              <span class="pk-sd-btn is-ghost is-xs">Hide</span>
              <span class="pk-sd-btn is-primary is-xs" data-sd="done">${icon('check', 11)}<span>Done</span></span>
            </div>
            <div class="pk-sd-b-shelf-row">${SHELF.map(([id, name, shapes]) => `
              <div class="pk-sd-b-dock" data-dock="${id}">${preview(shapes)}<div class="pk-sd-b-dock-name">${name}</div><span class="pk-sd-btn is-xs"${id === 'attend' ? ' data-sd="add"' : ''}>Add</span></div>`).join('')}
            </div>
          </div>`)}
        <div class="pk-sd-b-ghost">Attendance Health</div>
        ${CURSOR}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sd-world');
    const board = $('.pk-sd-b-board');
    const cells = Object.fromEntries(ORDER.map((id) => [id, host.querySelector(`[data-card="${id}"]`)]));
    const landing = $('.pk-sd-b-landing');
    const shelf = $('.pk-sd-b-shelf');
    const attendDock = $('[data-dock="attend"]');
    const ghost = $('.pk-sd-b-ghost');
    const customBtn = $('[data-sd="custom"]');
    const addBtn = $('[data-sd="add"]');
    const doneBtn = $('[data-sd="done"]');
    const boardSparks = [...host.querySelectorAll('.pk-sd-b-sparks .pk-sd-spark')];
    const attBars = [...host.querySelectorAll('.pk-sd-b-att i')];
    const cursorEl = $('.pk-sd-cursor');
    const clockEl = $('.pk-sd-b-clock');
    const text = textCache();

    const colW = () => (board.offsetWidth ? (board.offsetWidth - (COLS - 1) * GAP) / COLS : 42);
    const rect = ([c, r, w, h]) => {
      const cw = colW();
      return { x: c * (cw + GAP), y: r * (ROW + GAP), w: w * cw + (w - 1) * GAP, h: h * ROW + (h - 1) * GAP };
    };
    const put = (el, r, extra = '') => {
      el.style.width = `${r.w.toFixed(1)}px`;
      el.style.height = `${r.h.toFixed(1)}px`;
      el.style.transform = `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)${extra}`;
    };
    const mix = (a, b, k) => ({ x: M.lerp(a.x, b.x, k), y: M.lerp(a.y, b.y, k), w: M.lerp(a.w, b.w, k), h: M.lerp(a.h, b.h, k) });

    let spots = null;
    function layout() {
      if (spots) return spots;
      const bp = stagePos(board, world, { x: 391, y: 184, w: 614, h: 200 });
      const origin = { x: bp.x - bp.w / 2, y: bp.y - bp.h / 2 };
      const centre = (r) => ({ x: origin.x + r.x + r.w / 2, y: origin.y + r.y + r.h / 2 });
      spots = {
        origin,
        custom: stagePos(customBtn, world, { x: 650, y: 60 }),
        add: stagePos(addBtn, world, { x: 130, y: 410 }),
        done: stagePos(doneBtn, world, { x: 670, y: 322 }),
        dock: stagePos(attendDock, world, { x: 130, y: 380 }),
        shelfDrop: (shelf.offsetHeight || 100) + 16,
        noteFrom: centre(rect(CARDS.note.from)),
        noteTo: centre(rect(CARDS.note.to)),
        attend: centre(rect(CARDS.attend.to)),
      };
      return spots;
    }

    // Where the pointer holds the sticky note, and the curve it carries it along.
    const GRAB = { x: -18, y: -6 };
    function dragPoint(t, L) {
      const u = M.easeInOut(M.span(t, B.grab + 120, B.dragEnd));
      const a = { x: L.noteFrom.x + GRAB.x, y: L.noteFrom.y + GRAB.y };
      const b = { x: L.noteTo.x + GRAB.x + 6, y: L.noteTo.y + GRAB.y + 4 };
      return M.quad(a, { x: (a.x + b.x) / 2 + 210, y: Math.min(a.y, b.y) - 30 }, b, u);
    }

    function cursorAt(t, L) {
      const start = { x: 560, y: 400 };
      if (t < B.edit + 200) return M.mixP(start, L.custom, M.easeInOut(M.span(t, 120, B.custom - 60)));
      const grabP = { x: L.noteFrom.x + GRAB.x, y: L.noteFrom.y + GRAB.y };
      if (t < B.grab + 120) return M.mixP(L.custom, grabP, M.easeInOut(M.span(t, B.edit + 450, B.grab - 80)));
      if (t < B.drop + 300) return dragPoint(Math.min(t, B.dragEnd), L);
      const end = dragPoint(B.dragEnd, L);
      if (t < B.add + 200) return M.mixP(end, L.add, M.easeInOut(M.span(t, B.drop + 500, B.add - 70)));
      if (t < B.done) return M.mixP(L.add, L.done, M.easeInOut(M.span(t, B.add + 900, B.done - 70)));
      return M.mixP(L.done, { x: 560, y: 260 }, M.easeInOut(M.span(t, B.done + 400, B.end - 300)));
    }

    function frame(t) {
      const L = layout();
      const editing = t >= B.edit && t < B.done + 60;
      host.classList.toggle('is-editing', editing);
      customBtn.classList.toggle('is-on', editing);

      // Edit overlays fade in card by card, and out together on Done.
      ORDER.forEach((id, i) => {
        const on = M.span(t, B.edit + i * 45, B.edit + 220 + i * 45) * (1 - M.span(t, B.done + 40, B.done + 260));
        cells[id].style.setProperty('--edit', on.toFixed(3));
      });

      // The shelf rises from the bottom of the window, and sinks again on Done.
      const s = t < B.edit ? 0 : M.spring(t - B.edit - 40, { stiffness: 170, damping: 16 });
      const sDown = M.easeIn(M.span(t, B.done + 60, B.done + 420));
      shelf.style.transform = `translateY(${(((1 - s) + sDown) * L.shelfDrop).toFixed(1)}px)`;

      // The sticky note: picked up, carried, then dropped onto its landing spot.
      const cur = cursorAt(t, L);
      const held = t >= B.grab && t < B.drop;
      const note = cells.note;
      const nFrom = rect(CARDS.note.from);
      const nTo = rect(CARDS.note.to);
      const carried = (p) => ({ x: p.x - L.origin.x - GRAB.x - nFrom.w / 2, y: p.y - L.origin.y - GRAB.y - nFrom.h / 2, w: nFrom.w, h: nFrom.h });
      let lift = 0;
      if (t < B.grab) put(note, nFrom);
      else if (t < B.drop) {
        const p = dragPoint(Math.min(t, B.dragEnd), L);
        const prev = dragPoint(Math.min(t, B.dragEnd) - 40, L);
        lift = M.clamp01(M.spring(t - B.grab, { stiffness: 260, damping: 16 }));
        const tilt = Math.max(-5, Math.min(5, (p.x - prev.x) * 0.35));
        put(note, carried(p), ` rotate(${tilt.toFixed(2)}deg) scale(${(1 + 0.04 * lift).toFixed(4)})`);
      } else {
        const k = M.spring(t - B.drop, { stiffness: 230, damping: 15 });
        lift = 1 - M.clamp01(k);
        put(note, mix(carried(dragPoint(B.dragEnd, L)), nTo, k), ` scale(${(1 + 0.04 * lift).toFixed(4)})`);
      }
      note.classList.toggle('is-dragging', held);
      note.style.setProperty('--lift', lift.toFixed(3));

      // The landing outline snaps to the spot under the pointer while it is carried.
      const overAt = B.grab + 120 + (B.dragEnd - B.grab - 120) * 0.55;
      put(landing, t < overAt ? nFrom : mix(nFrom, nTo, M.clamp01(M.spring(t - overAt, { stiffness: 320, damping: 20 }))));
      landing.style.opacity = (M.span(t, B.grab, B.grab + 160) * (1 - M.span(t, B.drop, B.drop + 160))).toFixed(3);

      // The others move only once it is let go, each on a spring.
      ['schedule', 'due', 'focus', 'next'].forEach((id) => {
        const { from, to } = CARDS[id];
        // The long trip (Pomodoro, across the board) settles without overshoot, so it never swings past the board's edge.
        const k = t < B.drop ? 0 : M.spring(t - B.drop - REFLOW_DELAY[id], { stiffness: 190, damping: id === 'focus' ? 24 : 16 });
        put(cells[id], mix(rect(from), rect(to), k));
      });

      // Add from the shelf: a chip flies to the first free space, the card springs in and leaves the shelf.
      const attend = cells.attend;
      const aS = t < B.add + 380 ? 0 : M.spring(t - B.add - 380, { stiffness: 210, damping: 17 });
      put(attend, rect(CARDS.attend.to), ` scale(${(0.6 + 0.4 * aS).toFixed(4)})`);
      attend.style.opacity = M.clamp01(aS * 1.5).toFixed(3);
      attend.style.setProperty('--glow', (M.span(t, B.add + 380, B.add + 520) * (1 - M.span(t, B.add + 900, B.add + 1700))).toFixed(3));
      const gu = M.span(t, B.add + 40, B.add + 420);
      const gp = M.quad(L.dock, { x: (L.dock.x + L.attend.x) / 2, y: L.attend.y - 80 }, L.attend, M.easeInOut(gu));
      ghost.style.opacity = t >= B.add + 40 && t < B.add + 440 ? String(Math.min(1, gu * 5)) : '0';
      ghost.style.transform = `translate(${gp.x.toFixed(1)}px, ${gp.y.toFixed(1)}px) translate(-50%, -50%) scale(${(1 - 0.2 * gu).toFixed(3)})`;
      sparkle(boardSparks, M, t, B.add + 420, L.attend.x - L.origin.x, L.attend.y - L.origin.y, 92);
      // The tile fades before its slot closes, so it never sits half-faded over its neighbour.
      const leave = M.easeInOut(M.span(t, B.add + 250, B.add + 650));
      attendDock.style.opacity = (1 - M.span(t, B.add + 120, B.add + 320)).toFixed(3);
      attendDock.style.marginRight = `${(-(attendDock.offsetWidth + 10 || 112) * leave).toFixed(1)}px`;
      attendDock.style.transform = `scale(${(1 - 0.3 * leave).toFixed(3)})`;
      const grow = M.easeOut(M.span(t, B.add + 700, B.add + 1700));
      attBars.forEach((el) => { el.style.width = `${(Number(el.dataset.pct) * grow).toFixed(1)}%`; });

      // What the pointer is about to press lights up.
      customBtn.classList.toggle('is-hot', t >= B.custom - 350 && t < B.custom + 120);
      addBtn.classList.toggle('is-hot', t >= B.add - 350 && t < B.add + 150);
      doneBtn.classList.toggle('is-hot', t >= B.done - 350 && t < B.done + 150);

      // Up Next keeps counting down.
      const secs = 42 * 60 + 10 - Math.floor(t / 1000);
      text.set(clockEl, `00:${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`);

      drawCursor(cursorEl, M, t, cur, [B.custom, B.add, B.done], { held, end: B.end });
      cursorEl.classList.toggle('is-grab', held);
    }

    function reset() {
      text.clear();
      spots = null;
    }

    return { duration: B.end, poster: B.grab + 120 + (B.dragEnd - B.grab - 120) * 0.62, frame, reset };
  });

  // ================================================================ bento-resize
  // The corner handle in customize mode (today/bento/editMode.js): the card stays put while the landing outline snaps
  // a row at a time under the pointer, then on release the card grows and the cards below it make room
  // (shared/bentoGrid.js resizeItem + compact).
  const RZ = { grab: 1250, rows: 1450, hold: 2550, rows2: 2950, release: 4300, done: 6700, end: 8000 };
  const RZ_ROW = 32;
  const RZ_GAP = 8;
  const RZ_CARDS = {
    schedule: { from: [0, 0, 5, 3], to: [0, 0, 5, 5] },
    due: { from: [5, 0, 4, 3] },
    focus: { from: [9, 0, 3, 3] },
    note: { from: [0, 3, 2, 2], to: [0, 5, 2, 2] },
    attend: { from: [2, 3, 3, 2], to: [2, 5, 3, 2] },
    next: { from: [5, 3, 7, 2] },
  };
  const RZ_ORDER = Object.keys(RZ_CARDS);

  Show.define('bento-resize', (host, ctx) => {
    const { motion: M } = ctx;
    const mac = ctx.platform === 'darwin';
    host.classList.add('pk-sd', 'pk-sd-bento', 'pk-sd-bsz');
    host.dataset.os = mac ? 'mac' : 'win';
    host.innerHTML = `
      <div class="pk-sd-world">
        ${windowChrome(mac, `
          <div class="pk-sd-b-head">
            <div><div class="pk-sd-kicker">TODAY</div><div class="pk-sd-b-hello">Good afternoon</div></div>
            <span class="pk-sd-btn pk-sd-b-custom">${icon('grid', 13)}<span>Customize</span></span>
          </div>
          <div class="pk-sd-b-board">
            <div class="pk-sd-b-landing"></div>
            <div class="pk-sd-b-cell" data-card="schedule"><div class="pk-sd-b-card">
              <div class="pk-sd-b-h"><span>Today's classes</span><em>5</em></div>
              ${lesson('IT6012', 'Web Dev Lab', '09:00', 0)}${lesson('IT6011', 'Security', '11:00', 1)}${lesson('IT7001', 'Databases', '13:00', 2)}
              ${lesson('IT6013', 'Networks', '14:30', 3)}${lesson('IT5002', 'Statistics', '16:00', 4)}
            </div>${edit('Timetable')}</div>
            <div class="pk-sd-b-cell" data-card="due"><div class="pk-sd-b-card">
              <div class="pk-sd-b-h"><span>Due soon</span><em>3</em></div>
              ${due('Sprint 2 brief', 'Today', true)}${due('Lab 5 quiz', 'Tue')}${due('Report draft', 'Thu')}
            </div>${edit('Deadlines')}</div>
            <div class="pk-sd-b-cell" data-card="focus"><div class="pk-sd-b-card pk-sd-b-focus">
              <div class="pk-sd-b-h"><span class="is-tone">Focus</span><span class="pk-sd-b-pips"><i></i><i></i><i></i><i></i></span></div>
              <div class="pk-sd-b-dial"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="46"></circle></svg><b>25:00</b></div>
            </div>${edit('Pomodoro', true)}</div>
            <div class="pk-sd-b-cell" data-card="note"><div class="pk-sd-b-card pk-sd-b-note">
              <div class="pk-sd-b-h"><span>Note</span></div>
              <div class="pk-sd-b-li">☐ USB for lab</div>
            </div>${edit('Note', true)}</div>
            <div class="pk-sd-b-cell" data-card="attend"><div class="pk-sd-b-card">
              <div class="pk-sd-b-h"><span>Attendance</span><em class="is-ok">Safe</em></div>
              ${bar('IT6012', 96, 0)}${bar('IT6011', 88, 1)}
            </div>${edit('Attendance', true)}</div>
            <div class="pk-sd-b-cell" data-card="next"><div class="pk-sd-b-card pk-sd-b-next">
              <div><span class="pk-sd-b-pill">UP NEXT · CLASS</span><b>IT6013 Networks</b><span class="pk-sd-b-sub">Room 36.104, Building 36</span></div>
              <div class="pk-sd-b-count"><b>01:12:40</b><span>starts in</span></div>
            </div>${edit('Up Next')}</div>
            <div class="pk-sd-b-sparks">${sparks(10)}</div>
          </div>
          <div class="pk-sd-b-shelf">
            <div class="pk-sd-b-shelf-head">
              <b>Widgets</b>
              <span class="pk-sd-b-hint">Drag onto the page, or press Add</span>
              <span class="pk-sd-btn is-ghost is-xs">Show</span>
              <span class="pk-sd-btn is-primary is-xs pk-sd-bsz-done">${icon('check', 11)}<span>Done</span></span>
            </div>
          </div>`)}
        ${CURSOR}
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-sd-world');
    const board = $('.pk-sd-b-board');
    const cells = Object.fromEntries(RZ_ORDER.map((id) => [id, host.querySelector(`[data-card="${id}"]`)]));
    const landing = $('.pk-sd-b-landing');
    const shelf = $('.pk-sd-b-shelf');
    const customBtn = $('.pk-sd-b-custom');
    const doneBtn = $('.pk-sd-bsz-done');
    const handle = cells.schedule.querySelector('.pk-sd-b-resize');
    const boardSparks = [...host.querySelectorAll('.pk-sd-b-sparks .pk-sd-spark')];
    const cursorEl = $('.pk-sd-cursor');
    host.querySelectorAll('.pk-sd-b-att i').forEach((el) => { el.style.width = `${el.dataset.pct}%`; });

    const pitch = RZ_ROW + RZ_GAP;
    const colW = () => (board.offsetWidth ? (board.offsetWidth - 11 * RZ_GAP) / 12 : 44);
    const rect = ([c, r, w, h]) => {
      const cw = colW();
      return { x: c * (cw + RZ_GAP), y: r * pitch, w: w * cw + (w - 1) * RZ_GAP, h: h * RZ_ROW + (h - 1) * RZ_GAP };
    };
    const mix = (a, b, k) => ({ x: M.lerp(a.x, b.x, k), y: M.lerp(a.y, b.y, k), w: M.lerp(a.w, b.w, k), h: M.lerp(a.h, b.h, k) });
    const put = (el, r) => {
      el.style.width = `${r.w.toFixed(1)}px`;
      el.style.height = `${r.h.toFixed(1)}px`;
      el.style.transform = `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)`;
    };

    // The pointer's path, in board coordinates: onto the handle, down a row, a short pause, down one more.
    const grip = (h) => { const r = rect([0, 0, 5, h]); return { x: r.w - 11, y: r.h - 11 }; };
    function dragAt(t) {
      const wob = 5 * Math.sin(M.span(t, RZ.rows, RZ.release) * Math.PI * 2);
      const a = grip(3);
      const b = grip(4);
      const c = grip(5);
      const p = t < RZ.hold ? M.mixP(a, b, M.easeInOut(M.span(t, RZ.rows, RZ.hold))) : M.mixP(b, c, M.easeInOut(M.span(t, RZ.rows2, RZ.release - 250)));
      return { x: p.x + wob, y: p.y };
    }
    // The card height the landing shows for a pointer at board y (the row under the pointer, as drag.pointToCell).
    const rowsAt = (y) => Math.max(3, Math.min(5, Math.floor(y / pitch) + 1));

    let spots = null;
    function layout() {
      if (spots) return spots;
      const bp = stagePos(board, world, { x: 391, y: 232, w: 614, h: 272 });
      const origin = { x: bp.x - bp.w / 2, y: bp.y - bp.h / 2 };
      // When the landing reaches 4 and then 5 rows: the first moment the pointer enters each row.
      const snaps = [];
      let h = 3;
      for (let t = RZ.rows; t <= RZ.release; t += 10) {
        const next = rowsAt(dragAt(t).y);
        if (next !== h) { snaps.push({ t, from: h, to: next }); h = next; }
      }
      spots = {
        origin,
        snaps,
        custom: stagePos(customBtn, world, { x: 650, y: 60 }),
        done: stagePos(doneBtn, world, { x: 670, y: 380 }),
        handle: stagePos(handle, world, { x: 300, y: 170 }),
        sched: rect(RZ_CARDS.schedule.to),
      };
      return spots;
    }

    function cursorAt(t, L) {
      const o = L.origin;
      const onBoard = (p) => ({ x: o.x + p.x, y: o.y + p.y });
      const start = { x: 560, y: 410 };
      if (t < RZ.grab) return M.mixP(start, onBoard(grip(3)), M.easeInOut(M.span(t, 150, RZ.grab - 80)));
      if (t < RZ.release + 300) return onBoard(dragAt(t));
      const end = onBoard(dragAt(RZ.release));
      if (t < RZ.done + 150) return M.mixP(end, L.done, M.easeInOut(M.span(t, RZ.release + 700, RZ.done - 70)));
      return M.mixP(L.done, { x: 560, y: 300 }, M.easeInOut(M.span(t, RZ.done + 400, RZ.end - 300)));
    }

    function frame(t) {
      const L = layout();
      const editing = t < RZ.done + 60;
      customBtn.classList.toggle('is-on', editing);
      host.classList.toggle('is-editing', editing);
      const off = M.span(t, RZ.done + 40, RZ.done + 260);
      // The demo opens already in customize mode (the overlays and the shelf are there from the first frame).
      RZ_ORDER.forEach((id) => cells[id].style.setProperty('--edit', (1 - off).toFixed(3)));
      shelf.style.transform = `translateY(${(M.easeIn(M.span(t, RZ.done + 60, RZ.done + 420)) * 70).toFixed(1)}px)`;

      // While the handle is held, only the landing moves, snapping a row at a time.
      const held = t >= RZ.grab && t < RZ.release;
      const sched = cells.schedule;
      sched.classList.toggle('is-dragging', held);
      handle.classList.toggle('is-held', held || (t >= RZ.grab - 250 && t < RZ.grab));
      let shown = rect(RZ_CARDS.schedule.from);
      for (const s of L.snaps) {
        if (t < s.t) break;
        shown = mix(rect([0, 0, 5, s.from]), rect([0, 0, 5, s.to]), M.clamp01(M.spring(t - s.t, { stiffness: 340, damping: 20 })));
      }
      put(landing, shown);
      landing.style.opacity = (M.span(t, RZ.grab, RZ.grab + 140) * (1 - M.span(t, RZ.release + 60, RZ.release + 260))).toFixed(3);

      // Let go: the card grows into the outline, and the two cards under it step down on springs.
      const grow = t < RZ.release ? 0 : M.spring(t - RZ.release, { stiffness: 200, damping: 15 });
      put(sched, mix(rect(RZ_CARDS.schedule.from), rect(RZ_CARDS.schedule.to), grow));
      sched.style.setProperty('--glow', (M.span(t, RZ.release + 120, RZ.release + 280) * (1 - M.span(t, RZ.release + 700, RZ.release + 1500))).toFixed(3));
      ['note', 'attend'].forEach((id, i) => {
        const { from, to } = RZ_CARDS[id];
        const k = t < RZ.release ? 0 : M.spring(t - RZ.release - 50 - i * 60, { stiffness: 190, damping: 14 });
        put(cells[id], mix(rect(from), rect(to), k));
      });
      ['due', 'focus', 'next'].forEach((id) => put(cells[id], rect(RZ_CARDS[id].from)));
      sparkle(boardSparks, M, t, RZ.release + 160, L.sched.x + L.sched.w, L.sched.y + L.sched.h, 46);

      doneBtn.classList.toggle('is-hot', t >= RZ.done - 350 && t < RZ.done + 150);
      drawCursor(cursorEl, M, t, cursorAt(t, L), [RZ.done], { held, end: RZ.end });
      cursorEl.classList.toggle('is-grab', held);
    }

    return { duration: RZ.end, poster: RZ.rows2 + 600, frame, reset() { spots = null; } };
  });
})(typeof window !== 'undefined' ? window : globalThis);
