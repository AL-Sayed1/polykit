// A room with Kip in it, alive inside any element: his canvas, his bubble, his eyes on the pointer and one draw loop.
// Used by his Today card and by the wardrobe.
(function (root) {
  'use strict';
  const { Kip } = root.PolyKitKipSprite || require('./sprite.js');
  const { clamp } = root.PolyKitKipPixel || require('./pixel.js');
  const { Room, KIP, FACE, WORLD } = root.PolyKitKipRoom || require('./room.js');
  const { Bubble } = root.PolyKitKipBubble || require('./bubble.js');
  const { Life } = root.PolyKitKipLife || require('./life.js');

  const FRAME_MS = 30;
  const STILL_FRAME_MS = 120; // with less motion he only needs to react

  class Stage {
    /**
     * scene: the element to fill; canvas and live (aria-live) are inside it. seen(): whether anybody can see it now.
     * life: options for kip/life.js. onStep(ms): each drawn frame. onFit(): the scene has a new size.
     */
    constructor({ scene, canvas, live, sound, channels, seen, life, onStep, onFit }) {
      Object.assign(this, { scene, sound, seen, onStep, onFit });
      this.kip = new Kip({ channels });
      this.room = new Room(canvas, this.kip);
      this.bubble = new Bubble({ host: scene, live, sound });
      this.life = new Life({
        kip: this.kip,
        emote: (icon, face) => this.emote(icon, face),
        music: () => this.room.playing,
        ...life,
        more: () => [() => { this.room.hop = 300; }, () => { this.room.wave = 1200; }],
      });
      this.raf = 0;
      this.last = 0;
      this.words = null; // what his bubble says, null for a picture
      this.beside = null; // what the view is turned to, next to Kip
      this.off = new AbortController();
      this.frame = this.frame.bind(this);
      this.fitter = new root.ResizeObserver(() => this.fit());
      this.fitter.observe(scene);
      root.addEventListener('pointermove', (e) => this.look(e), { signal: this.off.signal, passive: true });
    }

    fit() {
      const { clientWidth: w, clientHeight: h } = this.scene;
      if (w < 40 || h < 40) return;
      this.room.resize(w, h);
      this.room.cam.x = this.viewX();
      this.onFit?.();
      if (this.bubble.open) this.bubble.refit(this.words ? this.bubbleSpot(this.words) : {});
      this.room.draw();
      this.wake();
    }

    /** Turns the view so x (in world pixels) is in it as well as Kip. Without x, back to Kip in the middle. */
    lookBeside(x = null) {
      this.beside = x;
      if (this.kip.still && this.room.cam) this.fit();
    }

    viewX() {
      const { cam } = this.room;
      if (this.beside === null) return cam.home;
      const want = clamp(Math.round(this.beside - cam.w / 2), WORLD.x, WORLD.x + WORLD.w - cam.w);
      const ends = [KIP.x + 104 - cam.w, KIP.x]; // Kip at the right edge, or at the left one
      return clamp(want, Math.min(...ends), Math.max(...ends));
    }

    /** One step of turning the view. */
    pan() {
      const { cam } = this.room;
      const left = this.viewX() - cam.x;
      if (!left) return;
      cam.x += Math.sign(left) * Math.max(1, Math.round(Math.abs(left) * 0.22));
      if (this.bubble.open) this.bubble.paint();
      this.onFit?.();
    }

    /** His eyes follow the pointer, wherever in the window it is. */
    look(e) {
      const { room } = this;
      if (!this.seen() || !room.cam) return;
      const r = this.scene.getBoundingClientRect();
      const [x, y] = room.toBox(FACE.x, FACE.y);
      this.life.look(e.clientX - r.left - x, e.clientY - r.top - y, 170 * Math.min(room.cam.scale, 2));
    }

    // ---- the loop ----
    wake() {
      if (this.raf || !this.room.cam || !this.seen()) return; // without a size yet, fit() starts it
      this.last = root.performance.now();
      this.raf = root.requestAnimationFrame(this.frame);
    }

    frame(now) {
      this.raf = 0;
      if (!this.seen()) return;
      this.raf = root.requestAnimationFrame(this.frame);
      const dt = now - this.last;
      if (dt < (this.kip.still ? STILL_FRAME_MS : FRAME_MS)) return;
      this.last = now;
      const ms = Math.min(120, dt);
      this.kip.update(ms);
      this.room.step(ms);
      this.life.step();
      this.pan();
      this.onStep?.(ms);
      this.room.draw();
    }

    // ---- speaking ----
    move(el, x, y, w, h) {
      const { scene } = this;
      const edge = 5 * this.bubbleScale(); // the frame is drawn outside the box
      el.style.left = `${Math.round(clamp(x, edge, Math.max(edge, scene.clientWidth - w - edge)))}px`;
      el.style.top = `${Math.round(clamp(y, edge, Math.max(edge, scene.clientHeight - h - edge)))}px`;
    }

    bubbleScale() {
      const ratio = root.devicePixelRatio || 1;
      return Math.max(1, Math.round(Math.min(this.room.cam.scale, 2) * ratio)) / ratio;
    }

    /** Where a bubble goes: over his head when there is room, beside him in a short scene. */
    bubbleSpot(words) {
      const { room, scene, kip } = this;
      const w = scene.clientWidth;
      const head = () => room.toBox(KIP.x + 50, KIP.y + (kip.wear.head ? -5 : 5)); // asked again whenever the view moves
      const mouth = () => room.toBox(KIP.x + 99, FACE.y + 6);
      const wide = Math.min(360, w - 28);
      const lines = Math.ceil((words.text.length * 7.4) / (wide - 34));
      const tall = lines * 20 + 24 + (words.title ? 26 : 0) + (words.buttons?.length ? 40 : 0);
      const beside = w - mouth()[0];
      const maxHeight = scene.clientHeight - 10 * this.bubbleScale();
      if (tall > head()[1] - 4 && beside >= 150) {
        return { tail: 'left', maxHeight, maxWidth: Math.min(300, beside - 24), place: (el, bw, bh) => this.move(el, mouth()[0] + 12, mouth()[1] - bh + 22, bw, bh) };
      }
      const left = (bw) => Math.max(8, Math.min(head()[0] - bw * 0.6, scene.clientWidth - bw - 8));
      return {
        tail: 'down',
        tailAt: (bw) => (head()[0] - left(bw)) / bw,
        maxHeight,
        maxWidth: wide,
        place: (el, bw, bh) => this.move(el, left(bw), head()[1] - bh - 6 * Math.min(room.cam.scale, 2), bw, bh),
      };
    }

    /** words: what kipVoice.js gives a stage. */
    say(words, onButton) {
      if (!words.quiet) this.kip.feel(words.face, 2600 + words.text.length * 40);
      if (words.party) this.party();
      this.words = words;
      this.bubble.show(this.kip, { ...words, scale: this.bubbleScale(), onButton, ...this.bubbleSpot(words) });
    }

    /** A small picture instead of words. */
    emote(icon, face) {
      if (this.bubble.open || !this.room.cam) return;
      if (face) this.kip.feel(face, 1800);
      this.words = null;
      const place = (el, w, h) => {
        const [x, y] = this.room.toBox(KIP.x + 76, KIP.y + 8);
        this.move(el, x, y - h, w, h);
      };
      this.bubble.show(this.kip, { icon, scale: this.bubbleScale(), tail: 'down', tailAt: 0.3, maxWidth: 200, place });
    }

    party(pieces = 34) {
      this.room.hop = 900;
      this.room.puff(FACE.x, KIP.y + 18, 'confetti', pieces);
      this.kip.shake(4, 2);
      this.sound.fanfare();
    }

    dispose() {
      root.cancelAnimationFrame(this.raf);
      this.off.abort();
      this.fitter.disconnect();
      this.bubble.dispose();
      this.sound.dispose();
    }
  }

  const api = { Stage };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipStage = api;
})(typeof window !== 'undefined' ? window : globalThis);
