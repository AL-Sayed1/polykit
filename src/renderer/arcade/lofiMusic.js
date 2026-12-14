// Kip Break Arcade: procedural background music for Lo-Fi Beat Tapper (offline Web Audio, no samples).
// A song is a handful of random choices (key, progressions, groove, instruments); every bar is derived
// from the song seed and bar number, so playback can stop and restart anywhere.
// UMD: classic <script> in the renderer, require() in Node.
(function (root) {
  'use strict';
  const inNode = typeof module !== 'undefined' && Boolean(module.exports);
  const parts = (root.PolyKitArcadeParts = root.PolyKitArcadeParts || {});

  // MIDI notes, written in C major; the song's transpose moves everything together.
  const CHORDS = Object.freeze({
    Cmaj7: [48, 52, 55, 59],
    Dm7: [50, 53, 57, 60],
    Em7: [52, 55, 59, 62],
    Fmaj7: [53, 57, 60, 64],
    G7: [43, 47, 50, 53],
    Am7: [45, 48, 52, 55],
  });
  const PROGRESSIONS = Object.freeze([
    ['Cmaj7', 'Am7', 'Dm7', 'G7'],
    ['Am7', 'Fmaj7', 'Cmaj7', 'G7'],
    ['Fmaj7', 'Em7', 'Dm7', 'Cmaj7'],
    ['Dm7', 'G7', 'Cmaj7', 'Am7'],
    ['Am7', 'Dm7', 'G7', 'Cmaj7'],
    ['Fmaj7', 'G7', 'Em7', 'Am7'],
    ['Cmaj7', 'Em7', 'Fmaj7', 'G7'],
    ['Am7', 'Em7', 'Fmaj7', 'Dm7'],
  ]);
  // Positions are beats inside a 4-beat bar.
  const GROOVES = Object.freeze([
    { kick: [0, 2], snare: [1, 3], hat: [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5] },
    { kick: [0, 1.5, 2], snare: [1, 3], hat: [0.5, 1.5, 2.5, 3.5] },
    { kick: [0, 2.5], snare: [2], hat: [0, 1, 1.5, 2, 3, 3.5] },
    { kick: [0, 1, 2, 3], snare: [1, 3], hat: [0.5, 1.5, 2.5, 3.5] },
    { kick: [0, 2, 3.5], snare: [1, 3], hat: [0, 0.5, 1.5, 2, 2.5, 3.5] },
  ]);
  const BASSES = Object.freeze([
    [[0, 0, 1.8], [2, 0, 1.8]],
    [[0, 0, 1.4], [1.5, 2, 0.5], [2, 0, 1.4], [3.5, 1, 0.5]],
    [[0, 0, 1], [1, 1, 1], [2, 2, 1], [3, 1, 1]],
    [[0, 0, 2.4], [2.5, 2, 1.4]],
  ]);
  const COMPS = Object.freeze(['pad', 'stabs', 'arpeggio', 'offbeat']);
  const TRANSPOSES = Object.freeze([-4, -2, 0, 2, 3, 5]);
  const MELODY_SCALE = Object.freeze([72, 74, 76, 79, 81, 84, 86]); // C major pentatonic

  const seeded = (seed) => {
    let state = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
    return () => ((state = (state * 48271) % 2147483647) - 1) / 2147483646;
  };
  const pick = (list, rng) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))];

  function createLofiSong(rng = Math.random) {
    const first = pick(PROGRESSIONS, rng);
    return {
      seed: Math.floor(rng() * 1e9),
      transpose: pick(TRANSPOSES, rng),
      verse: first,
      bridge: pick(PROGRESSIONS.filter((p) => p !== first), rng),
      groove: Math.floor(rng() * GROOVES.length),
      bass: Math.floor(rng() * BASSES.length),
      comp: pick(COMPS, rng),
      swing: pick([0, 0.06, 0.1], rng),
      padWave: pick(['triangle', 'sine'], rng),
      leadWave: pick(['sine', 'triangle', 'square'], rng),
    };
  }

  /** Notes and drum hits of one bar: { at, len } in beats, `midi` for pitched voices. */
  function composeLofiBar(song, bar) {
    // Eight-bar sections alternate verse and bridge, each with its own comping and drum feel.
    const section = Math.floor(bar / 8);
    const isBridge = section % 2 === 1;
    const progression = isBridge ? song.bridge : song.verse;
    const chord = CHORDS[progression[bar % 4]].map((note) => note + song.transpose);
    const comp = COMPS[(COMPS.indexOf(song.comp) + section) % COMPS.length];
    const groove = GROOVES[(song.groove + Math.floor(section / 2)) % GROOVES.length];
    const rng = seeded(song.seed + bar * 7919);
    const events = [];
    const add = (voice, at, len, midi) => events.push({ voice, at: at % 1 ? at + song.swing : at, len, midi });

    if (comp === 'pad') chord.forEach((n) => add('pad', 0, 3.8, n + 12));
    else if (comp === 'stabs') [0, 2.5].forEach((at) => chord.forEach((n) => add('pad', at, 0.9, n + 12)));
    else if (comp === 'offbeat') [0.5, 1.5, 2.5, 3.5].forEach((at) => chord.slice(1).forEach((n) => add('pad', at, 0.4, n + 12)));
    else {
      const order = pick([[0, 1, 2, 3, 2, 1, 2, 3], [3, 2, 1, 0, 1, 2, 3, 2], [0, 2, 1, 3, 0, 2, 1, 3]], rng);
      order.forEach((tone, i) => add('pad', i * 0.5, 0.7, chord[tone] + 12));
    }

    for (const [at, tone, len] of BASSES[(song.bass + section) % BASSES.length]) add('bass', at, len, chord[tone] - 12);

    const fill = bar % 8 === 7;
    groove.kick.forEach((at) => add('kick', at, 0.4));
    groove.snare.forEach((at) => add('snare', at, 0.3));
    groove.hat.forEach((at) => add('hat', at, 0.15));
    if (fill) [3.25, 3.5, 3.75].forEach((at) => events.push({ voice: 'snare', at, len: 0.15 }));

    // The melody rests for the opening bars, then answers every other pair of bars.
    if (bar >= 2 && (isBridge || bar % 4 >= 2)) {
      let step = Math.floor(rng() * MELODY_SCALE.length);
      let at = pick([0, 0.5, 1], rng);
      while (at < 3.6) {
        const len = pick([0.5, 0.5, 1, 1.5], rng);
        add('lead', at, len, MELODY_SCALE[step] + song.transpose);
        step = Math.max(0, Math.min(MELODY_SCALE.length - 1, step + pick([-2, -1, -1, 1, 1, 2], rng)));
        at += len + (rng() < 0.25 ? 0.5 : 0);
      }
    }
    return events.sort((a, b) => a.at - b.at);
  }

  const LOOKAHEAD_MS = 350;
  const frequency = (midi) => 440 * 2 ** ((midi - 69) / 12);

  /**
   * Plays a song against the game's own clock: call update(songMs, rate) every frame. pause() silences it
   * at once and the next update() carries on from wherever the clock is; stop() ends it for good.
   */
  function createLofiMusic({ context, song = createLofiSong(), beatMs = 650, offsetMs = 0 } = {}) {
    let bus = null;
    let noise = null;
    let scheduledTo = null;
    let stopped = false;
    let speed = 1;
    const live = new Set();

    function openBus() {
      const gain = context.createGain();
      const warmth = context.createBiquadFilter();
      gain.gain.value = 1.3;
      warmth.type = 'lowpass';
      warmth.frequency.value = 3200;
      gain.connect(warmth);
      warmth.connect(context.destination);
      return gain;
    }

    function noiseBuffer() {
      if (noise) return noise;
      noise = context.createBuffer(1, Math.floor(context.sampleRate * 0.25), context.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      return noise;
    }

    function play(source, when, dur, volume, attack, via) {
      const env = context.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.exponentialRampToValueAtTime(volume, when + attack);
      env.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      if (via) {
        source.connect(via);
        via.connect(env);
      } else {
        source.connect(env);
      }
      env.connect(bus);
      source.start(when);
      source.stop(when + dur + 0.05);
      live.add(source);
      source.onended = () => {
        live.delete(source);
        env.disconnect();
      };
    }

    function voice(event, when) {
      const dur = (event.len * beatMs) / 1000 / speed;
      if (event.voice === 'snare' || event.voice === 'hat') {
        const source = context.createBufferSource();
        source.buffer = noiseBuffer();
        const filter = context.createBiquadFilter();
        filter.type = event.voice === 'hat' ? 'highpass' : 'bandpass';
        filter.frequency.value = event.voice === 'hat' ? 7000 : 1800;
        if (event.voice === 'hat') play(source, when, 0.05, 0.02, 0.004, filter);
        else play(source, when, 0.14, 0.055, 0.005, filter);
        return;
      }
      const osc = context.createOscillator();
      if (event.voice === 'kick') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(120, when);
        osc.frequency.exponentialRampToValueAtTime(45, when + 0.12);
        play(osc, when, 0.18, 0.16, 0.006);
        return;
      }
      osc.type = event.voice === 'bass' ? 'sine' : event.voice === 'pad' ? song.padWave : song.leadWave;
      osc.frequency.setValueAtTime(frequency(event.midi), when);
      if (event.voice === 'bass') play(osc, when, dur, 0.085, 0.02);
      else if (event.voice === 'pad') play(osc, when, dur, 0.022, Math.min(0.12, dur / 3));
      else play(osc, when, dur, song.leadWave === 'square' ? 0.014 : 0.04, 0.02);
    }

    function pause() {
      for (const source of live) {
        try { source.stop(); } catch {}
      }
      live.clear();
      bus?.disconnect();
      bus = null;
      scheduledTo = null;
    }

    function update(songMs, rate = 1) {
      if (stopped || !context) return;
      speed = rate > 0 ? rate : 1;
      try {
        if (context.state === 'suspended') context.resume()?.catch?.(() => {});
        bus = bus || openBus();
        // After a stall (hidden window) the missed notes are skipped, not played in a burst.
        const from = scheduledTo === null || scheduledTo < songMs - 60 ? songMs : scheduledTo;
        const to = songMs + LOOKAHEAD_MS;
        if (to <= from) return;
        const barMs = beatMs * 4;
        for (let bar = Math.max(0, Math.floor((from - offsetMs) / barMs)); offsetMs + bar * barMs < to; bar++) {
          for (const event of composeLofiBar(song, bar)) {
            const at = offsetMs + bar * barMs + event.at * beatMs;
            if (at >= from && at < to) voice(event, context.currentTime + Math.max(0, at - songMs) / 1000 / speed);
          }
        }
        scheduledTo = to;
      } catch {}
    }

    return {
      song,
      update,
      pause,
      stop: () => {
        pause();
        stopped = true;
      },
    };
  }

  const api = { createLofiSong, composeLofiBar, createLofiMusic };
  parts.lofiMusic = api;
  if (inNode) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
