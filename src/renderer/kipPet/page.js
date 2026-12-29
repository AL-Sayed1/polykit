// Desktop Kip's window. He is the same Kip as on Today (kip/sprite.js, touch.js, life.js, bubble.js); this page adds
// what only the desktop has: being carried and thrown, hanging on to a side of the screen or hiding behind it, his
// round menu, and catching what is dropped on him. Main moves the window and says what he is doing (`onPose`); the main window knows
// the day and decides what he says (`onState`).
(function () {
  'use strict';
  const api = window.polykit.kipPet;
  const Channels = window.PolyKitKipChannels;
  const Poses = window.PolyKitKipPetPoses;
  const { readDrop, createInput } = window.PolyKitKipPetTools;
  const { Body, STAND } = window.PolyKitKipPetBody;

  const $ = (id) => document.getElementById(id);
  const root = $('pet-root');
  const hit = $('pet-hit');
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const DOUBLE_CLICK_MS = 230;
  const HARD_HIT = 1500;
  const FRAME_MS = 33;
  const CALM_FRAME_MS = 90; // nothing is happening: fewer frames, he is up all day
  const PONG_WIN = 5;
  const FACE = { x: 45, y: 54 }; // the middle of his glass
  const LOOK_REACH = 170;
  const HELD = new Set(['carried', 'flying']);
  const WAIT_MS = 5000; // after that a line is old news

  const S = {
    snap: null, menu: null, hovering: false, dropping: false, quiet: false,
    area: null, // the screen around him while his round menu is open
    locked: false, // a capture prompt is waiting: he says nothing over it
    speechId: '', art: null, regionKey: '',
    kept: null, // news that stays up until it is dismissed
    next: null, // { line, until }: something to say once he has landed
    shownAt: 0, // where his window was when his bubble was placed
  };
  const timers = new Set();
  const later = (fn, ms) => {
    const id = setTimeout(() => {
      timers.delete(id);
      fn();
    }, ms);
    timers.add(id);
    return id;
  };

  const kip = new window.PolyKitKipSprite.Kip({ channels: Channels });
  const body = new Body($('pet-kip'), kip);
  const sound = window.PolyKitKipSound.create();
  const bubble = new window.PolyKitKipBubble.Bubble({ host: root, live: $('pet-live'), sound });
  const input = createInput({
    form: $('pet-input'),
    onMinutes: (minutes) => api.action('timer', { minutes }),
    onClose: () => closeMenu(),
    onChange: () => later(reportRegions, 0),
  });
  const petals = window.PolyKitKipPetals.create({
    host: $('pet-menu'),
    onPick: (it) => pick(it),
    onClose: () => closeMenu(),
    onChange: () => later(reportRegions, 0),
  });
  const life = new window.PolyKitKipLife.Life({
    kip,
    emote,
    saver: true,
    has: (id) => kip.dial.includes(id),
    busy: () => bubble.speaking || Boolean(S.menu) || Boolean(touch.press) || body.pose !== 'idle',
    late: () => new Date().getHours() < 5,
    music: () => false,
  });

  /** Main only lets clicks through to these rectangles (and his body). */
  function reportRegions() {
    const boxes = [];
    if (bubble.open && !bubble.o.icon) boxes.push(bubble.el);
    if (input.isOpen()) boxes.push($('pet-input'));
    const rects = [...petals.rects(), ...boxes.map((el) => ({ x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight }))]
      .map((r) => ({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) }));
    const key = JSON.stringify(rects);
    if (key === S.regionKey) return;
    S.regionKey = key;
    api.setRegions(rects);
  }

  // ---- speaking ------------------------------------------------------------------------------------------------------
  /** The part of this window that is on the screen he is on. */
  function onScreen() {
    const { availLeft = 0, availTop = 0, availWidth } = window.screen;
    return {
      left: Math.max(0, availLeft - window.screenX) + 6,
      right: Math.min(window.innerWidth, availLeft + availWidth - window.screenX) - 6,
      top: Math.max(0, availTop - window.screenY) + 6,
    };
  }

  /** Over his head, or beside him while he is at a side. */
  function bubbleSpot() {
    S.shownAt = window.screenX;
    const spot = Poses.bubbleSpot({
      side: body.atSide ? body.edge : '',
      edge: body.sideEdge(),
      mouth: body.toWindow(0, 62)[1],
      head: body.toWindow(0, kip.wear.head ? -6 : 5)[1],
      middle: STAND.x,
      view: onScreen(),
    });
    return {
      ...spot,
      place(el, w, h) {
        const [x, y] = spot.at(w, h);
        el.style.left = `${Math.round(x)}px`;
        el.style.top = `${Math.round(y)}px`;
      },
    };
  }

  const bubbleScale = () => {
    const ratio = window.devicePixelRatio || 1;
    return Math.max(1, Math.round((body.scale < 1.5 ? 1.5 : 2) * ratio)) / ratio;
  };

  const canSpeak = () => !(S.menu || S.locked || input.isOpen() || HELD.has(body.pose));

  /** Says it now, or as soon as he can: not in the air, and not over his menu. */
  function say(line) {
    S.next = null;
    if (!canSpeak()) {
      if (!line.stay) S.next = { line, until: performance.now() + WAIT_MS };
      return;
    }
    const stay = line.stay && !body.tucked; // tucked, he goes back in when it has been read
    if (!line.quiet) {
      life.touched();
      if (line.channel && kip.dial.includes(line.channel) && !kip.ctx.timer) life.visit(line.channel, 11000);
      kip.feel(line.face, 2600 + line.text.length * 40);
    }
    if (line.party) {
      body.puff('star', 5);
      body.squash = 160;
      sound.fanfare();
    }
    bubble.show(kip, { ...line, stay, scale: bubbleScale(), onButton: onBubbleButton, onDismiss: line.stay ? onDismiss : null, ...bubbleSpot() });
    later(reportRegions, 0);
  }
  bubble.onHide = () => {
    later(reportRegions, 150);
    api.action('said');
  };

  /** Takes his words down, once the pointer is not on them: a press on a button there must still count. */
  function putAway(o) {
    if (!bubble.open || bubble.o !== o) return;
    if (bubble.held) later(() => putAway(o), 500);
    else bubble.hide();
  }

  function onDismiss() {
    S.kept = null;
    api.action('dismiss');
  }

  /** A small picture instead of words. */
  function emote(icon, face) {
    if (face) kip.feel(face, 1800);
    if (bubble.open || S.menu || S.locked) return;
    const [x, y] = body.atSide ? [body.sideEdge(), body.toWindow(0, 40)[1]] : body.toWindow(76, 12);
    const beside = body.atSide && body.edge === 'right';
    const tail = body.atSide ? body.edge : 'down';
    bubble.show(kip, {
      icon,
      scale: bubbleScale(),
      tail,
      tailAt: 0.3,
      maxWidth: 200,
      place(el, w, h) {
        el.style.left = `${Math.round(beside ? x - w - 10 : x + (body.atSide ? 10 : 0))}px`;
        el.style.top = `${Math.round(y - h)}px`;
      },
    });
  }

  function onBubbleButton(id) {
    if (id === 'ok') {
      kip.feel('happy', 1400);
      sound.chirp();
    } else if (id === 'timer') api.action('pomodoroSetup');
    else api.action('bubble', { kind: id });
  }

  // ---- his round menu --------------------------------------------------------------------------------------------------
  function showRing(kind) {
    S.menu = kind;
    bubble.hide();
    petals.open(Poses.petalSet(kind, S.snap, { size: body.size, tucked: body.tucked }), { edge: body.edge, area: S.area, size: body.size });
  }

  let opening = false;
  let cancelled = false; // main folded the menu away before it was drawn
  // The numbers are for the keyboard: hidden until it opens the menu or is used while it is open.
  const showKeys = (on) => $('pet-menu').classList.toggle('shows-keys', on);

  async function openMenu(kind = 'main', byKey = false) {
    if (S.menu || opening) return;
    showKeys(byKey);
    opening = true;
    cancelled = false;
    life.touched();
    input.close();
    hit.setAttribute('aria-expanded', 'true');
    let res = null;
    try {
      res = await api.activate(); // main moves him where the menu fits and says how much screen is around that spot
    } finally {
      opening = false;
    }
    if (cancelled) return hit.setAttribute('aria-expanded', 'false');
    S.area = (res && res.area) || null;
    kip.feel('curious', 1600);
    return showRing(kind);
  }

  function closeMenu() {
    if (!S.menu) return;
    S.menu = null;
    petals.close();
    input.close();
    hit.setAttribute('aria-expanded', 'false');
    api.release();
    document.activeElement?.blur(); // his window gives focus back, so no ring is left behind
  }

  function pick(it) {
    sound.click();
    if (it.id === 'timer') return showRing('timer');
    if (it.id === 'back') return showRing('main');
    if (it.id === 'custom') {
      petals.close();
      return input.open(STAND.x, body.toWindow(0, 8)[1]);
    }
    closeMenu();
    if (it.id === 'countdown') return api.action('timer', { minutes: it.minutes });
    if (it.id === 'size') return api.setSize(it.size);
    if (it.id === 'tuck') return api.tuck();
    return api.action(it.id);
  }

  // ---- touching him ------------------------------------------------------------------------------------------------------
  let clickTimer = null;

  /** One click opens his round menu, two tuck him away or bring him back. */
  function click() {
    body.squash = 90;
    if (S.menu) return closeMenu();
    if (clickTimer) {
      clearTimeout(clickTimer);
      clickTimer = null;
      return api.tuck();
    }
    clickTimer = later(() => {
      clickTimer = null;
      openMenu();
    }, DOUBLE_CLICK_MS);
    return undefined;
  }

  /** The main window answers and remembers; here he only makes a gesture. */
  const touched = (what, detail) => api.action('touch', { what, ...detail });

  const ACT = {
    wake() { life.touched(); }, // the same press still opens his menu
    poke: click,
    pet() {
      kip.feel('love', 1800);
      body.puff('heartS', 4);
      touched('pet');
    },
    antenna: () => touched('antenna'),
    tassel: () => touched('tassel'),
    glass(id) {
      kip.feel('shiny', 1200);
      touched('glass', { id });
    },
    channel: () => { life.backAt = 0; },
    art() {
      S.art = Channels.CHANNELS.draw.pack();
      touched('art', { art: S.art });
    },
    press(what) {
      if (what === 'timer' || (what === 'page' && kip.ctx.pages.length < 2)) click();
      else if (what === 'focus' || what === 'review') api.action('bubble', { kind: what });
      else if (what === 'clear') emote('tick', 'proud');
      else if (what === 'feed') touched('feed');
    },
  };

  const touch = new window.PolyKitKipTouch.Touch({
    el: hit,
    kip,
    sound,
    toKip: (e) => body.toKip(e.clientX, e.clientY),
    act: (name, detail) => ACT[name](detail),
    glasses: () => S.snap?.glasses || [kip.glass],
    dial: () => kip.dial,
    wheelAnywhere: true,
    visiting: () => body.tucked || life.backAt > 0,
    // tells main he is held, so the window cannot turn click-through and lose the release
    hold: (on) => (on ? api.moveBy(0, 0) : api.dragEnd()),
    drag: {
      threshold: 4,
      canStart: () => true,
      start(e, dx, dy) {
        closeMenu();
        bubble.hide();
        body.tucked = false; // main tucks him again if he is let go back at the side
        setPose('carried');
        api.moveBy(dx, dy); // main follows the cursor from here until dragEnd
      },
      end: () => {},
    },
  });
  kip.onCorner = () => {
    emote('star', 'gasp');
    touched('corner');
  };
  kip.onPong = (yours, [his, you]) => {
    if (yours) touched(you >= PONG_WIN && you > his ? 'pongWin' : 'pongYou');
    else touched('pongMe');
  };

  hit.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    closeMenu();
    openMenu('size');
  });
  // Enter opens his menu here; the dial has the arrow keys.
  hit.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (S.menu) closeMenu();
    else openMenu('main', true);
  }, { capture: true });
  window.addEventListener('keydown', (e) => {
    if (S.menu) showKeys(true);
    if (e.key === 'Escape' && !touch.press) closeMenu();
  });
  // Reached only if the OS refused focus and the whole window is catching the next click.
  document.addEventListener('pointerdown', (e) => {
    if (S.menu && !e.target.closest('.petal, #pet-hit, #pet-input')) closeMenu();
  });

  // ---- text, links or pictures dragged onto him ---------------------------------------------------------------------------
  document.addEventListener('dragenter', (e) => {
    e.preventDefault();
    S.dropping = true;
    life.touched();
    kip.feel('gasp', 60000);
  });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) endDrop(); });
  document.addEventListener('drop', async (e) => {
    e.preventDefault();
    const transfer = e.dataTransfer;
    endDrop();
    const found = await readDrop(transfer);
    if (found) api.capture(found);
    else say({ kind: 'say', text: 'I only take text, web links and pictures.', face: 'think', buttons: [] });
  });
  function endDrop() {
    if (!S.dropping) return;
    S.dropping = false;
    kip.feel('smile', 1200);
  }

  /** After the colour picker: nothing may stay held, open or half way through a drop. */
  function reset() {
    touch.cancel();
    closeMenu();
    bubble.hide();
    input.close();
    endDrop();
    S.hovering = false;
    document.activeElement?.blur();
  }

  // ---- messages from main ---------------------------------------------------------------------------------------------------
  const sendPrefs = () => api.setPrefs({ reducedMotion: reduceMotion.matches, quiet: S.quiet });

  const unsubs = [
    api.onState((snap) => {
      if (!snap || typeof snap !== 'object') return;
      const first = !S.snap;
      S.snap = snap;
      if (snap.theme === 'light' || snap.theme === 'dark') document.documentElement.dataset.theme = snap.theme;
      window.PolyKitKipExtras.show(snap.pieces || []);
      kip.dress(snap.custom || {});
      kip.dial = snap.dial || ['kip'];
      kip.shade = Boolean(snap.shade);
      sound.on = Boolean(snap.sound);
      const timing = Boolean(kip.ctx.timer);
      kip.ctx = snap.ctx || {};
      if (first || timing !== Boolean(kip.ctx.timer)) kip.tune(life.home(), true);
      kip.mood(snap.mood || 'calm');
      if (!touch.press && (snap.art || '') !== S.art) {
        S.art = snap.art || '';
        Channels.CHANNELS.draw.unpack(S.art);
      }
      if (Boolean(snap.quiet) !== S.quiet) {
        S.quiet = Boolean(snap.quiet);
        sendPrefs();
      }
      if (snap.speech && snap.speech.id !== S.speechId) {
        S.speechId = snap.speech.id;
        S.kept = snap.speech.stay ? { ...snap.speech, told: true } : null;
        say({ ...snap.speech, told: true });
      } else if (!snap.speech && S.speechId) {
        S.speechId = ''; // it is over, or nobody is listening any more
        S.kept = null;
        S.next = null;
        if (bubble.open && bubble.o.told) putAway(bubble.o);
      }
      if (first) later(() => body.waveFor(1700), 600);
    }),

    api.onPose((msg) => {
      if (!msg) return;
      const wasTucked = body.tucked;
      if (msg.edge) body.edge = msg.edge;
      if (msg.size && msg.size !== body.size) {
        body.setSize(msg.size);
        placeHit();
      }
      if (Number.isFinite(msg.wall)) body.wall = msg.wall;
      body.tucked = Boolean(msg.tucked);
      if (wasTucked !== body.tucked) bubble.hide(); // it was drawn for where he stood
      onPose(msg);
      root.dataset.tucked = String(body.tucked);
      root.dataset.edge = body.edge;
    }),

    api.onHover((msg) => {
      const over = Boolean(msg && msg.over);
      if (over && !S.hovering && !S.quiet && kip.expr === kip.base) kip.feel('smile', 1500);
      S.hovering = over;
      if (!msg || !msg.look || reduceMotion.matches) return;
      // main measures from the middle of his body, his eyes are up and to the left
      const [x, y] = body.toWindow(FACE.x, FACE.y);
      life.look(msg.look.dx + STAND.x - x, msg.look.dy + STAND.y - 36 * body.scale - y, LOOK_REACH);
    }),
    api.onOpenMenu(() => (S.menu ? closeMenu() : openMenu('main', true))), // the shortcut opens and closes it
  ];

  /** What his body does: idle, walk, carried or flying. Held or thrown, he is amazed for as long as it lasts. */
  function setPose(pose) {
    const was = HELD.has(body.pose);
    body.pose = pose;
    root.dataset.pose = pose;
    touch.petting.busy(pose !== 'idle', Date.now());
    if (HELD.has(pose)) {
      if (was) return;
      life.touched();
      if (life.backAt) life.visit(life.home(), 0); // no fish or cards now: his face
      kip.feel('wow', 60000);
    } else if (was && kip.expr === 'wow') kip.feel('smile', 900);
  }

  function onPose(msg) {
    const p = msg.pose;
    if (opening && (p === 'dismiss' || p === 'reset')) cancelled = true;
    if (p === 'dismiss') closeMenu();
    else if (p === 'reset') reset();
    else if (p === 'lock') {
      S.locked = Boolean(msg.locked);
      if (S.locked) bubble.hide();
    } else if (p === 'say') say(msg);
    else if (p === 'wave') body.waveFor(1700);
    else if (p === 'impact') {
      body.hit(msg.strength, msg.side);
      kip.shake(0, msg.strength / 160);
      sound.thud();
      if (msg.strength > HARD_HIT) {
        kip.feel('dizzy', 2600);
        body.puff('star', 3);
        touched('landed');
      }
    } else if (p === 'land') {
      setPose('idle');
      if (kip.expr !== 'dizzy') body.waveFor(1300);
    } else if (p === 'walk') {
      setPose('walk');
      body.dir = msg.dir < 0 ? -1 : 1;
    } else if (p === 'flying' || p === 'carried') {
      if (p === 'flying') body.vx = msg.vx || 0;
      setPose(p);
    } else if (p === 'cling') {
      setPose('idle');
      body.kickFor(1600);
      kip.shake(body.edge === 'left' ? -5 : 5);
      sound.thud();
    } else if (p === 'dangle') body.kickFor(4200);
    else if (p === 'idle' || p === 'tucked' || p === 'size') setPose('idle');
  }

  // ---- drawing ---------------------------------------------------------------------------------------------------------------
  function placeHit() {
    const [left, top] = body.toWindow(0, 8);
    const [right, bottom] = body.toWindow(104, 88);
    Object.assign(hit.style, { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` });
  }

  let frameId = 0;
  let last = performance.now();
  function frame(now) {
    frameId = requestAnimationFrame(frame);
    const lively = bubble.speaking || S.hovering || S.menu || touch.press || body.pose !== 'idle' || body.squash > 0 || body.bits.length > 0 || body.waveUntil > kip.t || kip.chan !== 'kip';
    if (now - last < (lively ? FRAME_MS : CALM_FRAME_MS)) return;
    const dt = Math.min(200, now - last);
    last = now;
    body.setSize(body.size); // the screen's scaling may have changed
    if (S.next && canSpeak()) {
      const { line, until } = S.next;
      S.next = null;
      if (performance.now() < until) say(line);
    }
    // news that was hidden by his menu or a trip across the screen comes back
    if (S.kept && !bubble.open && body.pose === 'idle' && !body.tucked && canSpeak()) say({ ...S.kept, quiet: true });
    // he walked: his words stay on the screen
    if (bubble.open && !bubble.o.icon && window.screenX !== S.shownAt) {
      bubble.refit(bubbleSpot());
      reportRegions();
    }
    if (body.pose === 'carried') kip.shake(Math.sin(now / 130) * 0.5);
    kip.update(dt);
    life.step();
    body.step(dt);
    body.draw();
  }

  placeHit();
  sendPrefs();
  reduceMotion.addEventListener('change', sendPrefs);
  frameId = requestAnimationFrame(frame);

  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(frameId);
    timers.forEach(clearTimeout);
    timers.clear();
    touch.destroy();
    petals.destroy();
    bubble.dispose();
    sound.dispose();
    unsubs.splice(0).forEach((u) => u());
  });
})();
