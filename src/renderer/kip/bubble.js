// What Kip says: a pixel frame drawn on his grid with real, readable text inside. Letters arrive one at a time while
// his mouth moves. Shapes: say, shout (spiky), think (a cloud), heads (a titled card) and icon (one small picture).
(function (root) {
  'use strict';
  const { G, ICON, canvas, clamp, still } = root.PolyKitKipPixel || require('./pixel.js');

  const EDGE = 10; // room around the frame for spikes and tails, in art pixels
  const INK = 'k';
  const PAPER = { say: ['#fff6e0', '#e9d9b8'], shout: ['#ffe7a8', '#f2c25c'] };
  const TONES = { class: 'z', exam: 'b', due: 'q', cards: 'z', timer: 'q', addon: 'L' };

  const LONGEST_MS = 10000;

  /** How long a line stays once it is all there. */
  const readingMs = (text, hasButtons) => Math.min(LONGEST_MS, Math.max(hasButtons ? 9000 : 3200, 1800 + text.length * 58));

  /** The pause after a letter: he breathes at the end of a sentence. */
  function pauseAfter(ch, last) {
    if (/[.!?]/.test(ch) && !last) return 260;
    return ch === ',' ? 130 : 24;
  }

  function drawTail(g, o, w, h, grow, colour) {
    const reach = o.icon ? 3 : 5;
    const at = clamp(Math.round(o.tailAt * w), 9, Math.max(9, w - 14));
    const side = o.icon ? h >> 1 : clamp(h - 11, 6, h);
    for (let i = grow ? 0 : -3; i < reach + (grow ? 3 : 1); i += 1) {
      const half = (i < 0 ? reach : reach - Math.floor(i * 0.62)) - (grow ? 0 : 1);
      if (half < 0) continue;
      const lean = Math.max(0, Math.floor(i * 0.5));
      if (o.tail === 'down') g.rect(EDGE + at - half + lean, EDGE + h - 1 + i, half * 2 + 1, 1, colour);
      if (o.tail === 'up') g.rect(EDGE + at - half + lean, EDGE - i, half * 2 + 1, 1, colour);
      if (o.tail === 'left') g.rect(EDGE - i, EDGE + side - half + lean, 1, half * 2 + 1, colour);
      if (o.tail === 'right') g.rect(EDGE + w - 1 + i, EDGE + side - half + lean, 1, half * 2 + 1, colour);
    }
  }

  function drawThink(g, o, w, h) {
    const cloud = (grow, c) => {
      for (let i = 0; i <= w; i += 7) {
        g.circ(EDGE + clamp(i, 3, w - 4), EDGE + 3, 4 + grow, c);
        g.circ(EDGE + clamp(i + 3, 3, w - 4), EDGE + h - 4, 4 + grow, c);
      }
      for (let j = 3; j < h - 3; j += 6) for (const x of [3, w - 4]) g.circ(EDGE + x, EDGE + j, 4 + grow, c);
      g.rect(EDGE + 3, EDGE + 3, w - 6, h - 6, c);
    };
    cloud(1, INK);
    cloud(0, PAPER.say[0]);
    const at = clamp(Math.round(o.tailAt * w), 9, w - 14);
    const dots = {
      left: [[-4, h - 6], [-7, h]], right: [[w + 4, h - 6], [w + 7, h]], down: [[at, h + 3], [at + 4, h + 7]], up: [[at, -3], [at + 4, -7]],
    }[o.tail];
    g.circ(EDGE + dots[0][0], EDGE + dots[0][1], 2, INK);
    g.circ(EDGE + dots[0][0], EDGE + dots[0][1], 1, PAPER.say[0]);
    g.rect(EDGE + dots[1][0] - 1, EDGE + dots[1][1] - 1, 3, 3, INK);
    g.px(EDGE + dots[1][0], EDGE + dots[1][1], PAPER.say[0]);
  }

  function drawShout(g, o, w, h) {
    const zig = (i) => { const q = i % 8; return Math.round((q < 4 ? q : 8 - q) * 0.9); };
    const spikes = (grow, c) => {
      for (let i = -grow; i < w + grow; i += 1) {
        const top = zig(i + 8);
        g.rect(EDGE + i, EDGE - 2 + top - grow, 1, h + 4 - top - zig(i + 11) + grow * 2, c);
      }
      for (let j = 3; j < h - 3; j += 1) {
        const left = zig(j + 6);
        g.rect(EDGE - 3 + left - grow, EDGE + j, w + 6 - left - zig(j + 3) + grow * 2, 1, c);
      }
    };
    spikes(1, INK);
    drawTail(g, o, w, h, true, INK);
    spikes(0, PAPER.shout[0]);
    drawTail(g, o, w, h, false, PAPER.shout[0]);
  }

  function drawSay(g, o, w, h, headBottom) {
    const [paper, shade] = PAPER.say;
    g.rr(EDGE, EDGE, w, h, 4, INK);
    drawTail(g, o, w, h, true, INK);
    g.rr(EDGE + 1, EDGE + 1, w - 2, h - 2, 3, paper);
    g.rect(EDGE + 3, EDGE + h - 3, w - 6, 2, shade);
    if (headBottom) {
      g.rr(EDGE + 1, EDGE + 1, w - 2, headBottom + 3, 3, TONES[o.tone] || TONES.timer);
      g.rect(EDGE + 1, EDGE + headBottom, w - 2, 4, paper);
      g.rect(EDGE + 1, EDGE + headBottom - 1, w - 2, 1, INK);
    }
    drawTail(g, o, w, h, false, paper);
  }

  class Bubble {
    /** host: the box it is placed in. live: an aria-live element. sound: sound.js. */
    constructor({ host, live, sound }) {
      this.live = live;
      this.sound = sound;
      this.timers = new Set();
      this.el = root.document.createElement('div');
      this.el.className = 'kip-bubble';
      this.el.hidden = true;
      this.frame = canvas(1, 1);
      this.body = root.document.createElement('div');
      this.body.className = 'kip-bubble-body';
      this.el.append(this.frame, this.body);
      host.append(this.el);
      this.open = false;
      this.onHide = null;
      // the frame always fits the words, also when their font arrives late
      this.fitter = new root.ResizeObserver(() => this.open && this.paint());
      this.fitter.observe(this.body);
      this.el.addEventListener('pointerenter', () => { this.held = true; });
      this.el.addEventListener('pointerleave', () => { this.held = false; });
      this.el.addEventListener('click', (e) => { if (!e.target.closest('button')) this.finish(); });
    }

    later(fn, ms) {
      const id = root.setTimeout(() => {
        this.timers.delete(id);
        fn();
      }, ms);
      this.timers.add(id);
    }

    clear() {
      for (const id of this.timers) root.clearTimeout(id);
      this.timers.clear();
      if (this.kip) this.kip.talking = false;
    }

    hide() {
      this.clear();
      if (!this.open) return;
      this.open = false;
      this.held = false;
      this.el.classList.add('is-leaving');
      this.later(() => {
        this.el.hidden = true;
        this.el.classList.remove('is-leaving');
      }, 130);
      this.onHide?.();
    }

    /**
     * o: { kind: 'say' | 'shout' | 'think' | 'heads', text, icon, title, tone, buttons: [[label, id]], onButton(id),
     *   stay: up until its X or a button is pressed, onDismiss(): one of them was pressed, quiet: all there at once, without a word aloud,
     *   tail: 'down' | 'up' | 'left' | 'right', tailAt: 0 to 1 or a function of its width, scale (CSS px per art px), maxWidth, maxHeight
     *   (smaller letters when it would be taller), ms, place(el, w, h) }
     */
    show(kip, o) {
      this.clear();
      this.kip = kip;
      this.o = o;
      this.open = true;
      this.done = false;
      this.letters = [];
      this.body.replaceChildren();
      this.body.style.maxWidth = `${Math.floor(o.maxWidth)}px`;
      this.el.hidden = false;
      this.el.classList.remove('is-leaving', 'is-new', 'is-shout');
      this.el.dataset.kind = o.icon ? 'icon' : o.kind;
      if (o.icon) this.fillIcon();
      else this.fillText();
      this.paint();
      if (o.quiet) return this.finish();
      void this.el.offsetWidth; // replays the entrance
      this.el.classList.add('is-new');
      if (o.kind === 'shout') this.el.classList.add('is-shout');
      if (o.icon) return this.later(() => this.hide(), o.ms || 1700);
      return this.type();
    }

    /** Whether he is still telling it. News that stays up is said once it is all there. */
    get speaking() { return this.open && !(this.o.stay && this.done); }

    dismiss() {
      this.hide();
      this.o.onDismiss?.();
    }

    fillIcon() {
      const rows = ICON[this.o.icon].split('\n');
      const c = canvas(Math.max(...rows.map((r) => r.length)), rows.length);
      new G(c.getContext('2d')).grid(0, 0, ICON[this.o.icon]);
      c.className = 'kip-bubble-icon';
      c.style.width = `${c.width * this.o.scale}px`;
      this.body.append(c);
    }

    fillText() {
      const { o } = this;
      const make = (tag, className, text) => {
        const el = root.document.createElement(tag);
        if (className) el.className = className;
        if (text) el.textContent = text;
        return el;
      };
      if (o.title) this.body.append(make('b', 'kip-bubble-title', o.title));
      const p = make('p');
      p.setAttribute('aria-hidden', 'true'); // the live region says it once, whole
      for (const part of o.text.split(/(\s+)/)) {
        if (!part.trim()) {
          p.append(part ? ' ' : '');
          continue;
        }
        const word = make('span', 'kip-word');
        for (const ch of part) {
          const letter = make('i', 'is-waiting', ch);
          word.append(letter);
          this.letters.push(letter);
        }
        p.append(word);
      }
      this.body.append(p);
      if (o.buttons?.length) {
        const row = make('div', 'kip-bubble-buttons');
        o.buttons.forEach(([label, id], i) => {
          const b = make('button', i ? '' : 'is-first', label);
          b.type = 'button';
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            this.dismiss();
            o.onButton?.(id);
          });
          row.append(b);
        });
        this.body.append(row);
      }
      if (o.stay) {
        const x = make('button', 'kip-bubble-close');
        x.type = 'button';
        x.title = 'Dismiss';
        x.setAttribute('aria-label', 'Dismiss');
        const c = canvas(5, 5);
        new G(c.getContext('2d')).grid(0, 0, ICON.close);
        x.append(c);
        x.addEventListener('click', (e) => {
          e.stopPropagation();
          this.dismiss();
        });
        this.body.append(x);
      }
      if (this.live && !o.quiet) this.live.textContent = `${o.title ? `${o.title}. ` : ''}${o.text}`;
    }

    type() {
      if (still()) return this.finish();
      const { kind } = this.o;
      let i = 0;
      this.kip.talking = kind !== 'think';
      const next = () => {
        const letter = this.letters[i];
        i += 1;
        if (!letter) return this.finish();
        letter.className = '';
        const wait = pauseAfter(letter.textContent, i >= this.letters.length);
        if (i % 3 === 1 && /\w/.test(letter.textContent)) this.sound?.blip(kind === 'shout');
        this.kip.talking = kind !== 'think' && wait < 200;
        return this.later(next, wait);
      };
      return this.later(next, 140);
    }

    /** Shows the whole line at once and starts the time it stays. A second call puts it away, unless it is to stay. */
    finish() {
      if (this.done && this.o.stay) return undefined;
      if (this.done || this.o.icon) return this.hide();
      this.clear();
      this.done = true;
      for (const letter of this.letters) letter.className = '';
      if (this.o.stay) return undefined;
      const leave = () => {
        // not while somebody is reading it or has a button focused
        if (this.held || this.el.contains(root.document.activeElement)) return this.later(leave, 900);
        return this.hide();
      };
      return this.later(leave, this.o.ms || readingMs(this.o.text, Boolean(this.o.buttons?.length)));
    }

    /** The place it is in has a new size: `spot` replaces where it goes and how wide it may be. */
    refit(spot) {
      Object.assign(this.o, spot);
      this.body.style.maxWidth = `${Math.floor(this.o.maxWidth)}px`;
      this.paint();
    }

    paint() {
      const { body, frame } = this;
      const k = this.o.scale;
      const extra = this.o.kind === 'think' || this.o.kind === 'shout' ? 1 : 0;
      body.style.padding = this.o.icon ? `${2 * k}px ${3 * k}px` : `${Math.max(8, 3 * k)}px ${Math.max(11, 5 * k)}px`;
      this.el.classList.remove('is-tight');
      if (this.o.maxHeight && body.offsetHeight > this.o.maxHeight) this.el.classList.add('is-tight');
      const w = Math.ceil(body.offsetWidth / k) + extra * 2;
      const h = Math.ceil(body.offsetHeight / k) + extra * 2;
      frame.width = w + EDGE * 2;
      frame.height = h + EDGE * 2;
      frame.style.width = `${frame.width * k}px`;
      frame.style.left = `${-(EDGE + extra) * k}px`;
      frame.style.top = `${-(EDGE + extra) * k}px`;
      const g = new G(frame.getContext('2d'));
      const tailAt = typeof this.o.tailAt === 'function' ? this.o.tailAt(body.offsetWidth) : this.o.tailAt ?? 0.5;
      const o = { ...this.o, tailAt };
      const title = body.querySelector('.kip-bubble-title');
      const headBottom = title ? Math.round((title.offsetTop + title.offsetHeight + 4) / k) : 0;
      if (o.kind === 'think') drawThink(g, o, w, h);
      else if (o.kind === 'shout') drawShout(g, o, w, h);
      else drawSay(g, o, w, h, headBottom);
      o.place(this.el, body.offsetWidth, body.offsetHeight);
    }

    dispose() {
      this.clear();
      this.fitter.disconnect();
      this.el.remove();
    }
  }

  const api = { Bubble, readingMs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipBubble = api;
})(typeof window !== 'undefined' ? window : globalThis);
