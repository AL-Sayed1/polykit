'use strict';

// Everything that moves desktop Kip: being carried by the cursor, flying after a throw, walking and short
// glides. One interval at a time, always cleared by stop().
const Physics = require('./kipPhysics');
const Geometry = require('./kipGeometry');

const FRAME_MS = 16;
const CARRY_IDLE_LIMIT_MS = 20000; // backstop: a carry whose cursor never moves lets go by itself
const WALK_PX_PER_FRAME = 1.1;
const GLIDE_MS = 180;
const IMPACT_MIN = 220;
const MAX_FLIGHT_MS = 9000;

function createKipMotion({ screen, platform, getBody, setBody, getSize, send, onRest, now = Date.now }) {
  let timer = null;
  let mode = 'idle'; // idle | carry | fly | walk | glide

  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    mode = 'idle';
  }

  function run(next, tick) {
    stop();
    mode = next;
    timer = setInterval(tick, FRAME_MS);
    timer.unref?.();
  }

  function boundsAt(point) {
    const display = screen.getDisplayNearestPoint?.({ x: Math.round(point.x), y: Math.round(point.y) }) || screen.getPrimaryDisplay();
    return Geometry.boundsFor(display.workArea, getSize(), platform);
  }

  const boundsHere = () => {
    const body = getBody();
    const size = Geometry.bodySize(getSize());
    return boundsAt({ x: body.x + size.width / 2, y: body.y + size.height / 2 });
  };

  let samples = [];
  let release = null;

  /** Follows the cursor, keeping `grab` (cursor offset from his body's corner) until released. */
  function carry(grab, onTimeout) {
    samples = [];
    let lastMoved = now();
    let last = null;
    release = onTimeout;
    const follow = () => {
      const c = screen.getCursorScreenPoint?.();
      if (!c) return;
      const t = now();
      if (!last || c.x !== last.x || c.y !== last.y) lastMoved = t;
      else if (t - lastMoved > CARRY_IDLE_LIMIT_MS) return release?.();
      last = c;
      const next = Geometry.clampBody({ x: c.x - grab.x, y: c.y - grab.y }, boundsAt(c));
      samples.push({ t, x: c.x, y: c.y });
      if (samples.length > 30) samples.shift();
      setBody(next);
    };
    run('carry', follow);
    follow();
  }

  const finish = (edge, how) => {
    stop();
    onRest(edge, how);
  };

  function fly(vx, vy) {
    let state = { ...getBody(), vx, vy };
    let elapsed = 0;
    let last = now();
    send({ pose: 'flying', vx });
    run('fly', () => {
      const bounds = boundsHere();
      // Timers run late on a busy desktop, so each step covers the time that really passed.
      const t = now();
      const ms = Math.min(50, Math.max(1, t - last));
      last = t;
      state = Physics.step(state, ms / 1000, bounds);
      elapsed += ms;
      setBody({ x: Math.round(state.x), y: Math.round(state.y) });
      if (state.impact > IMPACT_MIN) send({ pose: 'impact', strength: Math.round(state.impact), side: state.side });
      if (state.rest || elapsed > MAX_FLIGHT_MS) {
        setBody({ x: Math.round(state.x), y: bounds.maxY });
        finish('bottom', 'landed');
      }
    });
  }

  /** Lets go after a carry: throw him, let him cling to a side, or (reduced motion) just set him down. */
  function drop({ reducedMotion = false } = {}) {
    const v = Physics.releaseVelocity(samples, now());
    samples = [];
    const body = getBody();
    const bounds = boundsHere();
    const side = Physics.clingSide({ ...body, ...v }, bounds);
    if (side) {
      setBody({ x: side === 'left' ? bounds.minX : bounds.maxX, y: body.y });
      return finish(side, 'cling');
    }
    if (reducedMotion) {
      setBody({ x: body.x, y: bounds.maxY });
      return finish('bottom', 'placed');
    }
    fly(v.vx, v.vy);
  }

  function walk(dir, distance) {
    let left = distance;
    let x = getBody().x;
    run('walk', () => {
      const bounds = boundsHere();
      const next = Math.min(Math.max(x + dir * WALK_PX_PER_FRAME, bounds.minX), bounds.maxX);
      const blocked = next === x;
      left -= Math.abs(next - x);
      x = next;
      setBody({ x: Math.round(x), y: bounds.maxY });
      if (blocked || left <= 0) finish('bottom', 'walked');
    });
  }

  function glide(target, done) {
    const from = getBody();
    let t = 0;
    if (from.x === target.x && from.y === target.y) return done?.();
    run('glide', () => {
      t = Math.min(1, t + FRAME_MS / GLIDE_MS);
      const k = 1 - (1 - t) ** 3;
      setBody({ x: Math.round(from.x + (target.x - from.x) * k), y: Math.round(from.y + (target.y - from.y) * k) });
      if (t >= 1) {
        stop();
        done?.();
      }
    });
  }

  return { carry, drop, fly, walk, glide, stop, mode: () => mode };
}

module.exports = { createKipMotion, FRAME_MS, CARRY_IDLE_LIMIT_MS };
