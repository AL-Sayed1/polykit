// Docs demo "kip-dragout": Kip is pulled out of his card on Today, thrown at the side of the screen, bounces off, lands
// at the bottom, walks, gets petted, opens his round menu and saves a task, then is brought home. Drawn live from the
// app's own parts: his room (kip/room.js), his body on the desktop (kipPet/body.js), his menu (kipPet/poses.js,
// kip/icons.js, 24-kip-pet.css) and his bubble (kip/bubble.js). Motion follows the app's physics
// (src/main/kipPhysics.js): gravity, a 0.42 floor bounce, a squash on every hit, a lean from his speed.
(function attachHelpShowcaseKip(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  const TASK_TEXT = 'Print Sprint 2 brief';
  const T = {
    press: 1200, pop: 1900, wind: 2650, throwAt: 2950, wall: 3510,
    legs: 5500, walkEnd: 6800, rubFrom: 7500, hearts: [7700, 8200, 8700], click: 9200,
    ring: 9430, pick: 10300, type0: 10650, enter: 12000, dockGo: 13000, dockClick: 13900, home: 14650, end: 15900,
  };
  const CHAR_MS = 62;
  const G = 0.0013; // px per ms^2 on this stage (the app's 2600 px/s^2, scaled to the demo's screen)
  const FLOOR_BOUNCE = 0.42;

  const CRISP = 3; // a room is drawn this many times larger than shown, so its pixels stay even at any size

  /**
   * Kip in his room for a demo: `view` is the part of the room that shows, { x, y, w, h } in art pixels. draw() puts
   * it on `screen` (a canvas), nothing until his art has loaded.
   */
  Show.kipRoom = (screen, view, { kip, things = [], sky = 'night' }) => {
    const Art = pkRoot.PolyKitKipArt;
    const art = screen.ownerDocument.createElement('canvas');
    const room = new pkRoot.PolyKitKipRoom.Room(art, kip);
    room.furnish((id) => things.includes(id));
    room.setSky(sky);
    room.setCam({ scale: 1, ...view });
    Object.assign(screen, { width: view.w * CRISP, height: view.h * CRISP });
    let ready = false;
    const draw = () => {
      if (!ready) return;
      room.draw();
      const x = screen.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(art, 0, 0, screen.width, screen.height);
    };
    Promise.all([Art.loadThings(), Art.loadRoom('studio')]).then(() => {
      ready = true;
      draw();
    });
    return { room, draw };
  };

  Show.define('kip-dragout', (host, ctx) => {
    const { motion: M, WIDTH, HEIGHT } = ctx;
    const Poses = pkRoot.PolyKitKipPetPoses;
    const { icon } = pkRoot.PolyKitKipIcons;
    const { Body, STAND, SCALES } = pkRoot.PolyKitKipPetBody;
    const { Kip, FLOOR: FEET } = pkRoot.PolyKitKipSprite;
    const { KIP } = pkRoot.PolyKitKipRoom;
    const { Bubble } = pkRoot.PolyKitKipBubble;
    const mac = ctx.platform === 'darwin';
    const esc = ctx.esc || ((s) => String(s));

    // ---------------------------------------------------------------- geometry (stage px)
    const WORK_BOTTOM = mac ? 404 : 420;
    const WIN = { x: 40, y: mac ? 38 : 30, w: 440, h: 290 };
    const CARD = { x: WIN.x + 200, y: WIN.y + 72, w: 226, h: 138 };
    const S0 = 0.9; // CSS pixels per art pixel in his card, and on this desktop
    const SD = 1.1;
    const HALF = 36; // art pixels from his feet to the middle of him
    const VIEW = { w: Math.round(CARD.w / S0), h: Math.round(CARD.h / S0) }; // the part of his room the card shows
    VIEW.x = Math.round(KIP.x + 52 - VIEW.w / 2);
    VIEW.y = KIP.y + FEET + 24 - VIEW.h;
    const HOME = { x: CARD.x + (KIP.x + 52 - VIEW.x) * S0, y: CARD.y + (KIP.y + FEET - HALF - VIEW.y) * S0 }; // the middle of him in the card
    const FLOOR = WORK_BOTTOM - HALF * SD;
    const WALL = { x: WIDTH - 42 * SD, y: 214 };
    const WIND = { x: 470, y: 236 };
    const BACK = { x: 432, y: 258 };
    const LAND_X = 596;
    const WALK_X = 520;
    const HOLD = 6; // he hangs this far below the pointer when carried

    // ---------------------------------------------------------------- the scene
    const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date());
    host.classList.add('pk-kd');
    host.dataset.os = mac ? 'mac' : 'win';
    host.innerHTML = `
      <div class="pk-kd-world">
        <div class="pk-kd-wall"></div>
        ${mac ? `<div class="pk-kd-menubar"><span class="pk-kd-apple"></span><b>PolyKit</b><span>File</span><span>Edit</span><span>View</span><span>Window</span><span class="pk-kd-clock">${esc(clock)}</span></div>` : ''}
        <div class="pk-kd-window" style="left:${WIN.x}px;top:${WIN.y}px;width:${WIN.w}px;height:${WIN.h}px">
          <div class="pk-kd-titlebar">${mac ? '<i></i><i></i><i></i>' : '<span class="pk-kd-wctl">&#8211;&nbsp;&nbsp;&#9633;&nbsp;&nbsp;&#10005;</span>'}</div>
          <div class="pk-kd-side">
            <div class="pk-kd-brand"><img src="../../assets/icon.png" alt="" /><span></span></div>
            <i class="is-on"></i><i></i><i></i><i></i><i></i><i></i>
          </div>
          <div class="pk-kd-main">
            <div class="pk-kd-kicker"></div>
            <div class="pk-kd-hello">Good evening</div>
            <div class="pk-kd-tiles"><div><span>DUE THIS WEEK</span><b class="pk-kd-due">5</b></div><div><span>NEXT CLASS</span><b>IT6012</b></div></div>
            <div class="pk-kd-lines"><i></i><i></i><i></i></div>
          </div>
          <div class="pk-kd-card" style="left:${CARD.x - WIN.x}px;top:${CARD.y - WIN.y}px;width:${CARD.w}px;height:${CARD.h.toFixed(1)}px">
            <canvas class="pk-kd-room"></canvas>
            <div class="pk-kd-out"><p>Kip is out on your desktop</p><span class="pk-kd-btn" data-kd="dock">Bring him home</span></div>
          </div>
        </div>
        <div class="pk-kd-bar">${mac ? '<div class="pk-kd-dock"><i></i><i></i><img src="../../assets/icon.png" alt="" /><i></i><i></i></div>' : `<div class="pk-kd-taskicons"><i></i><i></i><img src="../../assets/icon.png" alt="" /><i></i></div><span class="pk-kd-clock">${esc(clock)}</span>`}</div>
        <div class="pk-kd-pet">
          <div class="pk-kip-pet-root">
            <canvas class="pet-kip"></canvas>
            <div class="pet-petals" role="presentation"></div>
          </div>
        </div>
        <div class="pk-kd-input"><div class="pk-kd-field"><span class="pk-kd-typed"></span><i class="pk-kd-caret"></i><span class="pk-kd-ph">New task, then Enter</span></div></div>
        <div class="pk-kd-cursor"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg><span class="pk-kd-ring"></span></div>
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-kd-world');
    const card = $('.pk-kd-card');
    const petBox = $('.pk-kd-pet');
    const ring = $('.pet-petals');
    const input = $('.pk-kd-input');
    const typed = $('.pk-kd-typed');
    const cursorEl = $('.pk-kd-cursor');
    const dueEl = $('.pk-kd-due');
    const kicker = $('.pk-kd-kicker');
    kicker.textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase();

    // One Kip: in his room while he is home, on the desktop while he is out.
    const kipper = new Kip({ channels: pkRoot.PolyKitKipChannels });
    const { room, draw: drawRoom } = Show.kipRoom($('.pk-kd-room'), VIEW, { kip: kipper, things: ['succulent_1', 'kit', 'desk_mat_accent'] });
    const body = new Body($('.pet-kip'), kipper);
    body.setSize('small');
    const bubble = new Bubble({ host: world });

    // His round menu: the real buttons, layout and icons, bloomed by the app's own CSS.
    const items = Poses.petalSet('main');
    const spots = Poses.petalLayout(items.length, 'bottom', null, Poses.RADIUS.small);
    ring.style.left = `${STAND.x}px`;
    ring.style.top = `${STAND.y - HALF * SCALES.small}px`;
    ring.innerHTML = items.map((it, i) => `
      <span class="petal" data-index="${i}" style="--tx:${spots[i].x}px;--ty:${spots[i].y}px;--i:${i}">
        ${icon(it.icon)}<span class="petal-label">${esc(it.sub || it.label)}</span>
      </span>`).join('');
    const taskPetal = ring.querySelector('.petal[data-index="0"]');
    const inMenu = SD / SCALES.small; // his menu is drawn for his real size

    // ---------------------------------------------------------------- Kip's path
    const fall = (() => {
      // down from where he hit the side, then two smaller bounces (each FLOOR_BOUNCE of the speed)
      const h = FLOOR - WALL.y;
      const t1 = Math.sqrt((2 * h) / G);
      const v1 = G * t1;
      const v2 = v1 * FLOOR_BOUNCE;
      const v3 = v2 * FLOOR_BOUNCE;
      const b2 = (2 * v2) / G;
      const b3 = (2 * v3) / G;
      return { t1, v2, v3, b2, b3, total: t1 + b2 + b3 };
    })();
    const dropY = (d) => {
      if (d < fall.t1) return WALL.y + 0.5 * G * d * d;
      if (d < fall.t1 + fall.b2) { const u = d - fall.t1; return FLOOR - (fall.v2 * u - 0.5 * G * u * u); }
      if (d < fall.total) { const u = d - fall.t1 - fall.b2; return FLOOR - (fall.v3 * u - 0.5 * G * u * u); }
      return FLOOR;
    };
    const impacts = [0, fall.t1, fall.t1 + fall.b2, fall.total].slice(1);
    const REST = T.wall + fall.total;
    const dropX = (d) => M.lerp(WALL.x, LAND_X, M.easeOut(M.clamp01(d / fall.total)));

    function cursorAt(t, kip) {
      const startP = { x: WIDTH - 90, y: HEIGHT - 120 };
      const grabP = { x: HOME.x, y: HOME.y - 10 };
      if (t < T.press) return M.mixP(startP, grabP, M.easeInOut(M.span(t, 150, 1100)));
      if (t < T.pop) return { x: grabP.x, y: grabP.y + 22 * M.easeIn(M.span(t, T.press, T.pop)) };
      const popP = { x: grabP.x, y: grabP.y + 22 };
      if (t < T.wind) {
        const u = M.easeInOut(M.span(t, T.pop + 60, T.wind));
        const p = M.mixP(popP, WIND, u);
        return { x: p.x, y: p.y - Math.sin(Math.PI * u) * 40 };
      }
      if (t < T.throwAt) {
        const u = M.span(t, T.wind, T.throwAt);
        return u < 0.6 ? M.mixP(WIND, BACK, M.easeOut(u / 0.6)) : M.mixP(BACK, { x: 520, y: 214 }, M.easeIn((u - 0.6) / 0.4));
      }
      const rest1 = { x: 540, y: 210 };
      const rubC = { x: WALK_X, y: FLOOR - 4 };
      if (t < T.rubFrom) {
        const a = M.mixP({ x: 520, y: 214 }, rest1, M.easeOut(M.span(t, T.throwAt, T.throwAt + 400)));
        return M.mixP(a, { x: rubC.x + 26, y: rubC.y }, M.easeInOut(M.span(t, T.walkEnd + 100, T.rubFrom)));
      }
      if (t < T.click - 250) {
        const ph = (t - T.rubFrom) / 360;
        return { x: rubC.x + 26 * Math.cos(Math.PI * 2 * ph), y: rubC.y + 3 * Math.sin(Math.PI * 4 * ph) };
      }
      const clickP = { x: WALK_X + 4, y: FLOOR - 6 };
      if (t < T.ring) return M.mixP({ x: rubC.x + 26, y: rubC.y }, clickP, M.easeInOut(M.span(t, T.click - 250, T.click - 30)));
      const petalP = { x: kip.x + spots[0].x * inMenu + 4, y: kip.y + spots[0].y * inMenu + 6 };
      if (t < T.pick + 200) return M.mixP(clickP, petalP, M.easeInOut(M.span(t, T.ring + 250, T.pick - 80)));
      const parked = { x: petalP.x + 60, y: petalP.y + 70 };
      const dockP = dockButton();
      if (t < T.dockGo) return M.mixP(petalP, parked, M.easeInOut(M.span(t, T.pick + 200, T.pick + 900)));
      if (t < T.home + 100) return M.mixP(parked, dockP, M.easeInOut(M.span(t, T.dockGo, T.dockClick - 80)));
      return M.mixP(dockP, { x: WIDTH - 120, y: HEIGHT - 140 }, M.easeInOut(M.span(t, T.home + 300, T.end - 300)));
    }

    let dockCache = null;
    function dockButton() {
      if (dockCache) return dockCache;
      const btn = card.querySelector('[data-kd="dock"]');
      let x = 0;
      let y = 0;
      for (let el = btn; el && el !== world; el = el.offsetParent) { x += el.offsetLeft; y += el.offsetTop; }
      dockCache = btn && btn.offsetWidth ? { x: x + btn.offsetWidth / 2, y: y + btn.offsetHeight / 2 } : { x: CARD.x + 60, y: CARD.y + 78 };
      return dockCache;
    }

    /** Where the middle of him is, how large he is, what he does and how he looks at time t. */
    function kipAt(t, cur) {
      const base = { on: true, x: HOME.x, y: HOME.y, s: S0, pose: 'carried', vx: 0, face: 'calm' };
      if (t < T.pop || t >= T.home) return { ...base, on: false, face: t >= T.press && t < T.pop ? 'squeeze' : t >= T.home ? 'happy' : 'calm' };
      if (t < T.throwAt) {
        const k = Math.min(1.05, M.spring(t - T.pop, { stiffness: 210, damping: 13 }));
        const s = M.lerp(S0, SD, M.clamp01(M.spring(t - T.pop, { stiffness: 160, damping: 14 })));
        const p = M.mixP(HOME, { x: cur.x, y: cur.y + HOLD }, k);
        return { ...base, x: p.x, y: p.y, s, vx: t > T.wind ? (t < T.wind + 180 ? -700 : 1100) : 500 * (1 - M.span(t, T.pop + 300, T.wind)), face: 'wow' };
      }
      const from = { x: 520, y: 214 + HOLD };
      if (t < T.wall) {
        const u = M.span(t, T.throwAt, T.wall);
        const p = M.quad(from, { x: 640, y: 60 }, WALL, u);
        return { ...base, x: p.x, y: p.y, s: SD, pose: 'flying', vx: 900, face: 'whee' };
      }
      const dizzy = t < T.wall + 2300;
      const d = t - T.wall;
      if (t < REST) return { ...base, x: dropX(d), y: dropY(d), s: SD, pose: 'flying', vx: -500 * (1 - d / fall.total), face: 'dizzy' };
      if (t >= T.dockClick + 50) {
        const u = M.easeInOut(M.span(t, T.dockClick + 50, T.home));
        const p = M.quad({ x: WALK_X, y: FLOOR }, { x: 470, y: 120 }, HOME, u);
        return { ...base, x: p.x, y: p.y, s: M.lerp(SD, S0, u), vx: -500 * Math.sin(Math.PI * u), face: 'smile' };
      }
      const walks = t >= T.legs && t < T.walkEnd;
      let face = dizzy ? 'dizzy' : 'calm';
      if (T.hearts.some((h) => t >= h - 60 && t < h + 1500)) face = 'love';
      if (t >= T.ring && t < T.pick) face = 'curious';
      if (t >= T.enter && t < T.enter + 1500) face = 'proud';
      return { ...base, x: M.lerp(LAND_X, WALK_X, M.span(t, T.legs, T.walkEnd)), y: FLOOR, s: SD, pose: walks ? 'walk' : 'idle', face };
    }

    // ---------------------------------------------------------------- drawing
    const shown = { out: null, ring: null, hot: null, bubble: '', input: null, typed: '', petOn: null };
    let lastT = 0;

    function setFace(face, still) {
      kipper.turn(face);
      if (still) Object.assign(kipper, { shown: face, swap: 0 });
    }

    /** What he says, over his head, with the app's own bubble. */
    function speak(text, kip) {
      if (shown.bubble !== text) {
        shown.bubble = text;
        if (!text) bubble.hide();
        else {
          bubble.show(kipper, {
            kind: 'say', text, quiet: true, tail: 'down', tailAt: 0.5, scale: 1.25, maxWidth: 210,
            place(el, w, h) { Object.assign(el.style, { left: `${Math.round(-w / 2)}px`, top: `${Math.round(-h)}px` }); },
          });
        }
      }
      const x = Math.min(WIDTH - 100, Math.max(100, kip.x));
      bubble.el.style.transform = `translate(${x.toFixed(1)}px, ${(kip.y - 56 * kip.s).toFixed(1)}px)`;
    }

    function frame(t, dt, opts = {}) {
      const crossed = (at) => !opts.still && lastT < at && t >= at;
      const placeholder = { x: HOME.x, y: HOME.y };
      const kip0 = kipAt(t, placeholder);
      const cur = cursorAt(t, kip0);
      const kip = kipAt(t, cur);

      // Kip
      if (shown.petOn !== kip.on) { shown.petOn = kip.on; petBox.classList.toggle('is-on', kip.on); }
      const s = kip.s / SCALES.small;
      petBox.style.transform = `translate(${(kip.x - STAND.x * s).toFixed(2)}px, ${(kip.y + HALF * kip.s - STAND.y * s).toFixed(2)}px) scale(${s.toFixed(4)})`;
      setFace(kip.face, opts.still);
      if (body.pose !== kip.pose) body.pose = kip.pose;
      body.dir = -1;
      if (dt) {
        kipper.update(dt);
        body.step(dt);
        room.step(dt);
      }
      body.vx = kip.vx;
      room.home = !kip.on;
      if (crossed(T.home)) room.hop = 300;
      if (kip.on) body.draw();
      drawRoom();

      // His card: the desk stays, with the way back where he stands
      const out = kip.on;
      if (shown.out !== out) { shown.out = out; card.classList.toggle('is-kip-out', out); }
      card.classList.toggle('is-home-flash', t >= T.home && t < T.home + 500);

      // A squash on every hit, stars on the first one, hearts per rub
      if (crossed(T.wall)) { body.hit(1500, 'right'); body.puff('star', 3); }
      impacts.forEach((at, i) => { if (crossed(T.wall + at)) body.hit([1300, 700, 300][i], 'floor'); });
      T.hearts.forEach((h) => { if (crossed(h)) body.puff('heart', 3); });

      // Shake on the hit
      const dw = t - T.wall;
      if (dw >= 0 && dw < 300) {
        const k = Math.exp(-dw / 80);
        world.style.transform = `translate(${(4 * k * Math.sin(dw / 18)).toFixed(2)}px, ${(1.6 * k * Math.cos(dw / 22)).toFixed(2)}px)`;
      } else if (world.style.transform) world.style.transform = '';

      // Petals
      const ringOpen = t >= T.ring && t < T.pick + 60;
      if (shown.ring !== ringOpen) { shown.ring = ringOpen; ring.classList.toggle('is-open', ringOpen); }
      const hot = t >= T.pick - 420 && t < T.pick + 60;
      if (shown.hot !== hot) { shown.hot = hot; taskPetal?.classList.toggle('is-hot', hot); }
      taskPetal?.classList.toggle('is-pressed', t >= T.pick - 40 && t < T.pick + 60);

      // His one-line task field, typed
      const inputOn = t >= T.pick + 80 && t < T.enter;
      if (shown.input !== inputOn) { shown.input = inputOn; input.classList.toggle('is-on', inputOn); }
      const n = t < T.type0 ? 0 : Math.min(TASK_TEXT.length, Math.floor((t - T.type0) / CHAR_MS) + 1);
      const text = TASK_TEXT.slice(0, n);
      if (shown.typed !== text) { shown.typed = text; typed.textContent = text; input.classList.toggle('has-text', Boolean(text)); }
      input.classList.toggle('is-blink', Math.floor(t / 530) % 2 === 1 && (t < T.type0 || t > T.type0 + TASK_TEXT.length * CHAR_MS + 200));
      dueEl.textContent = t >= T.enter ? '6' : '5';
      dueEl.classList.toggle('is-bumped', t >= T.enter && t < T.enter + 600);

      // Speech
      let say = '';
      if (t >= T.wall + 120 && t < T.wall + 1900) say = 'Gently, please!';
      if (t >= T.enter + 60 && t < T.enter + 1700) say = 'Saved to your tasks.';
      speak(say, kip);
      input.style.transform = `translate(${kip.x.toFixed(1)}px, ${(kip.y - 56 * kip.s).toFixed(1)}px)`;

      // The pointer (pressed while carrying)
      const clicks = [T.press, T.click, T.pick, T.dockClick];
      const pressed = (t >= T.press && t < T.throwAt) || clicks.some((c) => t >= c && t < c + 110);
      cursorEl.style.transform = `translate(${cur.x.toFixed(1)}px, ${cur.y.toFixed(1)}px) scale(${pressed ? 0.86 : 1})`;
      cursorEl.classList.toggle('is-grab', t >= T.press && t < T.throwAt);
      const ringing = clicks.some((c) => t >= c && t < c + 360);
      cursorEl.classList.toggle('is-click', ringing);
      cursorEl.style.opacity = String(M.clamp01(t / 300) * (1 - M.span(t, T.end - 500, T.end)));
      lastT = t;
    }

    function reset() {
      body.bits = [];
      body.squash = 0;
      lastT = 0;
      // Forget what was drawn, so the next frame redraws everything (a seek can jump anywhere).
      Object.assign(shown, { out: null, ring: null, hot: null, bubble: null, input: null, typed: null, petOn: null });
      ring.classList.remove('is-open');
      world.style.transform = '';
      dockCache = null;
    }

    return {
      duration: T.end,
      poster: T.ring + 700, // Kip on the desktop with his petals open
      frame,
      reset,
      destroy: () => bubble.clear(),
    };
  });
})(typeof window !== 'undefined' ? window : globalThis);
