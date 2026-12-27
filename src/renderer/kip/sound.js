// Kip's sounds, made here with Web Audio so there is no audio file to ship: his voice blips, clicks and coos, and
// the four tapes. Voice and clicks play only when sound is on; a tape plays because its play button was pressed.
(function (root) {
  'use strict';
  const { rnd } = root.PolyKitKipPixel || require('./pixel.js');

  // Chords as frequencies, one per bar.
  const CHORDS = {
    lofi: [[220, 261.6, 329.6, 392], [174.6, 220, 261.6, 329.6], [261.6, 329.6, 392, 493.9], [196, 246.9, 293.7, 349.2]],
    synth: [[110, 164.8, 220, 261.6], [87.3, 130.8, 174.6, 220], [130.8, 196, 261.6, 329.6], [98, 146.8, 196, 246.9]],
    brew: [[146.8, 174.6, 220, 261.6], [196, 246.9, 293.7, 349.2], [130.8, 164.8, 196, 246.9], [220, 277.2, 329.6, 392]],
    chip: [[261.6, 329.6, 392, 523.3], [220, 261.6, 329.6, 440], [174.6, 220, 261.6, 349.2], [196, 246.9, 293.7, 392]],
  };
  const LOFI_TUNE = [659, 784, 0, 587, 523, 0, 659, 0];

  // Each tape plays one bar: tone(frequency, seconds, wave, volume, when), hiss(seconds, volume, when).
  const TAPES = {
    lofi: {
      bar: 2.4,
      filter: 1300,
      play(chord, n, tone, hiss) {
        chord.forEach((f, i) => tone(f, 2.3, 'triangle', 0.045, i * 0.03));
        tone(chord[0] / 2, 1, 'sine', 0.11, 0);
        tone(chord[0] / 2, 0.7, 'sine', 0.09, 1.35);
        for (const at of [0.6, 1.8]) hiss(0.12, 0.035, at);
        for (let i = 0; i < 4; i += 1) {
          const f = LOFI_TUNE[(n * 3 + i) % LOFI_TUNE.length];
          if (f && Math.random() < 0.75) tone(f, 0.7, 'sine', 0.035, i * 0.6 + (i % 2 ? 0.06 : 0));
        }
      },
    },
    synth: {
      bar: 2.2,
      filter: 900,
      play(chord, n, tone, hiss) {
        for (let i = 0; i < 8; i += 1) {
          tone(chord[0] / 2, 0.24, 'sawtooth', 0.05, i * 0.275);
          tone(chord[(i * 3 + n) % 4] * 2, 0.3, 'square', 0.022, i * 0.275);
          if (i % 2) hiss(0.04, 0.02, i * 0.275);
        }
        for (const f of chord) tone(f, 2.2, 'sawtooth', 0.012, 0);
      },
    },
    brew: {
      bar: 2.6,
      filter: 1700,
      play(chord, n, tone, hiss) {
        const walk = [chord[0], chord[1], chord[2], chord[1] * 1.06];
        walk.forEach((f, i) => tone(f / 2, 0.5, 'triangle', 0.1, i * 0.65));
        for (const at of [0.42, 1.72]) for (const f of chord.slice(1)) tone(f * 2, 0.35, 'sine', 0.028, at);
        for (let i = 0; i < 4; i += 1) {
          hiss(0.09, 0.016, i * 0.65);
          if (i % 2) hiss(0.05, 0.02, i * 0.65 + 0.43);
        }
        if (Math.random() < 0.6) tone(chord[3] * 2, 0.5, 'sine', 0.03, rnd(0.2, 1.8));
      },
    },
    chip: {
      bar: 1.6,
      filter: 4200,
      play(chord, n, tone, hiss) {
        for (let i = 0; i < 8; i += 1) {
          tone(chord[(i + (n % 2)) % 4] * (i % 4 === 3 ? 2 : 1), 0.11, 'square', 0.02, i * 0.2);
          if (i % 2 === 0) tone(chord[0] / 2, 0.16, 'triangle', 0.09, i * 0.2);
          else hiss(0.03, 0.018, i * 0.2);
        }
      },
    },
  };

  function create() {
    let ctx = null;
    let noise = null;
    let tape = null;
    let on = false;
    let lastCoo = 0;

    function audio() {
      ctx ||= new root.AudioContext();
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    }

    function shape(volume, seconds, at, out) {
      const gain = ctx.createGain();
      const t = ctx.currentTime + at;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(volume, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      gain.connect(out);
      return { gain, t };
    }

    function tone(f, seconds, wave = 'square', volume = 0.03, at = 0, out = ctx.destination) {
      const { gain, t } = shape(volume, seconds, at, out);
      const osc = ctx.createOscillator();
      osc.type = wave;
      osc.frequency.value = f;
      osc.connect(gain);
      osc.start(t);
      osc.stop(t + seconds + 0.02);
    }

    function hiss(seconds, volume, at, out) {
      if (!noise) {
        noise = ctx.createBuffer(1, ctx.sampleRate / 4, ctx.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i += 1) data[i] = rnd(-1, 1);
      }
      const { gain, t } = shape(volume, seconds, at, out);
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.connect(gain);
      src.start(t);
      src.stop(t + seconds + 0.02);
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
      root.clearInterval(tape.timer);
      tape.gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3);
      tape = null;
    }

    function playTape(id) {
      stopTape();
      audio();
      const { bar, filter, play } = TAPES[id] || TAPES.lofi;
      const chords = CHORDS[id] || CHORDS.lofi;
      const low = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      low.type = 'lowpass';
      low.frequency.value = filter;
      gain.gain.value = 0.5;
      low.connect(gain);
      gain.connect(ctx.destination);
      let n = 0;
      const next = () => {
        play(chords[n % 4], n, (f, s, wave, v, at) => tone(f, s, wave, v, at, low), (s, v, at) => hiss(s, v, at, low));
        n += 1;
      };
      next();
      tape = { gain, timer: root.setInterval(next, bar * 1000) };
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
        noise = null;
      },
    };
  }

  const api = { create, TAPES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.PolyKitKipSound = api;
})(typeof window !== 'undefined' ? window : globalThis);
