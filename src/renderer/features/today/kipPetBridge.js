// Main-window side of desktop Kip: pop out and dock back, pulling him out of his card, and the snapshot his window
// draws. This window stays the one source of truth: his look, the day, his mood and every word come from here.
(function attachPolyKitFeatureTodayKipPet(pkRoot) {
  const pkRegistry = pkRoot.PolyKitFeatures || require('../../core/features.js');
  const factory = pkRegistry.define('todayKipPet', function createTodayKipPetFeature(appCtx) {
    const { polykit, state } = appCtx;
    const pet = polykit && polykit.kipPet;
    if (!pet) return {};
    const Voice = appCtx.features.todayKipVoice;
    const Card = appCtx.features.todayKipCompanion;
    const doc = pkRoot.document;
    const page = doc.documentElement;
    const Storage = pkRoot.PolyKitCompanionStorage;
    const Levels = pkRoot.PolyKitKipLevels;
    const { PHOSPHOR_THEMES } = pkRoot.PolyKitKipData;
    const { readingMs } = pkRoot.PolyKitKipBubble;
    const scope = (appCtx.timers || pkRoot.PolyKitTimers).createTimerScope('kip-pet');
    const SIZES = ['small', 'normal', 'large'];

    let popped = false;
    let tucked = false;
    let size = 'normal';
    let speech = null;
    let speechSeq = 0;
    let speakingUntil = 0;
    let lastKey = '';
    let beat = null;

    const utils = pkRoot.PolyKitKipPetUtilities.create({
      appCtx,
      changed: () => {
        syncBeat();
        publish();
      },
    });

    // ---- what his window shows -----------------------------------------------------------------------------------------
    function snapshot() {
      const level = Number(Storage.get('level')) || 1;
      const { away, secrets, ...custom } = Levels.loadKipCustomization(level); // put-away things are only on his desk
      const ui = Voice.kipUi();
      const { pages, ...ctx } = Voice.kipChannels();
      const p = state.pomodoro || {};
      const on = Boolean(p.active || p.paused);
      return {
        theme: page.dataset.theme === 'light' ? 'light' : 'dark',
        custom,
        pieces: pkRoot.PolyKitKipExtras.pack(custom.accessories), // what he wears of an addon's, as data
        dial: Levels.channelsFor(level, secrets),
        glasses: Object.keys(PHOSPHOR_THEMES).filter((id) => Levels.owns(id, level)),
        mood: Voice.kipMood(),
        ctx: { ...ctx, pages: pages.map(({ kind, title, when, detail }) => ({ kind, title, when, detail })) },
        sound: Boolean(ui.sound),
        art: ui.art || '',
        quiet: Voice.kipIsFocusing(),
        shade: Voice.kipIsFocusing() && !Levels.owns('headphones', level),
        pomodoro: on ? { active: Boolean(p.active), paused: Boolean(p.paused), left: ctx.timer?.phase === 'countdown' ? 0 : ctx.timer?.left || 0 } : null,
        countdown: utils.countdownLeft() > 0 ? { left: utils.countdownLeft() } : null,
        dueCards: ctx.due || 0,
        speech,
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

    /** PolyKit lost the focus: whatever he was telling by himself ends, and news comes back up with the focus. */
    function hush() {
      if (!speech || speech.asked) return;
      speech = null;
      speakingUntil = 0;
      publish();
    }
    pkRoot.addEventListener('blur', () => { if (!doc.hasFocus()) hush(); }); // not when the focus went to a frame in the page

    Voice.setKipStage('desktop', {
      visible: () => popped,
      listening: () => doc.hasFocus(),
      tucked: () => tucked,
      busy: () => Date.now() < speakingUntil,
      show(words) {
        speechSeq += 1;
        speech = { id: `s${speechSeq}`, ...words };
        // until he has typed it out and it has been read
        speakingUntil = words.quiet ? 0 : Date.now() + words.text.length * 40 + readingMs(words.text, words.buttons.length > 0);
        publish();
      },
      held: () => (speech && speech.stay ? speech.text : ''),
      release() {
        speech = null;
        publish();
      },
    });

    function heartbeat() {
      utils.tick();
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

    function follow(msg) {
      if (SIZES.includes(msg.size)) size = msg.size;
      if (tucked !== Boolean(msg.tucked) && speech && speech.stay) speech = null; // said again once he is out
      tucked = Boolean(msg.tucked);
      const next = Boolean(msg.popped);
      if (next !== popped) {
        popped = next;
        speech = null;
        speakingUntil = 0;
        lastKey = '';
        Card.setKipOut(popped);
        publish();
        syncBeat();
      }
      syncMenu();
    }

    const toggleOut = () => (popped ? pet.dockBack() : pet.popOut());

    // ---- the card's menu -----------------------------------------------------------------------------------------------
    // data-kbd keeps the label current when a shortcut is changed in Settings.
    const kbd = (token) => `<kbd data-kbd="${token}">${pkRoot.PolyKitShortcutState.labelForToken(token)}</kbd>`;
    const anchor = doc.getElementById('btn-kip-menu');
    const menuEl = doc.createElement('div');

    function syncMenu() {
      menuEl.querySelector('#btn-kip-pop-out span').textContent = popped ? 'Dock Kip back' : 'Pop Kip out';
      const tuck = menuEl.querySelector('#btn-kip-tuck');
      tuck.hidden = !popped;
      tuck.querySelector('span').textContent = tucked ? 'Bring Kip out' : 'Tuck Kip away';
      for (const s of SIZES) menuEl.querySelector(`#btn-kip-size-${s}`).setAttribute('aria-checked', String(s === size));
    }

    function closeMenu() {
      menuEl.hidden = true;
      anchor.setAttribute('aria-expanded', 'false');
    }

    function openMenu() {
      const r = anchor.getBoundingClientRect();
      menuEl.style.top = `${Math.round(r.bottom + 6)}px`;
      menuEl.style.right = `${Math.max(8, Math.round(pkRoot.innerWidth - r.right))}px`;
      menuEl.hidden = false;
      anchor.setAttribute('aria-expanded', 'true');
      menuEl.querySelector('button').focus();
    }

    function buildMenu() {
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
      anchor.addEventListener('click', () => (menuEl.hidden ? openMenu() : closeMenu()));
      doc.getElementById('btn-kip-dock-here').addEventListener('click', () => pet.dockBack());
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
        if (e.key !== 'Escape') return;
        closeMenu();
        anchor.focus();
      });
      doc.addEventListener('pointerdown', (e) => {
        if (!menuEl.hidden && !e.target.closest('#kip-card-menu, #btn-kip-menu')) closeMenu();
      });
      syncMenu();
    }

    // ---- pulling him out of his card ------------------------------------------------------------------------------------
    // He follows the cursor until it lets go (kip/touch.js on his card reports both); over his card he goes back home.
    let pulling = null;

    function yank() {
      page.classList.add('is-yanking-kip');
      pulling = pet.yank();
    }

    async function letGo(home) {
      page.classList.remove('is-yanking-kip');
      await pulling;
      pulling = null;
      await pet.dragEnd();
      if (home) await pet.dockBack();
    }

    // ---- wiring -----------------------------------------------------------------------------------------------------------
    buildMenu();
    pet.onChanged((msg) => msg && follow(msg));
    pet.onDoAction((msg) => {
      if (!msg) return;
      if (msg.id === 'said') speakingUntil = 0;
      if (msg.id === 'dismiss') speech = null;
      utils.runAction(msg);
    });
    const panel = pkRoot.PolyKitKipPanelRequests.create({ appCtx });
    pet.onRequest?.((msg) => {
      if (!msg) return;
      Promise.resolve()
        .then(() => panel.handle(msg.kind, msg.payload || {}))
        .catch((err) => ({ success: false, message: err.message }))
        .then((res) => pet.reply(msg.id, res));
    });
    // Same single Pomodoro event as the card (no second ticker): Kip's window is updated the moment a timer changes.
    doc.addEventListener('polykit:pomodoro', () => publish());
    pet.bridgeReady().then((res) => res && res.success && follow(res));

    const bridgeApi = { toggleOut, yank, letGo, publish, isPopped: () => popped };
    pkRoot.PolyKitKipPetBridge = bridgeApi;
    return bridgeApi;
  });
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { name: 'todayKipPet', factory };
  }
})(typeof window !== 'undefined' ? window : globalThis);
