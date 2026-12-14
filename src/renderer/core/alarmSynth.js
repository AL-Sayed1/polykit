// Pomodoro completion alarms, synthesised with Web Audio (no audio files). Each preset is a short musical phrase,
// played twice, built from layered partials with click-free envelopes and a soft mallet or strike transient, so it
// reads clearly over music. Everything goes through one limiter: louder, never harsh or clipped.
// Envelope rules follow the ui-sound-design skill: one clock read per play, exponential ramps that never reach
// zero, every source stopped after its envelope, no voice above 0.8.
(function (root) {
  'use strict';

  const FLOOR = 0.0001;
  const DEFAULT_VOLUME = 80; // percent
  const REPEAT_GAP = 0.35;

  const PRESETS = [
    { id: 'marimba', label: 'Warm Marimba Triad' },
    { id: 'crystal', label: 'Crystal Bell Arpeggio' },
    { id: 'rhodes', label: 'Lo-Fi Rhodes Chord' },
    { id: 'chime', label: 'Bright Studio Chime' },
    { id: 'gong', label: 'Classic Studio Gong' },
    { id: 'bowl', label: 'Resonant Singing Bowl' },
  ];
  const IDS = PRESETS.map((p) => p.id);
  const LEGACY = { bell: 'marimba' }; // the old "Soft Bell"

  /** A stored sound name as a preset id or 'none'; anything unknown becomes `fallback`. */
  function normalizeId(value, fallback = 'marimba') {
    const id = String(value || '').trim().toLowerCase();
    if (id === 'none' || IDS.includes(id)) return id;
    return LEGACY[id] || fallback;
  }

  const clampVolume = (v) => {
    const n = Number(v);
    return v === null || v === '' || !Number.isFinite(n) ? DEFAULT_VOLUME : Math.min(100, Math.max(0, Math.round(n)));
  };

  /** One partial: a soft attack, then an exponential ring-out. */
  function tone(out, t, { freq, peak, decay, attack = 0.006, type = 'sine', detune = 0 }) {
    const { ctx, bus, sources } = out;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (detune) osc.detune.setValueAtTime(detune, t);
    gain.gain.setValueAtTime(FLOOR, t);
    gain.gain.exponentialRampToValueAtTime(Math.min(0.8, peak), t + attack);
    gain.gain.exponentialRampToValueAtTime(FLOOR, t + attack + decay);
    osc.connect(gain);
    gain.connect(bus);
    osc.start(t);
    osc.stop(t + attack + decay + 0.03);
    sources.push(osc);
    return gain;
  }

  /** The strike: a few milliseconds of band-passed noise, which is what the ear catches over music. */
  function strike(out, t, { freq, peak, decay = 0.03, q = 2.5 }) {
    const { ctx, bus, sources, noise } = out;
    const src = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    src.buffer = noise;
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(freq, t);
    filter.Q.setValueAtTime(q, t);
    gain.gain.setValueAtTime(Math.min(0.8, peak), t);
    gain.gain.exponentialRampToValueAtTime(FLOOR, t + decay);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(bus);
    src.start(t);
    src.stop(t + decay + 0.02);
    sources.push(src);
  }

  // Each voice schedules one phrase at `t` and returns its length in seconds.
  const VOICES = {
    // C major up the octave. A marimba bar rings at 1 : 4 : 10, with the high partials dying first.
    marimba(out, t) {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const at = t + i * 0.13;
        const last = i === 3;
        strike(out, at, { freq: f * 4, peak: 0.22, decay: 0.018 });
        tone(out, at, { freq: f, peak: 0.55, decay: last ? 1.1 : 0.55 });
        tone(out, at, { freq: f * 2, peak: 0.12, decay: last ? 0.6 : 0.3, type: 'triangle' });
        tone(out, at, { freq: f * 3.99, peak: 0.16, decay: 0.14, attack: 0.002 });
        tone(out, at, { freq: f * 9.2, peak: 0.04, decay: 0.05, attack: 0.001 });
      });
      return 1.5;
    },
    // A high E major arpeggio with the inharmonic partials of a small bell and a slow shimmer between two copies.
    crystal(out, t) {
      [1318.51, 1661.22, 1975.53, 2637.02].forEach((f, i) => {
        const at = t + i * 0.1;
        strike(out, at, { freq: 7000, peak: 0.1, decay: 0.012 });
        tone(out, at, { freq: f, peak: 0.3, decay: 1.2, detune: -4 });
        tone(out, at, { freq: f, peak: 0.3, decay: 1.2, detune: 4 });
        tone(out, at, { freq: f * 2.76, peak: 0.08, decay: 0.45, attack: 0.002 });
        tone(out, at, { freq: f / 2, peak: 0.14, decay: 0.7, type: 'triangle' });
      });
      return 1.6;
    },
    // Fmaj9, rolled. Each key is a sine modulated by itself (the electric piano tine) with a tremolo and a tine ping.
    rhodes(out, t) {
      const { ctx } = out;
      [349.23, 440, 523.25, 659.25, 783.99].forEach((f, i) => {
        const at = t + i * 0.035;
        const carrier = ctx.createOscillator();
        const gain = ctx.createGain();
        const mod = ctx.createOscillator();
        const depth = ctx.createGain();
        carrier.frequency.setValueAtTime(f, at);
        mod.frequency.setValueAtTime(f, at);
        depth.gain.setValueAtTime(f * 1.6, at);
        depth.gain.exponentialRampToValueAtTime(f * 0.12, at + 0.6);
        gain.gain.setValueAtTime(FLOOR, at);
        gain.gain.exponentialRampToValueAtTime(0.3, at + 0.008);
        gain.gain.exponentialRampToValueAtTime(FLOOR, at + 1.6);
        mod.connect(depth);
        depth.connect(carrier.frequency);
        carrier.connect(gain);
        gain.connect(out.bus);
        for (const node of [carrier, mod]) {
          node.start(at);
          node.stop(at + 1.65);
          out.sources.push(node);
        }
        tone(out, at, { freq: f * 4, peak: 0.07, decay: 0.2, attack: 0.002 });
        strike(out, at, { freq: 3200, peak: 0.07, decay: 0.02 });
      });
      return 1.9;
    },
    // A doorbell-like fifth then octave, triangles for body with a bright octave on top.
    chime(out, t) {
      [880, 1174.66, 1760].forEach((f, i) => {
        const at = t + i * 0.17;
        strike(out, at, { freq: 4200, peak: 0.2, decay: 0.016 });
        tone(out, at, { freq: f, peak: 0.45, decay: i === 2 ? 0.95 : 0.45, type: 'triangle' });
        tone(out, at, { freq: f, peak: 0.2, decay: i === 2 ? 0.95 : 0.45, detune: 6 });
        tone(out, at, { freq: f * 2, peak: 0.14, decay: 0.35, attack: 0.002 });
        tone(out, at, { freq: f * 3, peak: 0.06, decay: 0.18, attack: 0.002 });
      });
      return 1.4;
    },
    // Low body plus clustered inharmonic partials up to the presence range, so it carries on small speakers too.
    gong(out, t) {
      strike(out, t, { freq: 900, peak: 0.45, decay: 0.09, q: 1 });
      strike(out, t, { freq: 2600, peak: 0.18, decay: 0.05 });
      [[196, 0.5, 2.4], [392.9, 0.3, 2.0], [471, 0.2, 1.7], [587, 0.24, 1.6], [794, 0.17, 1.2], [1013, 0.12, 0.9], [1568, 0.1, 0.7], [2093, 0.06, 0.5]]
        .forEach(([freq, peak, decay], i) => {
          tone(out, t, { freq, peak, decay, attack: 0.012 });
          if (i > 0 && i < 5) tone(out, t, { freq: freq * 1.006, peak: peak * 0.6, decay, attack: 0.04 });
        });
      return 2.4;
    },
    // Each partial is a pair a few hertz apart, which beats slowly like a rubbed bowl.
    bowl(out, t) {
      strike(out, t, { freq: 3000, peak: 0.16, decay: 0.025 });
      [[432, 0.42, 2.8, 3], [1188, 0.26, 2.2, 4.5], [2225, 0.14, 1.4, 6], [3510, 0.05, 0.7, 7]]
        .forEach(([freq, peak, decay, beat]) => {
          tone(out, t, { freq, peak, decay, attack: 0.02 });
          tone(out, t, { freq: freq + beat, peak: peak * 0.8, decay, attack: 0.02 });
        });
      return 2.8;
    },
  };

  function noiseBuffer(ctx) {
    const length = Math.ceil(ctx.sampleRate * 0.12);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // A fixed sequence, so every play of a preset sounds the same.
    let seed = 1;
    for (let i = 0; i < length; i += 1) {
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 2147483647) * 2 - 1;
    }
    return buffer;
  }

  /**
   * Schedules preset `id` on `ctx` at `volume` percent. Returns null for 'none' or zero volume, otherwise
   * { id, duration, stop() }; `stop` silences it at once, so a second preview never piles onto the first.
   */
  function play(ctx, id, { volume = DEFAULT_VOLUME, repeats = 2 } = {}) {
    const preset = normalizeId(id);
    const level = clampVolume(volume) / 100;
    if (preset === 'none' || level === 0) return null;
    const bus = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    const master = ctx.createGain();
    const now = ctx.currentTime + 0.03;
    bus.gain.setValueAtTime(1.15, now);
    limiter.threshold.setValueAtTime(-9, now);
    limiter.knee.setValueAtTime(6, now);
    limiter.ratio.setValueAtTime(12, now);
    limiter.attack.setValueAtTime(0.003, now);
    limiter.release.setValueAtTime(0.2, now);
    // The slider is squared so its steps sound even; it sits after the limiter, so it always changes loudness.
    master.gain.setValueAtTime(level * level, now);
    bus.connect(limiter);
    limiter.connect(master);
    master.connect(ctx.destination);

    const out = { ctx, bus, sources: [], noise: noiseBuffer(ctx) };
    let at = now;
    let end = now;
    for (let i = 0; i < repeats; i += 1) {
      const length = VOICES[preset](out, at);
      end = at + length;
      at += Math.min(length, 1.6) + REPEAT_GAP;
    }
    const stop = () => {
      for (const s of out.sources) {
        try { s.stop(); } catch { /* already ended */ }
      }
      master.disconnect();
    };
    return { id: preset, duration: end - now, stop };
  }

  const api = { PRESETS, IDS, DEFAULT_VOLUME, normalizeId, clampVolume, play };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.PolyKitAlarmSynth = api;
})(typeof window !== 'undefined' ? window : globalThis);
