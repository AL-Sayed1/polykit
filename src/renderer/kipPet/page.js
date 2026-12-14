// Desktop Kip page controller. The body is Kip's real chassis from the live scene builder (so accessories,
// level and phosphor colour always match the card), with painted limbs that only appear for special moves.
// Main moves the window; this page draws what he is doing and reports presses.
(function () {
  'use strict';
  const api = window.polykit && window.polykit.kipPet;
  const Scene = window.PolyKitKipScene;
  const Poses = window.PolyKitKipPetPoses;
  const PomoScreen = window.PolyKitKipPomodoroScreen;
  const Petals = window.PolyKitKipPetals;
  const Tools = window.PolyKitKipPetTools;
  if (!api || !Scene || !Poses || !PomoScreen || !Petals || !Tools) return;

  const $ = (id) => document.getElementById(id);
  const root = $('pet-root');
  const stage = $('pet-stage');
  const wrap = $('pet-wrap');
  const limbs = $('pet-limbs');
  const body = $('pet-body');
  const visor = $('pet-visor');
  const hit = $('pet-hit');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const SCALES = { small: 0.75, normal: 1, large: 1.3 };
  const DOUBLE_CLICK_MS = 230;
  const HARD_HIT = 1500;

  const S = {
    snap: null, edge: 'bottom', size: 'normal', tucked: false, pose: 'idle', step: 0, vx: 0,
    hovering: false, dropping: false, pettingUntil: 0, dizzyUntil: 0, menu: null,
    lastActive: Date.now(), sceneKey: '', face: '', speechId: '', look: { x: 0, y: 0 }, quiet: false, regionKey: '',
    area: null, locked: false, // the screen around him while the petals are open; a capture prompt is waiting
  };
  const timers = new Set();
  const unsubs = [];
  let animTimer = null;
  const petting = Poses.createPetting(Date.now()); // he appears unsettled for a moment, e.g. pulled from his card

  const later = (fn, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  };
  const touch = () => { S.lastActive = Date.now(); };
  const scale = () => SCALES[S.size] || 1;

  // Main only lets clicks through to these rectangles (and his body).
  function reportRegions() {
    const k = scale();
    const rects = [...petals.rects(), ...tools.rects()].map((r) => ({ x: Math.round(r.x * k), y: Math.round(r.y * k), width: Math.round(r.width * k), height: Math.round(r.height * k) }));
    const key = JSON.stringify(rects);
    if (key === S.regionKey) return;
    S.regionKey = key;
    api.setRegions(rects);
  }

  const tools = Tools.create({
    bubble: $('pet-bubble'),
    input: $('pet-input'),
    sparks: $('pet-sparks'),
    scale,
    onAct: (act) => api.action('bubble', act),
    onMinutes: (minutes) => api.action('timer', { minutes }),
    onCapture: (data) => api.capture(data),
    onChange: () => later(reportRegions, 0),
    onInputClose: () => closeMenu(),
  });
  const petals = Petals.create({
    host: $('pet-menu'),
    onPick: (it) => pick(it),
    onClose: () => closeMenu(),
    onChange: () => later(reportRegions, 0),
  });

  // ---- body --------------------------------------------------------------------------------------------------------
  function buildBody(snap) {
    const custom = snap.custom && typeof snap.custom === 'object' ? snap.custom : { windowScene: 'auto', phosphorTheme: 'amber', accessories: {} };
    const svg = Scene.buildCompanionSceneSvg({ mood: 'due_study', vibe: snap.vibe || 'study', lampOn: true, level: snap.level || 1, custom, idPrefix: 'pet_', speakerOn: false });
    const tpl = document.createElement('template');
    tpl.innerHTML = svg;
    const src = tpl.content.querySelector('svg');
    const defs = src && src.querySelector('defs');
    const chassis = src && src.querySelector('.crt-chassis-group');
    if (!chassis) return;
    chassis.querySelectorAll('title').forEach((n) => n.remove());
    chassis.querySelectorAll('[tabindex],[role]').forEach((n) => { n.removeAttribute('tabindex'); n.removeAttribute('role'); });
    body.replaceChildren(...(defs ? [defs] : []), chassis);
    S.face = '';
  }

  const timeView = () => (S.snap ? PomoScreen.timeScreenFrom(S.snap.pomodoro, S.snap.countdown) : null);

  function applyFace() {
    const snap = S.snap;
    if (!snap) return;
    const content = body.querySelector('.crt-screen-content');
    if (!content) return;
    const view = timeView();
    const phosphorTheme = (snap.custom && snap.custom.phosphorTheme) || 'amber';
    body.classList.toggle('is-time-screen', Boolean(view));
    // B7: a running timer owns the CRT, whatever Kip is doing.
    if (view) {
      if (S.face !== 'pomodoro-screen') {
        S.face = 'pomodoro-screen';
        content.style.transform = '';
        content.innerHTML = Scene.buildScreenFaceContent('due_study', { phosphorTheme, screenMode: 'pomodoro', pomo: view });
      } else {
        PomoScreen.updatePomodoroScreen(content, view); // in place each second, no redraw
      }
      return;
    }
    const now = Date.now();
    const override = Poses.chooseFace({ pose: S.pose, hovering: S.hovering, dropping: S.dropping, petting: now < S.pettingUntil, dizzy: now < S.dizzyUntil, menuOpen: Boolean(S.menu), quiet: S.quiet, idleMs: now - S.lastActive });
    const face = override || snap.face || 'due_study';
    if (face === S.face) return;
    S.face = face;
    content.innerHTML = Scene.buildScreenFaceContent(face, { vibe: snap.vibe || 'study', phosphorTheme });
    setLook(S.look);
  }

  function setLook(v) {
    S.look = v;
    if (S.face === 'pomodoro-screen') return;
    const content = body.querySelector('.crt-screen-content');
    if (!content) return;
    const eyes = content.querySelector('.pet-eyes');
    content.style.transform = eyes ? '' : `translate(${v.x * 0.6}px, ${v.y * 0.6}px)`;
    if (eyes) eyes.style.transform = `translate(${v.x}px, ${v.y}px)`;
  }

  function applyBody() {
    const b = Poses.bodyFor(S.pose, { edge: S.edge, step: S.step, vx: S.vx });
    wrap.style.transform = `translateY(${b.oy}px) rotate(${b.rot}deg)`;
    if (b.frame == null) {
      limbs.classList.remove('is-shown');
    } else {
      const p = Poses.framePosition(b.frame);
      limbs.style.backgroundImage = `url("${Poses.SHEET.src}")`;
      limbs.style.backgroundPosition = `${p.x}px ${p.y}px`;
      limbs.classList.add('is-shown');
    }
    root.dataset.pose = S.pose;
    petting.pose(S.pose, Date.now());
    applyFace();
  }

  function stopAnim() {
    if (animTimer) clearInterval(animTimer);
    animTimer = null;
  }

  function setPose(pose) {
    stopAnim();
    S.pose = pose;
    S.step = 0;
    applyBody();
  }

  function rest() {
    if (S.tucked) return setPose('tucked');
    if (S.edge !== 'bottom') return setPose('idle');
    setPose(!S.quiet && Poses.restingPose(Date.now() - S.lastActive) === 'sleep' ? 'sleep' : 'idle');
  }

  // Legs grow in, then the move runs; when it ends they retract again.
  function growThen(next) {
    setPose('grow');
    later(() => { if (S.pose === 'grow') { S.step = 1; applyBody(); } }, 110);
    later(() => { if (S.pose === 'grow') next(); }, 220);
  }
  function retract() {
    stopAnim();
    S.pose = 'grow';
    S.step = 1;
    applyBody();
    later(() => { if (S.pose === 'grow') { S.step = 0; applyBody(); } }, 110);
    later(() => { if (S.pose === 'grow') rest(); }, 220);
  }

  function playWalk(dir) {
    if (reduceMotion.matches || S.menu) return;
    root.dataset.dir = dir < 0 ? 'left' : 'right';
    growThen(() => {
      S.pose = 'walk';
      animTimer = setInterval(() => { S.step = (S.step + 1) % 6; applyBody(); }, 110);
    });
  }
  function playWave() {
    if (reduceMotion.matches || S.menu || S.quiet || S.pose !== 'idle') return;
    stopAnim();
    S.pose = 'wave';
    S.step = 0;
    applyBody();
    animTimer = setInterval(() => { S.step += 1; applyBody(); }, 280);
    later(() => { if (S.pose === 'wave') rest(); }, 1700);
  }
  function playDangle(hold) {
    if (S.menu || S.edge === 'bottom') return;
    setPose('dangle');
    if (!hold) later(() => { if (S.pose === 'dangle') rest(); }, 4200);
  }

  function impact(strength, side) {
    if (reduceMotion.matches) return;
    stage.style.setProperty('--squash', String(Poses.squashFor(strength, scale())));
    stage.classList.remove('is-squash-floor', 'is-squash-side');
    void stage.offsetWidth;
    stage.classList.add(side === 'floor' || side === 'ceiling' ? 'is-squash-floor' : 'is-squash-side');
    if (strength > HARD_HIT) {
      S.dizzyUntil = Date.now() + 2600;
      tools.burst('star', 3);
    }
  }

  // ---- petals ----------------------------------------------------------------------------------------------------------
  function showRing(kind) {
    S.menu = kind;
    tools.hide();
    petals.open(Poses.petalSet(kind, S.snap, { size: S.size, tucked: S.tucked }), S.edge, S.area);
  }

  let opening = false;
  let cancelled = false; // main folded the petals away before they were drawn
  // The petal numbers are for the keyboard: hidden until it opens the ring or is used while it is open.
  const showKeys = (on) => $('pet-menu').classList.toggle('shows-keys', on);

  async function openMenu(kind = 'main', byKey = false) {
    if (S.menu || opening) return;
    showKeys(byKey);
    opening = true;
    cancelled = false;
    touch();
    tools.closeInput();
    if (!S.tucked) rest();
    hit.setAttribute('aria-expanded', 'true');
    let res = null;
    try {
      res = await api.activate(); // main moves him where the ring fits and says how much screen is around that spot
    } finally {
      opening = false;
    }
    if (cancelled) return hit.setAttribute('aria-expanded', 'false');
    S.area = (res && res.area) || null;
    showRing(kind);
    applyFace();
  }

  function closeMenu() {
    if (!S.menu) return;
    S.menu = null;
    petals.close();
    tools.closeInput();
    hit.setAttribute('aria-expanded', 'false');
    setLook({ x: 0, y: 0 });
    api.release();
    applyFace();
    document.activeElement?.blur(); // his window gives focus back, so no ring is left behind
  }

  function pick(it) {
    if (it.id === 'timer') return showRing('timer');
    if (it.id === 'back') return showRing('main');
    if (it.id === 'custom') {
      petals.close();
      return tools.openInput();
    }
    closeMenu();
    if (it.id === 'countdown') api.action('timer', { minutes: it.minutes });
    else if (it.id === 'size') api.setSize(it.size);
    else if (it.id === 'tuck') api.tuck();
    else api.action(it.id);
  }

  // ---- pressing and dragging ---------------------------------------------------------------------------------------------
  let drag = null;
  let clickTimer = null;

  hit.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (drag) endDrag(drag.id, true);
    hit.setPointerCapture(e.pointerId);
    drag = { x: e.screenX, y: e.screenY, moved: false, id: e.pointerId };
    api.moveBy(0, 0); // tells main he is held, so the window cannot turn click-through and lose the release
    touch();
  });

  hit.addEventListener('pointermove', (e) => {
    if (!drag) {
      if (petting.move(e.screenX, Date.now(), e.buttons)) {
        S.pettingUntil = Date.now() + 1800;
        tools.burst('heart', 3);
        touch();
        applyFace();
      }
      return;
    }
    if (!(e.buttons & 1)) return endDrag(e.pointerId, true); // the release was lost
    const dx = e.screenX - drag.x;
    const dy = e.screenY - drag.y;
    if (drag.moved || Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    closeMenu();
    tools.hide();
    S.tucked = false; // main tucks him again if he is let go back at the side
    setPose('carried');
    api.moveBy(dx, dy); // main follows the cursor from here until dragEnd
  });

  // A tucked Kip stays tucked through a click and his petals; a double click toggles Tuck away.
  function click() {
    if (S.menu) return closeMenu();
    if (clickTimer) {
      clearTimeout(clickTimer);
      clickTimer = null;
      return api.tuck();
    }
    clickTimer = later(() => { clickTimer = null; openMenu(); }, DOUBLE_CLICK_MS);
  }

  function endDrag(pointerId, cancelled) {
    if (!drag) return;
    const wasDrag = drag.moved;
    drag = null;
    try { hit.releasePointerCapture(pointerId); } catch { /* already released */ }
    api.dragEnd();
    if (!wasDrag && !cancelled) click();
  }
  hit.addEventListener('pointerup', (e) => endDrag(e.pointerId, false));
  hit.addEventListener('pointercancel', (e) => endDrag(e.pointerId, true));
  hit.addEventListener('lostpointercapture', (e) => endDrag(e.pointerId, true));
  window.addEventListener('blur', () => drag && endDrag(drag.id, true));
  window.addEventListener('keydown', (e) => {
    if (S.menu) showKeys(true);
    if (e.key !== 'Escape') return;
    if (drag) endDrag(drag.id, true);
    else if (S.menu) closeMenu();
  });
  hit.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (S.menu) closeMenu();
    else openMenu('main', true);
  });
  hit.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    closeMenu();
    openMenu('size');
  });
  // Reached only if the OS refused focus and the whole window is catching the next click.
  document.addEventListener('pointerdown', (e) => {
    if (S.menu && !e.target.closest('.petal, #pet-hit, #pet-input')) closeMenu();
  });

  // ---- text, links or pictures dragged onto him --------------------------------------------------------------------------
  document.addEventListener('dragenter', (e) => { e.preventDefault(); S.dropping = true; touch(); applyFace(); });
  document.addEventListener('dragover', (e) => { e.preventDefault(); touch(); });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) { S.dropping = false; applyFace(); } });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    S.dropping = false;
    tools.read(e.dataTransfer);
    applyFace();
  });

  /** After the colour picker: nothing may stay held, open or half way through a drop. */
  function reset() {
    if (drag) {
      try { hit.releasePointerCapture(drag.id); } catch { /* already released */ }
      drag = null;
    }
    closeMenu();
    tools.hide();
    tools.closeInput();
    S.dropping = false;
    S.hovering = false;
    document.activeElement?.blur();
    rest();
  }

  // ---- messages from main ------------------------------------------------------------------------------------------------
  const sendPrefs = () => api.setPrefs({ reducedMotion: reduceMotion.matches, quiet: S.quiet });

  unsubs.push(api.onState((snap) => {
    if (!snap || typeof snap !== 'object') return;
    const key = JSON.stringify([snap.level, snap.custom, snap.vibe]);
    const first = !S.snap;
    S.snap = snap;
    if (snap.theme === 'light' || snap.theme === 'dark') document.documentElement.dataset.theme = snap.theme;
    if (key !== S.sceneKey) {
      S.sceneKey = key;
      buildBody(snap);
    }
    visor.hidden = !snap.visor;
    if (Boolean(snap.quiet) !== S.quiet) {
      S.quiet = Boolean(snap.quiet);
      sendPrefs();
    }
    applyFace();
    if (snap.speech && snap.speech.id !== S.speechId) {
      S.speechId = snap.speech.id;
      touch();
      if (!S.menu && !S.locked) tools.say(snap.speech.text, snap.speech.ttlMs, snap.speech.act, snap.speech.title);
    }
    if (first) later(playWave, 600);
  }));

  unsubs.push(api.onPose((msg) => {
    if (!msg) return;
    if (msg.edge) {
      S.edge = msg.edge;
      root.dataset.edge = msg.edge;
    }
    if (msg.size && msg.size !== S.size) {
      S.size = msg.size;
      root.style.setProperty('--pet-scale', String(scale()));
      S.regionKey = '';
      later(reportRegions, 0);
    }
    if (msg.tucked && !S.tucked) tools.hide(); // put away: whatever he was saying goes too
    S.tucked = Boolean(msg.tucked);
    root.dataset.tucked = String(S.tucked);
    const p = msg.pose;
    if (opening && (p === 'dismiss' || p === 'reset')) cancelled = true;
    if (p === 'walk') playWalk(msg.dir);
    else if (p === 'wave') playWave();
    else if (p === 'dangle') playDangle(false);
    else if (p === 'cling') playDangle(true);
    else if (p === 'carried') setPose('carried');
    else if (p === 'flying') { S.vx = msg.vx || 0; setPose('flying'); }
    else if (p === 'impact') impact(msg.strength, msg.side);
    else if (p === 'land') { if (reduceMotion.matches) rest(); else growThen(retract); }
    else if (p === 'dismiss') closeMenu();
    else if (p === 'reset') reset();
    else if (p === 'lock') {
      S.locked = Boolean(msg.locked);
      if (S.locked) tools.hide();
    } else if (p === 'say') { touch(); if (!S.menu && !S.locked) tools.say(msg.text, msg.ttlMs, msg.act, msg.title); }
    else if (p === 'tucked') setPose('tucked');
    else if (p === 'idle' && S.pose === 'walk') retract();
    else if ((p === 'idle' || p === 'size') && S.pose !== 'grow') rest();
  }));

  unsubs.push(api.onHover((msg) => {
    S.hovering = Boolean(msg && msg.over);
    const look = msg && msg.look;
    if (look) touch();
    if (!reduceMotion.matches) setLook(look ? Poses.eyeOffset(look.dx, look.dy) : { x: 0, y: 0 });
    applyFace();
  }));
  unsubs.push(api.onOpenMenu(() => (S.menu ? closeMenu() : openMenu('main', true)))); // the shortcut opens and closes them

  const idleTick = setInterval(() => {
    if (S.pose === 'idle' || S.pose === 'sleep') rest();
    applyFace();
  }, 1000);

  sendPrefs();
  reduceMotion.addEventListener('change', sendPrefs);
  applyBody();

  window.addEventListener('pagehide', () => {
    clearInterval(idleTick);
    stopAnim();
    timers.forEach(clearTimeout);
    timers.clear();
    petals.destroy();
    tools.destroy();
    unsubs.splice(0).forEach((u) => u());
  });
})();
