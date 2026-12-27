// Kip's sounds: his voice blips, clicks and coos, made here with Web Audio, and the tapes, which are recordings in
// assets/tapes/ (their scores: scripts/kip-tapes/). Voice and clicks play only when sound is on; a tape plays because
// its play button was pressed.
(function (root) {
  'use strict';
  const { rnd } = root.PolyKitKipPixel || require('./pixel.js');

  const TAPE_VOLUME = 0.45; // behind whatever you are doing

  function create() {
    let ctx = null;
    let tape = null;
    let on = false;
    let lastCoo = 0;

    function audio() {
      ctx ||= new root.AudioContext();
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }

    function tone(f, seconds, wave = 'square', volume = 0.03, at = 0) {
      const t = ctx.currentTime + at;
      const gain = ctx.createGain();
      const osc = ctx.createOscillator();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(volume, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      gain.connect(ctx.destination);
      osc.type = wave;
      osc.frequency.value = f;
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + seconds + 0.02);
    }

    /** A soft round note that slides from one pitch to another, with no hard edge at either end. */
    function slide(from, to, seconds, volume, at = 0, cutoff = 0) {
      const t = ctx.currentTime + at;
      const gain = ctx.createGain();
      const osc = ctx.createOscillator();
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(volume, t + Math.min(0.06, seconds / 3));
      gain.gain.setTargetAtTime(0, t + seconds * 0.45, seconds / 5);
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + seconds * 0.65);
      osc.connect(gain);
      if (cutoff > 0) {
        const low = ctx.createBiquadFilter();
        low.type = 'lowpass';
        low.frequency.value = cutoff;
        gain.connect(low);
        low.connect(ctx.destination);
      } else {
        gain.connect(ctx.destination);
      }
      osc.start(t);
      osc.stop(t + seconds * 1.5);
    }

    const slides = (list, cutoff = 0) => {
      if (!on) return;
      audio();
      const pitch = rnd(0.97, 1.03); // never quite the same twice
      for (const [from, to, ...rest] of list) slide(from * pitch, to * pitch, rest[0], rest[1], rest[2] || 0, cutoff);
    };

    const softCoo = () => {
      if (!on) return;
      const now = Date.now();
      if (now - lastCoo < 240) return;
      lastCoo = now;
      // Quiet, warm low-mid hum when petting Kip or Kit.
      slides([[247, 277, 0.22, 0.016, 0], [294, 330, 0.26, 0.014, 0.14]], 700);
    };

    const run = (notes) => {
      if (!on) return;
      audio();
      for (const [f, seconds, wave, volume, at] of notes) tone(f, seconds, wave, volume, at);
    };

    function stopTape() {
      if (!tape) return;
      const { gain, source } = tape;
      tape = null;
      if (!source) return;
      gain.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
      source.stop(ctx.currentTime + 0.5);
    }

    /** Plays a tape round and round. The loop is exact to the sample, so its end runs straight into its start. */
    async function playTape(id) {
      if (tape?.id === id) return;
      stopTape();
      const next = { id, gain: null, source: null };
      tape = next;
      try {
        const file = await root.polykit.companion.tape(id);
        const buffer = tape === next ? await audio().decodeAudioData(new Uint8Array(file).buffer) : null;
        if (tape !== next) return; // stopped or changed while it was loading
        next.gain = ctx.createGain();
        next.gain.gain.value = 0;
        next.gain.gain.setTargetAtTime(TAPE_VOLUME, ctx.currentTime, 0.12);
        next.source = ctx.createBufferSource();
        next.source.buffer = buffer;
        next.source.loop = true;
        next.source.connect(next.gain);
        next.gain.connect(ctx.destination);
        next.source.start();
      } catch (err) {
        if (tape !== next) return;
        tape = null;
        throw err;
      }
    }

    return {
      get on() { return on; },
      set on(value) { on = Boolean(value); },
      get playing() { return Boolean(tape); },
      blip: (loud) => run([[rnd(300, 380) * (loud ? 1.35 : 1), 0.045, 'square', 0.016, 0]]),
      click: () => slides([[720, 520, 0.05, 0.045]]),
      chirp: () => run([660, 880, 1320].map((f, i) => [f, 0.09, 'square', 0.02, i * 0.07])),
      boop: () => slides([[300, 430, 0.13, 0.08]]), // poked
      thud: () => slides([[190, 95, 0.2, 0.12]]), // hit a wall or the floor
      coo: softCoo, // petted
      fanfare: () => run([[523, 0.12], [659, 0.12], [784, 0.12], [1047, 0.4]].map(([f, s], i) => [f, s, 'square', 0.025, i * 0.11])),
      playTape,
      stopTape,
      dispose() {
        stopTape();
        ctx?.close();
        ctx = null;
      },
    };
  }

  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipSound = api;
})(typeof window !== 'undefined' ? window : globalThis);
