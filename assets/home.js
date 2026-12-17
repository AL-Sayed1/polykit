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
      const label = $('[data-download-label]', a);
      if (label) label.textContent = `Download for ${OS_NAME[site.device]}`;
    });
    // Your computer's card goes first.
    card.parentElement.prepend(card);
  }

  // ---------------------------------------------------------------- the app's own demos, loaded when needed
  let demosLoading = null;
  const loadDemos = () => demosLoading || (demosLoading = new Promise((resolve, reject) => {
    window.polykit = { platform: 'win32' };
    const s = document.createElement('script');
    s.src = 'assets/app/demos.js';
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
    let raf = 0;
    const paint = () => {
      raf = 0;
      if (reduced() || window.innerWidth < 1024) {
        sticky.style.removeProperty('--r');
        sticky.style.removeProperty('--in');
        return;
      }
      const r = iris.getBoundingClientRect();
      const span = iris.offsetHeight - sticky.offsetHeight;
      const p = clamp(-r.top / span);
      const open = 1 - Math.pow(1 - clamp(p / .62), 3);
      const pct = 11 + open * 64;
      const w = sticky.clientWidth;
      const h = sticky.clientHeight;
      const px = (pct / 100) * Math.hypot(w, h) / Math.SQRT2;
      sticky.style.setProperty('--r', `${pct.toFixed(2)}%`);
      sticky.style.setProperty('--rpx', `${px.toFixed(1)}px`);
      sticky.style.setProperty('--ring', String(1 - clamp((open - .75) / .25)));
      sticky.style.setProperty('--in', clamp((p - .42) / .24).toFixed(3));
    };
    const ask = () => { if (!raf) raf = requestAnimationFrame(paint); };
    addEventListener('scroll', ask, { passive: true });
    addEventListener('resize', ask);
    paint();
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
    let dur = 197;
    let idle = 0;
    let scrubbing = false;
    let wasPlaying = false;

    const ensureSrc = () => {
      if (video.src) return;
      video.src = video.dataset.src;
      video.preload = 'auto';
    };
    const play = () => {
      ensureSrc();
      film.classList.add('has-started');
      const p = video.play();
      if (p?.catch) p.catch(() => {});
    };
    const pause = () => video.pause();
    const togglePlay = () => (video.paused || video.ended ? play() : pause());
    // The bar shows on a tap or a mouse move and hides again soon, so it never sits on Kip's captions for long.
    const showUi = (ms = 2400) => {
      if (typeof ms !== 'number') ms = 2400;
      film.classList.add('show-ui');
      film.classList.remove('is-idle');
      clearTimeout(idle);
      idle = setTimeout(() => {
        if (!video.paused && !scrubbing && !film.querySelector(':focus-visible')) {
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
      time.textContent = `${fmt(t)} / ${fmt(dur)}`;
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
      if (e.pointerType === 'touch' || matchMedia('(hover: none)').matches) {
        // On a phone the first tap brings the bar back; a tap while it shows pauses.
        if (!film.classList.contains('show-ui')) { showUi(1800); return; }
      }
      togglePlay();
      showUi();
    });
    film.addEventListener('dblclick', (e) => { if (!e.target.closest('[data-film-bar]')) goFull(); });
    toggle.addEventListener('click', () => { togglePlay(); showUi(); });

    video.addEventListener('play', () => { film.classList.add('is-playing'); toggle.setAttribute('aria-label', 'Pause'); film.classList.remove('show-ui'); clearTimeout(idle); });
    video.addEventListener('pause', () => { film.classList.remove('is-playing'); toggle.setAttribute('aria-label', 'Play'); film.classList.add('show-ui'); film.classList.remove('is-idle'); });
    video.addEventListener('ended', () => { film.classList.remove('has-started'); video.currentTime = 0; draw(); big.focus({ preventScroll: true }); });
    video.addEventListener('loadedmetadata', () => { if (isFinite(video.duration)) { dur = video.duration; track.setAttribute('aria-valuemax', String(Math.floor(dur))); } draw(); });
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

    // Full screen: the whole player, with its own controls; iPhone only lets the video itself go full screen.
    // On a phone, turn to landscape while full screen; browsers that refuse simply stay as they are.
    const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
    const turn = () => {
      if (!window.matchMedia('(pointer: coarse)').matches) return;
      try { screen.orientation?.lock?.('landscape')?.catch?.(() => {}); } catch { /* not allowed */ }
    };
    const goFull = () => {
      if (fsEl()) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      if (film.requestFullscreen) return film.requestFullscreen({ navigationUI: 'hide' }).then(turn).catch(() => { ensureSrc(); video.webkitEnterFullscreen?.(); });
      if (film.webkitRequestFullscreen) { film.webkitRequestFullscreen(); return turn(); }
      ensureSrc();
      if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    };
    full.addEventListener('click', () => { goFull(); showUi(); });
    const onFs = () => {
      const on = fsEl() === film;
      full.setAttribute('aria-label', on ? 'Exit full screen' : 'Full screen');
      if (!on) { try { screen.orientation?.unlock?.(); } catch { /* fine */ } }
    };
    document.addEventListener('fullscreenchange', onFs);
    document.addEventListener('webkitfullscreenchange', onFs);

    // The scrubber: drag, click, or the arrow keys.
    const at = (x) => {
      const r = track.getBoundingClientRect();
      return clamp((x - r.left) / r.width) * dur;
    };
    track.addEventListener('pointerdown', (e) => {
      ensureSrc();
      scrubbing = true;
      wasPlaying = !video.paused;
      film.classList.add('is-scrubbing');
      track.setPointerCapture(e.pointerId);
      const t = at(e.clientX);
      track.setAttribute('aria-valuenow', String(t));
      video.currentTime = t;
      draw();
    });
    track.addEventListener('pointermove', (e) => {
      const r = track.getBoundingClientRect();
      const t = at(e.clientX);
      tip.textContent = fmt(t);
      tip.style.left = `${clamp((e.clientX - r.left) / r.width) * 100}%`;
      if (!scrubbing) return;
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
      ensureSrc();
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
      else if (k === 'f') goFull();
    });

    // Scrolled away while playing: it pauses, so the sound does not follow you down the page.
    if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => {
      if (!e.isIntersecting && !video.paused && fsEl() !== film) pause();
    }, { threshold: .15 }).observe(film);
    draw();
  }

  // ---------------------------------------------------------------- make it your own: pick a theme, see the app change
  const make = $('[data-make]');
  if (make) {
    const frame = $('.make-frame', make);
    const shots = $$('.make-shot', make);
    const packs = $$('.make-pack', make);
    const crt = $('[data-crt]', make);
    const last = {};
    const pick = (id) => {
      const shot = shots.find((s) => s.dataset.shot === id);
      if (!shot) return;
      const show = () => {
        for (const s of shots) s.classList.toggle('is-on', s === shot);
        frame.dataset.shotOn = id;
      };
      // A picture not yet loaded waits for its bytes, so the swap never flashes an empty frame.
      if (shot.complete && shot.naturalWidth) show();
      else { shot.loading = 'eager'; shot.addEventListener('load', show, { once: true }); }
      for (const pack of packs) {
        const mine = $$('[data-pick]', pack).some((b) => b.dataset.pick === id);
        pack.classList.toggle('is-on', mine);
        if (mine) last[pack.dataset.pack] = id;
        for (const b of $$('[data-pick]', pack)) b.setAttribute('aria-pressed', String(mine && (b.classList.contains('make-pack-btn') || b.dataset.pick === id)));
      }
    };
    make.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pick]');
      if (b) {
        const pack = b.closest('.make-pack');
        pick(b.classList.contains('make-pack-btn') ? (last[pack.dataset.pack] || b.dataset.pick) : b.dataset.pick);
        return;
      }
      if (e.target.closest('[data-crt]')) {
        const on = crt.getAttribute('aria-checked') !== 'true';
        crt.setAttribute('aria-checked', String(on));
        frame.toggleAttribute('data-crt-on', on);
      }
    });
    packs[0]?.classList.add('is-on');
    // The other captures load once the section is near, so a first click swaps at once.
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(([e]) => {
        if (!e.isIntersecting) return;
        for (const s of shots) s.loading = 'eager';
        io.disconnect();
      }, { rootMargin: '600px 0px' });
      io.observe(make);
    }
  }
})();
