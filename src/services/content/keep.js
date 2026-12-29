'use strict';

// createAs(id, …) in the content API: an item brought over from another copy of PolyKit keeps the id it has there, so
// both copies go on meaning the same thing by it. create() always makes a new id.
const ID_RE = /^[\w.:-]{1,120}$/;
const CARD_ID_RE = /^[^\s\p{Cc}]{1,200}$/u;

/** The id, once it has the right form. */
function givenId(id, label, re = ID_RE) {
  if (typeof id !== 'string' || !re.test(id) || id === '__proto__') throw new Error(`Not the id of a ${label}: ${id}`);
  return id;
}

/** Thrown when an item with that id is here already; `trashed` says it waits in the trash (use restore). */
function idTaken(label, id, trashed = false) {
  const err = new Error(`There is already a ${label} "${id}"${trashed ? ' in the trash' : ''}`);
  err.code = 'ID_TAKEN';
  err.trashed = trashed;
  return err;
}

/** An ISO date to keep, or undefined. */
function keptDate(value) {
  const at = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? new Date(at).toISOString() : undefined;
}

module.exports = { givenId, idTaken, keptDate, CARD_ID_RE };
