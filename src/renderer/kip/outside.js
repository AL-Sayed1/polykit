// What is outside Kip's window, in every place he can be: the view that was picked in the wardrobe (or the time of day)
// as it looks from the studio, a train, a rooftop, a submarine or orbit. room.js calls draw() behind its walls.
(function (root) {
  'use strict';
  const { rnd, pickOne } = root.PolyKitKipPixel || require('./pixel.js');
  const Art = root.PolyKitKipArt || require('./art.js');

  const LEFT = -40;
  const WIDE = 400;
  const WINDOW = Object.freeze({ x: 203, y: 43, w: 46, h: 44 });
  // The train's four windows and the submarine's two portholes, as cut in their PNGs.
  const PANES = [-58, 62, 182, 302].map((x) => ({ x, y: 14, w: 92, h: 76 }));
  const HOLES = [[62, 40, 38], [252, 40, 38]];
  const PORT = { x: 14, y: -2, w: 292, h: 92 };
  const EARTH = { x: 230, y: 190, r: 150 };
  const ROOF = { x: LEFT, y: -90, w: WIDE, h: 192 };
  // The part each place is seen through, the middle of it, where to press it (beside Kip), and how much light comes in:
  // [its own, what the day adds].
  const PLACES = Object.freeze({
    studio: { area: WINDOW, middle: [226, 65], press: { x: 197, y: 37, w: 58, h: 57 }, light: [0, 1], drops: 26 },
    train: { area: { ...PANES[0] }, middle: [228, 52], press: { x: 214, y: 14, w: 60, h: 76 }, light: [0.15, 0.5], drops: 40 },
    roof: { area: ROOF, middle: [238, 50], press: { x: 214, y: 14, w: 90, h: 80 }, light: [0.1, 0.75], drops: 230 },
    sub: { area: { x: LEFT, y: 0, w: WIDE, h: 80 }, middle: [252, 40], press: { x: 216, y: 4, w: 72, h: 72 }, light: [0.1, 0.25], drops: 90 },
    orbit: { area: PORT, middle: [230, 44], press: { x: 214, y: 0, w: 90, h: 88 }, light: [0.38, 0.15], drops: 0 },
  });
  const STUDIO_VIEW = { shooting_stars: 'meteor', skyline_lights: 'skyline' };
  const DAYLIGHT = { day: 1, snow: 0.7, sunset: 0.4, rain: 0.3 }; // how much of it a picked view lets in

  // What the hour does to the scenery: [colour, how much]. Painted for the evening (city) and for the night (the rest).
  const TINTS = {
    day: { hills: ['#8fcf9a', 0.55], trees: ['#2f7a55', 0.6], city: ['#a9cdd6', 0.55], lights: ['#4d7186', 1], sea: ['#4fb9c4', 0.3], earth: null },
    sunset: { hills: ['#a8465c', 0.5], trees: ['#33183b', 0.55], city: null, lights: null, sea: ['#f3a76a', 0.2], earth: ['#e0693f', 0.25] },
    night: { hills: null, trees: null, city: ['#172142', 0.62], lights: null, sea: ['#030b18', 0.55], earth: ['#050a1c', 0.72] },
    rain: { hills: ['#2c3f5c', 0.4], trees: ['#1a2740', 0.4], city: ['#33466a', 0.6], lights: null, sea: ['#123040', 0.35], earth: ['#2c3f5c', 0.35] },
    snow: { hills: ['#dfe9f2', 0.75], trees: ['#a9bccb', 0.4], city: ['#6f86a0', 0.55], lights: null, sea: ['#8ea3b5', 0.18], earth: ['#e9eef7', 0.45] },
    aurora: { hills: ['#1f5a58', 0.3], trees: null, city: ['#14283c', 0.66], lights: null, sea: ['#030b18', 0.5], earth: ['#050a1c', 0.72] },
  };
  TINTS.shooting_stars = TINTS.night;
  TINTS.skyline_lights = TINTS.night;
  const DARK = new Set(['night', 'shooting_stars', 'skyline_lights', 'aurora']);

  /** How light it is outside at `hour` (0 to 24, fractions welcome): 0 night to 1 day. */
  function daylight(hour) {
    if (hour < 6 || hour > 19) return 0;
    if (hour < 8) return (hour - 6) / 2;
    return hour > 17 ? (19 - hour) / 2 : 1;
  }

  /** The view for a time of day, when nobody picked one. */
  function viewAt(hour) {
    if (hour >= 8 && hour <= 17) return 'day';
    return (hour > 17 && hour < 19.5) || (hour > 5.5 && hour < 8) ? 'sunset' : 'night';
  }

  class Outside {
    /** room: for its g, t, place, view and `kip.still`. */
    constructor(room) {
      this.room = room;
      this.place = '';
      this.drops = [];
      this.shoal = Array.from({ length: 5 }, (_, i) => ({ x: rnd(0, 400), y: 14 + i * 11, v: rnd(6, 14) * (i % 2 ? 1 : -1), c: pickOne(['z', 'Z', 'L']) }));
    }

    /** A picked view, or 'auto' for the time of day: { view, day (how light it is, 0 to 1) }. */
    static at(scene, hour) {
      return scene === 'auto' ? { view: viewAt(hour), day: daylight(hour) } : { view: scene, day: DAYLIGHT[scene] || 0 };
    }

    /** How light the room itself is, 0 to 1. */
    light() {
      const [own, more] = PLACES[this.room.place].light;
      return own + more * this.room.day;
    }

    step(dt) {
      const s = dt / 1000;
      const { t, place, view } = this.room;
      const { area, drops } = PLACES[place];
      if (this.place !== place) {
        this.place = place;
        this.drops = Array.from({ length: drops }, () => ({ x: rnd(0, area.w), y: rnd(0, area.h), v: rnd(0.7, 1.3) }));
      }
      const snow = view === 'snow' || place === 'sub';
      const wind = place === 'train' ? 5 : 1; // the train runs into it
      for (const d of this.drops) {
        d.y += (snow ? 9 : 78) * d.v * s;
        d.x += (snow ? Math.sin(t / 600 + d.v * 9) * 5 - (wind - 1) * 9 : -14 * wind) * s;
        if (d.y > area.h || d.x < -4) Object.assign(d, { x: rnd(0, area.w * (wind > 1 ? 1.4 : 1.08)), y: d.x < -4 ? rnd(0, area.h) : 0 });
      }
      for (const f of this.shoal) f.x = (f.x + f.v * s + 400) % 400;
    }

    draw() {
      const { room } = this;
      this[room.place]();
      if (room.hover !== 'window') return;
      // its light comes up. The studio's wall is behind its window already; the other places draw theirs on top
      const { x, y, w, h } = room.place === 'studio' ? WINDOW : { x: LEFT, y: -90, w: WIDE, h: 300 };
      room.g.alpha(0.2, () => room.g.rect(x, y, w, h, 'Y'));
    }

    // ---- places ----
    studio() {
      const { g, view } = this.room;
      g.img(Art.images[`view_${STUDIO_VIEW[view] || view}`], WINDOW.x, WINDOW.y);
      g.x.save();
      g.x.beginPath();
      g.x.rect(WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h);
      g.x.clip();
      if (view === 'aurora') this.aurora(WINDOW.x, WINDOW.y + 2, WINDOW.w, 20);
      this.weather(WINDOW);
      if (view === 'skyline_lights') this.lateWork(WINDOW.x + 4, WINDOW.y + 26, 42, 12, 6);
      g.x.restore();
    }

    /** The carriage wall is drawn over it, with holes for the panes. */
    train() {
      const { view } = this.room;
      this.room.g.img(Art.images[`sky_${STUDIO_VIEW[view] || view}`], LEFT, view === 'sunset' ? -116 : -78);
      if (view === 'aurora') this.aurora(LEFT, 16, WIDE, 34);
      if (view === 'skyline_lights') {
        this.strip('roof_city', 26, 14, this.tint('city'));
        this.strip('roof_lights', 26, 14);
      } else this.strip('train_hills', 46, 14, this.tint('hills'));
      this.strip('train_trees', 28, 62, this.tint('trees'));
      for (const p of PANES) this.weather(p, p === PANES[1]);
    }

    roof() {
      const { g, t, kip, view } = this.room;
      g.img(Art.images[`sky_${STUDIO_VIEW[view] || view}`], ROOF.x, ROOF.y);
      if (view === 'aurora') this.aurora(ROOF.x, -70, ROOF.w, 140);
      if (!kip.still) { // somebody going home, high up
        const x = ((t / 60) % 520) - 100;
        g.rect(x, -52, 4, 1, 'W');
        g.px(x + 4, -52, Math.floor(t / 400) % 2 ? 'h' : 'D');
      }
      g.img(Art.tinted('roof_city', this.tint('city')), LEFT, 40);
      g.img(Art.tinted('roof_lights', this.tint('lights')), LEFT, 40);
      if (DARK.has(view)) this.lateWork(LEFT + 6, 72, WIDE - 12, 22, 16);
      this.weather(ROOF);
    }

    /** Under water a storm is only dimmer, but it does snow there: that is what the drifting specks are called. */
    sub() {
      const { g, t, view } = this.room;
      g.img(Art.tinted('sub_sea', this.tint('sea')), LEFT, 0);
      if (view === 'aurora') this.aurora(LEFT, 0, WIDE, 40);
      if (view === 'skyline_lights') { // a sunken town, and somebody is home
        g.img(Art.tinted('roof_city', ['#0b2f40', 0.86]), LEFT, 20);
        g.img(Art.tinted('roof_lights', ['#7cf2b8', 0.45]), LEFT, 20);
      }
      for (const f of this.shoal) {
        const x = LEFT + f.x;
        const back = f.v < 0 ? 1 : -1;
        const y = f.y + Math.sin(t / 700 + f.y) * 2;
        g.ell(x, y, 4, 2, f.c);
        g.rect(x + back * 5, y - 2, 1, 5, f.c);
        g.px(x - back * 2, y - 1, 'k');
      }
      if (view === 'snow') for (const d of this.drops) g.px(LEFT + d.x, d.y, d.v > 1 ? 'W' : 'X');
      if (view === 'shooting_stars') this.meteors({ x: 214, y: 6, w: 76, h: 60 }, '#a9e6e2'); // something that glows, in a hurry
      if (DARK.has(view)) for (let i = 0; i < 26; i += 1) if ((i * 3 + Math.floor(t / 600)) % 5 === 0) g.px(LEFT + ((i * 67) % WIDE), 12 + ((i * 23) % 58), i % 3 ? '#7cf2b8' : 'X');
      for (const [cx, cy, r] of HOLES) for (let i = 0; i < 5; i += 1) g.px(cx - 20 + i * 9 + Math.sin(t / 300 + i) * 2, cy + r - (((t / 40) + i * 17) % (r * 2)), 'X');
    }

    /** From up here the weather is on the Earth. */
    orbit() {
      const { g, t, view } = this.room;
      const { x, y, r } = EARTH;
      g.rect(PORT.x, PORT.y, PORT.w, PORT.h, '#05060f');
      for (let i = 0; i < 60; i += 1) if ((i * 7 + Math.floor(t / 600)) % 11) g.px(PORT.x + ((i * 53) % PORT.w), PORT.y + ((i * 29) % PORT.h), i % 5 ? 'L' : 'W');
      const [far, near] = { sunset: ['#d9694f', '#ffb072'], aurora: ['#2f8a63', '#7cf2b8'] }[view] || ['#4c8fd0', '#8fd0f0'];
      const air = DARK.has(view) && view !== 'aurora' ? 0.5 : 1;
      if (view === 'sunset') this.sun(PORT.x + 40, 34, '#ffb072');
      if (view === 'day') this.sun(PORT.x + 34, 12, '#ffe9b0');
      g.alpha(0.25 * air, () => g.circ(x, y, r + 5, far));
      g.alpha(0.5 * air, () => g.circ(x, y, r + 2, near));
      g.x.save();
      g.x.beginPath();
      g.x.arc(x, y, r, 0, Math.PI * 2);
      g.x.clip();
      const top = y - r - 2;
      this.strip('orbit_earth', top, 3, this.tint('earth'));
      if (DARK.has(view)) this.towns(top, view === 'skyline_lights' ? 150 : 46);
      if (view === 'rain') this.storms(top);
      g.x.restore();
      if (view === 'aurora') this.halo();
      if (view === 'shooting_stars') this.meteors({ x: PORT.x + 110, y: 0, w: 170, h: 34 }, 'W');
      g.alpha(0.3, () => g.rect(PORT.x, 74, PORT.w, 18, '#05060f'));
    }

    // ---- what they are made of ----
    tint(part) { return (TINTS[this.room.view] || TINTS.night)[part]; }

    /** One strip of scenery that repeats, moving left at `speed` pixels a second. */
    strip(name, y, speed, tint = null) {
      const img = Art.tinted(name, tint);
      if (!img) return;
      const from = this.room.kip.still ? 0 : (this.room.t / 1000) * speed;
      for (let x = LEFT - (from % img.width); x < LEFT + WIDE; x += img.width) this.room.g.img(img, x, y);
    }

    /** Rain, snow, stars and what falls from them. `meteor`: whether this is the pane they are seen in. */
    weather({ x, y, w, h }, meteor = true) {
      const { g, t, view, place } = this.room;
      const slant = place === 'train' ? 4 : 1;
      if (view === 'rain') for (const d of this.drops) g.line(x + d.x, y + d.y, x + d.x - slant, y + d.y + 3, d.v > 1 ? 'X' : 'K');
      if (view === 'snow') for (const d of this.drops) g.px(x + d.x, y + d.y, 'W');
      if (view !== 'night' && view !== 'shooting_stars') return;
      const n = Math.min(60, Math.round((w * h) / 145));
      for (let i = 0; i < n; i += 1) if ((i + Math.floor(t / 500)) % 7) g.px(x + ((i * 17) % (w - 1)), y + 1 + ((i * 11) % Math.round(h * 0.46)), i % 3 ? 'K' : 'W');
      if (meteor) this.meteors({ x, y, w, h }, 'W');
    }

    meteors({ x, y, w, h }, colour) {
      const { g, t, view, kip } = this.room;
      const every = view === 'night' ? 9000 : 2400;
      const q = (t % every) / 500;
      if (q >= 1 || kip.still) return;
      const nth = Math.floor(t / every);
      const sx = x + 7 + ((nth * 47) % Math.max(1, w - 38));
      const sy = y + 3 + ((nth * 19) % Math.max(1, Math.round(h * 0.4)));
      g.line(sx + q * 26, sy + q * 12, sx - 6 + q * 26, sy - 3 + q * 12, colour);
    }

    /** Windows where somebody has just switched the light on, or off. */
    lateWork(x, y, w, h, n) {
      const { g, t } = this.room;
      for (let i = 0; i < n; i += 1) if ((i * 5 + Math.floor(t / 1700)) % 6 === 0) g.px(x + ((i * 47) % w), y + ((i * 7) % h), 'Y');
    }

    /** Curtains of light, waving. */
    aurora(x, y, w, h) {
      const { g, t, kip } = this.room;
      const now = kip.still ? 0 : t;
      // each curtain: [its place, colour, how bright, how slow]. It is brightest at its hem and fades going up.
      for (const [k, colour, bright, slow] of [[0, '#b78af0', 0.3, 3300], [1, '#58b2ba', 0.34, 2600], [2, '#7cf2b8', 0.5, 1900]]) {
        for (let i = 0; i < w; i += 2) {
          const wave = Math.sin(i / 31 + now / slow + k * 2.1) + Math.sin(i / 11 - now / (slow * 1.7) + k) * 0.35;
          const hem = Math.round(y + h * (0.58 + k * 0.12) + wave * h * 0.14);
          const tall = h * (0.42 + Math.sin(i / 4 + k * 3 + now / 900) * 0.12 + Math.sin(i / 17 + k) * 0.08);
          for (let j = 0; j < 5; j += 1) g.alpha(bright * (1 - j / 5) ** 1.5, () => g.rect(x + i, hem - Math.round((tall * (j + 1)) / 5), 2, Math.ceil(tall / 5), colour));
        }
      }
    }

    sun(x, y, colour) {
      const { g } = this.room;
      for (const [r, a] of [[24, 0.08], [17, 0.14], [12, 0.25]]) g.alpha(a, () => g.circ(x, y, r, colour));
      g.circ(x, y, 7, colour);
      g.circ(x, y, 5, 'W');
    }

    /** Lights of towns on the dark side. */
    towns(top, n) {
      const { g, t, kip } = this.room;
      const from = kip.still ? 0 : (t / 1000) * 3;
      for (let i = 0; i < n; i += 1) {
        const at = Math.floor(i / 5) * 61 + (i % 5) * 3 + ((i * 7) % 5);
        const x = LEFT + ((at - from) % WIDE + WIDE) % WIDE;
        g.px(x, top + 12 + ((Math.floor(i / 5) * 37) % 66) + ((i * 5) % 6), i % 4 ? 'y' : 'Y');
      }
    }

    storms(top) {
      const { g, t, kip } = this.room;
      if (kip.still) return;
      for (let i = 0; i < 3; i += 1) {
        const q = (t + i * 1370) % (3100 + i * 700);
        if (q < 70 || (q > 140 && q < 190)) g.alpha(0.75, () => g.ell(120 + i * 78, top + 34 + ((i * 17) % 20), 9, 3, 'W'));
      }
    }

    /** Aurora as astronauts see it: a ring of light standing on the edge of the Earth. */
    halo() {
      const { g, t, kip } = this.room;
      const { x, y, r } = EARTH;
      const now = kip.still ? 0 : t;
      for (let a = -0.95; a < 0.75; a += 0.012) {
        const tall = 5 + Math.sin(a * 21 + now / 1300) * 3 + Math.sin(a * 47 - now / 800) * 2;
        const [px, py] = [x + Math.sin(a) * (r - 4), y - Math.cos(a) * (r - 4)];
        g.alpha(0.5, () => g.line(px, py, px + Math.sin(a) * tall, py - Math.cos(a) * tall, '#7cf2b8'));
        g.alpha(0.3, () => g.px(px + Math.sin(a) * (tall + 2), py - Math.cos(a) * (tall + 2), '#b78af0'));
      }
    }
  }

  const api = { Outside, PLACES, WINDOW, daylight, viewAt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipOutside = api;
})(typeof window !== 'undefined' ? window : globalThis);
