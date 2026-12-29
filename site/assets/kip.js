/* PolyKit website: Kip, drawn live by the app's own code (src/renderer/kip, in assets/app/demos.js or assets/app/kip.js).
   room() is his room as on the Today page. puppet() is Kip alone, standing in a box or peeking over its bottom edge. */
(() => {
  'use strict';
  const LEVEL = 13; // what is on his desk: the same level as in the site's pictures of Today
  const FRAME_MS = 30;
  const STILL_FRAME_MS = 120;
  const KIT_NAPS_AFTER = 4 * 60 * 1000;
  const quiet = { on: false, blip() {}, fanfare() {}, dispose() {} };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lateAt = (hour) => hour < 5 || hour >= 23.5;
  const hourNow = () => new Date().getHours() + new Date().getMinutes() / 60;

  /** Calls fn(whether el is on the screen) now and whenever that changes. */
  const onSeen = (el, fn) => new IntersectionObserver((entries) => fn(entries[entries.length - 1].isIntersecting)).observe(el);

  /** The face he keeps, from his first frame on. */
  const wears = (kip, face) => {
    kip.mood(face);
    kip.turn(kip.base);
    kip.shown = kip.base;
  };

  const canvasIn = (host) => {
    const c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    host.prepend(c);
    return c;
  };

  /**
   * His room, alive in `scene`: the window shows the time of day, and his eyes follow the pointer. show(on) says whether
   * anybody can see it; until then he waits, so he is found with his own face on and not halfway through a channel.
   */
  function room(scene, { face = 'smile', shown = true } = {}) {
    const Levels = window.PolyKitKipLevels;
    const Art = window.PolyKitKipArt;
    const Channels = window.PolyKitKipChannels;
    let seen = false;
    let open = shown;
    const stage = new window.PolyKitKipStage.Stage({
      scene,
      canvas: canvasIn(scene),
      sound: quiet,
      channels: Channels,
      seen: () => seen && open,
      onFit() { stage.room.has.lights = stage.room.cam.y <= -4; }, // his string of bulbs only where it hangs in the picture whole
      onStep() {
        const { kip, room: r } = stage;
        if (kip.t > KIT_NAPS_AFTER || (kip.t > 60000 && lateAt(hourNow()))) r.kit = 'nap';
      },
      life: { has: (id) => stage.kip.dial.includes(id), busy: () => stage.bubble.speaking, late: () => lateAt(hourNow()) },
    });
    const { kip, room: r } = stage;
    kip.dial = Levels.channelsFor(LEVEL);
    wears(kip, face);
    r.furnish((id) => Levels.owns(id, LEVEL));
    const setTime = () => r.setSky('auto');
    setTime();
    setInterval(setTime, 30000);
    Promise.all([Art.loadThings(), Art.loadRoom('studio')]).then(() => {
      r.draw();
      onSeen(scene, (on) => { seen = on; stage.wake(); });
    });
    return { show(on) { open = on; stage.wake(); } };
  }

  /**
   * Kip alone in `host`. `across` is how many of his pixels the box holds from side to side; he is drawn on whole screen
   * pixels, so he may come out a little smaller. crop: the box may cut his sides, so the nearest size will do. steady: he
   * keeps his size on every screen, drawn larger and scaled down between two whole sizes, as the app does on the desktop.
   * `sink` is the row of him on the box's bottom edge when he is all the way up (his antennas end at 6, his glass at 74,
   * his feet at 88); without it he stands in the middle of the box.
   */
  function puppet(host, { across, sink: edge, crop = false, steady = false, face = 'smile', up = 1, bob = false }) {
    const { Kip, FLOOR } = window.PolyKitKipSprite;
    const { G } = window.PolyKitKipPixel;
    const { Life } = window.PolyKitKipLife;
    const el = canvasIn(host);
    const kip = new Kip({ channels: window.PolyKitKipChannels });
    wears(kip, face);
    const art = document.createElement('canvas');
    let g = null;
    let sink = edge;
    let scale = 1;
    let seen = false;
    let shown = true;
    let raf = 0;
    let last = 0;
    let hop = 0;
    let wave = 0;
    let duckAt = 2500;
    const life = new Life({
      kip,
      emote: (_, mood) => kip.feel(mood || 'smile', 1500),
      has: () => false,
      busy: () => false,
      late: () => lateAt(hourNow()),
      music: () => false,
      more: () => [() => { hop = 300; }, () => { wave = 1200; }],
    });

    /** Rows he ducks behind the edge now: down a little, then quickly up again. */
    const duck = () => {
      const t = kip.t - duckAt;
      if (!bob || kip.still || t < 0) return 0;
      if (t < 260) return Math.round((t / 260) * 7);
      if (t < 700) return 7;
      if (t < 860) return Math.round((1 - (t - 700) / 160) * 9) - 2;
      if (t < 980) return -2;
      duckAt = kip.t + 3600;
      return 0;
    };
    const draw = () => {
      if (!g) return;
      const { width: w, height: h } = art;
      const lift = hop > 0 && !kip.still ? Math.round(Math.abs(Math.sin((hop / 300) * Math.PI)) * 4) : 0;
      const x = Math.round(w / 2) - 51;
      const y = h - sink + Math.round((1 - up) * (sink + 2)) + duck() - lift;
      g.x.clearRect(0, 0, w, h);
      if (!edge) g.alpha(0.4, () => g.ell(x + 52, h - sink + FLOOR + 1, 45, 2, 'k'));
      kip.drawScreen();
      kip.drawBody(g, x, y, { arms: wave > 0 ? 'wave' : null });
      kip.blitScreen(g, x, y);
      const view = el.getContext('2d');
      view.imageSmoothingEnabled = false;
      view.clearRect(0, 0, el.width, el.height);
      view.drawImage(art, 0, 0, el.width, el.height);
    };
    const frame = (now) => {
      raf = 0;
      if (!seen || !shown) return;
      raf = requestAnimationFrame(frame);
      const dt = now - last;
      if (dt < (kip.still ? STILL_FRAME_MS : FRAME_MS)) return;
      last = now;
      const ms = Math.min(120, dt);
      kip.update(ms);
      hop = Math.max(0, hop - ms);
      wave = Math.max(0, wave - ms);
      life.step();
      draw();
    };
    const wake = () => {
      if (raf || !seen || !shown) return;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    const fit = () => {
      const ratio = window.devicePixelRatio || 1;
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      const exact = (w * ratio) / across; // screen pixels for one of his
      const n = steady ? exact : Math.max(1, crop ? Math.round(exact) : Math.floor(exact + 0.01));
      const k = Math.abs(n - Math.round(n)) < 0.02 ? 1 : Math.ceil(n * 2);
      scale = n / ratio;
      Object.assign(art, { width: Math.ceil((w * ratio) / n - 0.01), height: Math.ceil((h * ratio) / n - 0.01) });
      Object.assign(el, { width: art.width * k, height: art.height * k });
      Object.assign(el.style, { width: `${art.width * scale}px`, height: `${art.height * scale}px`, imageRendering: k > 1 ? 'auto' : '' });
      if (!edge) sink = Math.round((art.height + FLOOR + 6) / 2);
      g = new G(art.getContext('2d'));
      draw();
    };
    new ResizeObserver(fit).observe(host);
    fit();
    onSeen(host, (on) => { seen = on; wake(); });
    addEventListener('pointermove', (e) => {
      if (!seen || !shown) return;
      const r = host.getBoundingClientRect();
      life.look(e.clientX - r.left - r.width / 2, e.clientY - r.bottom + (sink - 54) * scale, 170 * Math.min(scale, 2));
    }, { passive: true });

    const me = {
      kip,
      /** How far up he is, 0 to 1, and whether anybody can see him at all. His antennas feel the move. */
      rise(to, visible = true) {
        const by = clamp(to, 0, 1.2) - up;
        if (by) {
          up += by;
          kip.shake(0, clamp(by * 40, -6, 6));
        }
        shown = visible;
        wake();
      },
      /** Comes up from behind the edge by himself, a touch too far and back. */
      popUp(ms = 420, wait = 140) {
        if (kip.still) return me.rise(1);
        me.rise(0);
        const from = performance.now() + wait;
        const step = (now) => {
          const t = clamp((now - from) / ms, 0, 1) - 1;
          me.rise(1 + 2.4 * t * t * t + 1.4 * t * t); // easeOutBack
          if (t < 0) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
        return undefined;
      },
    };
    return me;
  }

  window.PolyKitSiteKip = { room, puppet };

  // The pages where he just stands there: "not here", and the way to the Store.
  document.querySelectorAll('[data-kip-stand]').forEach((el) => puppet(el, { across: 112, face: el.dataset.kipStand }));
})();
