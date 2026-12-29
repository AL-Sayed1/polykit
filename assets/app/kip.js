/* PolyKit's Kip, built from the PolyKit app (GPL-3.0-only). Source: https://github.com/AL-Sayed1/polykit */
var PK_ASSETS = (function () { try { return new URL('img', document.currentScript.src).href; } catch (e) { return 'assets/app/img'; } })();
/* renderer/kip/pixel.js */
// The pixel grid Kip lives on: palette, a small drawing class for whole pixels, two fonts and icons.
// Everything he is and shows is drawn with it (sprite.js, wear.js, channels.js, room.js, bubble.js).
(function (root) {
  'use strict';

  const PAL = Object.freeze({
    k: '#170d0a', a: '#5a2010', b: '#8f3820', c: '#c04f2e', d: '#e0693f', e: '#f59a70', f: '#ffd0ab',
    p: '#5a390d', q: '#a66a1c', r: '#e5a23c', s: '#ffd98a', t: '#160c06', u: '#26160c', v: '#43280f', y: '#ffc45c', Y: '#fff0c0',
    m: '#1f130e', n: '#38231a', o: '#523427', w: '#76503a', j: '#9a6c4c', A: '#1d1518', B: '#2a1f22', C: '#3a2b2c',
    N: '#121a36', M: '#22305a', L: '#43508a', K: '#7a86c0', g: '#2a5a44', G: '#4f9a63', H: '#97d47c',
    z: '#285f68', Z: '#58b2ba', X: '#a9e6e2', h: '#ff8470', x: '#d95a3e', W: '#fff6e0', S: '#8d7b74',
    D: '#2a2430', E: '#463c4a', F: '#70636f',
  });

  // 3 x 5 letters, each row a bit mask; M and W are 5 wide.
  const FONT = {};
  const LETTERS = {
    A: '25755', B: '65656', C: '34443', D: '65556', E: '74647', F: '74644', G: '34553', H: '55755', I: '72227', J: '11152', K: '55655', L: '44447',
    N: '65555', O: '25552', P: '65644', Q: '25563', R: '65655', S: '34216', T: '72222', U: '55557', V: '55552', X: '55255', Y: '55222', Z: '71247',
    0: '75557', 1: '26227', 2: '71747', 3: '71717', 4: '55711', 5: '74717', 6: '74757', 7: '71122', 8: '75757', 9: '75717',
    '?': '71202', '-': '00700', '+': '02720', '/': '11244', "'": '22000', ',': '00024', '%': '51245', '&': '25257',
  };
  for (const [ch, rows] of Object.entries(LETTERS)) FONT[ch] = { w: 3, r: [...rows].map(Number) };
  Object.assign(FONT, {
    M: { w: 5, r: [17, 27, 21, 17, 17] }, W: { w: 5, r: [17, 17, 21, 27, 17] }, ' ': { w: 2, r: [0, 0, 0, 0, 0] },
    ':': { w: 1, r: [0, 1, 0, 1, 0] }, '.': { w: 1, r: [0, 0, 0, 0, 1] }, '!': { w: 1, r: [1, 1, 1, 0, 1] },
  });

  const ICON = Object.freeze({
    heart: '.hh.hh.\nhfhhhhh\nhhhhhhh\n.hhhhh.\n..hhh..\n...h...',
    heartS: 'h.h\nhhh\n.h.',
    bang: '.xx.\n.xx.\n.xx.\n.xx.\n....\n.xx.',
    quest: '.zzz.\nzz.zz\n...zz\n..zz.\n.....\n..zz.',
    dots: '........\n........\nkk.kk.kk\nkk.kk.kk',
    zzz: 'LLLL...\n..L....\n.L.....\nLLLL...\n....LLL\n.....L.\n....LLL',
    note: '..xxxx\n..x..x\n..x..x\n.xx.xx\nxxx.xx\n.x.....',
    star: '...r...\n...r...\n.rrsrr.\n..rrr..\n.rr.rr.\n.r...r.',
    flame: '...x...\n..xx...\n..xrx..\n.xrrxx.\n.xrsrx.\n..xsx..',
    tick: '.....G\n....GG\nG..GG.\nGGGG..\n.GG...',
    close: 'W...W\n.W.W.\n..W..\n.W.W.\nW...W',
    lock: '.FFF.\nF...F\nSSSSS\nSSkSS\nSSkSS\nSSSSS',
  });

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mix = (a, b, t) => a + (b - a) * t;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

  function textWidth(text) {
    let w = -1;
    for (const ch of String(text).toUpperCase()) w += (FONT[ch] || FONT['?']).w + 1;
    return Math.max(0, w);
  }

  function canvas(w, h) {
    const c = root.document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  /** Draws whole pixels on a 2D context. Colours are palette keys or any CSS colour. */
  class G {
    constructor(ctx, pal = PAL) {
      this.x = ctx;
      this.pal = pal;
      ctx.imageSmoothingEnabled = false;
    }

    fill(c) { this.x.fillStyle = this.pal[c] || PAL[c] || c; }

    rect(x, y, w, h, c) {
      if (w <= 0 || h <= 0) return;
      this.fill(c);
      this.x.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    }

    px(x, y, c) { this.rect(x, y, 1, 1, c); }

    hline(x, y, n, c) { this.rect(x, y, n, 1, c); }

    vline(x, y, n, c) { this.rect(x, y, 1, n, c); }

    circ(cx, cy, r, c) {
      const x = Math.round(cx);
      const y = Math.round(cy);
      for (let d = -r; d <= r; d += 1) {
        const half = Math.floor(Math.sqrt(r * r + r * 0.8 - d * d));
        this.rect(x - half, y + d, half * 2 + 1, 1, c);
      }
    }

    ell(cx, cy, rx, ry, c) {
      for (let d = -ry; d <= ry; d += 1) {
        const half = Math.floor(rx * Math.sqrt(Math.max(0, 1 - (d * d) / ((ry + 0.5) * (ry + 0.5)))));
        this.rect(cx - half, cy + d, half * 2 + 1, 1, c);
      }
    }

    /** A filled rectangle with round corners. */
    rr(x, y, w, h, r, c) {
      for (let j = 0; j < h; j += 1) {
        const e = Math.min(j, h - 1 - j);
        const inset = e >= r ? 0 : r - Math.round(Math.sqrt(r * r - (r - e - 0.5) ** 2));
        this.rect(x + inset, y + j, w - 2 * inset, 1, c);
      }
    }

    line(x0, y0, x1, y1, c, width = 1) {
      const [ax, ay, bx, by] = [x0, y0, x1, y1].map(Math.round);
      const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay), 1);
      const o = Math.floor((width - 1) / 2);
      this.fill(c);
      for (let i = 0; i <= n; i += 1) this.x.fillRect(Math.round(ax + ((bx - ax) * i) / n) - o, Math.round(ay + ((by - ay) * i) / n) - o, width, width);
    }

    /** A picture written as rows of palette keys; '.' leaves the pixel alone. */
    grid(x, y, rows, map) {
      const ox = Math.round(x);
      const oy = Math.round(y);
      rows.split('\n').forEach((row, j) => {
        for (let i = 0; i < row.length; i += 1) {
          const key = row[i];
          if (key !== '.') this.rect(ox + i, oy + j, 1, 1, (map && map[key]) || key);
        }
      });
    }

    img(image, x, y) { if (image) this.x.drawImage(image, Math.round(x), Math.round(y)); }

    text(x, y, text, c, align = 'l') {
      const s = String(text).toUpperCase();
      const w = textWidth(s);
      let at = align === 'c' ? x - Math.floor(w / 2) : align === 'r' ? x - w : x;
      for (const ch of s) {
        const glyph = FONT[ch] || FONT['?'];
        for (let j = 0; j < 5; j += 1) for (let i = 0; i < glyph.w; i += 1) if ((glyph.r[j] >> (glyph.w - 1 - i)) & 1) this.px(at + i, y + j, c);
        at += glyph.w + 1;
      }
    }

    /** One 8 x 12 digit like a clock radio's. */
    seg(x, y, digit, c) {
      const on = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' }[digit] || '';
      const bars = { a: [1, 0, 6, 2], b: [6, 1, 2, 5], c: [6, 6, 2, 5], d: [1, 10, 6, 2], e: [0, 6, 2, 5], f: [0, 1, 2, 5], g: [1, 5, 6, 2] };
      for (const k of on) this.rect(x + bars[k][0], y + bars[k][1], bars[k][2], bars[k][3], c);
    }

    alpha(value, draw) {
      this.x.globalAlpha = value;
      draw();
      this.x.globalAlpha = 1;
    }
  }

  let motion = null;
  /** True when the person asked their system for less motion. */
  function still() {
    if (!root.matchMedia) return false;
    motion ||= root.matchMedia('(prefers-reduced-motion: reduce)');
    return motion.matches;
  }

  /** Puts a one pixel outline of colour `c` around whatever is on the canvas. */
  function outline(g, w, h, c) {
    const { data } = g.x.getImageData(0, 0, w, h);
    const solid = (i, j) => i >= 0 && j >= 0 && i < w && j < h && data[(j * w + i) * 4 + 3] > 0;
    const edge = [];
    for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) if (!solid(i, j) && (solid(i - 1, j) || solid(i + 1, j) || solid(i, j - 1) || solid(i, j + 1))) edge.push([i, j]);
    for (const [i, j] of edge) g.px(i, j, c);
  }

  const api = { PAL, ICON, G, canvas, outline, textWidth, clamp, mix, rnd, pickOne, still };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipPixel = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/looks.js */
// What Kip can be made of: his shells and his screen colours. The ids are the ones saved in his customization.
(function (root) {
  'use strict';

  // Shades from dark to light, laid over the palette's a to f. `finish` adds a pattern on top (sprite.js).
  const SHELLS = Object.freeze({
    terracotta: {},
    seafoam: { a: '#123a3a', b: '#1f5f5c', c: '#358a80', d: '#58b29f', e: '#98dcc2', f: '#d6f7e2' },
    butter: { a: '#6a4413', b: '#9c6a20', c: '#cf9a3a', d: '#efc25f', e: '#ffe09a', f: '#fff4d0' },
    midnight: { a: '#15172e', b: '#262a52', c: '#3b4280', d: '#5560a8', e: '#8d98d8', f: '#ccd4ff' },
    bubblegum: { a: '#5a1f3d', b: '#8f3560', c: '#c45384', d: '#e87ba6', e: '#ffaecb', f: '#ffdfec' },
    walnut: { a: '#2c1810', b: '#4b2a18', c: '#6d4126', d: '#8c5832', e: '#b57f4d', f: '#d9ab78', finish: 'wood' },
    clear: { a: '#24505c', b: '#3f7f8c', c: '#78b3bd', d: '#a9d6da', e: '#d6f0ef', f: '#ffffff', finish: 'clear' },
    gold: { a: '#5a390d', b: '#8f5d17', c: '#c98a26', d: '#efb63f', e: '#ffdf82', f: '#fffbe0', finish: 'gold' },
  });

  // [main, bright, dim, glass, glow behind the face]
  const GLASS = Object.freeze({
    amber: ['#ffc45c', '#fff0c0', '#8a5a1c', '#26160c', '#43280f'],
    mint: ['#7cf2b8', '#e0fff0', '#2f8a63', '#0b1f17', '#143a2a'],
    coral: ['#ff9678', '#ffe5dd', '#a34a34', '#250f0b', '#451c14'],
    ice: ['#84d9ff', '#e5f7ff', '#3a7ba3', '#0a1826', '#13304a'],
    paper: ['#f5efe4', '#ffffff', '#8f877a', '#1c1814', '#332d26'],
    grape: ['#d3a4ff', '#f6eaff', '#7a4fb0', '#190f26', '#33204c'],
  });

  const api = { SHELLS, GLASS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipLooks = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/extras.js */
// What addons add to Kip's wardrobe (api.kip.addCosmetics): things he wears and things for his room.
// A picture is data, never code: rows of colour keys, checked here and painted by PolyKit like his own pixel art. The
// wardrobe keeps what is on under the piece's full id ("<addon>:<id>"), so it comes back when a missing addon does.
(function (root) {
  'use strict';
  const pixel = () => root.PolyKitKipPixel || require('./pixel.js'); // only to paint: the checks run without it

  /**
   * Where a piece goes, and the most pixels its picture may have. One Kip pixel is one pixel of the picture.
   * overlap: how far a worn piece comes down over the top of his head, unless it says so itself.
   */
  const SPOTS = Object.freeze({
    head: { room: false, w: 80, h: 44, overlap: 2 },
    ears: { room: false, w: 112, h: 60, overlap: 42 },
    face: { room: false, w: 54, h: 40 },
    desk: { room: true, w: 48, h: 48 },
    garland: { room: true, w: 100, h: 28 },
  });
  const PUFFS = Object.freeze(['heart', 'note', 'confetti']);
  const LIMITS = Object.freeze({ pieces: 24, frames: 24, colors: 32, loop: 64, minMs: 60, maxMs: 4000 });
  const JOY_MS = 1600; // how long the `pressed` frames play
  const PACK_CHARS = 18 * 1024; // what desktop Kip's window is sent at most
  const HOVER = '#ffe9b0';

  const list = []; // every piece, in the order it was added
  const byId = new Map();

  // ---- checking ----------------------------------------------------------------------------------------------------
  function checkLoop(raw, name, count, fallback) {
    if (raw === undefined || raw === null) return fallback;
    if (!Array.isArray(raw) || !raw.length || raw.length > LIMITS.loop) throw new Error(`picture.${name} needs 1 to ${LIMITS.loop} frame numbers`);
    for (const n of raw) if (!Number.isInteger(n) || n < 0 || n >= count) throw new Error(`picture.${name} names frame ${n}, but the frames are 0 to ${count - 1}`);
    return [...raw];
  }

  /** A checked copy of a picture. Throws a sentence that says what is wrong with it. */
  function checkPicture(raw, spot) {
    if (!raw || typeof raw !== 'object') throw new Error('a picture is needed: { width, height, colors, frames }');
    const most = SPOTS[spot];
    const { width, height } = raw;
    if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw new Error('picture.width and picture.height are whole pixels, 1 or more');
    if (width > most.w || height > most.h) throw new Error(`a picture for "${spot}" is at most ${most.w} x ${most.h} pixels, this one is ${width} x ${height}`);
    const colors = {};
    const keys = Object.keys(raw.colors && typeof raw.colors === 'object' ? raw.colors : {});
    if (!keys.length || keys.length > LIMITS.colors) throw new Error(`picture.colors needs 1 to ${LIMITS.colors} colours`);
    for (const key of keys) {
      if (key.length !== 1 || key === '.' || /\s/.test(key)) throw new Error(`picture.colors: "${key}" is not one character ("." is an empty pixel)`);
      if (!/^#[0-9a-f]{6}$/i.test(raw.colors[key])) throw new Error(`picture.colors.${key} must look like #ff8470`);
      colors[key] = raw.colors[key].toLowerCase();
    }
    if (!Array.isArray(raw.frames) || !raw.frames.length || raw.frames.length > LIMITS.frames) throw new Error(`picture.frames needs 1 to ${LIMITS.frames} frames`);
    const frames = raw.frames.map((frame, i) => {
      const rows = String(frame).split('\n');
      if (rows.length !== height) throw new Error(`frame ${i} has ${rows.length} rows, not ${height}`);
      rows.forEach((row, y) => {
        if (row.length !== width) throw new Error(`frame ${i}, row ${y} has ${row.length} pixels, not ${width}`);
        for (const key of row) if (key !== '.' && !Object.hasOwn(colors, key)) throw new Error(`frame ${i}, row ${y} uses "${key}", which is not in picture.colors`);
      });
      return rows.join('\n');
    });
    const ms = raw.ms === undefined ? 420 : Number(raw.ms);
    if (!(ms >= LIMITS.minMs && ms <= LIMITS.maxMs)) throw new Error(`picture.ms is ${LIMITS.minMs} to ${LIMITS.maxMs}, how long each frame stays`);
    return {
      width, height, colors, frames, ms,
      loop: checkLoop(raw.loop, 'loop', frames.length, frames.map((_, i) => i)),
      night: checkLoop(raw.night, 'night', frames.length, null),
      pressed: checkLoop(raw.pressed, 'pressed', frames.length, null),
    };
  }

  const WORDS = { name: 40, description: 140, line: 160, label: 60 }; // the most letters of each
  /** The words of a piece that were given, tidied. */
  function checkWords(def, tidy) {
    const out = {};
    for (const [key, max] of Object.entries(WORDS)) if (def[key] !== undefined) out[key] = tidy(String(def[key])).replace(/\s+/g, ' ').replace(/ ,/g, ',').trim().slice(0, max);
    if (out.name === '') throw new Error('a name is needed');
    return out;
  }

  /** null (it is his at once), { level } or { hint, when }. */
  function checkUnlock(raw) {
    if (raw === undefined || raw === null) return null;
    if (raw.level !== undefined) {
      if (!Number.isInteger(raw.level) || raw.level < 2 || raw.level > 50) throw new Error('unlock.level is a level from 2 to 50');
      return { level: raw.level };
    }
    const hint = String(raw.hint || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!hint || typeof raw.when !== 'function') throw new Error('unlock is { level }, or { hint, when() } for something that is found');
    return { hint, when: raw.when };
  }

  /** What an addon gave, checked and ready for add(). Throws a sentence that names the piece and what is wrong. */
  function checkPiece(def, { addonId, from = '', tidy = (text) => text }) {
    const id = String(def?.id || '');
    try {
      if (!/^[a-z][a-z0-9-]{0,39}$/.test(id)) throw new Error('id must be lower-case letters, digits and dashes');
      const { spot, overlap, puff, onPress } = def;
      if (!Object.hasOwn(SPOTS, String(spot))) throw new Error(`spot is one of: ${Object.keys(SPOTS).join(', ')}`);
      if (overlap !== undefined && (SPOTS[spot].overlap === undefined || !Number.isInteger(overlap) || overlap < 0 || overlap > SPOTS[spot].h)) throw new Error('overlap is for "head" and "ears", in whole pixels, no more than the picture may be high');
      if (puff !== undefined && (spot !== 'desk' || !PUFFS.includes(puff))) throw new Error(`puff is for "desk", one of: ${PUFFS.join(', ')}`);
      if (onPress !== undefined && (spot !== 'desk' || typeof onPress !== 'function')) throw new Error('onPress is a function, for "desk"');
      const words = { name: '', description: '', line: '', label: '', ...def };
      return {
        id: `${addonId}:${id}`, addonId, from, spot, puff, ...checkWords(words, tidy),
        overlap: overlap ?? SPOTS[spot].overlap,
        unlock: checkUnlock(def.unlock),
        picture: checkPicture(def.picture, spot),
        onPress: onPress && (() => {
          try {
            onPress();
          } catch (err) {
            console.error(`[addons] ${addonId} Kip cosmetic ${id}:`, err);
          }
        }),
      };
    } catch (err) {
      throw new Error(`Kip cosmetic "${id}": ${err.message}`);
    }
  }

  /** The checked changes of an update: any of the words and the picture. */
  function checkPatch(piece, patch, tidy = (text) => text) {
    try {
      return { ...checkWords(patch, tidy), ...(patch.picture ? { picture: checkPicture(patch.picture, piece.spot) } : {}) };
    } catch (err) {
      throw new Error(`Kip cosmetic "${piece.id.split(':')[1]}": ${err.message}`);
    }
  }

  // ---- drawing -----------------------------------------------------------------------------------------------------
  /** A frame as a canvas, painted the first time it is needed. */
  function frameOf(piece, n) {
    piece.painted ??= [];
    if (!piece.painted[n]) {
      const { G, canvas } = pixel();
      const c = canvas(piece.picture.width, piece.picture.height);
      new G(c.getContext('2d'), piece.picture.colors).grid(0, 0, piece.picture.frames[n]);
      piece.painted[n] = c;
    }
    return piece.painted[n];
  }

  /** The frame to show now. With less motion, the first one of whatever is going on. */
  function frameNow({ picture }, { t = 0, still = false, night = false, joy = 0 } = {}) {
    let frames = picture.loop;
    if (night && picture.night) frames = picture.night;
    if (joy > 0 && picture.pressed) return picture.pressed[still ? 0 : Math.floor((JOY_MS - joy) / picture.ms) % picture.pressed.length];
    return frames[still ? 0 : Math.floor(t / picture.ms) % frames.length];
  }

  const imageOf = (piece, now) => frameOf(piece, frameNow(piece, now));

  /** The rim around a room piece while the pointer is on it. Drawn at x - 1, y - 1. */
  function rimOf(piece, now) {
    const n = frameNow(piece, now);
    piece.rims ??= [];
    if (!piece.rims[n]) {
      const { canvas } = pixel();
      const [w, h] = [piece.picture.width, piece.picture.height];
      const flat = canvas(w, h);
      const f = flat.getContext('2d');
      f.drawImage(frameOf(piece, n), 0, 0);
      f.globalCompositeOperation = 'source-in';
      f.fillStyle = HOVER;
      f.fillRect(0, 0, w, h);
      const out = canvas(w + 2, h + 2);
      for (const [x, y] of [[0, 1], [2, 1], [1, 0], [1, 2]]) out.getContext('2d').drawImage(flat, x, y);
      piece.rims[n] = out;
    }
    return piece.rims[n];
  }

  /** A worn piece, in the shape of the pieces in wear.js. */
  function wearable(piece) {
    const { spot } = piece;
    const at = (k) => ({ t: k.t, still: k.still });
    if (spot === 'face') return { slot: spot, face: (g, [l, r], y, k) => g.img(imageOf(piece, at(k)), (l + r) / 2 - piece.picture.width / 2 + 0.5, y - piece.picture.height / 2) };
    return { slot: spot, draw: (g, cx, top, k) => g.img(imageOf(piece, at(k)), cx - Math.floor(piece.picture.width / 2), top + piece.overlap - piece.picture.height) };
  }

  // ---- the list ----------------------------------------------------------------------------------------------------
  /** def: what checkPiece gave. */
  function add(def) {
    if (byId.has(def.id)) throw new Error(`Kip already has a piece called "${def.id}"`);
    const piece = { version: 1, ...def };
    piece.worn = SPOTS[def.spot].room ? null : wearable(piece);
    list.push(piece);
    byId.set(piece.id, piece);
    return piece;
  }

  /** New words or a new picture for a piece, wherever it is. */
  function update(piece, patch) {
    Object.assign(piece, patch, { version: piece.version + 1 });
    if (patch.picture) Object.assign(piece, { painted: null, rims: null });
  }

  function remove(piece) {
    const at = list.indexOf(piece);
    if (at < 0) return;
    list.splice(at, 1);
    byId.delete(piece.id);
  }

  const get = (id) => byId.get(id) || null;
  const isRoom = (piece) => SPOTS[piece.spot].room;
  const all = () => [...list];
  const inRoom = () => list.filter(isRoom);

  /** Whether a piece is Kip's at this level. */
  function earned(piece, level) {
    const { unlock } = piece;
    if (!unlock) return true;
    if (unlock.level) return unlock.level <= level;
    try {
      return Boolean(unlock.when());
    } catch (err) {
      console.error(`[addons] ${piece.addonId} Kip cosmetic ${piece.id}:`, err);
      return false;
    }
  }

  /** { id: { id, name, earned(level) } } like the tables in data.js, for the pieces `test` says yes to. */
  function table(test) {
    return Object.fromEntries(list.filter(test).map((p) => [p.id, { id: p.id, name: p.name, earned: (level) => earned(p, level) }]));
  }

  /** What the wardrobe says about a piece, in the shape of an unlock in data.js. */
  function info(id) {
    const p = get(id);
    if (!p) return undefined;
    const from = p.from ? ` From ${p.from}.` : '';
    return { id, category: 'cosmetic', name: p.name, desc: `${p.description}${from}`.trim(), line: p.line, level: p.unlock?.level, hint: p.unlock?.hint };
  }

  /** Changes when a piece is added, changed, removed or earned. */
  const stamp = (level) => list.map((p) => `${p.id}.${p.version}.${Number(earned(p, level))}`).join(' ');

  // ---- desktop Kip -------------------------------------------------------------------------------------------------
  /** The worn pieces as plain data, for the window he has on the desktop. */
  function pack(accessories = {}) {
    const worn = list.filter((p) => !isRoom(p) && accessories[p.id]).map(({ id, spot, overlap, picture }) => ({ id, spot, overlap, picture }));
    if (JSON.stringify(worn).length <= PACK_CHARS) return worn;
    return worn.map((p) => ({ ...p, picture: { ...p.picture, frames: p.picture.frames.slice(0, 1), loop: [0], night: undefined, pressed: undefined } }));
  }

  /** In that window: these pieces and no others. */
  function show(pieces) {
    for (const piece of all()) if (!pieces.some((p) => p.id === piece.id)) remove(piece);
    for (const { id, spot, overlap, picture } of pieces) {
      if (!SPOTS[spot] || SPOTS[spot].room) continue;
      const have = get(id);
      const text = JSON.stringify(picture);
      if (have?.text === text) continue;
      if (have) remove(have);
      add({ id, spot, overlap, text, picture: checkPicture(JSON.parse(text), spot) });
    }
  }

  const api = { SPOTS, LIMITS, JOY_MS, checkPicture, checkPiece, checkPatch, imageOf, rimOf, add, update, remove, get, all, inRoom, isRoom, earned, table, info, stamp, pack, show };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipExtras = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/wear.js */
// Kip's wardrobe. Every piece draws itself on his body: `g` is the sprite's pixels, `cx` the middle of his top edge,
// `top` that edge, `k` Kip himself (for his spring tassel, his clock and his mood). Hats splay his antennas.
(function (root) {
  'use strict';
  const Extras = root.PolyKitKipExtras || require('./extras.js');

  // Kit's coat (scripts/kip-art/kit.px.js).
  const FUR = { body: '#dc9550', light: '#f3bd7c', inner: '#c9705a' };

  /** A tapering tube along a curve, one ink pass and one colour pass, so it can never come apart. Nothing goes below `floor`. */
  function tube(g, points, floor, colour) {
    g.x.save();
    g.x.beginPath();
    g.x.rect(-60, -80, 400, 80 + floor);
    g.x.clip();
    for (const [x, y, r] of points) g.circ(x, y, r + 1, 'k');
    points.forEach(([x, y, r], i) => g.circ(x, y, r, colour(i / (points.length - 1), i)));
    g.x.restore();
  }

  function dome(g, cx, top, w, h, paint) {
    for (let j = 0; j < h; j += 1) {
      const half = Math.round(Math.sqrt(1 - (j / (h + 0.5)) ** 2) * w);
      g.rect(cx - half - 1, top - j, half * 2 + 3, 1, 'k');
      if (j < h - 1) paint(half, j);
    }
  }

  const WEAR = {
    glasses: {
      slot: 'face',
      // On the glass: round brass frames that follow his eyes.
      face(g, eyes, look) {
        const [l, r] = eyes;
        for (const x of [l, r]) {
          for (const [dx, dy, w, h] of [[-4, -8, 9, 1], [-4, 8, 9, 1], [-8, -4, 1, 9], [8, -4, 1, 9]]) g.rect(x + dx, look + dy, w, h, 'r');
          for (const [dx, dy] of [[-7, -6], [-6, -7], [-5, -8], [7, -6], [6, -7], [5, -8], [-7, 6], [-6, 7], [-5, 8], [7, 6], [6, 7], [5, 8], [-8, -5], [8, -5], [-8, 5], [8, 5]]) g.px(x + dx, look + dy, 'r');
          g.px(x - 5, look - 5, 'W');
          g.px(x - 4, look - 6, 'W');
        }
        g.rect(l + 9, look - 2, r - l - 17, 1, 'r');
      },
    },
    headphones: {
      slot: 'ears',
      draw(g, cx, top) {
        const reach = 47;
        for (let x = -reach; x <= reach; x += 1) {
          const y = top + 20 - Math.sqrt(1 - (x / (reach + 0.5)) ** 2) * 25;
          g.rect(cx + x, y - 1, 1, 6, 'k');
          g.rect(cx + x, y, 1, 1, 'F');
          g.rect(cx + x, y + 1, 1, 2, 'E');
          g.rect(cx + x, y + 3, 1, 1, 'D');
        }
        for (const x of [cx - 49, cx + 39]) {
          g.rr(x, top + 17, 10, 25, 3, 'k');
          g.rr(x + 1, top + 18, 8, 23, 3, 'r');
          g.rect(x + 3, top + 23, 4, 13, 'q');
          g.vline(x + 2, top + 20, 17, 's');
        }
      },
    },
    nightcap: {
      slot: 'head',
      draw(g, cx, top, k) {
        // One curve from the brim, up, over and down to the bobble. The end sways a little.
        const sway = k.still ? 0 : Math.sin(k.t / 700) * 1.6 + k.tas.a * 3;
        const points = [];
        for (let i = 0; i <= 26; i += 1) {
          const u = i / 26;
          const x = cx - 1 + u * u * 24 + u * 4;
          const y = top - 6 - Math.sin(Math.min(1, u * 1.25) * Math.PI * 0.78) * 17 + u * u * 13;
          points.push([x + sway * u * u, y, Math.max(1, Math.round(9 * (1 - u) ** 0.85))]);
        }
        tube(g, points, top, (u) => (Math.floor(u * 9) % 2 ? 'Z' : 'z'));
        for (const [x, y, r] of points.slice(1, 15)) if (r > 3) g.px(x - r + 2, y - 1, 'X');
        const [bx, by] = points[points.length - 1];
        g.circ(bx + 1, by + 3, 4, 'k');
        g.circ(bx + 1, by + 3, 3, 'W');
        g.px(bx + 2, by + 5, 'S');
        g.px(bx + 3, by + 4, 'S');
        // the brim, which sits on his head
        g.rr(cx - 14, top - 6, 29, 9, 4, 'k');
        g.rr(cx - 13, top - 5, 27, 7, 3, 'W');
        g.hline(cx - 11, top + 1, 23, 'S');
        for (let x = cx - 9; x < cx + 12; x += 5) g.px(x, top - 2, 'S');
      },
    },
    grad_cap: {
      slot: 'head',
      draw(g, cx, top, k) {
        g.rect(cx - 11, top - 7, 23, 9, 'k');
        g.rect(cx - 10, top - 7, 21, 8, 'D');
        g.rect(cx - 10, top - 7, 5, 8, 'E');
        g.rect(cx - 10, top - 1, 21, 1, 'q');
        for (let j = -5; j <= 5; j += 1) { const w = (5 - Math.abs(j)) * 5 + 2; g.rect(cx - w - 1, top - 11 + j, w * 2 + 3, 1, 'k'); }
        for (let j = -4; j <= 4; j += 1) { const w = (4 - Math.abs(j)) * 5 + 2; g.rect(cx - w, top - 11 + j, w * 2 + 1, 1, j < 0 ? 'F' : 'E'); }
        g.hline(cx - 1, top - 11, 3, 's');
        g.line(cx, top - 11, cx + 19, top - 10, 'r');
        const swing = Math.round(k.tas.a * 3);
        g.line(cx + 19, top - 10, cx + 19 + swing, top - 4, 'r');
        g.rect(cx + 17 + swing, top - 4, 5, 6, 'k');
        g.rect(cx + 18 + swing, top - 4, 3, 5, 's');
      },
    },
    propeller: {
      slot: 'head',
      draw(g, cx, top, k) {
        dome(g, cx, top, 13, 10, (half, j) => {
          g.rect(cx - half, top - j, half, 1, 'x');
          g.rect(cx, top - j, half + 1, 1, 'Z');
          g.rect(cx - Math.round(half / 3), top - j, Math.round(half / 1.5), 1, 's');
        });
        g.hline(cx - 13, top - 1, 27, 'b');
        g.rect(cx - 1, top - 14, 3, 5, 'k');
        g.vline(cx, top - 13, 4, 'r');
        const w = k.still ? 13 : Math.round(Math.abs(Math.cos(k.t / (k.t < k.spinUntil ? 40 : 170))) * 13 + 1);
        g.rect(cx - w - 1, top - 17, w * 2 + 3, 4, 'k');
        g.rect(cx - w, top - 16, w, 2, 'h');
        g.rect(cx + 1, top - 16, w, 2, 'Y');
        g.rect(cx - 1, top - 17, 3, 4, 'k');
        g.vline(cx, top - 16, 2, 's');
      },
    },
    party: {
      slot: 'head',
      draw(g, cx, top) {
        for (let j = 0; j < 19; j += 1) {
          const half = Math.floor((19 - j) * 0.55);
          g.rect(cx - half - 1, top - j, half * 2 + 3, 1, 'k');
          if (!j) continue;
          // stripes lean, so it reads as a cone
          for (let x = -half; x <= half; x += 1) g.px(cx + x, top - j, ['h', 'h', 'h', 's', 's', 's', 'Z', 'Z', 'Z'][(((j * 2 - x) % 9) + 9) % 9]);
          if (half > 2) g.px(cx + half, top - j, 'b');
        }
        g.circ(cx, top - 20, 4, 'k');
        g.circ(cx, top - 20, 3, 'W');
        g.px(cx + 1, top - 18, 'S');
        g.px(cx + 2, top - 19, 'S');
      },
    },
    beanie: {
      slot: 'head',
      draw(g, cx, top) {
        dome(g, cx, top - 3, 15, 13, (half, j) => {
          g.rect(cx - half, top - 3 - j, half * 2 + 1, 1, j % 6 < 3 ? 'x' : 'c');
          for (let x = -half + (j % 2); x <= half; x += 4) g.px(cx + x, top - 3 - j, 'b');
        });
        g.rr(cx - 17, top - 6, 35, 9, 3, 'k');
        g.rr(cx - 16, top - 5, 33, 7, 2, 'r');
        for (let x = cx - 14; x < cx + 17; x += 3) g.vline(x, top - 4, 5, 'q');
        g.hline(cx - 14, top - 5, 29, 's');
        g.circ(cx, top - 18, 4, 'k');
        g.circ(cx, top - 18, 3, 'W');
        g.px(cx - 1, top - 19, 'Y');
        g.px(cx + 1, top - 17, 'S');
      },
    },
    wizard: {
      slot: 'head',
      draw(g, cx, top, k) {
        const points = [];
        for (let i = 0; i <= 24; i += 1) { const u = i / 24; points.push([cx + Math.sin(u * 2.2) * 5 * u - u * u * 13, top - 5 - u * 24 + u * u * 5, Math.max(1, Math.round(10 * (1 - u)))]); }
        tube(g, points, top - 1, () => 'L');
        for (const [x, y, r] of points.slice(0, 18)) if (r > 2) { g.px(x + r - 1, y, 'M'); g.px(x - r + 1, y, 'K'); }
        const twinkle = Math.floor(k.t / 400) % 3;
        [[-3, -9], [4, -13], [-1, -19]].forEach(([x, y], i) => { g.px(cx + x, top + y, 's'); if (i === twinkle) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) g.px(cx + x + dx, top + y + dy, 'Y'); });
        g.ell(cx, top - 1, 23, 4, 'k');
        g.ell(cx, top - 1, 22, 3, 'M');
        g.ell(cx, top - 2, 20, 2, 'L');
        g.rect(cx - 10, top - 7, 21, 4, 'q');
        g.hline(cx - 10, top - 7, 21, 'r');
        g.rect(cx - 2, top - 8, 5, 6, 's');
        g.rect(cx - 1, top - 6, 3, 2, 'q');
      },
    },
    crown: {
      slot: 'head',
      draw(g, cx, top, k) {
        g.grid(cx - 13, top - 14, [
          '.k...........k...........k.', 'kYk.........kYk.........kYk', 'kskk.......kkskk.......kksk', '.krrk.....krrsrrk.....krrk.', '.krrrk...krrrsrrrk...krrrk.', '.krrrrk.krrrrsrrrrk.krrrrk.',
          '.krrrrrkrrrrrsrrrrrkrrrrrk.', '.krrrrrrrrrrrsrrrrrrrrrrrk.', '.kssssssssssssssssssssssk..', '.krrrrrrrrrrrrrrrrrrrrrrrk.', '.krrhhrrrrrrZZZrrrrrrhhrrk.', '.krrhxrrrrrrZzzrrrrrrhxrrk.', '.kqqqqqqqqqqqqqqqqqqqqqqqk.', '..kkkkkkkkkkkkkkkkkkkkkkk..',
        ].join('\n'));
        const glint = Math.floor(k.t / 180) % 14;
        if (glint < 5 && !k.still) g.vline(cx - 9 + glint * 4, top - 5, 3, 'Y');
      },
    },
    // Found, not levelled up to (see SECRETS in data.js).
    fox_ears: {
      slot: 'head',
      draw(g, cx, top) {
        for (const side of [-1, 1]) {
          for (let j = 0; j < 20; j += 1) {
            const half = Math.floor((20 - j) * 0.45);
            const x = cx + side * (18 + j * 0.4);
            g.rect(x - half - 1, top - j, half * 2 + 3, 1, 'k');
            if (j > 17) continue;
            g.rect(x - half, top - j, half * 2 + 1, 1, FUR.body);
            if (half > 2 && j < 14) g.rect(x - half + 3, top - j, half * 2 - 5, 1, FUR.inner);
            g.px(x - half, top - j, FUR.light);
          }
        }
        for (let x = -24; x <= 24; x += 1) {
          const y = top + 1 - Math.sqrt(1 - (x / 25) ** 2) * 3;
          g.rect(cx + x, y - 1, 1, 3, 'k');
          g.px(cx + x, y, FUR.light);
        }
      },
    },
    tomato: {
      slot: 'head',
      draw(g, cx, top) {
        g.ell(cx, top - 6, 16, 9, 'k');
        g.ell(cx, top - 6, 15, 8, 'x');
        g.ell(cx - 5, top - 9, 6, 3, 'h');
        g.hline(cx - 8, top - 11, 4, 'f');
        for (const x of [-9, 8]) g.vline(cx + x, top - 8, 8, 'c');
        g.grid(cx - 7, top - 18, '......kkk......\n......kGk......\n..kk.kkGkk.kk..\n.kHGkGGGGGkGHk.\n.kkGGGGHGGGGkk.\n...kGGkkkGGk...\n...kkk...kkk...');
      },
    },
    headband: {
      slot: 'head',
      draw(g, cx, top, k) {
        g.rect(cx - 41, top + 2, 83, 7, 'k');
        g.rect(cx - 41, top + 3, 83, 5, 'W');
        g.rect(cx - 41, top + 5, 83, 1, 'x');
        g.hline(cx - 41, top + 7, 83, 'S');
        g.circ(cx, top + 5, 4, 'k');
        g.circ(cx, top + 5, 3, 'x');
        g.px(cx - 1, top + 4, 'h');
        const flap = k.still ? 0 : Math.sin(k.t / 160) * 2 + k.tas.a * 4;
        for (const [dy, dx] of [[4, 11], [8, 8]]) { g.line(cx + 41, top + 5, cx + 41 + dx, top + dy + flap + 2, 'k', 4); g.line(cx + 41, top + 5, cx + 41 + dx, top + dy + flap + 2, 'W', 2); }
      },
    },
  };

  /** The green shade he puts on to focus. Not an unlock: he always has it. */
  function eyeshade(g, cx, top) {
    g.rr(cx - 37, top - 3, 75, 7, 2, 'k');
    g.rect(cx - 36, top - 2, 73, 4, 'q');
    g.hline(cx - 34, top - 2, 60, 'r');
    g.rr(cx - 34, top + 2, 69, 7, 3, 'k');
    g.rr(cx - 33, top + 2, 67, 6, 3, 'g');
    g.rect(cx - 31, top + 2, 63, 3, 'G');
    g.hline(cx - 28, top + 3, 22, 'H');
    g.hline(cx - 3, top + 3, 4, 'H');
  }

  /** A piece by its id: his own, or one an addon added (extras.js). */
  const pieceOf = (id) => WEAR[id] || Extras.get(id)?.worn || null;

  /** Where on his body a piece goes, or '' for one that is not here. */
  const slotOf = (id) => pieceOf(id)?.slot || '';

  /** Every piece he could wear, his own first. */
  const wearIds = () => [...Object.keys(WEAR), ...Extras.all().filter((p) => p.worn).map((p) => p.id)];

  const HEAD_IDS = Object.freeze(Object.keys(WEAR).filter((id) => WEAR[id].slot === 'head'));

  /** The pieces worn, one per slot, from the saved { id: true } map. */
  function outfit(accessories = {}) {
    const on = { head: null, ears: null, face: null };
    for (const id of wearIds()) if (accessories && accessories[id]) on[pieceOf(id).slot] = id;
    return on;
  }

  /** The accessories map after putting `id` on or taking it off. One piece per place on his body. */
  function wearing(accessories, id, on) {
    const next = { ...accessories };
    if (on) for (const other of wearIds()) if (pieceOf(other).slot === pieceOf(id).slot) next[other] = false;
    next[id] = on;
    return next;
  }

  const api = { WEAR, HEAD_IDS, pieceOf, slotOf, wearIds, outfit, wearing, eyeshade };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipWear = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/faces.js */
// Kip's faces. FACES lists every expression as eyes, mouth, cheeks, antennas and marks; drawFace paints one on his
// glass. A narrow region (he is tucked behind a screen edge) gets smaller eyes instead of a cropped face.
(function (root) {
  'use strict';
  const { ICON, clamp } = root.PolyKitKipPixel || require('./pixel.js');

  const GLASS_W = 54;
  const GLASS_H = 40;

  // Eyes that are pictures: rows, then an offset. p = the glass colour, H = its bright shade, h f = heart colours.
  const EYES = {
    happy: ['...ppppp...\n.ppppppppp.\nppppppppppp\npppp...pppp\nppp.....ppp\npp.......pp', 0, 1],
    shut: ['pp.......pp\nppp.....ppp\npppp...pppp\n.ppppppppp.\n...ppppp...', 0, 3],
    heart: ['.hhh...hhh.\nhfhhh.hhhhh\nhfhhhhhhhhh\nhhhhhhhhhhh\nhhhhhhhhhhh\n.hhhhhhhhh.\n..hhhhhhh..\n...hhhhh...\n....hhh....\n.....h.....', 0, 0],
    star: ['.....p.....\n....ppp....\n....pHp....\npppppHppppp\n.pppHHHppp.\n..ppppppp..\n..ppppppp..\n.pppp.pppp.\n.ppp...ppp.\n.p.......p.', 0, 0],
    gt: ['ppp.....\n.pppp...\n...pppp.\n.....ppp\n...pppp.\n.pppp...\nppp.....', 0, 0],
    lt: ['.....ppp\n...pppp.\n.pppp...\nppp.....\n.pppp...\n...pppp.\n.....ppp', 0, 0],
    swirl: ['..ppppp..\n.p.....p.\np..ppp..p\np.p...p.p\np.p.p.p.p\np.p..pp.p\np..p....p\n.p..ppppp\n..p......', 0, 0],
  };
  const EYES_SMALL = {
    happy: '..pppp..\n.pppppp.\nppp..ppp\npp....pp',
    shut: 'pp....pp\nppp..ppp\n.pppppp.\n..pppp..',
    heart: '.hh..hh.\nhfhhhhhh\nhhhhhhhh\nhhhhhhhh\n.hhhhhh.\n..hhhh..\n...hh...',
    star: '...pp...\n...pp...\npppHHppp\n.ppHHpp.\n..pppp..\n.pppppp.\n.pp..pp.',
    gt: 'ppp....\n.pppp..\n...pppp\n.....pp\n...pppp\n.pppp..\nppp....',
    lt: '....ppp\n..pppp.\npppp...\npp.....\npppp...\n..pppp.\n....ppp',
    swirl: '.pppppp.\npp....pp\np..pp..p\np.p..p.p\np.p.pp.p\np..p...p\npp...ppp\n.ppppp..',
    half: 'pppppppp\npppppppp\npppppppp\npppppppp\n.pppppp.',
  };
  const MOUTHS = {
    smile: 'pp.........pp\nppp.......ppp\n.ppppppppppp.\n..ppppppppp..',
    soft: 'pp.....pp\n.ppppppp.\n..ppppp..',
    open: 'ppppppppppppp\nppppppppppppp\n.pbbbbbbbbbp.\n.ppbhhhhhbpp.\n..pphhhhhpp..\n....ppppp....',
    o: '.pppp.\npppppp\nppbbpp\nppbbpp\npppppp\n.pppp.',
    yawn: '..pppppp..\n.pppppppp.\nppbbbbbbpp\nppbbbbbbpp\nppbbbbbbpp\npphhhhhhpp\n.pphhhhpp.\n..pppppp..',
    flat: 'ppppppppp\nppppppppp',
    tiny: 'ppppp\n.ppp.',
    smirk: '.........pp\n........ppp\npppppppppp.\n.pppppppp..',
    frown: '..ppppppp..\n.ppppppppp.\nppp.....ppp\npp.......pp',
    wobble: '..pp....pp...\n.pppp..pppp..\npp..pppp..ppp\n.....pp....p.',
    snout: 'p....p....p\npp..ppp..pp\n.pppp.pppp.\n..pp...pp..',
    tongue: 'pp.........pp\n.ppppppppppp.\n..pppphhhhp..\n......hfhh...\n.......hh....',
  };
  const TALK = ['tiny', 'o', 'soft', 'open'];
  const MOUTH_INSIDE = '#5a1c14';

  const face = (eyes, mouth, cheeks, ears, mark) => ({ eyes: Array.isArray(eyes) ? eyes : [eyes, eyes], mouth, cheeks, ears: Array.isArray(ears) ? ears : [ears, ears], mark });
  // ears: where his antennas rest. 0 points up, 1 droops, 1.5 hangs.
  const FACES = Object.freeze({
    calm: face('open', 'soft', false, 0.3),
    happy: face('happy', 'open', true, 0.12),
    smile: face('open', 'smile', true, 0.2),
    love: face('heart', 'open', true, 0.15, 'hearts'),
    star: face('star', 'open', true, 0.02, 'sparkle'),
    proud: face('happy', 'smirk', true, 0.1),
    shiny: face('shiny', 'soft', true, 0.75),
    wink: face(['open', 'happy'], 'smirk', true, [0.2, 0.55]),
    cheeky: face(['happy', 'open'], 'tongue', true, [0.1, 0.5]),
    smug: face('half', 'smirk', false, 0.35),
    focus: face('focus', 'flat', false, 0.5),
    think: face('up', 'tiny', false, [0.2, 0.8], 'dots'),
    curious: face(['wide', 'open'], 'tiny', false, [0.05, 0.65]),
    confused: face(['wide', 'half'], 'wobble', false, [0.1, 1.1], 'quest'),
    wow: face('wide', 'o', false, -0.05, 'bang'),
    worry: face('sad', 'wobble', false, 0.9, 'sweat'),
    sad: face('sad', 'frown', false, 1.3),
    sleepy: face('half', 'tiny', false, 1.1),
    yawn: face('shut', 'yawn', false, 1),
    asleep: face('shut', 'tiny', false, 1.5, 'zzz'),
    side: face('side', 'flat', false, 0.4),
    squeeze: face(['gt', 'lt'], 'wobble', true, 0.9),
    whee: face(['gt', 'lt'], 'open', true, 0),
    dizzy: face('swirl', 'wobble', false, [1.2, 0.3]),
    ow: face(['gt', 'open'], 'wobble', false, [0.9, 0.3]),
    snug: face('happy', 'snout', true, 0.15),
    cool: face('shades', 'smirk', false, 0.3),
    gasp: face('wide', 'yawn', true, -0.1, 'sparkle'),
  });

  // The names api.kip.expressions() has always offered, and the face each one is now.
  const NAMED = Object.freeze({
    due_study: 'calm', chill_headphones: 'cool', exam_coffee: 'focus', urgent_sweat: 'worry', addon_warn: 'worry', late_sleep: 'asleep',
    wink: 'wink', surprised: 'wow', glitch: 'dizzy', love: 'love', flustered: 'squeeze', pomodoro_focus: 'focus', pomodoro_break: 'smile',
    pomodoro_done: 'happy', exam_crunch: 'focus', streak_fire: 'star', victory_stars: 'star', morning_yawn: 'yawn', morning_bright: 'happy',
    afternoon_tea: 'smile', weekend_shades: 'cool', in_class_notes: 'think', class_soon: 'curious', addon_alert: 'wow', addon_ok: 'smile',
    addon_milestone: 'star', caffeine_wired: 'gasp', inbox_mail: 'curious', rainy_cozy: 'snug', starry_dream: 'shiny', sunset_glow: 'shiny',
    lamp_dark_glow: 'sleepy', deep_think: 'think', dizzy_poke: 'dizzy', smug_coder: 'smug', level_up_party: 'whee', starry_eyed: 'star',
    artisan_sip: 'proud', scholar_wink: 'wink', vibing_beats: 'snug',
  });

  /** A face id from a face id or one of the older expression names. */
  const faceFor = (name, fallback = 'calm') => (FACES[name] ? name : NAMED[name] || fallback);

  const size = (rows) => ({ w: rows.indexOf('\n') < 0 ? rows.length : rows.indexOf('\n'), h: rows.split('\n').length });

  function centred(g, rows, cx, cy, map) {
    const { w, h } = size(rows);
    g.grid(cx - (w >> 1), cy - (h >> 1), rows, map);
  }

  /** One full-size eye. `side` is -1 left, 1 right; `open` 0 to 1 while he blinks. */
  function drawEye(g, type, cx, cy, side, view) {
    const [ink, bright, dim, glass] = view.colours;
    const { open } = view;
    if (open < 0.35 && !['happy', 'shut', 'gt', 'lt'].includes(type)) return g.rect(cx - 5, cy + 1, 10, 2, ink);
    if (EYES[type]) {
      const [rows, dx, dy] = EYES[type];
      return centred(g, rows, cx + dx, cy + dy, { p: ink, H: bright });
    }
    switch (type) {
      case 'wide':
      case 'shiny':
        g.rr(cx - 5, cy - 7, 11, 15, 4, ink);
        g.rect(cx - 3, cy - 5, 3, 4, bright);
        g.rect(cx + 2, cy + 2, 2, 2, bright);
        if (type === 'shiny') {
          g.rr(cx - 3, cy + 3, 7, 3, 1, bright);
          g.px(cx + 3, cy - 4, bright);
        }
        break;
      case 'half':
        g.rr(cx - 5, cy - 1, 11, 7, 3, ink);
        g.rect(cx - 5, cy - 2, 11, 3, ink);
        g.rect(cx - 6, cy - 4, 13, 1, dim);
        break;
      case 'focus':
        g.rr(cx - 4, cy - 2, 9, 8, 2, ink);
        g.rect(cx - 2, cy, 2, 2, bright);
        g.line(cx - 5 * side, cy - 4, cx + 5 * side, cy - 6, ink, 2);
        break;
      case 'side': {
        const pupil = clamp(Math.round(view.look[0] * 2.4), -3, 3) || 3;
        g.rr(cx - 6, cy - 2, 13, 8, 2, ink);
        g.rect(cx - 6, cy - 3, 13, 2, ink);
        g.rect(cx - 1 + pupil, cy - 1, 4, 5, glass);
        break;
      }
      case 'sad':
        g.rr(cx - 4, cy - 3, 9, 11, 3, ink);
        g.rect(cx - 2, cy - 1, 2, 3, bright);
        g.line(cx - 5 * side, cy - 7, cx + 5 * side, cy - 5, ink);
        break;
      case 'shades':
        g.rr(cx - 9, cy - 5, 18, 11, 3, ink);
        g.rr(cx - 8, cy - 4, 16, 9, 2, '#16323a');
        g.line(cx - 4, cy + 2, cx + 1, cy - 3, 'Z');
        g.hline(cx - (side > 0 ? 14 : -9), cy - 3, 6, ink);
        break;
      default: { // open, up
        const h = Math.max(3, Math.round(13 * open));
        g.rr(cx - 4, cy - (h >> 1), 9, h, Math.min(3, h >> 1), ink);
        if (open > 0.8) g.rect(cx - 2, cy - (type === 'up' ? 5 : 4), 2, 3, bright);
      }
    }
    return undefined;
  }

  /** The same eyes for a sliver of glass. */
  function drawSmallEye(g, type, cx, cy, side, mid, view) {
    const [ink, bright, dim, glass] = view.colours;
    if (type === 'shades') {
      if (side > 0) return; // one pair of shades, drawn once
      g.rr(mid - 12, cy - 5, 24, 10, 3, ink);
      g.rr(mid - 11, cy - 4, 22, 8, 2, '#16323a');
      g.line(mid - 7, cy + 2, mid - 2, cy - 3, 'Z');
      g.line(mid + 3, cy + 2, mid + 8, cy - 3, 'Z');
      return;
    }
    if (EYES_SMALL[type]) {
      centred(g, EYES_SMALL[type], cx, cy + (type === 'half' ? 1 : 0), { p: ink, H: bright });
      if (type === 'half') g.hline(cx - 5, cy - 4, 10, dim);
      return;
    }
    let h = 11;
    if (view.open < 0.35) h = 2;
    else if (type === 'wide') h = 13;
    else if (type === 'focus' || type === 'side') h = 7;
    g.rr(cx - 4, cy - (h >> 1), 8, h, Math.min(3, h >> 1), ink);
    if (h > 6) g.rect(cx - 2, cy - (h >> 1) + 2, 2, 3, bright);
    if (type === 'side') g.rect(cx - 1 + (Math.round(view.look[0] * 2) || 2), cy - 1, 3, 4, glass);
    if (type === 'sad') g.line(cx - 4 * side, cy - 9, cx + 4 * side, cy - 7, ink);
  }

  /** What floats beside his face: hearts, a question mark, Zs... */
  function drawMark(g, mark, { colours: [ink, bright, dim], t }) {
    const beat = Math.floor(t / 260);
    if (mark === 'zzz') {
      for (let i = 0; i < 3; i += 1) {
        const q = (t / 1500 + i / 3) % 1;
        g.text(42 + i * 2 + q * 3, 13 - q * 12, 'Z', q < 0.7 ? ink : dim);
      }
    } else if (mark === 'hearts') {
      for (let i = 0; i < 3; i += 1) g.grid(4 + i * 21, 36 - ((t / 1300 + i / 3) % 1) * 36, ICON.heartS);
    } else if (mark === 'sparkle') {
      [[4, 6], [48, 5], [27, 4], [3, 33], [50, 32]].forEach(([x, y], i) => {
        if ((beat + i) % 3) return g.px(x, y, dim);
        g.hline(x - 1, y, 3, ink);
        g.vline(x, y - 1, 3, ink);
        return g.px(x, y, bright);
      });
    } else if (mark === 'sweat') g.grid(47, 5 + ((t / 200) % 6), '.Z.\nZXZ\nZZZ');
    else if (mark === 'dots') for (let i = 0; i < 3; i += 1) g.circ(38 + i * 5, 4, beat % 4 > i ? 1 : 0, ink);
    else if (mark === 'quest') g.text(47, 4, '?', bright);
    else if (mark === 'bang') g.text(48, 4, '!', bright);
  }

  /**
   * view: { name, colours: [ink, bright, dim, glass, glow], look: [x, y] each -1 to 1, open: 0 to 1 (blink),
   * talking, t, still, glasses: what he wears on his face (wear.js), or null }. region: { x, w }, the part of the glass that can be seen.
   */
  function drawFace(g, view, region = { x: 0, w: GLASS_W }) {
    const f = FACES[view.name] || FACES.calm;
    const [ink, bright, , glass, glow] = view.colours;
    const small = region.w < 38;
    const mid = Math.round(region.x + region.w / 2);
    const lx = Math.round(view.look[0] * (small ? 2 : 4));
    const ly = Math.round(view.look[1] * 3);
    const breath = !small && Math.sin(view.t / 1100) > 0.6 ? 1 : 0;
    const eyeY = (view.name === 'think' ? 15 : 16) + ly + breath;

    g.rect(0, 0, GLASS_W, GLASS_H, glass);
    g.ell(mid + lx, 19 + ly, small ? 13 : 23, 15, glow);

    let gap = region.w < 50 ? 10 : 12;
    if (small) gap = 6;
    const at = [mid - gap + lx, mid + gap + lx];
    if (small) f.eyes.forEach((type, i) => drawSmallEye(g, type, at[i], eyeY, i ? 1 : -1, mid + lx, view));
    else f.eyes.forEach((type, i) => drawEye(g, type, at[i], eyeY, i ? 1 : -1, view));
    if (view.glasses && !small && !f.eyes.includes('shades')) view.glasses.face(g, at, eyeY, view);

    let mouth = view.talking ? TALK[(Math.floor(view.t / 95) % 3) + (f.mouth === 'open' ? 1 : 0)] : f.mouth;
    if (region.w < 44 && size(MOUTHS[mouth]).w > 11) mouth = 'soft';
    const { w, h } = size(MOUTHS[mouth]);
    g.grid(mid - Math.floor(w / 2) + lx, 29 - (h > 5 ? 2 : 0) + ly, MOUTHS[mouth], { p: ink, H: bright, b: MOUTH_INSIDE });

    if (small) return;
    if (f.cheeks) for (const x of [mid - 23, mid + 18]) g.rect(x + lx, 26 + ly, 5, 2, 'x');
    if (f.mark) drawMark(g, f.mark, view);
  }

  const api = { GLASS_W, GLASS_H, FACES, NAMED, faceFor, drawFace };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipFaces = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/channels.js */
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

/* renderer/kip/sprite.js */
// Kip himself, drawn live: a second-hand television with springy antennas, a tassel, a dial and one button.
// The box is 104 x 92 with his feet on y = 88. `drawScreen` paints his glass, `drawBody` the rest, `blitScreen`
// puts the glass in place (separately, so a dark room never dims it).
(function (root) {
  'use strict';
  const { PAL, G, canvas, outline, clamp, mix, rnd, still } = root.PolyKitKipPixel || require('./pixel.js');
  const { SHELLS, GLASS } = root.PolyKitKipLooks || require('./looks.js');
  const { pieceOf, outfit, eyeshade } = root.PolyKitKipWear || require('./wear.js');
  const { GLASS_W, GLASS_H, FACES, faceFor, drawFace } = root.PolyKitKipFaces || require('./faces.js');

  const W = 104;
  const H = 92;
  const FLOOR = 88;
  const BODY = Object.freeze({ x: 10, y: 26, w: 84, h: 57 });
  const SCREEN = Object.freeze({ x: 18, y: 34, w: GLASS_W, h: GLASS_H });
  const DIAL_AT = Object.freeze({ x: BODY.x + 74, y: BODY.y + 14 });
  const BUTTON_AT = Object.freeze({ x: BODY.x + 74, y: BODY.y + 26 });
  const ANTENNA_X = Object.freeze([BODY.x + 28, BODY.x + 56]);
  const ANTENNA_LEN = 9;
  const FACE_SWAP_MS = 150;
  const RIM_ROOM = 24; // around his box, for hats, antennas and legs

  // ---- the shell, drawn once per colour and side ---------------------------------------------------------------
  function woodGrain(g) {
    const { x, y, w } = BODY;
    for (const [dy, from, n] of [[4, 66, 12], [51, 14, 30], [52, 50, 22], [54, 20, 44]]) g.hline(x + from, y + dy, n, 'b');
    for (let i = 0; i < 6; i += 1) g.vline(x + w - 5 + (i % 2), y + 16 + i * 5, 4, 'b');
    g.vline(x + 3, y + 18, 20, 'c');
  }

  /** Clear plastic: his boards, coil and wires show through. */
  function insides(g) {
    const { x, y } = BODY;
    g.rect(x + 68, y + 32, 12, 15, 'g');
    for (const [dx, dy, w, h, c] of [[69, 34, 4, 3, 'D'], [75, 34, 3, 2, 'r'], [69, 39, 2, 5, 'r'], [73, 39, 6, 2, 'D'], [73, 43, 3, 2, 'x'], [77, 43, 2, 2, 's']]) g.rect(x + dx, y + dy, w, h, c);
    g.hline(x + 14, y + 53, 46, 'x');
    g.hline(x + 14, y + 54, 46, 's');
    for (let i = 0; i < 9; i += 1) g.vline(x + 20 + i * 4, y + 52, 4, 'q');
    g.vline(x + 3, y + 14, 26, 'x');
    g.hline(x + 24, y + 3, 40, 'x');
  }

  function paintShell(id, flip) {
    const { finish, ...shades } = SHELLS[id] || SHELLS.terracotta;
    const c = canvas(W, H);
    const g = new G(c.getContext('2d'), { ...PAL, ...shades });
    const { x, y } = BODY;
    // feet
    for (const fx of [x + 11, x + 57]) {
      g.rr(fx, y + 53, 16, 9, 2, 'a');
      g.hline(fx + 2, y + 57, 10, 'b');
      g.hline(fx + 1, y + 61, 14, 'k');
    }
    // case: shade, body, light
    g.rr(x, y, 84, 57, 13, 'b');
    g.rr(x, y, 84, 53, 13, 'c');
    g.rr(x, y, 81, 48, 13, 'd');
    for (let i = 0; i < 58; i += 1) g.px(x + 13 + i, y + (i % 2 ? 48 : 47), i % 2 ? 'd' : 'c');
    g.hline(x + 11, y + 1, 58, 'e');
    g.hline(x + 8, y + 2, 10, 'e');
    g.hline(x + 6, y + 3, 5, 'e');
    g.hline(x + 15, y, 34, 'f');
    g.vline(x + 1, y + 13, 22, 'e');
    g.vline(x + 2, y + 9, 9, 'e');
    if (finish === 'wood') woodGrain(g);
    if (finish === 'clear') insides(g);
    for (let i = 0; i < 5; i += 1) g.hline(x + 24 + i * 8, y + 3, 5, 'b');
    // the frame around his glass
    g.rr(x + 5, y + 5, 60, 46, 9, 'b');
    g.hline(x + 14, y + 50, 42, 'e');
    g.rr(x + 6, y + 6, 58, 44, 8, 'k');
    g.rr(x + 7, y + 7, 56, 42, 7, 'u');
    // the control strip
    if (finish !== 'clear') {
      g.rr(x + 67, y + 6, 14, 43, 5, 'c');
      g.rr(x + 67, y + 7, 14, 42, 5, 'b');
      g.rr(x + 68, y + 7, 13, 41, 4, 'c');
      for (const dy of [33, 37, 41]) {
        g.hline(x + 70, y + dy, 9, 'a');
        g.hline(x + 70, y + dy + 1, 9, 'd');
      }
    }
    g.circ(DIAL_AT.x, DIAL_AT.y + 1, 6, 'a');
    g.circ(DIAL_AT.x, DIAL_AT.y, 5, 'q');
    g.circ(DIAL_AT.x, DIAL_AT.y, 4, 'r');
    g.hline(DIAL_AT.x - 2, DIAL_AT.y - 3, 4, 's');
    g.vline(DIAL_AT.x - 3, DIAL_AT.y - 2, 3, 's');
    g.circ(BUTTON_AT.x, BUTTON_AT.y, 2, 'a');
    g.circ(BUTTON_AT.x, BUTTON_AT.y, 1, 'Z');
    g.px(BUTTON_AT.x - 1, BUTTON_AT.y - 1, 'X');
    if (finish === 'gold') for (const [sx, sy] of [[10, 6], [2, 40], [74, 51], [44, 54]]) {
      g.hline(x + sx - 1, y + sy, 3, 'f');
      g.vline(x + sx, y + sy - 1, 3, 'f');
    }
    outline(g, W, H, 'k');
    if (!flip) return c;
    const out = canvas(W, H);
    const o = out.getContext('2d');
    o.translate(W, 0);
    o.scale(-1, 1);
    o.drawImage(c, 0, 0);
    return out;
  }

  const shells = new Map();
  function shell(id, flip) {
    const key = `${id}|${Boolean(flip)}`;
    if (!shells.has(key)) shells.set(key, paintShell(id, flip));
    return shells.get(key);
  }

  /** Where an antenna bends and ends when it leans by `a`. Mirrored for the right one (side 1). */
  function antennaPoints(i, a) {
    const s = i ? 1 : -1;
    const x = ANTENNA_X[i];
    const y = BODY.y + 1;
    const mx = x + s * Math.sin(a * 0.75) * ANTENNA_LEN;
    const my = y - Math.cos(a * 0.75) * ANTENNA_LEN;
    return { x, y, mx, my, tx: mx + s * Math.sin(a * 1.25) * ANTENNA_LEN, ty: my - Math.cos(a * 1.25) * ANTENNA_LEN };
  }

  class Kip {
    /** channels: the PolyKitKipChannels module (what his glass can show). */
    constructor({ channels }) {
      this.channels = channels;
      this.glassCanvas = canvas(GLASS_W, GLASS_H);
      this.glassG = new G(this.glassCanvas.getContext('2d'));
      this.t = 0;
      this.ctx = {};
      this.dress({});
      this.chan = 'kip';
      this.dial = ['kip'];
      this.noise = 0;
      this.label = 0;
      this.base = 'calm';
      this.expr = 'calm';
      this.shown = 'calm';
      this.swap = 0;
      this.until = 0;
      this.look = [0, 0];
      this.lookTo = [0, 0];
      this.blinkAt = 2000;
      this.blink = 0;
      this.ant = [{ a: 0.3, v: 0 }, { a: 0.3, v: 0 }];
      this.tas = { a: 0, v: 0 };
      this.talking = false;
      this.bop = false;
      this.peek = null; // { side, w }: only w pixels of his glass show, tucked at that side
      this.spinUntil = 0;
      this.lit = false; // the keyboard is on him: a thin light runs around him
      this.shade = false; // his eyeshade, for a focus session before he owns headphones
      this.still = still();
    }

    /** custom: a saved look, { shell, phosphorTheme, accessories }. */
    dress({ shell: body = 'terracotta', phosphorTheme = 'amber', accessories = {} }) {
      this.shell = SHELLS[body] ? body : 'terracotta';
      this.glass = GLASS[phosphorTheme] ? phosphorTheme : 'amber';
      this.wear = outfit(accessories);
    }

    // ---- feelings ----
    turn(name) {
      if (name === this.expr) return;
      this.expr = name;
      this.swap = FACE_SWAP_MS;
    }

    /** A face for a moment, then back to his mood. */
    feel(name, ms = 2200) {
      this.turn(faceFor(name));
      this.until = this.t + ms;
    }

    /** The face he keeps when nothing else is going on. */
    mood(name) {
      this.base = faceFor(name);
      if (this.t > this.until) this.turn(this.base);
    }

    twang(i, v) { this.ant[i].v += v; }

    shake(vx, vy = 0) {
      this.ant[0].v += vx - vy * 0.5;
      this.ant[1].v += -vx - vy * 0.5;
      this.tas.v += vx;
    }

    /** Changes the channel. `quiet` leaves the channel name off his glass. */
    tune(id, quiet = false) {
      if (id === this.chan || !this.channels.CHANNELS[id]) return;
      this.chan = id;
      this.noise = this.still ? 0 : 260;
      this.label = quiet ? 0 : 1300;
      this.channels.CHANNELS[id].enter?.(this);
    }

    update(dt) {
      this.t += dt;
      this.still = still();
      const s = dt / 1000;
      if (this.until && this.t > this.until) {
        this.until = 0;
        this.turn(this.base);
      }
      if (this.swap > 0) {
        this.swap -= dt;
        if (this.swap < FACE_SWAP_MS / 2) this.shown = this.expr;
      }
      this.noise = Math.max(0, this.noise - dt);
      this.label = Math.max(0, this.label - dt);
      if (this.t > this.blinkAt) {
        this.blink = 130;
        this.blinkAt = this.t + (Math.random() < 0.2 ? 260 : rnd(2200, 5600));
      }
      this.blink = Math.max(0, this.blink - dt);
      for (const i of [0, 1]) this.look[i] = mix(this.look[i], this.lookTo[i], 1 - Math.exp(-dt / 90));
      this.springs(s);
      this.channels.CHANNELS[this.chan].step?.(dt, this);
    }

    springs(s) {
      const ears = FACES[this.expr].ears;
      const hum = this.bop ? Math.sin(this.t / 260) * 0.12 : Math.sin(this.t / 900) * 0.03;
      this.ant.forEach((n, i) => {
        if (n.held) return;
        const rest = Math.max(ears[i], this.wear.head ? 0.62 : -1); // a hat pushes them apart
        const goal = rest + (i ? -hum : hum) + (this.talking ? Math.sin(this.t / 70 + i) * 0.05 : 0);
        if (this.still) {
          n.a = rest;
          return;
        }
        n.v += ((goal - n.a) * 210 - n.v * 9) * s;
        n.a = clamp(n.a + n.v * s, -0.9, 1.9);
      });
      if (this.still) return;
      this.tas.v += (-this.tas.a * 60 - this.tas.v * 2.6) * s;
      this.tas.a = clamp(this.tas.a + this.tas.v * s, -1.1, 1.1);
    }

    // ---- his glass ----
    colours() { return GLASS[this.glass]; }

    faceView() {
      let open = 1;
      if (this.swap > 0) open = this.swap > FACE_SWAP_MS / 2 ? 0.2 : 0.5;
      else if (this.blink > 0 && this.blink < 100) open = 0.2;
      return { name: this.shown, colours: this.colours(), look: this.look, open, talking: this.talking, t: this.t, glasses: pieceOf(this.wear.face), still: this.still };
    }

    drawFace(region) { drawFace(this.glassG, this.faceView(), region); }

    drawScreen() {
      const g = this.glassG;
      const { x } = g;
      const c = this.colours();
      const channel = this.channels.CHANNELS[this.chan];
      const w = this.peek ? Math.round(this.peek.w) : GLASS_W;
      const region = { x: this.peek && this.peek.side < 0 ? GLASS_W - w : 0, w };
      x.setTransform(1, 0, 0, 1, 0, 0);
      g.rect(0, 0, GLASS_W, GLASS_H, c[3]);
      if (this.noise > 0) this.static(g, c);
      else if (this.peek && w < 44 && channel.peek) channel.peek(g, region, c, this);
      else if (!channel.draw) this.drawFace(region);
      else {
        // a sliver shows the middle of the picture
        if (this.peek) x.setTransform(1, 0, 0, 1, Math.round(region.x + w / 2 - GLASS_W / 2), 0);
        channel.draw(g, c, this);
        x.setTransform(1, 0, 0, 1, 0, 0);
      }
      if (this.label > 0 && !this.peek) this.channels.drawLabel(g, c, this);
      this.finishGlass(g);
    }

    static(g, c) {
      for (let j = 0; j < GLASS_H; j += 1) {
        for (let i = 0; i < GLASS_W; i += 2) {
          const q = Math.random();
          let shade = c[1];
          if (q < 0.4) shade = c[3];
          else if (q < 0.7) shade = c[4];
          else if (q < 0.92) shade = c[2];
          g.rect(i, j, 2, 1, shade);
        }
      }
    }

    /** Scan lines, one slow band of light and the round corners. */
    finishGlass(g) {
      const { x } = g;
      x.fillStyle = 'rgba(0,0,0,.16)';
      for (let j = 2; j < GLASS_H; j += 3) x.fillRect(0, j, GLASS_W, 1);
      if (!this.still) {
        x.fillStyle = 'rgba(255,240,210,.045)';
        x.fillRect(0, ((this.t / 45) % 60) - 10, GLASS_W, 7);
      }
      [6, 4, 3, 2, 1, 1].forEach((n, j) => {
        for (const y of [j, GLASS_H - 1 - j]) {
          x.clearRect(0, y, n - 1, 1);
          x.clearRect(GLASS_W - n + 1, y, n - 1, 1);
        }
      });
    }

    /** The light his glass throws on the room. */
    glow() {
      const { glow } = this.channels.CHANNELS[this.chan];
      return glow ? glow(this) : this.colours()[0];
    }

    // ---- his body ----
    /**
     * o: { flip (controls on the left), legs: 'walk' | 'hang' | 'kick', arms: 'up' | 'hang' | 'wave', dir, side (the hand that waves) }. Returns the y his
     * glass goes on (legs lift him).
     */
    drawBody(g, ox, oy, o = {}) {
      if (this.lit) this.drawRim(g, ox, oy, o);
      return this.drawParts(g, ox, oy, o);
    }

    /** One pixel of light all around him, whatever he wears and however he stands. */
    drawRim(g, ox, oy, o) {
      this.rim ??= canvas(W + RIM_ROOM * 2, H + RIM_ROOM * 2);
      const x = this.rim.getContext('2d');
      x.globalCompositeOperation = 'source-over';
      x.clearRect(0, 0, this.rim.width, this.rim.height);
      this.drawParts(new G(x), RIM_ROOM, RIM_ROOM, o);
      x.globalCompositeOperation = 'source-in';
      x.fillStyle = PAL.s;
      x.fillRect(0, 0, this.rim.width, this.rim.height);
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) g.img(this.rim, ox - RIM_ROOM + dx, oy - RIM_ROOM + dy);
    }

    drawParts(g, ox, oy, o) {
      const by = oy - (o.legs ? 12 : 0);
      if (o.legs) this.drawLegs(g, ox, oy, by, o);
      this.ant.forEach((n, i) => n.a <= 1 && this.drawAntenna(g, ox, by, i));
      this.drawArms(g, ox, by, o);
      g.img(shell(this.shell, o.flip), ox, by);
      this.ant.forEach((n, i) => n.a > 1 && this.drawAntenna(g, ox, by, i)); // drooping, they hang in front
      this.drawDial(g, ox + (o.flip ? W - 1 - DIAL_AT.x : DIAL_AT.x), by + DIAL_AT.y);
      if (this.wear.ears) pieceOf(this.wear.ears)?.draw(g, ox + W / 2, by + BODY.y, this);
      else this.drawTassel(g, ox, by, o.flip);
      if (this.wear.head) pieceOf(this.wear.head)?.draw(g, ox + W / 2, by + BODY.y, this);
      else if (this.shade) eyeshade(g, ox + W / 2, by + BODY.y);
      return by;
    }

    blitScreen(g, ox, by, flip) {
      const x = ox + (flip ? W - SCREEN.x - SCREEN.w : SCREEN.x);
      g.img(this.glassCanvas, x, by + SCREEN.y);
      g.alpha(0.28, () => {
        g.hline(x + 5, by + SCREEN.y + 2, 7, 'W');
        g.vline(x + 2, by + SCREEN.y + 5, 5, 'W');
        g.px(x + 3, by + SCREEN.y + 3, 'W');
      });
    }

    drawDial(g, x, y) {
      const n = Math.max(1, this.dial.length - 1);
      const angle = -2.2 + (Math.max(0, this.dial.indexOf(this.chan)) * 4.4) / n;
      g.line(x, y, x + Math.sin(angle) * 3.4, y - Math.cos(angle) * 3.4, 'p');
    }

    drawAntenna(g, ox, by, i) {
      const p = antennaPoints(i, this.ant[i].a);
      const [x, y, mx, my, tx, ty] = [ox + p.x, by + p.y, ox + p.mx, by + p.my, ox + p.tx, by + p.ty];
      g.line(x, y, mx, my, 'k', 4);
      g.line(mx, my, tx, ty, 'k', 4);
      g.circ(tx, ty, 4, 'k');
      g.line(x, y, mx, my, 'a', 2);
      g.line(mx, my, tx, ty, 'a', 2);
      g.circ(tx, ty, 3, 'q');
      g.circ(tx, ty - 0.5, 2, 'r');
      g.rect(Math.round(tx) - 1, Math.round(ty) - 2, 2, 1, 'Y');
    }

    drawTassel(g, ox, by, flip) {
      const s = flip ? -1 : 1;
      const x = ox + (flip ? W - 1 - (BODY.x + 5) : BODY.x + 5);
      const y = by + BODY.y + 5;
      const swing = Math.sin(this.tas.a - s * 0.12);
      const kx = x - s * 4 + swing * 6;
      const ky = y + 9;
      g.line(x, y, kx, ky, 'k', 3);
      g.line(x, y, kx, ky, 'r');
      for (let j = 0; j < 11; j += 1) {
        const at = Math.round(kx + (swing * 9 * j) / 11);
        g.rect(at - 3, ky + j, 7, 1, 'k');
        if (!j || j === 10) continue;
        g.rect(at - 2, ky + j, 5, 1, j < 3 ? 'q' : 'r');
        g.px(at - 1, ky + j, 's');
        g.px(at + 1, ky + j, 'q');
      }
      g.circ(x, y, 3, 'k');
      g.circ(x, y, 2, 'r');
      g.px(x - 1, y - 1, 'Y');
    }

    drawLegs(g, ox, oy, by, { legs, dir = 1 }) {
      for (const i of [0, 1]) {
        const phase = legs === 'hang' ? 0 : this.t / (legs === 'kick' ? 120 : 95) + i * Math.PI;
        const x = ox + 32 + i * 40;
        const sway = legs === 'hang' ? Math.sin(this.t / 260 + i) * 3 : Math.round(Math.sin(phase) * 6);
        const y = oy + FLOOR - 3 - (legs === 'hang' ? 0 : Math.max(0, Math.cos(phase)) * 4);
        const toe = x + sway + (dir < 0 ? -1 : 1);
        g.line(x, by + BODY.y + 58, x + sway, y, 'k', 4);
        g.line(x, by + BODY.y + 58, x + sway, y, 'a', 2);
        g.rr(toe - 4, y - 1, 10, 5, 2, 'k');
        g.rr(toe - 3, y, 8, 3, 1, 'r');
        g.hline(toe - 2, y, 5, 's');
      }
    }

    drawArms(g, ox, by, { arms, side: waves = 1 }) {
      if (!arms) return;
      const y = by + BODY.y + 34;
      const hand = (side, dx, dy) => {
        const x = ox + (side > 0 ? BODY.x + BODY.w - 1 : BODY.x);
        g.line(x, y, x + side * dx, y + dy, 'k', 4);
        g.line(x, y, x + side * dx, y + dy, 'a', 2);
        g.circ(x + side * dx, y + dy, 4, 'k');
        g.circ(x + side * dx, y + dy, 3, 'r');
        g.rect(x + side * dx - 2, y + dy - 2, 2, 1, 'Y');
      };
      if (arms === 'wave') return hand(waves, 7, -11 + Math.sin(this.t / 110) * 4);
      for (const [i, side] of [[0, -1], [1, 1]]) hand(side, arms === 'up' ? 7 : 6, arms === 'up' ? -12 : 12 + Math.sin(this.t / 200 + i) * 2);
      return undefined;
    }

    /** Which part of him is at x, y (his own pixels), or null. */
    hit(x, y, flip = false) {
      const fx = flip ? W - 1 - x : x;
      for (const i of [0, 1]) {
        const p = antennaPoints(i, this.ant[i].a);
        const onRod = Math.abs(x - (p.x + p.tx) / 2) < 5 && y > p.ty && y < BODY.y;
        if (Math.hypot(x - p.tx, y - p.ty) < 7 || onRod) return { part: 'antenna', i };
      }
      const sx = flip ? x - (W - SCREEN.x - SCREEN.w) : x - SCREEN.x;
      if (sx >= 0 && sx < SCREEN.w && y >= SCREEN.y && y < SCREEN.y + SCREEN.h) return { part: 'screen', sx, sy: y - SCREEN.y };
      if (Math.hypot(fx - DIAL_AT.x, y - DIAL_AT.y) < 8) return { part: 'dial' };
      if (Math.hypot(fx - BUTTON_AT.x, y - BUTTON_AT.y) < 4.5) return { part: 'button' };
      if (fx > 2 && fx < BODY.x + 4 && y > BODY.y + 4 && y < BODY.y + 32) return { part: 'tassel' };
      const onBody = x >= BODY.x && x < BODY.x + BODY.w && y >= BODY.y && y < BODY.y + BODY.h + 5;
      return onBody ? { part: 'body' } : null;
    }

    /** How far an antenna leans when its tip is pulled to x, y. */
    leanTo(i, x, y) { return clamp(Math.atan2((x - ANTENNA_X[i]) * (i ? 1 : -1), BODY.y - y), -0.8, 1.8); }
  }

  const api = { Kip, W, H, FLOOR, BODY, SCREEN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipSprite = api;
})(typeof window !== 'undefined' ? window : globalThis);

/* renderer/kip/life.js */
// What Kip does when nobody is asking: he looks around, twitches an antenna, plays himself at Pong, yawns late at
// night, hums along to a tape, and turns on his screensaver when he is left alone. Never words, only behaviour.
(function (root) {
  'use strict';
  const { rnd, pickOne } = root.PolyKitKipPixel || require('./pixel.js');

  const WANDER_AFTER = 2600; // his eyes follow the pointer, then drift
  const SAVER_AFTER = 45 * 1000;
  const CHANNEL_BACK = 9000; // a channel he chose himself gives way to his face again

  /**
   * o: { kip, emote(icon, face), has(channel): whether he owns it, busy(): a bubble is up or he is being carried,
   *   late(): it is the middle of the night, music(): a tape is on, more(): extra [behaviour, ...], saver: true to use it }
   */
  class Life {
    constructor(o) {
      Object.assign(this, o);
      this.touchedAt = 0;
      this.lookedAt = 0;
      this.wanderedAt = 0;
      this.nextAct = 6000;
      this.backAt = 0; // when to go back to his face
      this.saving = false;
    }

    /** The person did something with him. Returns true when that woke him from his screensaver or a nap. */
    touched() {
      const { kip } = this;
      this.touchedAt = kip.t;
      const slept = this.saving || kip.expr === 'asleep';
      if (this.saving) {
        this.saving = false;
        kip.tune('kip', true);
      }
      if (slept) kip.feel('wow', 900);
      return slept;
    }

    /** Points his eyes from his middle to a place dx, dy away (any unit), `reach` being a full glance. */
    look(dx, dy, reach) {
      const far = Math.hypot(dx, dy) || 1;
      const f = Math.min(1, far / reach);
      this.kip.lookTo = [(dx / far) * f, (dy / far) * f];
      this.lookedAt = this.kip.t;
    }

    /** Shows a channel for a while, then his face (or the timer) again. */
    visit(id, ms = CHANNEL_BACK) {
      this.kip.tune(id, true);
      this.backAt = this.kip.t + ms;
    }

    /** The channel he rests on: the timer while one runs, else his face. */
    home() { return this.kip.ctx.timer ? 'timer' : 'kip'; }

    step() {
      const { kip } = this;
      const busy = this.busy();
      if (this.backAt && kip.t > this.backAt && !busy) {
        this.backAt = 0;
        kip.tune(this.home(), true);
      }
      const alone = kip.t - Math.max(this.touchedAt, this.lookedAt);
      if (alone > WANDER_AFTER && kip.t - this.wanderedAt > 1500) {
        this.wanderedAt = kip.t;
        kip.lookTo = Math.random() < 0.5 ? [rnd(-0.8, 0.8), rnd(-0.5, 0.5)] : [0, 0];
      }
      if (kip.still || busy || kip.ctx.timer || kip.chan !== 'kip') return;
      if (this.saver && alone > SAVER_AFTER) {
        this.saving = true;
        kip.tune('saver', true);
        return;
      }
      if (kip.t < this.nextAct) return;
      this.nextAct = kip.t + rnd(5000, 12000);
      pickOne(this.acts())();
    }

    acts() {
      const { kip } = this;
      const list = [
        () => { kip.twang(0, 9); kip.feel('curious', 1500); },
        () => { kip.twang(1, 9); kip.feel('wink', 900); },
        () => { kip.feel('think', 2400); kip.lookTo = [0.3, -0.9]; },
        () => { kip.feel('side', 1800); kip.lookTo = [1, 0.4]; },
        () => this.emote('note', 'happy'),
      ];
      for (const id of ['pong', 'fish', 'fire', 'space']) if (this.has(id)) list.push(() => this.visit(id));
      if (kip.ctx.pages?.length) list.push(() => this.visit('next'));
      if (kip.ctx.due) list.push(() => this.visit('cards'));
      if (this.has('draw') && kip.channels.CHANNELS.draw.count) list.push(() => this.visit('draw')); // showing off your drawing
      if (this.late()) list.push(() => kip.feel('yawn', 1900), () => kip.feel('sleepy', 5000), () => kip.feel('asleep', 6000));
      if (this.music()) list.push(() => this.emote('note', 'cool'), () => this.emote('note', 'cool'));
      return [...list, ...(this.more?.() || [])];
    }
  }

  const api = { Life, SAVER_AFTER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipLife = api;
})(typeof window !== 'undefined' ? window : globalThis);
