/* PolyKit website, home page: the trailer's player, the app's own demos, Kip's iris. */
(() => {
  'use strict';
  const root = document.documentElement;
  const site = window.PolyKitSite || { device: 'other', reducedMotion: () => false };
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const pad = (n) => String(n).padStart(2, '0');

  // ---------------------------------------------------------------- the entrance: once, when the fonts are in
  const ready = () => requestAnimationFrame(() => root.classList.add('is-ready'));
  Promise.race([document.fonts?.ready || Promise.resolve(), new Promise((r) => setTimeout(r, 700))]).then(ready);

  // ---------------------------------------------------------------- downloads for this computer
  const OS_NAME = { win: 'Windows', mac: 'macOS', linux: 'Linux' };
  const card = $(`[data-os-card="${site.device}"]`);
  if (card) {
    card.classList.add('is-yours');
    $$('[data-download]').forEach((a) => {
      a.href = card.href;
      a.target = card.target; // the Store opens in a new tab, a file download does not
      a.rel = card.rel;
      const label = $('[data-download-label]', a);
      if (label) label.textContent = 'store' in card.dataset ? 'Get it from Microsoft Store' : `Download for ${OS_NAME[site.device]}`;
    });
    // Your computer's card goes first.
    card.parentElement.prepend(card);
  }

  // ---------------------------------------------------------------- the app's own demos, loaded when needed
  let demosLoading = null;
  const loadDemos = () => demosLoading || (demosLoading = new Promise((resolve, reject) => {
    window.polykit = { platform: 'win32' };
    const s = document.createElement('script');
    s.src = $('[data-demos]').dataset.demos;
    s.onload = () => resolve(window.PolyKitHelpShowcase);
    s.onerror = reject;
    document.head.appendChild(s);
  }));
  const ctx = () => ({ platform: window.polykit?.platform || 'win32', esc: (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) });
  const mountDemo = (id, el) => loadDemos().then((Show) => {
    el.innerHTML = '';
    return Show?.mount(id, el, ctx()) || null;
  }).catch(() => null);

  const near = (el, fn) => {
    if (!('IntersectionObserver' in window)) return fn();
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      fn();
    }, { rootMargin: '400px 0px' });
    io.observe(el);
  };

  $$('[data-demo]').forEach((el) => near(el, () => mountDemo(el.dataset.demo, el)));

  // ---------------------------------------------------------------- the tour: tabs that play the demos
  const tour = $('[data-tour]');
  if (tour) {
    const tabs = $$('[role="tab"]', tour);
    const stageEl = $('[data-tour-stage]', tour);
    const link = $('[data-tour-link]', tour);
    const panel = $('[role="tabpanel"]', tour);
    let ctl = null;
    let current = 0;
    let auto = !reduced();
    let started = 0;
    let visible = false;
    const DWELL = 11000;
    const select = async (i, focus = false) => {
      current = (i + tabs.length) % tabs.length;
      tabs.forEach((t, k) => {
        const on = k === current;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        const bar = $('.tour-progress i', t);
        if (bar) bar.style.width = '0';
      });
      const tab = tabs[current];
      if (focus) tab.focus({ preventScroll: true });
      panel.setAttribute('aria-labelledby', tab.id);
      link.href = `docs/${tab.dataset.doc}.html`;
      link.firstChild.textContent = `Read about ${tab.dataset.name} `;
      started = performance.now();
      // A later pick wins: wait for the demos, then mount only if nothing newer was picked meanwhile.
      const mine = ++picks;
      await loadDemos().catch(() => null);
      if (mine !== picks) return;
      try { ctl?.destroy(); } catch { /* gone */ }
      const made = await mountDemo(tab.dataset.tab, stageEl);
      if (mine !== picks) { try { made?.destroy(); } catch { /* gone */ } return; }
      ctl = made;
    };
    let picks = 0;
    // Pick on press, so a demo that finishes loading mid-click can't move the tab out from under the pointer.
    const pick = (i) => { auto = false; if (current !== i || !picks) select(i); };
    tabs.forEach((t, i) => {
      t.addEventListener('pointerdown', (e) => { if (e.button === 0) pick(i); });
      t.addEventListener('click', () => pick(i));
    });
    tour.addEventListener('keydown', (e) => {
      if (!e.target.matches('[role="tab"]')) return;
      const k = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (k) { e.preventDefault(); auto = false; select(current + k, true); }
      if (e.key === 'Home') { e.preventDefault(); auto = false; select(0, true); }
      if (e.key === 'End') { e.preventDefault(); auto = false; select(tabs.length - 1, true); }
    });
    near(tour, () => { if (!picks) select(0); });
    if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) started = performance.now() - (started ? 0 : 0);
    }, { threshold: .35 }).observe(stageEl);
    let last = performance.now();
    const loop = (t) => {
      const dt = t - last;
      last = t;
      if (!auto || !visible || document.hidden) started += dt;
      if (auto && visible && !document.hidden) {
        const p = clamp((t - started) / DWELL);
        const bar = $('.tour-progress i', tabs[current]);
        if (bar) bar.style.width = `${p * 100}%`;
        if (p >= 1) select(current + 1);
      } else if (!auto) {
        tabs.forEach((x) => { const b = $('.tour-progress i', x); if (b) b.style.width = '0'; });
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------- the statement: letters fly into line on scroll
  const line = $('[data-assemble]');
  if (line) {
    line.setAttribute('aria-label', line.textContent.replace(/\s+/g, ' ').trim());
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const chars = [];
    const split = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            const w = document.createElement('span');
            w.className = 'w';
            w.setAttribute('aria-hidden', 'true');
            [...part].forEach((c) => {
              const s = document.createElement('span');
              s.className = 'ch';
              s.textContent = c;
              s._o = { x: (rnd() - .5) * 220, y: (rnd() - .3) * 160, r: (rnd() - .5) * 70, d: rnd() * .35 };
              chars.push(s);
              w.appendChild(s);
            });
            frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) split(n);
      });
    };
    split(line);
    const still = () => reduced() || window.innerWidth < 768;
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    let raf = 0;
    const paint = () => {
      raf = 0;
      if (still()) { chars.forEach((c) => { c.style.transform = ''; c.style.opacity = ''; }); return; }
      const r = line.getBoundingClientRect();
      const vh = window.innerHeight;
      // 0 when the line enters at the bottom, 1 once its middle is a little below the middle of the screen.
      const p = clamp((vh - r.top) / (vh - (vh * .58 - r.height / 2)));
      chars.forEach((c) => {
        const o = c._o;
        const q = ease(clamp((p - o.d * .6) / (1 - o.d * .6)));
        const k = 1 - q;
        c.style.transform = k < .001 ? '' : `translate3d(${(o.x * k).toFixed(1)}px, ${(o.y * k).toFixed(1)}px, 0) rotate(${(o.r * k).toFixed(1)}deg)`;
        c.style.opacity = String(clamp(.15 + q * 1.2));
      });
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(paint); };
    addEventListener('scroll', ask, { passive: true });
    addEventListener('resize', ask);
    paint();
  }

  // ---------------------------------------------------------------- Kip: an iris opens onto his desk
  const iris = $('[data-iris]');
  if (iris) {
    const sticky = $('.iris-sticky', iris);
    const PROPS = ['--r', '--rpx', '--shut', '--cy', '--ring', '--in', '--peek-fade'];
    let raf = 0;
    let peeker = null; // Kip in the closed iris, and his room behind it, once the app's code is here
    let room = null;
    const paint = () => {
      raf = 0;
      if (reduced()) {
        PROPS.forEach((k) => sticky.style.removeProperty(k));
        room?.show(true);
        return;
      }
      const r = iris.getBoundingClientRect();
      const w = sticky.clientWidth;
      const h = sticky.clientHeight;
      const vh = window.innerHeight;
      const ease = (v) => 1 - Math.pow(1 - clamp(v), 3);
      const wide = window.innerWidth >= 1024;
      let cy = h / 2;
      let p; // how far the iris is through opening: fully open at .62
      let peek;
      let shown; // the words and Kip's desk fading in
      let shut;
      let full;
      if (wide) {
        // The scene is pinned while the iris opens. Kip climbs up as it arrives.
        p = clamp(-r.top / (iris.offsetHeight - h));
        peek = ease((vh - r.top) / (vh * .9));
        shown = clamp((p - .42) / .24);
        shut = .11 * Math.hypot(w, h) / Math.SQRT2;
      } else {
        // Phones: the section is taller than the screen, so the circle sits in the middle of the part on show.
        // Scrolling while pinned: Kip climbs up, stays a good while, then the iris opens.
        const nav = parseFloat(getComputedStyle(sticky).top) || 0;
        const at = (nav - r.top) / (iris.offsetHeight - h); // 0 as it pins, 1 as it lets go
        cy = (vh - nav) / 2;
        peek = ease((at + .25) / .45);
        p = clamp((at - .52) / .26) * .62;
        shown = clamp((at - .6) / .2);
        shut = Math.min(w * .34, 150);
      }
      const open = ease(p / .62);
      // on a phone only the screen's height has to be covered until the iris is fully open
      full = Math.hypot(w / 2, wide || open >= 1 ? Math.max(cy, h - cy) : cy);
      const px = shut + open * (full - shut);
      sticky.style.setProperty('--cy', `${cy.toFixed(1)}px`);
      sticky.style.setProperty('--r', `${px.toFixed(1)}px`);
      sticky.style.setProperty('--rpx', `${px.toFixed(1)}px`);
      sticky.style.setProperty('--ring', String(1 - clamp((open - .75) / .25)));
      sticky.style.setProperty('--shut', `${shut.toFixed(1)}px`);
      sticky.style.setProperty('--in', shown.toFixed(3));
      const fade = 1 - clamp((open - .35) / .3);
      sticky.style.setProperty('--peek-fade', fade.toFixed(3));
      peeker?.rise(peek * (1 - clamp((open - .1) / .5)), fade > 0);
      room?.show(shown > 0);
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(paint); };
    addEventListener('scroll', ask, { passive: true });
    addEventListener('resize', ask);
    paint();
    near(iris, () => loadDemos().then(() => {
      const Kip = window.PolyKitSiteKip;
      room = Kip.room($('[data-iris-room]', iris), { shown: false });
      peeker = Kip.puppet($('[data-iris-peek]', iris), { across: 128, sink: 74, crop: true, face: 'curious', up: 0, bob: true });
      paint();
    }).catch(() => {}));
  }

  // ---------------------------------------------------------------- the hero's lamp follows a mouse, slowly
  const hero = $('[data-hero]');
  const lamp = hero && $('.hero-lamp', hero);
  if (lamp && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    let raf = 0;
    let at = null;
    hero.addEventListener('pointermove', (e) => {
      if (reduced()) return;
      const r = hero.getBoundingClientRect();
      at = [e.clientX - r.left, e.clientY - r.top];
      if (!raf) raf = requestAnimationFrame(() => {
        raf = 0;
        lamp.style.setProperty('--lx', `${at[0].toFixed(0)}px`);
        lamp.style.setProperty('--ly', `${at[1].toFixed(0)}px`);
      });
    }, { passive: true });
  }

  // ---------------------------------------------------------------- Kip on the desktop: the step at the reading line sets the screen
  const desk = $('[data-desk]');
  if (desk) {
    const steps = $$('.desk-step', desk);
    const layers = $$('[data-show]', desk);
    const stage = $('.desk-stage', desk);
    let shown = -1;
    let raf = 0;
    const show = (n) => {
      if (n === shown) return;
      shown = n;
      const step = Math.min(n, steps.length - 1);
      steps.forEach((s, i) => s.classList.toggle('is-on', i === step));
      layers.forEach((l) => l.classList.toggle('is-on', l.dataset.show.split(' ').includes(String(n))));
    };
    const paint = () => {
      raf = 0;
      const vh = window.innerHeight;
      // Side by side, the line is the middle of the screen; stacked, it is a little below the pinned screen.
      const stacked = window.innerWidth < 1024;
      const line = stacked ? Math.min(vh * .8, stage.getBoundingClientRect().bottom + (vh - stage.getBoundingClientRect().bottom) * .45) : vh * .55;
      let n = 0;
      steps.forEach((s, i) => { if (s.getBoundingClientRect().top <= line) n = i; });
      // The last step plays in two beats: the typed task, then Kip's "Task created".
      const last = steps[steps.length - 1].getBoundingClientRect();
      if (n === steps.length - 1 && (line - last.top) / last.height > .5) n = steps.length;
      show(n);
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(paint); };
    addEventListener('scroll', ask, { passive: true });
    addEventListener('resize', ask);
    show(0);
    paint();
  }

  // ---------------------------------------------------------------- the trailer's own player
  const film = $('[data-film]');
  if (film) {
    const video = $('video', film);
    const big = $('[data-film-play]', film);
    const toggle = $('[data-film-toggle]', film);
    const mute = $('[data-film-mute]', film);
    const full = $('[data-film-full]', film);
    const track = $('[data-film-track]', film);
    const fill = $('[data-film-fill]', film);
    const buf = $('[data-film-buf]', film);
    const knob = $('[data-film-knob]', film);
    const tip = $('[data-film-tip]', film);
    const time = $('[data-film-time]', film);
    const fmt = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${pad(s % 60)}`; };
    const qBox = $('[data-film-quality]', film);
    const qBtn = $('[data-film-quality-btn]', film);
    const menu = $('[data-film-menu]', film);
    let dur = 154;
    let idle = 0;
    let scrubbing = false;
    let wasPlaying = false;

    // The film is an HLS stream in several sizes. hls.js picks the size from the connection and the player's size and
    // changes it while playing; Safari without it plays the stream by itself; anything else gets the plain MP4.
    const STREAM = video.dataset.stream;
    const HLS_TYPE = 'application/vnd.apple.mpegurl';
    let heights = video.dataset.heights.split(' ').map(Number);
    let hls = null;
    let native = false;
    let attached = false;
    let choice = 'auto';
    let going = false; // the viewer wants it playing, also while the source is being swapped
    let lib = null;
    const loadLib = () => (lib ||= new Promise((done) => {
      const s = document.createElement('script');
      s.src = 'assets/vendor/hls.light.min.js';
      s.onload = s.onerror = () => done();
      document.head.append(s);
    }));
    // Swaps the source and carries on from the same moment.
    const swap = (src) => {
      const t = video.currentTime;
      video.src = src;
      video.addEventListener('loadedmetadata', () => {
        if (t) video.currentTime = t;
        if (going) video.play().catch(() => {});
      }, { once: true });
    };
    const plainFile = () => {
      hls?.destroy();
      hls = null;
      native = false;
      qBox.hidden = true;
      swap(video.dataset.src);
    };
    const attach = () => {
      if (attached) return;
      attached = true;
      video.preload = 'auto';
      if (window.Hls?.isSupported()) {
        const mbps = navigator.connection?.downlink;
        hls = new window.Hls({ capLevelToPlayerSize: true, maxBufferLength: 20, abrEwmaDefaultEstimate: mbps ? mbps * 1e6 : 3e6 });
        let mended = false;
        hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
          heights = hls.levels.map((l) => l.height).sort((a, b) => b - a);
          if (choice !== 'auto') hls.nextLevel = hls.levels.findIndex((l) => l.height === choice);
          drawMenu();
        });
        // hls.js plays what it has loaded before a better size shows. When the connection turns out much better, load the
        // rest of it again in the better size.
        let climbed = 0;
        hls.on(window.Hls.Events.FRAG_BUFFERED, () => {
          if (choice !== 'auto' || video.paused || hls.currentLevel < 0 || hls.nextAutoLevel <= hls.currentLevel) return;
          const b = video.buffered;
          if (!b.length || b.end(b.length - 1) - video.currentTime < 6 || performance.now() - climbed < 8000) return;
          climbed = performance.now();
          hls.nextLevel = -1;
        });
        hls.on(window.Hls.Events.ERROR, (_, d) => {
          if (!d.fatal) return;
          // The connection dropped part way: keep the place and try again. Anything else: mend it once, then the MP4.
          if (d.type === window.Hls.ErrorTypes.NETWORK_ERROR && hls.levels?.length) setTimeout(() => hls?.startLoad(), 3000);
          else if (d.type === window.Hls.ErrorTypes.MEDIA_ERROR && !mended) { mended = true; hls.recoverMediaError(); }
          else plainFile();
        });
        hls.loadSource(`${STREAM}master.m3u8`);
        hls.attachMedia(video);
      } else if (video.canPlayType(HLS_TYPE)) {
        native = true;
        video.src = `${STREAM}master.m3u8`;
        video.addEventListener('error', () => { if (native) plainFile(); });
      } else plainFile();
    };
    const start = () => {
      going = true;
      attach();
      const p = video.play();
      if (p?.catch) p.catch(() => {});
    };
    const play = () => {
      film.classList.add('has-started');
      if (attached || window.Hls) return start();
      film.classList.add('is-waiting');
      loadLib().then(start);
    };
    // hls.js is fetched when the film is near the screen, or a pointer nears "Watch the trailer", so a click plays at once.
    if ('IntersectionObserver' in window) {
      const near = new IntersectionObserver(([e]) => { if (e.isIntersecting) { near.disconnect(); loadLib(); } }, { rootMargin: '700px' });
      near.observe(film);
    }
    $$('[data-watch]').forEach((a) => ['pointerenter', 'pointerdown', 'focus'].forEach((n) => a.addEventListener(n, loadLib, { once: true })));
    const pause = () => video.pause();
    const togglePlay = () => (video.paused || video.ended ? play() : pause());
    // The bar shows on a tap or a mouse move and hides again soon, so it never sits on Kip's captions for long.
    const showUi = (ms = 2400) => {
      if (typeof ms !== 'number') ms = 2400;
      film.classList.add('show-ui');
      film.classList.remove('is-idle');
      clearTimeout(idle);
      idle = setTimeout(() => {
        if (!video.paused && !scrubbing && menu.hidden && !film.querySelector(':focus-visible')) {
          film.classList.remove('show-ui');
          film.classList.add('is-idle');
        }
      }, ms);
    };
    const draw = () => {
      const t = scrubbing ? Number(track.getAttribute('aria-valuenow')) : video.currentTime;
      const p = dur ? clamp(t / dur) : 0;
      fill.style.width = `${p * 100}%`;
      knob.style.left = `${p * 100}%`;
      time.firstElementChild.textContent = fmt(t);
      time.lastElementChild.textContent = ` / ${fmt(dur)}`;
      track.setAttribute('aria-valuenow', String(Math.floor(t)));
      track.setAttribute('aria-valuetext', `${fmt(t)} of ${fmt(dur)}`);
    };

    // Starting the film: the big button, or "Watch the trailer" up top.
    big.addEventListener('click', (e) => { e.stopPropagation(); play(); if (e.detail === 0) toggle.focus({ preventScroll: true }); });
    $$('[data-watch]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault();
      film.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'center' });
      play();
    }));
    film.addEventListener('click', (e) => {
      if (e.target.closest('[data-film-bar], [data-film-play]')) return;
      if (!film.classList.contains('has-started')) { play(); return; }
      if (!menu.hidden) { openMenu(false); return; }
      if (e.pointerType === 'touch' || matchMedia('(hover: none)').matches) {
        // On a phone the first tap brings the bar back; a tap while it shows pauses.
        if (!film.classList.contains('show-ui')) { showUi(1800); return; }
      }
      togglePlay();
      showUi();
    });
    film.addEventListener('dblclick', (e) => { if (!e.target.closest('[data-film-bar]')) goFull(); });
    toggle.addEventListener('click', () => { togglePlay(); showUi(); });

    video.addEventListener('play', () => { going = true; film.classList.add('is-playing'); toggle.setAttribute('aria-label', 'Pause'); film.classList.remove('show-ui'); clearTimeout(idle); });
    video.addEventListener('pause', () => { going = false; film.classList.remove('is-playing'); toggle.setAttribute('aria-label', 'Play'); film.classList.add('show-ui'); film.classList.remove('is-idle'); });
    video.addEventListener('ended', () => { film.classList.remove('has-started'); video.currentTime = 0; draw(); big.focus({ preventScroll: true }); });
    ['waiting', 'seeking'].forEach((n) => video.addEventListener(n, () => film.classList.add('is-waiting')));
    ['playing', 'seeked', 'canplay', 'pause'].forEach((n) => video.addEventListener(n, () => film.classList.remove('is-waiting')));
    video.addEventListener('durationchange', () => { if (isFinite(video.duration)) { dur = video.duration; track.setAttribute('aria-valuemax', String(Math.floor(dur))); } draw(); });
    video.addEventListener('timeupdate', draw);
    video.addEventListener('progress', () => {
      try {
        const b = video.buffered;
        if (b.length) buf.style.width = `${clamp(b.end(b.length - 1) / dur) * 100}%`;
      } catch { /* not ready */ }
    });
    film.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') showUi(); });
    film.addEventListener('focusin', () => { if (film.querySelector(':focus-visible')) showUi(); });

    // Sound.
    const setMuted = (m) => {
      video.muted = m;
      film.classList.toggle('is-muted', m);
      mute.setAttribute('aria-label', m ? 'Unmute' : 'Mute');
    };
    mute.addEventListener('click', () => { setMuted(!video.muted); showUi(); });

    // Quality: Auto follows the connection, or one size stays until another is chosen.
    const drawMenu = () => {
      const now = heights.find((h) => h === video.videoHeight);
      const had = menu.contains(document.activeElement) ? document.activeElement.dataset.q : null;
      menu.replaceChildren(...['auto', ...heights].map((q) => {
        const b = document.createElement('button');
        const on = q === choice;
        b.type = 'button';
        b.dataset.q = q;
        b.tabIndex = -1;
        b.setAttribute('role', 'menuitemradio');
        b.setAttribute('aria-checked', String(on));
        b.append(q === 'auto' ? 'Auto' : `${q}p`);
        if (q === 'auto' && on && now) {
          const s = document.createElement('small');
          s.textContent = `${now}p`;
          b.append(' ', s);
        }
        return b;
      }));
      if (had) menu.querySelector(`[data-q="${had}"]`)?.focus();
      qBtn.setAttribute('aria-label', `Quality: ${choice === 'auto' ? 'Auto' : `${choice}p`}`);
    };
    const openMenu = (open, keys = false) => {
      menu.hidden = !open;
      qBtn.setAttribute('aria-expanded', String(open));
      if (open) { drawMenu(); if (keys) menu.querySelector('[aria-checked="true"]').focus(); }
      showUi();
    };
    const setQuality = (q) => {
      if (q === choice) return;
      choice = q;
      if (hls) {
        const level = q === 'auto' ? -1 : hls.levels.findIndex((l) => l.height === q);
        if (video.paused) hls.currentLevel = level; else hls.nextLevel = level;
      } else if (native) swap(`${STREAM}${q === 'auto' ? 'master' : q}.m3u8`);
      drawMenu();
    };
    qBtn.addEventListener('click', (e) => openMenu(menu.hidden, e.detail === 0));
    menu.addEventListener('click', (e) => {
      e.stopPropagation(); // the list is drawn again below, so the picture would take this for a tap on itself
      const b = e.target.closest('[data-q]');
      if (!b) return;
      setQuality(b.dataset.q === 'auto' ? 'auto' : Number(b.dataset.q));
      openMenu(false);
      if (e.detail === 0) qBtn.focus();
    });
    menu.addEventListener('keydown', (e) => {
      const all = [...menu.children];
      const i = all.indexOf(document.activeElement);
      const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: all.length - 1 }[e.key];
      if (to !== undefined) { e.preventDefault(); e.stopPropagation(); all[(to + all.length) % all.length].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); openMenu(false); qBtn.focus(); }
      else if (e.key === 'Tab') openMenu(false);
    });
    document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !qBox.contains(e.target) && !film.contains(e.target)) openMenu(false); });
    video.addEventListener('resize', drawMenu);
    drawMenu();

    // Full screen: the whole player, with its own controls; iPhone only lets the video itself go full screen.
    // Chrome on Android lays its own "Drag from top…" notice over a page in full screen, and on some phones it never goes
    // away. A page cannot hide it, so there the player fills the window instead, sideways when the phone is upright; the
    // Back button closes it.
    const ANDROID = /Android/i.test(navigator.userAgent);
    const upright = matchMedia('(orientation: portrait)');
    const filled = () => film.classList.contains('is-filled');
    const setFilled = (on) => {
      film.classList.toggle('is-filled', on);
      document.documentElement.classList.toggle('film-open', on);
      onFs();
    };
    const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
    const goFull = () => {
      if (filled()) return history.back();
      if (fsEl()) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      if (ANDROID) { history.pushState({ film: true }, ''); return setFilled(true); }
      if (film.requestFullscreen) return film.requestFullscreen().catch(() => {});
      if (film.webkitRequestFullscreen) return film.webkitRequestFullscreen();
      if (!attached) play();
      video.webkitEnterFullscreen?.();
    };
    addEventListener('popstate', () => { if (filled()) setFilled(false); });
    full.addEventListener('click', () => { goFull(); showUi(); });
    const onFs = () => full.setAttribute('aria-label', filled() || fsEl() === film ? 'Exit full screen' : 'Full screen');
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);

    // The scrubber: drag, click, or the arrow keys.
    const along = (e) => {
      const r = track.getBoundingClientRect();
      return filled() && upright.matches ? clamp((e.clientY - r.top) / r.height) : clamp((e.clientX - r.left) / r.width);
    };
    const showTip = (e) => {
      tip.textContent = fmt(along(e) * dur);
      tip.style.left = `${along(e) * 100}%`;
    };
    track.addEventListener('pointerdown', (e) => {
      showTip(e);
      scrubbing = true;
      wasPlaying = !video.paused;
      film.classList.add('is-scrubbing');
      track.setPointerCapture(e.pointerId);
      const t = along(e) * dur;
      track.setAttribute('aria-valuenow', String(t));
      video.currentTime = t;
      draw();
    });
    track.addEventListener('pointermove', (e) => {
      showTip(e);
      if (!scrubbing) return;
      const t = along(e) * dur;
      track.setAttribute('aria-valuenow', String(t));
      video.currentTime = t;
      draw();
    });
    const endScrub = () => {
      if (!scrubbing) return;
      scrubbing = false;
      film.classList.remove('is-scrubbing');
      if (wasPlaying) play();
      showUi();
    };
    track.addEventListener('pointerup', endScrub);
    track.addEventListener('pointercancel', endScrub);
    const seekBy = (s) => {
      if (!attached) { play(); return; }
      film.classList.add('has-started');
      video.currentTime = clamp(video.currentTime + s, 0, dur);
      draw();
      showUi();
    };
    track.addEventListener('keydown', (e) => {
      const steps = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5, PageUp: dur / 10, PageDown: -dur / 10 };
      if (e.key in steps) { e.preventDefault(); e.stopPropagation(); seekBy(steps[e.key]); }
      if (e.key === 'Home') { e.preventDefault(); e.stopPropagation(); seekBy(-dur); }
      if (e.key === 'End') { e.preventDefault(); e.stopPropagation(); seekBy(dur); }
    });

    // Keys anywhere in the player, like most video players: Space or K, the arrows, M, F.
    film.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const onButton = e.target.closest('button');
      const k = e.key.toLowerCase();
      if ((k === ' ' && !onButton) || k === 'k') { e.preventDefault(); if (!film.classList.contains('has-started')) play(); else togglePlay(); showUi(); }
      else if (k === 'arrowright' && !e.target.closest('[role="slider"]')) { e.preventDefault(); seekBy(5); }
      else if (k === 'arrowleft' && !e.target.closest('[role="slider"]')) { e.preventDefault(); seekBy(-5); }
      else if (k === 'm') { setMuted(!video.muted); showUi(); }
      else if (k === 'f' || (k === 'escape' && filled())) goFull();
    });

    // Scrolled away while playing: it pauses, so the sound does not follow you down the page.
    if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => {
      if (!e.isIntersecting && !video.paused && fsEl() !== film && !filled()) pause();
    }, { threshold: .15 }).observe(film);
    draw();
  }

})();
