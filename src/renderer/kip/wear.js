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
