'use strict';

// Desktop Kip's window geometry. The window is a roomy transparent square with Kip's body in the middle, so his
// petals have somewhere to bloom. Screen edges are met by his BODY, not by the window, which may hang off screen.
const WIN = 460;
// Kip's body inside the window at normal size (window coordinates). Its bottom edge is where he stands.
const BODY = { x: 166, y: 160, width: 128, height: 112 };
const SIZES = { small: 0.75, normal: 1, large: 1.3 };
const EDGES = ['left', 'right', 'bottom'];
const PETAL_CLEARANCE = 190; // space his petals need around the centre of his body, at normal size

const finite = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));
const scaleOf = (size) => SIZES[size] || SIZES.normal;

function bodySize(size) {
  const s = scaleOf(size);
  return { width: Math.round(BODY.width * s), height: Math.round(BODY.height * s) };
}

function bodyRect(size) {
  const s = scaleOf(size);
  return { x: Math.round(BODY.x * s), y: Math.round(BODY.y * s), ...bodySize(size) };
}

/** Window bounds that put his body's top-left corner at `body`. */
function windowFor(body, size) {
  const s = scaleOf(size);
  const r = bodyRect(size); // the same rounding as the body, so the two never differ by a pixel
  return {
    x: Math.round(body.x - r.x),
    y: Math.round(body.y - r.y),
    width: Math.round(WIN * s),
    height: Math.round(WIN * s),
  };
}

/** Where his body's top-left may be. macOS will not move a window above the work area, so the ceiling is lower there. */
function boundsFor(workArea, size, platform) {
  const b = bodySize(size);
  const top = platform === 'darwin' ? workArea.y + Math.round(BODY.y * scaleOf(size)) : workArea.y;
  const maxY = workArea.y + workArea.height - b.height;
  return {
    minX: workArea.x,
    maxX: workArea.x + Math.max(0, workArea.width - b.width),
    minY: Math.min(top, maxY),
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
  const room = PETAL_CLEARANCE * scaleOf(size);
  const centre = { x: pos.x + b.width / 2, y: pos.y + b.height / 2 };
  if (edge === 'bottom') {
    centre.x = clamp(centre.x, workArea.x + room, workArea.x + workArea.width - room);
    return clampBody({ x: centre.x - b.width / 2, y: pos.y }, bounds);
  }
  centre.y = clamp(centre.y, workArea.y + room, workArea.y + workArea.height - room);
  return clampBody({ x: pos.x, y: centre.y - b.height / 2 }, bounds);
}

/** The work area around a body spot, in the pet page's stage units (measured from the middle of his body). */
function areaAround(body, size, workArea) {
  const k = scaleOf(size);
  const b = bodySize(size);
  const cx = body.x + b.width / 2;
  const cy = body.y + b.height / 2;
  return {
    left: Math.round((workArea.x - cx) / k),
    top: Math.round((workArea.y - cy) / k),
    right: Math.round((workArea.x + workArea.width - cx) / k),
    bottom: Math.round((workArea.y + workArea.height - cy) / k),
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

/** The smallest window he ever has: a squash, a throw or the OS may never make it smaller. */
const MIN_WINDOW = Math.round(WIN * SIZES.small);

/** Half off the screen on the given side. */
function tuckedBody(pos, side, workArea, size, platform) {
  const bounds = boundsFor(workArea, size, platform);
  const b = bodySize(size);
  const y = clampBody(pos, bounds).y;
  const x = side === 'left' ? workArea.x - Math.round(b.width / 2) : workArea.x + workArea.width - Math.round(b.width / 2);
  return { x, y };
}

module.exports = {
  WIN, BODY, SIZES, EDGES, PETAL_CLEARANCE, MIN_WINDOW, areaAround, panelBounds,
  scaleOf, bodySize, bodyRect, windowFor, boundsFor, clampBody, edgeOf, restingBody, menuSpot, tuckedBody,
};
