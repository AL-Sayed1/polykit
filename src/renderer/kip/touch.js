// Hands on Kip, the same on Today and on the desktop: bend an antenna, turn the dial, change his glass, rub his face,
// draw on him, play him at Pong, poke him, or pick him up. He reacts by himself; what it means for the app (a line to
// say, a review to start) goes to `act`.
(function (root) {
  'use strict';
  const { clamp, rnd } = root.PolyKitKipPixel || require('./pixel.js');
  const { GLASS } = root.PolyKitKipLooks || require('./looks.js');

  const POKES_WITHIN = 3500; // pokes this close together count as a streak
  const RUB_TURNS = 4; // this many changes of direction in RUB_MS is petting
  const RUB_MS = 1200;
  const RUB_PX = 6;
  const SETTLE_MS = 900; // carried, thrown or just let go of, a moving pointer is not a rub yet
  const WHEEL_MS = 260;
  const CARRIED_BY = new Set(['screen', 'body', 'tassel']);
  const MOVES_FOCUS = new Set(['Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

  /** Marks the page while someone gets around with the keyboard: only then do Kip's parts show where the focus is. */
  function followKeys(page) {
    page.addEventListener('keydown', (e) => { if (MOVES_FOCUS.has(e.key)) page.documentElement.dataset.kipKeys = ''; }, true);
    page.addEventListener('pointerdown', () => { delete page.documentElement.dataset.kipKeys; }, true);
  }

  /**
   * Petting is rubbing the pointer back and forth, no button held, on a Kip who has stayed put for a moment. `x` is a
   * place on the screen, so him moving under a still pointer is not a rub. Call `busy` when he starts or stops moving.
   */
  function createPetting(t0 = 0) {
    let moving = false;
    let since = t0;
    let from = null;
    let dir = 0;
    let turns = [];
    const forget = () => {
      from = null;
      dir = 0;
      turns = [];
    };
    return {
      busy(on, t) {
        if (moving || on) {
          since = t;
          forget();
        }
        moving = on;
      },
      /** True when this movement makes it a rub. */
      move(x, t, buttons = 0) {
        if (moving || buttons || t - since < SETTLE_MS) {
          forget();
          return false;
        }
        from ??= x;
        if (Math.abs(x - from) < RUB_PX) return false;
        const next = Math.sign(x - from);
        from = x;
        if (dir && next !== dir) turns.push(t);
        dir = next;
        turns = turns.filter((at) => t - at <= RUB_MS);
        if (turns.length < RUB_TURNS) return false;
        forget();
        return true;
      },
    };
  }

  /**
   * o: {
   *   el, kip, sound,
   *   toKip(event) -> [x, y, flip]: the pointer in his own pixels,
   *   act(name, detail): 'poke' (streak), 'pet', 'antenna', 'tassel', 'glass' (id), 'channel' (id), 'press' (what his
   *     channel returned), 'art', 'wake',
   *   glasses(): the screen colours he owns, dial(): his channels in order,
   *   visiting(): he shows a channel by himself or hides, so his glass is poked and carried like the rest of him,
   *   wheelAnywhere: turn the dial from any part of him (on Today only the dial does, so the page still scrolls),
   *   hold(on): a press began or ended,
   *   drag: { threshold, canStart(), start(event, dx, dy), end(event, cancelled) }
   * }
   */
  class Touch {
    constructor(o) {
      Object.assign(this, o);
      this.press = null;
      this.petting = createPetting(Date.now());
      this.pokes = 0;
      this.pokedAt = -1e9;
      this.wheeledAt = -1e9;
      this.off = new AbortController();
      const on = (type, fn, options) => this.el.addEventListener(type, fn, { signal: this.off.signal, ...options });
      on('pointerdown', (e) => this.down(e));
      on('pointermove', (e) => this.move(e));
      on('pointerup', (e) => this.up(e, false));
      on('pointercancel', (e) => this.up(e, true));
      on('lostpointercapture', (e) => this.up(e, true));
      on('pointerleave', () => this.channel().leave?.());
      on('wheel', (e) => this.wheel(e), { passive: false });
      on('keydown', (e) => this.key(e));
      root.addEventListener('blur', () => this.cancel(), { signal: this.off.signal });
      on('focus', () => { this.kip.lit = 'kipKeys' in root.document.documentElement.dataset; });
      on('blur', () => { this.kip.lit = false; });
    }

    destroy() { this.off.abort(); }

    /** Lets go of him without it counting as a click or a throw. */
    cancel(e = {}) { if (this.press) this.up({ ...e, pointerId: this.press.id }, true); }

    channel() { return this.kip.channels.CHANNELS[this.kip.chan]; }

    /** Whether a press on his glass goes to the channel that is on. */
    plays() { return !this.visiting?.(); }

    at(e) {
      const [x, y, flip] = this.toKip(e);
      return this.kip.hit(x, y, flip);
    }

    /** Turns the dial by one. */
    turn(step) {
      const dial = this.dial();
      const at = Math.max(0, dial.indexOf(this.kip.chan));
      const id = dial[(at + step + dial.length) % dial.length];
      this.kip.tune(id);
      this.sound?.click();
      this.act('channel', id);
    }

    poke() {
      const { kip } = this;
      this.pokes = kip.t - this.pokedAt < POKES_WITHIN ? this.pokes + 1 : 1;
      this.pokedAt = kip.t;
      this.sound?.boop();
      kip.shake(rnd(-6, 6), 3);
      this.act('poke', this.pokes);
    }

    down(e) {
      if (e.button !== 0 || this.press) return;
      const hit = this.at(e);
      if (!hit) return;
      e.preventDefault();
      this.kip.lit = false;
      this.el.focus({ preventScroll: true });
      this.el.setPointerCapture(e.pointerId);
      this.press = { hit, id: e.pointerId, x: e.screenX, y: e.screenY, moved: false, woke: this.act('wake') === true };
      this.hold?.(true);
      this.petting.busy(true, Date.now());
      if (hit.part === 'antenna') this.kip.ant[hit.i].held = true;
      if (hit.part === 'screen' && this.channel().paints && this.plays()) {
        const res = this.channel().press(hit.sx, hit.sy, this.kip);
        if (res === 'wipe') {
          this.kip.noise = this.kip.still ? 0 : 200;
          this.sound?.click();
          this.press.wiped = true;
          this.act('art');
        } else {
          this.press.paints = true;
        }
      }
    }

    move(e) {
      if (!this.press) return this.hover(e);
      if (!(e.buttons & 1)) return this.cancel(e); // the release was lost
      const p = this.press;
      const far = Math.hypot(e.screenX - p.x, e.screenY - p.y);
      if (far > 5) p.moved = true;
      if (p.hit.part === 'antenna') {
        const [x, y] = this.toKip(e);
        const antenna = this.kip.ant[p.hit.i];
        antenna.a = this.kip.leanTo(p.hit.i, x, y);
        antenna.v = 0;
        return undefined;
      }
      if (p.paints) {
        const over = this.at(e);
        if (over?.part === 'screen') this.channel().drag(over.sx, over.sy);
        return undefined;
      }
      if (p.carrying) return undefined;
      if (this.drag && far > this.drag.threshold && CARRIED_BY.has(p.hit.part) && this.drag.canStart()) {
        p.carrying = true;
        this.drag.start(e, e.screenX - p.x, e.screenY - p.y);
      }
      return undefined;
    }

    hover(e) {
      const hit = this.at(e);
      const onScreen = hit?.part === 'screen';
      const channel = this.channel();
      const overClear = onScreen && channel.onClear?.(hit.sx, hit.sy);
      this.el.style.cursor = overClear ? 'pointer' : this.cursorFor(hit);
      this.el.title = overClear ? 'Clear drawing' : '';
      if (onScreen) channel.hover?.(hit.sx, hit.sy);
      else channel.leave?.();
      // moving over his glass is not a rub where that plays Pong or draws
      if (!hit || (onScreen && (channel.hover || channel.paints))) return;
      if (!this.petting.move(e.screenX, Date.now(), e.buttons)) return;
      this.sound?.coo();
      this.act('pet');
    }

    cursorFor(hit) {
      if (!hit) return 'default';
      if (hit.part === 'dial' || hit.part === 'button') return 'pointer';
      if (hit.part !== 'screen') return 'grab';
      if (!this.plays()) return 'grab';
      if (this.channel().paints) return 'crosshair';
      return this.kip.chan === 'pong' ? 'none' : 'pointer';
    }

    up(e, cancelled) {
      const p = this.press;
      if (!p || e.pointerId !== p.id) return;
      this.press = null;
      if (this.el.hasPointerCapture(p.id)) this.el.releasePointerCapture(p.id);
      this.hold?.(false);
      this.petting.busy(false, Date.now());
      if (p.hit.part === 'antenna') this.letGo(p);
      else if (p.wiped) return;
      else if (p.paints) {
        if (this.channel().up() === 'art') this.act('art');
      } else if (p.carrying) this.drag.end(e, cancelled);
      else if (!cancelled && !p.woke) this.tap(p.hit, e);
    }

    letGo({ hit, moved }) {
      const antenna = this.kip.ant[hit.i];
      antenna.held = false;
      antenna.v = -antenna.a * 9;
      this.sound?.boop();
      const channel = this.channel();
      if (channel.paints && channel.count) { // like shaking a sketch toy
        channel.wipe();
        this.kip.noise = this.kip.still ? 0 : 200;
        this.act('art');
      } else if (moved) this.act('antenna');
      if (!moved) this.kip.twang(hit.i, 14);
    }

    tap(hit, e) {
      const { kip } = this;
      if (hit.part === 'dial') this.turn(e.shiftKey ? -1 : 1);
      else if (hit.part === 'button') {
        const mine = this.glasses().filter((id) => GLASS[id]);
        const id = mine[(mine.indexOf(kip.glass) + 1) % mine.length];
        kip.glass = id;
        kip.noise = kip.still ? 0 : 160;
        this.sound?.click();
        this.act('glass', id);
      } else if (hit.part === 'tassel') {
        kip.tas.v += 12;
        this.act('tassel');
      } else if (hit.part === 'screen' && this.channel().press && this.plays()) {
        this.act('press', this.channel().press(hit.sx, hit.sy, kip));
      } else this.poke();
    }

    wheel(e) {
      const hit = this.at(e);
      if (!hit || !(this.wheelAnywhere || hit.part === 'dial')) return;
      e.preventDefault();
      if (this.kip.t - this.wheeledAt < WHEEL_MS) return;
      this.wheeledAt = this.kip.t;
      this.turn(e.deltaY > 0 ? 1 : -1);
    }

    /** Enter pokes him or presses his glass, left and right turn the dial, up and down move your Pong paddle. */
    key(e) {
      const channel = this.channel();
      if (e.key === 'Escape' && this.press) return this.cancel();
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') this.turn(e.key === 'ArrowRight' ? 1 : -1);
      else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && this.kip.chan === 'pong') channel.hover(49, clamp((channel.you ?? 23) + (e.key === 'ArrowUp' ? -4 : 4), 8, 38));
      else if (e.key === 'Enter' || e.key === ' ') {
        if (this.act('wake') !== true) this.tap({ part: 'screen', sx: 27, sy: 20 }, e);
      } else return undefined;
      e.preventDefault();
      return undefined;
    }
  }

  if (root.document) followKeys(root.document);
  const api = { Touch, createPetting };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipTouch = api;
})(typeof window !== 'undefined' ? window : globalThis);
