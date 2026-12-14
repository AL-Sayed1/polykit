// Live demos for the docs: a small player that runs a demo's timeline with requestAnimationFrame, loops it, pauses
// it while it is off screen, and honours reduced motion (a still frame until you press play). Demos are drawn from
// the app's own parts and assets, never from video files.
//
// A demo registers a factory: PolyKitHelpShowcase.define(id, (host, ctx) => ({ duration, frame(t, dt), reset(),
// poster, destroy() })). `host` is a fixed-size stage (WIDTH x HEIGHT design pixels) that the player scales to fit.
// At the end of a loop the player holds the last frame, then fades the stage out and back in on frame 0, so a demo that
// ends somewhere other than where it began never jumps. A demo whose last frame already matches its first can return
// `seamless: true` to skip the fade.
(function attachPolyKitHelpShowcase(pkRoot) {
  'use strict';
  const Icons = pkRoot.PolyKitHelpIcons;
  const factories = Object.create(null);
  const controllers = new WeakMap();
  const WIDTH = 720;
  const HEIGHT = 450;
  const LOOP_GAP_MS = 900;

  function define(id, factory) {
    factories[id] = factory;
  }
  const has = (id) => Boolean(factories[id]);
  const ids = () => Object.keys(factories);

  // ---------------------------------------------------------------- motion helpers (pure)
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const span = (t, from, to) => clamp01((t - from) / (to - from));
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeIn = (t) => t * t * t;
  /** A damped spring from 0 to 1 over `t` ms (overshoots a little, like the app's spring curves). */
  const spring = (t, { stiffness = 180, damping = 14 } = {}) => {
    if (t <= 0) return 0;
    const s = t / 1000;
    const w = Math.sqrt(stiffness);
    const z = damping / (2 * w);
    if (z >= 1) return 1 - Math.exp(-w * s) * (1 + w * s);
    const wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * s) * (Math.cos(wd * s) + (z * w / wd) * Math.sin(wd * s));
  };
  const quad = (a, c, b, t) => ({
    x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
    y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y,
  });
  const mixP = (a, b, t) => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
  const motion = { clamp01, lerp, span, easeInOut, easeOut, easeIn, spring, quad, mixP };

  const reduceMotion = () => Boolean(pkRoot.matchMedia && pkRoot.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /**
   * Mounts demo `id` into `figure` (an empty element). Returns { play, pause, replay, destroy } or null when the demo
   * is not loaded.
   */
  function mount(id, figure, ctx = {}) {
    const factory = factories[id];
    if (!factory || !figure) return null;
    const doc = figure.ownerDocument;

    figure.classList.add('pk-show');
    figure.innerHTML = `
      <div class="pk-show-viewport"><div class="pk-show-stage" aria-hidden="true"></div></div>
      <div class="pk-show-controls">
        <button type="button" class="pk-show-btn" data-show="toggle" aria-label="Pause the demo">${Icons ? Icons.svg('pause', 15) : ''}</button>
        <button type="button" class="pk-show-btn" data-show="replay" aria-label="Play the demo from the start">${Icons ? Icons.svg('replay', 15) : ''}</button>
      </div>`;
    const viewport = figure.querySelector('.pk-show-viewport');
    const stage = figure.querySelector('.pk-show-stage');
    const toggle = figure.querySelector('[data-show="toggle"]');
    stage.style.width = `${WIDTH}px`;
    stage.style.height = `${HEIGHT}px`;

    const demo = factory(stage, { ...ctx, motion, WIDTH, HEIGHT });
    let t = 0;
    let last = 0;
    let raf = 0;
    let playing = false;
    let visible = true;
    let wantPlay = !reduceMotion();
    let gapUntil = 0;

    function fit() {
      const w = viewport.clientWidth || WIDTH;
      stage.style.transform = `scale(${(w / WIDTH).toFixed(4)})`;
      viewport.style.height = `${Math.round((w / WIDTH) * HEIGHT)}px`;
    }

    function setToggle() {
      figure.classList.toggle('is-paused', !wantPlay);
      if (!toggle) return;
      toggle.setAttribute('aria-label', wantPlay ? 'Pause the demo' : 'Play the demo');
      if (Icons) toggle.innerHTML = Icons.svg(wantPlay ? 'pause' : 'play', 15);
    }

    function tick(now) {
      raf = 0;
      if (!playing) return;
      const dt = last ? Math.min(64, now - last) : 16;
      last = now;
      if (gapUntil) {
        if (now >= gapUntil) {
          gapUntil = 0;
          t = 0;
          demo.reset?.();
          figure.classList.remove('is-looping');
        }
      } else {
        t += dt;
        if (t >= demo.duration) {
          t = demo.duration;
          gapUntil = now + LOOP_GAP_MS;
          if (!demo.seamless) figure.classList.add('is-looping');
        }
        demo.frame(t, dt);
      }
      raf = pkRoot.requestAnimationFrame(tick);
    }

    function run() {
      const should = wantPlay && visible && !doc.hidden;
      if (should && !playing) {
        playing = true;
        last = 0;
        raf = pkRoot.requestAnimationFrame(tick);
      } else if (!should && playing) {
        playing = false;
        if (raf) pkRoot.cancelAnimationFrame(raf);
        raf = 0;
      }
    }

    function still() {
      // Reduced motion or paused before the first frame: show the demo's poster moment.
      demo.reset?.();
      t = demo.poster ?? Math.round(demo.duration / 2);
      demo.frame(t, 0, { still: true });
    }

    // Paused or replayed in the pause between loops: show a frame, never the faded-out stage.
    function leaveGap() {
      gapUntil = 0;
      figure.classList.remove('is-looping');
    }

    toggle?.addEventListener('click', () => {
      wantPlay = !wantPlay;
      if (!wantPlay) leaveGap();
      setToggle();
      run();
    });
    figure.querySelector('[data-show="replay"]')?.addEventListener('click', () => {
      t = 0;
      leaveGap();
      demo.reset?.();
      demo.frame(0, 0);
      wantPlay = true;
      setToggle();
      run();
    });

    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    ro?.observe(viewport);
    const io = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
        visible = entries.some((e) => e.isIntersecting);
        run();
      }, { threshold: 0.15 })
      : null;
    io?.observe(figure);
    const onVis = () => run();
    doc.addEventListener('visibilitychange', onVis);

    fit();
    demo.reset?.();
    if (wantPlay) demo.frame(0, 0);
    else still();
    setToggle();
    run();

    const controller = {
      play() { wantPlay = true; setToggle(); run(); },
      pause() { wantPlay = false; leaveGap(); setToggle(); run(); },
      replay() { figure.querySelector('[data-show="replay"]')?.click(); },
      seek(ms) { t = Math.max(0, Math.min(demo.duration, ms)); leaveGap(); demo.reset?.(); demo.frame(t, 0, { still: true }); },
      destroy() {
        playing = false;
        if (raf) pkRoot.cancelAnimationFrame(raf);
        ro?.disconnect();
        io?.disconnect();
        doc.removeEventListener('visibilitychange', onVis);
        demo.destroy?.();
        controllers.delete(figure);
        figure.innerHTML = '';
      },
    };
    controllers.set(figure, controller);
    return controller;
  }

  /** The player mounted on `figure`, if any (tests and the docs page use it to seek or pause). */
  const controllerFor = (figure) => controllers.get(figure) || null;

  const api = { define, has, ids, mount, controllerFor, motion, WIDTH, HEIGHT };
  pkRoot.PolyKitHelpShowcase = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
