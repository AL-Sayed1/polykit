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
