// Kip's faces. FACES lists every expression as eyes, mouth, cheeks, antennas and marks; drawFace paints one on his
// glass. A narrow region (he is tucked behind a screen edge) gets smaller eyes instead of a cropped face.
(function (root) {
  'use strict';
  const { ICON, clamp } = root.PolyKitKipPixel || require('./pixel.js');
  const { WEAR } = root.PolyKitKipWear || require('./wear.js');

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
   * talking, t, glasses }. region: { x, w }, the part of the glass that can be seen.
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
    if (view.glasses && !small && !f.eyes.includes('shades')) WEAR.glasses.face(g, at, eyeY);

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
