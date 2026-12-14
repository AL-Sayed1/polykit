'use strict';
// Stage B7: Kip's CRT Pomodoro screen. Live countdown on the CRT, edited in place, shown by itself while a timer runs.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const Screen = require('../../src/renderer/kip/pomodoroScreen');

const running = { active: true, paused: false, phase: 'focus', left: 1499, total: 1500, cycle: 2, cycles: 4, label: '' };

test('the screen view shows time, phase and progress for every Pomodoro state', () => {
  const ready = Screen.viewFrom({ left: 1500, total: 1500 });
  assert.deepEqual([ready.state, ready.phaseText, ready.timeText, ready.pct, ready.sub], ['ready', 'READY', '25:00', 0, 'PRESS START']);
  const focus = Screen.viewFrom(running);
  assert.deepEqual([focus.state, focus.phaseText, focus.timeText, focus.sub], ['focus', 'FOCUS', '24:59', 'ROUND 2 OF 4']);
  assert.equal(Screen.viewFrom({ ...running, left: 750 }).pct, 50);
  const paused = Screen.viewFrom({ ...running, paused: true });
  assert.equal(paused.phaseText, 'FOCUS PAUSED');
  assert.equal(paused.paused, true);
  const brk = Screen.viewFrom({ ...running, phase: 'long_break', left: 905 });
  assert.deepEqual([brk.state, brk.phaseText, brk.timeText], ['break', 'LONG BREAK', '15:05']);
  assert.equal(Screen.viewFrom({ ...running, phase: 'short_break' }).phaseText, 'BREAK');
  assert.equal(Screen.viewFrom({ ...running, left: -5 }).timeText, '00:00');
  assert.equal(Screen.viewFrom({ ...running, left: 99999 }).pct, 0, 'time left is capped at the total');
});

test('the countdown is read from the end time while running, so it never drifts from the timer', () => {
  const p = { active: true, paused: false, endTs: 100000 + 61000, remainingSec: 5 };
  assert.equal(Screen.secondsLeft(p, 100000), 61);
  assert.equal(Screen.secondsLeft({ ...p, paused: true }, 100000), 5);
  const view = Screen.fromAppState({ active: true, paused: false, phase: 'focus', endTs: 100000 + 1500000, totalSec: 1500, cycle: 1, config: { cycles_before_long_break: 3 } }, 100000);
  assert.deepEqual([view.timeText, view.sub], ['25:00', 'ROUND 1 OF 3']);
});

test('screen text is escaped, upper-cased, bounded and has no em or en dash', () => {
  const view = Screen.viewFrom({ ...running, label: 'Maths <b>revision</b> — chapter 4 – integrals and more' });
  assert.ok(view.sub.length <= 22);
  assert.ok(!/[–—]/.test(view.sub));
  const svg = Screen.renderPomodoroScreen(Screen.viewFrom({ ...running, label: '<img onerror=x>' }));
  assert.ok(!svg.includes('<img'), 'markup in a session label never reaches the SVG');
  for (const state of [{}, running, { ...running, paused: true }, { ...running, phase: 'short_break' }]) {
    assert.ok(!/[–—]/.test(Screen.renderPomodoroScreen(Screen.viewFrom(state))));
  }
});

// A tiny DOM stand-in that counts every write, to prove a tick only edits what changed.
function fakeScreen(markup) {
  const writes = [];
  const attrs = { 'data-state': /data-state="(\w+)"/.exec(markup)[1] };
  const mk = (name, text, width) => {
    const el = { text, width, get textContent() { return this.text; }, set textContent(v) { writes.push([name, v]); this.text = v; } };
    el.getAttribute = (k) => (k === 'width' ? this.width : null);
    el.getAttribute = (k) => (k === 'width' ? el.width : null);
    el.setAttribute = (k, v) => { writes.push([name, k, v]); el.width = v; };
    return el;
  };
  const parts = {
    '[data-pomo-phase]': mk('phase', 'READY'),
    '[data-pomo-time]': mk('time', '25:00'),
    '[data-pomo-sub]': mk('sub', 'PRESS START'),
    '[data-pomo-fill]': mk('fill', '', '0.0'),
  };
  const classes = new Set();
  const screen = {
    querySelector: (sel) => parts[sel] || null,
    classList: { toggle: (c, on) => { writes.push(['class', c, on]); on ? classes.add(c) : classes.delete(c); } },
    getAttribute: (k) => attrs[k],
    setAttribute: (k, v) => { writes.push(['state', v]); attrs[k] = v; },
  };
  const content = { querySelector: (sel) => (sel === '.pomo-screen' ? screen : null) };
  return { content, writes, parts };
}

test('a tick edits the screen in place: unchanged text is not touched, and a missing screen asks for a redraw', () => {
  const view = Screen.viewFrom(running);
  const f = fakeScreen(Screen.renderPomodoroScreen(view));
  assert.equal(Screen.updatePomodoroScreen(f.content, view), true);
  const first = f.writes.length;
  assert.ok(first > 0);
  f.writes.length = 0;
  Screen.updatePomodoroScreen(f.content, view);
  assert.deepEqual(f.writes.filter((w) => w[0] !== 'class'), [], 'the same view writes nothing');
  Screen.updatePomodoroScreen(f.content, Screen.viewFrom({ ...running, left: 1400 }));
  const changed = f.writes.filter((w) => w[0] !== 'class').map((w) => w[0]);
  assert.deepEqual([...new Set(changed)].sort(), ['fill', 'time']);
  assert.equal(Screen.updatePomodoroScreen({ querySelector: () => null }, view), false);
  assert.equal(Screen.updatePomodoroScreen(null, view), false);
});

test('the scene only differs inside the CRT screen between face mode and Pomodoro mode (cache stays valid)', () => {
  const Scene = require('../../src/renderer/kip/scene');
  const base = { mood: 'due_study', vibe: 'study', level: 3, custom: { phosphorTheme: 'amber', accessories: {}, windowScene: 'rain' }, idPrefix: 't_' };
  const outside = (svg) => svg.replace(/<g class="crt-screen-content"[\s\S]*?<!-- Scanlines overlay -->/, '');
  const face = Scene.buildCompanionSceneSvg(base);
  const pomo = Scene.buildCompanionSceneSvg({ ...base, screenMode: 'pomodoro', pomo: Screen.viewFrom(running) });
  assert.ok(pomo.includes('data-pomo-time') && !face.includes('data-pomo-time'));
  assert.equal(outside(pomo), outside(face));
  const poked = Scene.buildCompanionSceneSvg({ ...base, pokeFace: 'wink', screenMode: 'pomodoro', pomo: Screen.viewFrom(running) });
  assert.ok(!poked.includes('data-pomo-time'), 'a poke face takes the screen for a moment');
  const mint = Scene.buildScreenFaceContent('due_study', { phosphorTheme: 'mint', screenMode: 'pomodoro', pomo: Screen.viewFrom(running) });
  assert.ok(!/#FFBE55/i.test(mint), 'the Pomodoro screen follows the chosen phosphor colour');
});

test('no second ticker and no scene-key churn: the screen follows one event', () => {
  assert.ok(!/setInterval|setTimeout|requestAnimationFrame/.test(read('src/renderer/kip/pomodoroScreen.js')));
  const pomo = read('src/renderer/features/pomodoro.js');
  assert.match(pomo, /dispatchEvent\(new CustomEvent\('polykit:pomodoro'/);
  assert.match(pomo, /if \(key === lastPomoKey/, 'the event only fires when something changed');
  const card = read('src/renderer/features/today/widgets/kipCompanion.js');
  const sceneKey = /const sceneKey = JSON\.stringify\(\{[\s\S]*?\}\);/.exec(card)[0];
  assert.ok(!/crtMode|pomodoro|pomo/i.test(sceneKey), 'ticks and mode changes never invalidate the scene cache');
  assert.match(card, /Comp\.updatePomodoroScreen\(screenContent, pomoScreen\)/);
  assert.match(card, /addEventListener\('polykit:pomodoro'[\s\S]*?\{ signal: w\.signal \}/, 'the card unsubscribes with its widget');
  const bridge = read('src/renderer/features/today/kipPetBridge.js');
  assert.match(bridge, /addEventListener\('polykit:pomodoro'/);
  assert.ok((bridge.match(/setInterval/g) || []).length === 1, 'desktop Kip keeps only its single heartbeat');
});

test('a running or paused timer takes the screen by itself: no mode, no toggle, no glasses over it', () => {
  assert.equal(Screen.timeScreen({ active: false, paused: false, remainingSec: 1500 }), null);
  assert.equal(Screen.timeScreen(null), null);
  assert.equal(Screen.timeScreen({ active: true, paused: false, phase: 'focus', endTs: 61000, totalSec: 1500 }, null, 1000).timeText, '01:00');
  assert.equal(Screen.timeScreen({ active: true, paused: true, phase: 'focus', remainingSec: 90, totalSec: 1500 }).phaseText, 'FOCUS PAUSED');
  const sources = ['src/renderer/deskCompanion.js', 'src/renderer/features/today/kipPetBridge.js', 'src/renderer/features/today/widgets/kipCompanion.js', 'src/renderer/kipPet/page.js'].map(read).join('\n');
  assert.ok(!/crtMode|btn-kip-crt-mode|pomo-crt-mode|btn-kip-open-actions/.test(sources), 'the toggle and the card quick-actions item are gone');
  assert.match(read('src/renderer/styles/24-kip-pet.css'), /\.is-time-screen \.crt-acc-glasses \{ display: none; \}/);
  assert.match(read('src/renderer/kipPet/page.js'), /updatePomodoroScreen\(content, view\)/, 'the pet edits its screen in place too');
  assert.match(read('src/renderer/kipPet.html'), /pomodoroScreen\.js/);
});
