// Desktop Kip's body: the same Kip as on Today (kip/sprite.js) on a see-through canvas, with legs and arms for the
// moments he needs them, a lean into every swing and throw, a squash when he lands, and his hand on the side of the
// screen when he hangs on to it or is tucked behind it.
// Where the window is belongs to main (src/main/kipGeometry.js); this only draws what it shows.
(function (root) {
  'use strict';
  const { G, ICON, canvas, clamp } = root.PolyKitKipPixel;
  const { FLOOR, BODY } = root.PolyKitKipSprite;

  // The same numbers as kipGeometry.js: where he stands in his window, and his size in pixels per art pixel.
  const STAND = { x: 380, y: 390 };
  const SCALES = { small: 1.25, normal: 1.75, large: 2.25 };
  const MIDDLE = 52;
  const ART = { w: 148, h: 144, x: 22, y: 36 }; // his canvas, and where his own 0, 0 is on it
  const LEGS = 12; // how far his legs lift him, or hang below him at the side of the screen
  const LEAN_AT = 130; // the speed (pixels a second) that tips him over by one art pixel
  const MAX_LEAN = 10;
  const GLASS_W = 54;
  const HAND_AT = 72; // the height of the hand that holds on to the side

  /** How many pixels of his glass show when the side of the screen is at `wall` (art pixels from his left edge). */
  const glassShown = (side, wall) => clamp(Math.round(side === 'left' ? 86 - wall : wall - 18), 0, GLASS_W);

  class Body {
    constructor(canvasEl, kip) {
      this.el = canvasEl;
      this.kip = kip;
      this.art = canvas(ART.w, ART.h);
      this.g = new G(this.art.getContext('2d'));
      this.tipped = canvas(ART.w, ART.h);
      this.size = '';
      this.pose = 'idle';
      this.edge = 'bottom';
      this.tucked = false;
      this.wall = 0; // where the side of the screen is, in screen pixels
      this.dir = 1;
      this.waveUntil = 0;
      this.kickUntil = 0;
      this.vx = 0; // how fast he is going sideways
      this.wasAt = root.screenX;
      this.squash = 0;
      this.sideways = false;
      this.bits = [];
      this.setSize('normal');
    }

    setSize(size) {
      const ratio = root.devicePixelRatio || 1;
      if (!SCALES[size] || (size === this.size && ratio === this.ratio)) return;
      this.size = size;
      this.ratio = ratio;
      this.scale = SCALES[size];
      const exact = this.scale * ratio;
      const whole = Math.abs(Math.round(exact) - exact) < 0.02;
      // between two whole sizes he is drawn larger and scaled down, so his pixels keep an even width
      this.k = whole ? Math.round(exact) : Math.ceil(exact * 2);
      Object.assign(this.el, { width: ART.w * this.k, height: ART.h * this.k });
      Object.assign(this.el.style, {
        width: `${ART.w * this.scale}px`,
        height: `${ART.h * this.scale}px`,
        left: `${STAND.x - (MIDDLE + ART.x) * this.scale}px`,
        top: `${STAND.y - (FLOOR + ART.y) * this.scale}px`,
        imageRendering: whole ? 'pixelated' : 'auto',
      });
    }

    /** Let go of gently next to a side, off the floor: he hangs on to it. */
    get clings() { return this.pose === 'idle' && !this.tucked && this.edge !== 'bottom'; }

    /** At a side of the screen: his words go beside him instead of over his head. */
    get atSide() { return this.tucked || this.clings; }

    /** Whether he is mirrored: behind the left side, so his glass is what shows. */
    get flip() { return this.tucked && this.edge === 'left'; }

    /** A place in the window (CSS pixels) in his own pixels. */
    toKip(x, y) { return [(x - STAND.x) / this.scale + MIDDLE, (y - STAND.y) / this.scale + FLOOR, this.flip]; }

    /** His own pixels to a place in the window. */
    toWindow(x, y) { return [(x - MIDDLE) * this.scale + STAND.x, (y - FLOOR) * this.scale + STAND.y]; }

    /** The side of the screen in his own pixels, wherever the window is now. His case touches it while he hangs on. */
    wallAt() {
      if (this.clings) return this.edge === 'left' ? BODY.x : BODY.x + BODY.w;
      return this.toKip(this.wall - root.screenX, 0)[0];
    }

    /** He hit something: how hard (0 to 200) and whether it was a wall. */
    hit(strength, side) {
      this.squash = Math.min(200, strength * 0.12);
      this.sideways = side === 'left' || side === 'right';
    }

    /** Hearts, stars or notes that float up from him. */
    puff(icon, count) {
      if (this.kip.still) return;
      for (let i = 0; i < count; i += 1) this.bits.push({ icon, x: MIDDLE + (i - (count - 1) / 2) * 16, y: 22, age: -i * 110 });
    }

    step(dt) {
      this.swing(dt);
      this.squash = Math.max(0, this.squash - dt);
      for (const b of this.bits) b.age += dt;
      this.bits = this.bits.filter((b) => b.age < 1100);
      this.kip.peek = this.tucked ? { side: this.edge === 'left' ? -1 : 1, w: glassShown(this.edge, this.wallAt()) } : null;
    }

    /** Carried, he swings after the cursor; thrown, he leans the way he flies (main says how fast). */
    swing(dt) {
      const at = root.screenX;
      if (this.pose === 'carried') this.vx += (((at - this.wasAt) / dt) * 1000 - this.vx) * (1 - Math.exp(-dt / 110));
      else if (this.pose !== 'flying') this.vx = 0;
      this.wasAt = at;
    }

    limbs() {
      const { pose, kip } = this;
      const waves = this.waveUntil > kip.t;
      if (this.clings) return { legs: this.kickUntil > kip.t ? 'kick' : 'hang', ...(waves ? { arms: 'wave', side: this.edge === 'left' ? 1 : -1 } : {}) };
      if (pose === 'carried') return { legs: 'hang', arms: 'hang' };
      if (pose === 'flying') return { legs: 'hang', arms: 'up' };
      if (pose === 'walk') return { legs: 'walk', arms: 'hang', dir: this.dir };
      return waves && !this.tucked ? { arms: 'wave' } : {};
    }

    lift() {
      const { t, bop, still } = this.kip;
      if (still || this.clings) return 0;
      if (this.pose === 'walk') return Math.round(Math.abs(Math.sin(t / 95)) * 2);
      return bop && !this.tucked ? Math.round(Math.abs(Math.sin(t / 300))) : 0;
    }

    /** How many pixels the top of him is ahead of his feet. */
    lean() {
      if (this.kip.still) return 0;
      if (this.pose === 'walk') return Math.round(Math.sin(this.kip.t / 95) * 1.4);
      return clamp(Math.round(this.vx / LEAN_AT), -MAX_LEAN, MAX_LEAN);
    }

    draw() {
      const { g, kip, flip } = this;
      g.x.clearRect(0, 0, ART.w, ART.h);
      kip.drawScreen();
      const onFloor = this.edge === 'bottom' && !this.tucked && this.pose !== 'carried' && this.pose !== 'flying';
      if (onFloor) g.alpha(0.28, () => g.ell(ART.x + MIDDLE, ART.y + FLOOR, 44, 2, 'k'));
      // hanging, his legs reach below him instead of lifting him
      const by = kip.drawBody(g, ART.x, ART.y - this.lift() + (this.clings ? LEGS : 0), { flip, ...this.limbs() });
      kip.blitScreen(g, ART.x, by, flip);
      if (this.tucked || this.clings) this.drawHand(by + HAND_AT);
      for (const b of this.bits) if (b.age >= 0) g.grid(ART.x + Math.round(b.x - 3 + Math.sin(b.age / 160) * 3), ART.y + Math.round(b.y - b.age / 26), ICON[b.icon]);
      const lean = this.lean();
      if (lean) this.tip(lean);
      this.present();
    }

    /** Leans the picture row by row, so every pixel stays on the grid. */
    tip(lean) {
      const copy = this.tipped.getContext('2d');
      copy.clearRect(0, 0, ART.w, ART.h);
      copy.drawImage(this.art, 0, 0);
      this.g.x.clearRect(0, 0, ART.w, ART.h);
      const feet = ART.y + FLOOR;
      for (let y = 0; y < ART.h; y += 1) this.g.x.drawImage(this.tipped, 0, y, ART.w, 1, Math.round((lean * (feet - y)) / FLOOR), y, ART.w, 1);
    }

    /** Three fingers around the side of the screen, from `top` down. */
    drawHand(top) {
      const { g } = this;
      const left = this.edge === 'left';
      const at = Math.round(this.wallAt()) + ART.x + (left ? 0 : -7);
      for (let i = 0; i < 3; i += 1) {
        const y = top + i * 5;
        g.rr(at - (left ? 2 : 0), y, 9, 6, 2, 'k');
        g.rr(at - (left ? 2 : -1), y + 1, 8, 4, 2, 'r');
        g.hline(at + (left ? 1 : 2), y + 1, 3, 's');
      }
    }

    /** Puts the art on the page at whole device pixels, flattened a little while he is squashed. */
    present() {
      const { k, art } = this;
      const x = this.el.getContext('2d');
      const q = this.kip.still ? 0 : Math.round((this.squash / 200) * 7);
      const base = ART.y + FLOOR + 1;
      x.imageSmoothingEnabled = false;
      x.clearRect(0, 0, this.el.width, this.el.height);
      if (!q) x.drawImage(art, 0, 0, ART.w * k, ART.h * k);
      else if (this.sideways) x.drawImage(art, q * k, -q * k, (ART.w - q * 2) * k, (ART.h + q) * k);
      else x.drawImage(art, 0, 0, ART.w, base, -q * k, q * k, (ART.w + q * 2) * k, (base - q) * k);
    }

    waveFor(ms) { this.waveUntil = this.kip.t + ms; }

    /** Hanging on to a side: he kicks his legs for a while. */
    kickFor(ms) { this.kickUntil = this.kip.t + ms; }

    /** For a bubble beside him: the x where his glass ends while tucked, or his case while he hangs on. */
    sideEdge() {
      if (this.clings) return this.toWindow(this.edge === 'left' ? BODY.x + BODY.w : BODY.x, 0)[0];
      const wall = this.wall - root.screenX;
      const reach = (glassShown(this.edge, this.wallAt()) + 13) * this.scale;
      return this.edge === 'left' ? wall + reach : wall - reach;
    }
  }

  root.PolyKitKipPetBody = { Body, STAND, SCALES, glassShown };
})(window);
