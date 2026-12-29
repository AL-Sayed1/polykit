// Every sound is filtered noise: no files, no internet.
const QuietRoomSound = (() => {
  let ctx = null; let out = null; let nodes = []; let now = '';
  function noise(brown) {
    const b = ctx.createBuffer(2, ctx.sampleRate * 6, ctx.sampleRate);
    for (let c = 0; c < 2; c += 1) { const d = b.getChannelData(c); let last = 0; for (let i = 0; i < d.length; i += 1) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2; } else d[i] = w * 0.5; } }
    const s = ctx.createBufferSource(); s.buffer = b; s.loop = true; return s;
  }
  function layer({ brown, type, freq, q = 0.7, gain, wave }) {
    const s = noise(brown); const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = gain; s.connect(f).connect(g).connect(out); s.start(); nodes.push(s);
    if (wave) { const o = ctx.createOscillator(); const a = ctx.createGain(); o.frequency.value = wave.hz; a.gain.value = wave.depth; o.connect(a).connect(wave.of === 'freq' ? f.frequency : g.gain); o.start(); nodes.push(o); }
  }
  const KINDS = {
    rain: { label: 'Rain', layers: [{ type: 'highpass', freq: 1200, gain: 0.32 }, { brown: true, type: 'lowpass', freq: 500, gain: 0.5 }] },
    wind: { label: 'Wind', layers: [{ brown: true, type: 'bandpass', freq: 420, q: 1.2, gain: 1.4, wave: { hz: 0.11, depth: 220, of: 'freq' } }] },
    train: { label: 'Night train', layers: [{ brown: true, type: 'lowpass', freq: 240, gain: 1.1, wave: { hz: 1.6, depth: 0.35 } }, { type: 'bandpass', freq: 1800, q: 4, gain: 0.05, wave: { hz: 1.6, depth: 0.05 } }] },
    plain: { label: 'Plain noise', layers: [{ brown: true, type: 'lowpass', freq: 900, gain: 1 }] },
  };
  return {
    KINDS,
    get playing() { return now; },
    play(kind, volume) {
      if (!ctx) { ctx = new AudioContext(); out = ctx.createGain(); out.connect(ctx.destination); }
      ctx.resume(); this.stop(); now = kind; out.gain.value = 0; out.gain.linearRampToValueAtTime(volume, ctx.currentTime + 1.2);
      KINDS[kind].layers.forEach(layer);
    },
    volume(v) { if (out) out.gain.setTargetAtTime(v, ctx.currentTime, 0.05); },
    stop() { nodes.forEach((n) => { try { n.stop(); } catch { /* it had ended */ } n.disconnect(); }); nodes = []; now = ''; },
  };
})();
