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
