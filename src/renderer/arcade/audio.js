// Kip Break Arcade: offline Web Audio synthesizer.
// Split from kipArcade.js (Stage K5). UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});

  // =========================================================================
  // OFFLINE WEB AUDIO SYNTHESIZER (SFX + LO-FI CHIMES + HOLD HUM)
  // =========================================================================
  function createArcadeAudio() {
    let ctx = null;
    let synthMode = 'chime';
    let keyRatio = 1; // follows the Lo-Fi backing track's key
    function getCtx() {
      try {
        const AudioCtor = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
        if (!AudioCtor) return null;
        if (!ctx) ctx = new AudioCtor();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        return ctx;
      } catch {
        return null;
      }
    }
    function tone(freq, dur = 0.12, type = 'triangle', vol = 0.14, delay = 0) {
      const c = getCtx();
      if (!c) return;
      try {
        const now = c.currentTime + delay;
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(vol, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(now);
        osc.stop(now + dur + 0.03);
      } catch {}
    }
    const laneHitFreqs = [392, 493.88, 587.33, 698.46];
    const laneHoldFreqs = [523.25, 659.25, 783.99, 987.77];
    return {
      getContext: getCtx,
      setKey: (semitones) => {
        keyRatio = 2 ** ((Number(semitones) || 0) / 12);
      },
      setSynthMode: (m) => {
        synthMode = m || 'chime';
      },
      boot: () => {
        tone(330, 0.14, 'sine', 0.1, 0);
        tone(440, 0.16, 'triangle', 0.1, 0.08);
        tone(659.25, 0.24, 'sine', 0.11, 0.18);
      },
      drop: () => tone(320, 0.08, 'sine', 0.11),
      merge: (tier = 1) => tone(380 + tier * 65, 0.16, 'triangle', 0.15),
      jump: () => tone(420, 0.09, 'square', 0.07),
      doubleJump: () => {
        tone(520, 0.08, 'triangle', 0.09, 0);
        tone(680, 0.11, 'triangle', 0.09, 0.05);
      },
      shield: () => {
        tone(493.88, 0.1, 'sine', 0.12, 0);
        tone(740, 0.18, 'sine', 0.12, 0.07);
      },
      coin: () => {
        tone(784, 0.09, 'triangle', 0.12, 0);
        tone(1046.5, 0.14, 'triangle', 0.12, 0.06);
      },
      hit: (lane = 0) => {
        if (synthMode === 'muted') return;
        const f = laneHitFreqs[lane % laneHitFreqs.length] * keyRatio;
        if (synthMode === 'rhodes') {
          tone(f * 0.5, 0.24, 'sine', 0.13);
          tone(f, 0.18, 'triangle', 0.06);
        } else {
          tone(f, 0.16, 'sine', 0.14);
        }
      },
      holdTick: (lane = 0) => {
        if (synthMode === 'muted') return;
        const f = laneHoldFreqs[lane % laneHoldFreqs.length] * keyRatio;
        tone(synthMode === 'rhodes' ? f * 0.5 : f, 0.1, 'sine', 0.05);
      },
      miss: () => {
        if (synthMode === 'muted') return;
        tone(165, 0.16, 'sawtooth', 0.08);
      },
      click: () => tone(520, 0.05, 'triangle', 0.08),
      win: () => {
        tone(523.25, 0.14, 'triangle', 0.14, 0);
        tone(659.25, 0.14, 'triangle', 0.14, 0.1);
        tone(783.99, 0.25, 'triangle', 0.15, 0.2);
      },
      lose: () => {
        tone(280, 0.16, 'sawtooth', 0.09, 0);
        tone(190, 0.26, 'sawtooth', 0.09, 0.12);
      },
    };
  }

  const api = {
    createArcadeAudio,
  };
  parts.audio = api;
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
