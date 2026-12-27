// What Kip can show on his glass (54 x 40). A channel has a name and may have: draw(g, colours, kip), step(dt, kip),
// peek (a sliver version for when he is tucked), glow (the light it throws), enter, and press/drag/up/hover/leave for
// a pointer on the glass. press returns what the press means ('focus', 'review', 'page', ...) for the host to act on.
(function (root) {
  'use strict';
  const { G, canvas, clamp, mix, rnd, pickOne, textWidth } = root.PolyKitKipPixel || require('./pixel.js');

  const W = 54;
  const H = 40;
  const GREEN = '#7cf2b8';
  const two = (n) => String(Math.floor(n)).padStart(2, '0');

  /** As much of `text` as fits in `width` pixels. */
  function fit(text, width) {
    let s = String(text || '').toUpperCase();
    while (s && textWidth(s) > width) s = s.slice(0, -1);
    return s.trim();
  }

  const SLIDE = { px: 22, wait: 1300 }; // pixels a second, and the stop at each end
  /** How long a text takes to be read whole in `width` pixels: 0 when it fits. */
  const slideMs = (text, width) => {
    const over = textWidth(text) - width;
    return over > 0 ? (over / SLIDE.px) * 1000 + SLIDE.wait * 2 : 0;
  };

  /** Text that slides along when it is wider than its place, so none of it is lost. ms: since it came on. */
  function slide(g, text, x, y, width, colour, ms, still) {
    const all = slideMs(text, width);
    if (!all || still) return g.text(x, y, fit(text, width), colour);
    const gone = clamp((ms % (all + 400)) - SLIDE.wait, 0, all - SLIDE.wait * 2);
    g.x.save();
    g.x.beginPath();
    g.x.rect(x, y, width, 5);
    g.x.clip();
    g.text(x - Math.round((gone / 1000) * SLIDE.px), y, String(text).toUpperCase(), colour);
    g.x.restore();
    return undefined;
  }

  const FLAMES = ['..x..\n..x..\n.xrx.\n.xrx.\nxrsrx\n.xsx.', '...x.\n..xx.\n.xrx.\nxxrx.\nxrsrx\n.xsx.', '.x...\n.xx..\n.xrx.\n.xrxx\nxrsrx\n.xsx.'];
  const flame = (g, x, y, t) => g.grid(x - 2, y - 6, FLAMES[Math.floor(t / 110) % 3]);

  const BIG_TICK = '............GG\n...........GG.\n..........GG..\nGG.......GG...\n.GG.....GG....\n..GG...GG.....\n...GG.GG......\n....GGG.......\n.....G........';

  // ---- timer: a candle that burns down while you focus, a cup that empties on a break --------------------------------
  function candle(g, left, t) {
    const h = Math.max(2, Math.round(left * 21));
    g.rect(3, 33, 12, 2, 'q');
    g.rect(5, 33 - h, 8, h, 'W');
    g.rect(11, 33 - h, 2, h, 'S');
    g.rect(5, 33 - h, 8, 1, 'Y');
    g.vline(4, 33 - Math.min(h, 7), Math.min(5, h), 'W');
    g.px(9, 32 - h, 'k');
    flame(g, 9, 32 - h, t);
    g.alpha(0.12, () => g.circ(9, 28 - h, 8, 's'));
  }

  function cup(g, left, dim, t) {
    const gone = Math.round((1 - left) * 9);
    g.rr(3, 18, 11, 13, 2, 'W');
    g.rect(4, 20 + gone, 9, 9 - gone, 'b');
    g.rect(14, 21, 3, 1, 'W');
    g.rect(16, 22, 1, 4, 'W');
    g.rect(14, 26, 3, 1, 'W');
    for (let j = 0; j < 8; j += 1) if ((j + Math.floor(t / 200)) % 5) g.px(8 + Math.sin(j * 0.8 - t / 300) * 1.5, 16 - j, dim);
  }

  function hourglass(g, left, t) {
    g.rect(3, 13, 13, 2, 'q');
    g.rect(3, 33, 13, 2, 'q');
    for (let j = 0; j < 18; j += 1) {
      const half = Math.max(0, Math.round(Math.abs(8.5 - j) * 0.6));
      g.rect(9 - half - 1, 15 + j, half * 2 + 3, 1, 'X');
      const sand = j < 9 ? j / 9 > 1 - left : (17 - j) / 9 < 1 - left;
      g.rect(9 - half, 15 + j, half * 2 + 1, 1, sand ? 'r' : 'u');
    }
    if (left > 0) for (let j = 0; j < 7; j += 1) if ((j + Math.floor(t / 90)) % 2) g.px(9, 24 + j, 's');
  }

  const timerColour = (timer, c) => (timer.phase === 'break' ? GREEN : c[0]);
  const TIMER_WORD = { focus: 'FOCUS', break: 'BREAK', countdown: 'TIMER' };

  const timer = {
    name: 'TIMER',
    label: 'Timer',
    glow: (k) => (k.ctx.timer?.phase === 'break' ? GREEN : '#ffb04a'),
    press: (x, y, k) => (k.ctx.timer ? 'timer' : 'focus'),
    draw(g, c, k) {
      const { timer: on, focusMin = 25 } = k.ctx;
      if (!on) {
        g.text(27, 9, 'NO TIMER', c[2], 'c');
        g.text(27, 18, 'PRESS FOR', c[0], 'c');
        g.text(27, 26, `${focusMin} MINUTES`, c[1], 'c');
        return;
      }
      const left = clamp(on.left / on.total, 0, 1);
      const ink = timerColour(on, c);
      if (on.phase === 'break') cup(g, left, c[2], k.t);
      else if (on.phase === 'countdown') hourglass(g, left, k.t);
      else candle(g, left, k.t);
      const minutes = Math.floor(on.left / 60);
      const m = two(Math.min(99, minutes));
      g.seg(19, 9, m[0], ink);
      g.seg(28, 9, m[1], ink);
      if (on.paused || k.t % 1000 < 600) {
        g.rect(37, 12, 1, 2, ink);
        g.rect(37, 17, 1, 2, ink);
      }
      g.text(40, 16, two(on.left % 60), ink);
      g.text(20, 26, on.paused ? 'PAUSED' : TIMER_WORD[on.phase], c[2]);
      if (on.phase !== 'countdown') for (let i = 0; i < 4; i += 1) g.rect(20 + i * 7, 33, 5, 2, i < on.round ? ink : c[4]);
    },
    peek(g, region, c, k) {
      const on = k.ctx.timer;
      if (!on) return k.drawFace(region);
      const x = region.x + 4;
      const ink = timerColour(on, c);
      const [m, s] = [two(Math.min(99, on.left / 60)), two(on.left % 60)];
      g.seg(x, 5, m[0], ink);
      g.seg(x + 10, 5, m[1], ink);
      g.seg(x, 20, s[0], c[2]);
      g.seg(x + 10, 20, s[1], c[2]);
      g.rect(x, 35, 18, 2, c[4]);
      g.rect(x, 35, Math.round((18 * on.left) / on.total), 2, ink);
      return undefined;
    },
  };

  // ---- next: the class, exam or task that comes first, one page each ---------------------------------------------------
  const PAGE_MS = 6000;
  const PAGE_LOOK = { class: ['NEXT', 'z', 'X'], exam: ['EXAM', 'b', 'f'], task: ['DUE', 'q', 'Y'] };

  const next = {
    name: 'NEXT',
    label: 'Next up',
    glow: () => '#58b2ba',
    at: 0,
    turnAt: 0,
    since: 0,
    enter(k) { this.show(k, 0); },
    step(dt, k) {
      if (k.t > this.turnAt) this.turn(k);
    },
    turn(k) { this.show(k, this.at + 1); },
    show(k, at) {
      this.at = at;
      this.since = k.t;
      const page = this.page(k);
      this.turnAt = k.t + Math.max(PAGE_MS, page ? slideMs(page.title, this.room(page)) : 0);
    },
    /** What the detail (a room number) leaves for the title. */
    room({ detail }) {
      const short = fit(detail, 18);
      return short ? 44 - textWidth(short) : 46;
    },
    page(k) {
      const pages = k.ctx.pages || [];
      return pages.length ? pages[this.at % pages.length] : null;
    },
    press(x, y, k) {
      if ((k.ctx.pages || []).length > 1) this.turn(k);
      return 'page';
    },
    // page: { kind, when, title, detail, line, near: 0 to 1 }
    draw(g, c, k) {
      const page = this.page(k);
      if (!page) {
        g.text(27, 9, 'NOTHING', c[0], 'c');
        g.text(27, 17, 'COMING UP', c[0], 'c');
        g.grid(22, 27, '..rrrrrr..\n.rkkrkkkr.\nr.kk..kk.r\n..........\n..r....r..\n...rrrr...', { r: c[1], k: c[2] });
        return;
      }
      const [word, bar, ink] = PAGE_LOOK[page.kind];
      g.rect(0, 0, W, 11, bar);
      g.text(4, 3, word, ink);
      g.text(50, 3, fit(page.when, 28), 'W', 'r');
      const detail = fit(page.detail, 18);
      slide(g, page.title, 4, 15, this.room(page), c[0], k.t - this.since, k.still);
      if (detail) g.text(50, 15, detail, c[2], 'r');
      slide(g, page.line, 4, 24, 46, c[1], k.t - this.since, k.still);
      this.walker(g, c, clamp(page.near, 0.04, 1), k.t);
      const count = k.ctx.pages.length;
      if (count > 1) for (let i = 0; i < count; i += 1) g.px(50 - (count - 1 - i) * 3, 30, i === this.at % count ? c[1] : c[2]);
    },
    /** Someone walking along a line toward it. */
    walker(g, c, near, t) {
      g.rect(4, 34, 46, 3, c[4]);
      g.rect(4, 34, 46 * near, 3, 'Z');
      const x = Math.min(4 + 46 * near, 48);
      const step = Math.floor(t / 220) % 2;
      g.rect(x - 1, 28, 2, 2, c[1]);
      g.rect(x - 1, 30, 2, 2, c[0]);
      g.px(x - 1 - step, 32, c[1]);
      g.px(x + step, 32, c[1]);
    },
  };

  // ---- cards: the ones due, and the streak -----------------------------------------------------------------------------
  const cards = {
    name: 'CARDS',
    label: 'Cards',
    glow: (k) => (k.ctx.due ? '#ffd98a' : GREEN),
    press: (x, y, k) => (k.ctx.due ? 'review' : 'clear'),
    draw(g, c, k) {
      const { due = 0, streak = 0 } = k.ctx;
      if (!due) {
        g.text(27, 8, 'ALL DONE', GREEN, 'c');
        g.grid(19, 17, BIG_TICK, { G: GREEN });
        return;
      }
      // the top card turns over every few seconds
      const front = k.t % 6400 < 3400;
      for (let i = 2; i >= 0; i -= 1) {
        const turn = i ? 1 : Math.abs(Math.cos(clamp((k.t % 3200) / 420, 0, 1) * Math.PI));
        const w = Math.max(1, Math.round(17 * turn));
        const x = 6 + i * 2 + (17 - w) / 2;
        g.rect(x - 1, 7 + i * 2, w + 2, 24, 'k');
        let paper = 'S';
        if (!i) paper = front ? 'W' : 'Z';
        g.rect(x, 8 + i * 2, w, 22, paper);
        if (i || w < 13) continue;
        if (front) g.text(14.5, 16, '?', 'k', 'c');
        else g.grid(11, 17, '.....W\n....WW\nW..WW.\nWWWW..\n.WW...');
      }
      const shown = String(Math.min(99, due));
      [...shown].forEach((d, i) => g.seg(31 + i * 10, 8, d, c[0]));
      if (due > 99) g.text(51, 12, '+', c[0]);
      g.text(31, 23, 'READY', c[2]);
      if (!streak) return;
      flame(g, 33, 36, k.t);
      g.text(38, 31, `${streak}`, 'e');
    },
  };

  // ---- the ones that are only for fun ----------------------------------------------------------------------------------
  const fire = {
    name: 'FIRE',
    label: 'Fireplace',
    glow: (k) => ['#ff8a3c', '#ff9d4a', '#f57a34'][Math.floor(k.t / 130) % 3],
    sparks: [],
    press() {
      for (let i = 0; i < 9; i += 1) this.sparks.push({ x: rnd(18, 36), y: 26, v: rnd(12, 26), life: 1 });
      return 'fire';
    },
    step(dt) {
      const s = dt / 1000;
      if (Math.random() < s * 4) this.sparks.push({ x: rnd(16, 38), y: 24, v: rnd(9, 18), life: 1 });
      for (const p of this.sparks) {
        p.y -= p.v * s;
        p.x += Math.sin(p.y / 3) * s * 7;
        p.life -= s * 0.7;
      }
      this.sparks = this.sparks.filter((p) => p.life > 0 && p.y > 0);
    },
    draw(g, c, k) {
      g.rect(0, 0, W, H, '#1a0b08');
      for (let y = 0; y < H; y += 6) {
        for (let x = ((y / 6) % 2) * 5 - 5; x < W; x += 11) {
          g.rect(x, y, 10, 5, '#2a120c');
          g.hline(x, y, 10, '#33170f');
        }
      }
      g.ell(27, 34, 25, 24, '#3d1a0e');
      g.ell(27, 35, 20, 17, '#5a2410');
      const q = Math.floor(k.t / 90) * 0.09;
      const wave = (x, s) => Math.sin(x * 0.55 + q * 7 + s) * 0.5 + Math.sin(x * 0.23 - q * 5 + s * 2) * 0.35 + Math.sin(x * 1.3 + q * 11) * 0.15;
      for (const [colour, reach, height, seed] of [['#a8381f', 20, 27, 0], ['#d95a3e', 17, 22, 1.4], ['#f08a3a', 13, 17, 2.7], ['#ffc45c', 9, 12, 4], ['#fff0c0', 5, 6, 5.2]]) {
        for (let x = -reach; x <= reach; x += 1) {
          const n = Math.max(0, Math.round(height * (1 - (x / (reach + 1)) ** 2) * (0.72 + wave(x, seed) * 0.42)));
          g.rect(27 + x, 34 - n, 1, n, colour);
        }
      }
      for (const p of this.sparks) g.px(p.x, p.y, p.life > 0.5 ? 's' : 'x');
      g.line(9, 37, 44, 33, 'k', 5);
      g.line(10, 33, 45, 37, 'k', 5);
      g.line(9, 37, 44, 33, 'o', 3);
      g.line(10, 33, 45, 37, 'w', 3);
      g.hline(12, 32, 12, 'j');
      for (const x of [18, 25, 33]) g.rect(x, 35, 3, 1, k.t % 700 < 400 ? 'd' : 'c');
      g.rect(6, 39, 42, 1, 'q');
    },
  };

  const fish = {
    name: 'FISH',
    label: 'Fish tank',
    glow: () => '#58b2ba',
    shoal: [['d', 'e', 9], ['r', 's', 20], ['h', 'f', 14], ['X', 'W', 27]].map(([body, light, y], i) => ({ x: 10 + i * 12, y, home: y, vx: (i % 2 ? 1 : -1) * 7, body, light, full: 0 })),
    food: [],
    bubbles: [],
    press(x, y) {
      for (let i = 0; i < 4; i += 1) this.food.push({ x: x + rnd(-3, 3), y: Math.min(y, 20) + rnd(-2, 2) });
      return 'feed';
    },
    step(dt) {
      const s = dt / 1000;
      for (const p of this.food) p.y += 5 * s;
      for (const f of this.shoal) this.swim(f, s, dt);
      this.food = this.food.filter((p) => p.y < 35);
      if (Math.random() < s * 1.3) this.bubbles.push({ x: rnd(6, 48), y: 34 });
      for (const b of this.bubbles) b.y -= 9 * s;
      this.bubbles = this.bubbles.filter((b) => b.y > 0);
    },
    swim(f, s, dt) {
      const far = (p) => Math.hypot(p.x - f.x, p.y - f.y);
      const bite = this.food.filter((p) => p.y < 33).sort((a, b) => far(a) - far(b))[0];
      if (bite) {
        const d = far(bite) || 1;
        f.vx = mix(f.vx, ((bite.x - f.x) / d) * 22, 0.15);
        f.y += ((bite.y - f.y) / d) * 14 * s;
        if (d < 3) {
          bite.y = 99;
          f.full = 900;
        }
      } else {
        if (Math.abs(f.vx) > 9 || Math.abs(f.vx) < 4) f.vx = (Math.sign(f.vx) || 1) * mix(Math.abs(f.vx), 7, 0.1);
        f.y += (f.home - f.y) * s * 0.6;
      }
      f.full = Math.max(0, f.full - dt);
      f.x += f.vx * s;
      if (f.x < 4) f.vx = Math.abs(f.vx);
      if (f.x > 50) f.vx = -Math.abs(f.vx);
    },
    draw(g, c, k) {
      g.rect(0, 0, W, H, '#14384a');
      g.rect(0, 0, W, 12, '#1d5464');
      for (let x = 0; x < W; x += 2) g.px(x, 12, '#1d5464');
      g.hline(0, 1, W, '#3f8d97');
      g.rect(0, 35, W, 5, 'q');
      g.hline(0, 35, W, 'r');
      for (const [x, h, weed] of [[6, 14, 'G'], [9, 9, 'g'], [44, 17, 'g'], [47, 11, 'G']]) {
        for (let j = 0; j < h; j += 1) g.rect(x + Math.sin(j * 0.5 + k.t / 500) * 1.4, 34 - j, 2, 1, weed);
      }
      // a very small television on the bottom
      g.rr(24, 29, 11, 7, 2, 'c');
      g.rr(26, 31, 5, 4, 1, 'k');
      g.px(27, 32, 'y');
      g.px(29, 32, 'y');
      g.vline(27, 27, 2, 'a');
      g.vline(31, 27, 2, 'a');
      for (const p of this.food) g.px(p.x, p.y, 's');
      for (const b of this.bubbles) g.px(b.x + Math.sin(b.y / 3), b.y, 'X');
      for (const f of this.shoal) {
        const back = f.vx < 0 ? 1 : -1;
        const x = Math.round(f.x);
        const y = Math.round(f.y + Math.sin(k.t / 400 + f.home));
        g.ell(x, y, f.full ? 4 : 3, 2, f.body);
        g.hline(x - 1, y - 1, 3, f.light);
        g.rect(x + back * 4, y - 2, 1, 4, f.body);
        g.px(x + back * 5, y - 2, f.body);
        g.px(x + back * 5, y + 2, f.body);
        g.px(x - back * 2, y - 1, 'k');
      }
    },
  };

  const PADDLE = 5;
  const pong = {
    name: 'PONG',
    label: 'Pong',
    ball: { x: 27, y: 20, vx: 20, vy: 9 },
    left: 20,
    right: 20,
    score: [0, 0],
    you: null, // where your pointer is, or null while he plays himself
    enter() {
      this.score = [0, 0];
      this.ball = { x: 27, y: 20, vx: 20, vy: 9 };
    },
    hover(x, y) { this.you = y; },
    leave() { this.you = null; },
    press: () => 'play',
    step(dt, k) {
      const s = dt / 1000;
      const b = this.ball;
      b.x += b.vx * s;
      b.y += b.vy * s;
      if (b.y < 9 || b.y > 37) {
        b.vy *= -1;
        b.y = clamp(b.y, 9, 37);
      }
      const follow = (at, to, speed) => clamp(at + clamp(to - at, -speed * s, speed * s), 12, 34);
      this.left = follow(this.left, b.vx < 0 ? b.y : 23, 15);
      const aim = b.vx > 0 ? b.y : 23;
      this.right = follow(this.right, this.you ?? aim, this.you === null ? 15 : 80);
      const bounce = (paddle) => {
        const speed = Math.min(46, Math.hypot(b.vx, b.vy) * 1.06);
        const angle = ((b.y - paddle) / PADDLE) * 0.8;
        b.vy = Math.sin(angle) * speed;
        return Math.cos(angle) * speed;
      };
      if (b.vx < 0 && b.x < 6 && Math.abs(b.y - this.left) < 6) b.vx = bounce(this.left);
      else if (b.vx > 0 && b.x > 48 && Math.abs(b.y - this.right) < 6) b.vx = -bounce(this.right);
      if (b.x >= 0 && b.x <= W) return;
      const yours = b.x < 0;
      this.score[yours ? 1 : 0] += 1;
      if (this.you !== null) k.onPong?.(yours, [...this.score]);
      if (Math.max(...this.score) > 9) this.score = [0, 0];
      this.ball = { x: 27, y: 20, vx: yours ? 20 : -20, vy: rnd(-9, 9) };
    },
    draw(g, c) {
      g.rect(0, 7, W, 1, c[4]);
      for (let y = 10; y < H; y += 4) g.vline(27, y, 2, c[4]);
      g.text(18, 1, this.score[0], c[2], 'c');
      g.text(36, 1, this.score[1], c[0], 'c');
      g.rect(3, this.left - 4, 2, 9, c[0]);
      g.rect(49, this.right - 4, 2, 9, this.you === null ? c[0] : 'X');
      g.rect(this.ball.x - 1, this.ball.y - 1, 2, 2, c[1]);
    },
  };

  const CLEAR_BOX = { x: 44, y: 1, w: 9, h: 9 };
  const onClear = (x, y) => x >= CLEAR_BOX.x && x < CLEAR_BOX.x + CLEAR_BOX.w && y >= CLEAR_BOX.y && y < CLEAR_BOX.y + CLEAR_BOX.h;

  const draw = {
    name: 'DRAW ME',
    label: 'Draw on me',
    glow: (k) => k.colours()[2],
    ink: new Uint8Array(W * H),
    count: 0,
    last: null,
    paints: true, // the pointer draws on this channel instead of poking or carrying him
    onClear(x, y) { return this.count > 0 && onClear(x, y); },
    press(x, y) {
      if (this.onClear(x, y)) {
        this.wipe();
        this.last = null;
        return 'wipe';
      }
      this.last = [x, y];
      this.dot(x, y);
      return null;
    },
    drag(x, y) {
      if (!this.last) return;
      const [px, py] = this.last;
      const n = Math.max(Math.abs(x - px), Math.abs(y - py), 1);
      for (let i = 0; i <= n; i += 1) this.dot(px + ((x - px) * i) / n, py + ((y - py) * i) / n);
      this.last = [x, y];
    },
    up() {
      this.last = null;
      return this.count > 25 ? 'art' : null;
    },
    dot(x, y) {
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const px = Math.round(x) + i;
        const py = Math.round(y) + j;
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        if (!this.ink[py * W + px]) this.count += 1;
        this.ink[py * W + px] = 1;
      }
    },
    /** The drawing as text, one bit a pixel, and back. */
    pack() {
      let bytes = '';
      for (let i = 0; i < this.ink.length; i += 8) bytes += String.fromCharCode(this.ink.slice(i, i + 8).reduce((n, on, j) => n | (on << j), 0));
      return this.count ? root.btoa(bytes) : '';
    },

    unpack(text) {
      this.wipe();
      if (typeof text !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(text)) return;
      const bytes = root.atob(text);
      for (let i = 0; i < this.ink.length; i += 1) this.ink[i] = (bytes.charCodeAt(i >> 3) >> (i & 7)) & 1;
      this.count = this.ink.reduce((n, on) => n + on, 0);
    },

    wipe() {
      this.ink.fill(0);
      this.count = 0;
    },
    draw(g, c, k) {
      if (!this.count) {
        g.text(27, 14, 'DRAW ON', c[2], 'c');
        g.text(27, 22, 'MY FACE', c[k.t % 1200 < 600 ? 0 : 2], 'c');
      }
      this.ink.forEach((on, i) => on && g.px(i % W, Math.floor(i / W), c[0]));
      if (this.count) {
        g.rr(CLEAR_BOX.x, CLEAR_BOX.y, CLEAR_BOX.w, CLEAR_BOX.h, 2, c[3]);
        g.rect(CLEAR_BOX.x + 1, CLEAR_BOX.y + 1, CLEAR_BOX.w - 2, CLEAR_BOX.h - 2, c[4]);
        for (let i = 0; i < 5; i += 1) {
          g.px(CLEAR_BOX.x + 2 + i, CLEAR_BOX.y + 2 + i, c[1]);
          g.px(CLEAR_BOX.x + 6 - i, CLEAR_BOX.y + 2 + i, c[1]);
        }
      }
    },
  };

  const space = {
    name: 'SPACE',
    label: 'Space',
    glow: () => '#7a86c0',
    stars: Array.from({ length: 46 }, () => ({ a: rnd(0, 6.28), r: rnd(1, 34), v: rnd(4, 15) })),
    warp: 0,
    press() {
      this.warp = 1600;
      return 'warp';
    },
    step(dt) {
      this.warp = Math.max(0, this.warp - dt);
      for (const p of this.stars) {
        p.r += ((p.v * dt) / 1000) * (1 + p.r / 12) * (this.warp ? 5 : 1);
        if (p.r > 36) Object.assign(p, { r: 1, a: rnd(0, 6.28) });
      }
    },
    draw(g, c, k) {
      g.rect(0, 0, W, H, '#070a1c');
      for (const p of this.stars) {
        const dot = (r, colour) => g.px(27 + Math.cos(p.a) * r, 20 + Math.sin(p.a) * r, colour);
        if (this.warp) for (let i = 1; i < 6; i += 1) dot(Math.max(1, p.r - i), 'L');
        else if (p.r > 24) dot(p.r - 1.5, 'K');
        let shade = 'M';
        if (p.r > 20) shade = 'W';
        else if (p.r > 9) shade = 'K';
        dot(p.r, shade);
      }
      const y = 24 + Math.round(Math.sin(k.t / 600) * 2);
      g.grid(23, y, '...W...\n..WWW..\n..WZW..\n.dWWWd.\ndd.d.dd');
      g.rect(25, y + 5, 3, (this.warp ? 4 : 1) + (Math.floor(k.t / 80) % 3), 's');
    },
  };

  // ---- shown by himself, never on the dial by default ---------------------------------------------------------------------
  const LOGO = { w: 17, h: 13 };
  const CORNER_MS = 110; // both walls this close together is a corner
  const saver = {
    name: 'SAVER',
    label: 'Screensaver',
    glow: () => saver.colour,
    at: [5, 5],
    v: [11, 6.3],
    colour: '#ffc45c',
    wall: [-1e9, -1e9],
    enter(k) {
      // it starts on a path that finds a corner before long
      this.at = [0, 0];
      this.v = [11, 6.3];
      this.wall = [-1e9, -1e9];
      for (let i = 0; i < 700; i += 1) this.move(16, 0);
      this.v = this.v.map((v) => -v);
      this.wall = [-1e9, -1e9];
      this.since = k.t;
    },
    move(dt, now) {
      let bounced = false;
      const max = [W - LOGO.w, H - LOGO.h];
      for (const i of [0, 1]) {
        this.at[i] += (this.v[i] * dt) / 1000;
        if (this.at[i] >= 0 && this.at[i] <= max[i]) continue;
        this.v[i] *= -1;
        this.at[i] = clamp(this.at[i], 0, max[i]);
        this.wall[i] = now;
        bounced = true;
      }
      if (bounced) this.colour = pickOne(['#ffc45c', '#ff8470', '#7cf2b8', '#84d9ff', '#fff0c0']);
      return bounced && Math.abs(this.wall[0] - this.wall[1]) < CORNER_MS;
    },
    step(dt, k) {
      if (!this.move(dt, k.t)) return;
      this.wall = [-1e9, -1e9];
      k.onCorner?.();
    },
    press: () => 'wake',
    draw(g) {
      const [x, y] = this.at;
      g.rr(x, y, LOGO.w, LOGO.h, 3, this.colour);
      g.rect(x + 4, y + 3, 3, 4, 'u');
      g.rect(x + 10, y + 3, 3, 4, 'u');
      g.rect(x + 6, y + 9, 5, 1, 'u');
    },
  };

  const standby = {
    name: '',
    label: 'Please stand by',
    glow: () => '#d6d0c0',
    press: () => 'wake',
    draw(g, c, k) {
      ['#d9d3c4', '#e5c14c', '#58b2ba', '#4f9a63', '#c45384', '#c04f2e', '#43508a'].forEach((bar, i) => g.rect(i * 8 - 1, 0, 8, 27, bar));
      g.rect(0, 27, W, 13, 'k');
      g.text(27, 29, 'PLEASE', 'W', 'c');
      g.text(27, 35, 'STAND BY', k.t % 1000 < 600 ? 'W' : 'S', 'c');
    },
  };

  const CHANNELS = { kip: { name: 'KIP', label: 'Kip' }, timer, next, cards, fire, draw, fish, pong, space, saver, standby };

  /** The channel number and name in the corner of his glass after a change. */
  function drawLabel(g, c, kip) {
    const { name } = CHANNELS[kip.chan];
    if (!name) return;
    const i = kip.dial.indexOf(kip.chan);
    const s = i < 0 ? name : `${i + 1} ${name}`;
    g.rect(2, 2, textWidth(s) + 4, 9, c[3]);
    g.text(4, 4, s, c[1]);
  }

  /** A still of one channel on its own canvas, for the wardrobe. */
  function still(id, kip) {
    const c = canvas(W, H);
    const g = new G(c.getContext('2d'));
    g.rect(0, 0, W, H, kip.colours()[3]);
    CHANNELS[id].draw?.(g, kip.colours(), kip);
    return c;
  }

  const api = { CHANNELS, drawLabel, still, fit };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipChannels = api;
})(typeof window !== 'undefined' ? window : globalThis);
