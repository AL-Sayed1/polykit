// The room around Kip on Today. It fills whatever box it is given: whole-pixel scale, Kip in the middle, and the
// wall, desk and drawers around him cropped to fit. Everything on the desk can be touched (`spots`).
// World pixels: Kip's box starts at 105, 60; the desk's back edge is y = 128. Rooms are 400 x 300, from -40, -90.
(function (root) {
  'use strict';
  const { G, ICON, canvas, clamp, rnd, pickOne } = root.PolyKitKipPixel || require('./pixel.js');
  const Art = root.PolyKitKipArt || require('./art.js');
  const { FLOOR } = root.PolyKitKipSprite || require('./sprite.js');
  const Extras = root.PolyKitKipExtras || require('./extras.js');
  const { Outside, PLACES, WINDOW } = root.PolyKitKipOutside || require('./outside.js');

  const WORLD = Object.freeze({ x: -40, y: -90, w: 400, h: 300 });
  const KIP = Object.freeze({ x: 105, y: 60 });
  const FACE = Object.freeze({ x: KIP.x + 45, y: KIP.y + 54 }); // the middle of his glass
  const STRIPE = { lofi: 'h', synth: '#b78af0', brew: 'q', chip: 'G' }; // the label of the tape that is in
  // Unlock ids to what is on the desk.
  const THINGS = Object.freeze({ kit: 'kit', desk_mat_accent: 'keys', string_lights: 'lights', duck: 'duck', shelf_trophy: 'trophy', polaroids: 'polaroids', onair: 'onair', golden_mug: 'gold' });
  const STUDIO_ONLY = new Set(['shelf_trophy', 'polaroids', 'onair']); // these hang on its wall
  const PLANTS = Object.freeze(['succulent_1', 'succulent_2', 'succulent_3']);

  // Where things stand, and what they are called for a screen reader and a tooltip.
  const SPOTS = {
    lamp: { x: 56, y: 78, w: 50, h: 64, label: (r) => (r.lamp ? 'Turn the lamp off' : 'Turn the lamp on') },
    tape: { x: 42, y: 136, w: 44, h: 30, label: (r) => (r.playing ? 'Stop the tape' : 'Play the tape') },
    mug: { x: 93, y: 148, w: 21, h: 18, label: () => 'Mug' },
    plant: { x: 206, y: 105, w: 26, h: 42, label: () => 'Fern the cactus', needs: 'plant' },
    kit: { x: 240, y: 116, w: 48, h: 46, label: () => 'Pet Kit the kit fox', needs: 'kit' },
    keys: { x: 122, y: 150, w: 84, h: 21, label: () => 'Tiny keyboard', needs: 'keys' },
    duck: { x: 20, y: 138, w: 19, h: 16, label: () => 'Rubber duck', needs: 'duck' },
    window: { label: () => 'Change what is outside' }, // where depends on the place
    notes: { x: 260, y: 44, w: 20, h: 43, label: () => 'What is next', studio: true },
    shelf: { x: 48, y: 52, w: 38, h: 28, label: () => 'Bookshelf', studio: true },
    trophy: { x: 86, y: 60, w: 12, h: 13, label: () => 'Trophy', studio: true, needs: 'trophy' },
    clock: { x: 6, y: 50, w: 29, h: 29, label: () => 'Clock', studio: true },
    polaroids: { x: 40, y: 14, w: 66, h: 27, label: () => 'Photos', studio: true, needs: 'polaroids' },
    onair: { x: 202, y: 8, w: 48, h: 19, label: () => 'On Air sign', studio: true, needs: 'onair' },
  };
  // An addon's thing on the desk (extras.js): its middle, and the line it stands on. A garland runs from wall to wall.
  const DESK = { x: 224, floor: 169 };
  const NAP = { x: 134, dy: 2, w: 48, h: 33 }; // on Kip's head, or on the desk when he wears a hat

  /** Where an addon's thing is, in world pixels, or null for a garland. */
  function placeOfPiece({ spot, picture: { width: w, height: h } }) {
    return spot === 'desk' ? { x: DESK.x - Math.floor(w / 2), y: DESK.floor - h, w, h } : null;
  }

  /** Device pixels per art pixel for a box of w x h CSS pixels, and the part of the world that shows. */
  function frame(w, h, ratio = 1) {
    const [dw, dh] = [w * ratio, h * ratio];
    const roomy = Math.max(1, Math.min(Math.floor(dh / 128), Math.floor(dw / 170)));
    const cover = Math.max(1, Math.ceil(dw / WORLD.w), Math.ceil(dh / WORLD.h)); // never past the edge of the art
    const n = Math.max(clamp(Math.round(dw / 250), 1, roomy), cover);
    const vw = Math.min(WORLD.w, Math.ceil(dw / n));
    const vh = Math.min(WORLD.h, Math.ceil(dh / n));
    return {
      scale: n / ratio,
      w: vw,
      h: vh,
      x: Math.round(clamp(KIP.x + 52 - vw / 2, WORLD.x, WORLD.x + WORLD.w - vw)),
      y: Math.round(clamp(105 - vh * 0.54, WORLD.y, WORLD.y + WORLD.h - vh)),
    };
  }

  class Room {
    constructor(canvasEl, kip) {
      this.el = canvasEl;
      this.kip = kip;
      this.g = null;
      this.shade = canvas(1, 1);
      this.t = 0;
      this.lamp = true;
      this.place = 'studio';
      this.view = 'night';
      this.day = 0; // 0 night to 1 midday
      this.clock = [10, 10];
      this.has = {}; // things on the desk: kit, keys, lights, duck, trophy, polaroids, onair, gold; plant: 0 to 3
      this.plant = 0;
      this.pieces = []; // what addons put in his room, one in each spot
      this.joy = {}; // pieces that were just pressed: how long they still show it
      this.playing = false;
      this.tape = 'lofi';
      this.focusing = false;
      this.home = true; // false while Kip is out on the desktop
      this.kit = 'sit';
      this.kitJoy = 0;
      this.hover = null;
      this.hop = 0;
      this.wave = 0;
      this.steam = 0;
      this.jig = {};
      this.bits = [];
      this.outside = new Outside(this);
    }

    /** Fits a box of w x h CSS pixels. Returns the new frame. */
    resize(w, h, ratio = root.devicePixelRatio || 1) { return this.setCam(frame(w, h, ratio)); }

    /** cam: { scale, x, y, w, h }, a part of the world. The wardrobe takes its pictures with this. */
    setCam(cam) {
      this.cam = { ...cam, home: cam.x };
      Object.assign(this.el, { width: this.cam.w, height: this.cam.h });
      Object.assign(this.el.style, { width: `${this.cam.w * this.cam.scale}px`, height: `${this.cam.h * this.cam.scale}px` });
      this.g = new G(this.el.getContext('2d'));
      this.shade = canvas(this.cam.w, this.cam.h);
      return this.cam;
    }

    /** Puts out the things `out(unlock id)` says yes to. Fern is as big as the last size he has. */
    furnish(out) {
      for (const [id, key] of Object.entries(THINGS)) this.has[key] = Boolean(out(id));
      this.plant = PLANTS.filter((id) => out(id)).length;
      this.pieces = Extras.inRoom().filter((p) => out(p.id)).filter((p, i, all) => all.findIndex((q) => q.spot === p.spot) === i);
    }

    /** The window: a picked scene, or 'auto' for the time of day. */
    setSky(scene, now = new Date()) {
      const hour = now.getHours() + now.getMinutes() / 60;
      this.clock = [now.getHours(), now.getMinutes()];
      Object.assign(this, Outside.at(scene, hour));
      return hour;
    }

    /** World pixels to CSS pixels inside the box. */
    toBox(x, y) { return [(x - this.cam.x) * this.cam.scale, (y - this.cam.y) * this.cam.scale]; }

    toWorld(x, y) { return [x / this.cam.scale + this.cam.x, y / this.cam.scale + this.cam.y]; }

    kipY() {
      if (this.kip.still) return KIP.y;
      if (this.hop > 0) return KIP.y - Math.round(Math.abs(Math.sin((this.hop / 300) * Math.PI)) * 5);
      return this.playing ? KIP.y - Math.round(Math.abs(Math.sin(this.t / 300)) * 1.6) : KIP.y;
    }

    /** Kit naps on Kip, or beside the plant while Kip is out or has a hat on. */
    napAt() {
      const onKip = this.home && !this.kip.wear.head;
      return onKip ? { x: NAP.x, y: this.kipY() + NAP.dy } : { x: 240, y: 129 };
    }

    present(id) {
      const s = SPOTS[id];
      if (s.studio && this.place !== 'studio') return false;
      if (!s.needs) return true;
      return s.needs === 'plant' ? this.plant > 0 : Boolean(this.has[s.needs]);
    }

    /** Where something is now, in world pixels. */
    where(id) {
      if (id === 'window') return PLACES[this.place].press;
      return id === 'kit' && this.kit === 'nap' ? { ...this.napAt(), w: NAP.w, h: NAP.h } : SPOTS[id];
    }

    /** What can be touched now: [{ id, label, x, y, w, h }] in CSS pixels, only what is inside the box. */
    spots() {
      const { w, h, scale } = this.cam;
      const own = Object.entries(SPOTS).filter(([id]) => this.present(id)).map(([id, s]) => ({ id, at: this.where(id), label: id === 'kit' && this.kit === 'nap' ? 'Wake Kit' : s.label(this) }));
      const added = this.pieces.filter(placeOfPiece).map((p) => ({ id: p.id, at: placeOfPiece(p), label: p.label || p.name }));
      return [...own, ...added].map(({ id, at, label }) => {
        const [x, y] = this.toBox(at.x, at.y);
        return { id, label, x, y, w: at.w * scale, h: at.h * scale };
      }).filter((s) => s.x > -s.w * 0.4 && s.y > -s.h * 0.4 && s.x + s.w * 0.6 < w * scale && s.y + s.h * 0.6 < h * scale);
    }

    // ---- movement ----
    puff(x, y, kind, n = 6) {
      if (this.kip.still) return;
      const up = kind === 'confetti' ? [-95, -40] : [-26, -12];
      for (let i = 0; i < n; i += 1) {
        this.bits.push({ kind, x: x + rnd(-6, 6), y: y + rnd(-4, 4), vx: rnd(-22, 22), vy: rnd(...up), life: rnd(0.8, 1.5), c: pickOne(['h', 's', 'Z', 'H', 'W', 'x']) });
      }
    }

    /** An addon's thing was pressed: it shows it, and may let something fly up. */
    press(piece) {
      this.nudge(piece.id);
      this.joy[piece.id] = Extras.JOY_MS;
      const at = placeOfPiece(piece);
      if (piece.puff) this.puff(at.x + at.w / 2, at.y + 4, piece.puff, piece.puff === 'confetti' ? 10 : 3);
    }

    nudge(id) { this.jig[id] = 500; }

    sway(id) {
      const j = this.jig[id];
      return j && !this.kip.still ? Math.round(Math.sin(j / 45) * 2 * (j / 500)) : 0;
    }

    step(dt) {
      const s = dt / 1000;
      this.t += dt;
      for (const key of ['hop', 'steam', 'kitJoy', 'wave']) this[key] = Math.max(0, this[key] - dt);
      for (const left of [this.jig, this.joy]) for (const id of Object.keys(left)) left[id] = Math.max(0, left[id] - dt);
      for (const b of this.bits) {
        b.x += b.vx * s;
        b.y += b.vy * s;
        if (b.kind === 'confetti') b.vy += 130 * s;
        b.vx *= 0.985;
        b.life -= s;
      }
      this.bits = this.bits.filter((b) => b.life > 0);
      this.outside.step(dt);
    }

    // ---- drawing ----
    thing(id, name, x, y) {
      if (this.hover === id) this.g.img(Art.rim(name), x - 1, y - 1);
      this.g.img(Art.images[name], x, y);
    }

    draw() {
      if (!this.g) return;
      const { g, kip, cam } = this;
      const { x } = g;
      x.setTransform(1, 0, 0, 1, -cam.x, -cam.y);
      const studio = this.place === 'studio';
      if (!studio) this.outside.draw();
      g.img(Art.images[`room_${this.place}`], WORLD.x, WORLD.y);
      if (studio) this.drawWall();
      if (this.has.lights) this.drawLights();
      this.drawPiece('garland');
      this.drawDesk();
      const y = this.kipY();
      kip.drawScreen();
      if (this.home) {
        g.alpha(0.4, () => g.ell(KIP.x + 52, KIP.y + FLOOR + 1, 45, 3, 'k'));
        kip.drawBody(g, KIP.x, y, { arms: this.wave ? 'wave' : null });
      } else g.rect(KIP.x + 14, KIP.y + 87, 76, 2, 'n'); // the clean patch where he stands
      if (this.has.keys) this.thing('keys', 'keys', SPOTS.keys.x, SPOTS.keys.y);
      if (this.has.kit && this.kit === 'sit') this.drawKit();
      this.drawPiece('desk');
      this.drawLight(y);
      if (this.home) kip.blitScreen(g, KIP.x, y);
      if (this.has.kit && this.kit === 'nap') this.drawNap();
      this.drawBits();
    }

    drawWall() {
      const { g } = this;
      this.outside.draw();
      g.img(Art.images.bars, WINDOW.x, WINDOW.y);
      this.thing('shelf', 'shelf', 48, 52);
      if (this.has.trophy) this.thing('trophy', 'trophy', 86 + this.sway('trophy'), 60);
      this.thing('notes', 'note_a', 260 + this.sway('notes'), 44);
      this.thing('notes', 'note_b', 262, 68);
      this.drawClock();
      if (this.has.polaroids) this.thing('polaroids', 'polaroids', SPOTS.polaroids.x + this.sway('polaroids'), SPOTS.polaroids.y);
      if (this.has.onair) this.thing('onair', this.focusing ? 'onair_on' : 'onair_off', SPOTS.onair.x, SPOTS.onair.y);
    }

    /** What an addon put in this spot. */
    drawPiece(spot) {
      const piece = this.pieces.find((p) => p.spot === spot);
      if (!piece) return;
      const [hour] = this.clock;
      const now = { t: this.t, still: this.kip.still, night: hour >= 22 || hour < 6, joy: this.joy[piece.id] || 0 };
      const img = Extras.imageOf(piece, now);
      const at = placeOfPiece(piece);
      if (!at) {
        const y = Math.max((this.place === 'studio' ? -5 : -17) + (this.has.lights ? 12 : 0), this.cam.y); // a low card shows it whole
        for (let x = WORLD.x; x < WORLD.x + WORLD.w; x += piece.picture.width) this.g.img(img, x, y);
        return;
      }
      const x = at.x + this.sway(piece.id);
      if (this.hover === piece.id) this.g.img(Extras.rimOf(piece, now), x - 1, at.y - 1);
      this.g.img(img, x, at.y);
    }

    drawClock() {
      const { x, y } = SPOTS.clock;
      this.thing('clock', 'clock', x, y);
      const [hour, minute] = this.clock;
      const hand = (turn, n, c) => this.g.line(x + 14, y + 14, x + 14 + Math.sin(turn * Math.PI * 2) * n, y + 14 - Math.cos(turn * Math.PI * 2) * n, c);
      hand((hour + minute / 60) / 12, 5, 'k');
      hand(minute / 60, 9, 'x');
    }

    /** A string of bulbs across the room, a few of them always changing their mind. */
    drawLights() {
      const { g, t } = this;
      const y0 = this.place === 'studio' ? -4 : -16;
      for (let s = 0; s < 4; s += 1) {
        const x0 = WORLD.x + s * 100;
        for (let i = 0; i < 100; i += 1) g.px(x0 + i, y0 + Math.round(Math.sin((i / 100) * Math.PI) * 14), 'k');
        for (let i = 10; i < 100; i += 16) {
          const y = y0 + Math.round(Math.sin((i / 100) * Math.PI) * 14) + 1;
          const c = ['s', 'h', 'X', 'H'][(s * 6 + i / 16) & 3];
          const lit = (Math.floor(t / 700) + i + s) % 5 > 0 || this.kip.still;
          g.rect(x0 + i, y, 2, 1, 'q');
          g.rect(x0 + i, y + 1, 2, 3, lit ? c : 'o');
          if (lit) g.alpha(0.13, () => g.circ(x0 + i, y + 2, 5, c));
        }
      }
    }

    drawDesk() {
      const { g, t } = this;
      this.thing('lamp', this.lamp ? 'lamp_on' : 'lamp_off', SPOTS.lamp.x + this.sway('lamp'), SPOTS.lamp.y);
      if (this.plant) this.thing('plant', `plant_${this.plant}`, SPOTS.plant.x + this.sway('plant'), SPOTS.plant.y);
      if (this.has.duck) this.thing('duck', 'duck', SPOTS.duck.x + this.sway('duck'), SPOTS.duck.y);
      const beat = this.playing && !this.kip.still ? Math.round(Math.abs(Math.sin(t / 300))) : 0;
      this.thing('tape', 'tape', SPOTS.tape.x, SPOTS.tape.y - beat);
      const reel = this.playing ? Math.floor(t / 130) % 3 : 0;
      const at = (x, y) => [SPOTS.tape.x + x, SPOTS.tape.y - beat + y];
      g.rect(...at(8, 9), 28, 2, STRIPE[this.tape] || STRIPE.lofi);
      for (const x of [8, 29]) g.img(Art.images[`reel_${reel}`], ...at(x, 14));
      if (this.playing) g.rect(...at(35, 25), 3, 1, 'H');
      this.thing('mug', this.has.gold ? 'mug_gold' : 'mug', SPOTS.mug.x + this.sway('mug'), SPOTS.mug.y);
      const wisps = this.steam ? 5 : 2;
      for (let i = 0; i < wisps; i += 1) {
        const q = this.kip.still ? 0.4 : (t / 1900 + i / wisps) % 1;
        g.alpha((1 - q) * 0.55, () => g.rect(99 + Math.sin(q * 7 + i) * 2 + (i % 2) * 3, 147 - q * (this.steam ? 22 : 13), 1, 2, 'W'));
      }
    }

    drawKit() {
      const { x, y } = SPOTS.kit;
      const frameNo = this.kip.still ? 0 : [0, 1, 2, 1][Math.floor(this.t / 420) % 4];
      const lift = this.kitJoy ? Math.round(Math.abs(Math.sin(this.kitJoy / 90)) * 2) : 0;
      this.thing('kit', `kit_sit_${frameNo}`, x, y - lift);
      if (this.kitJoy || this.t % 4700 < 140) this.g.img(Art.images.kit_blink, x, y - lift);
    }

    drawNap() {
      const { x, y } = this.napAt();
      const { g, t } = this;
      this.thing('kit', `kit_nap_${this.kip.still ? 0 : Math.floor(t / 900) % 2}`, x, y - (this.home && !this.kip.wear.head ? 6 : 0));
      const q = (t / 1900) % 1;
      if (q < 0.8 && !this.kip.still) g.text(x - 5 - q * 5, y - 2 - q * 12, 'Z', 'K');
    }

    /** Night falls in flat steps, so the light stays pixel art: a dark sheet with holes, then a little warm glow. */
    drawLight(kipY) {
      const { g, cam, t } = this;
      const s = this.shade.getContext('2d');
      const sg = new G(s);
      const studio = this.place === 'studio';
      s.setTransform(1, 0, 0, 1, 0, 0);
      s.globalCompositeOperation = 'source-over';
      s.clearRect(0, 0, cam.w, cam.h);
      sg.rect(0, 0, cam.w, cam.h, `rgba(12,7,26,${(this.lamp ? 0.27 : 0.6) * (1 - this.outside.light() * 0.65)})`);
      s.setTransform(1, 0, 0, 1, -cam.x, -cam.y);
      s.globalCompositeOperation = 'destination-out';
      const cut = (cx, cy, rings) => rings.forEach(([rx, ry, a]) => sg.ell(cx, cy, rx, ry, `rgba(0,0,0,${a})`));
      if (this.lamp) cut(88, 118, [[104, 72, 0.3], [78, 56, 0.35], [54, 40, 0.45], [30, 25, 0.5]]);
      if (this.home) cut(FACE.x, kipY + 54, [[82, 58, 0.2], [60, 44, 0.25], [44, 34, 0.3]]);
      if (studio) sg.rect(WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h, 'rgba(0,0,0,.75)');
      if (studio && this.has.onair && this.focusing) sg.rect(202, 8, 48, 19, 'rgba(0,0,0,.9)');
      if (this.has.lights || this.pieces.some((p) => p.spot === 'garland')) sg.rect(WORLD.x, -18, WORLD.w, 34, 'rgba(0,0,0,.35)');
      g.x.drawImage(this.shade, cam.x, cam.y);

      const flicker = this.kip.still ? 1 : 0.94 + Math.sin(t / 70) * 0.02 + Math.sin(t / 410) * 0.03;
      const add = (cx, cy, c, rings) => rings.forEach(([rx, ry, a]) => g.alpha(a * flicker, () => g.ell(cx, cy, rx, ry, c)));
      g.x.globalCompositeOperation = 'lighter';
      if (this.lamp) add(88, 122, '#ffb450', [[70, 52, 0.035], [46, 34, 0.05], [26, 20, 0.07]]);
      if (this.home) add(FACE.x, kipY + 54, this.kip.glow(), [[70, 50, 0.04], [50, 38, 0.05]]);
      if (this.home) add(FACE.x, KIP.y + 98, this.kip.glow(), [[40, 5, 0.12]]);
      g.x.globalCompositeOperation = 'source-over';
    }

    drawBits() {
      const { g, t } = this;
      for (const b of this.bits) {
        if (b.kind === 'heart') g.grid(b.x, b.y, ICON.heartS);
        else if (b.kind === 'note') g.grid(b.x, b.y, '.xx\n.x.\nxx.');
        else g.rect(b.x, b.y, 2, (Math.floor(t / 90 + b.x) % 2) + 1, b.c);
      }
    }
  }

  const api = { Room, KIP, FACE, SPOTS, WORLD, THINGS, STUDIO_ONLY, PLANTS, frame, placeOfPiece };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipRoom = api;
})(typeof window !== 'undefined' ? window : globalThis);
