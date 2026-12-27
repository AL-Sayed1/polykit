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
