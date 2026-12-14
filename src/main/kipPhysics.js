'use strict';

// Throwing Kip: gravity, air drag, bounces and floor friction. Pure functions, so every flight is testable.
const GRAVITY = 2600; // px/s^2
const AIR = 0.35; // share of speed lost per second in flight
const FLOOR_BOUNCE = 0.42;
const WALL_BOUNCE = 0.62;
const FRICTION = 9; // per second while sliding on the floor
const MAX_SPEED = 3600;
const SETTLE_VY = 90;
const SETTLE_VX = 18;
const SAMPLE_WINDOW_MS = 100;
const CLING_SPEED = 260;
const CLING_REACH = 18;

const cap = (v) => Math.max(-MAX_SPEED, Math.min(MAX_SPEED, v));

/** Release velocity (px/s) from the last moments of a drag. Holding still before letting go gives no throw. */
function releaseVelocity(samples, now) {
  const recent = (samples || []).filter((s) => now - s.t <= SAMPLE_WINDOW_MS);
  if (recent.length < 2) return { vx: 0, vy: 0 };
  const first = recent[0];
  const last = recent[recent.length - 1];
  const dt = (last.t - first.t) / 1000;
  if (dt <= 0) return { vx: 0, vy: 0 };
  return { vx: cap((last.x - first.x) / dt), vy: cap((last.y - first.y) / dt) };
}

/** 'left' or 'right' when a gentle release near a side edge, off the floor, should grab it. */
function clingSide(state, bounds) {
  if (Math.hypot(state.vx, state.vy) > CLING_SPEED || state.y > bounds.maxY - 24) return null;
  if (state.x <= bounds.minX + CLING_REACH) return 'left';
  if (state.x >= bounds.maxX - CLING_REACH) return 'right';
  return null;
}

/** Advances one frame. `impact` is the speed he hit something at, `side` what he hit. */
function step(state, dt, bounds) {
  const drag = Math.max(0, 1 - AIR * dt);
  let vx = state.vx * drag;
  let vy = state.vy * drag + GRAVITY * dt;
  let x = state.x + vx * dt;
  let y = state.y + vy * dt;
  let impact = 0;
  let side = null;
  let rest = false;

  if (x < bounds.minX || x > bounds.maxX) {
    side = x < bounds.minX ? 'left' : 'right';
    x = x < bounds.minX ? bounds.minX : bounds.maxX;
    impact = Math.abs(vx);
    vx = -vx * WALL_BOUNCE;
  }
  if (y < bounds.minY) {
    y = bounds.minY;
    impact = Math.max(impact, Math.abs(vy));
    side = 'ceiling';
    vy = Math.abs(vy) * WALL_BOUNCE;
  }
  if (y >= bounds.maxY) {
    y = bounds.maxY;
    if (vy > SETTLE_VY) {
      impact = Math.max(impact, vy);
      side = 'floor';
      vy = -vy * FLOOR_BOUNCE;
      vx *= 0.8;
    } else {
      vy = 0;
      vx *= Math.max(0, 1 - FRICTION * dt);
      if (Math.abs(vx) < SETTLE_VX) {
        vx = 0;
        rest = true;
      }
    }
  }
  return { x, y, vx, vy, impact, side, rest };
}

module.exports = { releaseVelocity, clingSide, step, GRAVITY, MAX_SPEED };
