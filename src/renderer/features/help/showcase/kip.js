// Docs demo "kip-dragout": Kip is pulled out of his card on Today, thrown at the side of the screen, clings, drops to
// the bottom, walks, gets petted, opens his petals and saves a task, then is docked back. A port of the trailer's
// "Meet Kip" chapter, drawn live from the app's own parts: the card's scene (kip/scene.js), desktop Kip's markup and
// stylesheet (kipPet.html, 24-kip-pet.css), his limb sheet and poses (kipPet/poses.js) and his petal icons
// (kipPet/petals.js). Motion follows the app's physics (src/main/kipPhysics.js): gravity, a 0.42 floor bounce, side
// and floor squash, flight tilt from speed.
(function attachHelpShowcaseKip(pkRoot) {
  'use strict';
  const Show = pkRoot.PolyKitHelpShowcase;
  if (!Show) return;

  const TASK_TEXT = 'Print Sprint 2 brief';
  const T = {
    press: 1200, pop: 1900, wind: 2650, throwAt: 2950, wall: 3510, letGo: 4500,
    legs: 5800, walkEnd: 7100, rubFrom: 7800, hearts: [8000, 8500, 9000], click: 9500,
    ring: 9730, pick: 10600, type0: 10950, enter: 12300, dockGo: 13300, dockClick: 14200, home: 14950, end: 16200,
  };
  const CHAR_MS = 62;
  const G = 0.0013; // px per ms^2 on this stage (the app's 2600 px/s^2, scaled to the demo's screen)
  const FLOOR_BOUNCE = 0.42;

  Show.define('kip-dragout', (host, ctx) => {
    const { motion: M, WIDTH, HEIGHT } = ctx;
    const doc = host.ownerDocument;
    const Scene = pkRoot.PolyKitKipScene;
    const Poses = pkRoot.PolyKitKipPetPoses;
    const Petals = pkRoot.PolyKitKipPetals;
    const mac = ctx.platform === 'darwin';
    const esc = ctx.esc || ((s) => String(s));

    // ---------------------------------------------------------------- geometry (stage px)
    const WORK_BOTTOM = mac ? 404 : 420;
    const WIN = { x: 40, y: mac ? 38 : 30, w: 440, h: 290 };
    const CARD = { x: WIN.x + 200, y: WIN.y + 70, w: 220 };
    CARD.h = (CARD.w * 214) / 360;
    const K = CARD.w / 360; // card px per scene unit
    const S0 = K / 0.8; // desktop Kip's scale that matches his size in the card (his body is 0.8 px per scene unit)
    const SD = 0.8; // his size on this desktop
    const HOME = { x: CARD.x + 175 * K, y: CARD.y + 117.5 * K }; // his body centre in the card
    const FLOOR = WORK_BOTTOM - 56 * SD;
    const WALL = { x: WIDTH - 64 * SD, y: 222 };
    const SLIP_Y = 252;
    const WIND = { x: 470, y: 236 };
    const BACK = { x: 432, y: 258 };
    const LAND_X = 640;
    const WALK_X = 520;
    const HOLD = 18; // he hangs this far below the pointer when carried

    // ---------------------------------------------------------------- the scene
    const sceneSvg = Scene
      ? Scene.buildCompanionSceneSvg({ mood: 'due_study', vibe: 'study', lampOn: true, level: 1, idPrefix: 'docs_kd_', speakerOn: false, windowScene: 'stars' })
      : '';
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
            ${sceneSvg}
            <div class="pk-kd-out">
              <p>Kip is out on your desktop</p>
              <div><span class="pk-kd-btn is-primary" data-kd="dock">Dock Kip back</span><span class="pk-kd-btn">Size and options</span></div>
            </div>
          </div>
        </div>
        <div class="pk-kd-bar">${mac ? '<div class="pk-kd-dock"><i></i><i></i><img src="../../assets/icon.png" alt="" /><i></i><i></i></div>' : `<div class="pk-kd-taskicons"><i></i><i></i><img src="../../assets/icon.png" alt="" /><i></i></div><span class="pk-kd-clock">${esc(clock)}</span>`}</div>
        <div class="pk-kd-pet">
          <div class="pk-kip-pet-root" data-edge="bottom" data-pose="carried">
            <div class="pet-stage">
              <div class="pet-shadow"></div>
              <div class="pet-wrap">
                <div class="pet-limbs"></div>
                <svg class="pet-body" viewBox="60 30 230 210" aria-hidden="true"></svg>
              </div>
            </div>
            <div class="pet-petals" role="presentation"></div>
          </div>
        </div>
        <div class="pk-kd-bubble"><span></span></div>
        <div class="pk-kd-input"><div class="pk-kd-field"><span class="pk-kd-typed"></span><i class="pk-kd-caret"></i><span class="pk-kd-ph">New task, then Enter</span></div></div>
        <div class="pk-kd-cursor"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M4 2.5l15 9.2-6.6 1.4 3.9 7.3-2.6 1.3-3.8-7.4L4 18.6z"/></svg><span class="pk-kd-ring"></span></div>
      </div>`;

    const $ = (sel) => host.querySelector(sel);
    const world = $('.pk-kd-world');
    const card = $('.pk-kd-card');
    const petBox = $('.pk-kd-pet');
    const root = $('.pk-kip-pet-root');
    const petStage = $('.pet-stage');
    const wrap = $('.pet-wrap');
    const limbs = $('.pet-limbs');
    const body = $('.pet-body');
    const ring = $('.pet-petals');
    const bubble = $('.pk-kd-bubble');
    const input = $('.pk-kd-input');
    const typed = $('.pk-kd-typed');
    const cursorEl = $('.pk-kd-cursor');
    const dueEl = $('.pk-kd-due');
    const kicker = $('.pk-kd-kicker');
    kicker.textContent = new Intl.DateTimeFormat(undefined, { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase();

    // His body: the card's own chassis, so his look (screen colour, accessories) matches the card.
    (function buildBody() {
      const tpl = doc.createElement('template');
      tpl.innerHTML = Scene ? Scene.buildCompanionSceneSvg({ mood: 'due_study', vibe: 'study', lampOn: true, level: 1, idPrefix: 'docs_kp_', speakerOn: false }) : '';
      const src = tpl.content.querySelector('svg');
      const defs = src && src.querySelector('defs');
      const chassis = src && src.querySelector('.crt-chassis-group');
      if (!chassis) return;
      chassis.querySelectorAll('title').forEach((n) => n.remove());
      chassis.querySelectorAll('[tabindex],[role]').forEach((n) => { n.removeAttribute('tabindex'); n.removeAttribute('role'); });
      body.replaceChildren(...(defs ? [defs] : []), chassis);
    })();
    card.querySelectorAll('[tabindex]').forEach((n) => n.removeAttribute('tabindex'));

    // His petals: the real ring (classes, layout and icons from the app), bloomed by the app's own CSS.
    const items = Poses ? Poses.petalSet('main') : [];
    const spots = Poses ? Poses.petalLayout(items.length, 'bottom') : [];
    ring.innerHTML = items.map((it, i) => `
      <span class="petal" data-index="${i}" style="--tx:${spots[i].x}px;--ty:${spots[i].y}px;--i:${i}">
        ${Petals ? Petals.iconSvg(it.icon) : ''}<span class="petal-label">${esc(it.sub || it.label)}</span>
      </span>`).join('');
    const taskPetal = ring.querySelector('.petal[data-index="0"]');

    // ---------------------------------------------------------------- Kip's path
    const fall = (() => {
      // drop from the slip point, then two smaller bounces (each FLOOR_BOUNCE of the speed)
      const h = FLOOR - SLIP_Y;
      const t1 = Math.sqrt((2 * h) / G);
      const v1 = G * t1;
      const v2 = v1 * FLOOR_BOUNCE;
      const v3 = v2 * FLOOR_BOUNCE;
      const b2 = (2 * v2) / G;
      const b3 = (2 * v3) / G;
      return { t1, v2, v3, b2, b3, total: t1 + b2 + b3 };
    })();
    const dropY = (d) => {
      if (d < fall.t1) return SLIP_Y + 0.5 * G * d * d;
      if (d < fall.t1 + fall.b2) { const u = d - fall.t1; return FLOOR - (fall.v2 * u - 0.5 * G * u * u); }
      if (d < fall.total) { const u = d - fall.t1 - fall.b2; return FLOOR - (fall.v3 * u - 0.5 * G * u * u); }
      return FLOOR;
    };
    const impacts = [0, fall.t1, fall.t1 + fall.b2, fall.total].slice(1);
    const REST = T.letGo + fall.total;
    const dropX = (d) => M.lerp(WALL.x, LAND_X, M.easeOut(M.clamp01(d / fall.total)));
    const squash = (kind, amount, since) => {
      if (since < 0 || since > 220) return [1, 1];
      const u = since / 220;
      const k = Math.sin(Math.PI * Math.min(1, u / 0.7)) * (1 - u) * amount * 1.6;
      return kind === 'side' ? [1 - k, 1 + k * 0.6] : [1 + k, 1 - k];
    };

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
      const petalP = { x: kip.x + spots[0].x * SD + 4, y: kip.y + spots[0].y * SD + 6 };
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

    function kipAt(t, cur) {
      const base = { on: true, x: HOME.x, y: HOME.y, s: S0, pose: 'carried', edge: 'bottom', step: 0, vx: 0, sq: [1, 1], face: 'due_study' };
      if (t < T.press || t >= T.home) return { ...base, on: false };
      if (t < T.pop) {
        const u = M.easeIn(M.span(t, T.press, T.pop));
        return { ...base, y: HOME.y + 12 * u, sq: [1 - 0.14 * u, 1 + 0.32 * u], face: u > 0.4 ? 'carried' : 'due_study' };
      }
      if (t < T.throwAt) {
        const k = Math.min(1.05, M.spring(t - T.pop, { stiffness: 210, damping: 13 }));
        const rec = M.spring(t - T.pop, { stiffness: 240, damping: 7 });
        const s = M.lerp(S0, SD, M.spring(t - T.pop, { stiffness: 160, damping: 12 }));
        const to = { x: cur.x, y: cur.y + HOLD + 40 * s };
        const p = M.mixP({ x: HOME.x, y: HOME.y + 12 }, to, k);
        const vx = t > T.wind ? (t < T.wind + 180 ? -900 : 1400) : 400;
        return { ...base, x: p.x, y: p.y, s, sq: [M.lerp(0.86, 1, rec), M.lerp(1.32, 1, rec)], pose: 'flying', vx, face: 'carried' };
      }
      const from = { x: 520, y: 214 + HOLD + 40 * SD };
      if (t < T.wall) {
        const u = M.span(t, T.throwAt, T.wall);
        const ctrl = { x: 640, y: 40 };
        const p = M.quad(from, ctrl, WALL, u);
        const p2 = M.quad(from, ctrl, WALL, Math.min(1, u + 0.03));
        const vx = ((p2.x - p.x) / (0.03 * (T.wall - T.throwAt))) * 1000;
        return { ...base, x: p.x, y: p.y, s: SD, pose: 'flying', vx, face: 'carried' };
      }
      const dizzy = t < T.wall + 2600;
      if (t < T.letGo) {
        const slide = M.easeInOut(M.span(t, T.wall + 200, T.letGo - 80)) * (SLIP_Y - WALL.y);
        const pose = t < T.wall + 80 ? 'flying' : 'dangle';
        return { ...base, x: WALL.x, y: WALL.y + slide, s: SD, pose, edge: 'right', sq: squash('side', 0.3, t - T.wall), face: 'dizzy' };
      }
      const d = t - T.letGo;
      if (t < REST) {
        let sq = [1, 1];
        impacts.forEach((at, i) => { if (d >= at) sq = squash('floor', [0.24, 0.12, 0.05][i], d - at); });
        const vx = (dropX(d + 8) - dropX(d - 8)) * 60;
        return { ...base, x: dropX(d), y: dropY(d), s: SD, pose: 'flying', vx: -Math.abs(vx), sq, face: dizzy ? 'dizzy' : 'carried' };
      }
      let sq = squash('floor', 0.05, d - impacts[2]);
      let pose = 'idle';
      let step = 0;
      let x = t >= T.walkEnd ? WALK_X : LAND_X;
      if (t >= T.legs && t < T.walkEnd) {
        const g = t - T.legs;
        if (g < 220) { pose = 'grow'; step = g < 110 ? 0 : 1; } else { pose = 'walk'; step = Math.floor((g - 220) / 110); }
        x = M.lerp(LAND_X, WALK_X, M.span(g, 220, T.walkEnd - T.legs));
      } else if (t >= T.walkEnd && t < T.walkEnd + 220) {
        pose = 'grow';
        step = t - T.walkEnd < 110 ? 1 : 0;
      }
      if (t >= T.dockClick + 50) {
        const u = M.easeInOut(M.span(t, T.dockClick + 50, T.home));
        const p = M.quad({ x: WALK_X, y: FLOOR }, { x: 470, y: 120 }, HOME, u);
        return { ...base, x: p.x, y: p.y, s: M.lerp(SD, S0, u), pose: 'carried', face: 'playful' };
      }
      let face = dizzy ? 'dizzy' : 'due_study';
      if (T.hearts.some((h) => t >= h - 60 && t < h + 1500)) face = 'playful';
      if (t >= T.ring && t < T.pick) face = 'curious';
      if (t >= T.enter && t < T.enter + 1500) face = 'playful';
      if (t >= T.wall && t < T.wall + 140) sq = squash('side', 0.3, t - T.wall);
      return { ...base, x, y: FLOOR, s: SD, pose, step, sq, face };
    }

    // ---------------------------------------------------------------- drawing
    const shown = { face: '', frame: undefined, out: null, lifted: null, ring: null, hot: null, bubble: '', input: null, typed: '', petOn: null };
    let lastT = 0;
    let sparks = [];

    function setFace(face) {
      if (shown.face === face || !Scene) return;
      shown.face = face;
      const content = body.querySelector('.crt-screen-content');
      if (content) content.innerHTML = Scene.buildScreenFaceContent(face, { vibe: 'study', phosphorTheme: 'amber' });
    }

    function burst(kind, at) {
      for (let i = 0; i < 3; i++) {
        const el = doc.createElement('span');
        el.className = `pet-spark is-${kind}`;
        el.style.setProperty('--d', `${i * 90}ms`);
        el.style.setProperty('--dx', `${Math.round((i - 1) * 26)}px`);
        root.append(el);
        sparks.push({ el, until: at + 1500 });
      }
    }

    function clearSparks(t = Infinity) {
      sparks = sparks.filter((s) => {
        if (t < s.until) return true;
        s.el.remove();
        return false;
      });
    }

    function frame(t, _dt, opts = {}) {
      const crossed = (at) => !opts.still && lastT < at && t >= at;
      if (t < lastT) clearSparks();
      const placeholder = { x: HOME.x, y: HOME.y };
      const kip0 = kipAt(t, placeholder);
      const cur = cursorAt(t, kip0);
      const kip = kipAt(t, cur);

      // Kip
      if (shown.petOn !== kip.on) { shown.petOn = kip.on; petBox.classList.toggle('is-on', kip.on); }
      petBox.style.transform = `translate(${(kip.x - 230 * kip.s).toFixed(2)}px, ${(kip.y - 216 * kip.s).toFixed(2)}px) scale(${kip.s.toFixed(4)})`;
      root.dataset.edge = kip.edge;
      root.dataset.pose = kip.pose;
      petStage.style.transform = `scale(${kip.sq[0].toFixed(4)}, ${kip.sq[1].toFixed(4)})`;
      if (Poses) {
        const b = Poses.bodyFor(kip.pose, { edge: kip.edge, step: kip.step, vx: kip.vx });
        wrap.style.transform = `translateY(${b.oy}px) rotate(${b.rot.toFixed(2)}deg)`;
        if (b.frame !== shown.frame) {
          shown.frame = b.frame;
          if (b.frame == null) limbs.classList.remove('is-shown');
          else {
            const p = Poses.framePosition(b.frame);
            limbs.style.backgroundImage = `url("${Poses.SHEET.src}")`;
            limbs.style.backgroundPosition = `${p.x}px ${p.y}px`;
            limbs.classList.add('is-shown');
          }
        }
      }
      setFace(kip.face);

      // His card: empty while he is out
      const lifted = t >= T.press && t < T.home;
      const out = t >= T.pop && t < T.home;
      if (shown.lifted !== lifted) { shown.lifted = lifted; card.classList.toggle('is-kip-lifted', lifted); }
      if (shown.out !== out) { shown.out = out; card.classList.toggle('is-kip-out', out); }
      card.classList.toggle('is-home-flash', t >= T.home && t < T.home + 500);

      // Sparks: stars on the hit, hearts per rub
      if (crossed(T.wall)) burst('star', t);
      T.hearts.forEach((h) => { if (crossed(h)) burst('heart', t); });
      clearSparks(t);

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
      if (t >= T.wall + 40 && t < T.letGo + 120) say = 'Gently, please!';
      if (t >= T.enter + 60 && t < T.enter + 1700) say = 'Saved to your tasks';
      if (shown.bubble !== say) {
        shown.bubble = say;
        if (say) bubble.firstElementChild.textContent = say;
        bubble.classList.toggle('is-on', Boolean(say));
      }
      const top = kip.y - 64 * kip.s;
      const bx = Math.min(WIDTH - 90, Math.max(90, kip.x));
      bubble.style.transform = `translate(${bx.toFixed(1)}px, ${top.toFixed(1)}px)`;
      bubble.style.setProperty('--tail', `${(50 + ((kip.x - bx) / 180) * 100).toFixed(1)}%`);
      input.style.transform = `translate(${bx.toFixed(1)}px, ${top.toFixed(1)}px)`;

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
      clearSparks();
      lastT = 0;
      // Forget what was drawn, so the next frame redraws everything (a seek can jump anywhere).
      Object.assign(shown, { face: '', frame: undefined, out: null, lifted: null, ring: null, hot: null, bubble: null, input: null, typed: null, petOn: null });
      ring.classList.remove('is-open');
      world.style.transform = '';
      dockCache = null;
    }

    return {
      duration: T.end,
      poster: T.ring + 700, // Kip on the desktop with his petals open
      frame,
      reset,
      destroy: () => clearSparks(),
    };
  });
})(typeof window !== 'undefined' ? window : globalThis);
