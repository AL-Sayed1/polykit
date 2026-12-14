// Main-window side of desktop Kip: pop out and dock back, pulling him out of his card, and the snapshot his
// window renders. What he does and says is in kipPetUtilities.js. This window stays the one source of truth.
(function attachPolyKitFeatureTodayKipPet(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('todayKipPet', function createTodayKipPetFeature(appCtx) {
  const { polykit, state } = appCtx;
  const pet = polykit && polykit.kipPet;
  if (!pet) return {};
  const appApi = appCtx.api;
  const doc = pkRoot.document;
  const Storage = pkRoot.PolyKitCompanionStorage;
  const Levels = pkRoot.PolyKitKipLevels;
  const scope = (appCtx.timers || pkRoot.PolyKitTimers).createTimerScope('kip-pet');
  const noDashes = (s) => String(s || '').replace(/\s*[\u2013\u2014]\s*/g, ', ');
  const YANK_PX = 10;
  const SIZES = ['small', 'normal', 'large'];

  let popped = false;
  let size = 'normal';
  let speech = null;
  let speechSeq = 0;
  let lastKey = '';
  let beat = null;
  let ticks = 0;

  const utils = pkRoot.PolyKitKipPetUtilities.create({
    appCtx,
    speak: (...args) => speak(...args),
    changed: () => { syncBeat(); publish(); },
    isPopped: () => popped,
  });

  // ---- what Kip's window shows --------------------------------------------------------------------------------
  function pomodoroView() {
    const p = state.pomodoro;
    if (!p) return null;
    const left = p.active && !p.paused && p.endTs ? Math.max(0, Math.ceil((p.endTs - Date.now()) / 1000)) : Math.max(0, Number(p.remainingSec) || 0);
    const total = Math.max(1, Number(p.totalSec) || 1);
    return { active: Boolean(p.active), paused: Boolean(p.paused), phase: p.phase, cycle: p.cycle, cycles: (p.config && p.config.cycles_before_long_break) || 4, left, total, label: p.label || '' };
  }

  function currentFace(pomo) {
    if (pomo && (pomo.active || pomo.paused)) return pomo.phase === 'focus' ? 'pomodoro_focus' : 'pomodoro_break';
    return state.companionLastMood || 'due_study';
  }

  function snapshot() {
    const pomo = pomodoroView();
    const level = Number(Storage && Storage.get('level')) || 1;
    return {
      face: currentFace(pomo),
      vibe: (state.companionUi && state.companionUi.vibe) || 'study',
      level,
      theme: doc.documentElement.dataset.theme === 'light' ? 'light' : 'dark',
      pomodoro: pomo,
      speech,
      ...utils.extras(level, Levels ? Levels.loadKipCustomization(level) : null),
    };
  }

  function publish() {
    if (!popped) return;
    const snap = snapshot();
    const key = JSON.stringify(snap);
    if (key === lastKey) return;
    lastKey = key;
    pet.publish(snap);
  }

  // `meta`: the card's heading, and `urgent` for the few things a tucked Kip still comes out for.
  function speak(text, ttlMs = 7000, act = null, meta = {}) {
    const line = noDashes(text).trim();
    if (!line || !popped) return;
    speechSeq += 1;
    speech = { id: `s${speechSeq}`, text: line, ttlMs, ...(act ? { act } : {}), ...meta };
    publish();
  }

  function heartbeat() {
    ticks += 1;
    utils.tick(ticks);
    publish();
    syncBeat();
  }

  // One heartbeat, only while Kip is out or his countdown is running.
  function syncBeat() {
    const wanted = popped || utils.countdownActive();
    if (wanted && !beat) beat = scope.setInterval(heartbeat, 1000);
    else if (!wanted && beat) {
      scope.clearInterval(beat);
      beat = null;
    }
  }

  function setPopped(next) {
    if (next === popped) return;
    popped = next;
    const card = doc.getElementById('dash-companion-card');
    if (card) card.classList.toggle('is-kip-out', popped);
    if (popped) {
      lastKey = '';
      ticks = 0;
      speech = null;
      utils.reset();
      publish();
    } else if (appApi.renderDeskCompanionCard) {
      appApi.renderDeskCompanionCard();
    }
    syncMenu();
    syncBeat();
  }

  const toggleOut = () => (popped ? pet.dockBack() : pet.popOut());

  // ---- card controls ---------------------------------------------------------------------------------------------
  let menuEl = null;
  let lastAnchor = null;
  // data-kbd keeps the label current when a shortcut is changed in Settings.
  const kbd = (token) => `<kbd data-kbd="${token}">${pkRoot.PolyKitShortcutState.labelForToken(token)}</kbd>`;

  function syncMenu() {
    const out = doc.getElementById('btn-kip-pop-out');
    if (out) out.querySelector('span').textContent = popped ? 'Dock Kip back' : 'Pop Kip out';
    const tuck = doc.getElementById('btn-kip-tuck');
    if (tuck) tuck.hidden = !popped;
    for (const s of SIZES) doc.getElementById(`btn-kip-size-${s}`)?.setAttribute('aria-checked', String(s === size));
  }

  function closeMenu() {
    if (!menuEl || menuEl.hidden) return;
    menuEl.hidden = true;
    lastAnchor?.setAttribute('aria-expanded', 'false');
  }

  function buildControls() {
    const card = doc.getElementById('dash-companion-card');
    if (!card || menuEl) return;

    menuEl = doc.createElement('div');
    menuEl.id = 'kip-card-menu';
    menuEl.className = 'pk-kip-menu';
    menuEl.setAttribute('role', 'menu');
    menuEl.hidden = true;
    menuEl.innerHTML = `
      <button type="button" role="menuitem" id="btn-kip-pop-out"><span></span>${kbd('Mod+Shift+K')}</button>
      <button type="button" role="menuitem" id="btn-kip-petals"><span>Open round menu</span>${kbd('Mod+Alt+K')}</button>
      <button type="button" role="menuitem" id="btn-kip-tuck"><span>Tuck Kip away</span>${kbd('Mod+Alt+Shift+K')}</button>
      ${SIZES.map((s) => `<button type="button" role="menuitemradio" id="btn-kip-size-${s}" data-size="${s}"><span>${s[0].toUpperCase()}${s.slice(1)} size</span></button>`).join('')}`;
    doc.body.appendChild(menuEl);

    const out = doc.createElement('div');
    out.className = 'pk-kip-out';
    out.innerHTML = '<p>Kip is out on your desktop</p><div><button type="button" class="btn btn-primary btn-sm" id="btn-kip-dock-here">Dock Kip back</button><button type="button" class="btn btn-sm" id="btn-kip-out-menu" aria-haspopup="menu" aria-expanded="false">Size and options</button></div>';
    (card.querySelector('.companion-scene-stage') || card).appendChild(out); // over the empty spot on his desk
    out.querySelector('button').addEventListener('click', () => pet.dockBack());

    const openFrom = (anchor) => {
      if (!menuEl.hidden) return closeMenu();
      lastAnchor = anchor;
      const r = anchor.getBoundingClientRect();
      menuEl.style.top = `${Math.round(r.bottom + 6)}px`;
      menuEl.style.right = `${Math.max(8, Math.round(pkRoot.innerWidth - r.right))}px`;
      menuEl.hidden = false;
      anchor.setAttribute('aria-expanded', 'true');
      menuEl.querySelector('button').focus();
    };
    out.querySelector('#btn-kip-out-menu').addEventListener('click', (e) => openFrom(e.currentTarget));
    menuEl.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      closeMenu();
      if (!btn) return;
      if (btn.id === 'btn-kip-pop-out') toggleOut();
      if (btn.id === 'btn-kip-tuck') pet.tuck();
      if (btn.id === 'btn-kip-petals') pet.openMenu();
      if (btn.dataset.size) pet.setSize(btn.dataset.size);
    });
    menuEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeMenu();
        lastAnchor?.focus();
      }
    });
    doc.addEventListener('pointerdown', (e) => {
      if (!menuEl.hidden && !e.target.closest('#kip-card-menu, #btn-kip-out-menu')) closeMenu();
    });
    syncMenu();
    bindYank();
  }

  // Pull Kip and he comes out of his card, following the cursor until you let go. Letting go over his card puts
  // him back. The pointer is captured on the page itself, because the card's contents hide while he is out.
  function bindYank() {
    const wrap = doc.getElementById('dash-companion-svg-wrap');
    if (!wrap) return;
    if (!wrap.getAttribute('title')) {
      wrap.setAttribute('title', 'Click Kip to interact · Drag him out onto your desktop');
    }
    const page = doc.documentElement;
    let press = null;

    const end = (e) => {
      const was = press;
      press = null;
      if (!was || !was.out) return;
      try { page.releasePointerCapture(was.id); } catch { /* already released */ }
      page.classList.remove('is-yanking-kip');
      const card = doc.getElementById('dash-companion-card');
      const r = card && card.getBoundingClientRect();
      const home = Boolean(e && e.type === 'pointerup' && r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom);
      Promise.resolve(was.started).then(() => pet.dragEnd()).then(() => home && pet.dockBack());
    };

    wrap.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && !popped) press = { x: e.clientX, y: e.clientY, id: e.pointerId, out: false };
    });
    pkRoot.addEventListener('pointermove', (e) => {
      if (!press) return;
      if (!(e.buttons & 1)) return end(e);
      if (press.out || Math.hypot(e.clientX - press.x, e.clientY - press.y) < YANK_PX) return;
      press.out = true;
      page.setPointerCapture(press.id);
      page.classList.add('is-yanking-kip');
      // The click that follows a pull must not also poke him.
      wrap.addEventListener('click', (ev) => ev.stopImmediatePropagation(), { capture: true, once: true });
      press.started = pet.yank();
    });
    pkRoot.addEventListener('pointerup', end);
    pkRoot.addEventListener('pointercancel', end);
    page.addEventListener('lostpointercapture', end);
    pkRoot.addEventListener('blur', end);
    pkRoot.addEventListener('keydown', (e) => e.key === 'Escape' && end(e));
    wrap.addEventListener('dragstart', (e) => e.preventDefault());
  }

  pet.onChanged((msg) => {
    if (msg && SIZES.includes(msg.size)) size = msg.size;
    setPopped(Boolean(msg && msg.popped));
    syncMenu();
  });
  pet.onDoAction((msg) => msg && utils.runAction(msg));
  const panel = pkRoot.PolyKitKipPanelRequests.create({ appCtx });
  pet.onRequest?.((msg) => {
    if (!msg) return;
    Promise.resolve()
      .then(() => panel.handle(msg.kind, msg.payload || {}))
      .catch((err) => ({ success: false, message: err.message }))
      .then((res) => pet.reply(msg.id, res));
  });
  buildControls();
  // Same single Pomodoro event as the card (no second ticker): Kip's window is updated the moment a timer changes.
  doc.addEventListener('polykit:pomodoro', () => publish());
  pet.bridgeReady().then((res) => {
    if (!res || !res.success) return;
    if (SIZES.includes(res.size)) size = res.size;
    setPopped(Boolean(res.popped));
    syncMenu();
  });

  const bridgeApi = { toggleOut, speak, buildControls, isPopped: () => popped };
  pkRoot.PolyKitKipPetBridge = bridgeApi;
  return bridgeApi;
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'todayKipPet', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
