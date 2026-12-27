'use strict';

// Desktop Kip's window geometry. The window is a roomy transparent box with Kip standing in the middle of it, so his
// round menu and his bubbles have somewhere to go. It is the same at every size; only he grows. Screen edges are met
// by his BODY, not by the window, which may hang off screen. The same numbers are in src/renderer/kipPet/body.js.
const WINDOW = { width: 760, height: 560 };
const STAND = { x: 380, y: 390 }; // the middle of his feet, inside the window
const SIZES = { small: 1.25, normal: 1.75, large: 2.25 }; // pixels per art pixel
const BOX = { x: 10, y: 16, width: 84, height: 72 }; // his body in art pixels: antenna tips to feet
const MIDDLE = 52; // the art column that stands on STAND.x
const TUCK = { rest: 26, peek: 42, speak: 50 }; // how many art pixels of his glass show at the side of the screen
const EDGES = ['left', 'right', 'bottom'];
const PETAL_REACH = { small: 166, normal: 190, large: 218 }; // room his round menu needs around the middle of his body

const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const scaleOf = (size) => SIZES[size] || SIZES.normal;

function bodySize(size) {
  const s = scaleOf(size);
  return { width: Math.round(BOX.width * s), height: Math.round(BOX.height * s) };
}

function bodyRect(size) {
  const s = scaleOf(size);
  const b = bodySize(size);
  return { x: Math.round(STAND.x + (BOX.x - MIDDLE) * s), y: STAND.y - b.height, ...b };
}

/** Window bounds that put his body's top-left corner at `body`. */
function windowFor(body, size) {
  const r = bodyRect(size); // the same rounding as the body, so the two never differ by a pixel
  return { x: Math.round(body.x - r.x), y: Math.round(body.y - r.y), ...WINDOW };
}

/** Where his body's top-left may be: anywhere in the work area (the empty part of his window may hang off it). */
function boundsFor(workArea, size) {
  const b = bodySize(size);
  const maxY = workArea.y + workArea.height - b.height;
  return {
    minX: workArea.x,
    maxX: workArea.x + Math.max(0, workArea.width - b.width),
    minY: Math.min(workArea.y, maxY),
    maxY,
  };
}

function clampBody(pos, bounds) {
  return {
    x: Math.round(clamp(finite(pos.x) ? pos.x : bounds.minX, bounds.minX, bounds.maxX)),
    y: Math.round(clamp(finite(pos.y) ? pos.y : bounds.maxY, bounds.minY, bounds.maxY)),
  };
}

/** Which edge a resting body is on: clinging to a side only when it is off the floor. */
function edgeOf(pos, bounds) {
  if (pos.y < bounds.maxY - 2) {
    if (pos.x <= bounds.minX + 2) return 'left';
    if (pos.x >= bounds.maxX - 2) return 'right';
  }
  return 'bottom';
}

/** A saved or dropped position, made to rest: on a side if it was clinging there, otherwise on the floor. */
function restingBody(pos, edge, bounds) {
  const c = clampBody(pos, bounds);
  if (edge === 'left') return { x: bounds.minX, y: c.y };
  if (edge === 'right') return { x: bounds.maxX, y: c.y };
  return { x: c.x, y: bounds.maxY };
}

/** Where he stands while his petals are open, so none of them is cut off by the screen. */
function menuSpot(pos, edge, workArea, size, platform) {
  const bounds = boundsFor(workArea, size, platform);
  const b = bodySize(size);
  const room = PETAL_REACH[size] || PETAL_REACH.normal;
  const centre = { x: pos.x + b.width / 2, y: pos.y + b.height / 2 };
  if (edge === 'bottom') {
    centre.x = clamp(centre.x, workArea.x + room, workArea.x + workArea.width - room);
    return clampBody({ x: centre.x - b.width / 2, y: pos.y }, bounds);
  }
  centre.y = clamp(centre.y, workArea.y + room, workArea.y + workArea.height - room);
  return clampBody({ x: pos.x, y: centre.y - b.height / 2 }, bounds);
}

/** The work area around a body spot, measured from the middle of his body. */
function areaAround(body, size, workArea) {
  const b = bodySize(size);
  const cx = body.x + b.width / 2;
  const cy = body.y + b.height / 2;
  return {
    left: Math.round(workArea.x - cx),
    top: Math.round(workArea.y - cy),
    right: Math.round(workArea.x + workArea.width - cx),
    bottom: Math.round(workArea.y + workArea.height - cy),
  };
}

/** Where a panel of `want` size goes beside Kip: above him, else to the roomier side, always inside the work area. */
function panelBounds(body, size, workArea, want, gap = 12) {
  const b = bodySize(size);
  const width = Math.min(want.width, workArea.width);
  const height = Math.min(want.height, workArea.height);
  const right = workArea.x + workArea.width;
  let x = body.x + b.width / 2 - width / 2;
  let y = body.y - gap - height;
  if (y < workArea.y) {
    x = body.x - workArea.x > right - (body.x + b.width) ? body.x - gap - width : body.x + b.width + gap;
    y = body.y + b.height - height;
  }
  return {
    x: Math.round(clamp(x, workArea.x, right - width)),
    y: Math.round(clamp(y, workArea.y, workArea.y + workArea.height - height)),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/**
 * Behind the side of the screen, with `shown` art pixels of his glass in view (TUCK). On the left he is mirrored, so
 * his glass is the part that shows on both sides.
 */
function tuckedBody(pos, side, workArea, size, platform, shown = TUCK.rest) {
  const s = scaleOf(size);
  const { y } = clampBody(pos, boundsFor(workArea, size, platform));
  const x = side === 'left' ? workArea.x + (shown - 76) * s : workArea.x + workArea.width - (shown + 8) * s;
  return { x: Math.round(x), y };
}

module.exports = {
  WINDOW, STAND, SIZES, BOX, TUCK, EDGES, PETAL_REACH, areaAround, panelBounds,
  scaleOf, bodySize, bodyRect, windowFor, boundsFor, clampBody, edgeOf, restingBody, menuSpot, tuckedBody,
};
